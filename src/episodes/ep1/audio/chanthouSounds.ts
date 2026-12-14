import { biquad, boardCreak, decay, formant, mix, modal, noise, normalise } from "@/audio/synth";

/**
 * Cinema-grade procedural Foley & atmospheric horror SFX for Episode 1's expanded
 * unnamed-servant puzzle and haunted scenes.
 *
 * Pure deterministic Float32Array synthesis routed through AudioSystem's HRTF
 * spatializer, active room convolution reverb, and master cinema limiter.
 */

const n = (s: number, rate: number) => Math.max(1, Math.round(s * rate));

/** Crisp short impulse burst shaped for exciting wooden or metallic modal resonators. */
function impulse(
  seconds: number,
  rate: number,
  rand: () => number,
  roughness = 0.35,
): Float32Array {
  const len = n(seconds, rate);
  const out = new Float32Array(len);
  const atk = Math.max(2, n(0.0025, rate));
  for (let i = 0; i < atk && i < len; i++) {
    const env = 1 - i / atk;
    out[i] = env * (1 - roughness + roughness * (rand() * 2 - 1));
  }
  return out;
}

/**
 * 1. Shop 7 — Self-Running 1920 Singer Treadle Burst (~2.15 s).
 * Multi-layered cast-iron treadle rocker thump, oiled leather drive-belt whirr,
 * and oscillating steel needle-bar clicks subtly quickening in tempo.
 */
export function sewingTreadleBurst(rate: number, rand: () => number): Float32Array {
  const dur = 2.15;
  const length = n(dur, rate);
  const out = new Float32Array(length);

  // Continuous oiled-leather drive belt friction bed modulated by flywheel stroke
  const belt = noise(length, rand);
  biquad(belt, rate, "bandpass", 620, 2.2);
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const stroke = 0.45 + 0.55 * Math.sin(t * Math.PI * 2 * 4.4) ** 2;
    const env = Math.min(1, t / 0.14) * Math.min(1, (dur - t) / 0.12);
    out[i] += belt[i] * 0.16 * stroke * env;
  }

  // Rhythmic cast-iron treadle rockers + crisp steel needle-bar stitch clicks
  let t = 0.04;
  let step = 0;
  while (t < dur - 0.1) {
    const tempo = 0.175 - Math.min(0.032, step * 0.0025);
    const jitter = (rand() - 0.5) * 0.006;

    // Steel needle-bar strike (metallic high modes)
    const needle = modal(impulse(0.06, rate, rand, 0.25), rate, [
      [1820 * (0.97 + rand() * 0.06), 0.016, 0.55],
      [3380 * (0.96 + rand() * 0.08), 0.011, 0.85],
      [5120, 0.007, 0.4],
    ]);
    mix(out, needle, rate, t + jitter, 0.65, decay(0.035));

    // Every second stitch: deeper cast-iron treadle rocker thump + wooden cabinet resonance
    if (step % 2 === 0) {
      const iron = modal(impulse(0.14, rate, rand, 0.4), rate, [
        [86, 0.075, 0.9],
        [174, 0.048, 0.6],
        [430, 0.028, 0.35],
      ]);
      mix(out, iron, rate, t + 0.014, 0.68, decay(0.095));
    }
    t += tempo;
    step++;
  }

  biquad(out, rate, "highpass", 42, 0.7);
  return normalise(out, 0.82);
}

/**
 * 1b. Shop 7 — Sudden Treadle Dead-Stop (~0.9 s).
 * Crisp metallic presser-foot arrest + brief flywheel coast click + cold breath tail.
 */
export function sewingDeadStop(rate: number, rand: () => number): Float32Array {
  const length = n(0.9, rate);
  const out = new Float32Array(length);

  // Sharp metallic latch stop
  const stopMetal = modal(impulse(0.16, rate, rand, 0.2), rate, [
    [410, 0.055, 0.7],
    [1640, 0.025, 0.9],
    [3920, 0.014, 0.75],
  ]);
  mix(out, stopMetal, rate, 0.01, 0.95, decay(0.12));

  // Tiny wooden table settle knock 45 ms later
  const settle = modal(impulse(0.12, rate, rand, 0.3), rate, [
    [118, 0.06, 0.8],
    [264, 0.035, 0.45],
  ]);
  mix(out, settle, rate, 0.055, 0.45, decay(0.08));

  // Whisper-quiet cold exhale in the dead silence afterward
  const air = formant(noise(n(0.65, rate), rand), rate, [
    [540, 180, 0.5],
    [1380, 260, 0.75],
  ]);
  mix(out, air, rate, 0.22, 0.24, (t) => Math.sin(Math.min(1, t / 0.62) * Math.PI) ** 1.6);

  return normalise(out, 0.8);
}

/**
 * 2. Funeral Store Room — Hollow Wooden Bucket Water Slap & Cold Surge (~1.45 s).
 * Wet slap inside coopered wood staves + splashing droplet tail + subtle sub-bass chill.
 */
export function wetBucketSlap(rate: number, rand: () => number): Float32Array {
  const length = n(1.45, rate);
  const out = new Float32Array(length);

  // Coopered wood cavity + wet surface slap
  const slap = modal(impulse(0.24, rate, rand, 0.55), rate, [
    [165, 0.085, 0.9],
    [325, 0.055, 0.72],
    [610, 0.032, 0.48],
  ]);
  mix(out, slap, rate, 0.02, 0.9, decay(0.18));

  // Wet broadband splash spray & sloshing water ripple
  const splash = noise(n(0.95, rate), rand);
  biquad(splash, rate, "bandpass", 1450, 0.85);
  mix(out, splash, rate, 0.025, 0.78, (t) => Math.min(1, t / 0.018) * Math.exp(-t / 0.22));

  // Distinct dripping droplets falling back into the bucket water
  for (let d = 0; d < 6; d++) {
    const at = 0.22 + d * 0.14 + rand() * 0.08;
    const f0 = 720 + rand() * 680;
    const dropLen = n(0.065, rate);
    const drop = new Float32Array(dropLen);
    let ph = 0;
    for (let i = 0; i < dropLen; i++) {
      const t = i / rate;
      const f = f0 * (1 + t * 5.8);
      ph += (2 * Math.PI * f) / rate;
      drop[i] = Math.sin(ph) * Math.exp(-t / 0.015) * Math.min(1, t / 0.002);
    }
    mix(out, drop, rate, at, 0.28 + rand() * 0.18, () => 1);
  }

  // Deep cold dread sub-bass drop under the splash (felt more than heard)
  let subPh = 0;
  for (let i = 0; i < n(0.85, rate); i++) {
    const t = i / rate;
    const f = 58 - 20 * Math.min(1, t / 0.55);
    subPh += (2 * Math.PI * f) / rate;
    out[i] += Math.sin(subPh) * 0.42 * Math.min(1, t / 0.04) * Math.exp(-t / 0.34);
  }

  return normalise(out, 0.88);
}

/**
 * 3. Upstairs Loom Room — Heavy Cambodian Wooden Loom Beater Double-Clack (~1.65 s).
 * Twin hardwood batten impacts, creaking timber joinery, and taut silk warp-beam twang.
 */
export function loomBeaterClack(rate: number, rand: () => number): Float32Array {
  const length = n(1.65, rate);
  const out = new Float32Array(length);

  for (const [at, amp, pitch] of [
    [0.03, 0.95, 1.0],
    [0.64, 0.84, 1.04],
  ] as const) {
    // Heavy solid teak beater slam
    const batten = modal(impulse(0.32, rate, rand, 0.42), rate, [
      [136 * pitch, 0.11, 1.0],
      [288 * pitch, 0.065, 0.72],
      [540 * pitch, 0.038, 0.48],
      [960 * pitch, 0.018, 0.28],
    ]);
    mix(out, batten, rate, at, amp, decay(0.24));

    // Loose wooden heddle clatter 32 ms after the main beat
    const heddle = modal(impulse(0.14, rate, rand, 0.35), rate, [
      [410 * pitch, 0.042, 0.65],
      [820 * pitch, 0.022, 0.45],
    ]);
    mix(out, heddle, rate, at + 0.032, amp * 0.45, decay(0.11));

    // Taut silk warp-beam low plucked string overtone
    const twangLen = n(0.45, rate);
    const twang = new Float32Array(twangLen);
    for (let i = 0; i < twangLen; i++) {
      const t = i / rate;
      const f = 186 * pitch * (1 + 0.03 * Math.exp(-t / 0.04));
      twang[i] =
        (Math.sin(2 * Math.PI * f * t) * 0.7 + Math.sin(2 * Math.PI * f * 2.01 * t) * 0.3) *
        Math.exp(-t / 0.14);
    }
    mix(out, twang, rate, at + 0.008, amp * 0.26, () => 1);
  }

  // Subtle stressed teak frame creak trailing the second beat
  const frameCreak = boardCreak(rate, rand);
  mix(out, frameCreak, rate, 0.78, 0.32, decay(0.55));

  return normalise(out, 0.86);
}

/**
 * 3b. Upstairs Loom Room — Snagged Raw-Silk Warp Snap & Bobbin Fall (~1.15 s).
 * Multiple high-tension silk threads snapping + wooden warp bar dropping onto teak steps.
 */
export function silkWebSnap(rate: number, rand: () => number): Float32Array {
  const length = n(1.15, rate);
  const out = new Float32Array(length);

  // Staggered crisp raw-silk thread snaps (high-frequency taut pulls)
  for (const [at, f] of [
    [0.02, 2450],
    [0.09, 3150],
    [0.14, 1980],
    [0.21, 3680],
    [0.27, 2720],
  ] as const) {
    const snap = noise(n(0.045, rate), rand);
    biquad(snap, rate, "bandpass", f, 3.2);
    mix(out, snap, rate, at, 0.72, decay(0.012));

    const ping = modal(impulse(0.09, rate, rand, 0.15), rate, [
      [f * 0.35, 0.032, 0.45],
      [f * 0.72, 0.016, 0.5],
    ]);
    mix(out, ping, rate, at, 0.42, decay(0.055));
  }

  // Carved wooden bobbin & warp bar tumbling onto the lower teak steps
  for (const [at, amp, s] of [
    [0.34, 0.82, 1.0],
    [0.52, 0.48, 1.08],
    [0.67, 0.24, 1.14],
  ] as const) {
    const clack = modal(impulse(0.18, rate, rand, 0.35), rate, [
      [220 * s, 0.058, 0.8],
      [510 * s, 0.032, 0.65],
      [1120 * s, 0.014, 0.38],
    ]);
    mix(out, clack, rate, at, amp, decay(0.12));
  }

  return normalise(out, 0.85);
}

/**
 * 4. Yay Mey's Room — Wet Knuckle Knocks on Slatted Teak Window (~2.45 s).
 * Three deliberate hollow teak shutter raps + subtle loose louver slat rattle + cold draft.
 */
export function shutterWetKnock(rate: number, rand: () => number): Float32Array {
  const length = n(2.45, rate);
  const out = new Float32Array(length);

  for (const [at, amp] of [
    [0.04, 0.78],
    [0.76, 0.92],
    [1.54, 1.0],
  ] as const) {
    const s = 0.96 + rand() * 0.08;
    const panel = modal(impulse(0.28, rate, rand, 0.32), rate, [
      [126 * s, 0.085, 1.0],
      [268 * s, 0.052, 0.72],
      [485 * s, 0.032, 0.46],
      [840 * s, 0.016, 0.25],
    ]);
    mix(out, panel, rate, at, amp, decay(0.2));

    // Tiny wet wooden louver slat buzz right after the knuckle hits
    const slat = modal(impulse(0.11, rate, rand, 0.45), rate, [
      [740 * s, 0.028, 0.55],
      [1480 * s, 0.015, 0.35],
    ]);
    mix(out, slat, rate, at + 0.022, amp * 0.34, decay(0.075));
  }

  // Soft chill breeze seeping through the wooden window bars after the third knock
  const draft = formant(noise(n(0.95, rate), rand), rate, [
    [390, 140, 0.65],
    [980, 240, 0.45],
  ]);
  mix(out, draft, rate, 1.5, 0.22, (t) => Math.sin(Math.min(1, t / 0.92) * Math.PI) ** 1.5);

  return normalise(out, 0.84);
}

/**
 * 5. Attic — Dressmaker's Form Pivot & Heavy Floorboard Groan (~1.45 s).
 * Dry hardwood tripod twist + frayed silk rustle behind Sora's back.
 */
export function atticCollarTurn(rate: number, rand: () => number): Float32Array {
  const length = n(1.45, rate);
  const out = new Float32Array(length);

  // Slow strained dry timber creak
  const timber = boardCreak(rate, rand);
  mix(out, timber, rate, 0.04, 0.85, decay(0.95));

  // Crisp dry silk/linen collar rustle as the form turns
  const cloth = noise(n(0.7, rate), rand);
  biquad(cloth, rate, "bandpass", 2300, 1.2);
  mix(out, cloth, rate, 0.18, 0.28, (t) => Math.sin(Math.min(1, t / 0.66) * Math.PI) ** 1.4);

  // Subtle low sub-timber settle weight
  const settle = modal(impulse(0.22, rate, rand, 0.4), rate, [
    [76, 0.11, 0.9],
    [154, 0.06, 0.55],
  ]);
  mix(out, settle, rate, 0.72, 0.48, decay(0.18));

  return normalise(out, 0.8);
}

/**
 * 6. Brick Village Well — Cinematic Silent Appeasement Cue (~4.6 s).
 * Deep stilling water wash + soft mournful bowed Khmer tro minor-fifth swell
 * + fading quiet exhale — emotionally resonant, zero jump-scare harshness.
 */
export function wellAppeasementSigh(rate: number, rand: () => number): Float32Array {
  const dur = 4.6;
  const length = n(dur, rate);
  const out = new Float32Array(length);

  // Gentle water ripples slowing to glassy calm
  const water = noise(n(2.8, rate), rand);
  biquad(water, rate, "bandpass", 520, 1.3);
  mix(out, water, rate, 0.05, 0.26, (t) => Math.min(1, t / 0.35) * Math.exp(-t / 1.15));

  // Soft mournful bowed harmonic swell (D3 146.8 Hz + A3 220 Hz + faint F4 349.2 Hz, slow vibrato)
  let p1 = 0;
  let p2 = 0;
  let p3 = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const env =
      Math.min(1, Math.max(0, (t - 0.25) / 1.35)) ** 1.5 *
      Math.min(1, Math.max(0, (dur - t) / 1.85)) ** 1.6;
    const vib = 1 + 0.0045 * Math.sin(2 * Math.PI * 4.2 * t);
    p1 += (2 * Math.PI * 146.83 * vib) / rate;
    p2 += (2 * Math.PI * 220.0 * vib) / rate;
    p3 += (2 * Math.PI * 349.23 * vib) / rate;
    const bowed =
      Math.sin(p1) * 0.42 + Math.sin(p1 * 2) * 0.14 + Math.sin(p2) * 0.28 + Math.sin(p3) * 0.11;
    out[i] += bowed * 0.42 * env;
  }

  // Quiet human-like release sigh melting into the warm incense silence
  const sigh = formant(noise(n(2.2, rate), rand), rate, [
    [460, 170, 0.72],
    [1180, 260, 0.6],
    [2150, 380, 0.22],
  ]);
  mix(out, sigh, rate, 1.65, 0.34, (t) => Math.sin(Math.min(1, t / 2.1) * Math.PI) ** 1.8);

  biquad(out, rate, "lowpass", 3400, 0.7);
  return normalise(out, 0.74);
}
