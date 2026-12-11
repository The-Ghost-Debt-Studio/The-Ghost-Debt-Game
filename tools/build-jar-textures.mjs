#!/usr/bin/env node
/**
 * The village's clay jars (ពាង), one wrap-round map set per ware: colour, normal, and
 * occlusion/roughness. `u` runs once round the jar, `v` from the lip (0) to the foot (1), the
 * layout src/shared/KhmerJars.ts gives every jar it builds.
 *
 * - martaban: dark iron-brown ash glaze run down the belly in tongues, stopped short of a raw
 *   clay foot; combed waves and a rope band on the shoulder.
 * - ochre:    honey-coloured glaze, crazed, with darker runs and glaze pooled in the combing.
 * - stone:    unglazed grey-buff stoneware, salt bloom, finger marks and damp at the base.
 *
 * The grain of the clay and the dirt come from Poly Haven scans (CC0) in art-source/library.
 *
 * Run: node tools/build-jar-textures.mjs
 */
import path from "node:path";
import sharp from "sharp";

const OUT = "public/assets/ep1/village-brands";
const MAT = "art-source/library/materials";
const W = 2048;
const H = 1024;

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

/** Value noise that repeats every turn of the jar (`fx` cells round, `fy` down). */
function noise(seed, fx, fy) {
  const r = rng(seed);
  const g = Float32Array.from({ length: fx * (fy + 2) }, () => r());
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * fx;
    const y = clamp(v, 0, 0.99999) * fy;
    const x0 = Math.floor(x) % fx;
    const y0 = Math.floor(y);
    const tx = x - Math.floor(x);
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const x1 = (x0 + 1) % fx;
    return mix(
      mix(g[y0 * fx + x0], g[y0 * fx + x1], sx),
      mix(g[(y0 + 1) * fx + x0], g[(y0 + 1) * fx + x1], sx),
      sy,
    );
  };
}
const fbm = (seed, fx, fy, octaves = 4) => {
  const layers = Array.from({ length: octaves }, (_, i) => noise(seed + i * 17, fx << i, fy << i));
  return (u, v) => {
    let s = 0;
    let a = 0.5;
    let n = 0;
    for (const l of layers) {
      s += l(u, v) * a;
      n += a;
      a *= 0.5;
    }
    return s / n;
  };
};

/** A scan's brightness about its own mean, made to meet at the seam. */
async function scan(id) {
  const { data } = await sharp(path.join(MAT, id, `${id}_BC.jpg`))
    .resize(W, H, { fit: "cover" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let mean = 0;
  for (const v of data) mean += v;
  mean /= data.length;
  const out = new Float32Array(W * H);
  const blend = 160;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = data[y * W + x];
      if (x < blend) v = mix(data[y * W + ((x + W / 2) % W)], v, smooth(0, blend, x));
      else if (x > W - blend)
        v = mix(data[y * W + ((x + W / 2) % W)], v, smooth(0, blend, W - 1 - x));
      out[y * W + x] = (v - mean) / 128;
    }
  return out;
}

/** Crazing: the edges of a cell pattern, as thin lines. */
function crackle(seed, cells) {
  const r = rng(seed);
  const cx = cells;
  const cy = cells / 2;
  const pts = Array.from({ length: cx * cy }, () => [r(), r()]);
  return (u, v) => {
    const x = u * cx;
    const y = v * cy;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let a = 9;
    let b = 9;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [px, py] = pts[((((yi + j) % cy) + cy) % cy) * cx + ((((xi + i) % cx) + cx) % cx)];
        const d = Math.hypot(xi + i + px - x, yi + j + py - y);
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    return 1 - smooth(0, 0.055, b - a);
  };
}

const WARES = {
  martaban: {
    seed: 4100,
    clay: [126, 84, 58],
    glaze: [
      [58, 38, 24],
      [30, 20, 14],
      [104, 66, 34],
    ],
    stop: 0.76,
    tongues: 0.13,
    craze: 0.1,
    gloss: [0.3, 0.46],
  },
  ochre: {
    seed: 5200,
    clay: [148, 106, 74],
    glaze: [
      [134, 92, 44],
      [84, 52, 24],
      [170, 126, 66],
    ],
    stop: 0.7,
    tongues: 0.17,
    craze: 0.55,
    gloss: [0.34, 0.52],
  },
  stone: {
    seed: 6300,
    clay: [124, 110, 92],
    glaze: null,
    stop: 0,
    tongues: 0,
    craze: 0,
    gloss: [0.82, 0.95],
  },
};

const clayScan = await scan("clay_plaster");
const gritScan = await scan("dark_rock");
const rustScan = await scan("rust_coarse_01");

for (const [name, w] of Object.entries(WARES)) {
  const s = w.seed;
  const broad = fbm(s + 1, 5, 4);
  const mid = fbm(s + 2, 18, 10);
  const fine = fbm(s + 3, 96, 60, 3);
  const tongue = fbm(s + 4, 22, 1, 3);
  const runs = fbm(s + 5, 70, 3, 3);
  const sway = fbm(s + 12, 12, 9, 3);
  // Glaze and rain both run down, but never quite straight.
  const run = (u, v, down = v) => runs(u + (sway(u, down) - 0.5) * 0.02, v);
  const streaks = fbm(s + 13, 26, 2, 3);
  const grain = fbm(s + 14, 420, 260, 2);
  const wheel = noise(s + 6, 2, 190);
  const wheelWide = noise(s + 7, 3, 46);
  const wobble = noise(s + 8, 6, 8);
  const tide = fbm(s + 9, 9, 3);
  const craze = crackle(s + 10, 96);
  const r = rng(s + 11);
  // Things that happened to it: chips at the lip and the shoulder band, knocks on the belly.
  const chips = Array.from({ length: 26 }, (_, i) => ({
    u: r(),
    v: i < 12 ? 0.012 + r() * 0.03 : i < 18 ? 0.2 + r() * 0.1 : 0.35 + r() * 0.55,
    r: i < 12 ? 0.006 + r() * 0.012 : 0.003 + r() * 0.007,
  }));
  const spots = Array.from({ length: 420 }, () => ({ u: r(), v: r(), r: 0.0008 + r() * 0.0022 }));

  const height = new Float32Array(W * H);
  const glazed = new Float32Array(W * H);
  const pooled = new Float32Array(W * H);
  const chip = new Float32Array(W * H);
  const speck = new Float32Array(W * H);
  const stamp = (list, into) => {
    for (const c of list) {
      const rx = Math.ceil(c.r * W);
      const ry = Math.ceil(c.r * H * 2);
      const ox = Math.round(c.u * W);
      const oy = Math.round(c.v * H);
      for (let y = Math.max(0, oy - ry); y <= Math.min(H - 1, oy + ry); y++)
        for (let x = ox - rx; x <= ox + rx; x++) {
          const xx = ((x % W) + W) % W;
          const d = Math.hypot((x - ox) / rx, (y - oy) / ry);
          const edge = d + (fine(xx / W, y / H) - 0.5) * 0.9;
          const k = 1 - smooth(0.62, 0.86, edge);
          const i = y * W + xx;
          if (k > into[i]) into[i] = k;
        }
    }
  };
  stamp(chips, chip);
  stamp(spots, speck);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = y * W + x;
      const drift = (wobble(u, v) - 0.5) * 0.006;
      const vv = v + drift;
      // Thrown on the wheel: fine rings all the way down, broader ones under the fingers.
      let h = wheel(u, vv) * 0.1 + wheelWide(u, vv) * 0.22 + (mid(u, v) - 0.5) * 0.3;
      h += clayScan[i] * 0.16 + gritScan[i] * 0.1;
      const grit = (grain(u, v) - 0.5) * 0.42;
      // Shoulder: three raised cords, a twisted rope band, and waves combed through wet clay.
      for (const at of [0.185, 0.3, 0.325]) h += Math.exp(-(((vv - at) / 0.0052) ** 2)) * 1.1;
      const rope = Math.abs(vv - 0.212);
      if (rope < 0.013) {
        const twist = Math.sin((u * 150 + (vv - 0.212) * 70) * Math.PI * 2) * 0.5 + 0.5;
        h += Math.cos((rope / 0.013) * Math.PI * 0.5) * (0.35 + twist * 0.75);
      }
      if (vv > 0.232 && vv < 0.29) {
        for (let k = 0; k < 4; k++) {
          const line = 0.246 + k * 0.0085 + Math.sin(u * Math.PI * 2 * 14 + k * 0.12) * 0.0085;
          h -= Math.exp(-(((vv - line) / 0.0017) ** 2)) * 0.75;
        }
      }
      // A second, hurried comb round the widest part.
      for (let k = 0; k < 3; k++) {
        const line = 0.42 + k * 0.008 + Math.sin(u * Math.PI * 2 * 3 + 1) * 0.004;
        h -= Math.exp(-(((vv - line) / 0.0015) ** 2)) * 0.4;
      }
      // The glaze was poured: it ran in tongues and stopped short of the foot.
      let g = 0;
      if (w.glaze) {
        const edge = w.stop + (tongue(u, 0.3) - 0.5) * 2 * w.tongues + (run(u, 0.5) - 0.5) * 0.05;
        g = 1 - smooth(edge - 0.004, edge + 0.004, v);
        // It stands thick along that edge, and in a bead at the end of every tongue.
        pooled[i] = Math.exp(-(((v - (edge - 0.012)) / 0.013) ** 2)) * g;
        h += g * 0.3 + pooled[i] * 0.55;
        h += (run(u, v * 0.4, v) - 0.5) * 0.35 * g;
        h -= craze(u, v) * 0.16 * w.craze * g;
      }
      g *= 1 - chip[i];
      // Coarse temper in the bare clay; the glaze drowns it.
      h += grit * (1 - g * 0.82);
      h -= chip[i] * 0.95;
      h += speck[i] * 0.22;
      glazed[i] = g;
      height[i] = h;
    }
  }

  // What lies low holds the dirt; what stands proud is rubbed bare.
  const blur = async (src, radius) => {
    const tmp = Buffer.alloc(W * H);
    for (let i = 0; i < src.length; i++) tmp[i] = clamp(src[i] * 60 + 110, 0, 255);
    const b = await sharp(tmp, { raw: { width: W, height: H, channels: 1 } })
      .blur(radius)
      .extractChannel(0)
      .raw()
      .toBuffer();
    return Float32Array.from(b, (q) => (q - 110) / 60);
  };
  const around = await blur(height, 7);
  const colour = Buffer.alloc(W * H * 3);
  const orm = Buffer.alloc(W * H * 3);
  const normal = Buffer.alloc(W * H * 3);
  const strength = 2.6;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = y * W + x;
      const g = glazed[i];
      const cavity = clamp((around[i] - height[i]) * 1.5);
      const proud = clamp((height[i] - around[i]) * 1.5);
      const b = broad(u, v);
      const m = mid(u, v);
      const f = fine(u, v);
      // Bare clay, scorched by the kiln in places.
      const scorch = smooth(0.55, 0.8, b) * 0.4;
      let c = w.clay.map(
        (k) =>
          k * (0.82 + m * 0.34 + clayScan[i] * 0.42 + (f - 0.5) * 0.3 + (grain(u, v) - 0.5) * 0.4),
      );
      c = [c[0] * (1 - scorch * 0.5), c[1] * (1 - scorch * 0.62), c[2] * (1 - scorch * 0.7)];
      let rough = 0.93 - proud * 0.08;
      if (w.glaze) {
        const thick = clamp(
          run(u, v * 0.5, v) * 0.9 + pooled[i] * 0.9 + cavity * 0.5 - proud * 0.6,
        );
        const light = smooth(0.52, 0.78, b) * (1 - thick);
        const q = [0, 1, 2].map((k) => {
          let z = mix(w.glaze[0][k], w.glaze[1][k], smooth(0.35, 0.85, thick));
          z = mix(z, w.glaze[2][k], light * 0.85);
          z *= 0.86 + m * 0.28 + rustScan[i] * 0.22;
          z *= 1 - craze(u, v) * 0.42 * w.craze;
          return z * (1 - speck[i] * 0.55);
        });
        // Where the glaze is thin over a ridge the clay burns through it.
        const thin = clamp(proud * 1.1 + (f - 0.62) * 0.8) * 0.65;
        const cover = g * (1 - thin * 0.75);
        c = c.map((k, n) => mix(k, q[n], cover));
        const gloss = mix(w.gloss[0], w.gloss[1], m) + thin * 0.25;
        rough = mix(rough, gloss, g);
      } else {
        // Salt bloom on unglazed ware: pale, dry, in tide lines down the belly.
        const salt =
          smooth(0.5, 0.75, tide(u, v)) * smooth(0.25, 0.5, v) * (1 - smooth(0.8, 0.95, v));
        c = c.map((k, n) => mix(k, [176, 170, 156][n], salt * (0.22 + f * 0.3)));
        c = c.map((k) => k * (1 - speck[i] * 0.4));
      }
      // Dust settles on the shoulder and in the combing, soil climbs from the ground.
      const dust =
        clamp(
          smooth(0.02, 0.12, v) * (1 - smooth(0.2, 0.42, v)) * (0.1 + f * 0.36) + cavity * 0.4,
        ) * 0.62;
      c = c.map((k, n) => mix(k, [116, 103, 82][n], dust));
      rough = mix(rough, 0.95, dust);
      const soilLine = 0.83 + (tide(u * 1, 0.6) - 0.5) * 0.22;
      const soil = smooth(soilLine, soilLine + 0.16, v) * (0.45 + m * 0.5);
      c = c.map((k, n) => mix(k, [62, 47, 33][n], soil * 0.8));
      rough = mix(rough, 0.96, soil);
      // Rain and overflow have left dark tracks from the lip.
      const tu = u + (sway(u, v) - 0.5) * 0.03;
      const track =
        smooth(0.52, 0.8, streaks(tu, 0.2)) * (1 - smooth(0.25, 0.9, v + (m - 0.5) * 0.5)) * 0.4;
      c = c.map((k) => k * (1 - track));
      rough = mix(rough, rough * 0.82, track);
      const shade = 1 - cavity * 0.5;
      for (let n = 0; n < 3; n++) colour[i * 3 + n] = clamp(c[n] * shade, 5, 235);
      orm[i * 3] = clamp(1 - cavity * 0.72) * 255;
      orm[i * 3 + 1] = clamp(rough, 0.16, 1) * 255;
      orm[i * 3 + 2] = 0;
      const xl = height[y * W + ((x - 1 + W) % W)];
      const xr = height[y * W + ((x + 1) % W)];
      const yu = height[Math.max(0, y - 1) * W + x];
      const yd = height[Math.min(H - 1, y + 1) * W + x];
      const nx = (xl - xr) * strength;
      const ny = (yd - yu) * strength;
      const l = Math.hypot(nx, ny, 1);
      normal[i * 3] = (nx / l / 2 + 0.5) * 255;
      normal[i * 3 + 1] = (ny / l / 2 + 0.5) * 255;
      normal[i * 3 + 2] = (1 / l / 2 + 0.5) * 255;
    }
  }
  const raw = { raw: { width: W, height: H, channels: 3 } };
  await sharp(colour, raw).webp({ quality: 88 }).toFile(`${OUT}/jar_${name}_bc.webp`);
  await sharp(normal, raw).webp({ quality: 90 }).toFile(`${OUT}/jar_${name}_n.webp`);
  await sharp(orm, raw)
    .resize(W / 2, H / 2)
    .webp({ quality: 86 })
    .toFile(`${OUT}/jar_${name}_orm.webp`);
  console.log("wrote", name);
}
