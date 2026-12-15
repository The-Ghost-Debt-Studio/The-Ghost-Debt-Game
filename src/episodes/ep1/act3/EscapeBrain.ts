import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HOUSE_FLOOR } from "../data/houseWalls";
import { housePath, openBetween } from "../data/houseNavigation";

export type EscapeState = "idle" | "chasing" | "caught" | "escaped";

/** Sora's wardrobe hiding state during the Act III escape chase (optional for callers/tests). */
export interface EscapeHiding {
  /** Fully inside with doors shut, lamp closed, and quiet. */
  concealed: boolean;
  /** Currently inside or stepping into/out of a wardrobe. */
  wardrobe: { front: Vector3; at: Vector3 } | null;
  /** True while still stepping inside and shutting the doors. */
  entering?: boolean;
  /** False once Sora gasps or fails breath-hold while the ghost listens at the slats. */
  quiet: boolean;
  /** True while the kerosene lamp is still open inside the wardrobe. */
  lampOpen: boolean;
}

/** Where Sora respawns cleanly if caught during the Act III escape run (Sok's study doorway). */
export const ESCAPE_RETRY_FEET = new Vector3(1.45, HOUSE_FLOOR, -25.05);
export const ESCAPE_RETRY_YAW = -Math.PI / 2;
/** North dark corridor spawn where the white-dress ghost erupts behind Sora. */
export const ESCAPE_GHOST_SPAWN = new Vector3(0, HOUSE_FLOOR, -32.25);
/** If Sora stands there herself: from the front hall. */
export const ESCAPE_HALL_SPAWN = new Vector3(0, HOUSE_FLOOR, -20.6);

/** True when Sora reaches the blessed firelight of the funeral altar under the front block. */
export function inEscapeSanctuary(feet: { x: number; y: number; z: number }): boolean {
  return feet.y < 1.25 && Math.abs(feet.x) < 4.6 && feet.z > -19.2 && feet.z < -11.0;
}

/** True when Sora steps out of Sok's study carrying the bronze token, launching the chase. */
export function shouldStartEscape(feet: { x: number; y: number; z: number }): boolean {
  return feet.y > 2.0 && feet.x < 1.35 && feet.z < -22.0 && feet.z > -33.8;
}

/**
 * Her pace by how far behind she is (m, m/s). Sora runs at 4.25 and walks at 2.45: at a run
 * she pulls away only slowly, once she stops to look round it is on her, and a long lead never
 * lasts, so the steps behind are always close.
 */
const PACE = { near: 3, nearSpeed: 3.5, far: 8, farSpeed: 4.75 } as const;
/** She stands and screams before she comes (s): the moment to turn and run. */
export const ESCAPE_RISE = 0.9;
/** Each time Sora is caught she comes a little slower, down to this share. */
const EASE = { step: 0.06, least: 0.8 } as const;
export const ESCAPE_CATCH_DISTANCE = 1.05;
/** How long the escape pursuer listens right outside the wardrobe slats (s; Sora holds breath up to 6.5 s). */
export const ESCAPE_INSPECT_SECONDS = 3.4;
/** How long she retreats away from the wardrobe after Sora holds her breath quietly (s). */
export const ESCAPE_RETREAT_SECONDS = 5.0;
/** Brief head-start grace left on retreat once Sora bursts out of the wardrobe (s). */
const ESCAPE_EXIT_GRACE = 1.35;
const RETREAT_SPEED = 2.2;
const REPATH = 0.22;

export function escapePace(distance: number): number {
  const u = Math.max(0, Math.min(1, (distance - PACE.near) / (PACE.far - PACE.near)));
  return PACE.nearSpeed + (PACE.farSpeed - PACE.nearSpeed) * u;
}

/**
 * The run from Sok's study to the funeral altar, Act III. She follows Sora the way Sora can
 * go: through the doorways, down either stair or the open trapdoor, round the posts under the
 * house, and back up again if Sora turns back.
 */
export class EscapeBrain {
  state: EscapeState = "idle";
  readonly position = ESCAPE_GHOST_SPAWN.clone();
  readonly direction = new Vector3(0, 0, 1);
  elapsed = 0;
  /** Times Sora has been caught on this run. */
  retries = 0;
  trapdoorOpen = false;

  private path: Vector3[] = [];
  private repath = 0;
  private wardrobePhase: "none" | "approaching" | "inspecting" | "retreating" = "none";
  private wardrobeTimer = 0;
  private exitedDuringRetreat = false;
  private readonly retreatTarget = new Vector3();

  get active(): boolean {
    return this.state === "chasing";
  }

  /** Still standing where she appeared. */
  get rising(): boolean {
    return this.active && this.elapsed < ESCAPE_RISE;
  }

  /** True while she stands right outside an occupied wardrobe listening through the slats. */
  get inspectingWardrobe(): boolean {
    return this.active && this.wardrobePhase === "inspecting";
  }

  /** True while she turns away down the corridor after failing to hear Sora inside. */
  get retreatingFromWardrobe(): boolean {
    return this.active && this.wardrobePhase === "retreating";
  }

  start(spawn: Vector3 = ESCAPE_GHOST_SPAWN): void {
    this.position.copyFrom(spawn);
    this.direction.set(0, 0, 1);
    this.elapsed = 0;
    this.path = [];
    this.repath = 0;
    this.wardrobePhase = "none";
    this.wardrobeTimer = 0;
    this.exitedDuringRetreat = false;
    this.state = "chasing";
  }

  reset(): void {
    if (this.state === "caught") this.retries++;
    this.state = "idle";
    this.path = [];
    this.repath = 0;
    this.wardrobePhase = "none";
    this.wardrobeTimer = 0;
    this.exitedDuringRetreat = false;
  }

  update(dt: number, sora: Vector3, hiding?: EscapeHiding): void {
    let remaining = Math.max(0, dt);
    const closed = this.trapdoorOpen ? [] : (["trapdoor"] as ("trapdoor" | "kitchen")[]);
    while (remaining > 1e-8 && this.state === "chasing") {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      this.elapsed += step;
      if (inEscapeSanctuary(sora)) {
        this.state = "escaped";
        return;
      }
      if (this.rising) {
        this.look(sora);
        continue;
      }
      const ease = Math.max(EASE.least, 1 - this.retries * EASE.step);
      const spot = hiding?.wardrobe ?? null;

      if (spot) {
        if (this.wardrobePhase === "retreating") {
          // If Sora turns her lamp back on or makes noise while hidden, snap right back to the doors.
          if (hiding?.lampOpen || hiding?.quiet === false) {
            this.wardrobePhase = "approaching";
            this.wardrobeTimer = 0;
            this.path = housePath(this.position, spot.front, closed);
            this.repath = REPATH;
            continue;
          }
          this.repath -= step;
          if (this.repath <= 0 || !this.path.length) {
            this.path = housePath(this.position, this.retreatTarget, closed);
            this.repath = REPATH;
          }
          this.follow(step * RETREAT_SPEED * ease);
          this.wardrobeTimer -= step;
          if (this.wardrobeTimer <= 0) {
            // Still hiding after she backed off: stalk back to listen at the slats again.
            this.wardrobePhase = "approaching";
            this.path = housePath(this.position, spot.front, closed);
            this.repath = REPATH;
          }
          continue;
        }

        if (this.wardrobePhase === "none") {
          if (
            !hiding?.concealed &&
            !hiding?.entering &&
            Math.abs(spot.front.y - this.position.y) < 1.15 &&
            Vector3.Distance(this.position, spot.front) < 0.75 &&
            openBetween(this.position, spot.front)
          ) {
            this.state = "caught";
            return;
          }
          this.wardrobePhase = "approaching";
          this.path = housePath(this.position, spot.front, closed);
          this.repath = REPATH;
        }

        if (this.wardrobePhase === "approaching") {
          this.repath -= step;
          if (this.repath <= 0 || !this.path.length) {
            this.path = housePath(this.position, spot.front, closed);
            this.repath = REPATH;
          }
          this.follow(step * escapePace(Vector3.Distance(this.position, spot.front)) * ease * 0.92);
          if (Vector3.Distance(this.position, spot.front) < 0.2 || !this.path.length) {
            if (Vector3.Distance(this.position, spot.front) < 0.25) {
              this.position.copyFrom(spot.front);
            }
            this.look(spot.at);
            if (!hiding?.entering) {
              this.wardrobePhase = "inspecting";
              this.wardrobeTimer = ESCAPE_INSPECT_SECONDS;
              this.path = [];
            }
          }
          continue;
        }

        if (this.wardrobePhase === "inspecting") {
          this.look(spot.at);
          if (hiding?.quiet === false || hiding?.lampOpen) {
            this.state = "caught";
            return;
          }
          this.wardrobeTimer -= step;
          if (this.wardrobeTimer <= 0) {
            const dNorth = Vector3.Distance(spot.front, ESCAPE_GHOST_SPAWN);
            const dHall = Vector3.Distance(spot.front, ESCAPE_HALL_SPAWN);
            this.retreatTarget.copyFrom(dNorth >= dHall ? ESCAPE_GHOST_SPAWN : ESCAPE_HALL_SPAWN);
            this.wardrobePhase = "retreating";
            this.wardrobeTimer = ESCAPE_RETREAT_SECONDS;
            this.exitedDuringRetreat = false;
            this.path = housePath(this.position, this.retreatTarget, closed);
            this.repath = REPATH;
          }
          continue;
        }
      } else if (this.wardrobePhase === "retreating") {
        // Sora stepped out of the wardrobe while the ghost backed away: give a short window to sprint.
        if (!this.exitedDuringRetreat) {
          this.exitedDuringRetreat = true;
          this.wardrobeTimer = Math.min(this.wardrobeTimer, ESCAPE_EXIT_GRACE);
        }
        if (this.contact(sora)) {
          this.state = "caught";
          return;
        }
        this.repath -= step;
        if (this.repath <= 0 || !this.path.length) {
          this.path = housePath(this.position, this.retreatTarget, closed);
          this.repath = REPATH;
        }
        this.follow(step * RETREAT_SPEED * ease);
        this.wardrobeTimer -= step;
        if (this.wardrobeTimer <= 0) {
          this.wardrobePhase = "none";
          this.path = [];
          this.repath = 0;
        }
        continue;
      } else if (this.wardrobePhase !== "none") {
        // Sora jumped out early while the ghost was approaching or inspecting.
        this.wardrobePhase = "none";
        this.wardrobeTimer = 0;
        this.path = [];
        this.repath = 0;
      }

      if (this.contact(sora)) {
        this.state = "caught";
        return;
      }
      this.repath -= step;
      if (this.repath <= 0 || !this.path.length) {
        this.path = housePath(this.position, sora, closed);
        this.repath = REPATH;
      }
      this.follow(step * escapePace(Vector3.Distance(this.position, sora)) * ease);
      if (this.contact(sora)) this.state = "caught";
    }
  }

  private follow(travel: number): void {
    while (this.path.length && travel > 0) {
      const delta = this.path[0].subtract(this.position);
      const distance = delta.length();
      if (distance > 1e-4) this.direction.copyFrom(delta).scaleInPlace(1 / distance);
      if (distance > travel) {
        this.position.addInPlace(delta.scale(travel / distance));
        return;
      }
      this.position.copyFrom(this.path[0]);
      travel -= distance;
      this.path.shift();
    }
  }

  private look(at: Vector3): void {
    const to = at.subtract(this.position);
    to.y = 0;
    if (to.lengthSquared() > 1e-4) this.direction.copyFrom(to).normalize();
  }

  private contact(sora: Vector3): boolean {
    return (
      Math.abs(sora.y - this.position.y) < 1.15 &&
      Vector3.Distance(this.position, sora) < ESCAPE_CATCH_DISTANCE &&
      openBetween(this.position, sora)
    );
  }
}
