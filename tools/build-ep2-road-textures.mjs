#!/usr/bin/env node
/**
 * Generates Episode 2 Scene I textures:
 *   1. Authentic Episode 1-style 1990s hand-painted rural Cambodian sheet-metal shop posters
 *      (matching `T_taxi_khmer_posters_BC.png` / `SHOP90_*.jpg` — chalky sun-bleached cream,
 *      faded sky-blue, ochre & mint tin grounds, naive hand-painted Khmer folk illustrations,
 *      chunky hand-brushed Khmer `Koulen` sign-writer lettering with offset shadows, paint peel,
 *      heavy monsoon mildew drips, and Poly Haven `rust_coarse_01` corrosion + normal maps)
 *      ONLY for the 3 kept ritual/funeral shops:
 *        - Sok Heng Khmer Coffin & Funeral Shop (`banner_coffin_shop`, `board_coffin_services`, `poster_coffin_wall`)
 *        - Chheang Ly Incense & Candle Shop     (`banner_incense_shop`, `board_incense_brands`, `poster_incense_wall`)
 *        - Meng Hour Offerings & Pagoda Shop    (`banner_offering_shop`, `board_offering_prices`, `poster_offering_wall`)
 *   2. Ritual packaging atlas (`atlas_ritual_packs_bc.webp`)
 *   3. High-detail, realistic, scary 2K Old Temple PBR textures (`temple_mural`, `temple_kala`,
 *      `temple_doors`, `temple_yantra`) with matching tangent-space normal maps
 *   4. 4 real Cambodian Wikimedia Commons roadside crops (`art-source/textures/ep2/road_real/`)
 *
 * Strictly 100% Cambodian / Khmer (zero Chinese coffins, zero Thailand imagery).
 * Run: node tools/build-ep2-road-textures.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = process.cwd();
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const COMMONS = path.join(ROOT, "art-source/library/posters/commons");
const EP2_TEX = path.join(ROOT, "art-source/textures/ep2");
const EP2_PBR = path.join(EP2_TEX, "shop_pbr");
const EP2_COMMONS = path.join(EP2_TEX, "commons_art");
const ROAD_REAL = path.join(EP2_TEX, "road_real");
const OUT_DIR = path.join(ROOT, "public/assets/ep2/road-brands");
const MATS = path.join(ROOT, "art-source/library/materials");
const RUST_DIFF = path.join(MATS, "rust_coarse_01/rust_coarse_01_BC.jpg");
const PLASTER_DIFF = path.join(MATS, "rough_plaster_broken/rough_plaster_broken_BC.jpg");
const FONTS = path.join(ROOT, "art-source/fonts");

fs.mkdirSync(ROAD_REAL, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// Remove obsolete noodle, grocery, Ta Saing, modern tin plaque, and synthetic canvas door textures
for (const f of fs.readdirSync(OUT_DIR)) {
  if (/^(banner_(noodle|grocery|tasaing)|plaque_|temple_doors_)/.test(f)) {
    fs.unlinkSync(path.join(OUT_DIR, f));
  }
}

// ------------------------------------------------------------------ 1. Real Cambodian Commons crops

async function buildCommonsCrops() {
  await sharp(path.join(COMMONS, "sign_drink_beer.jpg"))
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "sign_drink_beer.jpg"));

  await sharp(path.join(COMMONS, "sign_land_for_sale.jpg"))
    .extract({ left: 196, top: 18, width: 3188, height: 1920 })
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "sign_land_for_sale.jpg"));

  console.log(`[road-textures] cropped 2 real Cambodian Commons photos -> ${ROAD_REAL}`);
}

// ------------------------------------------------------------------ 2. Image & Font helpers

async function toDataUrl(filePath, opts = {}) {
  let p = sharp(filePath);
  if (opts.extract) p = p.extract(opts.extract);
  if (opts.maxW) p = p.resize({ width: opts.maxW, withoutEnlargement: true });
  if (opts.modulate) p = p.modulate(opts.modulate);
  const fmt = opts.png ? "png" : "jpeg";
  const buf = fmt === "png" ? await p.png().toBuffer() : await p.jpeg({ quality: 92 }).toBuffer();
  return `data:image/${fmt};base64,${buf.toString("base64")}`;
}

function fontDataUrl(file, mime) {
  return `data:${mime};base64,${fs.readFileSync(path.join(FONTS, file)).toString("base64")}`;
}

async function prepareAssets() {
  const coffinMeta = await sharp(path.join(EP2_TEX, "shop_art_coffin.jpg")).metadata();
  const cw = coffinMeta.width;
  const ch = coffinMeta.height;
  // Clean weathered sheet-metal center slice strictly inside outer frame
  const tinCenter = await toDataUrl(path.join(EP2_TEX, "shop_art_coffin.jpg"), {
    extract: {
      left: Math.round(cw * 0.36),
      top: Math.round(ch * 0.08),
      width: Math.round(cw * 0.28),
      height: Math.round(ch * 0.84),
    },
    maxW: 900,
  });
  // Strictly inside shop_art_coffin.jpg's border lines so zero double-border rectangle ever appears!
  const coffinLeft = await toDataUrl(path.join(EP2_TEX, "shop_art_coffin.jpg"), {
    extract: {
      left: Math.round(cw * 0.045),
      top: Math.round(ch * 0.14),
      width: Math.round(cw * 0.32),
      height: Math.round(ch * 0.76),
    },
    maxW: 900,
  });
  const coffinRight = await toDataUrl(path.join(EP2_TEX, "shop_art_coffin.jpg"), {
    extract: {
      left: Math.round(cw * 0.675),
      top: Math.round(ch * 0.11),
      width: Math.round(cw * 0.285),
      height: Math.round(ch * 0.79),
    },
    maxW: 900,
  });
  const coffinPosterMeta = await sharp(path.join(EP2_TEX, "poster_coffin_art.jpg")).metadata();
  const coffinPosterArt = await toDataUrl(path.join(EP2_TEX, "poster_coffin_art.jpg"), {
    extract: {
      left: Math.round(coffinPosterMeta.width * 0.065),
      top: Math.round(coffinPosterMeta.height * 0.045),
      width: Math.round(coffinPosterMeta.width * 0.87),
      height: Math.round(coffinPosterMeta.height * 0.91),
    },
    maxW: 760,
    modulate: { brightness: 0.93, saturation: 0.86 },
  });

  const sampeauMeta = await sharp(path.join(EP2_COMMONS, "phnom_sampeau_2.jpg")).metadata();
  const offeringMuralArt = await toDataUrl(path.join(EP2_COMMONS, "phnom_sampeau_2.jpg"), {
    extract: {
      left: Math.round(sampeauMeta.width * 0.02),
      top: Math.round(sampeauMeta.height * 0.07),
      width: Math.round(sampeauMeta.width * 0.96),
      height: Math.round(sampeauMeta.height * 0.74),
    },
    maxW: 760,
    modulate: { brightness: 0.92, saturation: 0.76 },
  });

  const monkMeta = await sharp(path.join(EP2_COMMONS, "angkor_monk_incense.jpg")).metadata();
  const incenseMonkArt = await toDataUrl(path.join(EP2_COMMONS, "angkor_monk_incense.jpg"), {
    extract: {
      left: Math.round(monkMeta.width * 0.02),
      top: Math.round(monkMeta.height * 0.03),
      width: Math.round(monkMeta.width * 0.96),
      height: Math.round(monkMeta.height * 0.72),
    },
    maxW: 760,
    modulate: { brightness: 0.92, saturation: 0.72 },
  });

  const stupaMeta = await sharp(path.join(EP2_COMMONS, "wat_phnom_stupa.jpg")).metadata();
  const watPhnomStupa = await toDataUrl(path.join(EP2_COMMONS, "wat_phnom_stupa.jpg"), {
    extract: {
      left: Math.round(stupaMeta.width * 0.14),
      top: Math.round(stupaMeta.height * 0.04),
      width: Math.round(stupaMeta.width * 0.72),
      height: Math.round(stupaMeta.height * 0.88),
    },
    maxW: 512,
    modulate: { brightness: 0.9, saturation: 0.45 },
  });

  return {
    coffinLeft,
    coffinRight,
    tinCenter,
    coffinPosterArt,
    offeringMuralArt,
    incenseMonkArt,
    watPhnomStupa,
    pkgIncenseBox: await toDataUrl(path.join(EP2_PBR, "merit_incense_box_BC.jpg"), { maxW: 512 }),
    pkgTeaBox: await toDataUrl(path.join(EP2_PBR, "merit_tea_box_BC.jpg"), { maxW: 512 }),
    pkgWrapper: await toDataUrl(path.join(EP2_PBR, "incense_wrapper_BC.jpg"), { maxW: 512 }),
    pkgBlessing: await toDataUrl(path.join(EP2_PBR, "blessing_slip_BC.jpg"), { maxW: 512 }),
    pkgJossGold: await toDataUrl(path.join(EP2_PBR, "joss_paper_gold_BC.jpg"), { maxW: 512 }),
    pkgBeeswax: await toDataUrl(path.join(EP2_PBR, "beeswax_carved_BC.jpg"), { maxW: 512 }),
    plasterDiff: await toDataUrl(PLASTER_DIFF, { maxW: 768 }),
  };
}

// ------------------------------------------------------------------ 3. Episode 1 hand-painted rust & mildew weathering + Normal maps

const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Derives a crisp tangent-space normal map from an RGB buffer using luminance + optional height buffer.
 */
function buildNormalFromHeight(heightMap, w, h, strength) {
  const normalBuf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < h - 1 ? y + 1 : h - 1;
    for (let x = 0; x < w; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const gx = (heightMap[y * w + xm] - heightMap[y * w + xp]) * strength;
      const gy = (heightMap[yp * w + x] - heightMap[ym * w + x]) * strength;
      const inv = 1 / Math.hypot(gx, gy, 1);
      const i = (y * w + x) * 3;
      normalBuf[i] = clampByte((gx * inv * 0.5 + 0.5) * 255);
      normalBuf[i + 1] = clampByte((gy * inv * 0.5 + 0.5) * 255);
      normalBuf[i + 2] = clampByte((inv * 0.5 + 0.5) * 255);
    }
  }
  return normalBuf;
}

/**
 * Applies Episode 1's weathered 1990s rural Cambodian sheet-metal patina:
 *   - Genuine Poly Haven `rust_coarse_01` corrosion along edges, corners & pitted flakes
 *   - Poly Haven `rough_plaster_broken` chalky flaking paint erosion
 *   - Vertical monsoon black-green mildew & rain grime streaks dripping from top frame
 *   - Matching tangent-space normal map (`*_n.webp`) so peeled paint, brush ridges & rust catch lantern light
 */
async function weatherEp1FolkSign(cleanPngBuf, outBase, opts = {}) {
  const { edgeFrac = 0.085, rustScale = 0.95, seed = 101, mildew = 0.42 } = opts;
  const meta = await sharp(cleanPngBuf).metadata();
  const w = meta.width;
  const h = meta.height;
  const cleanRaw = await sharp(cleanPngBuf).removeAlpha().raw().toBuffer();

  const tile = Math.min(h, 512);
  const rustTile = await sharp(RUST_DIFF).resize(tile, tile).removeAlpha().raw().toBuffer();
  const grainTile = await sharp(PLASTER_DIFF).resize(tile, tile).removeAlpha().raw().toBuffer();

  // Precompute organic vertical monsoon drip columns
  const rng = makeRng(seed);
  const dripCol = new Float32Array(w);
  const dripLen = new Float32Array(w);
  for (let k = 0; k < Math.round(w * 0.045); k++) {
    const cx = Math.floor(rng() * w);
    const rad = Math.max(2, Math.floor(rng() * (w * 0.014)));
    const str = 0.25 + rng() * 0.75;
    const len = 0.14 + rng() * 0.55;
    for (let dx = -rad; dx <= rad; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= w) continue;
      const fall = 1 - Math.abs(dx) / (rad + 1);
      if (str * fall > dripCol[x]) {
        dripCol[x] = str * fall;
        dripLen[x] = len;
      }
    }
  }

  const weathered = Buffer.alloc(w * h * 3);
  const heightMap = new Float32Array(w * h);
  const minDim = Math.min(w, h);

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const ry = y % tile;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const rx = x % tile;
      const i = (y * w + x) * 3;
      const ti = (ry * tile + rx) * 3;
      const edgePx = Math.min(x, w - 1 - x, y, h - 1 - y);
      const edgeDist = edgePx / minDim;

      const rL = (rustTile[ti] * 0.3 + rustTile[ti + 1] * 0.59 + rustTile[ti + 2] * 0.11) / 255;
      const gL = (grainTile[ti] * 0.3 + grainTile[ti + 1] * 0.59 + grainTile[ti + 2] * 0.11) / 255;

      // Edge corrosion + interior rust flecks + chalky paint micro-wear
      const edgeChip = Math.max(0, 1 - edgeDist / edgeFrac) * (0.58 + 0.62 * (1 - rL));
      const pit = Math.max(0, (0.24 - rL) * 2.15);
      const rustAmt = Math.max(0, Math.min(0.84, (edgeChip * 0.76 + pit * 0.42) * rustScale));

      // Top/bottom damp grime + vertical monsoon mildew streaks
      const dripFactor =
        dripCol[x] > 0 && ny < dripLen[x]
          ? dripCol[x] * Math.pow(1 - ny / dripLen[x], 1.35) * mildew
          : 0;
      const grime =
        0.86 +
        0.14 * gL -
        Math.max(0, 0.16 - ny) * 0.44 -
        Math.max(0, ny - 0.85) * 0.52 -
        dripFactor * 0.56;

      // Subtle chalky sun-fade on high grain
      const chalk = Math.max(0, gL - 0.62) * 0.24;
      const cr = cleanRaw[i] * grime + (212 - cleanRaw[i]) * chalk;
      const cg = cleanRaw[i + 1] * grime + (204 - cleanRaw[i + 1]) * chalk;
      const cb = cleanRaw[i + 2] * grime + (186 - cleanRaw[i + 2]) * chalk;

      // Deep dark-rust iron substrate
      const rr = rustTile[ti] * 0.72 + 22;
      const rg = rustTile[ti + 1] * 0.48 + 10;
      const rb = rustTile[ti + 2] * 0.34 + 6;

      // Slight greenish-black mildew tint in drip streaks
      const mTintR = 1 - dripFactor * 0.18;
      const mTintG = 1 - dripFactor * 0.12;
      const mTintB = 1 - dripFactor * 0.22;

      weathered[i] = clampByte((cr * (1 - rustAmt) + rr * rustAmt) * mTintR);
      weathered[i + 1] = clampByte((cg * (1 - rustAmt) + rg * rustAmt) * mTintG);
      weathered[i + 2] = clampByte((cb * (1 - rustAmt) + rb * rustAmt) * mTintB);

      // Height: slightly wavy hammered sheet metal + paint texture + recessed rust pits
      const wave = 0.045 * Math.sin(nx * Math.PI * 5.0 + ny * 2.2) + (gL - 0.5) * 0.14;
      const rim = edgePx >= 6 && edgePx <= 14 ? 0.18 : 0.0;
      heightMap[y * w + x] = 0.5 + wave + rim - rustAmt * 0.36;
    }
  }

  const normalBuf = buildNormalFromHeight(heightMap, w, h, 2.6);
  const bcInfo = await sharp(weathered, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 88, smartSubsample: true })
    .toFile(`${outBase}_bc.webp`);
  const nInfo = await sharp(normalBuf, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 90, smartSubsample: true })
    .toFile(`${outBase}_n.webp`);
  console.log(
    `✔ ${path.relative(ROOT, `${outBase}_bc.webp`)} (${bcInfo.width}x${bcInfo.height}, ${Math.round(bcInfo.size / 1024)} KB) + _n (${Math.round(nInfo.size / 1024)} KB)`,
  );
}

/**
 * Builds high-res 2K albedo + deeply sculpted tangent-space normal map from a realistic
 * scary Old Temple artwork image (mural or Kala relief).
 */
async function bakeTempleImagePair(
  srcPath,
  outBase,
  targetW,
  targetH,
  normalStrength,
  tint = null,
) {
  let pipe = sharp(srcPath).resize(targetW, targetH, { fit: "cover" });
  if (tint) pipe = pipe.modulate(tint);
  const raw = await pipe.removeAlpha().raw().toBuffer();

  // Multi-scale luminance heightfield for rich rock/plaster/brick normal relief
  const lum = new Float32Array(targetW * targetH);
  for (let i = 0, p = 0; p < lum.length; p++, i += 3) {
    lum[p] = (raw[i] * 0.299 + raw[i + 1] * 0.587 + raw[i + 2] * 0.114) / 255;
  }
  const normalBuf = buildNormalFromHeight(lum, targetW, targetH, normalStrength);

  const bcInfo = await sharp(raw, { raw: { width: targetW, height: targetH, channels: 3 } })
    .webp({ quality: 90, smartSubsample: true })
    .toFile(`${outBase}_bc.webp`);
  const nInfo = await sharp(normalBuf, { raw: { width: targetW, height: targetH, channels: 3 } })
    .webp({ quality: 90, smartSubsample: true })
    .toFile(`${outBase}_n.webp`);
  console.log(
    `✔ ${path.relative(ROOT, `${outBase}_bc.webp`)} (${bcInfo.width}x${bcInfo.height}, ${Math.round(bcInfo.size / 1024)} KB) + _n (${Math.round(nInfo.size / 1024)} KB)`,
  );
}

// ------------------------------------------------------------------ 4. Headless Chrome Folk-Sign & Temple Door/Yantra Baker

const BAKER_SCRIPT = `
function loadImg(src) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

function mkCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function rngOf(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawFitted(g, img, x, y, w, h, mode = "cover") {
  if (!img) return;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  const ir = img.width / img.height;
  const br = w / h;
  let dw = w, dh = h, dx = x, dy = y;
  if ((mode === "cover" && ir > br) || (mode === "contain" && ir < br)) {
    dh = h; dw = h * ir; dx = x + (w - dw) / 2;
  } else {
    dw = w; dh = w / ir; dy = y + (h - dh) / 2;
  }
  g.drawImage(img, dx, dy, dw, dh);
  g.restore();
}

function drawFeatheredArt(g, img, x, y, w, h, feather = 0.14) {
  if (!img) return;
  const rw = Math.round(w), rh = Math.round(h);
  const off = mkCanvas(rw, rh);
  const og = off.getContext("2d");
  drawFitted(og, img, 0, 0, rw, rh, "contain");
  // Build ONE smooth feathered alpha mask (horizontal mask * vertical mask) so destination-in keeps the art cleanly!
  const fw = Math.max(12, Math.round(rw * feather));
  const fh = Math.max(12, Math.round(rh * feather));
  const mx = mkCanvas(rw, rh), mxg = mx.getContext("2d");
  const gx = mxg.createLinearGradient(0, 0, rw, 0);
  gx.addColorStop(0, "rgba(0,0,0,0)");
  gx.addColorStop(fw / rw, "rgba(0,0,0,1)");
  gx.addColorStop(1 - fw / rw, "rgba(0,0,0,1)");
  gx.addColorStop(1, "rgba(0,0,0,0)");
  mxg.fillStyle = gx; mxg.fillRect(0, 0, rw, rh);
  mxg.globalCompositeOperation = "destination-in";
  const gy = mxg.createLinearGradient(0, 0, 0, rh);
  gy.addColorStop(0, "rgba(0,0,0,0)");
  gy.addColorStop(fh / rh, "rgba(0,0,0,1)");
  gy.addColorStop(1 - fh / rh, "rgba(0,0,0,1)");
  gy.addColorStop(1, "rgba(0,0,0,0)");
  mxg.fillStyle = gy; mxg.fillRect(0, 0, rw, rh);
  og.globalCompositeOperation = "destination-in";
  og.drawImage(mx, 0, 0);
  g.drawImage(off, x, y, w, h);
}

/**
 * Renders a folk-art drawing callback through a subtle painterly gouache/weathered-enamel filter:
 * soft watercolor halo behind it, slightly faded desaturated pigment, and textured chalky paint grain
 * multiplied over the strokes so nothing reads as crisp flat digital vector art!
 */
function drawPainterlyMotif(g, w, h, tinImg, haloColor, drawFn) {
  const off = mkCanvas(w, h);
  const og = off.getContext("2d");
  // Soft hand-brushed chalky sky/tint wash behind illustration (like Episode 1's folk boards!)
  const hg = og.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.48);
  hg.addColorStop(0, haloColor);
  hg.addColorStop(1, "rgba(0,0,0,0)");
  og.fillStyle = hg;
  og.fillRect(0, 0, w, h);
  drawFn(og);
  // Multiply real weathered tin grain through the illustration so every fill has tactile brush/enamel texture
  if (tinImg) {
    og.save();
    og.globalCompositeOperation = "source-atop";
    og.globalAlpha = 0.34;
    og.drawImage(tinImg, 0, 0, w, h);
    og.restore();
  }
  g.save();
  g.globalAlpha = 0.88;
  g.drawImage(off, 0, 0);
  g.restore();
}

/**
 * Builds an authentic Episode 1-style 1990s rural Cambodian painted sheet-metal signboard ground:
 * seamless weathered painted tin base (cross-faded, zero mirror seams!), uneven sun-bleached wash,
 * hand-painted double border stripes, corner rust bolts & vertical brush marks.
 */
function ep1FolkTinBase(g, w, h, tinImg, washHex, borderOuter, borderInner, seed) {
  const rand = rngOf(seed);
  if (tinImg) {
    // Stretch gently & cross-fade two offset passes so there is ZERO vertical mirror seam
    g.drawImage(tinImg, 0, 0, w, h);
    g.save();
    g.globalAlpha = 0.42;
    g.translate(w, h);
    g.scale(-1, -1);
    g.drawImage(tinImg, 0, 0, w, h);
    g.restore();
  } else {
    g.fillStyle = "#dfd7c2";
    g.fillRect(0, 0, w, h);
  }
  // 2. Uneven hand-brushed pigment wash (chalky faded sky-blue / warm ochre-cream / pale sage-mint)
  g.save();
  g.globalCompositeOperation = "multiply";
  g.fillStyle = washHex;
  g.fillRect(0, 0, w, h);
  g.restore();

  // 3. Subtle horizontal & vertical hand-roller / wide-brush paint streaks
  for (let k = 0; k < 55; k++) {
    const bx = rand() * w;
    const by = rand() * h;
    const bw = 60 + rand() * 340;
    const bh = 8 + rand() * 34;
    g.fillStyle = rand() < 0.5 ? "rgba(250,245,230,0.08)" : "rgba(70,62,48,0.06)";
    g.fillRect(bx, by, bw, bh);
  }

  // 4. Hand-painted weathered double border (slightly irregular like real 1990s Cambodian signboards)
  const pad = Math.round(Math.min(w, h) * 0.036);
  const pad2 = pad + Math.round(Math.min(w, h) * 0.028);
  const drawWobblyRect = (p, color, lw) => {
    g.save();
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.lineJoin = "round";
    g.beginPath();
    const segs = 16;
    const pts = [];
    for (let i = 0; i <= segs; i++) pts.push([p + (w - p * 2) * (i / segs), p + (rand() - 0.5) * 3.5]);
    for (let i = 1; i <= segs; i++) pts.push([w - p + (rand() - 0.5) * 3.5, p + (h - p * 2) * (i / segs)]);
    for (let i = 1; i <= segs; i++) pts.push([w - p - (w - p * 2) * (i / segs), h - p + (rand() - 0.5) * 3.5]);
    for (let i = 1; i <= segs; i++) pts.push([p + (rand() - 0.5) * 3.5, h - p - (h - p * 2) * (i / segs)]);
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    g.stroke();
    g.restore();
  };
  drawWobblyRect(pad, borderOuter, Math.max(6, Math.round(Math.min(w, h) * 0.017)));
  drawWobblyRect(pad2, borderInner, Math.max(3, Math.round(Math.min(w, h) * 0.007)));

  // 5. Rusty nail holes & vertical rust bleed marks along top & bottom edges (Episode 1 hallmark!)
  const nCols = w / h > 2.2 ? 5 : 3;
  const mx = Math.round(Math.min(w, h) * 0.048);
  for (let k = 0; k < nCols; k++) {
    const nx = mx + (w - mx * 2) * (k / Math.max(1, nCols - 1));
    for (const [ny, dripDir] of [[mx * 0.65, 1], [h - mx * 0.65, -0.35]]) {
      const dripH = (55 + rand() * 145) * (dripDir > 0 ? 1 : 0.35);
      const gr = g.createLinearGradient(nx, ny, nx, ny + dripH * Math.sign(dripDir));
      gr.addColorStop(0, "rgba(104,46,16,0.72)");
      gr.addColorStop(0.5, "rgba(116,58,22,0.34)");
      gr.addColorStop(1, "rgba(116,58,22,0)");
      g.fillStyle = gr;
      g.fillRect(nx - 10, dripDir > 0 ? ny : ny - dripH, 20, dripH);
      g.fillStyle = "rgba(54,26,11,0.88)";
      g.beginPath(); g.arc(nx, ny, 7.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#160a05";
      g.beginPath(); g.arc(nx, ny, 3.6, 0, Math.PI * 2); g.fill();
    }
  }
}

/**
 * Hand-painted 1990s Khmer sign-painter text: thick dark/cream offset drop shadow, subtle outline,
 * chalky aged sign enamel fill, plus subtle horizontal brush wear streaks across the letters!
 */
function paintKhmerSignText(g, text, x, y, size, font, fillHex, shadowHex, outlineHex, maxW, align = "center") {
  g.save();
  g.textAlign = align;
  g.textBaseline = "middle";
  g.font = \`\${size}px "\${font}", "Khmer Sangam MN", sans-serif\`;
  g.lineJoin = "round";
  // Chunky 1990s Cambodian sign-painter 3D offset drop shadow
  if (shadowHex) {
    g.fillStyle = shadowHex;
    const off = Math.max(3, Math.round(size * 0.055));
    g.fillText(text, x + off, y + off, maxW);
  }
  if (outlineHex) {
    g.strokeStyle = outlineHex;
    g.lineWidth = Math.max(4, Math.round(size * 0.07));
    g.strokeText(text, x, y, maxW);
  }
  g.fillStyle = fillHex;
  g.fillText(text, x, y, maxW);
  g.restore();
}

/** Applies fine paint-wear scratches, chalky sun-fading & top monsoon stain OVER finished paint (zero cartoon ovals!). */
function distressOverPaint(g, w, h, seed) {
  const rand = rngOf(seed);
  // Fine horizontal/diagonal abrasion scratches & weathered brush streaks breaking up crisp font edges
  for (let k = 0; k < 120; k++) {
    const x = rand() * w, y = rand() * h;
    g.strokeStyle = rand() < 0.65 ? "rgba(228,220,200,0.28)" : "rgba(74,52,28,0.22)";
    g.lineWidth = 0.8 + rand() * 2.0;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 140, y + (rand() - 0.5) * 24);
    g.stroke();
  }
  // Subtle patchy chalky paint wash over lettering
  for (let k = 0; k < 24; k++) {
    const x = rand() * w, y = rand() * h, r = 28 + rand() * 110;
    const gr = g.createRadialGradient(x, y, 4, x, y, r);
    gr.addColorStop(0, rand() < 0.55 ? "rgba(224,216,196,0.16)" : "rgba(62,48,30,0.14)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const topStain = g.createLinearGradient(0, 0, 0, h * 0.22);
  topStain.addColorStop(0, "rgba(38,30,18,0.34)");
  topStain.addColorStop(1, "rgba(38,30,18,0)");
  g.fillStyle = topStain;
  g.fillRect(0, 0, w, h * 0.22);
}

// ------------------------------------------------------------------ 1990s Cambodian Folk-Art Illustrations
// Bold hand-brushed contours, shaded gouache fills, zero sterile vector gloss!

function paintIncenseFolkCluster(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  const ink = "#4b3828";

  // 1. Painterly curling incense smoke plumes behind the censer
  g.save();
  for (let k = 0; k < 4; k++) {
    const ox = -24 + k * 17;
    g.strokeStyle = k % 2 === 0 ? "rgba(110,126,138,0.42)" : "rgba(235,232,222,0.55)";
    g.lineWidth = 10 - k;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(ox, -42);
    g.bezierCurveTo(ox - 24, -90, ox + 28, -125, ox - 10, -172);
    g.stroke();
  }
  g.restore();

  // 2. Tall golden beeswax temple pillar candles (ទៀនក្រមួនឃ្មុំ) standing behind left & right
  const drawCandle = (x, y, rw, ch, colA, colB, flame) => {
    const gr = g.createLinearGradient(x - rw, y, x + rw, y);
    gr.addColorStop(0, colA); gr.addColorStop(0.42, colB); gr.addColorStop(1, "#8d5c16");
    g.fillStyle = gr;
    g.strokeStyle = ink; g.lineWidth = 3.2;
    g.beginPath();
    g.roundRect(x - rw, y - ch, rw * 2, ch, 5);
    g.fill(); g.stroke();
    // Dripping beeswax teardrops
    g.fillStyle = colB;
    g.beginPath();
    g.moveTo(x - rw + 3, y - ch + 4);
    g.quadraticCurveTo(x - rw + 8, y - ch + 38, x - rw + 14, y - ch + 18);
    g.quadraticCurveTo(x + 2, y - ch + 46, x + 10, y - ch + 12);
    g.fill();
    if (flame) {
      // Hand-painted folk flame halo
      const fg = g.createRadialGradient(x, y - ch - 20, 3, x, y - ch - 20, 34);
      fg.addColorStop(0, "rgba(255,235,140,0.85)");
      fg.addColorStop(0.55, "rgba(220,115,32,0.35)");
      fg.addColorStop(1, "rgba(220,115,32,0)");
      g.fillStyle = fg;
      g.beginPath(); g.arc(x, y - ch - 20, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#d95b1e";
      g.strokeStyle = ink; g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(x, y - ch - 42);
      g.quadraticCurveTo(x + 14, y - ch - 16, x, y - ch - 2);
      g.quadraticCurveTo(x - 14, y - ch - 16, x, y - ch - 42);
      g.fill(); g.stroke();
      g.fillStyle = "#f7e07e";
      g.beginPath();
      g.moveTo(x, y - ch - 28);
      g.quadraticCurveTo(x + 6, y - ch - 14, x, y - ch - 6);
      g.quadraticCurveTo(x - 6, y - ch - 14, x, y - ch - 28);
      g.fill();
    }
  };
  drawCandle(-76, 128, 20, 178, "#b77e1d", "#e4b84b", true);
  drawCandle(78, 128, 17, 146, "#8c221a", "#c94332", true);
  drawCandle(-108, 128, 14, 118, "#b77e1d", "#ddb148", false);

  // 3. Fanned sandalwood incense sticks sticking from brass lotus burner
  for (let i = -4; i <= 4; i++) {
    const ang = i * 0.095;
    g.save();
    g.translate(0, 14);
    g.rotate(ang);
    g.strokeStyle = "#9d2219"; g.lineWidth = 4.2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -32); g.stroke();
    g.strokeStyle = "#7a5330"; g.lineWidth = 4.4;
    g.beginPath(); g.moveTo(0, -30); g.lineTo(0, -108); g.stroke();
    // Glowing ash ember tip
    g.fillStyle = "#d8481c";
    g.beginPath(); g.arc(0, -110, 4.2, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // 4. Sculpted brass Khmer lotus incense censer (ជើងធូបស្ពាន់)
  const bg = g.createLinearGradient(-64, 20, 64, 110);
  bg.addColorStop(0, "#8f651d"); bg.addColorStop(0.35, "#dbb252"); bg.addColorStop(0.75, "#9c6d20"); bg.addColorStop(1, "#5c3c0e");
  g.fillStyle = bg; g.strokeStyle = ink; g.lineWidth = 3.6;
  // Pedestal foot
  g.beginPath();
  g.moveTo(-42, 126); g.lineTo(-24, 96); g.lineTo(24, 96); g.lineTo(42, 126); g.closePath();
  g.fill(); g.stroke();
  // Round lotus belly + rolled rim
  g.beginPath();
  g.moveTo(-58, 22);
  g.quadraticCurveTo(-68, 86, -24, 98);
  g.lineTo(24, 98);
  g.quadraticCurveTo(68, 86, 58, 22);
  g.closePath();
  g.fill(); g.stroke();
  // Rolled brass lip & embossed Khmer petal scallops
  g.beginPath(); g.roundRect(-64, 10, 128, 16, 6); g.fill(); g.stroke();
  g.strokeStyle = "#4d320d"; g.lineWidth = 2.4;
  for (let p = -2; p <= 2; p++) {
    g.beginPath();
    g.arc(p * 20, 62, 11, 0, Math.PI);
    g.stroke();
  }

  // 5. Tied horizontal bundle of sandalwood incense sticks in foreground (bound with red band!)
  g.save();
  g.translate(10, 126);
  g.rotate(-0.08);
  g.fillStyle = "#8a5a32"; g.strokeStyle = ink; g.lineWidth = 3;
  g.beginPath(); g.roundRect(-92, -16, 178, 30, 10); g.fill(); g.stroke();
  // Red dipped bamboo bottoms on left
  g.fillStyle = "#b0261d";
  g.fillRect(-90, -14, 38, 26);
  // Striated individual sticks
  g.strokeStyle = "rgba(44,24,12,0.55)"; g.lineWidth = 1.8;
  for (let k = -10; k <= 10; k += 5) {
    g.beginPath(); g.moveTo(-88, k); g.lineTo(82, k); g.stroke();
  }
  // Crimson paper wrapper belly band with gold trim
  g.fillStyle = "#a61e18"; g.strokeStyle = ink; g.lineWidth = 2.6;
  g.fillRect(-16, -18, 42, 34); g.strokeRect(-16, -18, 42, 34);
  g.strokeStyle = "#e0bc5c"; g.lineWidth = 2.4;
  g.strokeRect(-11, -13, 32, 24);
  g.restore();

  g.restore();
}

function paintSpiralCoilAndJossFolk(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  const ink = "#4b3828";

  // 1. Hanging giant spiral Cambodian temple incense coil (ធូបវិល)
  g.strokeStyle = "#9f1f18"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, -165); g.lineTo(0, -108); g.stroke();
  for (let r = 5; r >= 0; r--) {
    const rx = 24 + r * 17;
    const ry = 10 + r * 5.2;
    const y = -108 + r * 20;
    g.strokeStyle = ink; g.lineWidth = 13;
    g.beginPath(); g.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = r % 2 === 0 ? "#85522a" : "#9c6334"; g.lineWidth = 8.5;
    g.beginPath(); g.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "rgba(225,184,120,0.35)"; g.lineWidth = 2.2;
    g.beginPath(); g.ellipse(0, y - 2, rx - 1, ry - 1, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  }
  // Red blessing paper slip hanging beneath the coil center
  g.strokeStyle = "#9f1f18"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -4); g.lineTo(0, 38); g.stroke();
  g.fillStyle = "#b4271e"; g.strokeStyle = ink; g.lineWidth = 2.8;
  g.fillRect(-19, 32, 38, 66); g.strokeRect(-19, 32, 38, 66);
  g.strokeStyle = "#e3c062"; g.lineWidth = 2.4;
  g.strokeRect(-13, 38, 26, 54);
  // Gold diamond charm motif inside red tag
  g.fillStyle = "#e3c062";
  g.beginPath(); g.moveTo(0, 48); g.lineTo(9, 65); g.lineTo(0, 82); g.lineTo(-9, 65); g.closePath(); g.fill();

  // 2. Stacked gold & silver joss paper bundles below right
  const drawJoss = (x, y, foil) => {
    g.fillStyle = "#c8b482"; g.strokeStyle = ink; g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(x - 54, y + 10); g.lineTo(x + 48, y + 10); g.lineTo(x + 62, y - 16); g.lineTo(x - 40, y - 16); g.closePath();
    g.fill(); g.stroke();
    g.fillStyle = "#a38d5e";
    g.fillRect(x - 54, y + 10, 102, 28); g.strokeRect(x - 54, y + 10, 102, 28);
    // Foil square glued on top
    g.fillStyle = foil;
    g.beginPath();
    g.moveTo(x - 24, y + 4); g.lineTo(x + 22, y + 4); g.lineTo(x + 30, y - 11); g.lineTo(x - 16, y - 11); g.closePath();
    g.fill(); g.stroke();
    // Red string tie
    g.strokeStyle = "#a62018"; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x - 2, y - 16); g.lineTo(x - 2, y + 38); g.stroke();
  };
  drawJoss(-34, 118, "#d4a638");
  drawJoss(38, 128, "#b7bab8");

  g.restore();
}

function paintBaiseyAndLotusFolk(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  const ink = "#4a3c2a";

  // 1. Hand-painted Khmer pink lotus buds & broad green leaves behind left
  const drawLotusBud = (x, y, ang, sc) => {
    g.save();
    g.translate(x, y); g.rotate(ang); g.scale(sc, sc);
    g.strokeStyle = "#2d4c24"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, 26); g.quadraticCurveTo(8, 72, 2, 130); g.stroke();
    // Outer green calyx + layered pink petals
    for (const [a, c1, c2] of [[-0.42, "#b5495e", "#df8a96"], [0.42, "#b5495e", "#df8a96"], [-0.22, "#c85b6f", "#eab0b8"], [0.22, "#c85b6f", "#eab0b8"], [0, "#d2667a", "#f2ccd0"]]) {
      g.save(); g.rotate(a);
      const pg = g.createLinearGradient(0, -48, 0, 24);
      pg.addColorStop(0, c1); pg.addColorStop(0.6, c2); pg.addColorStop(1, "#e8d8b6");
      g.fillStyle = pg; g.strokeStyle = ink; g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, 24);
      g.quadraticCurveTo(22, -6, 0, -48);
      g.quadraticCurveTo(-22, -6, 0, 24);
      g.fill(); g.stroke();
      g.restore();
    }
    g.restore();
  };
  drawLotusBud(-88, 12, -0.34, 0.92);
  drawLotusBud(-58, -22, -0.14, 0.85);
  drawLotusBud(82, 24, 0.34, 0.88);

  // 2. Brass Khmer pedestal tray (ជើងពាន)
  const bg = g.createLinearGradient(-72, 82, 72, 145);
  bg.addColorStop(0, "#8f651d"); bg.addColorStop(0.42, "#dfc060"); bg.addColorStop(1, "#624112");
  g.fillStyle = bg; g.strokeStyle = ink; g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(-48, 140); g.quadraticCurveTo(-22, 124, -18, 96);
  g.lineTo(18, 96); g.quadraticCurveTo(22, 124, 48, 140); g.closePath();
  g.fill(); g.stroke();
  g.beginPath();
  g.moveTo(-76, 76); g.quadraticCurveTo(-56, 102, 0, 102); g.quadraticCurveTo(56, 102, 76, 76);
  g.closePath();
  g.fill(); g.stroke();

  // 3. Tiered folded banana-leaf Khmer Baisey / Slathor cone (បាយសីស្លាធម៌)
  const tiers = [
    { y: 74, w: 66, h: 36 },
    { y: 42, w: 54, h: 36 },
    { y: 10, w: 42, h: 36 },
    { y: -22, w: 30, h: 34 },
    { y: -52, w: 20, h: 32 },
  ];
  for (const t of tiers) {
    // Central green banana-leaf trunk
    const lg = g.createLinearGradient(-t.w, t.y, t.w, t.y);
    lg.addColorStop(0, "#1d4218"); lg.addColorStop(0.45, "#4d7c32"); lg.addColorStop(1, "#1a3815");
    g.fillStyle = lg; g.strokeStyle = ink; g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(-t.w * 0.72, t.y); g.lineTo(0, t.y - t.h * 1.15); g.lineTo(t.w * 0.72, t.y); g.closePath();
    g.fill(); g.stroke();
    // Pointed folded banana-leaf "fingers" flaring outward + golden marigold flower tips!
    for (const sgn of [-1, 1]) {
      g.fillStyle = "#3c6b28";
      g.beginPath();
      g.moveTo(sgn * t.w * 0.48, t.y);
      g.quadraticCurveTo(sgn * t.w * 1.05, t.y - t.h * 0.35, sgn * t.w * 0.96, t.y - t.h * 0.95);
      g.quadraticCurveTo(sgn * t.w * 0.65, t.y - t.h * 0.55, sgn * t.w * 0.35, t.y - t.h * 0.2);
      g.closePath();
      g.fill(); g.stroke();
      // Marigold blossom pinned at each tip
      g.fillStyle = "#df8a14"; g.strokeStyle = ink; g.lineWidth = 2;
      g.beginPath(); g.arc(sgn * t.w * 0.96, t.y - t.h * 0.95, 9, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // White jasmine collar ring
    g.fillStyle = "#eae4cf"; g.strokeStyle = ink; g.lineWidth = 1.6;
    for (let j = -3; j <= 3; j++) {
      g.beginPath(); g.arc(j * (t.w * 0.2), t.y - 2, 4.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
  }
  // Slender white jasmine spire crowning the Baisey
  g.fillStyle = "#f0ebd8"; g.strokeStyle = ink; g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(-10, -76); g.lineTo(0, -142); g.lineTo(10, -76); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = "#df8a14";
  g.beginPath(); g.arc(0, -142, 8.5, 0, Math.PI * 2); g.fill(); g.stroke();

  g.restore();
}

function paintMonkOfferingsFolk(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  const ink = "#4a3826";

  // 1. Yellow Cambodian monk offering bucket (ធុងទានព្រះសង្ឃ) packed with robe & bottle
  // Folded saffron cloth & bottle peeking out top
  g.fillStyle = "#c96814"; g.strokeStyle = ink; g.lineWidth = 2.8;
  g.beginPath(); g.roundRect(-22, -62, 68, 50, 12); g.fill(); g.stroke();
  g.fillStyle = "#346ea0";
  g.beginPath(); g.roundRect(-52, -74, 26, 66, 6); g.fill(); g.stroke();
  g.fillStyle = "#d8e4ec"; g.fillRect(-50, -48, 22, 20);
  // Yellow bucket body
  const yg = g.createLinearGradient(-64, 0, 64, 0);
  yg.addColorStop(0, "#b87a10"); yg.addColorStop(0.38, "#e8b62b"); yg.addColorStop(1, "#8d580a");
  g.fillStyle = yg; g.strokeStyle = ink; g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(-66, -18); g.lineTo(66, -18); g.lineTo(52, 118); g.lineTo(-52, 118); g.closePath();
  g.fill(); g.stroke();
  g.beginPath(); g.roundRect(-72, -26, 144, 15, 6); g.fill(); g.stroke();

  // 2. Neatly folded saffron monk robe stack (ស្បង់ចីពរ) on left foreground
  for (let k = 0; k < 3; k++) {
    const ry = 104 - k * 24;
    const rg = g.createLinearGradient(-118, ry, -24, ry);
    rg.addColorStop(0, "#9c460e"); rg.addColorStop(0.5, "#d87a1c"); rg.addColorStop(1, "#85380a");
    g.fillStyle = rg; g.strokeStyle = ink; g.lineWidth = 2.8;
    g.beginPath(); g.roundRect(-116 + k * 3, ry, 92, 24, 7); g.fill(); g.stroke();
  }
  // Gold silk tie ribbon
  g.fillStyle = "#dfc15a"; g.strokeStyle = ink; g.lineWidth = 2.2;
  g.fillRect(-76, 54, 14, 74); g.strokeRect(-76, 54, 14, 74);

  // 3. Monk's black lacquered alms bowl (បាត្រ) on brass stand on right foreground
  g.fillStyle = "#b88a2c"; g.strokeStyle = ink; g.lineWidth = 2.8;
  g.beginPath(); g.ellipse(62, 122, 42, 12, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  const ag = g.createRadialGradient(48, 72, 8, 62, 86, 54);
  ag.addColorStop(0, "#4b4a48"); ag.addColorStop(0.5, "#1f1e1d"); ag.addColorStop(1, "#0d0c0b");
  g.fillStyle = ag; g.strokeStyle = ink; g.lineWidth = 3.2;
  g.beginPath(); g.arc(62, 84, 44, 0, Math.PI * 2); g.fill(); g.stroke();
  // Lid rim band
  g.strokeStyle = "#caa248"; g.lineWidth = 3.2;
  g.beginPath(); g.ellipse(62, 66, 42, 11, 0, 0, Math.PI); g.stroke();

  // 4. Draped golden marigold garland hanging over bucket front
  for (let k = 0; k < 9; k++) {
    const t = k / 8;
    const gx = -54 + t * 108;
    const gy = -12 + Math.sin(t * Math.PI) * 44;
    g.fillStyle = k % 3 === 0 ? "#ebe6d4" : "#e38c14";
    g.strokeStyle = ink; g.lineWidth = 2;
    g.beginPath(); g.arc(gx, gy, k % 3 === 0 ? 7.5 : 10.5, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  g.restore();
}

function pngOf(c) {
  return c.toDataURL("image/png").split(",")[1];
}

async function bake(A) {
  await Promise.all([
    document.fonts.load('96px "Koulen"'),
    document.fonts.load('44px "Preah Vihear"'),
    document.fonts.load('700 64px "Big Shoulders Display"'),
  ]);
  const imgs = {};
  for (const [k, v] of Object.entries(A)) imgs[k] = await loadImg(v);
  const out = {};

  // =================================================== 1. SOK HENG KHMER COFFIN SHOP (Episode 1 Folk Tin)
  {
    // A. Main overhead fascia banner (built directly on our genuine hand-painted shop_art_coffin.jpg!)
    const w = 2048, h = 560;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#ede6d6", "#2c4c6b", "#9a2a24", 1101);
    drawFeatheredArt(g, imgs.coffinLeft, 48, 34, 480, h - 68, 0.14);
    drawFeatheredArt(g, imgs.coffinRight, w - 505, 30, 455, h - 60, 0.14);

    paintKhmerSignText(g, "ហាងលក់មឈូស", w * 0.5, 134, 128, "Koulen", "#a6241c", "#221814", "#f0e8d2", 980);
    paintKhmerSignText(g, "សុខ ហេង", w * 0.5, 256, 98, "Koulen", "#1d3d68", "#e8dfc6", "#f2ecda", 900);
    paintKhmerSignText(g, "មឈូសឈើប្រណីត · មឈូសក្បាច់ខ្មែរ · ក្រណាត់ស · ទង់ក្រពើ · កោដ្ឋ", w * 0.5, 366, 36, "Preah Vihear", "#25201a", null, "#ede4cc", 1000);
    paintKhmerSignText(g, "សេវាកម្មបុណ្យសពខ្មែរ ២៤ ម៉ោង  ·  Tel. 012 847 392", w * 0.5, 452, 40, "Koulen", "#8c221b", "#e8dfc6", null, 980);
    distressOverPaint(g, w, h, 1102);
    out.banner_coffin_shop = pngOf(c);
  }

  {
    // B. Protruding roadside hanging bracket board (Episode 1 folk style: bold text left, feathered coffin art right)
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#e6e8e2", "#264766", "#9a2a24", 1103);
    drawFeatheredArt(g, imgs.coffinLeft, 470, 155, 500, 500, 0.16);
    paintKhmerSignText(g, "លក់មឈូស សុខ ហេង", w * 0.5, 108, 76, "Koulen", "#a2221a", "#261a14", "#efe8d4", 900);
    const items = [
      "• មឈូសឈើបេង ឈើធ្នង់",
      "• មឈូសប្រាក់មាស ខ្មែរ",
      "• ក្រណាត់ស ទង់ក្រពើ",
      "• កោដ្ឋចេតិយ កម្រងផ្កា",
      "• បើក ២៤ ម៉ោង",
    ];
    items.forEach((line, i) => {
      paintKhmerSignText(g, line, 74, 242 + i * 76, 36, "Preah Vihear", i === 4 ? "#9e221a" : "#1d385c", null, "#ede5cf", 440, "left");
    });
    paintKhmerSignText(g, "Tel. 012 847 392 / 097 441 8209", w * 0.5, 676, 40, "Koulen", "#1f3a5e", "#e8dfc8", null, 880);
    distressOverPaint(g, w, h, 1104);
    out.board_coffin_services = pngOf(c);
  }

  {
    // C. Front flank framed wall poster (brand-new 1990s Khmer Meru cremation pavilion & mossy stupa painting!)
    const w = 768, h = 1024;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#dfe5e4", "#244462", "#9e2a22", 1105);
    if (imgs.coffinPosterArt) {
      g.save();
      g.globalAlpha = 0.88;
      drawFitted(g, imgs.coffinPosterArt, 82, 232, 604, 578, "cover");
      g.restore();
      // Subtle weathered tin grain over painting so it blends into the aged sheet-metal poster
      if (imgs.tinCenter) {
        g.save();
        g.globalAlpha = 0.22;
        g.globalCompositeOperation = "multiply";
        g.drawImage(imgs.tinCenter, 82, 232, 604, 578);
        g.restore();
      }
      g.strokeStyle = "#244462"; g.lineWidth = 6;
      g.strokeRect(82, 232, 604, 578);
      g.strokeStyle = "#9e2a22"; g.lineWidth = 2.5;
      g.strokeRect(90, 240, 588, 562);
    }
    paintKhmerSignText(g, "សេវាកម្មបុណ្យសពខ្មែរ", w * 0.5, 108, 64, "Koulen", "#9e221b", "#201713", "#f0e8d4", 660);
    paintKhmerSignText(g, "សុខ ហេង · មឈូសឈើប្រណីត ២៤ ម៉ោង", w * 0.5, 190, 34, "Preah Vihear", "#1d3d68", null, "#efe8d4", 640);
    paintKhmerSignText(g, "ដឹកជញ្ជូនដល់ទីកន្លែង · ក្រណាត់ស · កោដ្ឋ", w * 0.5, 862, 36, "Preah Vihear", "#241f18", null, "#ede4ce", 640);
    paintKhmerSignText(g, "012 847 392", w * 0.5, 932, 54, "Koulen", "#9e221b", "#e8dfc8", null, 600);
    distressOverPaint(g, w, h, 1106);
    out.poster_coffin_wall = pngOf(c);
  }

  // =================================================== 2. CHHEANG LY INCENSE & CANDLE SHOP (Episode 1 Folk Tin)
  {
    // A. Main overhead fascia banner (warm sun-faded ochre/cream 90s Cambodian sign tin!)
    const w = 2048, h = 560;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#f2e2b8", "#8f2219", "#244672", 2201);
    drawPainterlyMotif(g, w, h, imgs.tinCenter, "rgba(182,196,204,0.38)", (og) => {
      paintIncenseFolkCluster(og, 268, 294, 1.38);
      paintSpiralCoilAndJossFolk(og, w - 262, 286, 1.36);
    });

    paintKhmerSignText(g, "ហាងលក់ធូប ទៀន", w * 0.5, 134, 128, "Koulen", "#a82118", "#261812", "#f6ebd0", 980);
    paintKhmerSignText(g, "ឈាង លី", w * 0.5, 256, 102, "Koulen", "#1a3c6e", "#f0e3c4", "#f5ebd2", 860);
    paintKhmerSignText(g, "ធូបក្រអូប · ធូបវិល · ទៀនក្រមួនឃ្មុំ · ក្រដាសសែន · ប្រេងកាត", w * 0.5, 366, 36, "Preah Vihear", "#261d14", null, "#f2e6c8", 1000);
    paintKhmerSignText(g, "លក់ដុំ និង រាយ  ·  Tel. 016 723 510 / 088 912 3044", w * 0.5, 452, 40, "Koulen", "#1f5a30", "#f2e6c8", null, 980);
    distressOverPaint(g, w, h, 2202);
    out.banner_incense_shop = pngOf(c);
  }

  {
    // B. Hanging roadside bracket board
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#f0dfae", "#8f2219", "#22446e", 2203);
    drawPainterlyMotif(g, w, h, imgs.tinCenter, "rgba(196,178,136,0.34)", (og) => {
      paintSpiralCoilAndJossFolk(og, 760, 400, 1.32);
    });
    paintKhmerSignText(g, "ធូប ទៀន ឈាង លី", w * 0.5, 108, 78, "Koulen", "#a62018", "#261712", "#f4e8ca", 900);
    const items = [
      "• ធូបក្រអូប អង្គរ",
      "• ធូបវិល នាគមាស",
      "• ទៀនក្រមួនឃ្មុំ សុទ្ធ",
      "• ក្រដាសមាស ប្រាក់",
      "• ជើងធូប ប្រេងកាត",
    ];
    items.forEach((line, i) => {
      paintKhmerSignText(g, line, 78, 240 + i * 76, 38, "Preah Vihear", i % 2 === 0 ? "#1b3a66" : "#8c2119", null, "#f4e8ca", 470, "left");
    });
    paintKhmerSignText(g, "លក់ដុំ និង រាយ · 016 723 510", w * 0.5, 676, 42, "Koulen", "#1f592e", "#f2e6c8", null, 880);
    distressOverPaint(g, w, h, 2204);
    out.board_incense_brands = pngOf(c);
  }

  {
    // C. Portrait front flank wall poster (real Angkor Wat Cambodian monk praying with burning incense — zero Ep1 reuse!)
    const w = 768, h = 1024;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#eedcb2", "#912219", "#1e3f68", 2205);
    if (imgs.incenseMonkArt) {
      g.save();
      g.globalAlpha = 0.86;
      drawFitted(g, imgs.incenseMonkArt, 82, 236, 604, 566, "cover");
      g.restore();
      // Warm 1990s Cambodian vintage lithograph ink & aged tin patina over the photo
      g.save();
      g.fillStyle = "rgba(188,150,88,0.18)";
      g.fillRect(82, 236, 604, 566);
      if (imgs.tinCenter) {
        g.globalAlpha = 0.28;
        g.globalCompositeOperation = "multiply";
        g.drawImage(imgs.tinCenter, 82, 236, 604, 566);
      }
      g.restore();
      g.strokeStyle = "#8f2219"; g.lineWidth = 6;
      g.strokeRect(82, 236, 604, 566);
      g.strokeStyle = "#d9b04e"; g.lineWidth = 2.5;
      g.strokeRect(90, 244, 588, 550);
    }
    paintKhmerSignText(g, "ធូបក្រអូប អង្គរ", w * 0.5, 112, 72, "Koulen", "#a62018", "#241610", "#f4e8cc", 660);
    paintKhmerSignText(g, "ទៀនក្រមួនឃ្មុំ · ធូបវិល · ក្រដាសសែន", w * 0.5, 194, 35, "Preah Vihear", "#1a3c6a", null, "#f4e8cc", 640);
    paintKhmerSignText(g, "ហាង ឈាង លី · លក់ដុំ និង រាយ", w * 0.5, 860, 40, "Preah Vihear", "#241c14", null, "#f2e5c6", 640);
    paintKhmerSignText(g, "016 723 510", w * 0.5, 932, 54, "Koulen", "#a42018", "#f2e5c6", null, 600);
    distressOverPaint(g, w, h, 2206);
    out.poster_incense_wall = pngOf(c);
  }

  // =================================================== 3. MENG HOUR OFFERINGS & PAGODA SHOP (Episode 1 Folk Tin)
  {
    // A. Main overhead fascia banner (faded rural mint-cream tin like Episode 1's wedding-band / salon signs!)
    const w = 2048, h = 560;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#dfebdc", "#1e5630", "#9e281d", 3301);
    drawPainterlyMotif(g, w, h, imgs.tinCenter, "rgba(182,206,184,0.38)", (og) => {
      paintBaiseyAndLotusFolk(og, 266, 294, 1.40);
      paintMonkOfferingsFolk(og, w - 268, 292, 1.38);
    });

    paintKhmerSignText(g, "ហាងលក់គ្រឿងសំណែន", w * 0.5, 132, 118, "Koulen", "#19532b", "#182418", "#f2ecd8", 980);
    paintKhmerSignText(g, "ម៉េង ហួរ", w * 0.5, 256, 102, "Koulen", "#a6241b", "#ebe5cf", "#f4eedc", 860);
    paintKhmerSignText(g, "បាយសីស្លាធម៌ · ផ្កាឈូក · ផ្កាស្បៃរឿង · ស្បង់ចីពរ · ធុងទានព្រះសង្ឃ", w * 0.5, 366, 35, "Preah Vihear", "#1f2a1d", null, "#eef2e4", 1020);
    paintKhmerSignText(g, "បើក ២៤ ម៉ោងថ្ងៃភ្ជុំបិណ្ឌ  ·  Tel. 012 659 104 / 096 802 4118", w * 0.5, 452, 39, "Koulen", "#1d3d68", "#eef0e4", null, 980);
    distressOverPaint(g, w, h, 3302);
    out.banner_offering_shop = pngOf(c);
  }

  {
    // B. Hanging roadside bracket board
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#dce8d8", "#1d522d", "#9e261b", 3303);
    drawPainterlyMotif(g, w, h, imgs.tinCenter, "rgba(182,206,184,0.34)", (og) => {
      paintBaiseyAndLotusFolk(og, 765, 412, 1.36);
    });
    paintKhmerSignText(g, "គ្រឿងសំណែន ម៉េង ហួរ", w * 0.5, 108, 74, "Koulen", "#19522a", "#172216", "#f2eedc", 900);
    const items = [
      "• បាយសី · ស្លាធម៌",
      "• ធុងទានព្រះសង្ឃ",
      "• ស្បង់ចីពរ · បាត្រ",
      "• ផ្កាឈូក · ផ្កាស្បៃរឿង",
      "• ឈុតភ្ជុំបិណ្ឌ ២៤ ម៉ោង",
    ];
    items.forEach((line, i) => {
      paintKhmerSignText(g, line, 74, 240 + i * 76, 37, "Preah Vihear", i === 4 ? "#9e221b" : "#1d3d64", null, "#edf0e2", 475, "left");
    });
    paintKhmerSignText(g, "Tel. 012 659 104 / 096 802 4118", w * 0.5, 676, 40, "Koulen", "#9e241b", "#edf0e2", null, 880);
    distressOverPaint(g, w, h, 3304);
    out.board_offering_prices = pngOf(c);
  }

  {
    // C. Portrait front flank wall poster (genuine Phnom Sampeau Cambodian Buddhist mural — zero Ep1 reuse!)
    const w = 768, h = 1024;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1FolkTinBase(g, w, h, imgs.tinCenter, "#e2eadc", "#1e522e", "#9e241b", 3305);
    if (imgs.offeringMuralArt) {
      g.save();
      g.globalAlpha = 0.86;
      drawFitted(g, imgs.offeringMuralArt, 82, 232, 604, 568, "cover");
      g.restore();
      if (imgs.tinCenter) {
        g.save();
        g.globalAlpha = 0.24;
        g.globalCompositeOperation = "multiply";
        g.drawImage(imgs.tinCenter, 82, 232, 604, 568);
        g.restore();
      }
      g.strokeStyle = "#1e522e"; g.lineWidth = 6;
      g.strokeRect(82, 232, 604, 568);
      g.strokeStyle = "#c89d3e"; g.lineWidth = 2.5;
      g.strokeRect(90, 240, 588, 552);
    }
    paintKhmerSignText(g, "ឈុតសំណែន ភ្ជុំបិណ្ឌ", w * 0.5, 110, 66, "Koulen", "#1a522a", "#172016", "#f2eedc", 660);
    paintKhmerSignText(g, "ប្រគេនព្រះសង្ឃ · បាយសី · ស្បង់ចីពរ", w * 0.5, 190, 34, "Preah Vihear", "#9c221a", null, "#f0eedc", 640);
    paintKhmerSignText(g, "ហាង ម៉េង ហួរ · បើក ២៤ ម៉ោង", w * 0.5, 860, 40, "Preah Vihear", "#1f2a1d", null, "#eef0e4", 640);
    paintKhmerSignText(g, "012 659 104", w * 0.5, 932, 54, "Koulen", "#9e221b", "#edf0e4", null, 600);
    distressOverPaint(g, w, h, 3306);
    out.poster_offering_wall = pngOf(c);
  }

  // =================================================== 4. PHOTOREALISTIC VINTAGE CAMBODIAN RITUAL PACKAGING ATLAS (2048x1536)
  // 8 authentic aged 1990s Cambodian incense/candle/joss/offering cartons built on real photographed
  // cardboard & embossed gold Khmer kbach textures (ZERO flat vector color fills!).
  {
    const W = 2048, H = 1536;
    const CW = 512, CH = 768;
    const c = mkCanvas(W, H), g = c.getContext("2d");

    /** Recolors non-gold carton substrate while preserving genuine embossed gold-foil kbach, paper grain & scuffs. */
    function recolorSubstrate(img, rw, rh, tr, tg, tb, mode = "gold") {
      const off = mkCanvas(rw, rh);
      const og = off.getContext("2d");
      og.drawImage(img, 0, 0, rw, rh);
      const id = og.getImageData(0, 0, rw, rh);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gr = d[i + 1], b = d[i + 2];
        const lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
        if (mode === "silver_foil") {
          // Turn gold leaf square into antique crinkled silver-pewter foil while keeping beige bamboo fibers & red seals!
          const isRedSeal = r > 125 && r > gr * 1.45 && r > b * 1.45;
          const isGoldFoil = r > 110 && gr > 88 && r > b * 1.65 && gr > b * 1.38 && !isRedSeal;
          if (isGoldFoil) {
            const sv = Math.min(238, Math.round(lum * 245 + 14));
            d[i] = sv; d[i + 1] = sv; d[i + 2] = Math.min(242, sv + 4);
          } else if (!isRedSeal) {
            d[i] = Math.round(r * 0.92); d[i + 1] = Math.round(gr * 0.92); d[i + 2] = Math.round(b * 0.94);
          }
          continue;
        }
        // Detect warm gold foil embossing vs crimson/burgundy cardboard substrate
        const isGold = r > 120 && gr > 92 && r > b * 1.55 && gr > b * 1.28 && (gr / Math.max(1, r)) > 0.62;
        if (!isGold) {
          const factor = 0.55 + lum * 1.18;
          d[i] = Math.max(0, Math.min(255, Math.round(tr * factor)));
          d[i + 1] = Math.max(0, Math.min(255, Math.round(tg * factor)));
          d[i + 2] = Math.max(0, Math.min(255, Math.round(tb * factor)));
        }
      }
      og.putImageData(id, 0, 0);
      return off;
    }

    /** Paints authentic scuffed cardboard fold-edge shadows, tuck-lid seam, corner wear & subtle damp grime on a cell. */
    function finishCartonCell(ctx, x, y, cw, ch, seed) {
      const rand = rngOf(seed);
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip();

      // Left & right folded box edge bevel shading (so narrow box sides & front corners feel 3D!)
      const lGrad = ctx.createLinearGradient(x, y, x + 22, y);
      lGrad.addColorStop(0, "rgba(18,12,8,0.62)");
      lGrad.addColorStop(0.45, "rgba(225,205,172,0.14)");
      lGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = lGrad; ctx.fillRect(x, y, 22, ch);

      const rGrad = ctx.createLinearGradient(x + cw, y, x + cw - 22, y);
      rGrad.addColorStop(0, "rgba(18,12,8,0.62)");
      rGrad.addColorStop(0.45, "rgba(225,205,172,0.14)");
      rGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rGrad; ctx.fillRect(x + cw - 22, y, 22, ch);

      // Top tuck-lid fold crease & bottom base shadow
      const tGrad = ctx.createLinearGradient(x, y, x, y + 34);
      tGrad.addColorStop(0, "rgba(18,12,8,0.52)");
      tGrad.addColorStop(0.55, "rgba(235,218,185,0.12)");
      tGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = tGrad; ctx.fillRect(x, y, cw, 34);

      const bGrad = ctx.createLinearGradient(x, y + ch, x, y + ch - 44);
      bGrad.addColorStop(0, "rgba(20,14,10,0.58)");
      bGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = bGrad; ctx.fillRect(x, y + ch - 44, cw, 44);

      // Horizontal cardboard lid-flap crease line near top
      ctx.strokeStyle = "rgba(18,12,8,0.42)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 10, y + 26); ctx.lineTo(x + cw - 10, y + 26); ctx.stroke();
      ctx.strokeStyle = "rgba(238,220,185,0.22)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x + 10, y + 28); ctx.lineTo(x + cw - 10, y + 28); ctx.stroke();

      // Subtle authentic paper scuffs, edge cardboard raw-pulp fray & water-tide wear
      for (let k = 0; k < 48; k++) {
        const sx = x + (rand() < 0.55 ? (rand() < 0.5 ? rand() * 34 : cw - rand() * 34) : rand() * cw);
        const sy = y + rand() * ch;
        ctx.strokeStyle = rand() < 0.6 ? "rgba(218,198,164,0.22)" : "rgba(38,24,14,0.20)";
        ctx.lineWidth = 0.8 + rand() * 1.6;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (rand() - 0.5) * 44, sy + (rand() - 0.5) * 18); ctx.stroke();
      }
      // Subtle monsoon corner damp spot
      const dx = x + (rand() < 0.5 ? cw * 0.16 : cw * 0.84);
      const dy = y + ch * (0.78 + rand() * 0.18);
      const dg = ctx.createRadialGradient(dx, dy, 10, dx, dy, 110);
      dg.addColorStop(0, "rgba(32,20,10,0.28)");
      dg.addColorStop(1, "rgba(32,20,10,0)");
      ctx.fillStyle = dg; ctx.fillRect(x, y, cw, ch);
      ctx.restore();
    }

    /** Draws a classic 1990s Cambodian foil oval quality stamp (e.g. "សុទ្ធ ១០០%" or "លេខ ១"). */
    function drawQualitySeal(ctx, cx, cy, label, fillCol, inkCol) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.14);
      ctx.fillStyle = fillCol;
      ctx.strokeStyle = inkCol;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, 56, 30, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 49, 23, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = inkCol;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = 'bold 21px "Koulen", "Khmer Sangam MN", sans-serif';
      ctx.fillText(label, 0, 2, 92);
      ctx.restore();
    }

    /** Draws vintage foil-printed Cambodian typography with subtle aged ink press depth. */
    function drawBoxLabel(ctx, text, x, y, size, font, color, maxW, shadow = "rgba(18,8,5,0.68)") {
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = \`\${size}px "\${font}", "Khmer Sangam MN", serif\`;
      if (shadow) {
        ctx.fillStyle = shadow;
        ctx.fillText(text, x + 2, y + 2.5, maxW);
      }
      ctx.fillStyle = color;
      ctx.fillText(text, x, y, maxW);
      ctx.restore();
    }

    /** Draws a subtle vintage retail barcode & batch code strip at bottom of a retail carton. */
    function drawVintageFooter(ctx, x, y, cw, qtyText, originText, accentHex, inkHex) {
      ctx.save();
      // Decorative double rule
      ctx.strokeStyle = accentHex; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(x + 62, y - 42); ctx.lineTo(x + cw - 62, y - 42); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 76, y - 36); ctx.lineTo(x + cw - 76, y - 36); ctx.stroke();
      drawBoxLabel(ctx, qtyText, x + cw * 0.5, y - 10, 26, "Koulen", accentHex, cw - 120);
      drawBoxLabel(ctx, originText, x + cw * 0.5, y + 24, 21, "Preah Vihear", inkHex, cw - 120);
      ctx.restore();
    }

    // ---- CELL (0,0): ANGKOR SANDALWOOD INCENSE — Real photographed aged burgundy gold-foil carton!
    {
      const x = 0, y = 0;
      g.fillStyle = "#4d1d1c"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgIncenseBox) {
        g.drawImage(imgs.pkgIncenseBox, x, y, CW, CH);
        // Clean entire inner burgundy field using pure spotless burgundy cardboard swatch (zero clipped source letters!)
        g.drawImage(imgs.pkgIncenseBox, 82, 215, 76, 86, x + 74, y + 92, 364, 578);
        // Crisp 1:1 engraved steaming incense censer & lotus artwork cleanly centered (strictly below old text, above lower border)
        g.drawImage(imgs.pkgIncenseBox, 118, 174, 276, 252, x + 118, y + 266, 276, 252);
      }
      drawBoxLabel(g, "ធូបក្រអូប អង្គរ", x + CW * 0.5, y + 148, 52, "Koulen", "#d9b66b", 356);
      drawBoxLabel(g, "ANGKOR SANDALWOOD", x + CW * 0.5, y + 206, 26, "Big Shoulders Display", "#e7d4a6", 340);
      drawQualitySeal(g, x + CW - 124, y + 286, "សុទ្ធ ១០០%", "#8c1d18", "#e2be68");
      drawVintageFooter(g, x, y + 610, CW, "១០០ ដើម  ·  100 STICKS", "ផលិតផលខ្មែរ · ភ្នំពេញ", "#d8b366", "#e4d3aa");
      finishCartonCell(g, x, y, CW, CH, 4101);
    }

    // ---- CELL (1,0): NEAK MEAS GOLDEN TEMPLE INCENSE — Vermilion fibrous paper + corner gold kbach + Angkor spires!
    {
      const x = CW, y = 0;
      g.fillStyle = "#8a281d"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgBlessing) {
        g.drawImage(imgs.pkgBlessing, x, y, CW, CH);
        // Mask out vertical center text using authentic vermilion paper patch from left side of blessing_slip
        g.drawImage(imgs.pkgBlessing, 74, 155, 118, 200, x + 152, y + 128, 208, 512);
      }
      // Cream-gold vintage Cambodian inner medallion cartouche
      g.save();
      g.fillStyle = "rgba(44,12,10,0.44)";
      g.strokeStyle = "#deb860"; g.lineWidth = 4;
      g.beginPath(); g.roundRect(x + 86, y + 104, CW - 172, 466, 22); g.fill(); g.stroke();
      g.lineWidth = 1.6;
      g.beginPath(); g.roundRect(x + 96, y + 114, CW - 192, 446, 16); g.stroke();
      g.restore();
      // Gold foil 3-tower Khmer Angkor Wat crest emblem
      g.save();
      g.translate(x + CW * 0.5, y + 392);
      g.fillStyle = "#dfb860"; g.strokeStyle = "#3a140c"; g.lineWidth = 2.4;
      // Stepped base gallery
      g.fillRect(-114, 48, 228, 22); g.strokeRect(-114, 48, 228, 22);
      g.fillRect(-94, 24, 188, 26); g.strokeRect(-94, 24, 188, 26);
      // 3 iconic Khmer lotus prang towers
      const drawPrang = (px, py, rw, rh) => {
        g.beginPath();
        g.moveTo(px - rw, py);
        g.quadraticCurveTo(px - rw * 0.78, py - rh * 0.62, px, py - rh);
        g.quadraticCurveTo(px + rw * 0.78, py - rh * 0.62, px + rw, py);
        g.closePath(); g.fill(); g.stroke();
        // Horizontal tiered Khmer lotus ribs
        g.strokeStyle = "#5c2a12"; g.lineWidth = 1.6;
        for (let t = 0.25; t <= 0.75; t += 0.16) {
          const w2 = rw * (1 - t * 0.72);
          g.beginPath(); g.moveTo(px - w2, py - rh * t); g.lineTo(px + w2, py - rh * t); g.stroke();
        }
        g.strokeStyle = "#3a140c"; g.lineWidth = 2.4;
      };
      drawPrang(-62, 24, 28, 84);
      drawPrang(62, 24, 28, 84);
      drawPrang(0, 24, 38, 126);
      // Glowing halo sun behind central tower
      g.globalCompositeOperation = "destination-over";
      g.restore();
      drawBoxLabel(g, "ធូបនាគមាស", x + CW * 0.5, y + 162, 54, "Koulen", "#f0cc74", 316);
      drawBoxLabel(g, "NEAK MEAS · SPECIAL NO.1", x + CW * 0.5, y + 218, 25, "Big Shoulders Display", "#f2dfae", 310);
      drawBoxLabel(g, "ក្រអូបឈ្ងុយ · ផ្សែងតិច", x + CW * 0.5, y + 518, 28, "Preah Vihear", "#f0d48a", 310);
      drawQualitySeal(g, x + 132, y + 280, "លេខ ១", "#c99a36", "#3d120c");
      drawVintageFooter(g, x, y + 634, CW, "៨០ ដើម  ·  GOLD TEMPLE", "សិប្បកម្មធូបខ្មែរ · កម្ពុជា", "#ebd082", "#f2e4c2");
      finishCartonCell(g, x, y, CW, CH, 4102);
    }

    // ---- CELL (2,0): PREAH CHHOUK LOTUS INCENSE — Aged crimson fibrous paper + gold diamond frame & engraved lotus!
    {
      const x = CW * 2, y = 0;
      g.fillStyle = "#7a2520"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgWrapper) {
        g.drawImage(imgs.pkgWrapper, x, y, CW, CH);
        // Clean middle field + crisp un-stretched real engraved gold lotus blossom
        g.drawImage(imgs.pkgWrapper, 72, 72, 130, 120, x + 76, y + 92, 360, 560);
        g.drawImage(imgs.pkgWrapper, 120, 145, 272, 224, x + 106, y + 286, 300, 248);
      }
      drawBoxLabel(g, "ធូបផ្កាឈូក", x + CW * 0.5, y + 154, 56, "Koulen", "#e5c16c", 340);
      drawBoxLabel(g, "PREAH CHHOUK · LOTUS INCENSE", x + CW * 0.5, y + 216, 25, "Big Shoulders Display", "#f1dfb4", 340);
      drawBoxLabel(g, "ក្លិនផ្កាឈូកធម្មជាតិ", x + CW * 0.5, y + 258, 25, "Preah Vihear", "#ebd49a", 320);
      drawVintageFooter(g, x, y + 612, CW, "១០០ ដើម  ·  NATURAL LOTUS", "រោងចក្រ ព្រះឈូក · ភ្នំពេញ", "#e2bd68", "#efe0bc");
      finishCartonCell(g, x, y, CW, CH, 4103);
    }

    // ---- CELL (3,0): PURE KHMER BEESWAX CANDLES — Carved Khmer beeswax kbach border + warm parchment label!
    {
      const x = CW * 3, y = 0;
      g.fillStyle = "#7a4e16"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgBeeswax) {
        g.drawImage(imgs.pkgBeeswax, x, y, CW, CH);
      }
      // Rich dark-teak & antique parchment Khmer retail label panel inset over the carved beeswax carton
      g.save();
      g.fillStyle = "rgba(42,24,10,0.92)";
      g.fillRect(x + 48, y + 64, CW - 96, CH - 128);
      g.strokeStyle = "#dca942"; g.lineWidth = 5;
      g.strokeRect(x + 56, y + 72, CW - 112, CH - 144);
      g.fillStyle = "#e7d7b1";
      g.fillRect(x + 70, y + 86, CW - 140, CH - 172);
      g.strokeStyle = "#8a4814"; g.lineWidth = 2.6;
      g.strokeRect(x + 78, y + 94, CW - 156, CH - 188);
      // Warm carved-wax vignette strip inside parchment
      if (imgs.pkgBeeswax) {
        g.globalAlpha = 0.22;
        g.drawImage(imgs.pkgBeeswax, x + 78, y + 94, CW - 156, CH - 188);
        g.globalAlpha = 1;
      }
      g.restore();

      // Vintage hand-engraved pair of glowing Khmer temple beeswax candles
      g.save();
      g.translate(x + CW * 0.5, y + 416);
      for (const [cx0, ch0, rw0] of [[-46, 134, 20], [0, 162, 23], [46, 134, 20]]) {
        const cg = g.createLinearGradient(cx0 - rw0, 0, cx0 + rw0, 0);
        cg.addColorStop(0, "#9c6212"); cg.addColorStop(0.45, "#e6b640"); cg.addColorStop(1, "#7c480a");
        g.fillStyle = cg; g.strokeStyle = "#3a1d08"; g.lineWidth = 2.6;
        g.beginPath(); g.roundRect(cx0 - rw0, 62 - ch0, rw0 * 2, ch0, 4); g.fill(); g.stroke();
        // Flame + halo
        const fg = g.createRadialGradient(cx0, 40 - ch0, 2, cx0, 40 - ch0, 28);
        fg.addColorStop(0, "rgba(255,230,120,0.85)"); fg.addColorStop(1, "rgba(210,110,20,0)");
        g.fillStyle = fg; g.beginPath(); g.arc(cx0, 40 - ch0, 28, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#c84612"; g.strokeStyle = "#3a1d08"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx0, 18 - ch0); g.quadraticCurveTo(cx0 + 11, 44 - ch0, cx0, 56 - ch0); g.quadraticCurveTo(cx0 - 11, 44 - ch0, cx0, 18 - ch0); g.fill(); g.stroke();
      }
      // Lotus brass saucer underneath
      g.fillStyle = "#8a5a18"; g.strokeStyle = "#3a1d08"; g.lineWidth = 2.6;
      g.beginPath(); g.ellipse(0, 66, 92, 16, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.restore();

      drawBoxLabel(g, "ទៀនក្រមួនឃ្មុំ", x + CW * 0.5, y + 150, 50, "Koulen", "#8c1e16", 336, "rgba(255,244,218,0.8)");
      drawBoxLabel(g, "PURE KHMER BEESWAX", x + CW * 0.5, y + 206, 27, "Big Shoulders Display", "#4a2a0c", 320, null);
      drawQualitySeal(g, x + CW - 134, y + 266, "ក្រមួនសុទ្ធ", "#8c1e16", "#f2d68a");
      drawVintageFooter(g, x, y + 596, CW, "៦ ដើម  ·  6 PILLAR CANDLES", "សម្រាប់បុណ្យភ្ជុំបិណ្ឌ · កម្ពុជា", "#8c1e16", "#3d220a");
      finishCartonCell(g, x, y, CW, CH, 4104);
    }

    // ---- CELL (0,1): GOLD LEAF JOSS PAPER — Genuine fibrous handmade bamboo paper + real crinkled gold leaf + crimson belly-band!
    {
      const x = 0, y = CH;
      g.fillStyle = "#c6b189"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgJossGold) {
        g.drawImage(imgs.pkgJossGold, x, y, CW, CW);
        // Clean plain fibrous bamboo paper bottom margin (no duplicate gold square peeking below belly-band!)
        g.drawImage(imgs.pkgJossGold, 0, 0, 512, 128, x, y + CW, CW, CH - CW);
      }
      // Authentic crimson paper belly-band wrapped across lower half of the bamboo joss stack
      g.fillStyle = "rgba(132,24,18,0.92)";
      g.fillRect(x, y + 482, CW, 176);
      g.strokeStyle = "#dfb85a"; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x, y + 492); g.lineTo(x + CW, y + 492); g.moveTo(x, y + 648); g.lineTo(x + CW, y + 648); g.stroke();
      // Hemp twine cross-binding shadow
      g.strokeStyle = "rgba(62,38,18,0.55)"; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x + CW * 0.5, y); g.lineTo(x + CW * 0.5, y + CH); g.stroke();
      g.strokeStyle = "#b5965e"; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(x + CW * 0.5 - 1, y); g.lineTo(x + CW * 0.5 - 1, y + CH); g.stroke();

      drawBoxLabel(g, "ក្រដាសមាសសែន", x + CW * 0.5, y + 544, 48, "Koulen", "#f2cf78", 440);
      drawBoxLabel(g, "GOLD FOIL JOSS · ១០០ សន្លឹក", x + CW * 0.5, y + 606, 26, "Preah Vihear", "#f5e4bc", 430);
      finishCartonCell(g, x, y, CW, CH, 4105);
    }

    // ---- CELL (1,1): SILVER LEAF JOSS PAPER — Antique silver-pewter foil on handmade bamboo paper + dark slate belly-band!
    {
      const x = CW, y = CH;
      g.fillStyle = "#b5ae9c"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgJossGold) {
        const silverSheet = recolorSubstrate(imgs.pkgJossGold, 512, 512, 0, 0, 0, "silver_foil");
        g.drawImage(silverSheet, x, y, CW, CW);
        g.drawImage(silverSheet, 0, 0, 512, 128, x, y + CW, CW, CH - CW);
      }
      g.fillStyle = "rgba(38,44,54,0.92)";
      g.fillRect(x, y + 482, CW, 176);
      g.strokeStyle = "#cfd2d0"; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x, y + 492); g.lineTo(x + CW, y + 492); g.moveTo(x, y + 648); g.lineTo(x + CW, y + 648); g.stroke();
      g.strokeStyle = "rgba(44,36,28,0.55)"; g.lineWidth = 6;
      g.beginPath(); g.moveTo(x + CW * 0.5, y); g.lineTo(x + CW * 0.5, y + CH); g.stroke();
      g.strokeStyle = "#aba390"; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(x + CW * 0.5 - 1, y); g.lineTo(x + CW * 0.5 - 1, y + CH); g.stroke();

      drawBoxLabel(g, "ក្រដាសប្រាក់សែន", x + CW * 0.5, y + 544, 48, "Koulen", "#e8ebe8", 440);
      drawBoxLabel(g, "SILVER FOIL JOSS · ១០០ សន្លឹក", x + CW * 0.5, y + 606, 26, "Preah Vihear", "#d4d8d4", 430);
      finishCartonCell(g, x, y, CW, CH, 4106);
    }

    // ---- CELL (2,1): PAGODA LOTUS OFFERING TEA — Deep emerald-green recolor of merit_tea_box preserving real gold lotus & kbach!
    {
      const x = CW * 2, y = CH;
      g.fillStyle = "#193c28"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgTeaBox) {
        const emTea = recolorSubstrate(imgs.pkgTeaBox, 512, 512, 24, 68, 42, "gold");
        g.drawImage(emTea, x, y, CW, CH);
        // Clean entire inner emerald field using spotless emerald swatch (zero clipped source letters or stray petals!)
        g.drawImage(emTea, 78, 224, 64, 96, x + 74, y + 92, 364, 578);
        // Crisp 1:1 engraved gold lotus blossom centered cleanly
        g.drawImage(emTea, 126, 214, 260, 218, x + 126, y + 276, 260, 218);
      }
      drawBoxLabel(g, "តែផ្កាឈូក", x + CW * 0.5, y + 150, 58, "Koulen", "#e4c26a", 340);
      drawBoxLabel(g, "LOTUS PAGODA TEA · GRADE A", x + CW * 0.5, y + 212, 25, "Big Shoulders Display", "#e5ead8", 340);
      drawQualitySeal(g, x + 132, y + 286, "ប្រគេនព្រះសង្ឃ", "#98241b", "#ecd082");
      drawVintageFooter(g, x, y + 608, CW, "២៥០ ក្រាម  ·  NET WT 250g", "កសិផលខ្មែរ · ភ្នំពេញ", "#e0bc64", "#dce6d4");
      finishCartonCell(g, x, y, CW, CH, 4107);
    }

    // ---- CELL (3,1): KHMER CEREMONIAL SHROUD & FUNERAL INCENSE KIT — Deep royal indigo kbach frame + real Wat Phnom stupa lithograph!
    {
      const x = CW * 3, y = CH;
      g.fillStyle = "#182438"; g.fillRect(x, y, CW, CH);
      if (imgs.pkgIncenseBox) {
        const indBox = recolorSubstrate(imgs.pkgIncenseBox, 512, 512, 22, 36, 58, "gold");
        g.drawImage(indBox, x, y, CW, CH);
        // Clean dark-indigo center field inside ornate gold kbach frame
        g.fillStyle = "rgba(18,28,46,0.92)";
        g.fillRect(x + 74, y + 86, CW - 148, CH - 172);
      }
      if (imgs.watPhnomStupa) {
        g.save();
        g.beginPath(); g.roundRect(x + 112, y + 242, CW - 224, 290, 12); g.clip();
        drawFitted(g, imgs.watPhnomStupa, x + 112, y + 242, CW - 224, 290, "cover");
        g.fillStyle = "rgba(26,34,48,0.28)";
        g.fillRect(x + 112, y + 242, CW - 224, 290);
        g.restore();
        g.strokeStyle = "#d4af5c"; g.lineWidth = 3.2;
        g.beginPath(); g.roundRect(x + 112, y + 242, CW - 224, 290, 12); g.stroke();
      }
      drawBoxLabel(g, "ក្រណាត់ស ខ្មែរ", x + CW * 0.5, y + 146, 48, "Koulen", "#e2be68", 340);
      drawBoxLabel(g, "KHMER FUNERAL SHROUD SET", x + CW * 0.5, y + 204, 25, "Big Shoulders Display", "#dde2ea", 340);
      drawVintageFooter(g, x, y + 608, CW, "ឈុតពិធីបុណ្យសព · ១ ឈុត", "ហាង សុខ ហេង · ប្រពៃណីខ្មែរ", "#d8b460", "#d4dce8");
      finishCartonCell(g, x, y, CW, CH, 4108);
    }

    out.atlas_ritual_packs = pngOf(c);
  }

  // =================================================== 5. WEATHERED 1990s CAMBODIAN PROVINCIAL KILOMETRE STONE (209)
  {
    const w = 768, h = 1024;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    const rand = rngOf(1993);

    g.fillStyle = "#b5b0a2";
    g.fillRect(0, 0, w, h);
    if (imgs.plasterDiff) {
      g.save();
      g.globalAlpha = 0.72;
      g.drawImage(imgs.plasterDiff, 0, 0, w, h);
      g.restore();
    }
    for (let k = 0; k < 42; k++) {
      const px = rand() * w, py = rand() * h, pr = 40 + rand() * 140;
      const gr = g.createRadialGradient(px, py, 8, px, py, pr);
      gr.addColorStop(0, rand() < 0.5 ? "rgba(195,190,174,0.22)" : "rgba(62,58,46,0.22)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr;
      g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }

    // Classic 1990s Cambodian provincial milestone faded chalky red-ochre arched crown
    g.save();
    g.fillStyle = "#8a2b22";
    g.fillRect(0, 0, w, 396);
    if (imgs.plasterDiff) {
      g.globalAlpha = 0.45;
      g.globalCompositeOperation = "multiply";
      g.drawImage(imgs.plasterDiff, 0, 0, w, 405);
    }
    g.restore();
    for (let k = 0; k < 55; k++) {
      const cx = rand() * w, cy = 378 + rand() * 32;
      const rw = 8 + rand() * 34, rh = 4 + rand() * 16;
      g.fillStyle = rand() < 0.55 ? "rgba(165,160,146,0.68)" : "rgba(116,40,30,0.52)";
      g.fillRect(cx - rw * 0.5, cy - rh * 0.5, rw, rh);
    }

    paintKhmerSignText(g, "២០៩", w * 0.5, 198, 138, "Koulen", "#dfd8c5", "rgba(32,12,8,0.48)", null, 580);
    paintKhmerSignText(g, "PK · 209", w * 0.5, 324, 62, "Big Shoulders Display", "#dad2bc", "rgba(28,10,8,0.42)", null, 520);

    g.strokeStyle = "rgba(42,38,32,0.72)";
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(74, 412); g.lineTo(w - 74, 412); g.stroke();
    paintKhmerSignText(g, "វត្តព្រៃស្រែ", w * 0.5, 522, 86, "Koulen", "#2c2924", null, null, 620);
    paintKhmerSignText(g, "១ គ.ម", w * 0.5, 636, 78, "Koulen", "#332e28", null, null, 500);
    g.strokeStyle = "rgba(48,44,38,0.55)";
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(112, 702); g.lineTo(w - 112, 702); g.stroke();
    paintKhmerSignText(g, "ផ្លូវជាតិលេខ ៣", w * 0.5, 768, 48, "Preah Vihear", "#3b352d", null, null, 560);
    paintKhmerSignText(g, "កំពត  ·  KAMPOT", w * 0.5, 838, 44, "Big Shoulders Display", "#423b32", null, null, 560);

    // Monsoon mildew drips, concrete cracks, moss & laterite red-mud base splash
    for (let k = 0; k < 38; k++) {
      const dx = rand() * w, dh = 90 + rand() * 340;
      const dg = g.createLinearGradient(dx, 0, dx, dh);
      dg.addColorStop(0, "rgba(26,30,22,0.52)");
      dg.addColorStop(0.6, "rgba(38,44,28,0.22)");
      dg.addColorStop(1, "rgba(38,44,28,0)");
      g.fillStyle = dg;
      g.fillRect(dx - 14, 0, 28, dh);
    }
    g.strokeStyle = "rgba(34,30,24,0.55)";
    g.lineWidth = 2.6;
    for (let k = 0; k < 5; k++) {
      let cx = rand() * w, cy = rand() * h;
      g.beginPath(); g.moveTo(cx, cy);
      for (let s = 0; s < 7; s++) {
        cx += (rand() - 0.5) * 65;
        cy += 22 + rand() * 54;
        g.lineTo(cx, cy);
      }
      g.stroke();
    }
    const baseMud = g.createLinearGradient(0, h, 0, h * 0.68);
    baseMud.addColorStop(0, "rgba(58,34,20,0.88)");
    baseMud.addColorStop(0.45, "rgba(44,50,28,0.55)");
    baseMud.addColorStop(1, "rgba(44,50,28,0)");
    g.fillStyle = baseMud;
    g.fillRect(0, h * 0.68, w, h * 0.32);

    distressOverPaint(g, w, h, 1994);
    out.milestone_1990s = pngOf(c);
  }

  // =================================================== 5b. 1990s CAMBODIAN RUSTED ROAD-CLOSED SIGN (Road Closed)
  {
    const w = 1024, h = 640;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    const rand = rngOf(1996);

    // Sun-bleached chalky ochre-cream tin base over weathered iron
    g.fillStyle = "#cfc5ae";
    g.fillRect(0, 0, w, h);
    if (imgs.plasterDiff) {
      g.save();
      g.globalAlpha = 0.36;
      g.drawImage(imgs.plasterDiff, 0, 0, w, h);
      g.restore();
    }
    // Faded weathered crimson-red outer hazard border
    g.strokeStyle = "#8a231c";
    g.lineWidth = 34;
    g.strokeRect(26, 26, w - 52, h - 52);
    // Top crimson hazard header band
    g.fillStyle = "#86221b";
    g.fillRect(42, 42, w - 84, 186);

    paintKhmerSignText(g, "ផ្លូវបិទ", w * 0.5, 138, 128, "Koulen", "#e2dac6", "rgba(25,8,6,0.52)", null, 820);
    paintKhmerSignText(g, "គ្រោះថ្នាក់  ·  ខ្លោងទ្វារបាក់", w * 0.5, 318, 66, "Koulen", "#29231e", null, null, 860);
    g.strokeStyle = "rgba(130,36,28,0.68)";
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(96, 384); g.lineTo(w - 96, 384); g.stroke();
    paintKhmerSignText(g, "ROAD CLOSED  —  COLLAPSED ARCH", w * 0.5, 456, 52, "Big Shoulders Display", "#7a1f19", null, null, 860);
    paintKhmerSignText(g, "ប្រើផ្លូវដើរក្បែរវត្ត  ·  USE TEMPLE FOOTPATH", w * 0.5, 540, 38, "Preah Vihear", "#342d26", null, null, 860);

    // Rusted bolt holes & vertical rust bleed streaks
    for (const [bx, by] of [[78, 78], [w - 78, 78], [78, h - 78], [w - 78, h - 78]]) {
      const dg = g.createLinearGradient(bx, by, bx, by + 220);
      dg.addColorStop(0, "rgba(92,38,16,0.88)");
      dg.addColorStop(1, "rgba(92,38,16,0)");
      g.fillStyle = dg;
      g.fillRect(bx - 12, by, 24, 220);
      g.fillStyle = "#2b1910";
      g.beginPath(); g.arc(bx, by, 10, 0, Math.PI * 2); g.fill();
    }
    // Monsoon grime & mud splash across lower edge
    const mud = g.createLinearGradient(0, h, 0, h * 0.62);
    mud.addColorStop(0, "rgba(52,32,18,0.78)");
    mud.addColorStop(1, "rgba(52,32,18,0)");
    g.fillStyle = mud;
    g.fillRect(0, h * 0.62, w, h * 0.38);
    distressOverPaint(g, w, h, 1997);
    out.roadblock_sign = pngOf(c);
  }

  // =================================================== 5c. WEATHERED 1990s RED & WHITE CHEVRON BARRICADE PLANK
  {
    const w = 1024, h = 256;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    const rand = rngOf(1998);

    g.fillStyle = "#cbc2ac";
    g.fillRect(0, 0, w, h);
    // Diagonal peeling faded crimson-red hazard stripes
    g.fillStyle = "#87221b";
    for (let sx = -h; sx < w + h; sx += 180) {
      g.beginPath();
      g.moveTo(sx, 0);
      g.lineTo(sx + 92, 0);
      g.lineTo(sx + 92 - h * 0.72, h);
      g.lineTo(sx - h * 0.72, h);
      g.closePath();
      g.fill();
    }
    // Wood plank grain lines, organic flaking paint & rusted bolt streaks (zero blocky rectangles!)
    for (let k = 0; k < 64; k++) {
      const y = rand() * h;
      g.strokeStyle = rand() < 0.5 ? "rgba(38,28,18,0.32)" : "rgba(92,74,52,0.24)";
      g.lineWidth = 1.2 + rand() * 2.6;
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + (rand() - 0.5) * 10); g.stroke();
    }
    for (let k = 0; k < 95; k++) {
      const px = rand() * w, py = rand() * h;
      const rx = 6 + rand() * 22, ry = 1.5 + rand() * 4.5;
      g.save();
      g.translate(px, py);
      g.rotate((rand() - 0.5) * 0.14);
      g.fillStyle = rand() < 0.55 ? "rgba(68,52,36,0.44)" : "rgba(42,32,22,0.38)";
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Weathered iron carriage bolt heads & tapered downward rust drips at drum mounting points
    for (const bx of [w * 0.14, w * 0.5, w * 0.86]) {
      const drip = g.createLinearGradient(bx, h * 0.5, bx, h);
      drip.addColorStop(0, "rgba(86,36,14,0.72)");
      drip.addColorStop(0.6, "rgba(74,30,12,0.28)");
      drip.addColorStop(1, "rgba(74,30,12,0)");
      g.fillStyle = drip;
      g.beginPath(); g.moveTo(bx - 9, h * 0.5); g.lineTo(bx + 9, h * 0.5); g.lineTo(bx + 4, h); g.lineTo(bx - 4, h); g.closePath(); g.fill();
      g.fillStyle = "#241913";
      g.beginPath(); g.arc(bx, h * 0.5, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(138,72,38,0.75)";
      g.lineWidth = 2.5;
      g.stroke();
    }
    if (imgs.plasterDiff) {
      g.save();
      g.globalAlpha = 0.42;
      g.globalCompositeOperation = "multiply";
      g.drawImage(imgs.plasterDiff, 0, 0, w, h);
      g.restore();
    }
    distressOverPaint(g, w, h, 1999);
    out.roadblock_beam = pngOf(c);
  }

  // =================================================== 6. (Old Temple doors are 3D sculpted carved teak using Episode 1's aged PBR + shrineYantra!)

  // =================================================== 6. (Yantra uses Episode 1's shrineYantra atlas directly!)

  return out;
}
`;

async function runChromeBaker(assets) {
  const css = `
    @font-face { font-family: "Koulen"; src: url("${fontDataUrl("Koulen-Regular.ttf", "font/ttf")}") format("truetype"); }
    @font-face { font-family: "Preah Vihear"; src: url("${fontDataUrl("Preahvihear-Regular.woff2", "font/woff2")}") format("woff2"); }
    @font-face { font-family: "Big Shoulders Display"; src: url("${fontDataUrl("BigShouldersDisplay-VF.ttf", "font/ttf")}") format("truetype"); font-weight: 100 900; }
  `;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ep2-road-tex-"));
  const page = path.join(dir, "bake.html");
  fs.writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><style>${css}</style><body><script>${BAKER_SCRIPT}
bake(${JSON.stringify(assets)}).then((maps) => { document.body.textContent = "BAKED" + JSON.stringify(maps) + "DONE"; }).catch((e) => { document.body.textContent = "ERR:" + e.stack; });</script>`,
  );
  const dom = execFileSync(
    CHROME,
    ["--headless=new", "--virtual-time-budget=60000", "--dump-dom", pathToFileURL(page).href],
    { maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: 180_000 },
  ).toString();
  fs.rmSync(dir, { recursive: true, force: true });

  const start = dom.lastIndexOf("BAKED{");
  const end = dom.lastIndexOf("}DONE");
  if (start < 0 || end < start) throw new Error(`Chrome baker failed: ${dom.slice(0, 500)}`);

  const baked = JSON.parse(dom.slice(start + 5, end + 1));
  let idx = 0;
  for (const [name, png] of Object.entries(baked)) {
    const buf = Buffer.from(png, "base64");
    const outBase = path.join(OUT_DIR, name);
    if (name === "atlas_ritual_packs" || name === "milestone_1990s" || name === "roadblock_beam") {
      const meta = await sharp(buf).metadata();
      const raw = await sharp(buf)
        .modulate({ brightness: 0.94, saturation: 0.92 })
        .removeAlpha()
        .raw()
        .toBuffer();
      const lum = new Float32Array(meta.width * meta.height);
      for (let i = 0, p = 0; p < lum.length; p++, i += 3) {
        lum[p] = (raw[i] * 0.299 + raw[i + 1] * 0.587 + raw[i + 2] * 0.114) / 255;
      }
      const nBuf = buildNormalFromHeight(
        lum,
        meta.width,
        meta.height,
        name === "milestone_1990s" ? 3.8 : name === "roadblock_beam" ? 3.2 : 2.4,
      );
      const info = await sharp(raw, {
        raw: { width: meta.width, height: meta.height, channels: 3 },
      })
        .webp({ quality: 90, smartSubsample: true })
        .toFile(`${outBase}_bc.webp`);
      const nInfo = await sharp(nBuf, {
        raw: { width: meta.width, height: meta.height, channels: 3 },
      })
        .webp({ quality: 88, smartSubsample: true })
        .toFile(`${outBase}_n.webp`);
      if (name === "milestone_1990s") {
        await sharp(raw, {
          raw: { width: meta.width, height: meta.height, channels: 3 },
        })
          .jpeg({ quality: 92 })
          .toFile(path.join(ROAD_REAL, "milestone_face.jpg"));
      }
      console.log(
        `✔ ${path.relative(ROOT, `${outBase}_bc.webp`)} (${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB) + _n (${Math.round(nInfo.size / 1024)} KB)`,
      );
      continue;
    }
    const isBanner = name.startsWith("banner_");
    await weatherEp1FolkSign(buf, outBase, {
      edgeFrac: isBanner ? 0.085 : 0.095,
      rustScale: isBanner ? 0.92 : 1.0,
      seed: 300 + idx++ * 37,
      mildew: isBanner ? 0.48 : 0.42,
    });
  }
}

await buildCommonsCrops();
const assets = await prepareAssets();
await runChromeBaker(assets);
// Bake our 2K photorealistic scary Old Temple mural & Angkorian Kala lintel relief pairs
await bakeTempleImagePair(
  path.join(EP2_TEX, "temple_mural_scary.jpg"),
  path.join(OUT_DIR, "temple_mural"),
  2048,
  1152,
  4.4,
  { brightness: 0.92, saturation: 0.94 },
);
await bakeTempleImagePair(
  path.join(EP2_TEX, "temple_kala_relief.jpg"),
  path.join(OUT_DIR, "temple_kala"),
  2048,
  1152,
  5.2,
  { brightness: 0.88, saturation: 0.95 },
);
// Convert Episode 1's authentic 2K Khmer shrine yantra atlas (Rahu/Kala cloth, crimson mandala,
// 4 paper seals, 12 hanging strips) with alpha cutout preserved into crisp WebP for the Old Temple!
const YANTRA_DIR = path.join(ROOT, "art-source/textures/shrineYantra");
if (fs.existsSync(path.join(YANTRA_DIR, "T_shrine_yantra_BC.png"))) {
  const bcInfo = await sharp(path.join(YANTRA_DIR, "T_shrine_yantra_BC.png"))
    .webp({ quality: 90, alphaQuality: 92, smartSubsample: true })
    .toFile(path.join(OUT_DIR, "temple_yantra_bc.webp"));
  const nInfo = await sharp(path.join(YANTRA_DIR, "T_shrine_yantra_N.png"))
    .webp({ quality: 90, smartSubsample: true })
    .toFile(path.join(OUT_DIR, "temple_yantra_n.webp"));
  console.log(
    `✔ public/assets/ep2/road-brands/temple_yantra_bc.webp (${bcInfo.width}x${bcInfo.height}, ${Math.round(bcInfo.size / 1024)} KB) + _n (${Math.round(nInfo.size / 1024)} KB)`,
  );
}
console.log(
  "[road-textures] done (Episode 1 hand-painted 1990s folk signs + 2K scary Old Temple PBR).",
);
