import { biquad, mix, modal, noise, normalise, stickSlip } from "@/audio/synth";
import { branchSnap } from "@/audio/sounds/nightSounds";
import { silkWebSnap } from "./chanthouSounds";
import { bambooKnock } from "./windSounds";

/** Red cotton giving way: the loom's thread without the bobbin that falls after it, at full level. */
export function cordSnap(rate: number, random: () => number): Float32Array {
  const cotton = silkWebSnap(rate, random).slice(0, Math.floor(rate * 0.33));
  const fade = Math.floor(rate * 0.05);
  for (let i = 0; i < fade; i++) cotton[cotton.length - 1 - i] *= i / fade;
  return normalise(cotton, 0.8);
}

/** A bamboo hurdle turning on its cords, for as long as it takes to swing open. */
export function hurdleSwing(rate: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.floor(rate * 3));
  for (const [at, gain] of [
    [0, 1],
    [0.85, 0.75],
    [1.7, 0.6],
  ])
    mix(out, bambooKnock(rate, random), rate, at, gain, (t) =>
      Math.min(1, Math.max(0, (3 - at - t) / 0.3)),
    );
  return normalise(out, 0.75);
}

/** Something heavy put against a wall of dry bamboo: the poles clatter along it. */
export function poleRattle(rate: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.floor(rate * 1.15));
  for (let i = 0; i < 9; i++) {
    const at = 0.02 + 0.8 * (i / 9) ** 1.5 + random() * 0.05;
    const knock = biquad(branchSnap(rate, random), rate, "bandpass", 620 + random() * 900, 1.6);
    mix(out, normalise(knock), rate, at, 0.75 * (1 - i / 11), () => 1);
  }
  const twigs = biquad(noise(out.length, random), rate, "highpass", 2600, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const grain = random() < 0.004 ? 1 : 0;
    out[i] += twigs[i] * (0.09 * Math.exp(-t * 3.4) + 0.4 * grain * Math.exp(-t * 2));
  }
  return normalise(out, 0.85);
}

/** Straw dragged a hand's breadth over leaves, and set down. */
export function strawShift(rate: number, random: () => number): Float32Array {
  const n = Math.floor(rate * 0.62);
  const straw = biquad(noise(n, random), rate, "bandpass", 3400, 0.55);
  const leaves = biquad(noise(n, random), rate, "bandpass", 900, 0.8);
  const out = new Float32Array(n);
  let crackle = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    if (random() < 0.0016) crackle = 1;
    crackle *= 0.994;
    const drag = Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 1.6;
    const foot = Math.exp(-(((t - 0.8) / 0.045) ** 2));
    out[i] = straw[i] * (0.35 * drag + 0.5 * crackle * drag) + leaves[i] * (0.18 * drag + foot);
  }
  return normalise(out, 0.8);
}

/** A flame nearly put out: it flutters in the draught, faster as it sinks, and gives a small puff. */
export function flameGutter(rate: number, random: () => number): Float32Array {
  const n = Math.floor(rate * 0.75);
  const air = biquad(noise(n, random), rate, "bandpass", 420, 0.6);
  const hiss = biquad(noise(n, random), rate, "bandpass", 1900, 0.8);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (13 + 17 * t) / rate;
    const beat = 0.35 + 0.65 * Math.max(0, Math.sin(2 * Math.PI * phase)) ** 2;
    const dies = Math.min(1, t / 0.03) * Math.min(1, Math.max(0, (0.5 - t) / 0.2));
    out[i] = (air[i] + 0.22 * hiss[i]) * beat * dies;
  }
  const puff = biquad(noise(Math.floor(rate * 0.3), random), rate, "lowpass", 480, 0.7);
  mix(out, puff, rate, 0.42, 0.8, (t) => Math.min(1, t / 0.02) * Math.exp(-t / 0.07));
  return normalise(out, 0.8);
}

/** A cold wick taking the flame held to it: two sputters, then a breath of fire. */
export function wickCatch(rate: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.floor(rate * 0.55));
  for (const at of [0.03, 0.09 + random() * 0.04])
    mix(
      out,
      biquad(noise(Math.floor(rate * 0.012), random), rate, "highpass", 2100, 0.7),
      rate,
      at,
      0.32,
      (t) => Math.exp(-t / 0.003),
    );
  const flare = biquad(noise(Math.floor(rate * 0.4), random), rate, "lowpass", 900, 0.6);
  mix(out, flare, rate, 0.13, 1, (t) => Math.min(1, t / 0.04) * Math.exp(-t / 0.09));
  return normalise(out, 0.7);
}

/** A heavy old cloth coming away and going over: air under it, then all of it on the earth. */
export function clothFall(rate: number, random: () => number): Float32Array {
  const lands = 0.42;
  const out = new Float32Array(Math.floor(rate * 0.95));
  const swish = biquad(noise(out.length, random), rate, "bandpass", 1150, 0.6);
  const weave = biquad(noise(out.length, random), rate, "highpass", 3000, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const falls = t < lands ? (t / lands) ** 1.7 : Math.exp(-(t - lands) / 0.05);
    const flaps = 0.7 + 0.3 * Math.sin(2 * Math.PI * (6 * t + 9 * t * t));
    out[i] = (0.55 * swish[i] + 0.12 * weave[i]) * falls * flaps;
  }
  const down = biquad(noise(Math.floor(rate * 0.3), random), rate, "lowpass", 260, 0.8);
  mix(out, down, rate, lands, 1.5, (t) => Math.min(1, t / 0.006) * Math.exp(-t / 0.055));
  // The hem settles after the rest.
  const hem = biquad(noise(Math.floor(rate * 0.18), random), rate, "bandpass", 1700, 0.8);
  mix(out, hem, rate, lands + 0.12, 0.3, (t) => Math.sin(Math.PI * Math.min(1, t / 0.18)));
  return normalise(out, 0.8);
}

/**
 * A straw scarecrow's head twisting on its dry bamboo stake: stiff stick-slip bamboo neck
 * creak, bundled rice-straw fibers crunching and dragging, and a dry locking snap at the end.
 */
export function scarecrowNeckTurn(rate: number, random: () => number): Float32Array {
  const dur = 0.88;
  const n = Math.floor(rate * dur);
  const out = new Float32Array(n);

  // Stiff bamboo/wood stake torsion creak via stick-slip impulses through hollow neck modes.
  const slip = stickSlip(
    n,
    rate,
    random,
    (t) => 16 + 22 * Math.sin(Math.PI * Math.min(1, t / 0.72)) + 9 * t,
    (t) => Math.sin(Math.PI * Math.min(1, t / 0.76)) ** 1.15,
    0.88,
  );
  const neck = modal(slip, rate, [
    [195, 0.024, 1.0],
    [430, 0.017, 0.78],
    [890, 0.011, 0.56],
    [1640, 0.007, 0.34],
  ]);

  // Dry bundled rice straw twisting and crackling around the collar.
  const strawHi = biquad(noise(n, random), rate, "bandpass", 3100, 0.65);
  const strawMid = biquad(noise(n, random), rate, "bandpass", 1050, 0.9);
  let crackle = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const u = Math.min(1, t / 0.78);
    const twistEnv = Math.sin(Math.PI * u) ** 1.1;
    if (random() < 0.0045 * twistEnv) crackle = 0.75 + random() * 0.45;
    crackle *= 0.988;
    out[i] =
      neck[i] * 0.95 +
      strawHi[i] * (0.26 * twistEnv + 0.65 * crackle) +
      strawMid[i] * (0.22 * twistEnv);
  }

  // Dry stalk snap right as the head stops dead facing Sora.
  const snap = biquad(branchSnap(rate, random), rate, "bandpass", 1180, 1.3);
  mix(out, normalise(snap, 0.7), rate, 0.56, 0.55, (t) => Math.exp(-t / 0.09));

  const tail = Math.floor(rate * 0.08);
  for (let i = 0; i < tail; i++) out[n - 1 - i] *= i / tail;
  return normalise(out, 0.84);
}
