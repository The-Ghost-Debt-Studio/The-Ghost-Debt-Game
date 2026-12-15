import { hall, place, sweepBand, whisper, type Stereo } from "../dread";
import { biquad, modal, noise, normalise } from "../synth";

/**
 * The film grammar of a scare, for the road's empty shops (episodes/ep1/village/ShopHaunts.ts):
 * strings that creep upward and are cut dead, a held silence, and a blow nobody is ready for.
 * Stereo is [left, right]; synthesised, with nothing sacred in it (Audio Design Document 6.3).
 */

export type Blow = "blade" | "iron" | "dark" | "stab";

const SECONDS: Record<Blow, number> = { blade: 4.2, iron: 4, dark: 5, stab: 2.2 };

/**
 * A bowed string section: each player a sawtooth a little out of tune with the next, sliding as
 * `slide` says and shaking with the bow. `level` shapes them all.
 */
function strings(
  [left, right]: Stereo,
  rate: number,
  rand: () => number,
  pitches: readonly number[],
  from: number,
  slide: (t: number, player: number) => number,
  tremolo: (t: number) => number,
  level: (t: number) => number,
): void {
  const start = Math.round(from * rate);
  pitches.forEach((pitch, player) => {
    let phase = rand();
    let bow = rand() * 6;
    const wander = 4.3 + rand() * 2.4;
    const pan = pitches.length > 1 ? player / (pitches.length - 1) : 0.5;
    const l = Math.sqrt(1 - pan * 0.85);
    const r = Math.sqrt(0.15 + pan * 0.85);
    for (let i = start; i < left.length; i++) {
      const t = (i - start) / rate;
      const step =
        (pitch * slide(t, player) * (1 + 0.006 * Math.sin(2 * Math.PI * wander * t + player))) /
        rate;
      phase += step;
      if (phase >= 1) phase -= 1;
      // A sawtooth with its corner rounded off, so that it does not buzz (polyBLEP).
      let saw = 2 * phase - 1;
      if (phase < step) saw += (phase / step - 1) ** 2;
      else if (phase > 1 - step) saw -= ((phase - 1) / step + 1) ** 2;
      bow += tremolo(t) / rate;
      const shake = 0.66 + 0.34 * Math.sin(2 * Math.PI * bow);
      const s = (saw * shake * level(t)) / Math.sqrt(pitches.length);
      left[i] += s * l;
      right[i] += s * r;
    }
  });
}

/** A falling blow in the chest, with enough overtone that small speakers carry it too. */
function boom(rate: number, seconds: number, from: number, to: number, decay: number) {
  const out = new Float32Array(Math.round(seconds * rate));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (to + (from - to) * Math.exp(-t / 0.11)) / rate;
    const w = 2 * Math.PI * phase;
    const body = Math.sin(w) + 0.45 * Math.sin(2 * w) + 0.25 * Math.sin(3 * w);
    out[i] = body * Math.min(1, t / 0.002) * Math.exp(-t / decay);
  }
  return out;
}

/** Something hard struck once. */
function strike(
  rate: number,
  rand: () => number,
  seconds: number,
  attack: number,
  modes: readonly (readonly [number, number, number])[],
): Float32Array {
  const hit = noise(Math.round(seconds * rate), rand);
  for (let i = 0; i < hit.length; i++) hit[i] *= Math.exp(-i / (attack * rate));
  return normalise(modal(hit, rate, modes), 1);
}

/** Pressed hard against its ceiling, as film sound is, and its end let go. */
function finish(sides: Stereo, rate: number, drive: number, tail: number): Stereo {
  let max = 1e-9;
  for (const side of sides) for (const s of side) max = Math.max(max, Math.abs(s));
  for (const side of sides) {
    for (let i = 0; i < side.length; i++)
      side[i] = (0.95 * Math.tanh((side[i] / max) * drive)) / Math.tanh(drive);
    const n = Math.min(side.length, Math.round(tail * rate));
    for (let i = 0; i < n; i++) side[side.length - 1 - i] *= i / n;
  }
  return sides;
}

/**
 * Dread, climbing: low strings a hair apart that slide up and away from each other, faster bows,
 * a heart that quickens, a breath drawn in. At its loudest it is cut off, with no tail: what
 * follows is silence.
 */
export function creepingStrings(rate: number, rand: () => number, seconds: number): Stereo {
  const length = Math.round(seconds * rate);
  const sides: Stereo = [new Float32Array(length), new Float32Array(length)];
  const up = (t: number) => Math.min(1, t / seconds);
  strings(
    sides,
    rate,
    rand,
    [146.8, 155.6, 164.8, 174.6, 185, 196, 207.7, 220],
    0,
    (t, player) => 1 + (0.25 + player * 0.16) * up(t) ** 3,
    (t) => 4 + 10 * up(t),
    (t) => 0.5 * up(t) ** 1.7,
  );
  // The violins come in over them, thin and high.
  strings(
    sides,
    rate,
    rand,
    [932, 988, 1047, 1109, 1175],
    seconds * 0.35,
    (t, player) => 1 + (0.05 + player * 0.05) * (t / (seconds * 0.65)) ** 2,
    () => 13,
    (t) => 0.34 * Math.min(1, t / (seconds * 0.65)) ** 2.2,
  );
  for (const side of sides) biquad(side, rate, "lowpass", 4200, 0.7);
  const air = sweepBand(noise(length, rand), rate, (t) => 260 + 2600 * up(t) ** 2, 2);
  for (let i = 0; i < length; i++) {
    const k = up(i / rate) ** 3 * 0.4;
    sides[0][i] += air[i] * k;
    sides[1][i] += air[length - 1 - i] * k * 0.5;
  }
  for (let t = 0.1, gap = 0.95; t < seconds - 0.1; t += gap, gap = Math.max(0.32, gap * 0.82)) {
    const beat = boom(rate, 0.32, 78, 46, 0.09);
    const gain = 0.35 + 0.5 * up(t);
    for (const side of sides) {
      place(side, beat, rate, t, gain);
      place(side, beat, rate, t + 0.15, gain * 0.6);
    }
  }
  const breath = whisper(rate, rand, Math.min(1.2, seconds * 0.5)).reverse();
  place(sides[0], breath, rate, seconds - breath.length / rate, 0.4);
  place(sides[1], breath, rate, seconds - breath.length / rate, 0.6);
  return finish(sides, rate, 1.3, 0.02);
}

/**
 * The blow itself, at once and at full weight: a crack, the chest, the lowest keys of a piano
 * struck with a forearm, and violins screaming. `blade` shuts a pair of shears in it, `iron` breaks
 * the sewing machine, `dark` is the deepest and longest, `stab` is short: violins and no more.
 */
export function scareBlow(rate: number, rand: () => number, kind: Blow): Stereo {
  const length = Math.round(SECONDS[kind] * rate);
  const sides: Stereo = [new Float32Array(length), new Float32Array(length)];
  const short = kind === "stab";
  const deep = kind === "dark";

  const scream = short ? 0.28 : deep ? 0.5 : 0.75;
  strings(
    sides,
    rate,
    rand,
    [1108, 1175, 1245, 1319, 1480, 1568, 1760, 1865, 2093, 2217],
    0,
    (t, player) => 1.06 - (0.05 + player * 0.008) * Math.min(1, t / 0.9),
    () => 15.5,
    (t) => (deep ? 0.55 : 0.95) * Math.min(1, t / 0.006) * Math.exp(-t / scream),
  );
  strings(
    sides,
    rate,
    rand,
    [233, 247, 277, 294, 311, 370],
    0,
    (t) => 1 - 0.07 * Math.min(1, t / 1.2),
    () => 11,
    (t) => 0.75 * Math.min(1, t / 0.01) * Math.exp(-t / (scream * 1.5)),
  );
  for (const side of sides) biquad(side, rate, "lowpass", 5600, 0.7);

  for (const side of sides) {
    const crack = noise(Math.round(0.2 * rate), rand);
    for (let i = 0; i < crack.length; i++) crack[i] *= Math.exp(-i / (0.018 * rate));
    place(side, crack, rate, 0, 0.9);
  }
  const chest = boom(
    rate,
    SECONDS[kind],
    deep ? 110 : 128,
    deep ? 34 : 42,
    short ? 0.3 : deep ? 1.5 : 0.95,
  );
  const keys = strike(
    rate,
    rand,
    Math.min(3.4, SECONDS[kind]),
    0.003,
    [36.7, 38.9, 41.2, 46.2, 49, 55].flatMap((f) =>
      [1, 2.01, 3.03, 4.07, 5.12, 7.3].map(
        (n, k) => [f * n, (short ? 0.3 : 1.5) / (1 + k * 0.5), 1 / (1 + k * 0.35)] as const,
      ),
    ),
  );
  for (const side of sides) {
    place(side, chest, rate, 0, short ? 0.7 : 1.25);
    place(side, keys, rate, 0, short ? 0.35 : 0.9);
  }

  if (kind === "blade") {
    const rub = sweepBand(noise(Math.round(0.4 * rate), rand), rate, (t) => 2600 + 15000 * t, 5);
    for (let i = 0; i < rub.length; i++) {
      const t = i / rate;
      rub[i] *= t < 0.2 ? (t / 0.2) ** 0.6 : Math.exp(-(t - 0.2) / 0.02);
    }
    const shut = strike(rate, rand, 1.6, 0.0008, [
      [1380, 0.22, 0.7],
      [2350, 0.4, 1],
      [3870, 0.34, 0.8],
      [5420, 0.2, 0.5],
      [7650, 0.1, 0.35],
    ]);
    place(sides[0], rub, rate, 0, 1.1);
    place(sides[1], rub, rate, 0.004, 0.9);
    place(sides[0], shut, rate, 0.2, 0.6);
    place(sides[1], shut, rate, 0.203, 0.75);
  }
  if (kind === "iron") {
    // The needle bar jams; everything in the cabinet goes on without it, and stops.
    for (const [at, gain] of [
      [0, 1],
      [0.085, 0.7],
      [0.15, 0.85],
      [0.24, 0.5],
    ]) {
      const bang = strike(rate, rand, 1.1, 0.002, [
        [142, 0.16, 1],
        [318, 0.2, 0.9],
        [655, 0.24, 0.8],
        [1190, 0.18, 0.7],
        [2240, 0.1, 0.5],
      ]);
      place(sides[0], bang, rate, at, gain);
      place(sides[1], bang, rate, at + 0.005, gain * 0.85);
    }
  }
  if (deep) {
    const groan = biquad(noise(length, rand), rate, "bandpass", 88, 6);
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const k = Math.min(1, t / 0.3) * Math.exp(-t / 1.3) * 1.4;
      sides[0][i] += groan[i] * k;
      sides[1][i] += groan[length - 1 - i] * k;
    }
  }
  const wet = short ? 0.2 : 0.3;
  return finish([hall(sides[0], rate, wet), hall(sides[1], rate, wet)], rate, 2.1, 0.5);
}

/** A street's lights thrown off at the box: a knife switch slamming home, and the dark's own weight. */
export function lightsSlam(rate: number, rand: () => number): Float32Array {
  const out = new Float32Array(Math.round(1.9 * rate));
  const iron = strike(rate, rand, 1, 0.0014, [
    [118, 0.13, 1],
    [236, 0.11, 0.9],
    [517, 0.09, 0.8],
    [1080, 0.06, 0.7],
    [2350, 0.035, 0.5],
    [4100, 0.02, 0.3],
  ]);
  place(out, iron, rate, 0, 1);
  place(out, iron, rate, 0.052, 0.45);
  place(out, boom(rate, 1.2, 104, 48, 0.3), rate, 0, 0.9);
  return finish([hall(out, rate, 0.35), new Float32Array(1)], rate, 1.6, 0.4)[0];
}
