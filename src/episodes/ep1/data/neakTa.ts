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
  dark: 1.0,
  forming: 0.9,
  rise: 1.35,
  hit: 1.5,
  lit: 1.8,
  voice: 1.72,
  ebb: 1.95,
  dim: 2.4,
  gone: 2.7,
  relight: 2.74,
  narrate: 4.15,
  end: 4.6,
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
 * After a wrong offering at the Neak Ta's shrine (s): no blackout, turning, footsteps, or jolt.
 * After a brief beat (`wait`) a scary sound breaks and the stone figure dissolves smoothly out of
 * sight (`fades` to `gone`) while her lamp stays steady.
 */
export const SEAT_TIMES = {
  wait: 0.65,
  fades: 0.15,
  gone: 2.35,
  end: 2.65,
} as const;

/** At `t`: her flame (steady at 1), and how much of the stone statue remains (1 -> 0 smoothly). */
export function seatMoment(t: number): { wick: number; there: number } {
  const at = SEAT_TIMES;
  const k = 1 - smooth(at.fades, at.gone, t);
  // Smooth cubic-in-cubic tail so the stone melts cleanly into the dark shrine with zero pop.
  const there = k * k * (3 - 2 * k);
  return { wick: 1, there };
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
/** The ghost's pace round the light, and how long Sora may keep her back to her before it goes on
 * without her (s); how close she may come to him (m). */
export const STANDOFF = { speed: 6, unseen: 9, nearest: 2 } as const;
/**
 * Seconds from when Sora faces the dark yard:
 * - 0.0–1.3s: oppressive pitch darkness; only the Ghost's wet rattle and Neak Ta's rising dread are heard.
 * - 1.3–3.8s (~2.5s brief visual glimpse): a single stark cold flash silhouette-reveals Neak Ta looming
 *   beside the Ghost; she turns to him (`sees`), shrieks and bolts back (`backs`), Neak Ta locks eyes
 *   on Sora (`looks`) as she vanishes into the black (`lost`) and the flash collapses (`dim`).
 * - 3.9–7.4s: total pitch darkness returns — ONLY Neak Ta's slow heavy footsteps (`walks`) receding
 *   through the mud are heard before the night slowly settles back (`dark`).
 */
export const STANDOFF_TIMES = {
  hit: DREAD_BREAK,
  sees: 1.75,
  backs: 2.15,
  looks: 2.45,
  lost: 3.35,
  dim: 3.45,
  away: 4.15,
  walks: 4.35,
  dark: 7.4,
} as const;

/**
 * At `t`: the brief lightning flash, how much of him and of her is visible, Sora's dying flame,
 * his audio-driven retreat walk, and overall yard darkness suppression (`darkness`), all 0-1.
 */
export function standoffMoment(t: number): {
  storm: number;
  him: number;
  her: number;
  wick: number;
  walk: number;
  darkness: number;
} {
  const at = STANDOFF_TIMES;
  const ramp = (from: number, to: number) => smooth(from, to, t);
  const waver = 0.88 + 0.08 * Math.sin(t * 10.7) + 0.04 * Math.sin(t * 25.3);
  return {
    // Stark ~2.4s visual flash window (rises on `hit`, collapses sharply into pitch black after `dim`)
    storm: ramp(at.hit - 0.15, at.hit + 0.3) * (1 - ramp(at.dim, at.dim + 0.55)) * waver,
    // Neak Ta only visible during the ~2.5s flash; vanishes completely into pitch black before walking off
    him: ramp(at.hit - 0.45, at.hit) * (1 - ramp(at.dim + 0.1, at.away)),
    // Ghost visible briefly at flash peak, recoils and is swallowed by pitch darkness by `lost`
    her: 1 - ramp(at.backs + 0.35, at.lost),
    // Sora's lantern drops to a tiny trembling ember through the standoff, recovering at the very end
    wick: 1 - 0.84 * ramp(0, at.hit - 0.2) * (1 - ramp(at.dark - 1.2, at.dark)),
    // Receding bare footsteps in pitch darkness after visuals vanish
    walk: ramp(at.walks, at.walks + 0.7),
    // Crushes ambient sky/fog/nightSight so the yard is genuinely terrifying pitch dark
    darkness: ramp(0, 0.55) * (1 - ramp(at.dark - 1.0, at.dark)),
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
