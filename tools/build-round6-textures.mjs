/**
 * Generates high-resolution, genuinely photorealistic PBR albedo + normal map pairs (.webp)
 * into `public/assets/ep1/village-brands/` (plus the weathered Caltex Kerosene UV albedo for
 * Poly Haven's dented `oil_tin` 3D model) derived directly from real 2K CC0 Poly Haven
 * photographic scans in `art-source/library/materials/` — ZERO synthetic 2D FBM/value noise!
 *
 * Outputs in `public/assets/ep1/village-brands/`:
 *  - `woven_rattan_bc/n`:      from `tatami_mat_borderless` (aged Cambodian woven rush/rattan)
 *  - `hearth_ash_bc/n`:        from `burned_ground_01` (real ash & charred hearth earth)
 *  - `forged_iron_bc/n`:       from `metal_plate_02` + `rusty_metal` (forged dark carbon steel)
 *  - `carved_granite_bc/n`:    from `dark_rock` (real dark Cambodian granite/basalt)
 *  - `hemp_rope_bc/n`:         from `hessian_230` (real coarse woven hemp/coir fiber)
 *  - `stoneware_bowl_bc/n`:    from `clay_plaster` + `rough_plaster_broken` (ash-glazed stoneware)
 *  - `weathered_terracotta_bc/n`: from `rough_plaster_broken` + `clay_plaster` + `burned_ground_01`
 *  - `weathered_sandstone_bc/n`:  from `mossy_sandstone` (real mossy Angkorian sandstone)
 *  - `aged_brass_patina_bc/n`: from `metal_plate_02` + `rusty_metal` (antique temple bronze/brass)
 *  - `aged_cotton_linen_bc/n`: from `fabric_pattern_05` (real woven unbleached cotton/linen)
 *  - `krama_check_red`:        from `fabric_pattern_07` (real red/cream checkered cotton weave!)
 *  - `khmer_hol_silk_bc/n`:    real `rough_linen` macro weave dyed with Hol ikat diamond motif
 *  - `banana_leaf_bc/n`:       real glossy tropical leaf from `calathea_orbifolia_01` (banana-order)
 *  - `bamboo_culm_bc/n`:       clean single-culm weathered bamboo from `bamboo_wall` (no vertical gaps)
 *
 * Output in `art-source/textures/ep1/` & `public/assets/ep1/village-brands/`:
 *  - `caltex_oil_tin_diff_1k.jpg` & `r7_khmer_oil_tin_bc.webp`: 100% Cambodian Kampuchea Tela
 *    (`ប្រេងកាត តេលា`) kerosene artwork rendered via headless Chrome + `khmer-packaging.mjs`
 *    and composited onto Poly Haven `oil_tin`'s exact wide-panel UVs with real chipped paint,
 *    dents & soot patina.
 *
 * Run: `node tools/build-round6-textures.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  ean13Svg,
  finishPackagingTexture,
  FONT_BODY,
  FONT_CONDENSED,
  FONT_DISPLAY,
  kbachBorderSvg,
  renderLabelsBatch,
} from "./lib/khmer-packaging.mjs";

const ROOT = process.cwd();
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");
const ART_TEX_DIR = path.join(ROOT, "art-source/textures/ep1");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(ART_TEX_DIR, { recursive: true });

function matPath(id, suffix) {
  const p = path.join(MAT_DIR, id, `${id}_${suffix}.jpg`);
  if (!fs.existsSync(p)) {
    throw new Error(`Missing Poly Haven material texture: ${p}. Run node tools/fetch-library.mjs`);
  }
  return p;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

async function loadRawRgb(filePath, size = 1024) {
  const { data } = await sharp(filePath)
    .resize(size, size, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

async function saveRgbWebp(filename, rgb, size = 1024, quality = 88) {
  const outPath = path.join(OUT_DIR, filename);
  await sharp(rgb, { raw: { width: size, height: size, channels: 3 } })
    .webp({ quality, effort: 5 })
    .toFile(outPath);
  const bytes = fs.statSync(outPath).size;
  console.log(`  wrote ${filename} (${(bytes / 1024).toFixed(1)} KB)`);
}

async function exportNormalFromPhoto(srcPath, outFilename, size = 1024, strength = 1.0) {
  const raw = await loadRawRgb(srcPath, size);
  if (Math.abs(strength - 1.0) > 0.01) {
    for (let i = 0; i < raw.length; i += 3) {
      let nx = (raw[i] / 255) * 2 - 1;
      let ny = (raw[i + 1] / 255) * 2 - 1;
      let nz = (raw[i + 2] / 255) * 2 - 1;
      nx *= strength;
      ny *= strength;
      const len = Math.hypot(nx, ny, nz) || 1;
      raw[i] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
      raw[i + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
      raw[i + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
    }
  }
  await saveRgbWebp(outFilename, raw, size, 86);
}

/** 1. Woven rattan / split-bamboo mat (`tatami_mat_borderless`). */
async function buildWovenRattan() {
  const S = 1024;
  const src = await loadRawRgb(matPath("tatami_mat_borderless", "BC"), S);
  const patina = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < src.length; i += 3) {
    const pLuma = (patina[i] * 0.3 + patina[i + 1] * 0.59 + patina[i + 2] * 0.11) / 255;
    const smoke = 0.8 + 0.32 * pLuma;
    out[i] = clampByte(src[i] * 1.06 * smoke);
    out[i + 1] = clampByte(src[i + 1] * 0.92 * smoke);
    out[i + 2] = clampByte(src[i + 2] * 0.7 * smoke);
  }
  await saveRgbWebp("woven_rattan_bc.webp", out, S, 88);
  await exportNormalFromPhoto(
    matPath("tatami_mat_borderless", "N"),
    "woven_rattan_n.webp",
    S,
    1.35,
  );
}

/** 2. Hearth wood ash, soot & crushed charcoal (`coast_sand_01` + `rust_coarse_01` char mottle). */
async function buildHearthAsh() {
  const S = 1024;
  const sand = await loadRawRgb(matPath("coast_sand_01", "BC"), S);
  const charMottle = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < sand.length; i += 3) {
    const sL = (sand[i] * 0.3 + sand[i + 1] * 0.59 + sand[i + 2] * 0.11) / 255;
    const cL = (charMottle[i] * 0.3 + charMottle[i + 1] * 0.59 + charMottle[i + 2] * 0.11) / 255;
    // Powdery pale-grey wood ash in lighter regions, dark soot/charcoal pockets where mottle dips
    const sootMask = Math.max(0.24, Math.min(1.0, (cL - 0.14) / 0.32));
    const v = (36 + 112 * sL) * sootMask;
    out[i] = clampByte(v * 1.02);
    out[i + 1] = clampByte(v * 0.99);
    out[i + 2] = clampByte(v * 0.95);
  }
  await saveRgbWebp("hearth_ash_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("coast_sand_01", "N"), "hearth_ash_n.webp", S, 1.35);
}

/** 3. Seamless hand-forged dark Cambodian carbon steel / cast iron (`rust_coarse_01`). */
async function buildForgedIron() {
  const S = 1024;
  const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < rust.length; i += 3) {
    const luma = (rust[i] * 0.3 + rust[i + 1] * 0.59 + rust[i + 2] * 0.11) / 255;
    // Forge-blackened steel with subtle warm iron oxide patina
    const base = 26 + 68 * luma;
    const warm = Math.max(0, rust[i] - rust[i + 2]) / 255;
    out[i] = clampByte(base * 1.02 + warm * 24);
    out[i + 1] = clampByte(base * 0.98 + warm * 10);
    out[i + 2] = clampByte(base * 1.01 + warm * 2);
  }
  await saveRgbWebp("forged_iron_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("rust_coarse_01", "N"), "forged_iron_n.webp", S, 1.15);
}

/** 4. Carved speckled Cambodian dark granite/basalt (`dark_rock`). */
async function buildCarvedGranite() {
  const S = 1024;
  const src = await loadRawRgb(matPath("dark_rock", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = clampByte(src[i] * 0.88);
    out[i + 1] = clampByte(src[i + 1] * 0.87);
    out[i + 2] = clampByte(src[i + 2] * 0.85);
  }
  await saveRgbWebp("carved_granite_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("dark_rock", "N"), "carved_granite_n.webp", S, 1.15);
}

/** 5. Braided dark hemp / coir rope & lashing fiber (`hessian_230`). */
async function buildHempRope() {
  const S = 1024;
  const src = await loadRawRgb(matPath("hessian_230", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = clampByte(src[i] * 0.78);
    out[i + 1] = clampByte(src[i + 1] * 0.72);
    out[i + 2] = clampByte(src[i + 2] * 0.62);
  }
  await saveRgbWebp("hemp_rope_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("hessian_230", "N"), "hemp_rope_n.webp", S, 1.45);
}

/** 6. Hand-thrown glazed Cambodian celadon / ash-glaze stoneware (`clay_plaster` + `rough_plaster_broken`). */
async function buildStonewareBowl() {
  const S = 1024;
  const clay = await loadRawRgb(matPath("clay_plaster", "BC"), S);
  const rough = await loadRawRgb(matPath("rough_plaster_broken", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    // Traditional subtle hand-brushed cobalt-indigo glaze line near top rim
    const band = Math.exp(-Math.pow((v - 0.12) / 0.018, 2));
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const luma =
        (clay[i] * 0.25 +
          clay[i + 1] * 0.45 +
          clay[i + 2] * 0.1 +
          rough[i] * 0.08 +
          rough[i + 1] * 0.08 +
          rough[i + 2] * 0.04) /
        255;
      const glazeVar = 0.78 + 0.34 * luma;
      let r = 182 * glazeVar;
      let g = 178 * glazeVar;
      let b = 162 * glazeVar;
      r = r * (1 - band * 0.62) + 42 * band;
      g = g * (1 - band * 0.48) + 60 * band;
      b = b * (1 - band * 0.18) + 98 * band;
      out[i] = clampByte(r);
      out[i + 1] = clampByte(g);
      out[i + 2] = clampByte(b);
    }
  }
  await saveRgbWebp("stoneware_bowl_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("clay_plaster", "N"), "stoneware_bowl_n.webp", S, 0.75);
}

/** 7. Fire-mottled, soot-kissed Cambodian terracotta (`rough_plaster_broken` + `clay_plaster` + `rust_coarse_01`). */
async function buildWeatheredTerracotta() {
  const S = 1024;
  const plaster = await loadRawRgb(matPath("rough_plaster_broken", "BC"), S);
  const clay = await loadRawRgb(matPath("clay_plaster", "BC"), S);
  const soot = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    const sootGrad = Math.max(0, (v - 0.56) / 0.44);
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const baseL =
        ((plaster[i] * 0.55 + clay[i] * 0.45) * 0.35 +
          (plaster[i + 1] * 0.55 + clay[i + 1] * 0.45) * 0.5 +
          (plaster[i + 2] * 0.55 + clay[i + 2] * 0.45) * 0.15) /
        255;
      const sootL = (soot[i] * 0.3 + soot[i + 1] * 0.59 + soot[i + 2] * 0.11) / 255;
      const scorch = Math.min(0.68, sootGrad * (1.0 - sootL * 0.5) * 0.85);
      const tone = (0.68 + 0.52 * baseL) * (1 - scorch);
      out[i] = clampByte(142 * tone);
      out[i + 1] = clampByte(80 * tone);
      out[i + 2] = clampByte(54 * tone);
    }
  }
  await saveRgbWebp("weathered_terracotta_bc.webp", out, S, 88);
  await exportNormalFromPhoto(
    matPath("rough_plaster_broken", "N"),
    "weathered_terracotta_n.webp",
    S,
    1.15,
  );
}

/** 8. Monolithic cracked & lichen-spotted Angkorian sandstone (`rock_face_03` + subtle moss). */
async function buildWeatheredSandstone() {
  const S = 1024;
  const rock = await loadRawRgb(matPath("rock_face_03", "BC"), S);
  const moss = await loadRawRgb(matPath("moss_wood", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < rock.length; i += 3) {
    // Cool weathered Khmer grey-buff sandstone with subtle dark olive moss in cracks
    const rL = (rock[i] * 0.35 + rock[i + 1] * 0.5 + rock[i + 2] * 0.15) / 255;
    const isMoss = moss[i + 1] > moss[i] + 6 && moss[i + 1] > moss[i + 2] + 10;
    const mW = isMoss ? 0.32 : 0.0;
    const sr = rock[i] * 0.62 + rL * 255 * 0.34;
    const sg = rock[i + 1] * 0.62 + rL * 255 * 0.35;
    const sb = rock[i + 2] * 0.62 + rL * 255 * 0.3;
    out[i] = clampByte((sr * (1 - mW) + moss[i] * 0.72 * mW) * 0.82);
    out[i + 1] = clampByte((sg * (1 - mW) + moss[i + 1] * 0.78 * mW) * 0.84);
    out[i + 2] = clampByte((sb * (1 - mW) + moss[i + 2] * 0.66 * mW) * 0.78);
  }
  await saveRgbWebp("weathered_sandstone_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("rock_face_03", "N"), "weathered_sandstone_n.webp", S, 1.3);
}

/** 9. Seamless hammered tarnished antique Khmer temple bronze/brass (`rust_coarse_01`). */
async function buildAgedBrassPatina() {
  const S = 1024;
  const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let i = 0; i < rust.length; i += 3) {
    const luma = (rust[i] * 0.3 + rust[i + 1] * 0.59 + rust[i + 2] * 0.11) / 255;
    // Deep tarnished bronze pockets + warm rubbed antique brass highlights
    const patina = 0.4 + 0.88 * luma;
    out[i] = clampByte(178 * patina);
    out[i + 1] = clampByte(136 * patina);
    out[i + 2] = clampByte(66 * patina);
  }
  await saveRgbWebp("aged_brass_patina_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("rust_coarse_01", "N"), "aged_brass_patina_n.webp", S, 0.85);
}

/** 10. Real woven unbleached Cambodian cotton/linen (`rough_linen`), krama (`fabric_pattern_07`), Hol silk. */
async function buildPhotographicTextiles() {
  const S = 1024;
  // A. Unbleached aged woven cotton/linen directly from Poly Haven's seamless `rough_linen` photo!
  const lin = await loadRawRgb(matPath("rough_linen", "BC"), S);
  const patina = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const cottonOut = Buffer.alloc(S * S * 3);
  for (let i = 0; i < lin.length; i += 3) {
    const luma = (lin[i] * 0.3 + lin[i + 1] * 0.59 + lin[i + 2] * 0.11) / 255;
    const pL = (patina[i] * 0.3 + patina[i + 1] * 0.59 + patina[i + 2] * 0.11) / 255;
    const v = (0.62 + 0.58 * luma) * (0.86 + 0.22 * pL);
    cottonOut[i] = clampByte(192 * v);
    cottonOut[i + 1] = clampByte(178 * v);
    cottonOut[i + 2] = clampByte(152 * v);
  }
  await saveRgbWebp("aged_cotton_linen_bc.webp", cottonOut, S, 88);
  await exportNormalFromPhoto(matPath("rough_linen", "N"), "aged_cotton_linen_n.webp", S, 1.35);

  // B. Real red-and-cream checkered Cambodian krama directly from Poly Haven's `fabric_pattern_07` photo!
  const f7 = await loadRawRgb(matPath("fabric_pattern_07", "BC"), S);
  const kramaOut = Buffer.alloc(S * S * 3);
  for (let i = 0; i < f7.length; i += 3) {
    const pL = (patina[i] * 0.3 + patina[i + 1] * 0.59 + patina[i + 2] * 0.11) / 255;
    const age = 0.78 + 0.26 * pL; // lived-in monsoon/smoke wear
    kramaOut[i] = clampByte(f7[i] * 0.92 * age);
    kramaOut[i + 1] = clampByte(f7[i + 1] * 0.85 * age);
    kramaOut[i + 2] = clampByte(f7[i + 2] * 0.73 * age);
  }
  await saveRgbWebp("krama_check_red.webp", kramaOut, S, 88);

  // C. Real woven Khmer Hol silk normal map (`khmer_hol_silk_n`) using seamless `rough_linen` thread micro-relief!
  //    (Preserve existing `khmer_hol_silk_bc.webp` idempotently so repeated runs never double-darken it.)
  const holSrcPath = path.join(OUT_DIR, "khmer_hol_silk_bc.webp");
  if (fs.existsSync(holSrcPath)) {
    await exportNormalFromPhoto(matPath("rough_linen", "N"), "khmer_hol_silk_n.webp", S, 1.15);
  }
}

/** 11. Glossy tropical Cambodian banana-leaf offering mat (`calathea_orbifolia_01` 2K leaf scan). */
async function buildBananaLeaf() {
  const S = 1024;
  const diffPath = path.join(
    ROOT,
    "art-source/library/models/calathea_orbifolia_01/textures/calathea_orbifolia_01_diff_2k.jpg",
  );
  const norPath = path.join(
    ROOT,
    "art-source/library/models/calathea_orbifolia_01/textures/calathea_orbifolia_01_nor_gl_2k.jpg",
  );
  if (!fs.existsSync(diffPath)) return;
  // Crop strictly inside the real top-right leaf blade (zero outer padding; real midrib stays intact!)
  const extractBox = { left: 1090, top: 155, width: 590, height: 460 };
  const diffRaw = await sharp(diffPath)
    .extract(extractBox)
    .rotate(90)
    .resize(S, S, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer();

  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = y / (S - 1);
    const edgeWear = Math.pow(Math.max(0, Math.abs(v - 0.5) * 2 - 0.85) / 0.15, 2.0);
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const r = diffRaw[i] / 255;
      const g = diffRaw[i + 1] / 255;
      const b = diffRaw[i + 2] / 255;
      // Preserve 100% of real photographic midrib, parallel veins, and blemishes in lush banana-leaf green!
      const luma = r * 0.3 + g * 0.59 + b * 0.11;
      const veinDetail = 0.68 + 0.52 * Math.pow(Math.min(1, luma / 0.56), 0.78);
      const brownFleck = Math.max(0, r - g * 0.86) * 1.6;
      const nr = 42 * veinDetail + brownFleck * 95 + edgeWear * 32;
      const ng = 92 * veinDetail - brownFleck * 24 - edgeWear * 16;
      const nb = 26 * veinDetail - brownFleck * 10 - edgeWear * 8;
      out[i] = clampByte(nr);
      out[i + 1] = clampByte(ng);
      out[i + 2] = clampByte(nb);
    }
  }
  await saveRgbWebp("banana_leaf_bc.webp", out, S, 88);

  if (fs.existsSync(norPath)) {
    const norRaw = await sharp(norPath)
      .extract(extractBox)
      .rotate(90)
      .resize(S, S, { fit: "fill", kernel: sharp.kernel.lanczos3 })
      .removeAlpha()
      .raw()
      .toBuffer();
    // Account for 90 deg CW rotation in tangent-space normal (nx', ny') = (ny, -nx)
    for (let i = 0; i < norRaw.length; i += 3) {
      const nx = (norRaw[i] / 255) * 2 - 1;
      const ny = (norRaw[i + 1] / 255) * 2 - 1;
      const nz = (norRaw[i + 2] / 255) * 2 - 1;
      const rx = ny * 1.15;
      const ry = -nx * 1.15;
      const len = Math.hypot(rx, ry, nz) || 1;
      norRaw[i] = clampByte(((rx / len) * 0.5 + 0.5) * 255);
      norRaw[i + 1] = clampByte(((ry / len) * 0.5 + 0.5) * 255);
      norRaw[i + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
    }
    await saveRgbWebp("banana_leaf_n.webp", norRaw, S, 86);
  }
}

/** 12. Seamless weathered single-culm bamboo (`wood_table_worn` fine grain + culm node bands). */
async function buildBambooCulm() {
  const S = 1024;
  const grain = await loadRawRgb(matPath("wood_table_worn", "BC"), S);
  const patina = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    // Two authentic weathered bamboo internode rings per meter (subtle dark ridge + pale sheath collar)
    const d0 = Math.min(Math.abs(v - 0.25), Math.abs(v - 0.75));
    const nodeDark = Math.exp(-Math.pow(d0 / 0.009, 2));
    const nodePale = Math.exp(-Math.pow((d0 - 0.015) / 0.012, 2));
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const gL = (grain[i] * 0.3 + grain[i + 1] * 0.59 + grain[i + 2] * 0.11) / 255;
      const pL = (patina[i] * 0.3 + patina[i + 1] * 0.59 + patina[i + 2] * 0.11) / 255;
      const tone =
        (0.72 + 0.52 * gL) * (0.82 + 0.26 * pL) * (1 - 0.38 * nodeDark + 0.12 * nodePale);
      out[i] = clampByte(156 * tone);
      out[i + 1] = clampByte(126 * tone);
      out[i + 2] = clampByte(78 * tone);
    }
  }
  await saveRgbWebp("bamboo_culm_bc.webp", out, S, 88);
  await exportNormalFromPhoto(matPath("wood_table_worn", "N"), "bamboo_culm_n.webp", S, 1.05);
}

/** 13. Vintage Cambodian Kampuchea Tela (`ប្រេងកាត តេលា`) weathered metal tin texture mapped to Poly Haven `oil_tin` UVs! */
async function buildCaltexOilTinTexture() {
  const S = 1024;
  const tinDiffPath = path.join(
    ROOT,
    "art-source/library/models/oil_tin/textures/oil_tin_diff_1k.jpg",
  );
  if (!fs.existsSync(tinDiffPath)) {
    console.warn("  [skip] caltex_oil_tin_diff_1k.jpg (missing Poly Haven oil_tin_diff_1k.jpg)");
    return;
  }

  const tinRaw = await loadRawRgb(tinDiffPath, S);
  // Paint the base metal aged Tela golden-ochre where oil_tin's original black enamel is intact,
  // while keeping bare steel chips, rust seams, handle, and cap authentic!
  const painted = Buffer.alloc(S * S * 3);
  for (let i = 0; i < tinRaw.length; i += 3) {
    const r = tinRaw[i];
    const g = tinRaw[i + 1];
    const b = tinRaw[i + 2];
    const luma = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    // In oil_tin_diff_1k.jpg, dark pixels (<0.22) are original intact paint; lighter grey (>0.30) are bare steel/rust chips!
    const paintMask = Math.max(0, Math.min(1, (0.34 - luma) / 0.18));
    // Aged dusty Tela golden-ochre enamel + slight soot variation
    const ochreR = 152 + (luma - 0.12) * 138;
    const ochreG = 114 + (luma - 0.12) * 112;
    const ochreB = 38 + (luma - 0.12) * 52;
    // Bare chipped tinplate + rust stays close to real scan
    const bareR = r * 0.92;
    const bareG = g * 0.89;
    const bareB = b * 0.84;
    painted[i] = clampByte(bareR * (1 - paintMask) + ochreR * paintMask);
    painted[i + 1] = clampByte(bareG * (1 - paintMask) + ochreG * paintMask);
    painted[i + 2] = clampByte(bareB * (1 - paintMask) + ochreB * paintMask);
  }

  // Render crisp 100% Cambodian Kampuchea Tela (`ប្រេងកាត តេលា`) tinplate artwork natively at 282×424
  const panelW = 282;
  const panelH = 424;
  const telaStarSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="114" height="114" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="54" fill="#d9cfb4" stroke="#1e1712" stroke-width="4.5"/>
    <circle cx="60" cy="60" r="46" fill="none" stroke="#9e1e18" stroke-width="2.4"/>
    <polygon points="60,14 70,46 104,46 76,65 86,98 60,78 34,98 44,65 16,46 50,46" fill="#a21e18" stroke="#5c100c" stroke-width="1.4"/>
    <circle cx="60" cy="60" r="19" fill="#d9cfb4" stroke="#1e1712" stroke-width="2"/>
    <path d="M60 44 C66 52 70 57 70 63 C70 69 65.5 74 60 74 C54.5 74 50 69 50 63 C50 57 54 52 60 44 Z" fill="#a21e18"/>
    <path d="M60 54 C63 58 64.5 61 64.5 64 C64.5 67 62.5 69.5 60 69.5 C57.5 69.5 55.5 67 55.5 64 C55.5 61 57 58 60 54 Z" fill="#d8a832"/>
  </svg>`;

  const panelHtml = `
    <div style="position:relative;width:${panelW}px;height:${panelH}px;overflow:hidden;background:linear-gradient(155deg,#c99b2a 0%,#b88920 55%,#966c16 100%);display:flex;flex-direction:column;justify-content:space-between;padding:18px 16px;text-align:center">
      <!-- Diagonal vintage cream & crimson heritage sash -->
      <div style="position:absolute;left:-44px;right:-44px;top:94px;height:186px;transform:rotate(-13deg);background:linear-gradient(180deg,#e0d6bc,#d4c8a8 65%,#c5b692);border-top:4px solid #9e1e18;border-bottom:4px solid #9e1e18;box-shadow:0 3px 10px rgba(15,10,4,0.32)"></div>
      ${kbachBorderSvg({ width: panelW, height: panelH, color: "#7a1812", accentColor: "#1d1610", style: "tin", inset: 9, opacity: 0.72 })}
      <!-- Top Khmer corporate header -->
      <div style="position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:2px">
        <div style="font-family:${FONT_CONDENSED};font-size:15px;font-weight:800;letter-spacing:2.4px;color:#1d150e">KAMPUCHEA TELA</div>
        <div style="font-family:${FONT_BODY};font-size:12px;font-weight:700;letter-spacing:0;line-height:1.35;color:#7a1612">ក្រុមហ៊ុនកម្ពុជាតេលា</div>
      </div>
      <!-- Center Tela emblem + bold Khmer product name -->
      <div style="position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:6px;margin-top:4px">
        ${telaStarSvg}
        <div style="font-family:${FONT_DISPLAY};font-size:32px;line-height:1.28;letter-spacing:0;color:#8e1812;text-shadow:0 1px 0 rgba(255,248,228,0.45)">ប្រេងកាត តេលា</div>
        <div style="padding:2px 10px;background:#1e1712;color:#e2d4ae;font-family:${FONT_BODY};font-size:11px;font-weight:700;letter-spacing:0;line-height:1.4;border-radius:2px">ប្រេងកាតប្រើក្នុងផ្ទះ • ៤ លីត្រ</div>
      </div>
      <!-- Bottom safety warning + origin + 884 barcode -->
      <div style="position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:5px">
        <div style="font-family:${FONT_BODY};font-size:10px;font-weight:700;letter-spacing:0;line-height:1.35;color:#7e1610">ហាមដាក់ជិតភ្លើង • KEEP AWAY FROM FLAME</div>
        <div style="display:flex;align-items:center;justify-content:space-between;width:100%;padding-top:4px;border-top:1px solid rgba(30,22,14,0.35)">
          <div style="text-align:left;font-family:${FONT_BODY};font-size:9px;line-height:1.35;letter-spacing:0;color:#1d150e">
            <div>ផលិតនៅកម្ពុជា</div>
            <div style="font-weight:700">ភ្នំពេញ • ៤ លីត្រ</div>
          </div>
          ${ean13Svg("8841040004000", { width: 88, height: 32, fg: "#1a140e", bg: "#e2d8be", border: true })}
        </div>
      </div>
    </div>`;

  const rendered = await renderLabelsBatch(
    [{ id: "tela_panel", width: panelW, height: panelH, html: panelHtml }],
    { scale: 2, concurrency: 1, format: "raw" },
  );
  const finishedPanel = await finishPackagingTexture(rendered.get("tela_panel"), {
    substrate: "litho_tin",
    wear: 0.36,
    seed: "r6_tela_oil_tin",
    desaturate: 0.16,
    warmShift: 0.15,
    maxWhite: 214,
  });
  const telaPanel = finishedPanel.data;

  // Stamp the Tela panel onto both wide flat side UV islands (+X: 303..585, 82..506; -X: 176..458, 553..977)
  // blending real paint-chip & rust wear from `oil_tin_diff_1k.jpg` right through the printed label!
  const panels = [
    { x0: 303, y0: 82 },
    { x0: 176, y0: 553 },
  ];
  for (const { x0, y0 } of panels) {
    for (let py = 0; py < panelH; py++) {
      const y = y0 + py;
      if (y < 0 || y >= S) continue;
      // Softly feather panel margins (12 px) so seams blend into surrounding painted tin
      const fy = Math.min(1, py / 14, (panelH - 1 - py) / 14);
      for (let px = 0; px < panelW; px++) {
        const x = x0 + px;
        if (x < 0 || x >= S) continue;
        const fx = Math.min(1, px / 12, (panelW - 1 - px) / 12);
        const edge = fx * fy;
        const dstI = (y * S + x) * 3;
        const srcI = (py * panelW + px) * 3;
        const origLuma =
          (tinRaw[dstI] * 0.3 + tinRaw[dstI + 1] * 0.59 + tinRaw[dstI + 2] * 0.11) / 255;
        // Where original metal is deeply chipped/scratched (origLuma > 0.32), show scratched bare steel through the label!
        const intact = Math.max(0.18, Math.min(1.0, (0.41 - origLuma) / 0.16));
        const sootMul = 0.76 + 0.32 * Math.min(1, origLuma / 0.28);
        const w = edge * intact;
        painted[dstI] = clampByte(painted[dstI] * (1 - w) + telaPanel[srcI] * sootMul * w);
        painted[dstI + 1] = clampByte(
          painted[dstI + 1] * (1 - w) + telaPanel[srcI + 1] * sootMul * w,
        );
        painted[dstI + 2] = clampByte(
          painted[dstI + 2] * (1 - w) + telaPanel[srcI + 2] * sootMul * w,
        );
      }
    }
  }

  const outPath = path.join(ART_TEX_DIR, "caltex_oil_tin_diff_1k.jpg");
  await sharp(painted, { raw: { width: S, height: S, channels: 3 } })
    .jpeg({ quality: 92 })
    .toFile(outPath);
  console.log(`  wrote art-source/textures/ep1/caltex_oil_tin_diff_1k.jpg`);

  await saveRgbWebp("r7_khmer_oil_tin_bc.webp", painted, S, 89);
}

const onlyOilTin = process.argv.includes("--only-oil-tin");
if (onlyOilTin) {
  console.log("[round6-textures] Rebuilding Kampuchea Tela oil tin UV texture only...");
  await buildCaltexOilTinTexture();
} else {
  console.log("[round6-textures] Building photorealistic PBR textures from Poly Haven 2K scans...");
  await buildWovenRattan();
  await buildHearthAsh();
  await buildForgedIron();
  await buildCarvedGranite();
  await buildHempRope();
  await buildStonewareBowl();
  await buildWeatheredTerracotta();
  await buildWeatheredSandstone();
  await buildAgedBrassPatina();
  await buildPhotographicTextiles();
  await buildBananaLeaf();
  await buildBambooCulm();
  await buildCaltexOilTinTexture();
}
console.log("[round6-textures] Done!");
