/**
 * The Neak Ta himself in Episode 1 (the user, December 2026: their own model of him). Pure: where
 * he stands and walks, when he is seen and for how long. He is seen twice, once by his shrine as
 * she comes in and once at the end of the last chase; between and after there are only his empty
 * seat and his shadow.
 *
 * The white-dress woman does the haunting (villageHaunts.ts). He is not a second ghost but the
 * guardian the family owes: a judge (Art Bible). So he never rushes or touches Sora: he walks his
 * own land and claims what is his, and the ghost is afraid of him.
 *
 * Babylon space, metres.
 */

interface Flat {
  readonly x: number;
  readonly z: number;
}

/** An angle brought to -PI..PI. */
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ 1. the shout at his shrine
/**
 * The first time Sora looks at his shrine by the south gate (the user, December 2026: "just show
 * him stand next to the shrine for 1 or 2s"): the night falls silent, her flame sinks, and
 * one pulse of lightning behind him finds him standing beside it, huge and quite still: an outline,
 * hardly a face, gone before she is sure of it ("too clear and too long to see"). His words come
 * once in the whole game and only as a subtitle ("remove the voice, just use scary sound effect"):
 * what is heard is one sound that rises through the dark and breaks as she sees him. The dark takes
 * him back, her flame returns, and she asks herself what he meant. What he is owed she only learns
 * from Sok's recording.
 */
export const SHOUT_SPOT: Flat = { x: 2.6, z: 32.4 };
/** 3.3 m tall, half as high again as his shrine's eaves. */
export const SHOUT_SCALE = 1.65;
export const SHOUT_LINE = { km: "សងអញវិញ!", en: "Pay me back!" } as const;
/**
 * Seconds. Nothing is switched on or off: the night hushes while her flame sinks (`dark`), he
 * gathers in the dark (`forming`), slow sheet lightning swells on him (`lit`) and his words are
 * there (`voice`); it ebbs (`ebb`) to nothing (`dim`), he is gone (`gone`), her flame climbs back
 * (`relight`), and she speaks (`narrate`).
 */
export const SHOUT_TIMES = {
  dark: 1.1,
  forming: 0.95,
  rise: 1.35,
  hit: 1.5,
  lit: 1.8,
  voice: 1.75,
  ebb: 2,
  dim: 2.6,
  gone: 2.9,
  relight: 3,
  narrate: 4.6,
  end: 5,
} as const;
/** How far into its sound the dread breaks (make-ep1-neakta-audio.mjs: BREAK): on his `hit`. */
export const DREAD_BREAK = 1.3;
/** Her flame at its lowest: an ember, never out (under 0.08 her eyes open to the dark). */
const EMBER_FLAME = 0.1;

/** The scene at `t` seconds: the lightning, how much of him is there, and her flame, all 0-1. */
export function shoutMoment(t: number): { storm: number; there: number; wick: number } {
  const at = SHOUT_TIMES;
  const ramp = (from: number, to: number) => smooth(from, to, t);
  // Lightning inside cloud: it wavers, but never goes out on him.
  const waver = 0.9 + 0.07 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 23.7);
  return {
    storm: ramp(at.rise, at.lit) * (1 - ramp(at.ebb, at.dim)) * waver,
    there: ramp(at.forming, at.rise + 0.15) * (1 - ramp(at.dim - 0.15, at.gone)),
    wick: 1 - (1 - EMBER_FLAME) * ramp(0, at.dark) * (1 - ramp(at.relight, at.end)),
  };
}
/** How near and far she may be (m), and where in her view he must be (rad, right positive): her
 * arm and the lamp hide the left of it. */
const SHOUT_REACH = { nearest: 3, furthest: 8, left: -0.2, right: 0.6 } as const;

/** Whether he would stand in plain view of her there; `heading` as Math.atan2(x, z). */
export function shoutDue(feet: Flat, heading: number): boolean {
  const dx = SHOUT_SPOT.x - feet.x;
  const dz = SHOUT_SPOT.z - feet.z;
  const far = Math.hypot(dx, dz);
  // Not from behind the shrine or the palm: he faces the track.
  if (far < SHOUT_REACH.nearest || far > SHOUT_REACH.furthest || feet.x > 2 || feet.z < 31)
    return false;
  const off = wrap(Math.atan2(dx, dz) - heading);
  return off > SHOUT_REACH.left && off < SHOUT_REACH.right;
}

// ------------------------------------------------------------------ 2. his empty seat
/** His shrine's middle, and the seat the stone figure leaves (`neakta_stone_watch`). */
export const SEAT = { x: 4.27, y: 0.735, z: 34.9 } as const;
/** How near she must be for it to begin (m), and how far off before he may be back on it. */
export const SEAT_REACH = { near: 5.5, away: 15 } as const;
/**
 * After a wrong offering (s). Nothing in it is switched on or off (the user, December 2026: "not good
 * and smooth at all"):
 *
 * - her flame sinks to half (`low`), and in front of her the stone figure turns on its seat, slowly,
 *   grinding, until it faces her (`turn` to `turned`). It stops, and so does every other sound;
 * - the flame goes down to an ember (`sinks` to `dark`) and takes him with it (`fades` to `gone`);
 * - bare feet come out past her in the dark, one every `every` from `step`, and stop (`STOPS`); he lets out
 *   one slow breath over her (`breath`);
 * - her flame climbs back (`relight` to `full`). The blow falls when she sees the seat is empty, not
 *   before; `on` seconds after it, or at `anyway` if she never looks, he walks on into the village.
 */
export const SEAT_TIMES = {
  wait: 2.4,
  low: 1.1,
  turn: 0.7,
  turned: 2.9,
  sinks: 3.3,
  dark: 3.9,
  fades: 3.5,
  gone: 4.1,
  step: 4.5,
  every: 0.72,
  breath: 7.95,
  relight: 8.9,
  full: 9.9,
  on: 2.6,
  anyway: 12.5,
  end: 24,
} as const;
/** How many steps he takes before he stops beside her. */
export const STOPS = 5;
/** Her flame while he turns: enough to see him by. */
const HALF_FLAME = 0.5;
/** How far round he can turn on his seat (rad). */
export const SEAT_TURN = 0.62;

/**
 * How far he has turned, 0-1: heavy stone is slow to start, hesitates, and comes on again, but never
 * stops dead or jumps. make-ep1-neakta-audio.mjs grinds at the rate this moves.
 */
export function seatTurned(t: number): number {
  const at = SEAT_TIMES;
  const k = (t - at.turn) / (at.turned - at.turn);
  return 0.38 * smooth(0, 0.52, k) + 0.62 * smooth(0.36, 1, k);
}

/** At `t`: her flame, and how much of him is there, both 0-1. */
export function seatMoment(t: number): { wick: number; there: number } {
  const at = SEAT_TIMES;
  const down =
    (1 - HALF_FLAME) * smooth(0, at.low, t) +
    (HALF_FLAME - EMBER_FLAME) * smooth(at.sinks, at.dark, t);
  return {
    wick: 1 - down * (1 - smooth(at.relight, at.full, t)),
    there: 1 - smooth(at.fades, at.gone, t),
  };
}

/** What a step of his does to her flame `since` seconds after it: a shiver, 0-1, and gone. */
export function stepShiver(since: number): number {
  if (since < 0 || since > 0.6) return 0;
  return smooth(0, 0.06, since) * (1 - smooth(0.06, 0.6, since));
}

/** When step `i` falls, if he walks on at `on`. */
export function stepAt(i: number, on: number): number {
  const at = SEAT_TIMES;
  return i < STOPS ? at.step + i * at.every : on + (i - STOPS) * at.every;
}

/** Whether the seat is in plain sight: `heading` as Math.atan2(x, z). */
export function seesSeat(feet: Flat, heading: number): boolean {
  const off = wrap(Math.atan2(SEAT.x - feet.x, SEAT.z - feet.z) - heading);
  return Math.abs(off) < 0.5;
}

/** Out of the shrine's front, close by where she kneels, and on into the village. */
export const SEAT_ROUTE: readonly Flat[] = [
  { x: 3.36, z: 34.3 },
  { x: 2.75, z: 33.75 },
  { x: 2.5, z: 32.6 },
  { x: 2.45, z: 30.9 },
  { x: 1.6, z: 28.6 },
  { x: 0.7, z: 26 },
];
/** A giant's foot and stride (m): the first print is still on the shrine's floor. */
export const PRINT = {
  width: 0.24,
  length: 0.46,
  stride: 0.92,
  apart: 0.15,
  floor: 0.372,
} as const;

export interface Footprint extends Flat {
  readonly heading: number;
  readonly left: boolean;
  /** On the shrine's brick floor, not the ground. */
  readonly inside: boolean;
}
export function footprints(): Footprint[] {
  const prints: Footprint[] = [];
  for (let m = 0; m <= routeLength(SEAT_ROUTE); m += PRINT.stride) {
    const on = alongRoute(SEAT_ROUTE, m);
    const left = prints.length % 2 === 0;
    const side = left ? -PRINT.apart : PRINT.apart;
    prints.push({
      x: on.x + Math.cos(on.heading) * side,
      z: on.z - Math.sin(on.heading) * side,
      heading: on.heading,
      left,
      inside: prints.length === 0,
    });
  }
  return prints;
}

// ------------------------------------------------------------------ 3. the end of the last chase
/**
 * Sora has reached the altar's light and the white-dress ghost stops outside it. He is standing
 * there: the ghost sees him, and it is she who backs away, until the dark has her. He looks at Sora,
 * and walks off. `her` is where she stops and `back` where she goes; `him`, and the way he `leaves`.
 */
export interface Standoff {
  readonly her: Flat;
  readonly back: Flat;
  readonly him: Flat;
  readonly leaves: readonly Flat[];
}
/** By the front stairs, and out in the yard: both in plain view from the altar, between its posts. */
export const STANDOFFS = {
  west: {
    her: { x: -8.2, z: -12.6 },
    back: { x: -12.2, z: -11.9 },
    him: { x: -7, z: -11.75 },
    leaves: [
      { x: -7, z: -11.75 },
      { x: -9.6, z: -12.2 },
      { x: -13, z: -12.7 },
      { x: -18, z: -12.8 },
    ],
  },
  south: {
    her: { x: 2.7, z: -7.5 },
    back: { x: 4.4, z: -4 },
    him: { x: 1.2, z: -8 },
    leaves: [
      { x: 1.2, z: -8 },
      { x: 1.9, z: -5.4 },
      { x: 2.6, z: -2.6 },
      { x: 3, z: 2 },
    ],
  },
} as const satisfies Record<string, Standoff>;
/** The one on the side she came in by. */
export function standoffFor(feet: Flat): Standoff {
  return feet.x < -1.5 ? STANDOFFS.west : STANDOFFS.south;
}
/** 2.5 m tall, out from under the house. */
export const STANDOFF_SCALE = 1.25;
/** The ghost's pace round the light, and how long Sora may keep her back to her before she is made
 * to look (s); how close she may come to him (m). */
export const STANDOFF = { speed: 6, unseen: 1.6, turn: 0.9, nearest: 2 } as const;
/**
 * Seconds from when Sora sees her: the sound rises, lightning finds him (`hit`), she turns to him
 * (`sees`), backs away (`backs`) and is gone (`lost`); his head turns to Sora (`looks`) and away
 * (`away`), and he walks (`walks`) until the dark has him (`dark`).
 */
export const STANDOFF_TIMES = {
  hit: DREAD_BREAK,
  sees: 1.75,
  backs: 2.5,
  lost: 5,
  looks: 4.6,
  away: 6.6,
  walks: 6.9,
  dim: 8.4,
  dark: 11,
} as const;

/** At `t`: the lightning, how much of him and of her is there, Sora's flame, and his walk, all 0-1. */
export function standoffMoment(t: number): {
  storm: number;
  him: number;
  her: number;
  wick: number;
  walk: number;
} {
  const at = STANDOFF_TIMES;
  const ramp = (from: number, to: number) => smooth(from, to, t);
  const waver = 0.9 + 0.07 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 23.7);
  return {
    storm:
      ramp(at.hit - 0.15, at.hit + 0.35) *
      (1 - 0.45 * ramp(at.lost, at.away)) *
      (1 - ramp(at.dim, at.dark - 0.6)) *
      waver,
    him: ramp(at.hit - 0.5, at.hit) * (1 - ramp(at.dark - 1.6, at.dark)),
    her: 1 - ramp(at.backs + 1.4, at.lost),
    wick: 1 - 0.65 * ramp(0, at.hit - 0.1) * (1 - ramp(at.dim, at.dark)),
    walk: ramp(at.walks, at.walks + 0.9),
  };
}

/** The `walk` clip as baked (build-neakta-standing.py prints these). */
export const WALK_CLIP = {
  seconds: 2.467,
  /** Metres a second his planted foot goes back, at 1x and life size. */
  speed: 1.0,
  /** Where each heel comes down. */
  strikes: [0.067, 0.667, 1.3, 1.933],
} as const;

/** Moves the walk on by `step` clip seconds; `strike` when a heel comes down in it. */
export function stride(phase: number, step: number): { phase: number; strike: boolean } {
  const to = phase + step;
  const strike = WALK_CLIP.strikes.some(
    (s) => (phase < s && to >= s) || to >= s + WALK_CLIP.seconds,
  );
  return { phase: to % WALK_CLIP.seconds, strike };
}

/** A place and heading (0 is +Z) along a line of points, rounded at its corners. */
export function alongRoute(
  route: readonly Flat[],
  metres: number,
): { x: number; z: number; heading: number } {
  const at = (m: number): Flat => {
    let left = Math.max(0, m);
    for (let i = 0; i + 1 < route.length; i++) {
      const a = route[i];
      const b = route[i + 1];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= length || i + 2 === route.length) {
        const t = Math.min(1, left / length);
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      }
      left -= length;
    }
    return route[route.length - 1];
  };
  const total = routeLength(route);
  const m = Math.min(total, Math.max(0, metres));
  // The mean of a stretch either side of him: he bends round a corner, he does not turn on it.
  const reach = Math.min(1.1, m, total - m);
  const before = at(m - reach);
  const here = at(m);
  const after = at(m + reach);
  const ahead = at(Math.min(total, m + 0.2));
  const behind = at(Math.max(0, m - 0.2));
  const [from, to] = reach > 0.2 ? [before, after] : [behind, ahead];
  return {
    x: (before.x + 2 * here.x + after.x) / 4,
    z: (before.z + 2 * here.z + after.z) / 4,
    heading: Math.atan2(to.x - from.x, to.z - from.z),
  };
}

export function routeLength(route: readonly Flat[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < route.length; i++)
    sum += Math.hypot(route[i + 1].x - route[i].x, route[i + 1].z - route[i].z);
  return sum;
}

// ------------------------------------------------------------------ 4. the last ritual
/**
 * His shadow on the wreath and Sok's portrait, `k` (0..1) through the ritual: how tall he would
 * be in it (m), how high the crown of his head is, and how dark it is. It climbs the flowers
 * until his head has taken the place of the dead man's face. Nobody is there if she turns round.
 */
export function ritualShadow(k: number): { height: number; top: number; dark: number } {
  const t = Math.max(0, Math.min(1, k));
  const grow = t ** 1.35;
  return { height: 1.9 + 1.6 * grow, top: 1.12 + 0.81 * grow, dark: 0.92 * smooth(0.03, 0.45, t) };
}
