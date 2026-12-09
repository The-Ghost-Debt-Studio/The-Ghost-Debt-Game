#!/usr/bin/env node
// The loading screen's music: "The Long Wait", an original dread bed synthesised here from
// nothing (no samples, so nothing to license). One 64 s loop that is seamless by construction:
// every tone completes whole cycles in the loop, every note that rings past the end wraps
// round to the start, and filters and reverb run over the loop three times so only their
// settled third pass is kept.
//
//   - a low A drone with a slow 4 s beat and a breathing swell
//   - wind in the eaves: band-passed noise whose centre drifts
//   - three distant pagoda-bell strikes, one rising out of its own reversed swell
//   - a far-off music box that answers the title theme with four falling notes, the last one
//     wrong (flat), with tape wow on it
//   - a faint, slow heartbeat that comes and goes
//
// Levelled to -24 LUFS (it sits under the loading screen, below the -21 LUFS title music)
// and written as 48 kHz Ogg Opus + AAC (.m4a) to public/assets/ui/mus_loading_dread.*.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "public/assets/ui");
const NAME = "mus_loading_dread";
const RATE = 48000;
const LOOP = 64; // seconds
const N = RATE * LOOP;
const TAU = Math.PI * 2;

// Deterministic noise so the file rebuilds identically.
let seed = 0x5eed1932;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

/** Rounds a frequency so it completes a whole number of cycles in the loop. */
const fq = (hz) => Math.round(hz * LOOP) / LOOP;
const midi = (note) => 440 * 2 ** ((note - 69) / 12);

const dryL = new Float32Array(N);
const dryR = new Float32Array(N);
const sendL = new Float32Array(N); // what goes to the reverb
const sendR = new Float32Array(N);

/** Adds a sample at loop position i (wrapping), panned -1..1, with a reverb send. */
function put(i, v, pan, send) {
  const k = ((i % N) + N) % N;
  const l = Math.cos(((pan + 1) * Math.PI) / 4);
  const r = Math.sin(((pan + 1) * Math.PI) / 4);
  dryL[k] += v * l * (1 - send);
  dryR[k] += v * r * (1 - send);
  sendL[k] += v * l * send;
  sendR[k] += v * r * send;
}

// 1. Drone: A1 against a quarter-hertz-detuned twin (one slow beat every 4 s), a quiet fifth
// and octave, swelling over 32 s and gently saturated.
{
  const parts = [
    [fq(55), 0.32, -0.25],
    [fq(55.25), 0.3, 0.25],
    [fq(82.40625), 0.1, 0.1],
    [fq(110.5), 0.06, -0.1],
    [fq(164.8125), 0.025, 0.3],
  ];
  for (let i = 0; i < N; i++) {
    const t = i / RATE;
    const swell = 0.74 + 0.26 * Math.sin((TAU * t) / 32 - Math.PI / 2);
    for (const [f, a, pan] of parts) {
      const v = Math.tanh(Math.sin(TAU * f * t) * 1.4) * a * swell;
      put(i, v, pan, 0.18);
    }
  }
}

// 2. Wind: white noise through a resonant band-pass whose centre wanders between ~250 and
// ~700 Hz. Run over the loop twice so the filter's state wraps seamlessly.
{
  const noise = new Float32Array(N);
  for (let i = 0; i < N; i++) noise[i] = rand() * 2 - 1;
  for (const [pan, phase] of [
    [-0.6, 0],
    [0.6, Math.PI * 0.7],
  ]) {
    let low = 0;
    let band = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const t = i / RATE;
        const centre = 420 + 230 * Math.sin((TAU * t) / 16 + phase) * Math.sin((TAU * t) / 64);
        const f = 2 * Math.sin((Math.PI * centre) / RATE);
        const q = 0.12;
        low += f * band;
        const high = noise[i] - low - q * band;
        band += f * high;
        if (pass === 1) {
          const gust = 0.5 + 0.5 * Math.sin((TAU * t) / 32 + phase);
          put(i, band * 0.05 * (0.35 + 0.65 * gust * gust), pan, 0.45);
        }
      }
    }
  }
}

// 3. Distant pagoda bells: inharmonic partials with long decays.
function bell(at, root, amp, pan, { reverse = 0 } = {}) {
  const partials = [
    [1, 1, 9],
    [2.0, 0.45, 6],
    [2.76, 0.32, 4.5],
    [5.4, 0.16, 2.6],
    [8.93, 0.07, 1.4],
  ];
  const len = Math.floor(RATE * 12);
  const start = Math.floor(at * RATE);
  for (let j = 0; j < len; j++) {
    const t = j / RATE;
    let v = 0;
    for (const [ratio, a, decay] of partials) {
      // A slight beat between two copies of each partial, like a cast bell's warble.
      const f = root * ratio;
      v +=
        a * Math.exp(-t / decay) * (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.0021 * t));
    }
    const attack = Math.min(1, t / 0.004);
    put(start + j, v * amp * attack, pan, 0.72);
  }
  if (reverse > 0) {
    // The same bell, reversed, swelling up into the strike.
    const rlen = Math.floor(RATE * reverse);
    for (let j = 0; j < rlen; j++) {
      const t = (rlen - j) / RATE;
      let v = 0;
      for (const [ratio, a, decay] of partials) {
        const f = root * ratio;
        v += a * Math.exp(-t / decay) * Math.sin(TAU * f * t);
      }
      const fadeIn = (j / rlen) ** 2;
      put(start - rlen + j, v * amp * 0.55 * fadeIn, -pan, 0.85);
    }
  }
}
bell(2.0, midi(45), 0.055, -0.35); // A2
bell(23.5, midi(44), 0.05, 0.4); // G#2: a semitone under, unsettled
bell(45.0, midi(40), 0.07, 0, { reverse: 4.5 }); // E2, rising out of its own echo

// 4. Far-off music box: four falling notes, the last a quarter-tone flat, with tape wow.
function tine(at, hz, amp, pan) {
  const len = Math.floor(RATE * 3.2);
  const start = Math.floor(at * RATE);
  let phase = 0;
  let phase3 = 0;
  for (let j = 0; j < len; j++) {
    const t = j / RATE;
    const wow = 1 + 0.004 * Math.sin(TAU * 0.55 * (at + t)) + 0.0015 * Math.sin(TAU * 6.3 * t);
    phase += (TAU * hz * wow) / RATE;
    phase3 += (TAU * hz * 4.2 * wow) / RATE;
    const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.9);
    const v = (Math.sin(phase) + 0.18 * Math.sin(phase3) * Math.exp(-t / 0.12)) * env;
    put(start + j, v * amp, pan, 0.8);
  }
}
{
  const motif = [
    [0, midi(88)], // E6
    [0.82, midi(86)], // D6
    [1.7, midi(84)], // C6
    [2.75, midi(83) * 2 ** (-0.5 / 12)], // B5, a quarter-tone flat
  ];
  for (const [dt, hz] of motif) tine(31 + dt, hz, 0.03, 0.45);
  // Much quieter, an octave down and further away, as if heard through a wall.
  for (const [dt, hz] of motif) tine(57 + dt * 1.15, hz / 2, 0.016, -0.5);
}

// 5. A slow, faint heartbeat (lub-dub at 48 bpm) that fades in and out between 10 s and 30 s.
{
  const beat = 60 / 48;
  for (let at = 10; at < 30; at += beat) {
    const fade = Math.sin((Math.PI * (at - 10)) / 20);
    for (const [offset, gain] of [
      [0, 1],
      [0.22, 0.65],
    ]) {
      const start = Math.floor((at + offset) * RATE);
      const len = Math.floor(RATE * 0.35);
      for (let j = 0; j < len; j++) {
        const t = j / RATE;
        const env = Math.min(1, t / 0.008) * Math.exp(-t / 0.07);
        const v = Math.sin(TAU * (48 - 14 * t) * t) * env;
        put(start + j, v * 0.12 * gain * fade, 0, 0.1);
      }
    }
  }
}

// Reverb: a Freeverb-style hall (8 damped combs + 4 all-passes per side), run over three
// copies of the send so its tail wraps into the loop's start; only the last pass is kept.
function reverb(input, spread) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((d) => {
    const len = Math.round((((d + spread) * RATE) / 44100) * 1.35);
    return { buf: new Float32Array(len), i: 0, store: 0 };
  });
  const allpasses = [556, 441, 341, 225].map((d) => {
    const len = Math.round(((d + spread) * RATE) / 44100);
    return { buf: new Float32Array(len), i: 0 };
  });
  const feedback = 0.9;
  const damp = 0.42;
  const out = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let n = 0; n < N; n++) {
      const x = input[n] * 0.015;
      let y = 0;
      for (const c of combs) {
        const o = c.buf[c.i];
        c.store = o * (1 - damp) + c.store * damp;
        c.buf[c.i] = x + c.store * feedback;
        c.i = (c.i + 1) % c.buf.length;
        y += o;
      }
      for (const a of allpasses) {
        const o = a.buf[a.i];
        a.buf[a.i] = y + o * 0.5;
        a.i = (a.i + 1) % a.buf.length;
        y = o - y;
      }
      if (pass === 2) out[n] = y;
    }
  }
  return out;
}
const wetL = reverb(sendL, 0);
const wetR = reverb(sendR, 23);

// Mix, high-pass the rumble below 28 Hz (again run twice to wrap) and soft-clip.
const pcm = Buffer.alloc(N * 4);
{
  const a = Math.exp((-TAU * 28) / RATE);
  const state = [
    [0, 0],
    [0, 0],
  ];
  const mixed = [new Float32Array(N), new Float32Array(N)];
  for (let ch = 0; ch < 2; ch++) {
    const dry = ch ? dryR : dryL;
    const wet = ch ? wetR : wetL;
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < N; n++) {
        const x = dry[n] + wet[n] * 1.1;
        const [px, py] = state[ch];
        const y = a * (py + x - px);
        state[ch] = [x, y];
        if (pass === 1) mixed[ch][n] = Math.tanh(y * 1.2) / 1.2;
      }
    }
  }
  let peak = 0;
  for (let n = 0; n < N; n++) peak = Math.max(peak, Math.abs(mixed[0][n]), Math.abs(mixed[1][n]));
  const norm = 0.89 / peak;
  for (let n = 0; n < N; n++) {
    pcm.writeInt16LE(Math.round(mixed[0][n] * norm * 32767), n * 4);
    pcm.writeInt16LE(Math.round(mixed[1][n] * norm * 32767), n * 4 + 2);
  }
}

const tmp = mkdtempSync(join(tmpdir(), "loading-music-"));
try {
  const wav = join(tmp, "loop.wav");
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  writeFileSync(wav, Buffer.concat([header, pcm]));

  const log = execFileSync(
    "sh",
    ["-c", `ffmpeg -hide_banner -nostats -i "${wav}" -af ebur128 -f null - 2>&1`],
    { encoding: "utf8" },
  );
  const lufs = Number(/^\s*I:\s*(-?[\d.]+) LUFS/m.exec(log.split("Summary:").pop() ?? "")?.[1]);
  const gain = -24 - lufs;
  const chain = `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:attack=5:release=60:level=0`;
  const ffmpeg = (args) =>
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
  ffmpeg([
    "-i",
    wav,
    "-af",
    chain,
    "-c:a",
    "libopus",
    "-b:a",
    "48k",
    "-vbr",
    "on",
    "-application",
    "audio",
    join(OUT, `${NAME}.ogg`),
  ]);
  ffmpeg([
    "-i",
    wav,
    "-af",
    chain,
    "-c:a",
    "aac",
    "-b:a",
    "64k",
    "-movflags",
    "+faststart",
    join(OUT, `${NAME}.m4a`),
  ]);
  console.log(
    `${NAME}: ${LOOP} s loop, measured ${lufs.toFixed(1)} LUFS, gain ${gain.toFixed(1)} dB`,
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
