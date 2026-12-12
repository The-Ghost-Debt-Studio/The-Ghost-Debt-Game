/**
 * The Neak Ta's sounds (Episode 1). He has no voice: his words are a subtitle, and what is heard is
 * the dread of him (the user, December 2026: "remove the voice, just use scary sound effect").
 *
 *   sfx_ep1_neakta_dread     beside his shrine (NeakTaShout). A gong played backwards and a bowed
 *                            string sliding up swell through the dark, stop for a breath, and break
 *                            as the lightning finds him: the gong an octave down, thunder, a low
 *                            bowed groan, and strings that will not agree. It dies with the light.
 *                            The break is DREAD_BREAK seconds in (data/neakTa.ts).
 *   sfx_ep1_neakta_stone     the stone figure leaving its seat (NeakTaSeat): stone dragged on stone.
 *   sfx_ep1_neakta_step_1-4  a very heavy bare foot coming down in mud.
 *
 * All from the game's own CC0 Freesound recordings (art-source/audio/library), and low tones made
 * here. Writes Ogg Opus + AAC into public/assets/ep1/audio.
 * usage: node tools/audio/make-ep1-neakta-audio.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const LIBRARY = join(ROOT, "art-source/audio/library");
const OUT = join(ROOT, "public/assets/ep1/audio");
const RATE = 48_000;
const TMP = mkdtempSync(join(tmpdir(), "neakta-"));
const ffmpeg = (args, options = {}) =>
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], {
    maxBuffer: 1 << 28,
    ...options,
  });

/** A Freesound recording by its number: mono samples from `from` to `to` s, through `filter`. */
function take(id, from, to, filter = "anull") {
  for (const folder of readdirSync(LIBRARY)) {
    if (!folder.startsWith("freesound")) continue;
    const name = readdirSync(join(LIBRARY, folder)).find((file) => file.startsWith(`${id}_`));
    if (!name) continue;
    const raw = ffmpeg([
      ...["-ss", String(from), "-t", String(to - from), "-i", join(LIBRARY, folder, name)],
      ...["-af", `aresample=${RATE},${filter}`, "-ac", "1", "-f", "f32le", "-"],
    ]);
    return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  }
  throw new Error(`no recording ${id}`);
}

const peakOf = (x) => x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
const level = (x, peak = 1) => {
  const gain = peak / (peakOf(x) || 1);
  return x.map((v) => v * gain);
};
const reversed = (x) => Float32Array.from(x).reverse();
/** Played at `rate(t)` times its speed (t in seconds of the result), so its pitch follows. */
function play(x, seconds, rate) {
  const out = new Float32Array(Math.round(seconds * RATE));
  let at = 0;
  for (let i = 0; i < out.length && at < x.length - 2; i++) {
    const k = Math.floor(at);
    out[i] = x[k] + (x[k + 1] - x[k]) * (at - k);
    at += typeof rate === "number" ? rate : rate(i / RATE);
  }
  return out;
}
/** Adds `x` into `mix` from `start` s, shaped by `envelope(t)` (t from its own beginning). */
function add(mix, x, start, envelope) {
  const from = Math.round(start * RATE);
  for (let i = 0; i < x.length && from + i < mix.length; i++)
    mix[from + i] += x[i] * envelope(i / RATE);
}
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const write = (mix, name, kbps) => {
  const raw = join(TMP, `${name}.f32`);
  writeFileSync(raw, Buffer.from(mix.buffer));
  const input = ["-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", raw];
  ffmpeg([...input, "-c:a", "libopus", "-b:a", `${kbps}k`, join(OUT, `${name}.ogg`)]);
  ffmpeg([...input, "-c:a", "aac", "-b:a", `${kbps + 32}k`, join(OUT, `${name}.m4a`)]);
  const seconds = (mix.length / RATE).toFixed(2);
  console.log(`${name}: ${seconds} s, peak ${(20 * Math.log10(peakOf(mix))).toFixed(1)} dB`);
};
/** Driven softly to a ceiling: louder for small speakers, never clipped. */
const master = (mix, drive, ceiling) =>
  level(
    level(mix).map((v) => Math.tanh(v * drive)),
    ceiling,
  );

// ------------------------------------------------------------------------------- the dread
const BREAK = 1.3;
function dread() {
  const SECONDS = 5.4;
  const mix = new Float32Array(SECONDS * RATE);
  const gong = level(take(473523, 0, 9));
  const low = level(take(569841, 0.1, 4.2, "highpass=f=60"));
  const high = level(take(467483, 0.1, 9, "highpass=f=200,lowpass=f=7000"));
  const thunder = level(take(709887, 8.6, 14, "highpass=f=35,lowpass=f=4200"));
  const drone = level(take(609149, 23, 31, "lowpass=f=1400"));

  // 1. The swell: everything leans towards the break, then holds its breath for 0.07 s.
  const up = (t) => clamp(t / (BREAK - 0.07)) ** 2.4 * (1 - smooth(BREAK - 0.085, BREAK - 0.06, t));
  add(mix, reversed(play(gong, BREAK - 0.07, 1)), 0, (t) => 0.75 * up(t) ** 0.35);
  add(
    mix,
    play(high, BREAK, (t) => 0.5 + 0.62 * clamp(t / BREAK) ** 2),
    0,
    (t) => 0.65 * up(t),
  );
  add(
    mix,
    play(high.subarray(RATE), BREAK, (t) => 0.53 + 0.66 * clamp(t / BREAK) ** 2),
    0,
    (t) => 0.5 * up(t),
  );

  // 2. The break: weight first.
  const hit = (t) => Math.min(1, t / 0.003);
  const boom = new Float32Array(3 * RATE);
  let turn = 0;
  for (let i = 0; i < boom.length; i++) {
    const t = i / RATE;
    turn += (2 * Math.PI * (36 + 62 * Math.exp(-t / 0.09))) / RATE;
    boom[i] = Math.tanh(2.2 * Math.sin(turn)) * Math.exp(-t / 0.7);
  }
  add(mix, boom, BREAK, (t) => 0.7 * hit(t));
  add(mix, play(gong, 4, 0.5), BREAK, (t) => 1.0 * hit(t) * Math.exp(-t / 2.2));
  add(mix, play(gong, 4, 0.79), BREAK, (t) => 0.5 * hit(t) * Math.exp(-t / 1.4));
  add(mix, thunder, BREAK, (t) => 0.75 * hit(t) * Math.exp(-t / 1.6));

  // 3. Over it: strings a half tone apart, each trembling on its own, sagging as the light goes.
  const tremble = (hz, at) => (t) => 0.62 + 0.38 * Math.sin(2 * Math.PI * hz * t + at);
  for (const [pitch, from, hz, loud] of [
    [0.943, 0.3, 7.3, 0.62],
    [1.0, 1.4, 8.6, 0.55],
    [1.06, 2.6, 6.7, 0.55],
    [1.414, 0.9, 9.4, 0.4],
    [0.5, 0.2, 5.1, 0.6],
  ]) {
    const shake = tremble(hz, from * 5);
    add(
      mix,
      play(
        high.subarray(Math.round(from * RATE)),
        4,
        (t) => pitch * (1 - 0.1 * smooth(0.8, 3.6, t)),
      ),
      BREAK,
      (t) => loud * Math.min(1, t / 0.02) * shake(t) * Math.exp(-t / 1.25),
    );
  }
  // 4. Under it: a groan, two bows a quarter tone apart, so it beats like something breathing.
  for (const pitch of [0.5, 0.515])
    add(mix, play(low, 4, pitch), BREAK, (t) => 0.5 * Math.min(1, t / 0.05) * Math.exp(-t / 1.7));
  add(mix, drone, 0, (t) => 0.22 * smooth(0, BREAK, t) * (1 - smooth(3, SECONDS - 0.3, t)));
  for (let i = 0; i < mix.length; i++) mix[i] *= 1 - smooth(3.4, SECONDS, i / RATE);
  write(master(mix, 2.8, 0.86), "sfx_ep1_neakta_dread", 112);
}

// --------------------------------------------------------------------- stone dragged on stone
function stone() {
  const SECONDS = 1.7;
  const mix = new Float32Array(SECONDS * RATE);
  const grit = level(take(399080, 0.2, 10.6, "highpass=f=90,lowpass=f=3200"));
  // It catches and slips, twice.
  const slip = (t) =>
    smooth(0, 0.15, t) *
    (1 - smooth(1.15, 1.6, t)) *
    (0.45 + 0.55 * Math.sin(Math.PI * t * 1.55) ** 2);
  let seed = 7;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  let slow = 0;
  let body = 0;
  let rough = 0;
  const drag = new Float32Array(mix.length);
  for (let i = 0; i < drag.length; i++) {
    slow += (noise() - slow) * 0.09;
    body += (slow - body) * 0.012;
    if (i % 900 === 0) rough = 0.35 + 0.65 * Math.abs(noise());
    drag[i] = (slow - body) * rough;
  }
  add(mix, level(drag), 0, (t) => 0.8 * slip(t));
  add(mix, play(grit, SECONDS, 0.42), 0, (t) => 0.5 * slip(t));
  add(mix, play(grit.subarray(3 * RATE), SECONDS, 0.5), 0.2, (t) => 0.4 * slip(t + 0.2));
  // And its weight coming off the seat.
  const thud = new Float32Array(0.5 * RATE);
  for (let i = 0; i < thud.length; i++)
    thud[i] = Math.sin(2 * Math.PI * 58 * (i / RATE)) * Math.exp(-i / RATE / 0.08);
  add(mix, thud, 1.12, (t) => 0.8 * Math.min(1, t / 0.004));
  write(master(mix, 1.8, 0.7), "sfx_ep1_neakta_stone", 80);
}

// -------------------------------------------------------------------------------- his steps
/** A recorded step slowed to a giant's, a splash, and a thud that falls from `hz` as it lands. */
function step(number, [mud, mudAt, mudRate], [splashAt, splashRate], hz) {
  const mix = new Float32Array(1.25 * RATE);
  const squeeze =
    "highpass=f=110,lowpass=f=4800,acompressor=threshold=-30dB:ratio=4:attack=2:release=90";
  add(
    mix,
    play(level(take(mud, mudAt, mudAt + 0.8, squeeze)), 1.2, mudRate),
    0,
    (t) => 0.8 * hitOf(t),
  );
  add(
    mix,
    play(
      level(take(634158, splashAt, splashAt + 0.8, "highpass=f=200,lowpass=f=4000")),
      1.1,
      splashRate,
    ),
    0.03,
    (t) => 0.45 * hitOf(t),
  );
  const thud = new Float32Array(0.6 * RATE);
  for (let i = 0; i < thud.length; i++) {
    const t = i / RATE;
    thud[i] = Math.tanh(
      2.6 *
        Math.sin(2 * Math.PI * hz * (t + 0.06 * (1 - Math.exp(-t / 0.05)))) *
        Math.exp(-t / 0.1),
    );
  }
  add(mix, thud, 0, (t) => 0.8 * hitOf(t));
  for (let i = 0; i < mix.length; i++) mix[i] *= 1 - smooth(0.7, 1.25, i / RATE);
  write(master(mix, 1.5, 0.8), `sfx_ep1_neakta_step_${number}`, 96);
}
const hitOf = (t) => Math.min(1, t / 0.004);

dread();
stone();
step(1, [874897, 14.17, 0.62], [2.26, 0.6], 74);
step(2, [766212, 19.67, 0.6], [2.3, 0.54], 68);
step(3, [874897, 14.17, 0.55], [2.22, 0.66], 64);
step(4, [766212, 19.67, 0.67], [2.33, 0.58], 71);
rmSync(TMP, { recursive: true, force: true });
