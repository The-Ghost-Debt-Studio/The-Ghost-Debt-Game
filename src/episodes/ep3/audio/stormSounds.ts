import {
  biquad,
  brown,
  bubble,
  decay,
  formant,
  mix,
  modal,
  noise,
  normalise,
  sweep,
} from "@/audio/synth";

/**
 * The Tonle Sap storm and the drowned woman's scares (Episode 3, November 2026),
 * synthesised like the rest of the episode: thunder near and far, gusts across open
 * water, drips through the clinic's roof, the sala's gong at dusk, the lake bursting as
 * something stands up in it, and the shriek that lands on a face-to-face scare.
 */

const at = (s: number, rate: number) => Math.round(s * rate);

/**
 * Thunder over the lake, `near` 0 (far: no crack, a low roll) to 1 (overhead: a ripping
 * crack, then the roll). About 5.5 s.
 */
export function thunderRoll(sampleRate: number, rand: () => number, near: number): Float32Array {
  const length = at(5.5, sampleRate);
  // The crack: ripping bursts in the first quarter second, only when the strike is near.
  const crack = new Float32Array(length);
  const cracks = Math.round(2 + near * 8);
  for (let k = 0; k < cracks; k++) {
    const start = 0.02 + rand() ** 1.5 * 0.22;
    const rip = biquad(
      noise(at(0.12, sampleRate), rand),
      sampleRate,
      "lowpass",
      900 + near * 2200,
      0.7,
    );
    mix(crack, rip, sampleRate, start, 0.5 + rand() * 0.5, decay(0.02 + rand() * 0.03));
  }
  normalise(crack, 0.95 * near ** 1.5);
  // The roll: rumbles arriving later and slower the farther the strike.
  const deep = brown(length, rand, 0.997);
  const rumble = new Float32Array(length);
  const onset = 0.1 + (1 - near) * 0.7;
  for (let k = 0; k < 30; k++) {
    const t0 = onset + rand() ** 1.3 * (4.6 - onset);
    const d = 0.2 + rand() * 0.6;
    const gain = (0.5 + rand() * 0.5) * Math.exp(-(t0 - onset) / (2 + (1 - near) * 1.5));
    const s0 = at(t0, sampleRate);
    for (let i = 0; i < at(d * 4, sampleRate) && s0 + i < length; i++) {
      const t = i / sampleRate;
      rumble[s0 + i] +=
        deep[s0 + i] * gain * (1 - Math.exp(-t / (0.04 + (1 - near) * 0.15))) * Math.exp(-t / d);
    }
  }
  const dark = sweep(
    rumble,
    sampleRate,
    "lowpass",
    (t) => (300 + near * 700) * Math.exp(-t / 1.2) + 90,
    0.8,
  );
  for (let i = 0; i < length; i++) dark[i] *= Math.min(1, (5.5 - i / sampleRate) / 0.7);
  normalise(dark, 0.6);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = crack[i] + dark[i];
  return normalise(out, 0.9);
}

/** A gust across open water, rising and falling over about 6 s. */
export function windGust(sampleRate: number, rand: () => number): Float32Array {
  const length = at(6, sampleRate);
  const air = sweep(
    noise(length, rand),
    sampleRate,
    "bandpass",
    (t) => 260 + 520 * Math.sin((Math.PI * t) / 6) ** 2 + 60 * Math.sin(t * 7.3),
    0.9,
  );
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    air[i] *= Math.sin((Math.PI * t) / 6) ** 1.6 * (0.8 + 0.2 * Math.sin(t * 11.7));
  }
  return normalise(air, 0.6);
}

/** Water dripping through the roof into the flood: three plinks a little apart. */
export function roofDrips(sampleRate: number, rand: () => number): Float32Array {
  const length = at(2.4, sampleRate);
  const out = new Float32Array(length);
  for (let k = 0; k < 3; k++) {
    const f = 900 + rand() * 1400;
    mix(
      out,
      bubble(sampleRate, f, 0.012 + rand() * 0.01, 0.5),
      sampleRate,
      0.1 + k * (0.5 + rand() * 0.4),
      1,
      () => 1,
    );
  }
  return normalise(out, 0.5);
}

/** The sala's bronze gong struck once, far off across the water (about 6 s). */
export function salaGong(sampleRate: number, rand: () => number): Float32Array {
  const length = at(6, sampleRate);
  const strike = new Float32Array(length);
  for (let i = 0; i < at(0.01, sampleRate); i++)
    strike[i] = (rand() * 2 - 1) * (1 - i / at(0.01, sampleRate));
  const out = modal(strike, sampleRate, [
    [146, 2.6, 1],
    [292.4, 1.9, 0.55],
    [431, 1.4, 0.4],
    [598, 1.0, 0.28],
    [823, 0.7, 0.18],
  ]);
  return normalise(biquad(out, sampleRate, "lowpass", 1600, 0.7), 0.55);
}

/** The lake bursting as someone stands up out of it: a heave, a slap, water running off (1.4 s). */
export function waterBurst(sampleRate: number, rand: () => number): Float32Array {
  const length = at(1.4, sampleRate);
  const out = new Float32Array(length);
  const heave = biquad(brown(length, rand, 0.99), sampleRate, "lowpass", 260, 0.8);
  mix(out, heave, sampleRate, 0, 3, (t) => Math.min(1, t / 0.15) * Math.exp(-t / 0.4));
  const slap = biquad(noise(at(0.3, sampleRate), rand), sampleRate, "bandpass", 1100, 0.8);
  mix(out, slap, sampleRate, 0.12, 1.2, decay(0.05));
  for (let k = 0; k < 40; k++) {
    const f = 500 + rand() * 2500;
    mix(
      out,
      bubble(sampleRate, f, 0.006 + rand() * 0.01),
      sampleRate,
      0.2 + rand() * 1.0,
      0.25 + rand() * 0.2,
      () => 1,
    );
  }
  return normalise(out, 0.85);
}

/**
 * The shriek on a face-to-face scare: a ragged, breathy scream bending upward over a
 * metallic screech, cut short (about 1.1 s).
 */
export function shriek(sampleRate: number, rand: () => number): Float32Array {
  const length = at(1.1, sampleRate);
  const out = new Float32Array(length);
  // A breathy voice: noise through bending vowel formants.
  const air = noise(length, rand);
  const vowel = formant(air, sampleRate, [
    [900, 160, 1],
    [1500, 220, 0.8],
    [2900, 300, 0.5],
  ]);
  const bent = sweep(
    vowel,
    sampleRate,
    "bandpass",
    (t) => 1300 + 1500 * Math.min(1, t / 0.35),
    2.5,
  );
  mix(
    out,
    bent,
    sampleRate,
    0,
    2.2,
    (t) => Math.min(1, t / 0.02) * (t < 0.8 ? 1 : Math.max(0, 1 - (t - 0.8) / 0.25)),
  );
  // A screech under it: a buzzing tone rising and wavering.
  let phase = 0;
  const screech = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    phase += (620 + 900 * Math.min(1, t / 0.3) + 60 * Math.sin(t * 43)) / sampleRate;
    const saw = 2 * (phase % 1) - 1;
    screech[i] = saw * Math.min(1, t / 0.01) * (t < 0.85 ? 1 : Math.max(0, 1 - (t - 0.85) / 0.2));
  }
  mix(out, biquad(screech, sampleRate, "bandpass", 2200, 1.2), sampleRate, 0, 0.6, () => 1);
  return normalise(out, 0.95);
}
