import { biquad, noise } from "@/audio/synth";

/**
 * A sound as it comes down a 1930s telephone line: only the middle of it (about 350 Hz
 * to 3.2 kHz), the carbon earpiece squashing the loud parts, and the line's own faint
 * hiss and 50 Hz hum underneath. For the breath heard on the dead line (Prologue).
 */
export function telephoneLine(
  input: Float32Array,
  sampleRate: number,
  rand: () => number,
): Float32Array {
  const band = biquad(
    biquad(
      biquad(Float32Array.from(input), sampleRate, "highpass", 380, 0.8),
      sampleRate,
      "highpass",
      380,
      0.8,
    ),
    sampleRate,
    "lowpass",
    3100,
    0.8,
  );
  let peak = 1e-6;
  for (const v of band) peak = Math.max(peak, Math.abs(v));
  const hiss = biquad(noise(band.length, rand), sampleRate, "bandpass", 2400, 0.6);
  const out = new Float32Array(band.length);
  for (let i = 0; i < band.length; i++) {
    const t = i / sampleRate;
    // Carbon: soft saturation, the breath thickened and flattened.
    const v = Math.tanh((band[i] / peak) * 2.2) * 0.62;
    out[i] = v + hiss[i] * 0.012 + Math.sin(2 * Math.PI * 50 * t) * 0.006;
  }
  return out;
}
