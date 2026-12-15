import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * - `press`: behind Sora, a little slower than she can run.
 * - `surge`: she closes the gap all at once, almost has her, and is left behind again.
 * - `vanish`: Sora looks away; the red light climbs and goes out, and there is no sound.
 * - `burst`: out of the dark ahead of Sora, screaming past her face.
 * - `search`: Sora has gone still in the dark; she hangs over her, feeling for her.
 */
export type HuntPhase = "press" | "surge" | "vanish" | "burst" | "search";

/** What she can tell of Sora this frame. */
export interface HuntSense {
  eye: Vector3;
  /** Metres a second over the ground. */
  speed: number;
  /** The way Sora faces, level. */
  facing: { x: number; z: number };
  looking: boolean;
  lampOpen: boolean;
  /** Crouched, or standing quite still. */
  low: boolean;
  /** Open sky there: somewhere she can come from. */
  clear: (x: number, z: number) => boolean;
}

/** How near she must be to take Sora (m). */
export const KRASUE_CATCH_RANGE = 1.45;
/** Seconds Sora must stay still in the dark for her to give up. */
export const KRASUE_HUNT_HIDE_SECONDS = 7;
/** The longest a chase lasts in the open (s), searching aside. */
export const KRASUE_HUNT_MAX_SECONDS = 34;

const PRESS = 3.5;
const PRESS_LAMP = 3.95;
const SURGE = 6;
/** Sora, as long as she keeps moving, is let go again at this distance (m): felt, not caught. */
const SURGE_ENDS = 2.2;
/** Sora runs at 4.25 m/s, walks at 2.45 (or when she is out of breath), creeps at 1.35. */
const GETTING_AWAY = 1.8;
const SURGE_FIRST = 2.4;
const VANISH_FIRST = 6.5;
/** Seconds her light takes to climb away and go out. */
const VANISH_CLIMB = 0.45;
const BURST_SPEED = 10.5;
/** She hangs where she appeared for this long: time to see her, not to think. */
const BURST_HANG = 0.24;
/** How far to the side of Sora's face she passes (m). */
const BURST_MISS = 1;
/** Still for this long, and she has lost her. */
const LOSES_HER = 0.35;
/** Between these seconds of the search she comes down to Sora's face. */
export const SEARCH_LEANS = [3.2, 5.2] as const;

/** The chase itself, once she hunts: pure, so that it can be tested. */
export class KrasueHunt {
  phase: HuntPhase = "press";
  /** Counted, so that the encounter can sound each one once. */
  surges = 0;
  vanishes = 0;
  bursts = 0;
  searches = 0;
  /** Sora moved, or lit her lamp, as she was searched for. */
  found = 0;
  private age = 0;
  private total = 0;
  private still = 0;
  private stirred = 0;
  private speed = PRESS;
  private nextSurge = SURGE_FIRST;
  private nextVanish = VANISH_FIRST;
  /** She falls back for this long after a surge or a burst (s). */
  private spent = 0;
  /** No catch before this much of the phase has gone by (s). */
  private grace = 0;
  private bearing = 0;
  private side: -1 | 1 = 1;
  private committed = false;
  /** Sora's own movement (m/s), from one step to the next. */
  private readonly going = new Vector3();
  private readonly was = new Vector3(NaN, NaN, NaN);
  private readonly heading = new Vector3(0, 0, 1);

  begin(): void {
    this.enter("press");
    this.total = 0;
    this.still = 0;
    this.speed = PRESS;
    this.nextSurge = SURGE_FIRST;
    this.nextVanish = VANISH_FIRST;
    this.spent = 0;
    this.grace = 0;
    this.was.setAll(NaN);
    this.going.setAll(0);
  }

  /** In the dark somewhere: not to be drawn, nor heard. */
  get unseen(): boolean {
    return this.phase === "vanish" && this.age >= VANISH_CLIMB;
  }

  /** How long Sora has been still (s). */
  get hiding(): number {
    return this.still;
  }

  /** Her face is at Sora's. */
  get leaning(): boolean {
    return (
      this.phase === "search" && this.still >= SEARCH_LEANS[0] && this.still <= SEARCH_LEANS[1]
    );
  }

  /** The colour of her light: 1 hunting, dulled as she searches, nothing as she climbs away. */
  get redness(): number {
    return this.phase === "search" ? 0.42 : 1;
  }

  /** Runs on by `dt`, moving `at` and turning `towards`. */
  step(dt: number, s: HuntSense, at: Vector3, towards: Vector3): "on" | "lost" | "caught" {
    this.age += dt;
    if (dt > 0 && !Number.isNaN(this.was.x))
      this.going
        .copyFrom(s.eye)
        .subtractInPlace(this.was)
        .scaleInPlace(1 / dt);
    this.was.copyFrom(s.eye);
    const quiet = !s.lampOpen && s.low && s.speed < 0.55;
    if (this.phase === "search") return this.search(dt, s, quiet, at, towards);

    this.total += dt;
    if (this.total >= KRASUE_HUNT_MAX_SECONDS) return "lost";
    this.still = quiet ? this.still + dt : 0;
    // A scream already on its way finishes; anything else gives way to the search.
    if (this.phase !== "burst" && this.still >= LOSES_HER) {
      if (this.unseen) this.place(s, at, Math.PI, 8, 2.6, false);
      this.searches++;
      this.bearing = Math.atan2(at.x - s.eye.x, at.z - s.eye.z);
      this.stirred = 0;
      this.enter("search");
      return "on";
    }
    if (this.phase === "vanish") this.vanish(dt, s, at, towards);
    else if (this.phase === "burst") this.burst(dt, s, at, towards);
    else return this.press(dt, s, at, towards);
    return "on";
  }

  private press(dt: number, s: HuntSense, at: Vector3, towards: Vector3): "on" | "caught" {
    const gap = Vector3.Distance(at, s.eye);
    const fleeing = s.speed > GETTING_AWAY;
    this.spent = Math.max(0, this.spent - dt);
    this.nextSurge -= dt;
    if (this.phase === "press" && this.nextSurge <= 0 && gap > SURGE_ENDS + 0.8) {
      this.surges++;
      this.enter("surge");
    }
    if (this.phase === "surge" && ((fleeing && gap < SURGE_ENDS) || this.age > 3)) {
      this.spent = 1.5;
      this.nextSurge = 3.4 + 2.4 * this.chance(this.surges);
      this.enter("press");
    }
    // Only behind her back, and only while she runs: she looks round, and nothing is there.
    if (
      this.phase === "press" &&
      this.total >= this.nextVanish &&
      !s.looking &&
      s.speed > 1.5 &&
      gap > 3
    ) {
      this.vanishes++;
      this.enter("vanish");
      return "on";
    }
    const want =
      this.phase === "surge"
        ? SURGE
        : this.spent > 0
          ? 2.2
          : (s.lampOpen ? PRESS_LAMP : PRESS) + (gap > 11 ? 0.45 : 0);
    this.speed +=
      (want - this.speed) *
      Math.min(1, dt * (this.phase === "surge" ? 4.5 : this.spent > 0 ? 9 : 3));
    const sway =
      Math.sin(this.total * 3.3) * Math.min(0.65, gap * 0.075) * (this.phase === "surge" ? 0.3 : 1);
    const goal = new Vector3(
      s.eye.x - towards.z * sway,
      s.eye.y + 0.14 + Math.sin(this.total * 2.6) * 0.15,
      s.eye.z + towards.x * sway,
    );
    fly(at, towards, goal, dt * this.speed);
    this.grace = Math.max(0, this.grace - dt);
    // As she falls back from a surge, Sora may still drop and go still: the one moment for it.
    const spared = this.grace > 0 || (this.spent > 0 && this.still > 0);
    return !spared && Vector3.Distance(at, s.eye) <= KRASUE_CATCH_RANGE ? "caught" : "on";
  }

  private vanish(dt: number, s: HuntSense, at: Vector3, towards: Vector3): void {
    if (this.age < VANISH_CLIMB) {
      at.y += 9 * dt;
      at.addInPlaceFromFloats(-towards.x * 2 * dt, 0, -towards.z * 2 * dt);
      return;
    }
    // Over Sora somewhere, until it is time.
    at.set(s.eye.x, s.eye.y + 9, s.eye.z);
    const silence = VANISH_CLIMB + 1.3 + 0.9 * this.chance(this.vanishes + 7);
    if (this.age < silence) return;
    this.side = this.chance(this.vanishes + 3) > 0.5 ? 1 : -1;
    for (const metres of [10, 7.5])
      for (const turn of [0.3 * this.side, -0.3 * this.side, 0.6, -0.6, 0])
        if (this.place(s, at, turn, metres, 0.7, true)) {
          this.bursts++;
          this.committed = false;
          this.heading.copyFrom(s.eye).subtractInPlace(at).normalize();
          towards.copyFrom(this.heading);
          this.enter("burst");
          return;
        }
    // Walls all round ahead of her: from behind, then.
    if (this.age < silence + 1.2) return;
    this.place(s, at, Math.PI, 8, 0.9, false);
    this.settle(0.4);
  }

  /**
   * Puts her `metres` off, `turn` radians round from the way Sora faces, with nothing between
   * them. With no such place: false if it `must` be so, or as near to it as there is room.
   */
  private place(
    s: HuntSense,
    at: Vector3,
    turn: number,
    metres: number,
    above: number,
    must: boolean,
  ): boolean {
    const yaw = Math.atan2(s.facing.x, s.facing.z) + turn;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    for (const k of [0.3, 0.55, 0.8, 1])
      if (!s.clear(s.eye.x + dx * metres * k, s.eye.z + dz * metres * k)) {
        if (must) return false;
        metres *= k * 0.7;
        break;
      }
    at.set(s.eye.x + dx * metres, s.eye.y + above, s.eye.z + dz * metres);
    return true;
  }

  private burst(dt: number, s: HuntSense, at: Vector3, towards: Vector3): void {
    const to = s.eye.subtract(at);
    if (this.age < BURST_HANG) {
      towards.copyFrom(to).normalize();
      return;
    }
    if (!this.committed) {
      // Past her face, not into it: beside where Sora will be by then.
      const flat = Math.hypot(to.x, to.z) || 1;
      const closing = BURST_SPEED - (this.going.x * to.x + this.going.z * to.z) / flat;
      const then = flat / Math.max(4, closing);
      const goal = new Vector3(
        s.eye.x + this.going.x * then + (to.z / flat) * BURST_MISS * this.side,
        s.eye.y + 0.18,
        s.eye.z + this.going.z * then - (to.x / flat) * BURST_MISS * this.side,
      );
      this.heading.copyFrom(goal.subtractInPlace(at)).normalize();
      if (flat < 3.4) this.committed = true;
    }
    towards.copyFrom(this.heading);
    at.addInPlace(this.heading.scale(BURST_SPEED * dt));
    if (this.committed) at.y = Math.max(s.eye.y - 0.1, at.y);
    const behind = Vector3.Dot(at.subtract(s.eye), this.heading);
    if (behind > 6 || this.age > 2.6) this.settle(1.7);
  }

  private search(
    dt: number,
    s: HuntSense,
    quiet: boolean,
    at: Vector3,
    towards: Vector3,
  ): "on" | "lost" {
    this.stirred = quiet ? Math.max(0, this.stirred - dt) : this.stirred + dt;
    if (s.lampOpen || this.stirred > 0.2) {
      this.found++;
      this.still = 0;
      this.speed = 2.6;
      this.settle(1.2);
      this.grace = 0.55;
      return "on";
    }
    this.still += dt;
    if (this.still >= KRASUE_HUNT_HIDE_SECONDS) return "lost";
    // Round Sora, low, and lower; then down in front of her, face to face.
    const ahead = Math.atan2(s.facing.x, s.facing.z);
    const off = Math.atan2(Math.sin(ahead - this.bearing), Math.cos(ahead - this.bearing));
    if (this.leaning) this.bearing += off * Math.min(1, dt * 3);
    // From wherever she lost her, to the edge of what Sora sees by the time she leans in.
    else if (this.still < SEARCH_LEANS[0] && Math.abs(off) > 0.5)
      this.bearing += Math.sign(off) * Math.min(1.5 * dt, Math.abs(off) - 0.5);
    else this.bearing += 0.45 * this.side * dt;
    const radius = this.leaning ? 0.95 : 1.9;
    const goal = new Vector3(
      s.eye.x + Math.sin(this.bearing) * radius,
      s.eye.y + (this.leaning ? 0.14 : 0.85) + 0.07 * Math.sin(this.age * 1.9),
      s.eye.z + Math.cos(this.bearing) * radius,
    );
    const far = Vector3.Distance(at, goal);
    const most = this.leaning ? 1.5 : 6.5;
    fly(at, towards, goal, dt * Math.min(most, 0.35 + far * 1.5));
    towards.copyFrom(s.eye).subtractInPlace(at).normalize();
    return "on";
  }

  /** Back behind Sora, with the next surge `seconds` away. */
  private settle(seconds: number): void {
    this.enter("press");
    this.nextSurge = seconds;
    this.nextVanish = Math.max(
      this.nextVanish,
      this.total + 8.5 + 4 * this.chance(this.bursts + this.found),
    );
  }

  private enter(phase: HuntPhase): void {
    this.phase = phase;
    this.age = 0;
  }

  /** 0–1, and the same for the same hunt: tests can rely on it. */
  private chance(n: number): number {
    const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453;
    return x - Math.floor(x);
  }
}

function fly(at: Vector3, towards: Vector3, goal: Vector3, metres: number): void {
  const delta = goal.subtract(at);
  const length = delta.length();
  if (length > 1e-4) towards.copyFrom(delta).scaleInPlace(1 / length);
  at.addInPlace(delta.scaleInPlace(Math.min(1, metres / Math.max(0.001, length))));
}
