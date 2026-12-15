#!/usr/bin/env node
/**
 * Converts Sora's 16 high-detail 1932 sketchbook illustrations (from pure-white fine-art plates
 * and Blender Cycles+Freestyle still-life plates) into seamless alpha-transparent WebP plates
 * inside `public/assets/ui/sketchbook/*.webp` so Sora's laid cotton-rag paper grain shows cleanly
 * through every delicate sepia ink line and watercolor wash with zero rectangular boxes.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ARTIFACT_DIR =
  "/Users/bondeth/.gemini/antigravity/brain/a3997823-6726-4a75-82c7-07596879f2d1";
const BLENDER_DIR = path.join(ARTIFACT_DIR, "scratch/sketchbook_raw");
const OUT_DIR = path.join(process.cwd(), "public/assets/ui/sketchbook");
fs.mkdirSync(OUT_DIR, { recursive: true });

const WHITE_PLATES = [
  { id: "duty_lamp", src: path.join(ARTIFACT_DIR, "duty_lamp_1797247550517.jpg"), width: 420 },
  {
    id: "duty_incense",
    src: path.join(ARTIFACT_DIR, "duty_incense_v2_1797247579201.jpg"),
    width: 420,
  },
  { id: "duty_thread", src: path.join(ARTIFACT_DIR, "duty_thread_1797247551429.jpg"), width: 420 },
  { id: "altar", src: path.join(ARTIFACT_DIR, "altar_1797247555564.jpg"), width: 720 },
  { id: "betelTray", src: path.join(ARTIFACT_DIR, "beteltray_1797247557293.jpg"), width: 720 },
  { id: "names", src: path.join(ARTIFACT_DIR, "names_1797247559147.jpg"), width: 720 },
  { id: "jars", src: path.join(ARTIFACT_DIR, "jars_1797247556185.jpg"), width: 720 },
  { id: "burner", src: path.join(ARTIFACT_DIR, "burner_1797247564380.jpg"), width: 720 },
  { id: "inkBlot", src: path.join(ARTIFACT_DIR, "inkblot_1797247581340.jpg"), width: 720 },
  { id: "emblem_sora", src: path.join(ARTIFACT_DIR, "emblem_sora_1797247576920.jpg"), width: 560 },
  {
    id: "emblem_yaymey",
    src: path.join(ARTIFACT_DIR, "emblem_yaymey_1797247573481.jpg"),
    width: 560,
  },
  {
    id: "emblem_vuthy",
    src: path.join(ARTIFACT_DIR, "emblem_vuthy_1797247575313.jpg"),
    width: 560,
  },
  {
    id: "emblem_sophal",
    src: path.join(ARTIFACT_DIR, "emblem_sophal_1797247572994.jpg"),
    width: 560,
  },
];

const BLENDER_PLATES = [
  { id: "emblem_sok", src: path.join(BLENDER_DIR, "emblem_sok.png"), width: 560, vignette: 1.12 },
  {
    id: "emblem_palok",
    src: path.join(BLENDER_DIR, "emblem_palok.png"),
    width: 560,
    vignette: 1.05,
  },
  { id: "emblem_pich", src: path.join(BLENDER_DIR, "emblem_pich.png"), width: 560, vignette: 1.05 },
  {
    id: "well_memorial",
    src: path.join(BLENDER_DIR, "well_memorial.png"),
    width: 720,
    vignette: 1.08,
  },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Physical ink-and-watercolor paper knockout: converts pure white paper (`#FFFFFF`) into clean
 * alpha transparency while un-premultiplying pigment colors so warm amber, crimson, brass, and
 * botanical washes stay rich on Sora's `#e2d5bc` rag paper.
 */
async function processWhitePlate({ id, src, width }) {
  const trimmed = await sharp(src)
    .ensureAlpha()
    .trim({ background: "#ffffff", threshold: 16 })
    .resize({ width, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = trimmed;
  const out = Buffer.alloc(data.length);

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const mn = Math.min(r, g, b);
    const mx = Math.max(r, g, b);
    const sat = mx - mn;

    // Physical watercolor opacity needed over white paper (keeps warm yellows/flames vivid!)
    const rawAlpha = 1 - mn / 255;
    // Clean white JPEG noise threshold: pure near-white neutral pixels vanish cleanly to 0
    const paperMask = smooth(0.022, 0.085, rawAlpha + sat / 510);
    // Boost wash richness slightly so delicate sepia washes read cleanly on cream rag paper
    const alpha = clamp(Math.pow(rawAlpha, 0.86) * 1.12 * paperMask, 0, 1);

    if (alpha < 0.004) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }

    // Un-premultiply pigment from white paper: C_out = a * C_pigment + (1 - a) * 255
    const pr = clamp((r - (1 - alpha) * 255) / alpha, 0, 255);
    const pg = clamp((g - (1 - alpha) * 255) / alpha, 0, 255);
    const pb = clamp((b - (1 - alpha) * 255) / alpha, 0, 255);

    out[i] = Math.round(pr);
    out[i + 1] = Math.round(pg);
    out[i + 2] = Math.round(pb);
    out[i + 3] = Math.round(alpha * 255);
  }

  const dest = path.join(OUT_DIR, `${id}.webp`);
  const saved = await sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .webp({ quality: 84, alphaQuality: 90, smartSubsample: true })
    .toFile(dest);
  console.log(`${id}.webp  ${saved.width}x${saved.height}  ${Math.round(saved.size / 1024)} KB`);
}

/**
 * Finishes Blender Cycles+Freestyle RGBA still-life renders into matching 1932 sepia ink &
 * watercolor sketchbook vignettes (warm archival grade, delicate Sobel sepia ink reinforcement,
 * and soft organic watercolor edge fade).
 */
async function processBlenderPlate({ id, src, width, vignette }) {
  if (!fs.existsSync(src)) {
    console.warn(`Skipping missing Blender render: ${src}`);
    return;
  }
  const { data, info } = await sharp(src)
    .ensureAlpha()
    .trim({ threshold: 4 })
    .resize({ width, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const luma = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    luma[p] = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
  }

  const out = Buffer.alloc(data.length);
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1;
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1;
      const p = y * w + x;
      const i = p * 4;
      const origA = data[i + 3] / 255;
      if (origA < 0.01) continue;

      // Soft organic watercolor edge fade near the outer silhouette of water/ground planes
      const rad = Math.hypot(nx * 0.96, ny * 1.04);
      const edgeFade = 1 - smooth(vignette * 0.85, 1.06, rad);

      // Gentle Sobel ink contour accent so it matches Sora's hand-inked nib line weight
      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
      const ym = Math.max(0, y - 1);
      const yp = Math.min(h - 1, y + 1);
      const gx =
        -luma[ym * w + xm] +
        luma[ym * w + xp] -
        2 * luma[y * w + xm] +
        2 * luma[y * w + xp] -
        luma[yp * w + xm] +
        luma[yp * w + xp];
      const gy =
        -luma[ym * w + xm] -
        2 * luma[ym * w + x] -
        luma[ym * w + xp] +
        luma[yp * w + xm] +
        2 * luma[yp * w + x] +
        luma[yp * w + xp];
      const edge = clamp(Math.hypot(gx, gy) * 1.35 - 0.12, 0, 1);

      // Warm 1932 sepia archival watercolor grade (desaturate slightly toward antique umber)
      const r0 = data[i];
      const g0 = data[i + 1];
      const b0 = data[i + 2];
      const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
      const sepR = clamp(lum * 1.08 + 10, 0, 255);
      const sepG = clamp(lum * 0.96 + 4, 0, 255);
      const sepB = clamp(lum * 0.78 - 4, 0, 255);

      let r = r0 * 0.62 + sepR * 0.38;
      let g = g0 * 0.62 + sepG * 0.38;
      let b = b0 * 0.62 + sepB * 0.38;

      // Darken fine ink creases toward iron-gall sepia (#261a10)
      const inkMix = edge * 0.65;
      r = r * (1 - inkMix) + 34 * inkMix;
      g = g * (1 - inkMix) + 23 * inkMix;
      b = b * (1 - inkMix) + 14 * inkMix;

      // Slight translucency on bright highlights so paper tooth peeks through naturally
      const hiLight = smooth(0.86, 0.99, lum / 255);
      const a = clamp(origA * edgeFade * (1 - hiLight * 0.28), 0, 1);

      out[i] = Math.round(clamp(r, 0, 255));
      out[i + 1] = Math.round(clamp(g, 0, 255));
      out[i + 2] = Math.round(clamp(b, 0, 255));
      out[i + 3] = Math.round(a * 255);
    }
  }

  const dest = path.join(OUT_DIR, `${id}.webp`);
  const saved = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 84, alphaQuality: 90, smartSubsample: true })
    .toFile(dest);
  console.log(`${id}.webp  ${saved.width}x${saved.height}  ${Math.round(saved.size / 1024)} KB`);
}

for (const p of WHITE_PLATES) await processWhitePlate(p);
for (const p of BLENDER_PLATES) await processBlenderPlate(p);

// Generate a quick cream-paper visual contact sheet so we can visually inspect all 16 plates!
const allIds = [...WHITE_PLATES, ...BLENDER_PLATES].map((p) => p.id);
const CELL_W = 360;
const CELL_H = 260;
const COLS = 4;
const ROWS = Math.ceil(allIds.length / COLS);
const composites = [];
for (let idx = 0; idx < allIds.length; idx++) {
  const file = path.join(OUT_DIR, `${allIds[idx]}.webp`);
  if (!fs.existsSync(file)) continue;
  const thumb = await sharp(file)
    .resize(CELL_W - 24, CELL_H - 24, { fit: "inside", withoutEnlargement: true })
    .toBuffer();
  const meta = await sharp(thumb).metadata();
  const col = idx % COLS;
  const row = Math.floor(idx / COLS);
  composites.push({
    input: thumb,
    left: col * CELL_W + Math.round((CELL_W - (meta.width ?? 0)) / 2),
    top: row * CELL_H + Math.round((CELL_H - (meta.height ?? 0)) / 2),
  });
}
const proofPath = path.join(ARTIFACT_DIR, "scratch/sketchbook_proof.png");
await sharp({
  create: {
    width: COLS * CELL_W,
    height: ROWS * CELL_H,
    channels: 4,
    background: { r: 226, g: 213, b: 188, alpha: 1 }, // Sora's exact #e2d5bc paper color
  },
})
  .composite(composites)
  .png()
  .toFile(proofPath);
console.log(`Visual proof written: ${proofPath}`);
