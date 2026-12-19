import { biquad, brown, mix, modal, noise, normalise, sweep } from "@/audio/synth";

/**
 * A2-01 cold gust, a wordless stand-in until the recorded wind cue exists: air
 * rushing in and brightening as it peaks, moaning through the gaps in the
 * shutters, the cloth hangings flapping, and the shutters knocking in their frames.
 */
export function coldGust(sampleRate: number, rand: () => number): Float32Array {
  const length = Math.round(sampleRate * 2.4);
  const strength = (t: number) => Math.sin((Math.PI * t) / 2.4) ** 2;
  const rush = sweep(
    noise(length, rand),
    sampleRate,
    "lowpass",
    (t) => 280 + 1500 * strength(t),
    0.7,
  );
  const body = biquad(brown(length, rand, 0.995), sampleRate, "lowpass", 160, 0.7);
  // Soft natural wind groan through shutter gaps (broad Q avoids piercing synth whistling).
  const moan = sweep(
    noise(length, rand),
    sampleRate,
    "bandpass",
    (t) => 260 + 110 * strength(t),
    8,
  );
  const moan2 = sweep(
    noise(length, rand),
    sampleRate,
    "bandpass",
    (t) => 410 + 150 * strength(t),
    9,
  );
  const flap = biquad(noise(length, rand), sampleRate, "bandpass", 750, 0.8);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const s = strength(t);
    const flutter = 0.5 + 0.5 * Math.sin(t * 2 * Math.PI * (7 + 6 * s)) ** 2;
    out[i] =
      rush[i] * s * 0.9 +
      body[i] * s * 3 +
      (moan[i] * 0.9 + moan2[i] * 0.45) * s ** 1.5 +
      flap[i] * 0.22 * s ** 2 * flutter;
  }
  // The shutters knocking in their frames at the height of it.
  const knocks = new Float32Array(length);
  for (let k = 0; k < 5; k++)
    knocks[Math.round((0.8 + rand() * 0.9) * sampleRate)] = 0.5 + rand() * 0.5;
  const wood = modal(knocks, sampleRate, [
    [260, 0.03, 1],
    [610, 0.02, 0.7],
    [1240, 0.012, 0.4],
  ]);
  mix(out, wood, sampleRate, 0, 2.5, () => 1);
  return normalise(out, 0.75);
}
