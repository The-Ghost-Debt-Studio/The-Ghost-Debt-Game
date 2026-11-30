import { biquad, decay, modal, noise, normalise, stickSlip } from "@/audio/synth";

/**
 * Sounds of the clinic's locked doors (Episode 3, November 2026), synthesised like the
 * rest of the episode's audio: the crowbar levering boards off a swollen frame, a chain
 * dragged through a handle, a rusted hasp giving, and an old hinge turning.
 */

/** Wood groaning under the bar, two nails shrieking out, then the board cracking free (about 1.6 s). */
export function pryBoards(sampleRate: number, rand: () => number): Float32Array {
  const length = Math.round(1.6 * sampleRate);
  const out = new Float32Array(length);
  // The groan: slow stick-slip through the plank's wooden modes, building.
  const groan = modal(
    stickSlip(
      length,
      sampleRate,
      rand,
      (t) => 22 + 60 * Math.min(1, t / 0.9),
      (t) => Math.min(1, t / 0.5) * (t < 1.1 ? 1 : Math.max(0, 1 - (t - 1.1) / 0.2)),
      0.3,
    ),
    sampleRate,
    [
      [210, 0.05, 1],
      [380, 0.04, 0.8],
      [620, 0.03, 0.55],
      [1050, 0.02, 0.35],
    ],
  );
  for (let i = 0; i < length; i++) out[i] += groan[i] * 0.8;
  // Two nails drawn: a rising metallic squeal each.
  for (const start of [0.55, 0.85]) {
    const n = Math.round(0.22 * sampleRate),
      at = Math.round(start * sampleRate);
    const squeal = modal(
      stickSlip(
        n,
        sampleRate,
        rand,
        (t) => 380 + 900 * (t / 0.22),
        (t) => Math.sin((Math.PI * t) / 0.22),
        0.15,
      ),
      sampleRate,
      [
        [2300, 0.012, 1],
        [3900, 0.008, 0.6],
        [5600, 0.005, 0.35],
      ],
    );
    for (let i = 0; i < n && at + i < length; i++) out[at + i] += squeal[i] * 0.5;
  }
  // The crack: a broadband snap ringing in the board.
  const crackAt = Math.round(1.15 * sampleRate),
    crackLen = Math.round(0.4 * sampleRate);
  const env = decay(0.05);
  const burst = noise(crackLen, rand).map((v, i) => v * env(i / sampleRate));
  const crack = modal(burst, sampleRate, [
    [160, 0.12, 1],
    [430, 0.08, 0.8],
    [910, 0.05, 0.6],
    [2100, 0.02, 0.4],
  ]);
  for (let i = 0; i < crackLen && crackAt + i < length; i++) out[crackAt + i] += crack[i] * 1.4;
  return normalise(out, 0.8);
}

/** A chain dragged through an iron handle and dropped, link by link (about 1.2 s). */
export function chainRattle(sampleRate: number, rand: () => number): Float32Array {
  const length = Math.round(1.2 * sampleRate);
  const clinks = new Float32Array(length);
  let t = 0.02;
  while (t < 1.05) {
    const i = Math.round(t * sampleRate);
    clinks[i] = 0.4 + 0.6 * rand();
    t += 0.018 + 0.05 * rand() * (t > 0.8 ? 2.5 : 1);
  }
  const out = modal(clinks, sampleRate, [
    [2650, 0.03, 1],
    [3850, 0.022, 0.7],
    [5300, 0.015, 0.45],
    [1350, 0.04, 0.35],
  ]);
  const scrape = biquad(noise(length, rand), sampleRate, "bandpass", 3200, 2);
  for (let i = 0; i < length; i++) out[i] += scrape[i] * 0.05 * Math.sin((Math.PI * i) / length);
  return normalise(out, 0.7);
}

/** The bar on a rusted hasp: strain, a dull metallic crack, the lock dropping (about 0.9 s). */
export function haspBreak(sampleRate: number, rand: () => number): Float32Array {
  const length = Math.round(0.9 * sampleRate);
  const out = new Float32Array(length);
  const strain = modal(
    stickSlip(
      length,
      sampleRate,
      rand,
      (t) => 30 + 40 * t,
      (t) => (t < 0.45 ? t / 0.45 : 0),
      0.3,
    ),
    sampleRate,
    [
      [820, 0.03, 1],
      [1480, 0.02, 0.6],
    ],
  );
  for (let i = 0; i < length; i++) out[i] += strain[i] * 0.6;
  const at = Math.round(0.46 * sampleRate),
    n = Math.round(0.35 * sampleRate);
  const env = decay(0.03);
  const snap = modal(
    noise(n, rand).map((v, i) => v * env(i / sampleRate)),
    sampleRate,
    [
      [740, 0.09, 1],
      [1960, 0.06, 0.7],
      [3300, 0.04, 0.45],
    ],
  );
  for (let i = 0; i < n && at + i < length; i++) out[at + i] += snap[i] * 1.2;
  return normalise(out, 0.8);
}

/** An old hinge turning slowly, the leaf dragging on a swollen floor (about 1.8 s). */
export function hingeCreak(sampleRate: number, rand: () => number): Float32Array {
  const length = Math.round(1.8 * sampleRate);
  const grip = stickSlip(
    length,
    sampleRate,
    rand,
    (t) => 55 + 35 * Math.sin(t * 2.1) + 25 * Math.sin(t * 5.3),
    (t) => Math.sin((Math.PI * t) / 1.8) ** 0.7,
    0.35,
  );
  const out = modal(grip, sampleRate, [
    [520, 0.025, 1],
    [910, 0.02, 0.75],
    [1460, 0.014, 0.5],
    [2300, 0.008, 0.3],
  ]);
  const drag = biquad(noise(length, rand), sampleRate, "lowpass", 380, 0.7);
  for (let i = 0; i < length; i++) out[i] += drag[i] * 0.12 * Math.sin((Math.PI * i) / length) ** 2;
  return normalise(out, 0.55);
}
