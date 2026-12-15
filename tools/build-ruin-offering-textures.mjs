#!/usr/bin/env node
/**
 * Generates seamless longitudinal PBR textures (albedo, normal, roughness) for ripe Cambodian
 * lady-finger bananas (`chek nam va`) placed on the ruin ward offering dish:
 *   v = 0.00..0.14: fibrous olive-green stem neck
 *   v = 0.14..0.90: warm golden-yellow ripe peel with subtle longitudinal veins & sugar freckles
 *   v = 0.90..1.00: dark woody dried blossom tip
 *
 * Output: `public/assets/ep1/village-brands/ruin_banana_peel_{bc,n,r}.webp`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise2D(seed, gridX, gridY) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridX * gridY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  return (u, v) => {
    const gx = (((u % 1) + 1) % 1) * gridX;
    const gy = Math.max(0, Math.min(0.9999, v)) * (gridY - 1);
    const x0 = Math.floor(gx) % gridX;
    const x1 = (x0 + 1) % gridX;
    const y0 = Math.floor(gy);
    const y1 = Math.min(gridY - 1, y0 + 1);
    const fx = gx - Math.floor(gx);
    const fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = grid[y0 * gridX + x0];
    const n10 = grid[y0 * gridX + x1];
    const n01 = grid[y1 * gridX + x0];
    const n11 = grid[y1 * gridX + x1];
    return n00 + (n10 - n00) * sx + (n01 - n00 + (n11 - n01 - n10 + n00) * sx) * sy;
  };
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));

const SIZE = 512;
const nLow = makeNoise2D(4101, 10, 12);
const nMid = makeNoise2D(4102, 28, 36);
const nFine = makeNoise2D(4103, 96, 128);
const nStreak = makeNoise2D(4104, 140, 12);
const rand = mulberry32(4199);

// Pre-scatter realistic brown sugar speckles & tiny organic scuffs along the ripe peel body.
const spots = [];
for (let i = 0; i < 340; i++) {
  const big = rand() < 0.16;
  spots.push({
    u: rand(),
    v: 0.16 + rand() * 0.74,
    ru: big ? 0.008 + rand() * 0.015 : 0.003 + rand() * 0.006,
    rv: big ? 0.007 + rand() * 0.016 : 0.003 + rand() * 0.007,
    strength: big ? 0.55 + rand() * 0.35 : 0.32 + rand() * 0.45,
  });
}

const bc = Buffer.alloc(SIZE * SIZE * 4);
const rough = Buffer.alloc(SIZE * SIZE * 4);
const height = new Float32Array(SIZE * SIZE);

for (let y = 0; y < SIZE; y++) {
  const v = y / (SIZE - 1); // 0 = neck/stem, 1 = dried blossom tip
  for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE; // wraps seamlessly around circumference

    const fbm = nLow(u, v) * 0.52 + nMid(u, v) * 0.32 + nFine(u, v) * 0.16;
    const streak = nStreak(u, v) - 0.5;

    // 5 subtle longitudinal banana peel ridges (pentagonal botanical ribbing)
    const ridgeWave = Math.pow(0.5 + 0.5 * Math.cos(u * Math.PI * 10), 2.2);
    const ridgeShade = ridgeWave * smooth(0.1, 0.22, v) * (1 - smooth(0.84, 0.94, v));

    // Base ripe golden banana tone (calibrated so it stays rich warm yellow under lamplight)
    let r = 204 + (fbm - 0.5) * 30 - ridgeShade * 14 + streak * 10;
    let g = 166 + (fbm - 0.5) * 26 - ridgeShade * 20 + streak * 8;
    let b = 46 + (fbm - 0.5) * 18 - ridgeShade * 12 + streak * 4;
    let rgh = 0.46 + (fbm - 0.5) * 0.12 + ridgeShade * 0.08;
    let h = 0.5 + streak * 0.18 + (fbm - 0.5) * 0.16 + ridgeShade * 0.25;

    // Fresh olive-green stem transition at the neck (`v = 0..0.19`)
    const neckT = 1 - smooth(0.05, 0.21 + (nLow(u, v) - 0.5) * 0.06, v);
    if (neckT > 0) {
      const nr = 104 + (fbm - 0.5) * 24 + streak * 12;
      const ng = 126 + (fbm - 0.5) * 26 + streak * 10;
      const nb = 40 + (fbm - 0.5) * 14;
      r = lerp(r, nr, neckT);
      g = lerp(g, ng, neckT);
      b = lerp(b, nb, neckT);
      rgh = lerp(rgh, 0.78, neckT);
      h += neckT * streak * 0.22;
    }

    // Cut woody crown end right at v = 0..0.045
    const cutT = 1 - smooth(0.015, 0.052, v);
    if (cutT > 0) {
      r = lerp(r, 78 + (fbm - 0.5) * 18, cutT);
      g = lerp(g, 62 + (fbm - 0.5) * 14, cutT);
      b = lerp(b, 36 + (fbm - 0.5) * 10, cutT);
      rgh = lerp(rgh, 0.92, cutT);
    }

    // Natural brown sugar speckles & light ridge scuffs
    let spotAmt = 0;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      let du = Math.abs(u - s.u);
      if (du > 0.5) du = 1 - du;
      const dv = Math.abs(v - s.v);
      if (du < s.ru * 1.4 && dv < s.rv * 1.4) {
        const d2 = (du / s.ru) ** 2 + (dv / s.rv) ** 2;
        if (d2 < 1.2) {
          const w = Math.max(0, 1 - d2 / 1.2);
          spotAmt = Math.max(spotAmt, w * w * s.strength);
        }
      }
    }
    if (spotAmt > 0) {
      r = lerp(r, 74, spotAmt * 0.78);
      g = lerp(g, 46, spotAmt * 0.8);
      b = lerp(b, 20, spotAmt * 0.72);
      rgh = lerp(rgh, 0.76, spotAmt * 0.65);
      h -= spotAmt * 0.14;
    }

    // Dark dried woody blossom tip (`v = 0.88..1.0`)
    const tipT = smooth(0.86 + (nLow(u, v) - 0.5) * 0.04, 0.965, v);
    if (tipT > 0) {
      r = lerp(r, 42 + (fbm - 0.5) * 14, tipT);
      g = lerp(g, 28 + (fbm - 0.5) * 10, tipT);
      b = lerp(b, 18 + (fbm - 0.5) * 8, tipT);
      rgh = lerp(rgh, 0.92, tipT);
      h -= tipT * 0.12;
    }

    const idx = (y * SIZE + x) * 4;
    bc[idx] = clamp255(r);
    bc[idx + 1] = clamp255(g);
    bc[idx + 2] = clamp255(b);
    bc[idx + 3] = 255;

    const rg = clamp255(rgh * 255);
    // Babylon metallicRoughness texture reads Roughness from Green channel, AO from Red (white)
    rough[idx] = 255;
    rough[idx + 1] = rg;
    rough[idx + 2] = 0;
    rough[idx + 3] = 255;

    height[y * SIZE + x] = h;
  }
}

// Derive tangent-space normal map from height buffer
const norm = Buffer.alloc(SIZE * SIZE * 4);
const strength = 2.8;
for (let y = 0; y < SIZE; y++) {
  const ym = Math.max(0, y - 1);
  const yp = Math.min(SIZE - 1, y + 1);
  for (let x = 0; x < SIZE; x++) {
    const xm = (x - 1 + SIZE) % SIZE;
    const xp = (x + 1) % SIZE;
    const dx = (height[y * SIZE + xp] - height[y * SIZE + xm]) * strength;
    const dy = (height[yp * SIZE + x] - height[ym * SIZE + x]) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1);
    const idx = (y * SIZE + x) * 4;
    norm[idx] = clamp255((-dx * inv * 0.5 + 0.5) * 255);
    norm[idx + 1] = clamp255((-dy * inv * 0.5 + 0.5) * 255);
    norm[idx + 2] = clamp255((inv * 0.5 + 0.5) * 255);
    norm[idx + 3] = 255;
  }
}

async function save(buf, file, quality) {
  const out = path.join(OUT_DIR, file);
  const info = await sharp(buf, { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .webp({ quality, smartSubsample: true })
    .toFile(out);
  console.log(`${file}  ${info.width}x${info.height}  ${Math.round(info.size / 1024)} KB`);
}

await Promise.all([
  save(bc, "ruin_banana_peel_bc.webp", 90),
  save(norm, "ruin_banana_peel_n.webp", 92),
  save(rough, "ruin_banana_peel_r.webp", 88),
]);
