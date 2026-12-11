#!/usr/bin/env node
/**
 * The chase: what Sora hears while something is after her (Episode 1, December 2026).
 *
 *   node tools/audio/make-ep1-chase.mjs
 *
 * Two loops of the same 8 bars at 144 BPM, laid over each other by ChaseMusic.ts:
 *   amb_ep1_chase_drums    skin drums like a runaway heart, the temple gong under them, her
 *                          breath on the off beats: the whole time she hunts.
 *   amb_ep1_chase_strings  the bowed tro, shaken in clusters that keep climbing and never
 *                          arrive, over the ghost's moan: louder the closer she is.
 * and two cries thrown as she closes in:
 *   sfx_ep1_chase_cry_1..2
 *
 * Every pitched sound is one of the game's own recorded takes (tro, gong, breath, moan and
 * the telephone scream, all listed in the asset tracker); only the drum skins are made here.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const OUT = "public/assets/ep1/audio";
const RATE = 48000;
const BEAT = 60 / 144;
const LENGTH = Math.round(BEAT * 32 * RATE);
const tmp = mkdtempSync(join(tmpdir(), "chase-"));

let seed = 20261210;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function take(name, filter = "anull") {
  const raw = execFileSync(
    "ffmpeg",
    // prettier-ignore
    ["-v", "error", "-i", `${OUT}/${name}.ogg`, "-af", filter, "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"],
    { maxBuffer: 1 << 28 },
  );
  const copy = new Float32Array(raw.length / 4);
  for (let i = 0; i < copy.length; i++) copy[i] = raw.readFloatLE(i * 4);
  let peak = 0;
  for (const v of copy) peak = Math.max(peak, Math.abs(v));
  return copy.map((v) => v / (peak || 1));
}

/** Adds `src` into the loop (it wraps), played at `rate`, shaped by `env(0..1)`. */
function lay(out, src, at, gain, rate = 1, seconds = Infinity, env = () => 1, from = 0) {
  const n = Math.floor(Math.min(seconds * RATE, (src.length - 2 - from * RATE) / rate));
  const start = Math.round(at * RATE);
  for (let i = 0; i < n; i++) {
    const x = from * RATE + i * rate;
    const k = Math.floor(x);
    const v = src[k] + (src[k + 1] - src[k]) * (x - k);
    const edge = Math.min(1, i / 96, (n - i) / 480);
    out[(((start + i) % out.length) + out.length) % out.length] += v * gain * edge * env(i / n);
  }
}

/** One blow on a slack skin drum: the tone falls, the skin slaps. */
function drum(low, high, seconds, slap) {
  const n = Math.round(seconds * RATE);
  const out = new Float32Array(n);
  let phase = 0;
  let skin = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * (low + (high - low) * Math.exp(-t * 26))) / RATE;
    skin += (random() * 2 - 1 - skin) * 0.34;
    const body = Math.sin(phase) + 0.32 * Math.sin(phase * 1.59) * Math.exp(-t * 18);
    out[i] =
      Math.tanh((body * Math.exp(-t * (3.6 / seconds)) + skin * slap * Math.exp(-t * 70)) * 1.5) *
      Math.min(1, i / 60);
  }
  return out;
}

function save(name, data, loudness, bitrate) {
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const raw = join(tmp, `${name}.f32`);
  writeFileSync(raw, Buffer.from(data.map((v) => (v / peak) * 0.9).buffer));
  const input = ["-v", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", raw];
  const measured = execFileSync(
    "sh",
    ["-c", `ffmpeg -hide_banner -nostats -f f32le -ar ${RATE} -ac 1 -i "${raw}" -af ebur128 -f null - 2>&1 | sed -n 's/^ *I: *\\(-*[0-9.]*\\) LUFS.*/\\1/p' | tail -1`], // prettier-ignore
  );
  const gain = loudness - Number(measured.toString());
  const chain = `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:attack=2:release=40:level=0`;
  execFileSync("ffmpeg", [...input, "-af", chain, "-c:a", "libopus", "-b:a", `${bitrate}k`, "-application", "audio", `${OUT}/${name}.ogg`]); // prettier-ignore
  execFileSync("ffmpeg", [...input, "-af", chain, "-c:a", "aac", "-b:a", `${bitrate + 16}k`, `${OUT}/${name}.m4a`]); // prettier-ignore
  console.log(name, (data.length / RATE).toFixed(2), "s", gain.toFixed(1), "dB");
}

const tro = take("sfx_ep1_village_tro_scare", "highpass=f=160");
const gong = take("sfx_ep1_village_dark_gong", "lowpass=f=900");
const moan = take("sfx_ep1_village_stinger_low", "highpass=f=90,lowpass=f=2600");
const scream = take("sfx_ep1_studio_call_terror", "highpass=f=240");
const breath = take("sfx_ep1_preay_breath_2", "highpass=f=260");
const claw = take("sfx_ep1_preay_claw_1", "highpass=f=200");

// --- drums ------------------------------------------------------------------------------------
const drums = new Float32Array(LENGTH);
const deep = [0, 1, 2].map((k) => drum(39 + k * 1.5, 118, 0.42, 0.5));
const tight = [0, 1, 2, 3].map((k) => drum(78 + k * 5, 190, 0.17, 0.85));
for (let bar = 0; bar < 8; bar++) {
  const at = (step) => (bar * 4 + step / 4) * BEAT;
  // A heart that cannot settle: lub-dub, lub-dub, and every second bar it trips.
  const lub = bar % 2 ? [0, 1.5, 4, 5.5, 8, 9.5, 11, 12, 13.5, 14.5] : [0, 1.5, 4, 5.5, 8, 9.5, 12, 13.5]; // prettier-ignore
  lub.forEach((s, k) => lay(drums, deep[k % 3], at(s), k % 2 ? 0.66 : 1));
  for (let s = 0; s < 16; s++) {
    if (s % 4 === 0) continue;
    const push = bar % 4 === 3 ? 0.12 + (s / 16) * 0.42 : s % 4 === 2 ? 0.3 : 0.13;
    lay(drums, tight[(s * 7 + bar) % 4], at(s) + (random() - 0.5) * 0.006, push);
  }
  if (bar % 4 === 0) lay(drums, gong, at(0), 0.72, 0.74, 5.2, (u) => (1 - u) ** 1.4);
  if (bar % 2 === 1) lay(drums, breath, at(6), 0.3, 1.18, 0.9, (u) => Math.sin(Math.PI * u));
  if (bar % 4 === 2) lay(drums, claw, at(10), 0.26, 0.82, 0.8, (u) => 1 - u);
}

// --- strings ------------------------------------------------------------------------------------
const strings = new Float32Array(LENGTH);
// Grains from the held middle of the bow stroke, sixteen to the bar, shaken like cold hands.
// Each voice climbs an octave over the loop and fades at both ends, half a loop apart: the
// climb never stops and never gets there.
const GRAINS = 8 * 32;
for (const [offset, detune, level] of [
  [0, 0, 1],
  [0.5, 0, 1],
  [0, 1.06, 0.72],
  [0.5, 1.06, 0.72],
  [0.25, 6.1, 0.5],
  [0.75, 6.1, 0.5],
]) {
  for (let g = 0; g < GRAINS; g++) {
    const u = (g / GRAINS + offset) % 1;
    const rate = 2 ** ((-11 + 12 * u + detune + (random() - 0.5) * 0.22) / 12);
    const swell = Math.sin(Math.PI * u) ** 1.2;
    const accent = g % 8 === 0 ? 1.25 : g % 2 === 0 ? 1 : 0.72;
    const at = (g / GRAINS) * (LENGTH / RATE) + (random() - 0.5) * 0.005;
    const shape = (w) => Math.min(1, w * 9) * (1 - w) ** 0.7;
    lay(strings, tro, at, 0.3 * level * swell * accent, rate, 0.085, shape, 0.35 + random() * 1.3);
  }
}
for (const [bar, rate, level] of [
  [0, 0.72, 0.8],
  [2, 0.8, 0.8],
  [4, 0.9, 0.9],
  [6, 1.02, 1],
])
  lay(strings, moan, bar * 4 * BEAT, 0.34 * level, rate, 5, (u) => Math.sin(Math.PI * u) ** 0.8);

save("amb_ep1_chase_drums", drums, -19, 80);
save("amb_ep1_chase_strings", strings, -20, 80);

// --- her cries ----------------------------------------------------------------------------------
for (const [n, pitch, under] of [
  [1, 1.0, 0.82],
  [2, 0.84, 1.12],
]) {
  const cry = new Float32Array(Math.round(2.9 * RATE));
  lay(cry, scream, 0, 1, pitch, 2.4, (u) => (1 - u) ** 0.5);
  lay(cry, scream, 0.035, 0.55, pitch * 1.059, 2.2, (u) => (1 - u) ** 0.7);
  lay(cry, tro, 0, 0.5, pitch * 0.94, 2.4, (u) => (1 - u) ** 0.9);
  lay(cry, moan, 0.05, 0.42, under, 2.7, (u) => Math.sin(Math.PI * u));
  for (let i = cry.length - 14400; i < cry.length; i++) cry[i] *= (cry.length - i) / 14400;
  save(`sfx_ep1_chase_cry_${n}`, cry, -16, 80);
}
rmSync(tmp, { recursive: true, force: true });
