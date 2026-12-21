#!/usr/bin/env node
/**
 * The yantra cloths, papers and strips on the old forest shrine: the ink of
 * tools/drawings/shrineYantra.mjs laid into scanned cloth as a reed pen and a hundred wet
 * seasons would leave it. The weave drinks it unevenly, it has run, browned and worn off the
 * threads that stand up; the cloth was folded for years, then hung where candles smoke it and
 * rain finds it; its edges have come undone. Cloth and paper are CC0 Poly Haven scans
 * (art-source/library/materials: rough_linen, clay_plaster).
 *
 *   npm run drawings -- shrineYantra
 *   node tools/build-shrine-yantra.mjs
 *
 * Writes one sheet for all of them, art-source/textures/shrineYantra/T_shrine_yantra_{BC,N,ORM}.png
 * (colour with its cut-out, normal, occlusion/roughness/metal), and layout.json: where each piece
 * is on it; and T_shrine_cord_*, red cord laid up of three strands, which repeats along itself.
 * tools/areas/build-shrine-bindings.py hangs them.
 */
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const ART = "art-source/textures/shrineYantra";
const MAT = "art-source/library/materials";
const S = 2048;

// ------------------------------------------------------------------ pictures and noise
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (v, lo, hi) => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
/** sRGB hex to linear light. */
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * clamp(c) ** (1 / 2.4) - 0.055);
const hex = (h) => [0, 2, 4].map((i) => linear(parseInt(h.slice(i, i + 2), 16) / 255));

const hash = (x, y, s) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const value = (x, y, s) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(x - i, 0, 1), smooth(y - j, 0, 1)];
  return mix(
    mix(hash(i, j, s), hash(i + 1, j, s), u),
    mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u),
    v,
  );
};
/** Rough noise about 0.5; `x`, `y` in cells. */
const cloud = (x, y, s, octaves = 5, rough = 0.55) => {
  let [sum, amp, total] = [0, 1, 0];
  for (let k = 0; k < octaves; k++) {
    sum += value(x, y, s + k * 17) * amp;
    total += amp;
    amp *= rough;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 7.1;
  }
  return sum / total;
};

const raw = async (image, channels) => {
  const { data } = await image.raw().toBuffer({ resolveWithObject: true });
  return { data, channels };
};
const blurred = async (plane, w, h, sigma) => {
  const bytes = Buffer.from(Uint8Array.from(plane, (v) => clamp(v) * 255));
  const out = await sharp(bytes, { raw: { width: w, height: h, channels: 1 } })
    .blur(sigma)
    .extractChannel(0)
    .raw()
    .toBuffer();
  return Float32Array.from(out, (v) => v / 255);
};

const scan = async (name) => {
  const read = (kind, grey) => {
    const image = sharp(`${MAT}/${name}/${name}_${kind}.jpg`).resize(S, S);
    return raw(grey ? image.greyscale() : image.removeAlpha(), grey ? 1 : 3);
  };
  const [tone, normal] = await Promise.all([read("BC", true), read("N", false)]);
  let mean = 0;
  for (const v of tone.data) mean += v;
  return { tone: tone.data, mean: mean / tone.data.length, normal: normal.data };
};
const [LINEN, PLASTER] = await Promise.all([scan("rough_linen"), scan("clay_plaster")]);

// ------------------------------------------------------------------ hands
/** A grown hand pressed on (pixels), and how far it slid down before it let go. */
function hand(plane, w, h, x, y, size, turn, left, drag, strength) {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const reach = size * 0.75;
  const pads = [
    [0.135, 0.13, 0.115, 0.2, 0.42, 1],
    [-0.125, 0.12, 0.115, 0.23, -0.16, 0.95],
    [0, -0.075, 0.25, 0.085, 0.05, 1],
    [0.01, 0.06, 0.17, 0.16, 0, 0.42],
    [0, 0.29, 0.13, 0.06, 0, 0.7],
  ];
  const fingers = [
    [-0.215, 0.27, 0.2],
    [-0.075, 0.36, 0.06],
    [0.07, 0.385, -0.04],
    [0.2, 0.31, -0.16],
  ];
  fingers.forEach(([bx, long, fan], k) =>
    [0.28, 0.62, 0.93].forEach((t, j) =>
      pads.push([
        bx - Math.sin(fan) * long * t,
        -0.16 - Math.cos(fan) * long * t,
        0.05,
        j < 2 ? 0.073 : 0.056,
        -fan,
        0.55 + 0.45 * hash(k, j, size | 0),
      ]),
    ),
  );
  for (const t of [0.35, 0.85])
    pads.push([0.25 + 0.2 * t, 0.04 - 0.22 * t, 0.06, 0.09, 0.75, 0.85]);
  for (let j = Math.max(0, (y - reach) | 0); j < Math.min(h, y + reach + drag); j++)
    for (let i = Math.max(0, (x - reach) | 0); i < Math.min(w, x + reach); i++) {
      const u = (((i - x) * c + (j - y) * s) / size) * (left ? -1 : 1);
      const v = (-(i - x) * s + (j - y) * c) / size;
      let mark = 0;
      for (const [cx, cy, rx, ry, a, press] of pads) {
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const p = ((u - cx) * ca + (v - cy) * sa) / rx;
        const q = (-(u - cx) * sa + (v - cy) * ca) / ry;
        mark = Math.max(mark, clamp((1.1 - Math.hypot(p, q)) * 4) * press);
      }
      // The smears its fingers left as it went down.
      if (drag)
        for (const [bx, long] of fingers) {
          const fx = x + (bx * (left ? -1 : 1) * c + (0.16 + long) * s) * size;
          const fy = y + (bx * (left ? -1 : 1) * s - (0.16 + long) * c) * size;
          const t = (j - fy) / (drag + size * 0.5);
          if (t < 0 || t > 1) continue;
          const wide = size * 0.05 * (1 - 0.5 * t);
          const off = Math.abs(i - fx - 3 * Math.sin(t * 5 + bx * 20)) / wide;
          const broken = 0.35 + 0.65 * value(i * 0.5, j * 0.04, 71);
          mark = Math.max(mark, clamp((1 - off) * 3) * (1 - t) * 0.75 * broken);
        }
      // Skin does not print whole.
      const skin = smooth(cloud(i / 7, j / 7, 73, 4, 0.7), 0.3, 0.56);
      plane[j * w + i] = Math.max(plane[j * w + i], mark * skin * strength);
    }
}

// ------------------------------------------------------------------ one piece
const COTTON = hex("b7a379");
const RED_CLOTH = hex("641d16");
const PAPER = hex("b89a5e");

/**
 * `cloth`: its colour. `mm`: pixels to the millimetre. `folds`: how often it was folded over
 * [across, down]. `fray`: how far its edges have gone (pixels). `hands`: whose were on it.
 */
async function piece(
  ink,
  w,
  h,
  { seed, cloth, mm, folds = [0, 0], fray = 5, hands = [], burn = 0, paper = false },
) {
  const n = w * h;
  const base = paper ? PLASTER : LINEN;
  const [ox, oy] = [(hash(seed, 1, 1) * (S - w)) | 0, (hash(seed, 2, 1) * (S - h)) | 0];
  const at = (i) => ((oy + ((i / w) | 0)) % S) * S + ((ox + (i % w)) % S);
  // The ink, as it went on.
  const alpha = new Float32Array(n);
  const colour = new Float32Array(n * 3);
  if (ink)
    for (let i = 0; i < n; i++) {
      alpha[i] = ink[i * 4 + 3] / 255;
      for (let k = 0; k < 3; k++) colour[i * 3 + k] = linear(ink[i * 4 + k] / 255);
    }
  const [wet, halo] = await Promise.all([
    blurred(alpha, w, h, Math.max(0.6, 0.55 * mm)),
    blurred(alpha, w, h, 3.2 * mm),
  ]);
  // It runs where water stood on it: straight down, a little from every wet stroke above.
  const run = new Float32Array(n);
  for (let x = 0; x < w; x++) {
    const wash = smooth(cloud((x / w) * 9 + seed, 3.3, seed + 5, 4, 0.6), 0.5, 0.72);
    const thin = 0.35 + 0.65 * value(x * 0.55, 1.5, seed + 6);
    let carried = 0;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      carried = Math.max(carried * (1 - 0.017 / mm), alpha[i] * wash * thin);
      run[i] = carried;
    }
  }
  const prints = new Float32Array(n);
  for (const one of hands) hand(prints, w, h, ...one);

  const rgb = new Float32Array(n * 3);
  const height = new Float32Array(n);
  const rough = new Float32Array(n);
  const shade = new Float32Array(n);
  const cut = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const [u, v] = [x / mm / 100, y / mm / 100]; // in tenths of a metre
      const weave = base.tone[at(i)] / base.mean;
      // Old folds: worn pale along the ridge, dirt lying either side of it.
      let [ridge, gutter] = [0, 0];
      folds.forEach((count, axis) => {
        const [p, size] = axis ? [y, h] : [x, w];
        for (let k = 1; k < count; k++) {
          const line = (size * k) / count + (cloud((axis ? x : y) / 90, k, seed + 12) - 0.5) * 9;
          const off = Math.abs(p - line) / mm;
          const hard = k % 2 ? 1 : 0.6;
          ridge = Math.max(ridge, clamp(1 - off / 1.1) * hard);
          gutter = Math.max(gutter, Math.exp(-off / 4.5) * hard);
        }
      });
      const crumple = cloud(u * 2.2, v * 2.2, seed + 14, 4, 0.5);
      const crease = 1 - Math.abs(cloud(u * 1.6, v * 2.3, seed + 15, 4, 0.5) * 2 - 1);
      const hard = smooth(crease, 0.93, 0.995);

      // ---- the cloth
      const stain = cloud(u * 0.9 + 4, v * 0.9, seed + 20, 6, 0.6);
      // Where each wetting dried, it left its edge.
      const tide =
        smooth(Math.abs(stain - 0.5), 0.02, 0.001) * 0.6 +
        smooth(Math.abs(stain - 0.6), 0.016, 0.001) * 0.5;
      const damp = smooth(stain, 0.46, 0.68);
      const foot = smooth(y / h + (stain - 0.5) * 0.7, 0.62, 1.05);
      const soot = smooth(1 - y / h + (crumple - 0.5) * 0.6, 0.72, 1.1);
      const mould =
        smooth(cloud(u * 9, v * 9, seed + 24, 5, 0.72), 0.6, 0.7) *
        smooth(cloud(u * 0.8, v * 0.8 + 9, seed + 25, 3), 0.46, 0.64);
      const fox = smooth(cloud(u * 24, v * 24, seed + 26, 3, 0.6), 0.72, 0.8);
      let [r, g, b] = cloth.map((c) => c * mix(0.5, 1.32, clamp((weave - 0.55) / 0.9)));
      const tint = (c, t) => {
        r = mix(r, c[0], t);
        g = mix(g, c[1], t);
        b = mix(b, c[2], t);
      };
      const wash = (c, t) => {
        r *= mix(1, c[0], t);
        g *= mix(1, c[1], t);
        b *= mix(1, c[2], t);
      };
      if (cloth === RED_CLOTH) {
        const dye = smooth(cloud(u * 1.1, v * 1.5, seed + 21, 5, 0.6), 0.4, 0.7);
        tint([g * 3.4 + 0.02, g * 2.1 + 0.012, b * 1.8 + 0.008], dye * 0.42 + ridge * 0.35);
      }
      wash([0.62, 0.48, 0.3], damp * 0.75);
      wash([0.45, 0.31, 0.17], tide * 0.75);
      wash([0.42, 0.33, 0.22], foot * 0.8);
      wash([0.3, 0.26, 0.21], soot * 0.8);
      wash([0.5, 0.42, 0.32], gutter * 0.55);
      wash([0.62, 0.36, 0.17], fox * 0.65);
      tint([0.02, 0.021, 0.015], mould * 0.6);

      // ---- the ink
      const drinks = (weave - 1) * 0.5;
      const worn =
        smooth(cloud(u * 3.2, v * 3.2, seed + 30, 5, 0.66), 0.62, 0.8) * 0.55 +
        ridge * 0.8 +
        hard * 0.35 +
        damp * 0.12;
      const lies = smooth(wet[i] - drinks * 0.4, 0.2, 0.56) * clamp(1.04 - worn);
      const iron = smooth(cloud(u * 1.4, v * 1.4, seed + 31, 3), 0.4, 0.75);
      const dry = [0, 1, 2].map((k) => {
        const c = alpha[i] > 0.02 ? colour[i * 3 + k] : 0.006;
        return mix(c, [0.03, 0.014, 0.007][k], iron * 0.55);
      });
      wash([0.5, 0.36, 0.23], clamp(halo[i] * 1.3) * 0.45);
      wash([0.22, 0.17, 0.14], run[i] * (1 - alpha[i]) * 0.72);
      tint(dry, lies * 0.985);

      // ---- what hands and candles did
      const old = prints[i];
      tint([0.034 + 0.02 * weave, 0.0065, 0.0042], smooth(old - drinks * 0.3, 0.12, 0.62) * 0.9);

      // ---- its edges, and the holes in it
      const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
      const along = Math.min(x, w - 1 - x) < Math.min(y, h - 1 - y) ? y : x;
      const gone =
        fray * (0.25 + 1.3 * cloud(along / (9 * mm), edge < fray ? 1 : 2, seed + 40, 4, 0.65));
      const thread = value(along * 0.8, edge * 0.1, seed + 41) > 0.66 ? fray * 0.75 : 0;
      let there = paper ? smooth(edge - gone * 0.5, 0, 1.2) : smooth(edge - gone + thread, 0, 1.5);
      const moth = cloud(u * 4.1 + 3, v * 4.1, seed + 43, 4, 0.5);
      there *= 1 - smooth(moth, 0.812, 0.822);
      wash([0.35, 0.25, 0.16], smooth(moth, 0.77, 0.815) * 0.8);
      if (burn) {
        const bx = hash(seed, 5, 5) > 0.5 ? x : w - x;
        const d =
          Math.hypot(bx, h - y) / mm / burn + (cloud(u * 5, v * 5, seed + 44, 4) - 0.5) * 1.1;
        there *= smooth(d, 0.62, 0.64);
        tint([0.006, 0.004, 0.003], smooth(d, 0.98, 0.64));
        wash([0.34, 0.2, 0.1], smooth(d, 1.6, 0.8) * 0.8);
      }
      wash([0.55, 0.45, 0.34], smooth(edge, fray * 4, 0) * 0.6);

      rgb[i * 3] = r;
      rgb[i * 3 + 1] = g;
      rgb[i * 3 + 2] = b;
      cut[i] = there;
      rough[i] = clamp(0.94 - smooth(old, 0.2, 0.8) * 0.3 - (paper ? 0.08 : 0), 0.2, 1);
      shade[i] = clamp(1 - gutter * 0.18 - hard * 0.16 - foot * 0.05);
      height[i] = (ridge * 0.75 + hard * 0.55 + (crumple - 0.5) * 5) * mm;
    }
  return { w, h, rgb, height, rough, shade, cut, normal: base.normal, at, paper };
}

// ------------------------------------------------------------------ the sheet
const read = (file, w, h, crop) => {
  const image = sharp(`${ART}/${file}.png`).ensureAlpha();
  return (crop ? image.extract(crop) : image)
    .resize(w, h, { kernel: "lanczos3", fit: "fill" })
    .raw()
    .toBuffer();
};

const jobs = [];
const place = (name, x, y, w, h, ink, look) => jobs.push({ name, x, y, w, h, ink, look });
const cm = (x) => x * 18.57; // the doors' cloth: 1857 pixels to the metre
place("doors", 0, 0, 1040, 1374, () => read("ink_doors", 1040, 1374), {
  seed: 3,
  cloth: COTTON,
  mm: 1.857,
  folds: [4, 6],
  fray: 9,
  // Grown hands, flat against it, holding the doors shut; one went down the whole of it.
  hands: [
    [cm(13), cm(49), cm(19), -0.2, true, cm(9), 0.95],
    [cm(43.5), cm(41), cm(19), 0.16, false, cm(22), 1],
    [cm(35), cm(61), cm(18.5), 0.42, false, 0, 0.75],
  ],
});
place("wall", 1048, 0, 1000, 1000, () => read("ink_wall", 1000, 1000), {
  seed: 7,
  cloth: RED_CLOTH,
  mm: 1,
  folds: [4, 4],
  fray: 8,
});
for (let k = 0; k < 4; k++)
  place(
    `paper_${k}`,
    1050 + k * 250,
    1008,
    244,
    326,
    () => read("ink_papers", 244, 326, { left: k * 600, top: 0, width: 600, height: 800 }),
    { seed: 20 + k, cloth: PAPER, mm: 1.63, folds: [2, 3], fray: 4, paper: true },
  );
for (let k = 0; k < 12; k++)
  place(
    `strip_${k}`,
    4 + k * 150,
    1382,
    144,
    656,
    () => read("ink_strips", 144, 656, { left: k * 300, top: 0, width: 300, height: 1360 }),
    {
      seed: 40 + k,
      // Every third one red; the rest whatever white cloth there was.
      cloth: k % 3 === 1 ? RED_CLOTH : COTTON,
      mm: 1.92,
      folds: [0, 4],
      fray: 4,
      burn: k % 5 === 2 ? 42 : 0,
    },
  );
// Two ends of plain cloth, for the rags.
place("red", 1808, 1382, 236, 320, null, { seed: 61, cloth: RED_CLOTH, mm: 1.2, fray: 8 });
place("white", 1808, 1710, 236, 328, null, { seed: 62, cloth: COTTON, mm: 1.2, fray: 8 });

const started = performance.now();
const [bc, nm, orm] = [4, 3, 3].map((channels) => Buffer.alloc(S * S * channels));
nm.fill(Buffer.from([128, 128, 255]));
orm.fill(Buffer.from([255, 240, 0]));
const layout = {};
for (const { name, x, y, w, h, ink, look } of jobs) {
  // On red the ink is blacker than black, and the red of it is lost: ochre instead.
  const drawn = ink ? await ink() : null;
  if (drawn && look.cloth === RED_CLOTH)
    for (let i = 0; i < drawn.length; i += 4) {
      const [r, g, b] = [drawn[i], drawn[i + 1], drawn[i + 2]];
      if (r > 90 && g < 80) [drawn[i], drawn[i + 1], drawn[i + 2]] = [196, 140, 52];
      else if (b > 50 && b > r + 20) [drawn[i], drawn[i + 1], drawn[i + 2]] = [196, 140, 52];
      else [drawn[i], drawn[i + 1], drawn[i + 2]] = [9, 5, 5];
    }
  const made = await piece(drawn, w, h, look);
  layout[name] = [x / S, y / S, (x + w) / S, (y + h) / S];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      const o = (y + j) * S + x + i;
      for (let c = 0; c < 3; c++) bc[o * 4 + c] = Math.round(srgb(made.rgb[k * 3 + c]) * 255);
      bc[o * 4 + 3] = Math.round(clamp(made.cut[k]) * 255);
      const s = made.at(k);
      const side = (a, b) => made.height[Math.max(0, Math.min(h - 1, b)) * w + clamp(a, 0, w - 1)];
      const nx = (made.normal[s * 3] / 127.5 - 1) * 0.9 - (side(i + 1, j) - side(i - 1, j)) * 0.5;
      const ny =
        (made.normal[s * 3 + 1] / 127.5 - 1) * 0.9 + (side(i, j + 1) - side(i, j - 1)) * 0.5;
      const l = Math.hypot(nx, ny, 1);
      nm[o * 3] = Math.round((nx / l + 1) * 127.5);
      nm[o * 3 + 1] = Math.round((ny / l + 1) * 127.5);
      nm[o * 3 + 2] = Math.round((1 / l + 1) * 127.5);
      orm[o * 3] = Math.round(made.shade[k] * 255);
      orm[o * 3 + 1] = Math.round(made.rough[k] * 255);
    }
}
const save = (data, channels, kind) =>
  sharp(data, { raw: { width: S, height: S, channels } })
    .png({ compressionLevel: 6 })
    .toFile(`${ART}/T_shrine_yantra_${kind}.png`);
await Promise.all([save(bc, 4, "BC"), save(nm, 3, "N"), save(orm, 3, "ORM")]);
writeFileSync(`${ART}/layout.json`, `${JSON.stringify(layout, null, 2)}\n`);

// ------------------------------------------------------------------ red cord
/**
 * Three strands twisted together, each of many threads twisted the other way: `u` goes round it,
 * `v` along. Dyed red, handled, rained on: the crowns of it bleached and furred, the lay black.
 */
{
  const [w, h] = [256, 512];
  const tall = new Float32Array(w * h);
  const col = Buffer.alloc(w * h * 3);
  const nor = Buffer.alloc(w * h * 3);
  const surf = Buffer.alloc(w * h * 3);
  // Noise that meets itself at every edge.
  const loop = (x, y, nx, ny, s) => {
    const wrap = (v, n) => ((v % n) + n) % n;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(x - i, 0, 1), smooth(y - j, 0, 1)];
    const g = (a, b) => hash(wrap(a, nx), wrap(b, ny), s);
    return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [u, v] = [x / w, y / h];
      // Two turns of the lay to one repeat.
      const lay = (u * 3 + v * 6) % 1;
      const across = Math.abs(lay * 2 - 1);
      const strand = Math.sqrt(Math.max(0, 1 - across * across));
      const threads = 0.5 + 0.5 * Math.sin((u * 18 - v * 34 + lay * 2.2) * TAU);
      const fur = loop(u * 96, v * 128, 96, 128, 3) * 0.6 + loop(u * 48, v * 40, 48, 40, 4) * 0.4;
      tall[y * w + x] = strand * 1.0 + threads * 0.2 * strand + fur * 0.16;
      const worn =
        smooth(loop(u * 4, v * 7, 4, 7, 5) * 0.6 + fur * 0.4, 0.42, 0.66) *
        smooth(strand, 0.6, 0.95);
      const filth = smooth(loop(u * 3, v * 5, 3, 5, 6), 0.46, 0.75);
      const deep = smooth(strand, 0.62, 0.12);
      const base = [0.235, 0.0135, 0.0105].map(
        (c) => c * (0.5 + 0.75 * threads) * (0.75 + 0.5 * fur),
      );
      const out = base.map((c, k) =>
        mix(
          mix(mix(c, [0.36, 0.085, 0.055][k], worn * 0.5), [0.035, 0.009, 0.006][k], filth * 0.6),
          [0.011, 0.003, 0.0025][k],
          deep * 0.88,
        ),
      );
      for (let k = 0; k < 3; k++) col[(y * w + x) * 3 + k] = Math.round(srgb(out[k]) * 255);
      surf[(y * w + x) * 3] = Math.round(255 * (1 - deep * 0.7));
      surf[(y * w + x) * 3 + 1] = Math.round(255 * 0.93);
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const g = (a, b) => tall[((b + h) % h) * w + ((a + w) % w)];
      const [nx, ny] = [-(g(x + 1, y) - g(x - 1, y)) * 9, (g(x, y + 1) - g(x, y - 1)) * 9];
      const l = Math.hypot(nx, ny, 1);
      [nx / l, ny / l, 1 / l].forEach(
        (c, k) => (nor[(y * w + x) * 3 + k] = Math.round((c + 1) * 127.5)),
      );
    }
  await Promise.all(
    [
      ["BC", col],
      ["N", nor],
      ["ORM", surf],
    ].map(([kind, data]) =>
      sharp(data, { raw: { width: w, height: h, channels: 3 } })
        .png()
        .toFile(`${ART}/T_shrine_cord_${kind}.png`),
    ),
  );
}
console.log("wrote the yantra sheet", ((performance.now() - started) / 1000).toFixed(1), "s");
