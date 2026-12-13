import { biquad, decay, mix, modal, noise, normalise, sweep } from "../synth";

/** What is heard in the road's empty shops (episodes/ep1/village/ShopHaunts.ts). */

const length = (s: number, sampleRate: number) => Math.round(s * sampleRate);

/** A short knock through a bank of modes: iron on iron, wood on wood. */
function struck(
  sampleRate: number,
  rand: () => number,
  seconds: number,
  attack: number,
  modes: readonly (readonly [number, number, number])[],
): Float32Array {
  const hit = noise(length(seconds, sampleRate), rand);
  for (let i = 0; i < hit.length; i++) hit[i] *= Math.exp(-i / (attack * sampleRate));
  return modal(
    hit,
    sampleRate,
    modes.map(([f, d, g]) => [f * (0.97 + rand() * 0.06), d, g] as const),
  );
}

/**
 * A barber's scissors closing through a lock of hair: the blades' long thin rub, the crisp tearing
 * of many hairs, and the two halves meeting.
 */
export function scissorSnip(sampleRate: number, rand: () => number): Float32Array {
  const out = new Float32Array(length(0.62, sampleRate));
  const closes = 0.17 + rand() * 0.03;
  const rub = sweep(
    noise(length(0.24, sampleRate), rand),
    sampleRate,
    "bandpass",
    (t) => 3600 + 5200 * (t / closes) ** 1.4,
    5,
  );
  mix(out, rub, sampleRate, 0.01, 0.34, (t) =>
    t < closes ? (t / closes) ** 1.3 : Math.exp(-(t - closes) / 0.012),
  );
  // Hair: dozens of tiny dry breaks, thickest as the points come together.
  for (let i = 0; i < 70; i++) {
    const at = 0.03 + closes * Math.sqrt(rand());
    const part = biquad(
      noise(length(0.006, sampleRate), rand),
      sampleRate,
      "bandpass",
      2600 + rand() * 4200,
      1.6,
    );
    mix(out, part, sampleRate, at, 0.2 + rand() * 0.3, decay(0.0012 + rand() * 0.001));
  }
  const ring = struck(sampleRate, rand, 0.4, 0.0006, [
    [2350, 0.03, 0.5],
    [3870, 0.05, 1],
    [5420, 0.042, 0.8],
    [7650, 0.03, 0.55],
    [9900, 0.02, 0.35],
  ]);
  mix(out, normalise(ring, 1), sampleRate, 0.012 + closes, 0.6, () => 1);
  return normalise(out);
}

/** How long one turn of the sewing loop is (s): the clip's own (data/shopHaunts.ts SHADOW_CLIPS.sew). */
const SEWING = 2.4;

/**
 * A treadle sewing machine at work, as a loop: the needle bar's double tick twelve times, the
 * treadle's wooden knock three, the band running, the whole cabinet humming under it.
 */
export function sewingMachine(sampleRate: number, rand: () => number): Float32Array {
  const n = length(SEWING, sampleRate);
  const out = new Float32Array(n);
  // Whatever rings past the end of the loop rings on at its start.
  const add = (part: Float32Array, at: number, gain: number) => {
    const o = Math.round(at * sampleRate);
    for (let i = 0; i < part.length; i++) out[(o + i) % n] += part[i] * gain;
  };
  for (let k = 0; k < 12; k++) {
    const at = (k + 0.5) * (SEWING / 12) + (rand() - 0.5) * 0.006;
    const down = struck(sampleRate, rand, 0.12, 0.0011, [
      [640, 0.018, 0.9],
      [1480, 0.014, 1],
      [2750, 0.01, 0.75],
      [4600, 0.007, 0.5],
    ]);
    const up = struck(sampleRate, rand, 0.08, 0.0008, [
      [1120, 0.01, 0.8],
      [2240, 0.008, 1],
      [5200, 0.005, 0.5],
    ]);
    add(normalise(down, 1), at, 0.62 * (0.88 + rand() * 0.2));
    add(normalise(up, 1), at + 0.082, 0.3 * (0.85 + rand() * 0.25));
  }
  for (let k = 0; k < 3; k++) {
    const foot = struck(sampleRate, rand, 0.3, 0.004, [
      [88, 0.07, 1],
      [164, 0.05, 0.8],
      [310, 0.03, 0.4],
    ]);
    add(normalise(foot, 1), k * (SEWING / 3) + 0.03, 0.4);
  }
  // The band over its wheel, and the shuttle: a soft rush that breathes with each turn.
  const rush = noise(n, rand);
  biquad(rush, sampleRate, "bandpass", 1900, 0.8);
  for (let i = 0; i < n; i++) {
    const turn = (i / n) * 6 * 2 * Math.PI;
    out[i] += rush[i] * 0.16 * (0.62 + 0.38 * Math.sin(turn));
    out[i] +=
      0.05 *
      Math.sin((2 * Math.PI * Math.round(58 * SEWING) * i) / n) *
      (0.7 + 0.3 * Math.sin(turn));
  }
  return normalise(out);
}

/** A shop's lamp dying: the filament's tired ping, the hum stopping, the tin shade ticking as it cools. */
export function lampDies(sampleRate: number, rand: () => number): Float32Array {
  const out = new Float32Array(length(1.5, sampleRate));
  const pitch = 100 + rand() * 6;
  for (let i = 0; i < out.length; i++) {
    const t = i / sampleRate;
    const caught = t > 0.28 && t < 0.42 ? 0.7 : 0;
    const hum = t < 0.5 ? Math.max(Math.exp(-t / 0.09), caught) * Math.min(1, t / 0.01) : 0;
    const s = Math.sin(2 * Math.PI * pitch * t);
    out[i] = 0.2 * hum * (s + 0.6 * Math.sign(s) * Math.abs(Math.sin(4 * Math.PI * pitch * t)));
  }
  biquad(out, sampleRate, "lowpass", 2400, 0.7);
  const ping = struck(sampleRate, rand, 0.6, 0.0005, [
    [2900, 0.07, 1],
    [4350, 0.05, 0.6],
    [6900, 0.03, 0.4],
  ]);
  mix(out, normalise(ping, 1), sampleRate, 0.5, 0.75, () => 1);
  const relay = struck(sampleRate, rand, 0.2, 0.0015, [
    [210, 0.04, 1],
    [520, 0.025, 0.8],
    [1330, 0.014, 0.6],
  ]);
  mix(out, normalise(relay, 1), sampleRate, 0.485, 0.7, () => 1);
  for (const at of [0.78, 1.02, 1.31]) {
    const tick = struck(sampleRate, rand, 0.06, 0.0006, [
      [1750, 0.01, 1],
      [3300, 0.008, 0.7],
    ]);
    mix(out, normalise(tick, 1), sampleRate, at + rand() * 0.06, 0.13, () => 1);
  }
  return normalise(out);
}
