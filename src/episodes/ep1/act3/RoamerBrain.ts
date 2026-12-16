import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  HOUSE_ARENA,
  HUNT_ARENAS,
  ROAMER_CHASE_SPEED,
  ROAMER_FOLLOWS_AFTER,
  ROAMER_PATROL_SPEED,
  ROAMER_ROUTE,
  ROAMER_SEARCH_SPEED,
  ROAMER_SURGE_SPEED,
  arenaAt,
  huntHearing,
  type HuntArena,
} from "../data/hunt";
import { HuntNavigation } from "./HuntNavigation";

export type RoamerState = "idle" | "patrol" | "investigating" | "chasing" | "caught";

/** Sora's hiding-locker state during the Act III hunt (optional for callers/tests). */
export interface RoamerHiding {
  concealed: boolean;
  wardrobe: { front: Vector3; at: Vector3 } | null;
  entering?: boolean;
  quiet?: boolean;
}

/** She keeps knowing where Sora is this long after losing sight of her (s)... */
const SENSES = 1.1;
/** ...and hurries on to the last place she knew of for this long. */
const MEMORY = 2.8;
/** Places she looks round a sound, or round where she lost Sora. */
const PLACES = 3;
const LISTEN = 1.25;
const ROUND = 2.5;

/**
 * The roamer of the Act III hunt. She keeps to one arena at a time (the ground under the
 * back block, or the rice barn's floor): she hears and sees only there, and catches only
 * there. When Sora goes from one to the other, the roamer comes in after her a few
 * seconds later, by the other arena's way in (the first point of its route).
 */
export class RoamerBrain {
  state: RoamerState = "idle";
  readonly position = ROAMER_ROUTE[0].clone();
  readonly direction = new Vector3(0, 0, 1);
  elapsed = 0;
  arena: HuntArena = HOUSE_ARENA;
  /** Incremented each time she spots Sora and bursts into an active chase. */
  chases = 0;
  /** True once Sora has left an offering for the unnamed girl beside the brick well. */
  appeased = false;
  /** While true, the roamer stays out of the rice barn (e.g. during the loft-climb grace period). */
  barnEntryLocked = false;
  private route = 1;
  private points: Vector3[] = [];
  private target: Vector3 | null = null;
  private repath = 0;
  /** Places still to look at round `heard`, and how long she has left to listen at this one. */
  private places = 0;
  private listen = 0;
  private readonly heard = new Vector3();
  private destination: Vector3 | null = null;
  private memory = 0;
  private surgeRemaining = 0;
  private surgeCooldown = 0;
  /** Seconds Sora has been in the other arena. */
  private away = 0;
  private inspecting = false;
  private inspectTimer = 0;
  private inspectBackoff = 0;
  private readonly navigations = new Map<string, HuntNavigation>();
  constructor(navigation?: HuntNavigation) {
    for (const arena of HUNT_ARENAS)
      this.navigations.set(
        arena.id,
        navigation && navigation.arena.id === arena.id ? navigation : new HuntNavigation(arena),
      );
  }
  /** The current arena's navigation. */
  get navigation(): HuntNavigation {
    return this.navigations.get(this.arena.id)!;
  }
  get active(): boolean {
    return this.state !== "idle" && this.state !== "caught";
  }
  /** True during the brief supernatural burst-float lunge when she first locks onto Sora. */
  get surging(): boolean {
    return this.state === "chasing" && this.surgeRemaining > 0;
  }
  /** True while standing right outside a hiding locker sniffing through the slats. */
  get inspectingWardrobe(): boolean {
    return this.active && this.inspecting;
  }
  start(arena: HuntArena = HOUSE_ARENA): void {
    this.enter(arena);
    this.elapsed = 0;
    this.surgeRemaining = 0;
    this.surgeCooldown = 0;
    this.state = "patrol";
  }
  reset(): void {
    this.state = "idle";
    this.points = [];
    this.target = null;
    this.surgeRemaining = 0;
    this.surgeCooldown = 0;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.inspectBackoff = 0;
  }
  /** Into `arena` by its way in, patrolling. */
  enter(arena: HuntArena): void {
    this.arena = arena;
    this.position.copyFrom(arena.route[0]);
    this.route = 1 % arena.route.length;
    this.points = [];
    this.target = null;
    this.destination = null;
    this.repath = 0;
    this.places = 0;
    this.listen = 0;
    this.memory = 0;
    this.away = 0;
    this.inspecting = false;
    this.inspectTimer = 0;
    this.inspectBackoff = 0;
    if (this.active) this.state = "patrol";
  }
  hear(at: Vector3, loudness: number, jar = false): boolean {
    if (
      !this.active ||
      arenaAt(at) !== this.arena ||
      this.state === "chasing" ||
      Vector3.Distance(this.position, at) > huntHearing(loudness, jar)
    )
      return false;
    this.state = "investigating";
    this.target = new Vector3(at.x, this.arena.floor, at.z);
    this.points = [];
    this.repath = 0;
    this.lookRound(at);
    return true;
  }
  /** Sight is supplied by the rendered level's occlusion ray, never through walls or upstairs. */
  update(
    dt: number,
    sora: Vector3,
    openLamp: boolean,
    visible: boolean,
    hiding?: RoamerHiding,
  ): void {
    let left = Math.max(0, dt);
    while (left > 1e-8 && this.active) {
      const step = Math.min(left, 0.05);
      left -= step;
      this.elapsed += step;
      this.inspectBackoff = Math.max(0, this.inspectBackoff - step);
      const spot = hiding?.wardrobe ?? null;
      // She comes after Sora into the other arena (unless barn entry is held for the loft grace window).
      const where = (spot ? arenaAt(spot.front) : null) ?? arenaAt(sora);
      if (where && where !== this.arena) {
        this.inspecting = false;
        if (where.id === "barn" && this.barnEntryLocked) {
          this.away = 0;
        } else {
          this.away += step;
          if (this.away >= ROAMER_FOLLOWS_AFTER) this.enter(where);
          continue;
        }
      }
      this.away = 0;
      this.surgeRemaining = Math.max(0, this.surgeRemaining - step);
      this.surgeCooldown = Math.max(0, this.surgeCooldown - step);
      const here = where === this.arena;
      const hidingHere = here && !!spot;

      if (hidingHere && spot) {
        const distToDoor = Vector3.Distance(this.position, spot.front);
        if (this.inspecting) {
          const face = spot.at.subtract(this.position);
          face.y = 0;
          if (face.lengthSquared() > 1e-5) this.direction.copyFrom(face.normalize());
          if (openLamp || hiding?.quiet === false) {
            this.inspecting = false;
            this.state = "caught";
            return;
          }
          this.inspectTimer -= step;
          if (this.inspectTimer <= 0) {
            this.inspecting = false;
            this.inspectBackoff = 6.5;
            this.state = "patrol";
            this.target = null;
            this.points = [];
            this.repath = 0;
            this.places = 0;
            this.memory = 0;
          }
          continue;
        }
        if (hiding?.concealed) {
          this.surgeRemaining = 0;
          this.memory = 0;
          if (
            this.inspectBackoff <= 0 &&
            (this.state === "chasing" || this.state === "investigating" || distToDoor < 3.8)
          ) {
            this.state = "investigating";
            this.target = new Vector3(spot.front.x, this.arena.floor, spot.front.z);
            if (distToDoor < 0.65) {
              this.inspecting = true;
              this.inspectTimer = 3.2;
              this.points = [];
              this.repath = 0;
              continue;
            }
          } else if (this.state === "chasing") {
            this.state = "patrol";
            this.target = null;
            this.points = [];
            this.repath = 0;
          }
        } else if (hiding?.entering) {
          if (this.state === "chasing" || distToDoor < 5.0) {
            this.state = "investigating";
            this.target = new Vector3(spot.front.x, this.arena.floor, spot.front.z);
          }
        } else {
          // Inside the locker with lamp lit or after gasping: she rushes the locker doors and catches Sora.
          this.state = "chasing";
          this.target = new Vector3(spot.front.x, this.arena.floor, spot.front.z);
          if (distToDoor < 0.9) {
            this.state = "caught";
            return;
          }
        }
      } else {
        this.inspecting = false;
        const distance = Vector3.Distance(this.position, sora);
        const lampSight = this.appeased ? 8.8 : 10.5;
        const seen = here && visible && distance <= (openLamp ? lampSight : 1.7);
        if (seen) {
          if (this.state !== "chasing") {
            this.chases++;
            if (this.surgeCooldown <= 0) {
              this.surgeRemaining = this.appeased ? 1.15 : 1.6;
              this.surgeCooldown = 5.5;
            }
          }
          this.state = "chasing";
          this.target = new Vector3(sora.x, this.arena.floor, sora.z);
          this.memory = this.appeased ? MEMORY * 0.72 : MEMORY;
          this.lookRound(sora);
        } else if (this.state === "chasing") {
          this.memory -= step;
          if (here && this.memory > MEMORY - SENSES) {
            this.target = new Vector3(sora.x, this.arena.floor, sora.z);
            this.lookRound(sora);
          }
          if (this.memory <= 0) {
            this.state = "investigating";
            this.surgeRemaining = 0;
          }
        }
        if (this.contact(sora)) {
          this.state = "caught";
          return;
        }
      }
      const route = this.arena.route;
      this.repath -= step;
      if (this.repath <= 0) {
        this.points = this.navigation.path(this.position, this.target ?? route[this.route]);
        this.destination = this.points.at(-1)?.clone() ?? this.position.clone();
        this.repath = 0.4;
      }
      const arrived =
        !this.points.length ||
        (!!this.destination && Vector3.Distance(this.position, this.destination) < 0.05);
      if (arrived) {
        if (this.target) {
          // At the place: she turns, listening, then looks at the next one round it.
          this.turn(step);
          this.listen -= step;
          if (this.listen <= 0 && this.memory <= 0) {
            this.points = [];
            this.repath = 0;
            this.listen = LISTEN;
            if (this.places-- > 0) {
              const a = this.places * 2.4 + this.chases;
              this.target = new Vector3(
                this.heard.x + Math.cos(a) * ROUND,
                this.arena.floor,
                this.heard.z + Math.sin(a) * ROUND,
              );
            } else {
              this.target = null;
              this.state = "patrol";
            }
          }
        } else {
          this.route = (this.route + 1) % route.length;
          this.points = [];
          this.repath = 0;
        }
      } else {
        const to = this.points[0].subtract(this.position),
          length = to.length();
        const speedScale = this.appeased ? 0.9 : 1;
        const speed =
          (this.state === "chasing"
            ? this.surgeRemaining > 0
              ? ROAMER_SURGE_SPEED
              : ROAMER_CHASE_SPEED
            : this.state === "investigating"
              ? ROAMER_SEARCH_SPEED
              : ROAMER_PATROL_SPEED) * speedScale;
        const travel = step * speed;
        if (length > 0.001) {
          this.direction.copyFrom(to).normalize();
          const next = this.position.add(to.scale(Math.min(1, travel / length)));
          if (this.navigation.clear(this.position, next)) this.position.copyFrom(next);
          else this.points = [];
        }
        if (length <= travel + 0.001) this.points.shift();
      }
      if (!hidingHere && this.contact(sora)) {
        this.state = "caught";
        return;
      }
    }
  }
  private lookRound(at: Vector3): void {
    this.heard.copyFrom(at);
    this.places = PLACES;
    this.listen = LISTEN;
  }
  private turn(step: number): void {
    const angle = step * 1.7 * (this.listen > LISTEN * 0.55 ? 1 : -1.4);
    const { x, z } = this.direction;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.direction.set(x * cos + z * sin, 0, z * cos - x * sin);
  }
  private contact(sora: Vector3): boolean {
    return (
      arenaAt(sora) === this.arena &&
      Math.abs(sora.y - this.arena.floor) < 0.7 &&
      Vector3.Distance(this.position, sora) < 0.72 &&
      this.navigation.clear(this.position, new Vector3(sora.x, this.arena.floor, sora.z), 0.01)
    );
  }
}
