import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { housePath, levelOf, openBetween } from "../data/houseNavigation";
import {
  hearingRadius,
  sightRange,
  throughDoorways,
  WALKER_CATCH_DISTANCE,
  WALKER_CHASE_SPEED,
  WALKER_HURRY_SPEED,
  WALKER_INVESTIGATE_SPEED,
  WALKER_LEAVING,
  WALKER_ROUTE,
  WALKER_SPEED,
  type WalkerAct,
} from "../data/walker";

export type WalkerState =
  | "idle"
  /** On her round. */
  | "walking"
  /** Going to a sound, or to where Sora went out of sight. */
  | "investigating"
  /** Stopped dead: she has seen Sora. */
  | "alerted"
  | "chasing"
  /** At the last place she knew of, turning, listening. */
  | "searching"
  /** Going to a shut wardrobe, then standing at its slats. */
  | "checking"
  /** She saw Sora get in. */
  | "ripping"
  | "caught"
  | "complete";

/** Sora, as she can be perceived this frame. */
export interface WalkerTarget {
  feet: Vector3;
  /** Shut in a wardrobe, the lamp out. */
  concealed?: boolean;
  /** The wardrobe Sora is in, or getting into or out of. */
  wardrobe?: { front: Vector3; at: Vector3 } | null;
  /** False once she has been heard inside it. */
  quiet?: boolean;
  lampOpen?: boolean;
  crouched?: boolean;
  trapdoorOpen?: boolean;
}

/** She stops, and turns her head, before she comes (s). */
const ALERT_SECONDS = 0.7;
/** She keeps knowing where Sora is this long after losing sight of her (s). */
const MEMORY_SECONDS = 2.6;
const SEARCH_SECONDS = 3.4;
/** How long she listens at a wardrobe: long enough for both haunted whispers (Sora's breath lasts 6.5 s). */
const CHECK_SECONDS = [5.1, 5.4] as const;
const CHECK_RANGE = 4.3;
const CHECK_AGAIN_AFTER = 24;
/** Seeing Sora this recently when the doors shut, she knows which wardrobe (s). */
const SAW_HER_HIDE = 0.9;
/** Her hands on the doors before they come open (s). */
const RIP_SECONDS = 0.5;
/** Sora out of the house: after this long she comes down for her (s)... */
const DRAWN_AFTER = 5;
/** ...and over the whole round no longer than this. */
const DRAWN_FOR = 70;
const DRAWN_RANGE = 48;
/** However it goes, she starts to leave by now (s). */
const LEAVES_AT = 230;
const REPATH = 0.3;

/**
 * The Preay in the house after Sok's record. She walks her round; she hears Sora's steps,
 * sees her lamp from across a room and Sora herself from close by, and then comes after
 * her through the doorways and down the stairs. Out of sight for a few seconds, Sora is
 * looked for where she was last seen, and any wardrobe near there is listened at.
 */
export class WalkerBrain {
  state: WalkerState = "idle";
  readonly position = WALKER_ROUTE[0].at.clone();
  direction = new Vector3(0, 0, -1);
  elapsed = 0;
  /** Counts each time she starts after Sora (for the shriek). */
  chases = 0;
  /** True once Sora has left an offering for the unnamed girl beside the brick well. */
  appeased = false;
  private routeIndex = 1;
  private pause = 0;
  private path: Vector3[] = [];
  private repath = 0;
  private timer = 0;
  private memory = 0;
  private sinceSeen = Infinity;
  private readonly lastKnown = new Vector3();
  private checks = 0;
  private sinceCheck = Infinity;
  private outside = 0;
  private drawn = 0;
  private trapdoorOpen = false;

  get active(): boolean {
    return this.state !== "idle" && this.state !== "caught" && this.state !== "complete";
  }
  get waiting(): boolean {
    return this.pause > 0 || this.state === "searching" || this.inspectingWardrobe;
  }
  /** After Sora, or about to be. */
  get hunting(): boolean {
    return this.state === "alerted" || this.state === "chasing" || this.state === "ripping";
  }
  /** True while she is standing right outside the louvred slats listening closely for Sora. */
  get inspectingWardrobe(): boolean {
    return this.state === "checking" && this.timer > 0;
  }

  /** What she is doing where she has stopped on her round (null walking, or listening). */
  get act(): WalkerAct | null {
    if (this.pause <= 0 || this.state !== "walking") return null;
    return WALKER_ROUTE[this.routeIndex - 1]?.act ?? null;
  }

  /** Seconds she has been stopped there. */
  get paused(): number {
    const total = WALKER_ROUTE[this.routeIndex - 1]?.pause ?? 0;
    return Math.max(0, total - this.pause);
  }

  start(): void {
    this.reset();
    this.position.copyFrom(WALKER_ROUTE[0].at);
    this.state = "walking";
  }

  reset(): void {
    this.state = "idle";
    this.elapsed = 0;
    this.chases = 0;
    this.routeIndex = 1;
    this.pause = 0;
    this.path = [];
    this.repath = 0;
    this.timer = 0;
    this.memory = 0;
    this.sinceSeen = Infinity;
    this.checks = 0;
    this.sinceCheck = Infinity;
    this.outside = 0;
    this.drawn = 0;
  }

  hear(at: Vector3, loudness: number, concealed: boolean): boolean {
    if (
      concealed ||
      (this.state !== "walking" && this.state !== "investigating" && this.state !== "searching") ||
      Math.abs(at.y - this.position.y) > 1.2 ||
      Vector3.Distance(at, this.position) > hearingRadius(loudness)
    )
      return false;
    if (this.state === "investigating" && Vector3.Distance(at, this.lastKnown) < 1.5) return false;
    this.investigate(at);
    return true;
  }

  /** Sends her to listen at a wardrobe (QA, or when Sora hides right in front of her). */
  beginWardrobeCheck(front: Vector3): void {
    if (!this.active) return;
    this.state = "checking";
    this.pause = 0;
    this.timer = 0;
    this.checks++;
    this.sinceCheck = 0;
    this.route(front);
    // Already there: straight to listening, or she would never "arrive".
    if (Vector3.Distance(this.position, front) < 0.05) this.path = [];
  }

  update(dt: number, sora: WalkerTarget): void {
    this.trapdoorOpen = !!sora.trapdoorOpen;
    // Small substeps preserve contact and the pauses across test / frame sizes.
    let remaining = Math.max(0, dt);
    while (remaining > 1e-9 && this.active) {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      this.step(step, sora);
    }
  }

  private step(step: number, sora: WalkerTarget): void {
    this.elapsed += step;
    this.sinceCheck += step;
    const concealed = !!sora.concealed;
    const seen = !concealed && this.sees(sora);
    this.sinceSeen = seen ? 0 : this.sinceSeen + step;
    this.noticeHiding(sora);

    if (this.contact(sora.feet, concealed)) {
      this.state = "caught";
      return;
    }
    if (seen && !this.hunting) {
      this.state = "alerted";
      this.timer = this.appeased ? ALERT_SECONDS * 1.45 : ALERT_SECONDS;
      this.pause = 0;
      this.path = [];
    }

    switch (this.state) {
      case "alerted":
        this.look(sora.feet);
        this.lastKnown.copyFrom(sora.feet);
        this.timer -= step;
        if (this.timer > 0) return;
        this.state = "chasing";
        this.chases++;
        this.timer = 0;
        this.memory = MEMORY_SECONDS;
        this.repath = 0;
        return;
      case "chasing":
        this.chase(step, sora, seen);
        break;
      case "ripping":
        this.rip(step, sora);
        break;
      case "checking":
        this.check(step, sora);
        break;
      case "searching":
        this.search(step, sora);
        break;
      case "investigating":
        if (this.follow(step, WALKER_INVESTIGATE_SPEED)) {
          this.state = "searching";
          this.timer = SEARCH_SECONDS;
        }
        break;
      case "walking":
        this.walk(step, sora);
        break;
    }
    if (this.active && this.contact(sora.feet, concealed)) this.state = "caught";
  }

  /** Did she see Sora get into that wardrobe? */
  private noticeHiding(sora: WalkerTarget): void {
    if (!sora.wardrobe || this.state !== "chasing" || this.sinceSeen > SAW_HER_HIDE) return;
    this.state = "ripping";
    this.timer = 0;
    this.route(sora.wardrobe.front);
  }

  private chase(step: number, sora: WalkerTarget, seen: boolean): void {
    if (seen) this.memory = MEMORY_SECONDS;
    else this.memory -= step;
    // She still knows, for a moment, which way Sora went; not through a wardrobe's doors.
    if (this.memory > 0 && !sora.concealed)
      this.lastKnown.copyFrom(sora.wardrobe?.front ?? sora.feet);
    this.repath -= step;
    if (this.repath <= 0) this.route(this.lastKnown);
    const ahead = Vector3.Distance(this.position, sora.feet);
    const scale = this.appeased ? 0.82 : 1;
    const arrived = this.follow(
      step,
      (ahead > 8 ? WALKER_HURRY_SPEED : WALKER_CHASE_SPEED) * scale,
    );
    if (arrived && this.memory <= 0) {
      this.state = "searching";
      this.timer = SEARCH_SECONDS;
    }
  }

  private rip(step: number, sora: WalkerTarget): void {
    if (!sora.wardrobe) {
      // Sora got out again before she reached it.
      this.state = "chasing";
      this.memory = MEMORY_SECONDS;
      this.repath = 0;
      return;
    }
    if (this.timer > 0) {
      this.look(sora.wardrobe.at);
      this.timer -= step;
      if (this.timer <= 0) this.state = "caught";
      return;
    }
    if (this.follow(step, WALKER_CHASE_SPEED)) this.timer = RIP_SECONDS;
  }

  private check(step: number, sora: WalkerTarget): void {
    if (this.timer > 0) {
      if (sora.wardrobe) this.look(sora.wardrobe.at);
      if (sora.quiet === false) {
        this.state = "caught";
        return;
      }
      this.timer -= step;
      if (this.timer <= 0) {
        this.timer = 0;
        this.resume();
      }
      return;
    }
    if (this.follow(step, WALKER_INVESTIGATE_SPEED)) {
      const base = CHECK_SECONDS[Math.min(this.checks, CHECK_SECONDS.length) - 1];
      this.timer = this.appeased ? base * 0.65 : base;
    }
  }

  private search(step: number, sora: WalkerTarget): void {
    if (this.listenNearby(sora, 7)) return;
    this.timer -= step;
    // Turning where she stands, one way and then the other.
    const turn = step * 1.5 * (this.timer > SEARCH_SECONDS * 0.6 ? 1 : -1);
    const { x, z } = this.direction;
    this.direction.set(
      x * Math.cos(turn) + z * Math.sin(turn),
      0,
      z * Math.cos(turn) - x * Math.sin(turn),
    );
    if (this.timer <= 0) this.resume();
  }

  private walk(step: number, sora: WalkerTarget): void {
    if (this.listenNearby(sora, CHECK_RANGE)) return;
    // Sora has gone out of the house: she comes down for her.
    const out = levelOf(sora.feet) === "ground" || sora.feet.z > -11;
    this.outside = out && !sora.concealed ? this.outside + step : 0;
    if (this.outside > DRAWN_AFTER && this.drawn < DRAWN_FOR && this.elapsed > 12) {
      this.outside = 0;
      this.drawn += DRAWN_AFTER;
      const way = housePath(this.position, sora.feet, this.closed);
      const far = this.length(way);
      // Not away from the farm.
      if (far < DRAWN_RANGE) {
        this.drawn += far / WALKER_INVESTIGATE_SPEED;
        this.investigate(sora.feet);
        return;
      }
    }
    if (this.elapsed > LEAVES_AT && this.routeIndex < WALKER_LEAVING) {
      this.pause = 0;
      this.routeIndex = WALKER_LEAVING;
      this.path = [];
    }
    if (this.pause > 0) {
      this.pause = Math.max(0, this.pause - step);
      return;
    }
    const stop = WALKER_ROUTE[this.routeIndex];
    if (!this.path.length) {
      // From stop to stop in a straight line, as they were laid out.
      const before = WALKER_ROUTE[this.routeIndex - 1].at;
      if (Vector3.Distance(this.position, before) < 0.05) this.path = [stop.at.clone()];
      else this.route(stop.at);
    }
    if (!this.follow(step, WALKER_SPEED)) return;
    this.pause = stop.pause ?? 0;
    this.routeIndex++;
    if (this.routeIndex >= WALKER_ROUTE.length) this.state = "complete";
  }

  /** An occupied wardrobe within reach: she stops to listen at it, twice at most. */
  private listenNearby(sora: WalkerTarget, range: number): boolean {
    if (!sora.concealed || !sora.wardrobe || this.checks >= CHECK_SECONDS.length) return false;
    if (this.sinceCheck < CHECK_AGAIN_AFTER) return false;
    const front = sora.wardrobe.front;
    if (
      Math.abs(this.position.y - front.y) > 1 ||
      Vector3.Distance(this.position, front) > range ||
      (range <= CHECK_RANGE && !throughDoorways(this.position, front))
    )
      return false;
    this.beginWardrobeCheck(front);
    return true;
  }

  private investigate(at: Vector3): void {
    this.state = "investigating";
    this.pause = 0;
    this.timer = 0;
    this.lastKnown.copyFrom(at);
    this.route(at);
  }

  /** Back to her round, at the nearest point of it still ahead. */
  private resume(): void {
    this.state = "walking";
    this.pause = 0;
    let shortest = Infinity;
    const from = Math.max(1, this.routeIndex);
    // Not past the next place she stops at: what she does there is part of the round.
    let last = from;
    while (last < WALKER_ROUTE.length - 1 && !WALKER_ROUTE[last].pause) last++;
    for (let i = from; i <= last; i++) {
      const way = housePath(this.position, WALKER_ROUTE[i].at, this.closed);
      const total = this.length(way);
      if (total < shortest - 0.01) {
        shortest = total;
        this.routeIndex = i;
        this.path = way;
      }
    }
  }

  private get closed(): ("trapdoor" | "kitchen")[] {
    return this.trapdoorOpen ? [] : ["trapdoor"];
  }

  private route(to: Vector3): void {
    this.path = housePath(this.position, to, this.closed);
    this.repath = REPATH;
  }

  private length(way: readonly Vector3[]): number {
    return way.reduce((sum, p, k) => sum + Vector3.Distance(p, k ? way[k - 1] : this.position), 0);
  }

  /** Along her way; true once she is at its end. */
  private follow(step: number, speed: number): boolean {
    let travel = step * speed;
    while (this.path.length && travel > 0) {
      const delta = this.path[0].subtract(this.position);
      const distance = delta.length();
      if (distance > 1e-4) this.direction.copyFrom(delta).scaleInPlace(1 / distance);
      if (distance > travel) {
        this.position.addInPlace(delta.scale(travel / distance));
        return false;
      }
      this.position.copyFrom(this.path[0]);
      travel -= distance;
      this.path.shift();
    }
    return !this.path.length;
  }

  private look(at: Vector3): void {
    const to = at.subtract(this.position);
    to.y = 0;
    if (to.lengthSquared() > 1e-4) this.direction.copyFrom(to).normalize();
  }

  private sees(sora: WalkerTarget): boolean {
    const to = sora.feet.subtract(this.position);
    const distance = to.length();
    const ahead = distance < 0.01 || Vector3.Dot(to.scale(1 / distance), this.direction) > 0.2;
    return (
      distance < sightRange(!!sora.lampOpen, !!sora.crouched, ahead || this.state === "chasing") &&
      openBetween(this.position, sora.feet)
    );
  }

  private contact(sora: Vector3, concealed: boolean): boolean {
    return (
      Math.abs(sora.y - this.position.y) < 1 &&
      Vector3.Distance(this.position, sora) < (concealed ? 0.43 : WALKER_CATCH_DISTANCE) &&
      (concealed || openBetween(this.position, sora))
    );
  }
}
