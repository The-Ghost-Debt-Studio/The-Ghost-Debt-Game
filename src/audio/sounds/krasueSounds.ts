import { hall, place, type Stereo } from "@/audio/dread";
import {
  biquad,
  bubble,
  formant,
  noise,
  normalise,
  softClip,
  stickSlip,
  sweep,
  wrapLoop,
} from "@/audio/synth";
import { scareBlow } from "./scareSounds";

/** Wordless female-like lament, breath and subharmonics; original synthesized audio. */
export function krasueLament(rate: number, rand: () => number): Float32Array {
  const out = new Float32Array(Math.round(rate * 6.25));
  const air = formant(noise(out.length, rand), rate, [
    [730, 180, 0.7],
    [1350, 220, 0.6],
    [3100, 450, 0.3],
  ]);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase += (185 + Math.sin(t * 0.94) * 38 + Math.sin(t * 32) * 3) / rate;
    const swell = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin((t * Math.PI) / 3 - 1)) ** 2;
    const voiced = Math.sin(phase * Math.PI * 2) * 0.36 + Math.sin(phase * Math.PI * 4.016) * 0.13;
    out[i] = (voiced + air[i] * 1.8 + Math.sin(t * Math.PI * 2 * 43) * 0.09) * swell;
  }
  return normalise(wrapLoop(out, rate, 0.25), 0.48);
}

/** An immediate open-vowel scream, with breath, a ragged rise and dying tail. */
export function krasueShriek(rate: number, rand: () => number): Float32Array {
  const out = new Float32Array(Math.round(rate * 2.4));
  const excitation = noise(out.length, rand);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    phase +=
      (570 + Math.sin((Math.min(1, t / 0.35) * Math.PI) / 2) * 260 + Math.sin(t * 47) * 29) / rate;
    excitation[i] =
      Math.sin(phase * Math.PI * 2) * 0.6 +
      Math.sin(phase * Math.PI * 4) * 0.2 +
      excitation[i] * 0.45;
  }
  const voice = formant(excitation, rate, [
    [850, 260, 1],
    [1700, 350, 0.7],
    [2900, 450, 0.5],
    [3800, 650, 0.3],
  ]);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const envelope = Math.min(1, t / 0.025) * Math.min(1, (2.4 - t) / 0.45);
    out[i] = Math.tanh(voice[i] * 2.8) * envelope * (0.85 + Math.sin(t * 53) * 0.15);
  }
  out[out.length - 1] = 0;
  return normalise(out, 0.6);
}

/**
 * The scare as it swoops in out of the dark: a rush of air that closes fast, a
 * stab of clashing, bowed screeches and a low blow felt in the chest, then a
 * long ragged tail. Original synthesized audio; plays once per arrival.
 */
export function krasueSting(rate: number, rand: () => number): Float32Array {
  const length = 3.2;
  const out = new Float32Array(Math.round(rate * length));
  // The rush: air torn past it, brightening as it closes, cut off as it brakes.
  const rush = sweep(
    noise(out.length, rand),
    rate,
    "bandpass",
    (t) => 380 + 2600 * Math.min(1, t / 0.75) ** 1.6,
    1.4,
  );
  // A cluster of bowed, out-of-tune screeches a semitone apart, wavering.
  const cluster = [622, 659, 698, 741, 1245, 1319, 1397];
  const phases = cluster.map(() => rand());
  const bow = noise(out.length, rand);
  let thud = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const hit = Math.max(0, t - 0.04);
    let screech = 0;
    for (let k = 0; k < cluster.length; k++) {
      const f = cluster[k] * (1 + 0.012 * Math.sin(t * (21 + k * 3.7) + k) + 0.004 * bow[i]);
      phases[k] += f / rate;
      const p = phases[k] % 1;
      // A bowed string's saw, softened at the top.
      screech += (2 * p - 1) * (k < 4 ? 0.22 : 0.12);
    }
    const stab = hit > 0 ? Math.min(1, hit / 0.012) * (0.25 + 0.75 * Math.exp(-hit / 0.55)) : 0;
    const tail = Math.min(1, Math.max(0, length - t) / 0.9);
    // The blow: a falling sine, felt more than heard.
    thud += (46 - 18 * Math.min(1, hit / 0.6)) / rate;
    const body = hit > 0 ? Math.sin(thud * Math.PI * 2) * Math.exp(-hit / 0.42) * 0.9 : 0;
    const air = rush[i] * 2.4 * Math.min(1, t / 0.35) * Math.exp(-Math.max(0, t - 0.75) / 0.18);
    out[i] = (Math.tanh(screech * 1.6) * stab * 0.8 + body + air + bow[i] * stab * 0.06) * tail;
  }
  out[out.length - 1] = 0;
  return normalise(out, 0.85);
}

/** A throat's pulses, `pitch(t)` a second, rough and breathy: what every voice of hers is made of. */
function throat(
  rate: number,
  rand: () => number,
  seconds: number,
  pitch: (t: number) => number,
  rough: number,
): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  let phase = 0;
  let wobble = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    wobble += (rand() * 2 - 1 - wobble) * 0.02;
    phase += (pitch(t) * (1 + rough * wobble * 3)) / rate;
    if (phase >= 1) phase -= 1;
    const pulse = phase < 0.4 ? Math.sin((phase / 0.4) * Math.PI) ** 2 : 0;
    out[i] = pulse * 2 - 0.5 + (rand() * 2 - 1) * rough * (0.25 + pulse);
  }
  return out;
}

/**
 * Feeding, from the dark behind a stone: something soft pulled until it tears, wet chewing, a
 * swallow, and a low hum of content between. It loops.
 */
export function krasueFeeding(rate: number, rand: () => number): Float32Array {
  const seconds = 9.2;
  const out = new Float32Array(Math.round(seconds * rate));
  const chew = (at: number, gain: number) => {
    const wet = sweep(
      noise(Math.round(0.16 * rate), rand),
      rate,
      "bandpass",
      (t) => 520 + 1500 * Math.sin(Math.min(1, t / 0.16) * Math.PI),
      1.6,
    );
    for (let i = 0; i < wet.length; i++) {
      const t = i / rate;
      wet[i] *= Math.min(1, t / 0.012) * Math.exp(-t / 0.05);
    }
    place(out, wet, rate, at, gain);
    for (let k = 0; k < 4; k++)
      place(
        out,
        bubble(rate, 340 + rand() * 900, 0.006 + rand() * 0.012, 0.9),
        rate,
        at + 0.02 + rand() * 0.11,
        gain * (0.12 + rand() * 0.2),
      );
  };
  const tear = (at: number, long: number) => {
    // Fibres letting go, faster and faster, and then all of them.
    const length = Math.round(long * rate);
    const fibres = stickSlip(
      length,
      rate,
      rand,
      (t) => 26 + 210 * (t / long) ** 2,
      (t) => 0.35 + 0.65 * (t / long),
      0.9,
    );
    const flesh = formant(fibres, rate, [
      [420, 260, 5],
      [1350, 620, 4],
      [2900, 1200, 2.4],
    ]);
    place(out, flesh, rate, at, 1.15);
    const snap = noise(Math.round(0.07 * rate), rand);
    for (let i = 0; i < snap.length; i++) snap[i] *= Math.exp(-i / (0.011 * rate));
    place(out, biquad(snap, rate, "lowpass", 2600, 0.7), rate, at + long, 0.8);
  };
  const hum = (at: number, long: number, pitch: number) => {
    const voice = formant(
      throat(rate, rand, long, (t) => pitch * (1 + 0.05 * Math.sin(t * 5.2)), 0.5),
      rate,
      [
        [310, 130, 1],
        [820, 190, 0.35],
      ],
    );
    for (let i = 0; i < voice.length; i++)
      voice[i] *= Math.sin(Math.min(1, i / voice.length) * Math.PI) ** 1.2;
    place(out, voice, rate, at, 0.75);
  };
  const swallow = (at: number) => {
    place(out, bubble(rate, 150, 0.05, 0.5), rate, at, 0.55);
    place(out, bubble(rate, 240, 0.03, 1.1), rate, at + 0.09, 0.4);
  };
  tear(0.35, 0.62);
  for (const at of [1.3, 1.62, 1.97, 2.26, 2.66]) chew(at, 0.7 + rand() * 0.4);
  swallow(3.02);
  hum(3.35, 1.25, 96);
  tear(4.7, 0.42);
  tear(5.3, 0.3);
  for (const at of [5.95, 6.2, 6.52, 6.9, 7.18, 7.6]) chew(at, 0.65 + rand() * 0.45);
  swallow(7.95);
  hum(8.15, 0.8, 88);
  return normalise(wrapLoop(softClip(out, 1.4), rate, 0.2), 0.8);
}

/** Feeling for Sora in the dark: two short wet breaths in through the nose, and a click in the throat. */
export function krasueSniff(rate: number, rand: () => number): Float32Array {
  const out = new Float32Array(Math.round(1.5 * rate));
  const breath = (at: number, long: number, gain: number, high: number) => {
    const air = formant(noise(Math.round(long * rate), rand), rate, [
      [high, 420, 1],
      [high * 2.15, 900, 0.8],
      [high * 4.4, 1500, 0.35],
    ]);
    for (let i = 0; i < air.length; i++) {
      const u = i / air.length;
      // Drawn in: it swells, and is stopped short.
      air[i] *= u ** 1.4 * Math.min(1, (1 - u) / 0.08) * (0.8 + 0.2 * Math.sin(u * 60));
    }
    place(out, air, rate, at, gain);
  };
  breath(0, 0.2, 0.8, 760);
  breath(0.27, 0.34, 1, 900 + rand() * 160);
  // The croak: single pulses, slowing.
  let at = 0.74;
  for (let k = 0, gap = 0.028; k < 11 && at < 1.4; k++, at += gap, gap *= 1.16) {
    const click = noise(Math.round(0.02 * rate), rand);
    for (let i = 0; i < click.length; i++) click[i] *= Math.exp(-i / (0.0016 * rate));
    const knock = formant(click, rate, [
      [610, 130, 3],
      [1480, 260, 2],
      [2500, 400, 1],
    ]);
    place(out, knock, rate, at, 0.85 * (1 - k * 0.05));
  }
  return normalise(out, 0.85);
}

/** A surge: the growl in her throat breaking upward into a shriek, as she comes. */
export function krasueSnarl(rate: number, rand: () => number): Float32Array {
  const seconds = 1.5;
  const up = (t: number) => Math.min(1, t / 0.95);
  const voice = formant(
    throat(rate, rand, seconds, (t) => 58 + 520 * up(t) ** 3.2, 1.1),
    rate,
    [
      [640, 260, 1],
      [1250, 320, 0.9],
      [2600, 500, 0.6],
      [3700, 800, 0.35],
    ],
  );
  for (let i = 0; i < voice.length; i++) {
    const t = i / rate;
    voice[i] *=
      Math.min(1, t / 0.05) * (0.35 + 0.65 * up(t) ** 1.5) * Math.min(1, (seconds - t) / 0.4);
  }
  return normalise(softClip(normalise(voice, 1), 3.2), 0.85);
}

/**
 * Out of the dark and past the ear: the scream is there at once, at full weight; it is at Sora's
 * face about 0.95 s in, with the air torn behind it, and then drops away in pitch as it goes.
 */
export function krasueBurst(rate: number, rand: () => number): Float32Array {
  const seconds = 2.6;
  const there = 0.95;
  const gone = (t: number) => Math.max(0, t - there);
  const fall = (t: number) => 1 - 0.3 * (1 - Math.exp(-gone(t) / 0.12));
  const near = (t: number) =>
    t < there ? 0.5 + 0.5 * (t / there) ** 2 : 1 / (1 + (gone(t) / 0.2) ** 1.7);
  const voice = formant(
    throat(
      rate,
      rand,
      seconds,
      (t) => (690 + 190 * Math.sin(t * 3) + 34 * Math.sin(t * 57)) * fall(t),
      0.9,
    ),
    rate,
    [
      [980, 320, 1],
      [1900, 420, 0.9],
      [3100, 600, 0.6],
      [4300, 900, 0.3],
    ],
  );
  const air = sweep(
    noise(voice.length, rand),
    rate,
    "bandpass",
    (t) => (t < there ? 420 + 2500 * (t / there) ** 3 : 2900 * Math.exp(-gone(t) / 0.35) + 240),
    1.1,
  );
  const out = softClip(normalise(voice, 1), 2.6);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    out[i] =
      (out[i] * 0.75 + air[i] * 1.9 * near(t)) *
      near(t) *
      Math.min(1, t / 0.008) *
      Math.min(1, (seconds - t) / 0.5);
  }
  return normalise(out, 0.92);
}

/** When her face arrives, and when everything is cut off (s): the picture keeps to these. */
export const MAW = { strikes: 0.12, cut: 0.82 } as const;

/**
 * Caught. A drawn breath, then everything at once: the deepest blow, her scream on both sides of
 * the head, and a wet crunch. It is cut off dead, as the picture is; only something low goes on.
 */
export function krasueMaw(rate: number, rand: () => number): Stereo {
  const length = Math.round(3.4 * rate);
  const out: Stereo = [new Float32Array(length), new Float32Array(length)];
  const blow = scareBlow(rate, rand, "dark");
  const gasp = formant(noise(Math.round(MAW.strikes * rate), rand), rate, [
    [900, 500, 1],
    [2400, 900, 0.7],
  ]);
  for (let i = 0; i < gasp.length; i++) gasp[i] *= (i / gasp.length) ** 2;
  out.forEach((side, k) => {
    place(side, gasp, rate, 0, 0.5);
    place(side, blow[k], rate, MAW.strikes, 1);
    const scream = softClip(
      normalise(
        formant(
          throat(
            rate,
            rand,
            1.2,
            (t) => (k ? 760 : 715) * (1 + 0.28 * Math.min(1, t / 0.2)) + 48 * Math.sin(t * 61),
            1.3,
          ),
          rate,
          [
            [1050, 380, 1],
            [2050, 460, 1],
            [3300, 700, 0.7],
          ],
        ),
        1,
      ),
      3,
    );
    place(side, scream, rate, MAW.strikes, 0.8);
    const crunch = stickSlip(
      Math.round(0.2 * rate),
      rate,
      rand,
      (t) => 70 + 900 * t,
      () => 1,
      0.9,
    );
    place(
      side,
      formant(crunch, rate, [
        [380, 240, 6],
        [1150, 500, 5],
        [2700, 900, 3],
      ]),
      rate,
      MAW.cut - 0.2,
      1.3,
    );
    const cut = Math.round(MAW.cut * rate);
    const fade = Math.round(0.012 * rate);
    for (let i = cut; i < length; i++) side[i] *= Math.max(0, 1 - (i - cut) / fade);
    let phase = 0;
    for (let i = cut; i < length; i++) {
      const t = (i - cut) / rate;
      phase += (34 + 22 * Math.exp(-t / 0.08)) / rate;
      side[i] +=
        Math.sin(2 * Math.PI * phase) * Math.min(1, t / 0.004) * Math.exp(-t / 0.75) * 0.55;
    }
    normalise(side, 0.96);
    for (let i = 0; i < rate * 0.3; i++) side[length - 1 - i] *= i / (rate * 0.3);
  });
  return out;
}

/** Far off over the trees, driven away: one long cry, and the night closing over it. */
export function krasueDriven(rate: number, rand: () => number): Float32Array {
  const seconds = 4.5;
  const voice = formant(
    throat(
      rate,
      rand,
      seconds,
      (t) => 540 + 330 * Math.sin(Math.min(1, t / 1.6) * 2.4) - 60 * t,
      0.7,
    ),
    rate,
    [
      [860, 260, 1],
      [1650, 380, 0.6],
      [2700, 500, 0.3],
    ],
  );
  for (let i = 0; i < voice.length; i++) {
    const t = i / rate;
    voice[i] *= Math.min(1, t / 0.06) * Math.exp(-Math.max(0, t - 0.9) / 0.55);
  }
  return normalise(hall(normalise(voice, 1), rate, 0.45), 0.8);
}
