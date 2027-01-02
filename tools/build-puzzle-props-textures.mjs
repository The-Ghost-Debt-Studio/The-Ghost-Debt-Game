/**
 * Generates high-resolution, photorealistic PBR materials and authentic 1930s–1998
 * 100% Cambodian/Khmer hero prop textures for ALL Episode 1 Village puzzle props into
 * `public/assets/ep1/village-brands/`.
 *
 * Derived directly from real CC0 Poly Haven photographic scans (`art-source/library/materials/`),
 * photorealistic motif plates (`art-source/textures/ep1/khmer-motifs/`), and headless Chrome
 * HarfBuzz Khmer rendering via `tools/lib/khmer-packaging.mjs`.
 *
 * STRICT ZERO-THAILAND POLICY: 100% Cambodian / Khmer brands ONLY
 * (Angkor Beer, Bayon Radio, Kampuchea Tela, Sokimex, Angkor Pencils, Phnom Penh Gramophone,
 * Angkor Sandalwood Incense).
 *
 * Run: `node tools/build-puzzle-props-textures.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  angkorCrestSvg,
  ean13Svg,
  finishPackagingTexture,
  FONT_BODY,
  FONT_CONDENSED,
  FONT_DISPLAY,
  FONT_HAND,
  FONT_HERITAGE,
  FONT_LATIN,
  kbachBorderSvg,
  lotStampHtml,
  motifImgHtml,
  renderLabelsBatch,
  toKhmerDigits,
} from "./lib/khmer-packaging.mjs";

const ROOT = process.cwd();
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
const VILLAGE_RAW = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

function matPath(id, suffix) {
  const p = path.join(MAT_DIR, id, `${id}_${suffix}.jpg`);
  if (!fs.existsSync(p)) throw new Error(`Missing Poly Haven material: ${p}`);
  return p;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function luma(buf, i) {
  return (buf[i] * 0.299 + buf[i + 1] * 0.587 + buf[i + 2] * 0.114) / 255;
}

async function loadRawRgb(filePath, w, h = w) {
  const { data } = await sharp(filePath)
    .resize(w, h, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

/**
 * Extracts a clean interior patch of Poly Haven `metal_plate_02` (free of its architectural
 * panel seam lines) and tiles it seamlessly via mirror-blending so solid cast brass & forged
 * iron surfaces never show artificial square grid grooves.
 */
async function loadSeamlessMetal(suffix, w, h = w) {
  const p = matPath("metal_plate_02", suffix);
  const meta = await sharp(p).metadata();
  const patchW = Math.round(meta.width * 0.34);
  const patchH = Math.round(meta.height * 0.34);
  const { data } = await sharp(p)
    .extract({
      left: Math.round(meta.width * 0.14),
      top: Math.round(meta.height * 0.14),
      width: patchW,
      height: patchH,
    })
    .resize(w, h, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

async function saveRgbWebp(filename, rgb, w, h = w, quality = 88) {
  const outPath = path.join(OUT_DIR, filename);
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality, effort: 5 })
    .toFile(outPath);
  const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`  wrote ${filename} (${kb} KB)`);
}

async function exportNormalFromPhoto(srcPath, outFilename, w = 1024, h = w, strength = 1.0) {
  const raw = await loadRawRgb(srcPath, w, h);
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
  await saveRgbWebp(outFilename, raw, w, h, 86);
}

function normalFromHeight(height, w, h, strength = 2.4, wrap = true) {
  const nrm = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const ym = wrap ? (y - 1 + h) % h : Math.max(0, y - 1);
    const yp = wrap ? (y + 1) % h : Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = wrap ? (x - 1 + w) % w : Math.max(0, x - 1);
      const xp = wrap ? (x + 1) % w : Math.min(w - 1, x + 1);
      const dx = (height[y * w + xp] - height[y * w + xm]) * strength;
      const dy = (height[yp * w + x] - height[ym * w + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 3;
      nrm[i] = clampByte((-dx * inv * 0.5 + 0.5) * 255);
      nrm[i + 1] = clampByte((dy * inv * 0.5 + 0.5) * 255);
      nrm[i + 2] = clampByte((inv * 0.5 + 0.5) * 255);
    }
  }
  return nrm;
}

function blendNormals(baseN, detailN, weight = 0.65) {
  const out = Buffer.alloc(baseN.length);
  for (let i = 0; i < baseN.length; i += 3) {
    const ax = (baseN[i] / 255) * 2 - 1;
    const ay = (baseN[i + 1] / 255) * 2 - 1;
    const az = (baseN[i + 2] / 255) * 2 - 1;
    const bx = ((detailN[i] / 255) * 2 - 1) * weight;
    const by = ((detailN[i + 1] / 255) * 2 - 1) * weight;
    const nx = ax + bx;
    const ny = ay + by;
    const nz = Math.max(0.1, az);
    const len = Math.hypot(nx, ny, nz) || 1;
    out[i] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
    out[i + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
    out[i + 2] = clampByte(((nz / len) * 0.5 + 0.5) * 255);
  }
  return out;
}

/**
 * 1. Core CC0 Poly Haven-derived Photorealistic PBR Material Pairs
 *    Eliminates ALL striped procedural canvas wood, flat brass, dotted laterite,
 *    and flat cotton across every Episode 1 puzzle prop!
 */
async function buildCorePbrPairs() {
  const S = 1024;

  // A. Antique French-polished rosewood / dark mahogany veneer (Radio, Regulator Clock, Gramophone)
  {
    const rose = await loadRawRgb(matPath("rosewood_veneer1", "BC"), S);
    const worn = await loadRawRgb(matPath("wood_table_worn", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < rose.length; i += 3) {
      const wL = luma(worn, i);
      const patina = 0.78 + 0.28 * wL;
      out[i] = clampByte((rose[i] * 0.76 + worn[i] * 0.24) * 0.72 * patina);
      out[i + 1] = clampByte((rose[i + 1] * 0.72 + worn[i + 1] * 0.24) * 0.58 * patina);
      out[i + 2] = clampByte((rose[i + 2] * 0.68 + worn[i + 2] * 0.22) * 0.48 * patina);
    }
    await saveRgbWebp("prop_rosewood_lacquer_bc.webp", out, S, S, 88);
    await exportNormalFromPhoto(
      matPath("rosewood_veneer1", "N"),
      "prop_rosewood_lacquer_n.webp",
      S,
      S,
      1.35,
    );
  }

  // B. Aged oil-rubbed Cambodian teak (Sok's Desk, Workbench, Chest staves, Well bucket, Calendar board)
  {
    const teak = await loadRawRgb(matPath("teak_veneer", "BC"), S);
    const worn = await loadRawRgb(matPath("wood_table_worn", "BC"), S);
    const dark = await loadRawRgb(matPath("dark_wood", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < teak.length; i += 3) {
      const dL = luma(dark, i);
      const grain = 0.72 + 0.36 * dL;
      out[i] = clampByte((teak[i] * 0.52 + worn[i] * 0.3 + dark[i] * 0.18) * 0.84 * grain);
      out[i + 1] = clampByte(
        (teak[i + 1] * 0.52 + worn[i + 1] * 0.3 + dark[i + 1] * 0.18) * 0.78 * grain,
      );
      out[i + 2] = clampByte(
        (teak[i + 2] * 0.5 + worn[i + 2] * 0.28 + dark[i + 2] * 0.18) * 0.72 * grain,
      );
    }
    await saveRgbWebp("prop_teak_aged_bc.webp", out, S, S, 88);
    await exportNormalFromPhoto(matPath("teak_veneer", "N"), "prop_teak_aged_n.webp", S, S, 1.45);
  }

  // C. Deep oxblood antique bookbinding leather (Kerosene Ledger, Sok's desk blotter)
  {
    const leather = await loadRawRgb(matPath("brown_leather", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < leather.length; i += 3) {
      const l = luma(leather, i);
      out[i] = clampByte(leather[i] * 0.76 + 22 * l);
      out[i + 1] = clampByte(leather[i + 1] * 0.34 + 5 * l);
      out[i + 2] = clampByte(leather[i + 2] * 0.3 + 4 * l);
    }
    await saveRgbWebp("prop_leather_ledger_bc.webp", out, S, S, 88);
    await exportNormalFromPhoto(
      matPath("brown_leather", "N"),
      "prop_leather_ledger_n.webp",
      S,
      S,
      1.35,
    );
  }

  // D. Vintage woven jacquard champagne-gold radio speaker grille cloth
  {
    const jac = await loadRawRgb(matPath("quatrefoil_jacquard_fabric", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      const dy = (y / S - 0.5) * 2;
      for (let x = 0; x < S; x++) {
        const dx = (x / S - 0.5) * 2;
        const r = Math.hypot(dx, dy);
        // Subtle dark circular acoustic speaker cone silhouette visible right behind the woven cloth!
        const coneShadow = 1.0 - 0.36 * Math.exp(-Math.pow(r / 0.62, 4));
        const i = (y * S + x) * 3;
        const l = luma(jac, i);
        out[i] = clampByte((118 + 86 * l) * coneShadow);
        out[i + 1] = clampByte((94 + 72 * l) * coneShadow);
        out[i + 2] = clampByte((58 + 46 * l) * coneShadow);
      }
    }
    await saveRgbWebp("prop_radio_grille_bc.webp", out, S, S, 88);
    await exportNormalFromPhoto(
      matPath("quatrefoil_jacquard_fabric", "N"),
      "prop_radio_grille_n.webp",
      S,
      S,
      1.4,
    );
  }

  // E. Authentic porous iron-rich Cambodian laterite counterweight rock (NO MORE dotted orange sphere!)
  {
    const lat = await loadRawRgb(matPath("red_laterite_soil_stones", "BC"), S);
    const rock = await loadRawRgb(matPath("rock_face_03", "BC"), S);
    const moss = await loadRawRgb(matPath("mossy_sandstone", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < lat.length; i += 3) {
      const rL = luma(rock, i);
      const mL = luma(moss, i);
      const pit = Math.max(0, 0.45 - rL) * 1.4;
      const damp = Math.max(0, Math.min(0.45, (0.48 - mL) * 1.1));
      let r = (lat[i] * 0.58 + rock[i] * 0.42) * (0.94 - pit * 0.55);
      let g = (lat[i + 1] * 0.52 + rock[i + 1] * 0.44) * (0.82 - pit * 0.55);
      let b = (lat[i + 2] * 0.48 + rock[i + 2] * 0.44) * (0.74 - pit * 0.55);
      r = r * (1 - damp) + moss[i] * 0.48 * damp;
      g = g * (1 - damp) + moss[i + 1] * 0.55 * damp;
      b = b * (1 - damp) + moss[i + 2] * 0.42 * damp;
      out[i] = clampByte(r);
      out[i + 1] = clampByte(g);
      out[i + 2] = clampByte(b);
    }
    await saveRgbWebp("prop_laterite_rock_bc.webp", out, S, S, 88);
    const rockN = await loadRawRgb(matPath("rock_face_03", "N"), S);
    const latN = await loadRawRgb(matPath("red_laterite_soil_stones", "N"), S);
    await saveRgbWebp("prop_laterite_rock_n.webp", blendNormals(rockN, latN, 0.7), S, S, 86);
  }

  // F. Spun unbleached Khmer sacred cotton thread skein (`អំបោះស / សីមា`)
  {
    const cot = await loadRawRgb(matPath("waffle_pique_cotton", "BC"), S);
    const lin = await loadRawRgb(matPath("rough_linen", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const cL = luma(cot, i);
        const lL = luma(lin, i);
        // Parallel wound yarn ridges running along U with crisp twist micro-fibers
        const strand = 0.5 + 0.5 * Math.sin(y * 0.52 + Math.sin(x * 0.05) * 1.4);
        const twist = 0.5 + 0.5 * Math.sin((x * 0.4 + y * 0.9) * 1.05);
        const shade = 0.62 + 0.24 * strand + 0.1 * twist + 0.12 * (0.5 * cL + 0.5 * lL);
        out[i] = clampByte(192 * shade);
        out[i + 1] = clampByte(181 * shade);
        out[i + 2] = clampByte(158 * shade);
        hgt[y * S + x] = strand * 0.62 + twist * 0.24 + lL * 0.14;
      }
    }
    await saveRgbWebp("prop_cotton_skein_bc.webp", out, S, S, 88);
    const baseN = await loadRawRgb(matPath("rough_linen", "N"), S);
    const strandN = normalFromHeight(hgt, S, S, 3.0, true);
    await saveRgbWebp("prop_cotton_skein_n.webp", blendNormals(baseN, strandN, 0.85), S, S, 86);
  }

  // F2. Clean crease-free antique rag paper fiber normal map (for open ledger spreads & books)
  {
    await exportNormalFromPhoto(matPath("rough_linen", "N"), "prop_paper_fiber_n.webp", S, S, 0.58);
  }

  // G. Hand-forged blackened iron with authentic rust blooms (Crowbar, Grapple, Chest Straps, Barn Key)
  {
    const plate = await loadSeamlessMetal("BC", S);
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < plate.length; i += 3) {
      const pL = luma(plate, i);
      const rL = luma(rust, i);
      const rustMask = Math.max(0, Math.min(0.68, (0.42 - rL) * 2.1));
      const ir = 42 + 44 * pL;
      const ig = 40 + 42 * pL;
      const ib = 38 + 40 * pL;
      const rr = rust[i] * 0.82 + 16;
      const rg = rust[i + 1] * 0.56 + 8;
      const rb = rust[i + 2] * 0.42 + 5;
      out[i] = clampByte(ir * (1 - rustMask) + rr * rustMask);
      out[i + 1] = clampByte(ig * (1 - rustMask) + rg * rustMask);
      out[i + 2] = clampByte(ib * (1 - rustMask) + rb * rustMask);
    }
    await saveRgbWebp("prop_dark_iron_bc.webp", out, S, S, 88);
    const pN = await loadSeamlessMetal("N", S);
    const rN = await loadRawRgb(matPath("rust_coarse_01", "N"), S);
    await saveRgbWebp("prop_dark_iron_n.webp", blendNormals(pN, rN, 0.72), S, S, 86);
  }

  // H. Hammered tarnished antique Khmer brass/bronze with dark oxidized crevices & subtle verdigris
  {
    const plate = await loadSeamlessMetal("BC", S);
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < plate.length; i += 3) {
      const pL = luma(plate, i);
      const rL = luma(rust, i);
      const tarnish = Math.max(0, Math.min(0.62, (0.46 - rL) * 1.55));
      const verdi = Math.max(0, Math.min(0.24, (0.28 - rL) * 1.8));
      let r = (158 + 64 * pL) * (1 - tarnish * 0.52);
      let g = (122 + 52 * pL) * (1 - tarnish * 0.5);
      let b = (56 + 26 * pL) * (1 - tarnish * 0.54);
      r = r * (1 - verdi) + 64 * verdi;
      g = g * (1 - verdi) + 92 * verdi;
      b = b * (1 - verdi) + 70 * verdi;
      out[i] = clampByte(r);
      out[i + 1] = clampByte(g);
      out[i + 2] = clampByte(b);
    }
    await saveRgbWebp("prop_antique_brass_bc.webp", out, S, S, 88);
    const pN = await loadSeamlessMetal("N", S);
    const rN = await loadRawRgb(matPath("rust_coarse_01", "N"), S);
    await saveRgbWebp("prop_antique_brass_n.webp", blendNormals(pN, rN, 0.48), S, S, 86);
  }
}

/**
 * 2. Botanical Betel Leaf (`ម្លូ`), Enhanced Banana Leaf & Marigold Petal PBR pairs
 */
async function buildBotanicalTextures() {
  // A. Fresh glossy veined Cambodian Betel Leaf (`Piper betle`)
  {
    const W = 512;
    const H = 512;
    const bc = Buffer.alloc(W * H * 3);
    const hgt = new Float32Array(W * H);
    const leafNoise = await loadRawRgb(matPath("forest_leaves_02", "BC"), W, H);
    for (let y = 0; y < H; y++) {
      const v = y / (H - 1);
      for (let x = 0; x < W; x++) {
        const u = x / (W - 1);
        const s = u * 2 - 1;
        const i = (y * W + x) * 3;
        const nL = luma(leafNoise, i);
        // Classic Piper betle arched parallel-converging veins from midrib to apex
        const midrib = Math.exp(-Math.pow(s / 0.035, 2)) * (1 - v * 0.4);
        let latVein = 0;
        for (let k = 0; k < 5; k++) {
          const baseV = 0.08 + k * 0.16;
          const curveV = baseV + Math.pow(Math.abs(s), 1.35) * (0.48 - k * 0.06);
          latVein = Math.max(latVein, Math.exp(-Math.pow((v - curveV) / 0.016, 2)) * 0.72);
        }
        const fineCell = 0.5 + 0.5 * Math.sin(u * 95 + nL * 4) * Math.sin(v * 95 + nL * 4);
        const vein = Math.min(1, midrib + latVein);
        const edgeDark = Math.pow(Math.abs(s), 2.2) * 0.25;
        let r = (32 + 24 * nL + 48 * vein) * (1 - edgeDark);
        let g = (66 + 34 * nL + 52 * vein) * (1 - edgeDark);
        let b = (24 + 16 * nL + 18 * vein) * (1 - edgeDark);
        // Subtle aged brownish tip margin
        const tipWear = Math.max(0, (v - 0.88) / 0.12) * 0.45;
        r = r * (1 - tipWear) + 74 * tipWear;
        g = g * (1 - tipWear) + 58 * tipWear;
        b = b * (1 - tipWear) + 28 * tipWear;
        bc[i] = clampByte(r);
        bc[i + 1] = clampByte(g);
        bc[i + 2] = clampByte(b);
        hgt[y * W + x] = vein * 0.75 + fineCell * 0.1 + nL * 0.15;
      }
    }
    await saveRgbWebp("prop_betel_leaf_bc.webp", bc, W, H, 88);
    await saveRgbWebp("prop_betel_leaf_n.webp", normalFromHeight(hgt, W, H, 2.8, false), W, H, 86);
  }

  // B. Ruffled velvety Khmer saffron marigold petal (`ផ្កាស្បៃរឿង`)
  {
    const S = 512;
    const bc = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);
    const noise = await loadRawRgb(matPath("rough_linen", "BC"), S);
    for (let y = 0; y < S; y++) {
      const v = 1 - y / (S - 1); // 0 base -> 1 tip
      for (let x = 0; x < S; x++) {
        const u = x / (S - 1);
        const i = (y * S + x) * 3;
        const nL = luma(noise, i);
        const ruffle = Math.sin(u * Math.PI * 14 + Math.sin(v * 6) * 0.8) * 0.5 + 0.5;
        const vein = Math.pow(Math.cos(u * Math.PI * 22) * 0.5 + 0.5, 4);
        const shade = 0.78 + 0.16 * nL + 0.12 * ruffle;
        const r = (132 + v * 102) * shade;
        const g = (38 + v * 116 + vein * 14) * shade;
        const b = (4 + v * 20) * shade;
        bc[i] = clampByte(r);
        bc[i + 1] = clampByte(g);
        bc[i + 2] = clampByte(b);
        hgt[y * S + x] = ruffle * 0.55 + vein * 0.3 + nL * 0.15;
      }
    }
    await saveRgbWebp("prop_marigold_petal_bc.webp", bc, S, S, 88);
    await saveRgbWebp(
      "prop_marigold_petal_n.webp",
      normalFromHeight(hgt, S, S, 2.4, false),
      S,
      S,
      86,
    );
  }
}

/**
 * 4. Upgraded Noodle Stall May 1998 Angkor Beer Promotional Wall Calendar (`P04`)
 *    Rendered cleanly in headless Chrome (`Koulen`/`Preahvihear`/`Chenla`) + real Angkor Wat
 *    sunrise photo + authentic Poly Haven paper fold & monsoon stain patina (ZERO cartoon ovals!).
 *    CRITICAL: Preserves exact May 1998 calendar grid & red betel-juice double ring on Day 7!
 */
async function buildAngkorNoodleCalendar() {
  const W = 768;
  const H = 1024;
  const photoW = W - 56;
  const photoH = 266;

  const sunrisePath = path.join(VILLAGE_RAW, "angkor_wat_sunrise.jpg");
  const sunriseMeta = await sharp(sunrisePath).metadata();
  const angkorPhotoPng = await sharp(sunrisePath)
    .extract({
      left: 0,
      top: 0,
      width: sunriseMeta.width,
      height: Math.round(sunriseMeta.height * 0.56),
    })
    .resize(photoW, photoH, { fit: "cover", position: "center" })
    .modulate({ brightness: 0.9, saturation: 0.88 })
    .png()
    .toBuffer();
  const sunriseUri = `data:image/png;base64,${angkorPhotoPng.toString("base64")}`;

  const daysHeader = [
    ["អាទិត្យ", "SUN", true],
    ["ចន្ទ", "MON", false],
    ["អង្គារ", "TUE", false],
    ["ពុធ", "WED", false],
    ["ព្រហស្បតិ៍", "THU", false],
    ["សុក្រ", "FRI", false],
    ["សៅរ៍", "SAT", false],
  ];
  const holyDays = new Set([3, 10, 18, 25]);
  const lunarNote = (day) => {
    if (day === 10) return "វិសាខបូជា";
    if (day <= 10) return `${toKhmerDigits(day + 5)} កើត`;
    if (day <= 25) return `${toKhmerDigits(day - 10)} រោច`;
    return `${toKhmerDigits(day - 25)} កើត`;
  };

  // Build exact 6×7 May 1998 grid (May 1 = Friday, index 5; Day 7 = Thursday row 1 col 4)
  const cells = new Array(42).fill(null);
  for (let day = 1; day <= 31; day++) {
    cells[5 + (day - 1)] = day;
  }

  const cellsHtml = cells
    .map((day, idx) => {
      const col = idx % 7;
      if (!day) {
        return `<div style="border-right:1.4px solid rgba(68,42,24,0.38);border-bottom:1.4px solid rgba(68,42,24,0.38);background:rgba(164,142,106,0.14)"></div>`;
      }
      const isRed = col === 0 || holyDays.has(day);
      const numCol = isRed ? "#8c1512" : "#1c1510";
      const betelRing =
        day === 7
          ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 72" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5">` +
            `<ellipse cx="48" cy="36" rx="44" ry="31" transform="rotate(-4 48 36)" fill="rgba(136,16,12,0.14)" stroke="#84100c" stroke-width="5"/>` +
            `<ellipse cx="50" cy="38" rx="46" ry="29" transform="rotate(5 50 36)" fill="none" stroke="rgba(116,14,10,0.72)" stroke-width="2.4"/>` +
            `</svg>`
          : "";
      const holyDot = holyDays.has(day)
        ? `<div style="position:absolute;right:10px;top:30px;width:7px;height:7px;border-radius:50%;background:#961b14"></div>`
        : "";
      return `
        <div style="position:relative;border-right:1.4px solid rgba(68,42,24,0.42);border-bottom:1.4px solid rgba(68,42,24,0.42);padding:${day === 7 ? "10px 14px 5px" : "5px 8px 3px"};display:flex;flex-direction:column;justify-content:space-between;background:rgba(220,204,168,0.42)">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;position:relative;z-index:6">
            <span style="font-family:Georgia,serif;font-size:${day === 7 ? 31 : 29}px;font-weight:700;line-height:1;color:${day === 7 ? "#7c100c" : numCol}">${day}</span>
            <span style="font-family:${FONT_BODY};font-size:13.5px;font-weight:700;line-height:1.2;letter-spacing:0;color:${isRed || day === 7 ? "#8a1814" : "#4a3828"}">${toKhmerDigits(day)}</span>
          </div>
          ${holyDot}
          <div style="font-family:${FONT_BODY};font-size:10.5px;line-height:1.3;letter-spacing:0;text-align:center;position:relative;z-index:6;color:${holyDays.has(day) ? "#8f1b16" : "#564432"}">${lunarNote(day)}</div>
          ${betelRing}
        </div>`;
    })
    .join("");

  const calHtml = `
    <div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:linear-gradient(180deg,#cab894 0%,#beab84 52%,#a49068 100%);display:flex;flex-direction:column">
      <!-- Top brass wall-hanger crimp bar -->
      <div style="height:24px;background:linear-gradient(180deg,#9e824c,#6e5628 52%,#463414);display:flex;align-items:center;justify-content:center;flex-shrink:0">
        <div style="width:12px;height:12px;border-radius:50%;background:#1e160d;border:2px solid #cbb074"></div>
      </div>
      <!-- Angkor Wat Sunrise Photo Frame -->
      <div style="margin:10px 20px 0;padding:8px;background:#6e1512;border-radius:3px;position:relative">
        <div style="border:2.2px solid #cfa954;overflow:hidden;height:${photoH}px;position:relative">
          <img src="${sunriseUri}" style="width:100%;height:100%;object-fit:cover;display:block"/>
        </div>
      </div>
      <!-- Authentic Khmer Month Title Banner -->
      <div style="margin:10px 20px 0;padding:7px 14px;background:linear-gradient(90deg,#5c110e,#761814 50%,#5c110e);border:2px solid #cfa954;border-radius:3px;text-align:center">
        <div style="font-family:${FONT_DISPLAY};font-size:27px;line-height:1.28;letter-spacing:0;color:#f0d9a0">ប្រតិទិន ឆ្នាំ ១៩៩៨ • ព.ស. ២៥៤២ • ខែពិសាខ</div>
        <div style="font-family:Georgia,serif;font-size:14.5px;font-weight:700;letter-spacing:2.4px;color:#dfc076">KINGDOM OF CAMBODIA  ·  MAY 1998</div>
      </div>
      <!-- May 1998 Calendar Grid -->
      <div style="margin:10px 30px 0;border:2.2px solid #58341c;overflow:hidden;flex-shrink:0">
        <div style="display:grid;grid-template-columns:repeat(7,1fr);background:#7c1814">
          ${daysHeader
            .map(
              ([km, en, isSun]) =>
                `<div style="padding:5px 2px 4px;text-align:center;border-right:1px solid rgba(225,196,128,0.28)">` +
                `<div style="font-family:${FONT_BODY};font-size:14px;font-weight:700;line-height:1.3;letter-spacing:0;color:${isSun ? "#f5d478" : "#eee0be"}">${km}</div>` +
                `<div style="font-family:Georgia,serif;font-size:10.5px;font-weight:700;color:${isSun ? "#ecc35a" : "#dfd0ab"}">${en}</div>` +
                `</div>`,
            )
            .join("")}
        </div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:repeat(6,72px)">
          ${cellsHtml}
        </div>
      </div>
      <!-- Angkor Beer (Cambrew / Sihanoukville) Promotional Footer Strip -->
      <div style="margin:10px 26px 14px;flex:1;background:linear-gradient(135deg,#162b46,#102036);border:2.5px solid #c69f48;border-radius:3px;padding:8px 16px;display:flex;align-items:center;gap:14px">
        ${motifImgHtml("angkor_gold_crest.png", { frame: "oval", blendMode: "screen", borderColor: "#cfa850", borderWidth: 1.4, style: "width:142px;height:82px;flex-shrink:0;" })}
        <div style="flex:1;text-align:center;display:flex;flex-direction:column;gap:2px">
          <div style="font-family:${FONT_DISPLAY};font-size:28px;line-height:1.25;letter-spacing:0;color:#f2d892">ស្រាបៀរអង្គរ • ANGKOR BEER</div>
          <div style="font-family:${FONT_CONDENSED};font-size:14px;font-weight:700;letter-spacing:2px;color:#d9c698">BRASSERIE DE LA SKD · SIHANOUKVILLE · CAMBODIA</div>
          <div style="font-family:Georgia,serif;font-style:italic;font-size:14px;color:#e4ac96">“7th night of mourning — betel mark on Day 7”</div>
        </div>
      </div>
    </div>`;

  const rendered = await renderLabelsBatch(
    [{ id: "cal_noodle", width: W, height: H, html: calHtml }],
    { scale: 2, concurrency: 1, format: "raw" },
  );
  const finished = await finishPackagingTexture(rendered.get("cal_noodle"), {
    substrate: "matte_paper",
    wear: 0.36,
    seed: "p04_angkor_calendar_1998",
    desaturate: 0.12,
    warmShift: 0.14,
    maxWhite: 218,
  });

  // Add subtle noodle-stall organic damp & broth mist stains via Poly Haven `burned_ground_01` (ZERO SVG ovals!)
  const stain = await loadRawRgb(matPath("burned_ground_01", "BC"), W, H);
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = (y * W + x) * 3;
      const sL = luma(stain, i);
      const cornerDamp = Math.max(0, v - 0.68) * (1 - u * 0.5) * Math.max(0, 0.55 - sL) * 0.72;
      const mod = 1 - Math.min(0.28, cornerDamp);
      out[i] = clampByte(finished.data[i] * mod);
      out[i + 1] = clampByte(finished.data[i + 1] * (mod * 0.985));
      out[i + 2] = clampByte(finished.data[i + 2] * (mod * 0.94));
    }
  }
  await saveRgbWebp("cambodia_calendar_noodle.webp", out, W, H, 90);
}

/**
 * 5. Barber Shop & Studio Vintage Valve Radio — 100% Cambodian BAYON RADIO (`វិទ្យុ បាយ័ន`) (`P05`)
 *    Photorealistic warm-backlit glass dial with dust/scratches, chased brass cloisonné badge,
 *    and fibrous Masonite vent backpanel with glued Khmer manufacturer sticker (ZERO flat SVGs!).
 */
async function buildNationalRadioTextures() {
  // A. Photorealistic illuminated backlit glass tuning dial (`radio_national_dial_bc.webp`, 1024×512)
  const W = 1024;
  const H = 512;
  const mwFreqs = [
    ["550", 98],
    ["650", 206],
    ["800", 348],
    ["1000", 498],
    ["1200", 648],
    ["1400", 788],
    ["1600", 926],
  ];
  const khCities = [
    ["ភ្នំពេញ", 156],
    ["កំពង់ចាម", 292],
    ["បាត់ដំបង", 436],
    ["សៀមរាប", 582],
    ["កំពត", 714],
    ["ព្រះសីហនុ", 848],
  ];
  const swFreqs = [
    ["4.0", 112],
    ["6.0", 248],
    ["9.0", 418],
    ["12", 574],
    ["16", 738],
    ["22", 914],
  ];

  let ticksSvg = "";
  for (const [, x] of mwFreqs) {
    ticksSvg += `<line x1="${x}" y1="158" x2="${x}" y2="196" stroke="#221005" stroke-width="4"/>`;
  }
  for (let t = 0; t <= 44; t++) {
    const x = 98 + (t / 44) * 828;
    ticksSvg += `<line x1="${x.toFixed(1)}" y1="${t % 4 === 0 ? 170 : 178}" x2="${x.toFixed(1)}" y2="196" stroke="#261306" stroke-width="${t % 4 === 0 ? 2.6 : 1.3}"/>`;
  }
  for (const [, x] of khCities) {
    ticksSvg += `<circle cx="${x}" cy="296" r="4.8" fill="#84160e" stroke="#f0c874" stroke-width="1"/>`;
  }
  for (const [, x] of swFreqs) {
    ticksSvg += `<line x1="${x}" y1="308" x2="${x}" y2="332" stroke="#163024" stroke-width="3.4"/>`;
  }
  for (let t = 0; t <= 36; t++) {
    const x = 112 + (t / 36) * 802;
    ticksSvg += `<line x1="${x.toFixed(1)}" y1="308" x2="${x.toFixed(1)}" y2="320" stroke="#163024" stroke-width="1.4"/>`;
  }

  const dialHtml = `
    <div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:radial-gradient(ellipse 66% 62% at 50% 48%,#ebc168 0%,#cc8428 54%,#7c4410 86%,#3d1d06 100%);box-shadow:inset 0 0 0 12px #261708, inset 0 0 0 16px #866832, inset 0 0 46px 14px rgba(18,8,2,0.72)">
      <div style="position:absolute;inset:16px;pointer-events:none;background:linear-gradient(180deg,rgba(18,9,2,0.34) 0%,rgba(255,228,154,0.14) 24%,transparent 52%,rgba(18,9,2,0.44) 100%)"></div>
      <!-- Header -->
      <div style="position:absolute;left:46px;right:46px;top:34px;display:flex;align-items:baseline;justify-content:space-between;z-index:3">
        <div style="display:flex;align-items:baseline;gap:14px">
          <span style="font-family:${FONT_DISPLAY};font-size:44px;line-height:1.18;letter-spacing:0;color:#241104;text-shadow:0 1px 0 rgba(255,226,154,0.45)">វិទ្យុ បាយ័ន</span>
          <span style="font-family:${FONT_CONDENSED};font-size:18px;font-weight:800;letter-spacing:2.4px;color:#3c1d08">BAYON · 5-TUBE SUPERHETERODYNE</span>
        </div>
        <span style="font-family:${FONT_BODY};font-size:16px;font-weight:700;letter-spacing:0;color:#2a1406">វិទ្យុជាតិកម្ពុជា • រលកធាតុអាកាស MW/SW</span>
      </div>
      <!-- MW Frequency Numbers -->
      ${mwFreqs
        .map(
          ([f, x]) =>
            `<div style="position:absolute;left:${x - 32}px;top:122px;width:64px;text-align:center;font-family:${FONT_LATIN};font-size:24px;font-weight:700;color:#221005;z-index:3">${f}</div>`,
        )
        .join("")}
      <!-- Cambodian Stations ONLY (ZERO BANGKOK!) -->
      ${khCities
        .map(
          ([city, x]) =>
            `<div style="position:absolute;left:${x - 62}px;top:248px;width:124px;text-align:center;font-family:${FONT_HERITAGE};font-size:21px;line-height:1.3;letter-spacing:0;color:#7e150e;text-shadow:0 1px 0 rgba(255,225,152,0.35);z-index:3">${city}</div>`,
        )
        .join("")}
      <!-- SW Frequency Numbers + BBC/VOA -->
      ${swFreqs
        .map(
          ([f, x]) =>
            `<div style="position:absolute;left:${x - 28}px;top:338px;width:56px;text-align:center;font-family:${FONT_LATIN};font-size:21px;font-weight:700;color:#163024;z-index:3">${f}</div>`,
        )
        .join("")}
      <div style="position:absolute;left:42px;top:174px;font-family:${FONT_CONDENSED};font-size:22px;font-weight:800;color:#221005;z-index:3">MW</div>
      <div style="position:absolute;right:34px;top:176px;font-family:${FONT_CONDENSED};font-size:15px;font-weight:700;color:#221005;z-index:3">KC</div>
      <div style="position:absolute;left:44px;top:302px;font-family:${FONT_CONDENSED};font-size:22px;font-weight:800;color:#163024;z-index:3">SW</div>
      <div style="position:absolute;right:34px;top:304px;font-family:${FONT_CONDENSED};font-size:15px;font-weight:700;color:#163024;z-index:3">MC</div>
      <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;z-index:2">
        <line x1="78" y1="196" x2="${W - 64}" y2="196" stroke="#221005" stroke-width="4"/>
        <line x1="78" y1="308" x2="${W - 64}" y2="308" stroke="#163024" stroke-width="3.5"/>
        ${ticksSvg}
        <line x1="68" y1="92" x2="950" y2="70" stroke="#fff6da" stroke-opacity="0.14" stroke-width="2"/>
        <line x1="110" y1="396" x2="910" y2="380" stroke="#fff6da" stroke-opacity="0.09" stroke-width="1.4"/>
      </svg>
      <!-- Footer -->
      <div style="position:absolute;left:56px;right:56px;bottom:34px;border-top:1.6px solid rgba(48,24,8,0.48);padding-top:10px;display:flex;justify-content:space-between;align-items:center;z-index:3">
        <span style="font-family:${FONT_BODY};font-size:18px;font-weight:700;letter-spacing:0;color:#281406">រោងចក្រដំឡើងវិទ្យុភ្នំពេញ • ព្រះរាជាណាចក្រកម្ពុជា</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2.4px;color:#2e1608">BBC · VOA · PHNOM PENH</span>
      </div>
      <!-- Red celluloid tuning pointer with offset cast shadow (clear of station names & numbers!) -->
      <div style="position:absolute;left:535px;top:96px;width:9px;height:308px;background:rgba(24,8,4,0.44);filter:blur(2.5px);z-index:4"></div>
      <div style="position:absolute;left:528px;top:92px;width:9px;height:312px;background:linear-gradient(90deg,#7c100a,#cf2218 46%,#f67052 62%,#86120c);border-radius:2px;box-shadow:0 0 9px rgba(208,34,20,0.52);z-index:5"></div>
    </div>`;

  // B. Chased brass & maroon cloisonné enamel grille badge (`radio_national_badge_bc.webp`, 512×160)
  const badgeHtml = `
    <div style="position:relative;width:512px;height:160px;overflow:hidden;background:linear-gradient(155deg,#6e1a16 0%,#48100e 56%,#280807 100%);border-radius:12px;box-shadow:inset 0 0 0 9px #b89140, inset 0 0 0 13px #2e1d08, inset 0 0 22px rgba(0,0,0,0.68);display:flex;align-items:center;justify-content:center">
      ${kbachBorderSvg({ width: 512, height: 160, color: "#e4c26c", style: "angkor", inset: 15, opacity: 0.72 })}
      <div style="position:relative;z-index:3;text-align:center;display:flex;flex-direction:column;align-items:center;gap:2px">
        <div style="font-family:${FONT_DISPLAY};font-size:66px;line-height:1.14;letter-spacing:0;color:#ebd082;text-shadow:0 2px 4px rgba(10,4,2,0.82), 0 -1px 0 rgba(255,244,204,0.45)">បាយ័ន</div>
        <div style="font-family:${FONT_HERITAGE};font-size:17px;line-height:1.28;letter-spacing:0;color:#dfc072">ភ្នំពេញ • BAYON RADIO</div>
      </div>
      <!-- Left & right tarnished brass mounting rivets -->
      <div style="position:absolute;left:28px;top:68px;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 36% 34%,#e4c472,#866524 62%,#36240c);border:2px solid #241608;box-shadow:0 2px 4px rgba(0,0,0,0.75);z-index:5"></div>
      <div style="position:absolute;right:28px;top:68px;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 36% 34%,#e4c472,#866524 62%,#36240c);border:2px solid #241608;box-shadow:0 2px 4px rgba(0,0,0,0.75);z-index:5"></div>
    </div>`;

  // C. Ventilated Masonite fiberboard radio backpanel with glued Khmer spec sticker (`radio_backpanel_bc.webp`, 512×384)
  let ventsHtml = "";
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 11; c++) {
      const vx = 44 + c * 39;
      const vy = 32 + r * 28;
      ventsHtml += `<div style="position:absolute;left:${vx}px;top:${vy}px;width:24px;height:11px;border-radius:6px;background:#0e0a07;box-shadow:inset 0 2px 3px rgba(0,0,0,0.9), 0 1px 0 rgba(165,134,98,0.18)"></div>`;
    }
  }
  const backHtml = `
    <div style="position:relative;width:512px;height:384px;overflow:hidden;background:radial-gradient(ellipse 90% 85% at 50% 45%,#362a20 0%,#261d16 68%,#1a130e 100%);box-shadow:inset 0 0 0 10px #19120c">
      ${ventsHtml}
      <!-- Glued yellowing Khmer manufacturer spec paper sticker -->
      <div style="position:absolute;left:40px;right:40px;bottom:24px;height:142px;background:linear-gradient(160deg,#d8c8a2,#c6b38a 60%,#b49e72);border:2px solid #2e2012;box-shadow:0 3px 10px rgba(0,0,0,0.62);padding:10px 14px;display:flex;flex-direction:column;justify-content:space-between;text-align:center">
        <div style="position:absolute;inset:4px;border:1px solid rgba(46,32,18,0.45);pointer-events:none"></div>
        <div style="display:flex;align-items:center;justify-content:space-between">
          <span style="font-family:${FONT_DISPLAY};font-size:24px;line-height:1.22;letter-spacing:0;color:#22150a">វិទ្យុ បាយ័ន • ម៉ូដែល B-508</span>
          ${lotStampHtml({ lot: "94-08", exp: "", color: "#6e1812", compact: true })}
        </div>
        <div style="font-family:${FONT_BODY};font-size:13px;font-weight:700;letter-spacing:0;line-height:1.36;color:#2c1d10">រោងចក្រដំឡើងវិទ្យុភ្នំពេញ • ព្រះរាជាណាចក្រកម្ពុជា</div>
        <div style="font-family:${FONT_CONDENSED};font-size:13.5px;font-weight:700;letter-spacing:1.6px;color:#3d2a18">PHNOM PENH · AC 220V 50Hz · 5 VALVES · MW / SW</div>
        <div style="padding:3px 6px;background:rgba(128,22,16,0.12);border-top:1px solid rgba(124,22,16,0.45);font-family:${FONT_BODY};font-size:11.5px;font-weight:700;letter-spacing:0;line-height:1.32;color:#7e1610">ប្រយ័ត្ន៖ ដកឌុយភ្លើងមុនពេលបើកគម្របក្រោយ</div>
      </div>
    </div>`;

  const rendered = await renderLabelsBatch(
    [
      { id: "dial", width: W, height: H, html: dialHtml },
      { id: "badge", width: 512, height: 160, html: badgeHtml },
      { id: "back", width: 512, height: 384, html: backHtml },
    ],
    { scale: 2, concurrency: 3, format: "raw" },
  );

  // Finish dial with authentic glass dust & brass bezel metal grain
  {
    const raw = rendered.get("dial").data;
    const dust = await loadRawRgb(matPath("rough_linen", "BC"), W, H);
    const metal = await loadSeamlessMetal("BC", W, H);
    const out = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const p = y * W + x;
        const s4 = p * 4;
        const s3 = p * 3;
        const dL = luma(dust, s3);
        const mL = luma(metal, s3);
        const inBezel = u < 0.02 || u > 0.98 || v < 0.04 || v > 0.96;
        const mod = inBezel ? 0.78 + 0.34 * mL : 0.92 + 0.11 * dL;
        const speck = !inBezel && dL > 0.85 ? (dL - 0.85) * 85 : 0;
        out[s3] = clampByte(Math.min(224, raw[s4] * mod + speck));
        out[s3 + 1] = clampByte(Math.min(218, raw[s4 + 1] * mod + speck * 0.92));
        out[s3 + 2] = clampByte(Math.min(202, raw[s4 + 2] * mod + speck * 0.76));
      }
    }
    await saveRgbWebp("radio_national_dial_bc.webp", out, W, H, 90);
  }

  // Finish brass grille badge with `brushed_brass` Poly Haven wear
  {
    const finished = await finishPackagingTexture(rendered.get("badge"), {
      substrate: "brushed_brass",
      wear: 0.48,
      seed: "p05_bayon_badge",
      desaturate: 0.12,
      warmShift: 0.14,
      maxWhite: 218,
    });
    await saveRgbWebp("radio_national_badge_bc.webp", finished.data, 512, 160, 90);
  }

  // Finish Masonite backpanel with real `hessian_230` fiberboard + `burned_ground_01` grime
  {
    const finished = await finishPackagingTexture(rendered.get("back"), {
      substrate: "corrugated_kraft",
      wear: 0.46,
      seed: "p05_bayon_backpanel",
      halftone: 0.018,
      desaturate: 0.14,
      warmShift: 0.12,
      maxWhite: 214,
    });
    await saveRgbWebp("radio_backpanel_bc.webp", finished.data, 512, 384, 88);
  }
}

/**
 * 6. Moto Shop Workbench Props — 100% Cambodian Kampuchea Tela (`ប្រេងកាត តេលា`) Kerosene Tin,
 *    Angkor HB (`ខ្មៅដៃ អង្គរ HB`) Hexagonal Pencil (zero clipping!), and Photorealistic
 *    Weathered Khmer Kerosene Account Ledger (`P06`, preserving ALL puzzle clues verbatim!).
 */
async function buildMotoBenchTextures() {
  // Build all 3 Chrome artworks in one parallel batch
  const S = 512;
  const telaCrestSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="154" height="154" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="54" fill="#dfd5ba" stroke="#1e1712" stroke-width="4.5"/>
    <circle cx="60" cy="60" r="46" fill="none" stroke="#9e1e18" stroke-width="2.5"/>
    <polygon points="60,14 70,46 104,46 76,65 86,98 60,78 34,98 44,65 16,46 50,46" fill="#a21e18" stroke="#5c100c" stroke-width="1.4"/>
    <circle cx="60" cy="60" r="19" fill="#dfd5ba" stroke="#1e1712" stroke-width="2"/>
    <path d="M60 44 C66 52 70 57 70 63 C70 69 65.5 74 60 74 C54.5 74 50 69 50 63 C50 57 54 52 60 44 Z" fill="#a21e18"/>
    <path d="M60 54 C63 58 64.5 61 64.5 64 C64.5 67 62.5 69.5 60 69.5 C57.5 69.5 55.5 67 55.5 64 C55.5 61 57 58 60 54 Z" fill="#d8a832"/>
  </svg>`;

  const tinHtml = `
    <div style="position:relative;width:${S}px;height:${S}px;overflow:hidden;background:linear-gradient(150deg,#cb9d2a 0%,#b88a1e 55%,#8f6614 100%);display:flex;flex-direction:column;justify-content:space-between;padding:24px 28px;text-align:center">
      <!-- Diagonal vintage cream & crimson heritage sash -->
      <div style="position:absolute;left:-70px;right:-70px;top:142px;height:212px;transform:rotate(-11deg);background:linear-gradient(180deg,#e4dac0,#d6cab0 62%,#c5b794);border-top:5px solid #9e1e18;border-bottom:5px solid #9e1e18;box-shadow:0 4px 12px rgba(14,8,4,0.34)"></div>
      ${kbachBorderSvg({ width: S, height: S, color: "#7c1812", accentColor: "#1d1610", style: "tin", inset: 14, opacity: 0.78 })}
      <!-- Top header -->
      <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between">
        <span style="font-family:${FONT_CONDENSED};font-size:21px;font-weight:800;letter-spacing:2.8px;color:#1e150e">KAMPUCHEA TELA</span>
        <span style="padding:3px 12px;background:#9e1e18;color:#f2e7cc;font-family:${FONT_BODY};font-size:15px;font-weight:700;letter-spacing:0;line-height:1.38;border-radius:2px">៤ លីត្រ</span>
      </div>
      <!-- Center Tela emblem & bold Khmer title -->
      <div style="position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:8px">
        ${telaCrestSvg}
        <div style="font-family:${FONT_DISPLAY};font-size:48px;line-height:1.22;letter-spacing:0;color:#8e1812;text-shadow:0 1px 0 rgba(255,248,228,0.45)">ប្រេងកាត តេលា</div>
        <div style="padding:3px 16px;background:#1e1712;color:#e6d8b4;font-family:${FONT_BODY};font-size:15px;font-weight:700;letter-spacing:0;line-height:1.4;border-radius:2px">ក្រុមហ៊ុនកម្ពុជាតេលា • ប្រេងកាតប្រើក្នុងផ្ទះ</div>
      </div>
      <!-- Bottom origin + barcode -->
      <div style="position:relative;z-index:3;display:flex;align-items:flex-end;justify-content:space-between;border-top:1.5px solid rgba(30,22,14,0.36);padding-top:8px">
        <div style="text-align:left;font-family:${FONT_BODY};font-size:12.5px;line-height:1.38;letter-spacing:0;color:#1e150e">
          <div style="font-weight:700;color:#7e1610">ហាមដាក់ជិតភ្លើង • KEEP AWAY FROM FLAME</div>
          <div>ផលិតនៅកម្ពុជា • ភ្នំពេញ • ៤ លីត្រ</div>
        </div>
        ${ean13Svg("8841040004000", { width: 106, height: 38, fg: "#181410", bg: "#e4dac0", border: true })}
      </div>
    </div>`;

  // B. Hexagonal Khmer Angkor HB lacquered cedar pencil wrap (512×128) — ZERO clipped text!
  //    U wraps across 6 hex facets (512/6 ≈ 85.33px each); V (128px) runs along pencil shaft length.
  //    Text is rotated -90° and centered cleanly inside a 108px vertical safe zone!
  const penW = 512;
  const penH = 128;
  const facetsHtml = Array.from({ length: 6 }, (_, idx) => {
    const isAlt = idx % 2 === 1;
    const label = isAlt ? "ភ្នំពេញ • HB" : "ខ្មៅដៃ អង្គរ • HB";
    const stampHtml =
      idx === 0 || idx === 2 || idx === 4 || idx === 3
        ? `<div style="position:absolute;inset:8px 4px;display:flex;align-items:center;justify-content:center;overflow:hidden">` +
          `<div style="transform:rotate(-90deg);white-space:nowrap;font-family:${FONT_BODY};font-size:${isAlt ? 11.5 : 10.5}px;font-weight:700;line-height:1.2;letter-spacing:0;color:#eccb72;text-shadow:0 1px 1px rgba(24,6,4,0.85)">${label}</div>` +
          `</div>`
        : "";
    return `
      <div style="position:relative;flex:1;height:100%;background:linear-gradient(90deg,#caa03c 0%,#9e7624 3.5%,#661214 7%,#8c1c1c 48%,#741516 93%,#9e7624 96.5%,#caa03c 100%)">
        ${stampHtml}
      </div>`;
  }).join("");
  const pencilHtml = `<div style="display:flex;width:${penW}px;height:${penH}px;overflow:hidden">${facetsHtml}</div>`;

  // C. Aged Khmer Kerosene Account Ledger Open Spread (1024×1024, rotated 270° CW after render!)
  //    CRITICAL: Preserves EVERY puzzle clue verbatim (`LOT 2`, `GATE LOCK ORDER: 1. Calendar /
  //    2. Knocks / 3. Lot`, `Vigil begins one hour past midnight`). Replaces foreign brands with
  //    `តេលា (TELA)`, `ប្រេង 2T តេលា`, `ប៊ូហ្ស៊ី សូគីម៉ិច` — ZERO cartoon oval stains!
  const LS = 1024;
  let ruledLines = "";
  for (let y = 152; y < LS - 68; y += 44) {
    ruledLines += `<div style="position:absolute;left:46px;width:${LS / 2 - 74}px;top:${y}px;height:1.8px;background:rgba(47,86,122,0.34)"></div>`;
    ruledLines += `<div style="position:absolute;left:${LS / 2 + 28}px;width:${LS / 2 - 74}px;top:${y}px;height:1.8px;background:rgba(47,86,122,0.34)"></div>`;
  }
  const ledgerHtml = `
    <div style="position:relative;width:${LS}px;height:${LS}px;overflow:hidden;background:linear-gradient(90deg,#a8926c 0%,#c0aa82 43%,#624c2e 50%,#c0aa82 57%,#a48e68 100%)">
      <!-- Center sewn binding spine shadow -->
      <div style="position:absolute;left:${LS / 2 - 18}px;top:0;width:36px;height:${LS}px;background:linear-gradient(90deg,transparent,rgba(32,20,10,0.52) 50%,transparent);pointer-events:none;z-index:4"></div>
      <!-- Accounting vertical margin columns -->
      <div style="position:absolute;left:128px;top:114px;bottom:56px;width:2.4px;background:rgba(142,40,32,0.46)"></div>
      <div style="position:absolute;left:420px;top:114px;bottom:56px;width:2.4px;background:rgba(142,40,32,0.44)"></div>
      <div style="position:absolute;left:430px;top:114px;bottom:56px;width:1.4px;background:rgba(142,40,32,0.28)"></div>
      <div style="position:absolute;left:${LS / 2 + 44}px;top:114px;bottom:56px;width:2px;background:rgba(142,40,32,0.4)"></div>
      ${ruledLines}

      <!-- Left Page: Kerosene Account Ledger (100% Cambodian Tela & Sokimex entries) -->
      <div style="position:absolute;left:56px;top:52px;width:426px;z-index:3">
        <div style="font-family:${FONT_DISPLAY};font-size:28px;line-height:1.25;letter-spacing:0;color:#281a10">បញ្ជីប្រេងកាត • តេលា (TELA)</div>
        <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;letter-spacing:1.4px;color:#241810;margin-top:4px">KEROSENE ACCOUNT LEDGER</div>
      </div>

      <!-- Ledger Entry Rows -->
      <div style="position:absolute;left:60px;top:162px;font-family:Georgia,serif;font-size:18px;color:#3a281a;z-index:3">02/05</div>
      <div style="position:absolute;left:140px;top:160px;font-family:Georgia,serif;font-size:21px;color:#221710;z-index:3">Wat Road Stall · 2 tins</div>

      <div style="position:absolute;left:60px;top:206px;font-family:Georgia,serif;font-size:18px;color:#3a281a;z-index:3">04/05</div>
      <div style="position:absolute;left:140px;top:204px;font-family:Georgia,serif;font-size:21px;color:#221710;z-index:3">Barber Shop · 1 tin</div>

      <div style="position:absolute;left:60px;top:250px;font-family:Georgia,serif;font-size:18px;color:#3a281a;z-index:3">07/05</div>
      <div style="position:absolute;left:140px;top:246px;font-family:Georgia,serif;font-size:24px;font-weight:700;color:#1c120a;z-index:3">Sok Family Farm</div>
      <div style="position:absolute;left:140px;top:292px;font-family:${FONT_BODY};font-size:20px;font-weight:700;letter-spacing:0;color:#2b1c12;z-index:3">តេលា (TELA) Lamp Oil · 4 tins</div>
      <div style="position:absolute;left:140px;top:338px;font-family:Georgia,serif;font-style:italic;font-size:19px;color:#463222;z-index:3">Paid in full — Funeral Vigil</div>

      <!-- CRITICAL PUZZLE CLUE: Weathered red rubber stamp LOT 2 -->
      <div style="position:absolute;left:118px;top:408px;width:246px;height:98px;transform:rotate(-4deg);border:6.5px solid rgba(124,22,16,0.88);border-radius:7px;background:rgba(130,22,16,0.08);display:flex;align-items:center;justify-content:center;z-index:3">
        <div style="position:absolute;inset:6px;border:2px solid rgba(124,22,16,0.72);border-radius:3px"></div>
        <span style="font-family:Georgia,serif;font-size:52px;font-weight:700;letter-spacing:4px;color:rgba(124,22,16,0.92)">LOT 2</span>
      </div>

      <div style="position:absolute;left:140px;top:554px;font-family:${FONT_BODY};font-size:19px;letter-spacing:0;color:#302014;z-index:3">ប្រេង 2T តេលា · 2 tins (credit)</div>
      <div style="position:absolute;left:140px;top:598px;font-family:${FONT_BODY};font-size:19px;letter-spacing:0;color:#302014;z-index:3">ប៊ូហ្ស៊ី សូគីម៉ិច × 3</div>
      <div style="position:absolute;left:140px;top:644px;font-family:${FONT_BODY};font-size:16px;letter-spacing:0;color:#4a3624;z-index:3">ភ្នំពេញ • កំពង់ស្ពឺ • ក្រុមហ៊ុនកម្ពុជាតេលា</div>

      <!-- Right Page: CRITICAL PUZZLE CLUES — GATE LOCK ORDER & Vigil Note -->
      <div style="position:absolute;left:${LS / 2 + 64}px;top:60px;width:410px;z-index:3">
        <div style="font-family:${FONT_DISPLAY};font-size:28px;line-height:1.25;letter-spacing:0;color:#281a10">កំណត់ត្រាសោទ្វាររបង</div>
        <div style="font-family:Georgia,serif;font-size:25px;font-weight:700;letter-spacing:1.6px;color:#22160d;margin-top:4px">GATE LOCK ORDER</div>
      </div>

      <div style="position:absolute;left:${LS / 2 + 78}px;top:194px;font-family:Georgia,serif;font-size:34px;font-weight:700;color:#6e1610;z-index:3">1.  Calendar</div>
      <div style="position:absolute;left:${LS / 2 + 78}px;top:264px;font-family:Georgia,serif;font-size:34px;font-weight:700;color:#6e1610;z-index:3">2.  Knocks</div>
      <div style="position:absolute;left:${LS / 2 + 78}px;top:334px;font-family:Georgia,serif;font-size:34px;font-weight:700;color:#6e1610;z-index:3">3.  Lot</div>

      <div style="position:absolute;left:${LS / 2 + 68}px;top:420px;width:372px;height:2px;background:rgba(58,38,24,0.45);z-index:3"></div>

      <div style="position:absolute;left:${LS / 2 + 66}px;top:474px;font-family:Georgia,serif;font-style:italic;font-size:27px;line-height:1.45;color:#24180f;z-index:3">“Vigil begins one<br/>hour past midnight.”</div>
      <div style="position:absolute;left:${LS / 2 + 66}px;top:594px;font-family:${FONT_HAND};font-size:25px;line-height:1.4;letter-spacing:0;color:#422c1c;z-index:3">— ទុកសោនៅហាងជួសជុលម៉ូតូ</div>
    </div>`;

  const rendered = await renderLabelsBatch(
    [
      { id: "tela_tin", width: S, height: S, html: tinHtml },
      { id: "angkor_pencil", width: penW, height: penH, html: pencilHtml },
      { id: "tela_ledger", width: LS, height: LS, html: ledgerHtml },
    ],
    { scale: 2, concurrency: 3, format: "raw" },
  );

  // A. Finish Tela Kerosene Tin with embossed structural ribs + Poly Haven rust chips + matching `_n` normal map
  {
    const finishedTin = await finishPackagingTexture(rendered.get("tela_tin"), {
      substrate: "litho_tin",
      wear: 0.56,
      seed: "p06_tela_kerosene_tin",
      desaturate: 0.14,
      warmShift: 0.14,
      maxWhite: 214,
    });
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S, S);
    const out = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      const ny = y / S;
      const rib =
        Math.exp(-Math.pow((ny - 0.14) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.2) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.8) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.86) / 0.018, 2));
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const rL = luma(rust, i);
        const oilGrime = 0.86 + 0.16 * rL - Math.max(0, ny - 0.76) * 0.36;
        const ribShade = 0.94 + rib * 0.13;
        out[i] = clampByte(finishedTin.data[i] * oilGrime * ribShade);
        out[i + 1] = clampByte(finishedTin.data[i + 1] * oilGrime * ribShade);
        out[i + 2] = clampByte(finishedTin.data[i + 2] * oilGrime * ribShade);
        hgt[y * S + x] = rib * 0.65 + rL * 0.35;
      }
    }
    await saveRgbWebp("caltex_kerosene_tin_bc.webp", out, S, S, 88);
    const mN = await loadSeamlessMetal("N", S);
    await saveRgbWebp(
      "caltex_kerosene_tin_n.webp",
      blendNormals(mN, normalFromHeight(hgt, S, S, 2.8, false), 0.72),
      S,
      S,
      86,
    );
  }

  // B. Finish Angkor HB Pencil with subtle lacquered cedar wood-grain micro-variation
  {
    const penRaw = rendered.get("angkor_pencil").data;
    const wood = await loadRawRgb(matPath("wood_table_worn", "BC"), penW, penH);
    const out = Buffer.alloc(penW * penH * 3);
    for (let p = 0; p < penW * penH; p++) {
      const s4 = p * 4;
      const s3 = p * 3;
      const wL = luma(wood, s3);
      const lacquer = 0.88 + 0.18 * wL;
      out[s3] = clampByte(Math.min(220, penRaw[s4] * lacquer));
      out[s3 + 1] = clampByte(Math.min(212, penRaw[s4 + 1] * lacquer));
      out[s3 + 2] = clampByte(Math.min(196, penRaw[s4 + 2] * lacquer));
    }
    await saveRgbWebp("pencil_staedtler_bc.webp", out, penW, penH, 90);
  }

  // C. Finish Ledger with organic Poly Haven oil/kerosene stains (ZERO SVG ovals!) & rotate 270° CW
  {
    const finishedLedger = await finishPackagingTexture(rendered.get("tela_ledger"), {
      substrate: "matte_paper",
      wear: 0.42,
      seed: "p06_tela_ledger_spread",
      desaturate: 0.12,
      warmShift: 0.14,
      maxWhite: 214,
    });
    const oilNoise = await loadRawRgb(matPath("burned_ground_01", "BC"), LS, LS);
    const dampNoise = await loadRawRgb(matPath("mossy_sandstone", "BC"), LS, LS);
    const stained = Buffer.alloc(LS * LS * 3);
    for (let y = 0; y < LS; y++) {
      const v = y / LS;
      for (let x = 0; x < LS; x++) {
        const u = x / LS;
        const i = (y * LS + x) * 3;
        const oL = luma(oilNoise, i);
        const dL = luma(dampNoise, i);
        // Organic engine-oil thumb/corner soak in lower margins (no hard SVG ovals!)
        const lowerLeftOil =
          Math.max(0, 1 - Math.hypot((u - 0.25) / 0.24, (v - 0.78) / 0.18)) *
          Math.max(0, 0.56 - oL) *
          0.92;
        const lowerRightKero =
          Math.max(0, 1 - Math.hypot((u - 0.78) / 0.22, (v - 0.8) / 0.18)) *
          Math.max(0, 0.58 - dL) *
          0.82;
        const stainAmt = Math.min(0.42, lowerLeftOil + lowerRightKero);
        stained[i] = clampByte(finishedLedger.data[i] * (1 - stainAmt * 0.52));
        stained[i + 1] = clampByte(finishedLedger.data[i + 1] * (1 - stainAmt * 0.6));
        stained[i + 2] = clampByte(finishedLedger.data[i + 2] * (1 - stainAmt * 0.72));
      }
    }
    // Rotate -90 deg (270 CW) to match CreateBox +Y face UV orientation!
    const rotRaw = await sharp(stained, { raw: { width: LS, height: LS, channels: 3 } })
      .rotate(270)
      .removeAlpha()
      .raw()
      .toBuffer();
    await saveRgbWebp("ledger_kerosene_spread_bc.webp", rotRaw, LS, LS, 90);
  }
}

/**
 * 8. Sok's Study Gramophone — 100% Cambodian PHNOM PENH GRAMOPHONE (`ក្រាម៉ូហ្វូន ភ្នំពេញ`)
 *    Chased tarnished brass nameplate, 78 RPM shellac disc (preserving `SOK`, `PHNOM PENH · 1932`,
 *    `78 R.P.M.`) & brass speed governor (`P18`).
 */
async function buildGramophoneTextures() {
  const plaqueW = 512;
  const plaqueH = 256;
  const recLabelS = 320;

  const brassScrew = (x, y) =>
    `<div style="position:absolute;left:${x}px;top:${y}px;width:20px;height:20px;border-radius:50%;` +
    `background:radial-gradient(circle at 36% 32%,#bfa052,#684d18 62%,#241606);border:2px solid #1e1306;box-shadow:0 2px 4px rgba(0,0,0,0.65);z-index:5">` +
    `<div style="position:absolute;left:3px;right:3px;top:7px;height:2.5px;background:#1a1004;transform:rotate(-24deg)"></div></div>`;

  // A. Chased antique brass nameplate (`ក្រាម៉ូហ្វូន ភ្នំពេញ • គ្រឹះស្ថានតន្ត្រីអង្គរ • ១៩២៨`)
  const plaqueHtml = `
    <div style="position:relative;width:${plaqueW}px;height:${plaqueH}px;overflow:hidden;background:#1a130b;padding:10px">
      <div style="position:relative;width:100%;height:100%;border-radius:8px;background:linear-gradient(145deg,#a8853e 0%,#c8a354 48%,#745622 100%);border:4px solid #30200a;box-shadow:inset 0 2px 8px rgba(255,238,184,0.32), inset 0 -4px 10px rgba(20,12,4,0.55);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;padding:14px 36px">
        ${kbachBorderSvg({ width: plaqueW - 20, height: plaqueH - 20, color: "#281a08", accentColor: "#3c280e", style: "angkor", inset: 10, opacity: 0.88 })}
        ${angkorCrestSvg({ width: 76, height: 32, color: "#241608", opacity: 0.92 })}
        <div style="font-family:${FONT_DISPLAY};font-size:38px;line-height:1.2;letter-spacing:0;color:#1b1005;text-shadow:0 1px 0 rgba(255,236,174,0.42)">ក្រាម៉ូហ្វូន ភ្នំពេញ</div>
        <div style="font-family:${FONT_HERITAGE};font-size:19px;line-height:1.3;letter-spacing:0;color:#281808">គ្រឹះស្ថានតន្ត្រីអង្គរ • ១៩២៨</div>
        <div style="width:72%;height:1.8px;background:#2c1d0a;margin:3px 0"></div>
        <div style="font-family:Georgia,serif;font-size:16px;font-weight:700;letter-spacing:3px;color:#241608">PHNOM PENH · MODÈLE IV · 1928</div>
      </div>
      ${brassScrew(28, 28)}
      ${brassScrew(plaqueW - 48, 28)}
      ${brassScrew(28, plaqueH - 48)}
      ${brassScrew(plaqueW - 48, plaqueH - 48)}
    </div>`;

  // B. Center crimson & gold circular paper label for the 78 RPM shellac disc (preserving SOK / PHNOM PENH · 1932 / 78 R.P.M.)
  const recordLabelHtml = `
    <div style="position:relative;width:${recLabelS}px;height:${recLabelS}px;display:flex;align-items:center;justify-content:center;background:transparent">
      <div style="position:relative;width:308px;height:308px;border-radius:50%;overflow:hidden;background:radial-gradient(circle at 46% 42%,#82221c 0%,#641612 62%,#420c0a 100%);border:5px solid #c8a252;box-shadow:inset 0 0 0 7px #641612, inset 0 0 0 9.5px #dfc076, inset 0 0 0 15px #641612, inset 0 0 0 16px rgba(223,192,118,0.52);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:24px 20px 26px;text-align:center">
        <div style="display:flex;flex-direction:column;align-items:center;gap:2px">
          ${angkorCrestSvg({ width: 58, height: 24, color: "#ebd18c", opacity: 0.92 })}
          <div style="font-family:${FONT_HERITAGE};font-size:19px;line-height:1.25;letter-spacing:0;color:#ebd18c">ថាសចម្រៀង សុខ</div>
          <div style="font-family:Georgia,serif;font-size:35px;font-weight:700;letter-spacing:4px;line-height:1.08;color:#f4e2b4">SOK</div>
        </div>
        <!-- Center spindle hole cutout -->
        <div style="width:32px;height:32px;border-radius:50%;background:#181512;border:2.2px solid #c49e4c;flex-shrink:0"></div>
        <div style="display:flex;flex-direction:column;align-items:center;gap:2px">
          <div style="font-family:Georgia,serif;font-size:16px;font-weight:700;letter-spacing:2px;color:#e8cf90">PRIVATE RECORD</div>
          <div style="font-family:Georgia,serif;font-size:17px;font-weight:700;letter-spacing:1.2px;color:#dfc484">PHNOM PENH · 1932</div>
          <div style="font-family:${FONT_LATIN};font-size:14px;font-weight:700;letter-spacing:2px;color:#d4b468">78 R.P.M.</div>
        </div>
      </div>
    </div>`;

  const rendered = await renderLabelsBatch(
    [
      { id: "hmv_plaque", width: plaqueW, height: plaqueH, html: plaqueHtml },
      { id: "rec_label", width: recLabelS, height: recLabelS, html: recordLabelHtml },
    ],
    { scale: 2, concurrency: 2, format: "raw" },
  );

  // Finish chased brass nameplate with Poly Haven `brushed_brass` patina
  {
    const finished = await finishPackagingTexture(rendered.get("hmv_plaque"), {
      substrate: "brushed_brass",
      wear: 0.52,
      seed: "p18_gramophone_phnompenh",
      desaturate: 0.14,
      warmShift: 0.16,
      maxWhite: 214,
    });
    await saveRgbWebp("gramophone_hmv_plaque_bc.webp", finished.data, plaqueW, plaqueH, 90);
  }

  // B. Authentic 78 RPM black shellac disc with concentric micro-grooves + finished crimson/gold Khmer label (1024×1024)
  {
    const S = 1024;
    const cx = S / 2;
    const cy = S / 2;
    const bc = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const i = (y * S + x) * 3;
        const groove = Math.sin(r * 1.85) * 0.5 + 0.5;
        const leadOut = r < 188 && r > 158 ? 0.3 : 1.0;
        const sheen = Math.pow(Math.abs(Math.sin(ang * 2 + 0.6)), 3) * 18;
        const base = 18 + groove * 12 * leadOut + sheen * (r > 155 ? 1 : 0);
        bc[i] = clampByte(base);
        bc[i + 1] = clampByte(base + 1);
        bc[i + 2] = clampByte(base + 2);
        hgt[y * S + x] = r > 158 && r < 498 ? groove * 0.85 : 0.4;
      }
    }

    const finishedLabel = await finishPackagingTexture(rendered.get("rec_label"), {
      substrate: "matte_paper",
      wear: 0.38,
      seed: "p18_sok_record_1932",
      circular: true,
      keepAlpha: true,
      maxWhite: 218,
    });
    const labelPng = await sharp(finishedLabel.data, {
      raw: { width: recLabelS, height: recLabelS, channels: 4 },
    })
      .png()
      .toBuffer();

    await sharp(bc, { raw: { width: S, height: S, channels: 3 } })
      .composite([
        {
          input: labelPng,
          left: Math.round(cx - recLabelS / 2),
          top: Math.round(cy - recLabelS / 2),
        },
      ])
      .webp({ quality: 90, effort: 5 })
      .toFile(path.join(OUT_DIR, "gramophone_record_bc.webp"));
    console.log("  wrote gramophone_record_bc.webp");
    await saveRgbWebp(
      "gramophone_record_n.webp",
      normalFromHeight(hgt, S, S, 2.2, false),
      S,
      S,
      86,
    );
  }

  // C. Engraved antique brass governor speed quadrant dial (512×512)
  {
    const S = 512;
    let ticks = "";
    for (let rpm = 60; rpm <= 90; rpm++) {
      const a = ((rpm - 75) / 15) * 0.95 - Math.PI / 2;
      const major = rpm % 5 === 0;
      const r0 = major ? 142 : 158;
      const r1 = 180;
      ticks += `<line x1="${(256 + Math.cos(a) * r0).toFixed(1)}" y1="${(268 + Math.sin(a) * r0).toFixed(1)}" x2="${(256 + Math.cos(a) * r1).toFixed(1)}" y2="${(268 + Math.sin(a) * r1).toFixed(1)}" stroke="#1e1508" stroke-width="${major ? 4.5 : 1.8}"/>`;
      if (major) {
        ticks += `<text x="${(256 + Math.cos(a) * 116).toFixed(1)}" y="${(276 + Math.sin(a) * 116).toFixed(1)}" text-anchor="middle" font-family="Georgia, serif" font-size="24" font-weight="bold" fill="#1c1306">${rpm}</text>`;
      }
    }
    const svg = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="gb" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#9e7c3e"/>
          <stop offset="50%" stop-color="#be9c56"/>
          <stop offset="100%" stop-color="#6c5120"/>
        </linearGradient>
      </defs>
      <rect width="${S}" height="${S}" fill="url(#gb)"/>
      <rect x="14" y="14" width="${S - 28}" height="${S - 28}" rx="8" fill="none" stroke="#2c1d0a" stroke-width="6"/>
      <path d="M 102 180 A 182 182 0 0 1 410 180" fill="none" stroke="#2c1d0a" stroke-width="3"/>
      ${ticks}
      <text x="256" y="346" text-anchor="middle" font-family="Georgia, serif" font-size="24" font-weight="bold" letter-spacing="3" fill="#201508">SPEED REGULATOR</text>
      <text x="256" y="384" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" letter-spacing="2" fill="#322210">SLOW   ·   78   ·   FAST</text>
      <circle cx="42" cy="42" r="10" fill="#5c4218" stroke="#1e1306" stroke-width="3"/>
      <circle cx="470" cy="42" r="10" fill="#5c4218" stroke="#1e1306" stroke-width="3"/>
      <circle cx="42" cy="470" r="10" fill="#5c4218" stroke="#1e1306" stroke-width="3"/>
      <circle cx="470" cy="470" r="10" fill="#5c4218" stroke="#1e1306" stroke-width="3"/>
    </svg>`);
    const raw = await sharp(svg).removeAlpha().raw().toBuffer();
    const metal = await loadSeamlessMetal("BC", S);
    const out = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);
    for (let i = 0; i < raw.length; i += 3) {
      const mL = luma(metal, i);
      const mod = 0.8 + 0.32 * mL;
      out[i] = clampByte(raw[i] * mod);
      out[i + 1] = clampByte(raw[i + 1] * mod);
      out[i + 2] = clampByte(raw[i + 2] * mod);
      hgt[i / 3] = luma(raw, i) * 0.7 + mL * 0.3;
    }
    await saveRgbWebp("gramophone_governor_bc.webp", out, S, S, 88);
    await saveRgbWebp(
      "gramophone_governor_n.webp",
      normalFromHeight(hgt, S, S, 2.2, false),
      S,
      S,
      86,
    );
  }
}

/**
 * 9. Sok's Investigation Journals A & B, Engraved Khmer Bronze Seal Token,
 *    1930s Service Géographique de l'Indochine Kampong Speu Seal Map,
 *    Incense Bundle Collar & Caltex Lamp Oil Bottle Label (`P17`, `P19`, `P20`, `P21`, `P22`)
 */
async function buildRelicAndDocumentTextures() {
  const realPaperPath = path.join(
    ROOT,
    "art-source/textures/ep1/chanthou-papers/blank_tailor_slip.jpg",
  );

  // Helper: composite high-res SVG ink/parchment over real scanned rag paper + fine linen tooth
  async function compositeAgedPaper(svgBuf, W, H, outName, quality = 92) {
    const raw = await sharp(svgBuf).removeAlpha().raw().toBuffer();
    const lin = await loadRawRgb(matPath("rough_linen", "BC"), W, H);
    const pap = fs.existsSync(realPaperPath) ? await loadRawRgb(realPaperPath, W, H) : null;
    const out = Buffer.alloc(W * H * 3);
    for (let i = 0; i < raw.length; i += 3) {
      const lL = luma(lin, i);
      const lP = pap ? luma(pap, i) : 0.78;
      // Modulate gently so dark iron-gall ink & cross-hatching stay crisp while parchment breathes
      const m = 0.75 + 0.14 * lL + 0.21 * lP;
      out[i] = clampByte(raw[i] * m);
      out[i + 1] = clampByte(raw[i + 1] * m);
      out[i + 2] = clampByte(raw[i + 2] * m);
    }
    await saveRgbWebp(outName, out, W, H, quality);
  }

  // A. Sok's Journal B — Open Desk Drawer Final Instructions (1024×1365 photorealistic aged manuscript)
  {
    const W = 1024;
    const H = 1365;
    let rules = "";
    for (let y = 174; y < H - 80; y += 46) {
      rules += `<line x1="66" y1="${y}" x2="${W - 66}" y2="${y}" stroke="#5b4933" stroke-opacity="0.22" stroke-width="1.35"/>`;
    }
    // Cross-hatched shading helper for realistic pen-and-ink Cambodia Peang water jar
    const peangJar = (cx, cy, labelKm, labelEn, shardSvg) => `
      <g transform="translate(${cx},${cy})" filter="url(#inkB)">
        <!-- Soft cast ground shadow under jar foot -->
        <ellipse cx="6" cy="116" rx="58" ry="12" fill="rgba(42,28,14,0.2)"/>
        <!-- Sculpted glazed Cambodian Peang belly & rolled lip -->
        <path d="M -38 -94 C -46 -84 -42 -72 -58 -52 C -82 -22 -86 34 -68 78 C -56 104 -38 112 -32 114 L 32 114 C 38 112 56 104 68 78 C 86 34 82 -22 58 -52 C 42 -72 46 -84 38 -94 Z"
              fill="rgba(78,56,34,0.1)" stroke="#24180e" stroke-width="2.6"/>
        <!-- Rim & dark recessed water mouth -->
        <ellipse cx="0" cy="-94" rx="42" ry="11" fill="#cbb78f" stroke="#24180e" stroke-width="2.4"/>
        <ellipse cx="0" cy="-94" rx="31" ry="6.5" fill="rgba(26,20,14,0.68)" stroke="#24180e" stroke-width="1.4"/>
        <!-- Shoulder collar ridges & lug ears -->
        <path d="M -52 -58 Q 0 -44 52 -58" fill="none" stroke="#2a1c10" stroke-width="1.8"/>
        <path d="M -62 -42 Q 0 -28 62 -42" fill="none" stroke="#2a1c10" stroke-width="1.2" stroke-dasharray="6 4"/>
        <path d="M -56 -56 C -70 -54 -72 -38 -62 -36" fill="none" stroke="#24180e" stroke-width="2.2"/>
        <path d="M 56 -56 C 70 -54 72 -38 62 -36" fill="none" stroke="#24180e" stroke-width="2.2"/>
        <!-- Fine pen-and-ink cross-hatching along the shadowed right curve (strictly fill="none") -->
        <g fill="none" stroke="#2c1e12" stroke-width="1.05" opacity="0.48">
          <path d="M 32 -38 C 48 -10 52 38 38 86"/>
          <path d="M 44 -32 C 60 -4 64 38 50 84"/>
          <path d="M 54 -22 C 68 4 70 38 58 78"/>
          <path d="M 30 6 L 72 -4 M 34 24 L 74 14 M 32 42 L 72 32 M 26 60 L 66 52 M 20 78 L 56 72"/>
        </g>
        <!-- Water ripple & key shard inset sketch -->
        <ellipse cx="0" cy="24" rx="44" ry="26" fill="rgba(202,184,146,0.62)" stroke="#3e2c1a" stroke-width="1.2" stroke-dasharray="4 3"/>
        ${shardSvg}
        <!-- Handwritten Khmer + index caption beneath jar -->
        <text x="0" y="148" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="22" font-weight="bold" fill="#2a1b10">${labelKm}</text>
        <text x="0" y="172" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#4e3924">${labelEn}</text>
      </g>`;

    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="jbBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#c3b089"/>
          <stop offset="52%" stop-color="#b49d74"/>
          <stop offset="100%" stop-color="#927b55"/>
        </linearGradient>
        <radialGradient id="jbVig" cx="50%" cy="50%" r="70%">
          <stop offset="65%" stop-color="rgba(48,30,12,0)"/>
          <stop offset="100%" stop-color="rgba(38,22,8,0.44)"/>
        </radialGradient>
        <filter id="inkB">
          <feTurbulence type="fractalNoise" baseFrequency="0.065" numOctaves="3" seed="29"/>
          <feDisplacementMap in="SourceGraphic" scale="1.5"/>
        </filter>
        <filter id="stainBlur"><feGaussianBlur stdDeviation="22"/></filter>
        <radialGradient id="dampStain" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(78,52,22,0.22)"/>
          <stop offset="68%" stop-color="rgba(70,46,20,0.12)"/>
          <stop offset="100%" stop-color="rgba(64,42,18,0)"/>
        </radialGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#jbBg)"/>
      <!-- Ledger border, vertical red margin rule & faint ruled lines -->
      <rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="#3c2a18" stroke-opacity="0.45" stroke-width="2.4" filter="url(#inkB)"/>
      <rect x="44" y="44" width="${W - 88}" height="${H - 88}" fill="none" stroke="#3c2a18" stroke-opacity="0.24" stroke-width="1"/>
      <line x1="108" y1="44" x2="108" y2="${H - 44}" stroke="#7b2920" stroke-opacity="0.28" stroke-width="1.6"/>
      ${rules}

      <!-- Header & archival date stamp -->
      <g filter="url(#inkB)">
        <text x="128" y="110" font-family="Khmer Sangam MN, Khmer MN" font-size="40" font-weight="bold" fill="#21160d">ត្រាទី១ · កំណត់ត្រាចុងក្រោយរបស់សុខ</text>
        <text x="128" y="148" font-family="Georgia, serif" font-style="italic" font-size="20" fill="#4b3722">Kampong Speu — Final Instructions · 1932 (Before 03:00)</text>
        <line x1="124" y1="160" x2="${W - 76}" y2="160" stroke="#2c1d11" stroke-width="2"/>

        <!-- Dense iron-gall Khmer instructions -->
        <text x="128" y="212" font-family="Khmer Sangam MN, Khmer MN" font-size="24" fill="#26190f">១. ត្រាសំរឹទ្ធរបស់ជីតា លាក់ក្នុងហិបដែកក្រោមក្ដារបន្ទប់នេះ។</text>
        <text x="128" y="258" font-family="Khmer Sangam MN, Khmer MN" font-size="24" fill="#26190f">២. កូនសោហិបបំបែកជាបីបំណែក ដាក់ក្នុងពាងទឹកក្រោមផ្ទះ និងជង្រុកស្រូវ។</text>
        <text x="128" y="304" font-family="Khmer Sangam MN, Khmer MN" font-size="24" fill="#26190f">៣. ដុតត្រានៅចានធូបមុខក្ដារមឈូស ដោយឈើគូសប្រសិទ្ធីពីអាសនៈជាន់លើ។</text>
        <text x="128" y="350" font-family="Khmer Sangam MN, Khmer MN" font-size="25" font-weight="bold" fill="#6f140f">ហាមងាកក្រោយដាច់ខាត! ទោះឮសំឡេងអ្វីពីក្រោយខ្នង ក៏កុំងាកមើល។</text>
        <text x="128" y="394" font-family="Georgia, serif" font-style="italic" font-size="18.5" fill="#651a14">Burn before the third hour (03:00). Do not turn around — whatever stands behind you.</text>
      </g>

      <!-- Section I: Three engraved Cambodian Peang water jars + 3 detailed key shards -->
      <line x1="124" y1="422" x2="${W - 76}" y2="422" stroke="#533d26" stroke-width="1.2" stroke-dasharray="8 6"/>
      ${peangJar(
        228,
        564,
        "ពាងក្រោមផ្ទះ (១)",
        "Under-house Jar · Bow",
        `<g stroke="#1e140c" stroke-width="2.4" fill="none">
          <circle cx="-12" cy="24" r="13"/><circle cx="-12" cy="24" r="6.5"/>
          <path d="M 1 24 L 26 24 L 22 19 M 26 24 L 20 29"/>
        </g>`,
      )}
      ${peangJar(
        524,
        564,
        "ពាងក្រោយផ្ទះ (២)",
        "Rear Stilt Jar · Shaft",
        `<g stroke="#1e140c" stroke-width="2.5" fill="none">
          <path d="M -28 24 L 28 24 M -22 19 L -28 24 L -22 29"/>
          <line x1="-6" y1="18" x2="-6" y2="30"/><line x1="8" y1="18" x2="8" y2="30"/>
        </g>`,
      )}
      ${peangJar(
        820,
        564,
        "ពាងជង្រុកស្រូវ (៣)",
        "Rice Barn Jar · Teeth",
        `<g stroke="#1e140c" stroke-width="2.4" fill="none">
          <path d="M -26 20 L 24 20 M 4 20 L 4 36 L 12 36 L 12 28 L 19 28 L 19 37 L 25 37 L 25 20"/>
        </g>`,
      )}

      <!-- Section II: Detailed 3/4-perspective etched floor chest + Angkorian bronze seal + burning dish -->
      <line x1="124" y1="770" x2="${W - 76}" y2="770" stroke="#533d26" stroke-width="1.2" stroke-dasharray="8 6"/>
      <g transform="translate(154,812)" filter="url(#inkB)">
        <!-- 3/4 Isometric iron-bound teak chest -->
        <polygon points="10,72 260,72 308,34 62,34" fill="rgba(74,52,30,0.14)" stroke="#23160c" stroke-width="2.6"/>
        <rect x="10" y="72" width="250" height="148" fill="rgba(64,44,24,0.12)" stroke="#23160c" stroke-width="2.8"/>
        <polygon points="260,72 308,34 308,176 260,220" fill="rgba(46,30,16,0.26)" stroke="#23160c" stroke-width="2.6"/>
        <!-- Teak stave joints & hammered iron straps + rivets -->
        <line x1="10" y1="120" x2="260" y2="120" stroke="#2c1d11" stroke-width="1.4"/>
        <line x1="10" y1="168" x2="260" y2="168" stroke="#2c1d11" stroke-width="1.4"/>
        <rect x="46" y="72" width="22" height="148" fill="rgba(34,24,16,0.22)" stroke="#1f140b" stroke-width="2"/>
        <rect x="202" y="72" width="22" height="148" fill="rgba(34,24,16,0.22)" stroke="#1f140b" stroke-width="2"/>
        <polygon points="46,72 68,72 114,34 92,34" fill="rgba(34,24,16,0.2)" stroke="#1f140b" stroke-width="1.6"/>
        <polygon points="202,72 224,72 270,34 248,34" fill="rgba(34,24,16,0.2)" stroke="#1f140b" stroke-width="1.6"/>
        <!-- Rivet dots & warded iron keyhole plate -->
        <g fill="#1f140b">
          <circle cx="57" cy="92" r="3"/><circle cx="57" cy="144" r="3"/><circle cx="57" cy="196" r="3"/>
          <circle cx="213" cy="92" r="3"/><circle cx="213" cy="144" r="3"/><circle cx="213" cy="196" r="3"/>
        </g>
        <rect x="114" y="106" width="42" height="58" rx="4" fill="rgba(28,18,10,0.18)" stroke="#1e130a" stroke-width="2.2"/>
        <circle cx="135" cy="126" r="6" fill="#1e130a"/>
        <polygon points="132,130 138,130 140,152 130,152" fill="#1e130a"/>
        <!-- Cross-hatching on side wall -->
        <g stroke="#24170d" stroke-width="1" opacity="0.55">
          <line x1="266" y1="84" x2="304" y2="54"/><line x1="266" y1="108" x2="304" y2="78"/>
          <line x1="266" y1="132" x2="304" y2="102"/><line x1="266" y1="156" x2="304" y2="126"/>
          <line x1="266" y1="180" x2="304" y2="150"/><line x1="266" y1="202" x2="304" y2="172"/>
        </g>
        <text x="150" y="256" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="22" font-weight="bold" fill="#26190f">ហិបដែកក្រោមក្ដារជាន់</text>
        <text x="150" y="280" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#4f3923">Iron Chest Beneath Study Floorboards</text>
      </g>

      <!-- Etched Angkorian Bronze Seal Medallion + Flame Ritual Diagram -->
      <g transform="translate(716,928)" filter="url(#inkB)">
        <!-- Ornate lotus bronze token illustration in crimson-brown ink -->
        <circle cx="0" cy="-12" r="82" fill="rgba(116,32,20,0.08)" stroke="#681812" stroke-width="3.2"/>
        <circle cx="0" cy="-12" r="71" fill="none" stroke="#681812" stroke-width="1.3" stroke-dasharray="4 4"/>
        <circle cx="0" cy="-12" r="56" fill="none" stroke="#681812" stroke-width="1.6"/>
        <circle cx="0" cy="-12" r="32" fill="none" stroke="#681812" stroke-width="1.8"/>
        <!-- 8 Angkorian lotus petals radiating around seal -->
        <g stroke="#681812" stroke-width="1.6" fill="none">
          <path d="M 0 -68 Q 14 -50 0 -44 Q -14 -50 0 -68 Z"/>
          <path d="M 0 44 Q 14 26 0 20 Q -14 26 0 44 Z"/>
          <path d="M -56 -12 Q -38 -26 -32 -12 Q -38 2 -56 -12 Z"/>
          <path d="M 56 -12 Q 38 -26 32 -12 Q 38 2 56 -12 Z"/>
          <path d="M -40 -52 Q -22 -42 -22 -34 Q -36 -34 -40 -52 Z"/>
          <path d="M 40 -52 Q 22 -42 22 -34 Q 36 -34 40 -52 Z"/>
          <path d="M -40 28 Q -22 18 -22 10 Q -36 10 -40 28 Z"/>
          <path d="M 40 28 Q 22 18 22 10 Q 36 10 40 28 Z"/>
        </g>
        <text x="0" y="0" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="34" font-weight="bold" fill="#681812">ត្រា</text>
        <!-- Flames & smoke curling up from the seal -->
        <path d="M -38 -96 C -48 -126 -20 -138 -26 -166 M 0 -100 C 12 -134 -12 -152 4 -184 M 36 -94 C 48 -122 24 -138 32 -162"
              fill="none" stroke="#7d1f14" stroke-width="2" stroke-linecap="round" opacity="0.78"/>
        <text x="0" y="106" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="22" font-weight="bold" fill="#681812">ដុតត្រាសំរឹទ្ធ (ត្រាទី ១)</text>
        <text x="0" y="130" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#5e241b">Burn Bronze Seal · Face the Coffin</text>
      </g>

      <!-- Signature, fold crease & authentic damp foxing / ink blot stains -->
      <g filter="url(#inkB)">
        <text x="128" y="1226" font-family="Khmer Sangam MN, Khmer MN" font-size="24" fill="#2c1e12">បន្ទាប់ពីបំបែកត្រានេះ → យកផែនទីទៅវត្តភូមិ (នៅសល់ត្រា ៤ ទៀត)។</text>
        <text x="640" y="1282" font-family="Khmer Sangam MN, Khmer MN" font-size="32" font-weight="bold" fill="#22160c">— សុខ · ឆ្នាំ ១៩៣២</text>
      </g>
      <!-- Horizontal center fold crease -->
      <rect x="0" y="676" width="${W}" height="10" fill="rgba(46,30,14,0.2)"/>
      <rect x="0" y="686" width="${W}" height="3" fill="rgba(246,232,202,0.22)"/>
      <!-- Organic blurred damp water stains & subtle foxing specks -->
      <ellipse cx="148" cy="1175" rx="145" ry="92" fill="url(#dampStain)" filter="url(#stainBlur)"/>
      <circle cx="888" cy="164" r="68" fill="none" stroke="rgba(74,48,20,0.16)" stroke-width="5" filter="url(#inkB)"/>
      <circle cx="888" cy="164" r="64" fill="url(#dampStain)"/>
      <circle cx="678" cy="398" r="5" fill="rgba(34,20,10,0.38)" filter="url(#inkB)"/>
      <circle cx="690" cy="406" r="2.5" fill="rgba(34,20,10,0.32)"/>
      <rect width="${W}" height="${H}" fill="url(#jbVig)"/>
    </svg>`);
    await compositeAgedPaper(svg, W, H, "sok_journal_b_bc.webp", 92);
  }

  // B. Sok's Wall Journal A — Hidden Behind Study Wall Plank (1024×1536 photorealistic chronicle)
  {
    const W = 1024;
    const H = 1536;
    let rules = "";
    for (let y = 186; y < H - 84; y += 48) {
      rules += `<line x1="68" y1="${y}" x2="${W - 68}" y2="${y}" stroke="#594630" stroke-opacity="0.22" stroke-width="1.35"/>`;
    }
    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="jaBg" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stop-color="#c4b087"/>
          <stop offset="50%" stop-color="#b19a70"/>
          <stop offset="100%" stop-color="#8b744f"/>
        </linearGradient>
        <radialGradient id="jaVig" cx="50%" cy="50%" r="70%">
          <stop offset="62%" stop-color="rgba(46,28,12,0)"/>
          <stop offset="100%" stop-color="rgba(34,20,8,0.48)"/>
        </radialGradient>
        <filter id="inkA">
          <feTurbulence type="fractalNoise" baseFrequency="0.062" numOctaves="3" seed="41"/>
          <feDisplacementMap in="SourceGraphic" scale="1.5"/>
        </filter>
        <filter id="stainBlurA"><feGaussianBlur stdDeviation="24"/></filter>
        <radialGradient id="dampA" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(76,50,22,0.24)"/>
          <stop offset="68%" stop-color="rgba(68,44,18,0.11)"/>
          <stop offset="100%" stop-color="rgba(60,38,16,0)"/>
        </radialGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#jaBg)"/>
      <rect x="34" y="34" width="${W - 68}" height="${H - 68}" fill="none" stroke="#3c2a18" stroke-opacity="0.46" stroke-width="2.5" filter="url(#inkA)"/>
      <rect x="44" y="44" width="${W - 88}" height="${H - 88}" fill="none" stroke="#3c2a18" stroke-opacity="0.22" stroke-width="1"/>
      <line x1="108" y1="44" x2="108" y2="${H - 44}" stroke="#7b2920" stroke-opacity="0.3" stroke-width="1.6"/>
      ${rules}

      <!-- Title & dense authentic Khmer chronicle -->
      <g filter="url(#inkA)">
        <text x="128" y="114" font-family="Khmer Sangam MN, Khmer MN" font-size="42" font-weight="bold" fill="#21160d">សៀវភៅកំណត់ហេតុគ្រួសារ · សុខ</text>
        <text x="128" y="156" font-family="Georgia, serif" font-style="italic" font-size="21" fill="#4c3721">To Whoever Keeps My Vigil — Chronicle of the 1910 Bargain</text>
        <line x1="124" y1="168" x2="${W - 76}" y2="168" stroke="#2c1d11" stroke-width="2.2"/>

        <text x="128" y="226" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#271a0f">ឆ្នាំ ១៩១០ · ឆ្នាំទុរ្ភិក្ស — ជីតា «ជា» យកប្រអប់ស្លាប្រាក់ទៅខ្ទមអ្នកតាក្នុងព្រៃ។</text>
        <text x="128" y="274" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#271a0f">គាត់ត្រឡប់មកផ្ទះវិញ ជាមួយដីមួយប្រអប់ និងពាក្យសន្យាដូរជីវិតបួនជំនាន់។</text>
        <text x="128" y="322" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#271a0f">យើងបានដី បានស្រូវ និងផ្ទះនេះ — ប៉ុន្តែអ្នកតាមកទារជីវិតម្នាក់ម្ដងៗ។</text>
        <text x="128" y="370" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#271a0f">១៩១០៖ ជីតាជា · ១៩១១៖ ឪពុកឈុន · ១៩២០៖ ប្អូនស្រីកញ្ញានៅក្នុងទឹក។</text>
        <text x="128" y="418" font-family="Khmer Sangam MN, Khmer MN" font-size="26" font-weight="bold" fill="#6f140f">កិច្ចសន្យាភ្ជាប់ដោយត្រាប្រាំតាមដងទន្លេ — បំបែកទាំងប្រាំ ទើបរួចបំណុល។</text>
      </g>

      <!-- Detailed pen-and-ink engraving of the Forest Neak Ta Shrine under Banyan Canopy -->
      <g transform="translate(132,468)" filter="url(#inkA)">
        <rect x="0" y="0" width="760" height="390" fill="rgba(68,48,26,0.06)" stroke="#3e2c1a" stroke-width="1.8"/>
        <!-- Fine ink sky hatching & tangled banyan canopy (strictly fill="none"!) -->
        <g fill="none" stroke="#342314" stroke-width="1.35" opacity="0.62">
          <path d="M 18 76 C 110 24 230 34 318 68 C 420 18 590 26 738 72"/>
          <path d="M 38 98 C 148 56 266 64 360 94 C 474 48 616 62 722 104"/>
          <path d="M 24 54 C 95 36 164 44 242 60 M 498 46 C 578 32 652 38 730 58"/>
          <path d="M 62 52 C 74 130 58 220 76 340 M 88 64 C 94 150 82 240 98 342"/>
          <path d="M 654 58 C 642 140 658 232 644 344 M 686 68 C 676 156 690 246 672 344"/>
          <path d="M 122 86 C 146 156 124 218 142 292 M 618 82 C 598 154 614 220 598 286"/>
          <!-- Fine etched foliage clusters & grass tufts -->
          <path d="M 46 352 L 52 332 M 58 352 L 66 336 M 192 350 L 188 334 M 204 352 L 212 335 M 542 352 L 538 332 M 556 352 L 566 334 M 692 350 L 700 330"/>
        </g>
        <!-- Carved wooden Neak Ta shrine on stilt pillars with tiered Khmer gable roof -->
        <g stroke="#22150b" fill="none">
          <!-- Tiered pagoda-style shrine roof & Naga finials -->
          <polygon points="380,68 262,148 498,148" fill="rgba(52,34,18,0.16)" stroke-width="2.6"/>
          <polygon points="380,96 292,148 468,148" fill="rgba(52,34,18,0.1)" stroke-width="1.6"/>
          <path d="M 380 68 L 380 42 M 262 148 Q 246 142 252 128 M 498 148 Q 514 142 508 128" stroke-width="2.4"/>
          <!-- Roof tile cross-hatching -->
          <path d="M 332 102 L 428 102 M 308 120 L 452 120 M 284 136 L 476 136" stroke-width="1.1" opacity="0.65"/>
          <!-- Shrine chamber & dark guardian stone silhouette inside -->
          <rect x="292" y="148" width="176" height="106" fill="rgba(34,22,12,0.14)" stroke-width="2.4"/>
          <path d="M 358 250 C 356 218 362 192 380 184 C 398 192 404 218 402 250 Z" fill="rgba(30,18,10,0.62)" stroke-width="1.8"/>
          <circle cx="380" cy="176" r="11" fill="rgba(30,18,10,0.68)"/>
          <!-- Offering ledge & incense wisps -->
          <rect x="274" y="254" width="212" height="14" fill="rgba(56,36,18,0.22)" stroke-width="2.2"/>
          <path d="M 318 252 L 318 232 M 325 252 L 325 228 M 436 252 L 436 232" stroke-width="1.6"/>
          <path d="M 322 224 C 314 204 332 190 324 170 M 436 226 C 444 206 428 192 436 172" stroke-width="1.2" opacity="0.6"/>
          <!-- Stilt posts & forest undergrowth -->
          <rect x="306" y="268" width="14" height="86" fill="rgba(46,30,14,0.22)" stroke-width="2"/>
          <rect x="440" y="268" width="14" height="86" fill="rgba(46,30,14,0.22)" stroke-width="2"/>
          <path d="M 34 354 Q 190 342 380 356 T 726 350" stroke-width="2.2"/>
        </g>
        <!-- Engraved Silver Betel Box inset (lower left) -->
        <g transform="translate(152,296)" stroke="#24170c" fill="none">
          <ellipse cx="0" cy="0" rx="46" ry="18" fill="rgba(96,74,46,0.16)" stroke-width="2"/>
          <path d="M -46 0 L -42 28 C -30 42 30 42 42 28 L 46 0" stroke-width="2"/>
          <path d="M -30 14 Q 0 24 30 14" stroke-width="1.2"/>
          <text x="0" y="64" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="14" fill="#3a2816">Betel Box (1910)</text>
        </g>
        <text x="588" y="376" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#3c2917">ខ្ទមអ្នកតាក្នុងព្រៃ · ១៩១០</text>
      </g>

      <!-- Bloodline Debt Ledger (4 Generations — 3 crossed out, 4th circled in urgent crimson) -->
      <g transform="translate(128,916)" filter="url(#inkA)">
        <text x="0" y="0" font-family="Khmer Sangam MN, Khmer MN" font-size="26" font-weight="bold" fill="#24170d">បញ្ជីជីវិតទាំងបួន (Four Blood Payments):</text>
        <g transform="translate(0,26)" font-family="Khmer Sangam MN, Khmer MN" font-size="24">
          <!-- Name 1: Chea -->
          <rect x="0" y="10" width="174" height="106" fill="rgba(54,36,18,0.07)" stroke="#382616" stroke-width="1.8"/>
          <text x="87" y="48" text-anchor="middle" fill="#2c1d10">១. ជា (Chea)</text>
          <text x="87" y="84" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#523b24">1910 · Paid</text>
          <line x1="16" y1="22" x2="158" y2="104" stroke="#6f1712" stroke-width="3.2"/>
          <line x1="158" y1="22" x2="16" y2="104" stroke="#6f1712" stroke-width="2.4" opacity="0.72"/>

          <!-- Name 2: Chhun -->
          <rect x="196" y="10" width="174" height="106" fill="rgba(54,36,18,0.07)" stroke="#382616" stroke-width="1.8"/>
          <text x="283" y="48" text-anchor="middle" fill="#2c1d10">២. ឈុន (Chhun)</text>
          <text x="283" y="84" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#523b24">1911 · Paid</text>
          <line x1="212" y1="22" x2="354" y2="104" stroke="#6f1712" stroke-width="3.2"/>
          <line x1="354" y1="22" x2="212" y2="104" stroke="#6f1712" stroke-width="2.4" opacity="0.72"/>

          <!-- Name 3: Kanha -->
          <rect x="392" y="10" width="174" height="106" fill="rgba(54,36,18,0.07)" stroke="#382616" stroke-width="1.8"/>
          <text x="479" y="48" text-anchor="middle" fill="#2c1d10">៣. កញ្ញា (Kanha)</text>
          <text x="479" y="84" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#523b24">1920 · Paid</text>
          <line x1="408" y1="22" x2="550" y2="104" stroke="#6f1712" stroke-width="3.2"/>
          <line x1="550" y1="22" x2="408" y2="104" stroke="#6f1712" stroke-width="2.4" opacity="0.72"/>

          <!-- Name 4: Remaining (Crimson urgency) -->
          <rect x="588" y="10" width="176" height="106" fill="rgba(126,24,18,0.1)" stroke="#7c1610" stroke-width="2.6"/>
          <text x="676" y="54" text-anchor="middle" font-weight="bold" fill="#7c1610">៤. អ្នកបន្តវេន</text>
          <text x="676" y="88" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="18" fill="#7c1610">7th Night · Due</text>
        </g>

        <!-- River diagram of the 5 Seals -->
        <text x="0" y="210" font-family="Khmer Sangam MN, Khmer MN" font-size="25" font-weight="bold" fill="#24170d">ត្រាទាំងប្រាំតាមព្រែកត្នោត (Five River Seals):</text>
        <path d="M 16 286 C 142 232 278 332 418 270 C 542 214 648 312 754 248"
              fill="none" stroke="#3c4c50" stroke-width="10" stroke-opacity="0.52"/>
        <path d="M 16 286 C 142 232 278 332 418 270 C 542 214 648 312 754 248"
              fill="none" stroke="#22160c" stroke-width="1.6" stroke-dasharray="6 5"/>
        <g stroke="#6c1812" stroke-width="2.8" fill="#c2ad84">
          <circle cx="90" cy="264" r="18"/><text x="90" y="271" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#6c1812" stroke="none">I</text>
          <circle cx="242" cy="288" r="18"/><text x="242" y="295" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#6c1812" stroke="none">II</text>
          <circle cx="408" cy="272" r="18"/><text x="408" y="279" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#6c1812" stroke="none">III</text>
          <circle cx="566" cy="264" r="18"/><text x="566" y="271" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#6c1812" stroke="none">IV</text>
          <circle cx="708" cy="262" r="18"/><text x="708" y="269" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#6c1812" stroke="none">V</text>
        </g>
        <text x="90" y="330" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#322114">ផ្ទះគ្រួសារ</text>
        <text x="242" y="330" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#322114">វត្តភូមិ</text>
        <text x="408" y="330" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#322114">គ្លីនិកទឹក</text>
        <text x="566" y="330" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#322114">កំពង់ចម្លង</text>
        <text x="708" y="330" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#322114">ខ្ទមព្រៃ</text>

        <text x="0" y="422" font-family="Khmer Sangam MN, Khmer MN" font-size="23" fill="#2c1d11">«ស្ដាប់ថាសសំឡេងរបស់ពូ កូនសោតុនៅកន្លែងដូនតាថែរក្សា។»</text>
        <text x="518" y="486" font-family="Khmer Sangam MN, Khmer MN" font-size="30" font-weight="bold" fill="#22160c">— សុខ · ១៩៣២</text>
      </g>

      <!-- Soft blurred damp stains & ink drops -->
      <rect x="0" y="758" width="${W}" height="12" fill="rgba(42,26,12,0.22)"/>
      <rect x="0" y="770" width="${W}" height="3" fill="rgba(246,232,202,0.2)"/>
      <ellipse cx="834" cy="1096" rx="140" ry="90" fill="url(#dampA)" filter="url(#stainBlurA)"/>
      <ellipse cx="140" cy="1410" rx="165" ry="96" fill="url(#dampA)" filter="url(#stainBlurA)"/>
      <circle cx="842" cy="404" r="5" fill="rgba(34,20,10,0.4)" filter="url(#inkA)"/>
      <rect width="${W}" height="${H}" fill="url(#jaVig)"/>
    </svg>`);
    await compositeAgedPaper(svg, W, H, "sok_journal_a_bc.webp", 92);
  }

  // C. Museum-grade 1024×1024 Sculpted Bas-Relief Antique Khmer Cast-Bronze Seal Token (`ត្រាសំរឹទ្ធ`)
  //    True continuous 3D heightfield -> cavity AO + hand-rubbed bronze wear + verdigris in recesses
  //    + real scanned `T_ep2_bronze_patina` & Poly Haven `metal_plate` / `rust_coarse_01` casting pits!
  {
    const S = 1024;
    const cx = S / 2;
    const cy = S / 2;
    const R = S * 0.485;

    // 1. Rasterize raised central Khmer sacred emblem (`ត្រា` + traditional Unalom spire + dots)
    //    and blur slightly to create real beveled 3D cast-metal relief edges (NEVER flat 2D ink!)
    const glyphSvg =
      Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${S}" height="${S}" fill="#000000"/>
      <!-- Traditional sacred Khmer Unalom protective spire above the central glyph -->
      <path d="M ${cx} ${cy - 86} C ${cx - 18} ${cy - 76} ${cx + 18} ${cy - 66} ${cx - 12} ${cy - 56} C ${cx + 12} ${cy - 48} ${cx - 8} ${cy - 40} ${cx} ${cy - 34}"
            fill="none" stroke="#ffffff" stroke-width="9" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy - 98}" r="7" fill="#ffffff"/>
      <!-- Bold ceremonial Khmer glyph ត្រា (Seal) in raised relief -->
      <text x="${cx}" y="${cy + 36}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="112" font-weight="bold" fill="#ffffff">ត្រា</text>
      <!-- Three traditional protective triad dots below -->
      <circle cx="${cx - 32}" cy="${cy + 78}" r="7.5" fill="#ffffff"/>
      <circle cx="${cx}" cy="${cy + 88}" r="9.5" fill="#ffffff"/>
      <circle cx="${cx + 32}" cy="${cy + 78}" r="7.5" fill="#ffffff"/>
    </svg>`);
    const glyphBevel = await sharp(glyphSvg).blur(2.4).greyscale().raw().toBuffer();

    const patinaPath = path.join(ROOT, "art-source/textures/ep2/T_ep2_bronze_patina_BC.png");
    const patinaRaw = fs.existsSync(patinaPath)
      ? await loadRawRgb(patinaPath, S)
      : await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
    const plate = await loadSeamlessMetal("BC", S);
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
    const plateN = await loadSeamlessMetal("N", S);

    const smoothstep = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const ridge = (dist, width) => Math.max(0, 1 - (dist / width) ** 2);

    // 2. Sculpt continuous 3D cast-bronze relief heightfield H(x, y) in [0..1]
    const hgt = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const dy = (y - cy) / R;
      for (let x = 0; x < S; x++) {
        const dx = (x - cx) / R;
        const r = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        const i3 = (y * S + x) * 3;
        const pL = luma(plate, i3);
        const rL = luma(rust, i3);

        // Subtle organic cast-metal hammer irregularities & hand-forged rim wobble
        const rimWobble = 0.0045 * Math.sin(ang * 7 + 0.4) + 0.0025 * Math.cos(ang * 19 - 1.1);
        const rr = r + rimWobble;

        // Base cast bronze plate + subtle hammer peening + casting micro-pits
        const castPit = Math.max(0, 0.34 - rL) * 0.42;
        let h = 0.24 + (pL - 0.5) * 0.08 - castPit;

        // (a) Heavy rolled antique outer cast rim (r = 0.90..1.00) with twin inner step ledges
        if (rr > 0.885 && rr <= 1.02) {
          const rimProfile = Math.sin(Math.max(0, Math.min(1, (rr - 0.895) / 0.105)) * Math.PI);
          h = Math.max(h, 0.32 + rimProfile * 0.54);
        }
        // Subtle recessed channel ring inside rim
        h -= ridge(Math.abs(rr - 0.89), 0.018) * 0.14;

        // (b) 48 sculpted 3D bronze pearl beads in the outer beaded ring (r = 0.815..0.875)
        const beadCenterR = 0.845;
        const beadCount = 48;
        const beadStep = (Math.PI * 2) / beadCount;
        const localAng = (((ang % beadStep) + beadStep) % beadStep) - beadStep * 0.5;
        const beadDist = Math.hypot(rr - beadCenterR, localAng * beadCenterR);
        if (beadDist < 0.026) {
          const dome = Math.sqrt(Math.max(0, 1 - (beadDist / 0.026) ** 2));
          h = Math.max(h, 0.26 + dome * 0.46);
        }
        // Twin raised twisted-rope / fillet collars framing the pearl ring & kbach frieze
        h += ridge(Math.abs(rr - 0.802), 0.015) * 0.34 * (0.82 + 0.18 * Math.sin(ang * 96));
        h += ridge(Math.abs(rr - 0.642), 0.014) * 0.32 * (0.85 + 0.15 * Math.cos(ang * 72));

        // (c) Intricate Angkorian `Kbach Chan` (ក្បាច់ចន្ទន៍) 16-motif carved floral scrollwork band (r = 0.655..0.788)
        if (rr > 0.648 && rr < 0.796) {
          const kCount = 16;
          const kStep = (Math.PI * 2) / kCount;
          const ka = ((((ang + kStep * 0.5) % kStep) + kStep) % kStep) - kStep * 0.5;
          const u = ka / (kStep * 0.5); // -1..+1 across motif
          const v = (rr - 0.652) / (0.792 - 0.652); // 0..1 radial
          // Sculpted Khmer diamond-petal medallion + twin curling flame volutes
          const diamondDist = Math.abs(u) * 0.92 + Math.abs(v - 0.5) * 1.45;
          const jewel = smoothstep(0.62, 0.16, diamondDist) * 0.38;
          const jewelRidge = ridge(Math.abs(diamondDist - 0.58), 0.14) * 0.28;
          // Curling scroll vines flanking each diamond
          const scrollArc = Math.abs(v - (0.5 + 0.28 * Math.sin(u * Math.PI * 1.5)));
          const scrollVine = ridge(scrollArc, 0.13) * 0.24;
          const rosetteCenter = Math.hypot(u * 0.75, (v - 0.5) * 1.1);
          const centerPip = smoothstep(0.24, 0.04, rosetteCenter) * 0.24;
          h = Math.max(h, 0.2 + jewel + jewelRidge * 0.7 + scrollVine + centerPip);
        }

        // (d) Layered 16-petal Angkorian Sacred Lotus Mandala (8 back + 8 overlapping front ogee petals, r = 0.275..0.635)
        if (rr > 0.26 && rr < 0.64) {
          const evalLotusLayer = (offsetAng, rStart, rEnd, heightScale) => {
            const pCount = 8;
            const pStep = (Math.PI * 2) / pCount;
            const pa = ((((ang + offsetAng + pStep * 0.5) % pStep) + pStep) % pStep) - pStep * 0.5;
            const u = pa / (pStep * 0.5); // -1..+1
            const t = (rr - rStart) / (rEnd - rStart); // 0 base -> 1 pointed Khmer ogee tip
            if (t < 0 || t > 1) return 0;
            // Authentic Angkorian lotus petal silhouette: broad curved shoulder tapering to flame ogee tip
            const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.94 - 0.32 * t * t);
            const normU = Math.abs(u) / Math.max(0.03, halfW);
            if (normU >= 1.0) return 0;
            // Sculpted convex petal dome + raised center spine rib + curled embossed border margin
            const dome = Math.sqrt(Math.max(0, 1 - normU * normU));
            const centerRib = Math.exp(-Math.pow(normU / 0.16, 2)) * 0.24 * (1 - t * 0.25);
            const borderLip = Math.exp(-Math.pow((normU - 0.82) / 0.14, 2)) * 0.22;
            const fineVeins =
              Math.pow(Math.cos(normU * Math.PI * 5 + t * 2.2) * 0.5 + 0.5, 2) * 0.06;
            const tipFlame = smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.88, t);
            return (0.14 + dome * 0.3 + centerRib + borderLip + fineVeins) * tipFlame * heightScale;
          };
          const backPetal = evalLotusLayer(Math.PI / 8, 0.28, 0.625, 0.86);
          const frontPetal = evalLotusLayer(0, 0.275, 0.605, 1.08);
          // Front petals physically overlap and rise above back petals
          const petalH = frontPetal > 0.04 ? 0.22 + frontPetal : 0.2 + backPetal;
          h = Math.max(h, petalH);
        }

        // (e) Stepped Inner Sacred Seal Boss Ring (r = 0.235..0.285) with fine radial chisel notches
        const bossCollar = ridge(Math.abs(rr - 0.264), 0.022);
        if (bossCollar > 0) {
          const hatch = 0.84 + 0.16 * Math.sin(ang * 64);
          h = Math.max(h, 0.28 + bossCollar * 0.44 * hatch);
        }
        // Subtle recessed inner seal well (r < 0.245) + high-relief cast Khmer emblem (`ត្រា` + Unalom)
        if (rr < 0.25) {
          h = 0.2 + (pL - 0.5) * 0.07 - castPit * 0.8;
          const gVal = glyphBevel[y * S + x] / 255;
          if (gVal > 0.02) {
            const raised = Math.pow(gVal, 0.72) * 0.56;
            h += raised;
          }
        }

        // Outer edge falloff outside cast disc
        if (rr > 0.995) {
          const outFade = smoothstep(1.02, 0.995, rr);
          h *= outFade;
        }
        hgt[y * S + x] = Math.max(0, Math.min(1, h));
      }
    }

    // 3. Physically-based bronze albedo synthesis from heightfield (multi-radius Cavity AO + Edge Wear + Verdigris)
    const out = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const idx = y * S + x;
        const i3 = idx * 3;
        const h = hgt[idx];

        // Multi-radius neighborhood average for genuine sculptural cavity AO & high-point polish
        let avg = 0;
        let samples = 0;
        for (const rad of [3, 8, 16]) {
          for (const [ox, oy] of [
            [rad, 0],
            [-rad, 0],
            [0, rad],
            [0, -rad],
            [rad, rad],
            [-rad, -rad],
            [rad, -rad],
            [-rad, rad],
          ]) {
            const sx = Math.max(0, Math.min(S - 1, x + ox));
            const sy = Math.max(0, Math.min(S - 1, y + oy));
            avg += hgt[sy * S + sx];
            samples++;
          }
        }
        avg /= samples;

        const cavity = Math.max(0, Math.min(1, (avg - h) * 5.2 + Math.max(0, 0.34 - h) * 1.4));
        const convex = Math.max(0, Math.min(1, (h - avg) * 4.5 + Math.max(0, h - 0.56) * 1.35));

        const pL = luma(plate, i3);
        const rL = luma(rust, i3);
        const patR = patinaRaw[i3];
        const patG = patinaRaw[i3 + 1];
        const patB = patinaRaw[i3 + 2];

        // Base aged antique Khmer bronze alloy (blends real `T_ep2_bronze_patina` + warm dark cast bronze)
        let br = 128 * (0.72 + 0.38 * pL) * 0.65 + patR * 0.58;
        let bg = 94 * (0.72 + 0.38 * pL) * 0.65 + patG * 0.52;
        let bb = 44 * (0.72 + 0.38 * pL) * 0.65 + patB * 0.44;

        // Hand-rubbed warm golden-bronze patina on raised relief ridges, lotus tips, beads & Khmer script!
        br = br * (1 - convex * 0.62) + (214 + 28 * pL) * (convex * 0.62);
        bg = bg * (1 - convex * 0.62) + (168 + 24 * pL) * (convex * 0.62);
        bb = bb * (1 - convex * 0.62) + (82 + 16 * pL) * (convex * 0.62);

        // Deep chocolate-black oxidation inside every carved groove & undercut shadow
        const darkOx = Math.min(0.86, cavity * 0.88);
        br *= 1 - darkOx * 0.78;
        bg *= 1 - darkOx * 0.78;
        bb *= 1 - darkOx * 0.75;

        // Authentic natural copper-carbonate verdigris settling organically in deep damp recesses
        const verdiMask = Math.max(0, Math.min(0.58, cavity * 0.82 * Math.max(0, 0.62 - rL) * 1.9));
        br = br * (1 - verdiMask) + 64 * verdiMask;
        bg = bg * (1 - verdiMask) + 108 * verdiMask;
        bb = bb * (1 - verdiMask) + 86 * verdiMask;

        // Subtle overhead micro-directional shading so every carved curve reads crisply even under dim light
        const dxH = hgt[y * S + Math.min(S - 1, x + 2)] - hgt[y * S + Math.max(0, x - 2)];
        const dyH = hgt[Math.min(S - 1, y + 2) * S + x] - hgt[Math.max(0, y - 2) * S + x];
        const microLight = Math.max(0.76, Math.min(1.24, 1.0 - dxH * 0.65 - dyH * 0.95));

        out[i3] = clampByte(br * microLight);
        out[i3 + 1] = clampByte(bg * microLight);
        out[i3 + 2] = clampByte(bb * microLight);
      }
    }

    await saveRgbWebp("khmer_bronze_token_bc.webp", out, S, S, 92);
    const reliefN = normalFromHeight(hgt, S, S, 5.2, false);
    await saveRgbWebp("khmer_bronze_token_n.webp", blendNormals(reliefN, plateN, 0.32), S, S, 88);
  }

  // D. (sok_seal_map moved to tools/build-ending-papers.mjs)

  // E & F. Textured Cambodian Incense Collar (`ធូបក្រអូប អង្គរ`, 256×256) &
  //        Oil-Soaked Kampuchea Tela Lamp Oil Bottle Label (`ប្រេងកាតចង្កៀង តេលា`, 512×256)
  //        Rendered in headless Chrome + real Poly Haven rag/mulberry paper & organic oil stains!
  {
    const lotusSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="54" height="32" viewBox="0 0 60 36">
      <g fill="#e4c268" stroke="#4c100c" stroke-width="0.6">
        <path d="M30 4 C34 11 36 18 30 26 C24 18 26 11 30 4 Z"/>
        <path d="M30 26 C20 22 14 14 16 8 C23 11 27 18 30 26 Z"/>
        <path d="M30 26 C40 22 46 14 44 8 C37 11 33 18 30 26 Z"/>
        <path d="M30 27 C17 27 8 22 6 16 C14 17 22 21 30 27 Z"/>
        <path d="M30 27 C43 27 52 22 54 16 C46 17 38 21 30 27 Z"/>
        <rect x="14" y="29" width="32" height="2.4" rx="1"/>
      </g>
    </svg>`;

    const incenseHtml = `
      <div style="position:relative;width:256px;height:256px;overflow:hidden;background:radial-gradient(ellipse 84% 78% at 50% 48%,#8f1e18 0%,#6e1410 62%,#4a0c0a 100%);display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:18px 16px;text-align:center">
        ${kbachBorderSvg({ width: 256, height: 256, color: "#e4be58", accentColor: "#f2d88a", style: "angkor", inset: 9, opacity: 0.9 })}
        <!-- Top & bottom traditional gilt bands -->
        <div style="width:100%;height:12px;border-top:1.5px solid #e4be58;border-bottom:1.5px solid #e4be58;background:repeating-linear-gradient(90deg,rgba(228,190,88,0.28) 0 6px,transparent 6px 12px);position:relative;z-index:2"></div>
        <div style="position:relative;z-index:3;display:flex;flex-direction:column;align-items:center;gap:4px">
          ${lotusSvg}
          <div style="font-family:${FONT_DISPLAY};font-size:32px;line-height:1.22;letter-spacing:0;color:#f4dd96;text-shadow:0 2px 4px rgba(18,4,2,0.72)">ធូបក្រអូប អង្គរ</div>
          <div style="font-family:${FONT_HERITAGE};font-size:17px;line-height:1.32;letter-spacing:0;color:#edd082">ឈើចន្ទន៍គ្រឹស្នា</div>
          <div style="width:140px;height:1.2px;background:rgba(232,196,104,0.65);margin:2px 0"></div>
          <div style="font-family:${FONT_BODY};font-size:12px;line-height:1.34;letter-spacing:0;color:#e4c884">ផលិតនៅកម្ពុជា • ភ្នំពេញ</div>
        </div>
        <div style="width:100%;height:12px;border-top:1.5px solid #e4be58;border-bottom:1.5px solid #e4be58;background:repeating-linear-gradient(90deg,rgba(228,190,88,0.28) 0 6px,transparent 6px 12px);position:relative;z-index:2"></div>
      </div>`;

    const telaSmallStarSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="70" height="70" viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="54" fill="#dfd5ba" stroke="#1e1712" stroke-width="5"/>
      <circle cx="60" cy="60" r="45" fill="none" stroke="#9e1e18" stroke-width="2.5"/>
      <polygon points="60,15 70,46 103,46 76,65 86,97 60,78 34,97 44,65 17,46 50,46" fill="#9c1c16"/>
      <circle cx="60" cy="60" r="17" fill="#dfd5ba" stroke="#1e1712" stroke-width="2"/>
      <path d="M60 47 C65 53 68 58 68 63 C68 68 64.5 72 60 72 C55.5 72 52 68 52 63 C52 58 55 53 60 47 Z" fill="#9c1c16"/>
    </svg>`;

    const oilBottleHtml = `
      <div style="position:relative;width:512px;height:256px;overflow:hidden;background:linear-gradient(155deg,#d8cba6 0%,#cab990 58%,#b6a276 100%);padding:16px 20px;display:flex;flex-direction:column;justify-content:space-between">
        ${kbachBorderSvg({ width: 512, height: 256, color: "#881812", accentColor: "#24190e", style: "classic", inset: 9, opacity: 0.88 })}
        <!-- Top letterpress corporate header -->
        <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;border-bottom:1.5px solid rgba(136,24,18,0.55);padding-bottom:5px">
          <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:800;letter-spacing:2.4px;color:#881812">KAMPUCHEA TELA · ក្រុមហ៊ុនកម្ពុជាតេលា</span>
          ${lotStampHtml({ lot: "98-04", exp: "", color: "#5e1c12", compact: true })}
        </div>
        <!-- Center emblem + bold Khmer lamp-oil lettering -->
        <div style="position:relative;z-index:3;display:flex;align-items:center;gap:16px;padding:4px 4px">
          ${telaSmallStarSvg}
          <div style="flex:1;display:flex;flex-direction:column;gap:7px">
            <div style="font-family:${FONT_DISPLAY};font-size:32px;line-height:1.24;letter-spacing:0;color:#881812">ប្រេងកាតចង្កៀង តេលា</div>
            <div style="font-family:${FONT_HERITAGE};font-size:16.5px;line-height:1.34;letter-spacing:0;color:#22170e">ប្រេងកាតបរិសុទ្ធ • ៥០០ ម.ល. • LAMP OIL</div>
            <div style="font-family:${FONT_BODY};font-size:12px;font-weight:700;letter-spacing:0;line-height:1.34;color:#6c1812">ហាមដាក់ជិតភ្លើង • KEEP AWAY FROM FLAME</div>
          </div>
        </div>
        <!-- Bottom Khmer origin + valid 884 EAN-13 barcode -->
        <div style="position:relative;z-index:3;display:flex;align-items:flex-end;justify-content:space-between;border-top:1.2px solid rgba(42,28,16,0.4);padding-top:5px">
          <div style="font-family:${FONT_BODY};font-size:11px;line-height:1.36;letter-spacing:0;color:#362618">
            <div style="font-weight:700">ផលិតនៅកម្ពុជា • ភ្នំពេញ</div>
            <div>ប្រើសម្រាប់ចង្កៀងប្រេងកាតគ្រួសារ • ៥០០ ម.ល.</div>
          </div>
          ${ean13Svg("8842027005004", { width: 92, height: 34, fg: "#1b140e", bg: "#e4dac0", border: true })}
        </div>
      </div>`;

    const rendered = await renderLabelsBatch(
      [
        { id: "incense_collar", width: 256, height: 256, html: incenseHtml },
        { id: "oil_bottle_lbl", width: 512, height: 256, html: oilBottleHtml },
      ],
      { scale: 2, concurrency: 2, format: "raw" },
    );

    // Finish incense collar with mulberry paper fiber, fold creases & faint temple ash dust
    {
      const fin = await finishPackagingTexture(rendered.get("incense_collar"), {
        substrate: "matte_paper",
        wear: 0.42,
        seed: "p21_incense_collar_angkor",
        desaturate: 0.12,
        warmShift: 0.14,
        maxWhite: 218,
      });
      const ash = await loadRawRgb(matPath("mossy_sandstone", "BC"), 256, 256);
      const out = Buffer.alloc(256 * 256 * 3);
      for (let y = 0; y < 256; y++) {
        const fold = Math.exp(-Math.pow((y / 256 - 0.5) / 0.02, 2)) * 0.16;
        for (let x = 0; x < 256; x++) {
          const i = (y * 256 + x) * 3;
          const aL = luma(ash, i);
          const ashDust = Math.max(0, aL - 0.72) * 0.42;
          out[i] = clampByte(fin.data[i] * (1 - fold) * (1 - ashDust) + 178 * ashDust);
          out[i + 1] = clampByte(fin.data[i + 1] * (1 - fold) * (1 - ashDust) + 172 * ashDust);
          out[i + 2] = clampByte(fin.data[i + 2] * (1 - fold) * (1 - ashDust) + 160 * ashDust);
        }
      }
      await saveRgbWebp("incense_collar_khmer_bc.webp", out, 256, 256, 88);
    }

    // Finish oil bottle label with real Poly Haven `burned_ground_01` translucent kerosene-oil edge soak (ZERO SVG ovals!)
    {
      const fin = await finishPackagingTexture(rendered.get("oil_bottle_lbl"), {
        substrate: "matte_paper",
        wear: 0.46,
        seed: "p22_tela_oil_bottle_lbl",
        desaturate: 0.14,
        warmShift: 0.16,
        maxWhite: 214,
      });
      const soak = await loadRawRgb(matPath("burned_ground_01", "BC"), 512, 256);
      const out = Buffer.alloc(512 * 256 * 3);
      for (let y = 0; y < 256; y++) {
        const v = y / 256;
        for (let x = 0; x < 512; x++) {
          const u = x / 512;
          const i = (y * 512 + x) * 3;
          const sL = luma(soak, i);
          const edgeDist = Math.min(u, 1 - u, v * 0.8, (1 - v) * 0.8);
          const oilSoak = Math.min(
            0.46,
            Math.max(0, (0.28 - edgeDist) * 1.45) * Math.max(0, 0.62 - sL) * 1.55 +
              Math.max(0, 0.34 - sL) * 0.45,
          );
          out[i] = clampByte(fin.data[i] * (1 - oilSoak * 0.48));
          out[i + 1] = clampByte(fin.data[i + 1] * (1 - oilSoak * 0.56));
          out[i + 2] = clampByte(fin.data[i + 2] * (1 - oilSoak * 0.72));
        }
      }
      await saveRgbWebp("caltex_oil_bottle_label_bc.webp", out, 512, 256, 88);
    }
  }
}

async function main() {
  if (process.argv.includes("--only-relics")) {
    console.log("Rebuilding Episode 1 relic & document textures...");
    await buildRelicAndDocumentTextures();
    console.log("Done!");
    return;
  }
  console.log("Building Episode 1 photorealistic puzzle prop PBR & real-brand textures...");
  await buildCorePbrPairs();
  await buildBotanicalTextures();
  await buildAngkorNoodleCalendar();
  await buildNationalRadioTextures();
  await buildMotoBenchTextures();
  await buildGramophoneTextures();
  await buildRelicAndDocumentTextures();
  console.log("Done! All Episode 1 puzzle prop textures generated.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
