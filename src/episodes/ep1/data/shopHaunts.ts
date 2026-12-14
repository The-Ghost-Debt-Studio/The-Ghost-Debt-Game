import { easeBetween } from "@/shared/motion/spring";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { flatDistance, onGround } from "./villageHaunts";

/**
 * The road's empty shops (the user, December 12, 2026: "Haunted without using ghost model?",
 * "What about related to sound or shadow?", "build these four with that shadow rule"). Nobody is
 * ever seen in them, only what they do:
 * - steps: wet feet on the veranda boards behind Sora, one step more than hers;
 * - barber: the chair is empty, its shadow on the wall is not, and it is cutting its hair;
 * - tailor: someone sews behind the bamboo blind, over an empty porch;
 * - lamps: the last gate number found, the shops go dark one by one, towards her.
 *
 * They answer what Sora does, never a clock (the user, December 13, 2026: "It start to haunted when
 * I already leave the shop"): each is already going on as she comes up, changes as she looks, turns
 * her back, comes nearer or goes, and is over, or has not happened, by the time she has left.
 *
 * The shadow rule: a long-haired shadow is always Chanthou's; the Neak Ta's is huge and still.
 *
 * Babylon space, metres. Everything here is pure (tests/unit/shopHaunts.test.ts).
 */

interface Flat {
  x: number;
  z: number;
}
interface Feet extends Flat {
  y: number;
}

/** The road and its shops lie north of the farmstead's gate. */
export const ROAD_FROM_Z = 41.2;
/** Where each shop's floor is, in the level's order; 5 is the barber's, 7 the tailor's. */
export const SHOPS: readonly Vector3[] = [
  new Vector3(-0.53, 0.3, 60.52),
  new Vector3(-12.6, 0.3, 58.6),
  new Vector3(12.57, 0.04, 60.98),
  new Vector3(-24.82, 0.07, 60.32),
  new Vector3(25.5, 0.1, 59.6),
  new Vector3(11.63, 0.46, 43.5),
  new Vector3(-11.56, 0.06, 42.56),
  new Vector3(24.86, 0.51, 43.45),
];
/** The lamp where the lane meets the road, by the gate: the one that stays. */
export const JUNCTION_LAMP = "vroad_junction";

/** The shop whose ground a lamp or a bulb stands on. */
export function shopAt(at: Flat): number {
  let best = 0;
  for (let i = 1; i < SHOPS.length; i++)
    if (flatDistance(at, SHOPS[i]) < flatDistance(at, SHOPS[best])) best = i;
  return best;
}

// -------------------------------------------------------------------- the clips

/** tools/characters/build-shop-shadow.py: seconds. */
export const SHADOW_CLIPS = { cut: 6, heed: 6, sew: 2.4, lift: 6 } as const;
/** When the scissors close, in `cut`. */
export const SNIPS = [1.3, 2.9, 4.5] as const;

/** How many of the clip's snips fall in (`from`, `to`], over a loop's end too. */
export function snipsBetween(from: number, to: number): number {
  let n = 0;
  const loop = SHADOW_CLIPS.cut;
  for (let k = Math.floor(from / loop); k <= Math.floor(to / loop); k++)
    for (const s of SNIPS) {
      const at = k * loop + s;
      if (at > from && at <= to) n++;
    }
  return n;
}

// ------------------------------------------------------------------- the barber

export const BARBER = {
  /** The floor under her hips: the chair by the bare wall. */
  seat: new Vector3(12.25, 0.464, 43.31),
  /** She faces the mirror. */
  yaw: Math.PI,
  /** The oil lamp, left burning on the seat of the other chair: its foot, and its flame over it. */
  lamp: new Vector3(10.91, 1.115, 43.3),
  flame: 0.43,
  /** The middle of the shadow, on the boards. */
  wall: new Vector3(14.35, 1.6, 43.1),
} as const;

/** Coming up to the barber's: the scissors are at work before she is there. */
export function barberNear(feet: Feet): boolean {
  return Math.abs(feet.x - 11.63) < 8 && feet.z > 42 && feet.z < 53;
}

/** Sora is on the barber's boards (they end at z 47.2). */
export function barberInside(feet: Feet): boolean {
  return Math.abs(feet.x - 11.63) < 4.2 && feet.z > 42 && feet.z < 46.95;
}

/** From where the shadow on the wall can be made out. */
export function barberWatched(feet: Feet): boolean {
  return flatDistance(feet, BARBER.wall) < 6.2 && feet.z < 46.6;
}

/** Seconds. */
export const BARBER_TIMES = {
  /** Her eyes on the shadow for this long, and it knows. */
  notice: 0.35,
  /** Or she has been inside for this long without finding it. */
  lingers: 5,
  /** Where in `heed` it begins, and how fast it is played: its face is round at `turned`. */
  from: 1.6,
  pace: 1.7,
  turned: 2.2,
  /** It looks at her, and there is not a sound. */
  stare: 0.75,
  /** It comes: the shadow is all at once the whole wall. The lamp lasts no longer than that. */
  looms: 0.34,
  /** The lamp goes out. */
  out: 0.22,
  /** Dark. */
  dark: 1.5,
  /** And burns up again: an empty chair. */
  back: 1.6,
} as const;
/** This near the wall, it does not wait (m). */
export const BARBER_TOO_NEAR = 2.3;

export interface Doing {
  /** She has her eyes on it. */
  looking: boolean;
  /** She is still in the shop. */
  inside: boolean;
  /** She has walked right up to it. */
  close: boolean;
  /** The radio is knocking out its number: nothing may be laid over that. */
  held: boolean;
}

/**
 * When whoever is in the chair moves, by what Sora does: `comes` while she looks; `behind` the
 * moment she turns her back or steps off the boards; `gone` if she left while the radio knocked.
 */
export class Stalk {
  static readonly turnedAway = 0.4;
  static readonly afterKnocks = 0.5;
  private since = 0;
  private unseen = 0;
  private seen = false;
  private quiet: number = Stalk.afterKnocks;

  step(dt: number, { looking, inside, close, held }: Doing): "comes" | "behind" | "gone" | null {
    this.since += dt;
    if (!inside) return held ? "gone" : "behind";
    if (held) {
      this.quiet = this.unseen = 0;
      return null;
    }
    this.quiet += dt;
    this.unseen = looking ? 0 : this.unseen + dt;
    this.seen ||= looking;
    if (this.quiet < Stalk.afterKnocks) return null;
    const ready = this.since >= BARBER_TIMES.turned + BARBER_TIMES.stare;
    if (this.unseen >= Stalk.turnedAway && (this.seen || ready)) return "behind";
    return looking && (close || ready) ? "comes" : null;
  }
}

// ------------------------------------------------------------------- the tailor

export const TAILOR = {
  /** The middle of the bamboo blind, and its size. */
  blind: new Vector3(25.97, 2.22, 46.92),
  width: 2.07,
  height: 1.02,
  /** Where the machine is heard. */
  machine: new Vector3(26.4, 1.35, 45.2),
} as const;

/** On the road, near enough to hear the machine. `on`: it is running, and runs a little farther. */
export function tailorNear(feet: Feet, on = false): boolean {
  return onGround(feet) && feet.z > 47 && flatDistance(feet, TAILOR.blind) < (on ? 21 : 18);
}

export const TAILOR_TIMES = {
  /** The lamp behind the blind comes up. */
  rise: 1.2,
  /** Her eyes on it for this long, and the machine stops dead. */
  notice: 0.6,
  /** Looked away from for this long, it starts again; `again`: and then it knows her sooner. */
  away: 0.7,
  again: 0.2,
  /** Where in `lift` it begins, and how fast it is played: the face is to the blind at `turned`. */
  from: 1,
  pace: 1.7,
  turned: 1.9,
  stare: 0.6,
  looms: 0.4,
  out: 0.3,
} as const;
/** Come this near, it does not wait for anything (m). */
export const TAILOR_TOO_NEAR = 5;

// --------------------------------------------------------------------- the steps

/** Behind the shops' posts the floor is boards: where wet feet can be heard behind hers. */
export function onVeranda(feet: Feet): boolean {
  return feet.z > ROAD_FROM_Z && feet.y < 1.2;
}

export const STEPS = {
  /** Her own steps on the boards before the others are there. */
  before: 2,
  /** Never longer between two steps of a walk (s). */
  stride: 1.1,
  /** The other foot falls this long after hers (s)... */
  late: 0.31,
  /** ...this far behind her (m)... */
  behind: 1.9,
  /** ...and when she has stopped for this long, once more (s), nearer (m). */
  stopped: 0.78,
  nearer: 1.15,
  /** She may stop and listen this many times, and walk this many steps, before it ends by itself. */
  stops: 3,
  most: 26,
  /** Off the boards, or standing, for this long: whoever it was has gone (s). */
  gone: 3,
} as const;

export type EchoStep = "with" | "extra";

/**
 * Wet feet that walk when Sora walks and stop one step after her. Told of her steps (`step`) and
 * of time (`update`); says when one of the others falls.
 */
export class EchoWalk {
  private steps = 0;
  private sinceStep = Infinity;
  private due: number[] = [];
  private owed = false;
  /** Echoed steps so far, and the times she has stopped to hear one more. */
  echoed = 0;
  extras = 0;

  /** The others are walking behind her. */
  get following(): boolean {
    return this.echoed > 0;
  }

  get done(): boolean {
    return this.extras >= STEPS.stops || this.echoed >= STEPS.most;
  }

  /** They walked with her, and it has been quiet since. */
  get left(): boolean {
    return this.following && this.sinceStep >= STEPS.gone;
  }

  /** `free`: nothing else is going on, and they may begin. */
  step(free: boolean): void {
    this.steps = this.sinceStep <= STEPS.stride ? this.steps + 1 : 1;
    this.sinceStep = 0;
    if (this.done || this.steps <= STEPS.before) return;
    if (!this.following && !free) return;
    this.due.push(STEPS.late);
    this.owed = true;
  }

  update(dt: number): EchoStep | null {
    this.sinceStep += dt;
    let fell: EchoStep | null = null;
    this.due = this.due.map((t) => t - dt);
    if (this.due.length && this.due[0] <= 0) {
      this.due.shift();
      this.echoed++;
      fell = "with";
    } else if (this.owed && this.following && this.sinceStep >= STEPS.stopped) {
      this.owed = false;
      this.extras++;
      fell = "extra";
    }
    return fell;
  }
}

/** Sora has turned round to look at what is behind her: `walked` is the way she was going. */
export function turnedRound(forward: Flat, walked: Flat): boolean {
  const f = Math.hypot(forward.x, forward.z);
  const w = Math.hypot(walked.x, walked.z);
  if (f < 1e-4 || w < 1e-4) return false;
  return (forward.x * walked.x + forward.z * walked.z) / (f * w) < -0.45;
}

// --------------------------------------------------------------------- the lamps

export const GATE_CLUES = [
  "ep1.clue.noodleCalendar",
  "ep1.clue.barberKnocks",
  "ep1.clue.motoLedger",
] as const;

export const LAMPS = {
  /** After the last number is put away (s). */
  wait: 1,
  /** From one shop to the next: slow at first, then coming on (s). Never a strobe. */
  first: 1,
  last: 0.55,
  /** How long one takes to die (s). */
  dies: 0.55,
  /** The gate's lamp sinks with the last, and holds (s)... */
  holds: 1.3,
  /** ...goes out as well, for this long (s)... */
  black: 0.7,
  /** ...and comes back. */
  junction: 3.4,
} as const;

/** The shops in the order they go dark: the farthest from Sora first, hers last. */
export function darkOrder(feet: Flat): number[] {
  return SHOPS.map((_, i) => i).sort(
    (a, b) => flatDistance(feet, SHOPS[b]) - flatDistance(feet, SHOPS[a]),
  );
}

/** When the `i`th of them goes (s from the first). */
export function darkAt(i: number): number {
  const n = SHOPS.length - 1;
  let t = 0;
  for (let k = 0; k < i; k++) t += LAMPS.first + ((LAMPS.last - LAMPS.first) * k) / (n - 1);
  return t;
}

/** 0–1: how bright a lamp is `t` seconds after it begins to die: it sinks, catches once, and goes. */
export function dyingLamp(t: number): number {
  const u = t / LAMPS.dies;
  if (u <= 0) return 1;
  if (u >= 1) return 0;
  const sink = 1 - u;
  const caught = 0.45 * Math.max(0, 1 - Math.abs(u - 0.62) / 0.2);
  return Math.min(1, sink * sink * (1 - caught) + caught);
}

/** The gate's own lamp, 0-1, `t` seconds after the last shop is dark. */
export function junctionLamp(t: number): number {
  const low = 1 - 0.8 * easeBetween(0, 0.5, t);
  if (t < LAMPS.holds) return low;
  return easeBetween(LAMPS.holds + LAMPS.black, LAMPS.junction, t);
}

/** Initial grid voltage brownout stutter warning across all shops before the cascade begins (s). */
export const BROWNOUT_DURATION = 0.48;

/**
 * 0–1.2: whole-street mains brownout stutter during `[0, BROWNOUT_DURATION]`, warning Sora
 * immediately that the village road's electricity is failing.
 */
export function brownoutLevel(t: number): number {
  if (t <= 0 || t >= BROWNOUT_DURATION) return 1;
  const u = t / BROWNOUT_DURATION;
  if (u < 0.24) return 1 - 0.72 * easeBetween(0, 0.24, u);
  if (u < 0.46) return 0.28 + 0.9 * easeBetween(0.24, 0.46, u);
  if (u < 0.72) return 1.18 - 0.86 * easeBetween(0.46, 0.72, u);
  return 0.32 + 0.68 * easeBetween(0.72, 1, u);
}

/**
 * When the `i`th shop's breaker trips during the rolling road blackout (s from blackout start):
 * starts right after the brownout warning and accelerates down the street toward Sora.
 */
export function blackoutShopAt(i: number): number {
  const n = SHOPS.length - 1;
  let t = BROWNOUT_DURATION;
  for (let k = 0; k < i; k++) t += 0.76 + ((0.38 - 0.76) * k) / (n - 1);
  return t;
}

/** How long a single shop takes to arc-surge and snap pitch black (s). */
export const SURGE_DIES = 0.32;

/**
 * 0–1.6: sharp electrical short-circuit surge flare (`1.55x`) followed by a breaker snap to `0`,
 * making every shop power failure unmistakably noticeable down the village road.
 */
export function surgingLamp(t: number): number {
  if (t <= 0) return 1;
  if (t >= SURGE_DIES) return 0;
  const u = t / SURGE_DIES;
  if (u < 0.22) return 1 - 0.62 * easeBetween(0, 0.22, u);
  if (u < 0.46) return 0.38 + 1.17 * easeBetween(0.22, 0.46, u);
  if (u < 0.68) return 1.55 - 1.05 * easeBetween(0.46, 0.68, u);
  if (u < 0.8) return 0.5 + 0.75 * easeBetween(0.68, 0.8, u);
  return 1.25 * (1 - easeBetween(0.8, 1, u));
}

// -------------------------------------------------------------------- the scares

/** The strings creep for this long, and stop dead (s). */
export const CREEP = 3.2;
/** Sora has turned round, and there is nobody: let it be believed, this long (s). */
export const BEHIND_AGAIN = 0.8;
/** After a scare on the road, before the next thing (s): the lamps, the tailor's, the steps. */
export const REST = { lamps: 2.5, tailor: 6, steps: 8 } as const;
