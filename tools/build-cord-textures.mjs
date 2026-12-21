#!/usr/bin/env node
/**
 * Laid cord, looked at from a hand's breadth: three strands turned about each other, each of six
 * yarns turned the other way, each yarn of cotton hairs that have come up along it. `u` goes once
 * round the cord and `v` twice its girth along it, and both repeat. Everything is drawn hair by
 * hair into one relief, which the colour, the normals and the shading are all read from.
 *
 * - T_shrine_cord: the red cord of the old forest and its shrine (join-old-shrine.mjs puts it on
 *   the models), dyed once, bleached where it stands proud and dark in the lay.
 * - T_jute_cord: what the straw people are tied up with (build-ting-mong.py).
 *
 * Run: node tools/build-cord-textures.mjs
 */
import sharp from "sharp";

const OUT = "art-source/textures/shrineYantra";
const [W, H] = [512, 1024];
const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const wrap = (v, n) => ((v % n) + n) % n;

function randomOf(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise that meets itself at every edge: `nx` by `ny` cells to the picture. */
function cloud(random, nx, ny) {
  const at = Float32Array.from({ length: nx * ny }, random);
  return (u, v) => {
    const [x, y] = [u * nx, v * ny];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [s, t] = [smooth(x - i, 0, 1), smooth(y - j, 0, 1)];
    const g = (a, b) => at[wrap(b, ny) * nx + wrap(a, nx)];
    return mix(mix(g(i, j), g(i + 1, j), s), mix(g(i, j + 1), g(i + 1, j + 1), s), t);
  };
}

async function cord(name, seed, look) {
  const random = randomOf(seed);
  const tall = new Float32Array(W * H);
  const crown = new Float32Array(W * H);
  const tone = new Float32Array(W * H);
  // Three strands of six yarns: whole numbers of each, so that the picture repeats.
  const STRANDS = 3;
  const LAY = 4;
  const YARNS = 18;
  const BACK = 2;
  const yarnTone = Float32Array.from({ length: STRANDS * YARNS }, () => random());
  const lumps = cloud(random, 9, 14);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [u, v] = [x / W, y / H];
      const lay = u * STRANDS + v * LAY;
      const strand = wrap(Math.floor(lay), STRANDS);
      const s = (lay - Math.floor(lay)) * 2 - 1;
      const round = Math.sqrt(Math.max(0, 1 - s * s * 0.96));
      const turn = u * YARNS - v * BACK + s * 0.55 + 0.35 * lumps(u, v);
      const yarn = wrap(Math.floor(turn), YARNS);
      const k = (turn - Math.floor(turn)) * 2 - 1;
      const thread = Math.sqrt(Math.max(0, 1 - k * k * 0.9));
      const i = y * W + x;
      crown[i] = round;
      tall[i] = round * 1.0 + thread * 0.21 * (0.35 + 0.65 * round);
      tone[i] = 0.78 + 0.34 * yarnTone[strand * YARNS + yarn] + 0.14 * thread;
    }
  /** One hair, lying where it is drawn: a soft line that lifts the relief and changes its tone. */
  const hair = (x, y, angle, long, bend, rise, light) => {
    let a = angle;
    for (let d = 0; d < long; d += 0.7) {
      const fade = Math.sin((Math.PI * d) / long) ** 0.5;
      a += bend / long;
      x += Math.cos(a) * 0.7;
      y += Math.sin(a) * 0.7;
      const [i, j] = [Math.floor(x), Math.floor(y)];
      for (const [di, dj] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        const share = (di ? x - i : 1 - (x - i)) * (dj ? y - j : 1 - (y - j)) * fade;
        const at = wrap(j + dj, H) * W + wrap(i + di, W);
        tall[at] += rise * share;
        tone[at] += light * share;
      }
    }
  };
  // Along the yarns, which run nearly the cord's own way.
  const along = Math.atan2(H, (W * BACK) / YARNS);
  for (let n = 0; n < 15000; n++) {
    const light = (random() - 0.44) * 0.34;
    hair(
      random() * W,
      random() * H,
      along + (random() - 0.5) * 0.42,
      18 + random() * 74,
      (random() - 0.5) * 0.7,
      light * 0.11 + 0.008,
      light,
    );
  }
  // And those that have come loose, and lie as they like.
  for (let n = 0; n < look.furred; n++)
    hair(
      random() * W,
      random() * H,
      random() * TAU,
      26 + random() * 90,
      (random() - 0.5) * 3.4,
      0.05,
      0.2 + random() * 0.34,
    );

  const faded = cloud(random, 3, 5);
  const dirty = cloud(random, 5, 8);
  const [colour, normal, surface] = [0, 1, 2].map(() => Buffer.alloc(W * H * 3));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const [u, v] = [x / W, y / H];
      const worn =
        smooth(crown[i], 0.72, 1) * smooth(faded(u, v) * 0.7 + tone[i] * 0.25, 0.4, 0.85);
      const filth = smooth(dirty(u, v), 0.5, 0.95);
      const deep = smooth(crown[i], 0.78, 0.22);
      for (let k = 0; k < 3; k++) {
        let c = look.dye[k] * Math.max(0.2, tone[i]) ** 1.5;
        c = mix(c, look.bleached[k] * tone[i], worn * 0.55);
        c = mix(c, look.dirt[k], filth * 0.35);
        c = mix(c, look.deep[k], deep * 0.86);
        colour[i * 3 + k] = Math.round(Math.min(1, srgb(Math.max(0, c))) * 255);
      }
      const g = (a, b) => tall[wrap(b, H) * W + wrap(a, W)];
      const [nx, ny] = [-(g(x + 1, y) - g(x - 1, y)) * 11, (g(x, y + 1) - g(x, y - 1)) * 11];
      const l = Math.hypot(nx, ny, 1);
      [nx / l, ny / l, 1 / l].forEach((c, k) => {
        normal[i * 3 + k] = Math.round((c + 1) * 127.5);
      });
      surface[i * 3] = Math.round(255 * (1 - deep * 0.75));
      surface[i * 3 + 1] = Math.round(255 * 0.94);
    }
  for (const [kind, data] of [
    ["BC", colour],
    ["N", normal],
    ["ORM", surface],
  ])
    await sharp(data, { raw: { width: W, height: H, channels: 3 } })
      .png()
      .toFile(`${OUT}/${name}_${kind}.png`);
  console.log("wrote", name);
}

await cord("T_shrine_cord", 419, {
  dye: [0.27, 0.0165, 0.0145],
  bleached: [0.4, 0.092, 0.066],
  dirt: [0.075, 0.02, 0.014],
  deep: [0.02, 0.0028, 0.0025],
  furred: 520,
});
await cord("T_jute_cord", 977, {
  dye: [0.15, 0.094, 0.05],
  bleached: [0.235, 0.165, 0.098],
  dirt: [0.052, 0.034, 0.02],
  deep: [0.02, 0.012, 0.007],
  furred: 1100,
});
