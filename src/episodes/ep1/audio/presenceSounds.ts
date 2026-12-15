import { biquad, noise, normalise } from "@/audio/synth";

/** A breath-driven, corroded brass strain with an irregular creaking tail. */
export function spiritRattle(rate: number, rand: () => number): Float32Array {
  const out = biquad(noise(Math.round(rate * 3.8), rand), rate, "bandpass", 920, 1.8);
  const phases = [rand(), rand(), rand()].map((p) => p * Math.PI * 2);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const envelope = Math.min(1, t / 0.65) * Math.exp(-t * 1.05) * Math.min(1, (3.8 - t) / 0.25);
    let ring = 0;
    [187, 283, 431].forEach((f, k) => {
      ring += Math.sin(t * Math.PI * 2 * f + phases[k] + 0.7 * Math.sin(t * 9.1)) * 0.11;
    });
    out[i] = (out[i] * 0.7 + ring) * envelope;
  }
  return normalise(out, 0.65);
}
