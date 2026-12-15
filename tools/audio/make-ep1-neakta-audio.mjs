/**
 * The Neak Ta's sounds (Episode 1). He has no voice: his words are a subtitle, and what is heard is
 * the dread of him (the user, December 2026: "remove the voice, just use scary sound effect").
 *
 *   sfx_ep1_neakta_dread     beside his shrine (NeakTaShout). A gong played backwards and a bowed
 *                            string sliding up swell through the dark, stop for a breath, and break
 *                            as the lightning finds him: the gong an octave down, thunder, a low
 *                            bowed groan, and strings that will not agree. It dies with the light.
 *                            The break is DREAD_BREAK seconds in (data/neakTa.ts).
 *   sfx_ep1_neakta_watch     a wrong offering (NeakTaSeat): low strings drawn tight, cut dead.
 *   sfx_ep1_neakta_stone     under it, the stone figure turning on its seat to look at her: hundreds
 *                            of grains of real concrete and broken clay, as many as it moves
 *                            (seatTurned in data/neakTa.ts), and the weight of it grinding.
 *   sfx_ep1_neakta_step_1-4  a very heavy bare foot: the ground takes it, then clay and grit.
 *   sfx_ep1_neakta_breath    one long breath out of something much bigger than a man.
 *   sfx_ep1_neakta_empty     the blow as she sees the empty seat: stone, gong, low strings.
 *
 * All from the game's own CC0 recordings (Freesound and Kenney, art-source/audio/library), and low
 * tones made here. Writes Ogg Opus + AAC into public/assets/ep1/audio.
 * usage: node tools/audio/make-ep1-neakta-audio.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SEAT_TIMES, seatTurned } from "../../src/episodes/ep1/data/neakTa.ts";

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

/** A recording by its Freesound number or Kenney name: mono, `from` to `to` s, through `filter`. */
function take(id, from, to, filter = "anull") {
  for (const folder of readdirSync(LIBRARY)) {
    if (!/^(freesound|kenney)/.test(folder)) continue;
    const name = readdirSync(join(LIBRARY, folder)).find(
      (file) => file.startsWith(`${id}_`) || file === `${id}.ogg`,
    );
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

// ----------------------------------------------------------------------------- shared by the rest
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = () => random() * 2 - 1;
/** A room of stone round a sound: early knocks off its walls, then a tail that darkens. */
function room(x, seconds, wet, dark = 0.45) {
  const out = Float32Array.from(x);
  const combs = [1557, 1693, 1867, 2053, 2251, 2399].map((n) => ({
    line: new Float32Array(n),
    at: 0,
    low: 0,
    gain: 10 ** ((-3 * n) / RATE / seconds),
  }));
  const passes = [347, 113].map((n) => ({ line: new Float32Array(n), at: 0 }));
  for (let i = 0; i < x.length; i++) {
    let sum = 0;
    for (const comb of combs) {
      const back = comb.line[comb.at];
      comb.low += (back - comb.low) * (1 - dark);
      comb.line[comb.at] = x[i] + comb.low * comb.gain;
      comb.at = (comb.at + 1) % comb.line.length;
      sum += back;
    }
    sum /= combs.length;
    for (const pass of passes) {
      const back = pass.line[pass.at];
      const into = sum + back * 0.5;
      pass.line[pass.at] = into;
      pass.at = (pass.at + 1) % pass.line.length;
      sum = back - into * 0.5;
    }
    out[i] += sum * wet;
  }
  return out;
}
/** A weight landing: a tone falling from `from` to `to` Hz, with enough above it for small speakers. */
function weight(seconds, from, to, decay, drive = 2) {
  const out = new Float32Array(Math.round(seconds * RATE));
  let turn = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    turn += (2 * Math.PI * (to + (from - to) * Math.exp(-t / 0.05))) / RATE;
    out[i] = Math.tanh(drive * Math.sin(turn)) * Math.min(1, t / 0.003) * Math.exp(-t / decay);
  }
  return out;
}
/** One-pole filters, in place: enough to take the hiss off, or the boom. */
function lowpass(x, hz) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let y = 0;
  for (let i = 0; i < x.length; i++) x[i] = y += (x[i] - y) * k;
  return x;
}
function highpass(x, hz) {
  const low = lowpass(Float32Array.from(x), hz);
  for (let i = 0; i < x.length; i++) x[i] -= low[i];
  return x;
}
/** The loud moments of a recording, cut out one by one: `seconds` long, from just before each. */
function moments(x, seconds, apart = 0.05) {
  const found = [];
  const n = Math.round(seconds * RATE);
  const floor = peakOf(x) * 0.16;
  for (let i = 0; i < x.length - n; i++)
    if (Math.abs(x[i]) > floor) {
      const start = Math.max(0, i - 48);
      found.push(level(x.slice(start, start + n)));
      i += Math.round(apart * RATE) + n / 2;
    }
  return found;
}

// ------------------------------------------------------------------ stone turning upon stone
const STONE = SEAT_TIMES.turned - SEAT_TIMES.turn;
function stone() {
  const mix = new Float32Array(Math.round((STONE + 1.1) * RATE));
  // How fast it is turning, 0-1: the same movement she sees.
  const pace = (t) =>
    Math.max(0, seatTurned(SEAT_TIMES.turn + t + 0.01) - seatTurned(SEAT_TIMES.turn + t - 0.01)) *
    50;
  let most = 0;
  for (let t = 0; t < STONE; t += 0.01) most = Math.max(most, pace(t));
  const moving = (t) => (t < 0 || t > STONE ? 0 : pace(t) / most);

  // 1. Grit crushed between the stones: each grain a real one, the bigger ones lower and rarer.
  const concrete = [0, 1, 2, 3, 4].map((i) =>
    level(take(`footstep_concrete_00${i}`, 0, 0.12, "highpass=f=70")),
  );
  const clay = moments(take(399080, 0, 10.8, "highpass=f=120,lowpass=f=5200"), 0.16);
  for (let t = 0; t < STONE;) {
    const v = moving(t);
    const size = random() ** 2.2;
    const grain = random() < 0.72 ? concrete : clay;
    const pitch = 0.62 - 0.36 * size + 0.08 * noise() + 0.1 * v;
    const bit = play(grain[Math.floor(random() * grain.length)], 0.12 + 0.22 * size, pitch);
    const loud = (0.1 + 0.6 * size) * v ** 0.7;
    const long = bit.length / RATE;
    add(mix, bit, t, (u) => loud * Math.min(1, u / 0.002) * (1 - smooth(long * 0.4, long, u)));
    t += (0.004 + 0.03 * random()) / (0.18 + v);
  }
  // 2. The body of it: stone this heavy catches and lets go many times a second, and rings so low
  //    that it is nearly a voice.
  const body = new Float32Array(mix.length);
  let next = 0;
  for (let i = 0; i < STONE * RATE; i++) {
    const v = moving(i / RATE);
    if (i < next || v < 0.02) continue;
    body[i] = (0.5 + 0.5 * random()) * v ** 0.6;
    next = i + (RATE / (16 + 30 * v)) * (0.55 + 0.9 * random());
  }
  const rung = new Float32Array(mix.length);
  for (const [hz, ring, gain] of [
    [71, 0.06, 1],
    [118, 0.05, 0.9],
    [187, 0.04, 0.75],
    [304, 0.03, 0.5],
    [498, 0.02, 0.32],
    [846, 0.012, 0.2],
  ]) {
    const w = (2 * Math.PI * hz) / RATE;
    const q = Math.exp(-1 / (ring * RATE));
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < body.length; i++) {
      const y = body[i] + 2 * q * Math.cos(w) * y1 - q * q * y2;
      rung[i] += (y - y1 * q * Math.cos(w)) * gain;
      y2 = y1;
      y1 = y;
    }
  }
  add(mix, level(lowpass(lowpass(rung, 1500), 1500)), 0, () => 0.85);
  // 3. It comes to rest: a dull knock, with no tone to it.
  add(mix, play(concrete[2], 0.4, 0.26), STONE - 0.12, (t) => 0.9 * hitOf(t) * Math.exp(-t / 0.1));
  add(mix, weight(0.5, 96, 46, 0.09, 1.4), STONE - 0.12, () => 0.55);
  const out = room(highpass(level(mix), 38), 0.7, 0.4, 0.6);
  for (let i = 0; i < out.length; i++) out[i] *= 1 - smooth(STONE + 0.5, STONE + 1.1, i / RATE);
  write(master(out, 1.5, 0.8), "sfx_ep1_neakta_stone", 112);
}

// ------------------------------------------------------------- strings, drawn tight as he turns
function watch() {
  const SECONDS = SEAT_TIMES.turned;
  const mix = new Float32Array(Math.round((SECONDS + 0.05) * RATE));
  const low = level(take(569841, 0.1, 4.2, "highpass=f=60,lowpass=f=3200"));
  const high = level(take(467483, 0.1, 9, "highpass=f=200,lowpass=f=5200"));
  const drone = level(take(609149, 23, 31, "lowpass=f=900"));
  const up = (t) => clamp(t / SECONDS);
  add(mix, drone, 0, (t) => 0.5 * smooth(0, 1.2, t));
  // Bows that start on one note and pull slowly apart.
  for (const [pitch, apart, loud, from] of [
    [0.5, 0, 0.6, 0.1],
    [0.503, 0.03, 0.6, 0.5],
    [0.497, 0.07, 0.5, 0.9],
  ])
    add(
      mix,
      play(low.subarray(Math.round(from * RATE)), SECONDS, (t) => pitch * (1 + apart * up(t) ** 2)),
      0,
      (t) => loud * up(t) ** 1.3,
    );
  for (const [pitch, apart, hz, from] of [
    [0.75, 0.05, 6.1, 0.3],
    [0.756, 0.12, 7.3, 1.6],
    [0.744, 0.2, 8.7, 2.9],
  ])
    add(
      mix,
      play(
        high.subarray(Math.round(from * RATE)),
        SECONDS,
        (t) => pitch * (1 + apart * up(t) ** 3),
      ),
      0,
      (t) => 0.42 * up(t) ** 2.6 * (0.7 + 0.3 * Math.sin(2 * Math.PI * hz * t)),
    );
  // A breath drawn in towards the end, and all of it gone in a fiftieth of a second.
  const breath = reversed(level(take(368615, 0, 1.5, "highpass=f=180,lowpass=f=4200")));
  add(mix, play(breath, 1.6, 0.9), SECONDS - 1.6, (t) => 0.4 * (t / 1.6) ** 2);
  for (let i = 0; i < mix.length; i++) mix[i] *= 1 - smooth(SECONDS - 0.02, SECONDS, i / RATE);
  write(master(mix, 1.5, 0.72), "sfx_ep1_neakta_watch", 112);
}

// -------------------------------------------------------------------------------- his steps
/** The ground takes his weight, then the wet clay and grit under his foot; `hz` is how heavy. */
function step(number, [mud, mudAt, mudRate], [splashAt, splashRate], hz) {
  const mix = new Float32Array(1.9 * RATE);
  const squeeze =
    "highpass=f=90,lowpass=f=3600,acompressor=threshold=-30dB:ratio=4:attack=4:release=90";
  // Heel, then the ball of the foot: one step is two soft landings, not a click.
  add(mix, weight(1.2, hz * 2.3, hz * 0.75, 0.2, 4), 0, () => 1);
  add(mix, weight(0.7, hz * 1.5, hz * 0.7, 0.1, 1.8), 0.12, () => 0.4);
  add(
    mix,
    play(level(take(mud, mudAt, mudAt + 0.8, squeeze)), 1.3, mudRate * 0.8),
    0.004,
    (t) => 1.5 * Math.min(1, t / 0.012) * Math.exp(-t / 0.3),
  );
  for (const [at, rate, gain] of [
    [0.006, 0.42, 1.5],
    [0.11, 0.5, 0.8],
  ]) {
    const grit = level(take(`footstep_concrete_00${number}`, 0, 0.12, "lowpass=f=5000"));
    add(mix, play(grit, 0.3, rate), at, (t) => gain * Math.min(1, t / 0.006));
  }
  const water = "highpass=f=260,lowpass=f=3000";
  add(
    mix,
    play(level(take(634158, splashAt, splashAt + 0.8, water)), 1.1, splashRate * 0.8),
    0.05,
    (t) => 0.2 * Math.min(1, t / 0.03) * Math.exp(-t / 0.3),
  );
  const out = room(level(mix), 0.9, 0.28, 0.75);
  for (let i = 0; i < out.length; i++) out[i] *= 1 - smooth(1, 1.9, i / RATE);
  write(master(out, 2.4, 0.88), `sfx_ep1_neakta_step_${number}`, 96);
}
const hitOf = (t) => Math.min(1, t / 0.004);

// ---------------------------------------------------------------- his breath, as he stands there
function breath() {
  const SECONDS = 2.9;
  const mix = new Float32Array(SECONDS * RATE);
  const air = level(take(368615, 0, 1.5, "highpass=f=90,lowpass=f=5000"));
  const swell = (t) => smooth(0, 0.7, t) * (1 - smooth(1.1, SECONDS - 0.2, t));
  add(mix, play(air, SECONDS, 0.5), 0, (t) => 0.9 * swell(t));
  add(mix, play(air, SECONDS, 0.36), 0.04, (t) => 0.8 * swell(t));
  // A chest under it: each pulse of a throat far too slow to be a man's.
  const throat = new Float32Array(mix.length);
  let at = 0;
  while (at < throat.length) {
    throat[Math.floor(at)] = 0.6 + 0.4 * random();
    at += (RATE / (27 - (5 * at) / throat.length)) * (0.94 + 0.12 * random());
  }
  add(
    mix,
    level([420, 420, 700, 700].reduce(lowpass, highpass(throat, 60))),
    0,
    (t) => 0.5 * swell(t),
  );
  write(master(room(level(mix), 0.8, 0.25, 0.7), 1.4, 0.75), "sfx_ep1_neakta_breath", 96);
}

// ------------------------------------------------------------------- she sees the seat is empty
function empty() {
  const SECONDS = 5.6;
  const mix = new Float32Array(SECONDS * RATE);
  const gong = level(take(473523, 0, 9));
  const low = level(take(569841, 0.1, 4.2, "highpass=f=60"));
  const high = level(take(467483, 0.1, 9, "highpass=f=200,lowpass=f=6000"));
  const thunder = level(take(709887, 8.6, 14, "highpass=f=35,lowpass=f=2400"));
  // Stone struck once, and the weight of it.
  for (const [i, rate, gain] of [
    [1, 0.3, 1],
    [4, 0.44, 0.8],
    [0, 0.7, 0.5],
  ]) {
    const hit = level(take(`footstep_concrete_00${i}`, 0, 0.12));
    add(mix, play(hit, 0.4, rate), 0, (t) => gain * hitOf(t) * Math.exp(-t / 0.12));
  }
  add(mix, weight(3, 120, 34, 0.75, 2.4), 0, () => 1);
  add(mix, play(gong, SECONDS, 0.5), 0, (t) => 1.1 * hitOf(t) * Math.exp(-t / 1.9));
  add(mix, play(gong, SECONDS, 0.53), 0, (t) => 0.7 * hitOf(t) * Math.exp(-t / 1.5));
  add(mix, thunder, 0.02, (t) => 0.5 * hitOf(t) * Math.exp(-t / 1.2));
  // Bows thrown at the strings together, low, and sliding down as they let go.
  for (const [from, pitch, loud, x] of [
    [0.1, 0.5, 0.75, low],
    [0.6, 0.53, 0.7, low],
    [1.1, 0.71, 0.5, low],
    [0.4, 0.94, 0.7, high],
    [1.7, 1.0, 0.7, high],
    [2.9, 1.07, 0.6, high],
  ])
    add(
      mix,
      play(
        x.subarray(Math.round(from * RATE)),
        4,
        (t) => pitch * (1 + 0.035 * Math.exp(-t / 0.08) - 0.14 * smooth(0.5, 3, t)),
      ),
      0,
      (t) => loud * Math.min(1, t / 0.012) * Math.exp(-t / 0.95),
    );
  const out = room(level(mix), 1.9, 0.35, 0.5);
  for (let i = 0; i < out.length; i++) out[i] *= 1 - smooth(3.4, SECONDS, i / RATE);
  write(master(out, 4.2, 0.92), "sfx_ep1_neakta_empty", 112);
}

dread();
stone();
watch();
breath();
empty();
step(1, [874897, 14.17, 0.62], [2.26, 0.6], 74);
step(2, [766212, 19.67, 0.6], [2.3, 0.54], 68);
step(3, [874897, 14.17, 0.55], [2.22, 0.66], 64);
step(4, [766212, 19.67, 0.67], [2.33, 0.58], 71);
rmSync(TMP, { recursive: true, force: true });
