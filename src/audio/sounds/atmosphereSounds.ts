import { biquad, mix, noise, normalise } from "../synth";

/** Wet leaves being brushed twice, followed by a smaller movement; no voice or attack cue. */
export function foliageMovement(rate: number, random: () => number): Float32Array {
  const out = new Float32Array(Math.round(rate * 4.6));
  for (const [at, duration, gain] of [
    [0.12, 1.05, 0.8],
    [1.55, 1.2, 1],
    [3.2, 0.9, 0.55],
  ]) {
    const take = biquad(noise(Math.round(rate * duration), random), rate, "bandpass", 1250, 0.65);
    const detail = biquad(noise(take.length, random), rate, "highpass", 3300, 0.7);
    for (let i = 0; i < take.length; i++) take[i] += detail[i] * 0.14;
    mix(
      out,
      take,
      rate,
      at,
      gain,
      (t) => Math.sin((Math.PI * t) / duration) ** 2 * (0.55 + 0.45 * Math.sin(t * 29) ** 2),
    );
  }
  return normalise(out, 0.6);
}
