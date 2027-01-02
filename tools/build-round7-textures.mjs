/**
 * Generates Round-7 photorealistic PBR materials, 100% Cambodian Mee Chiet instant noodle
 * pillow-packs & shipping cartons, savory kuy teav broth bowl maps, weathered compound gate
 * concrete & painted wrought-iron maps, weathered moto-shop painted metal maps, 8 distinct
 * weathered Khmer enamel street advertising signs, and 3 Taxi/Roadside Thailand-leak fix
 * textures into `public/assets/ep1/village-brands/`.
 *
 * Derived directly from real CC0 Poly Haven photographic scans (`art-source/library/materials/`),
 * photorealistic motif plates (`art-source/textures/ep1/khmer-motifs/`), and headless Chrome
 * HarfBuzz Khmer rendering via `tools/lib/khmer-packaging.mjs`.
 *
 * STRICT ZERO-THAILAND POLICY: 100% Cambodian / Khmer brands ONLY.
 *
 * Run: `node tools/build-round7-textures.mjs`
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
  FONT_HERITAGE,
  FONT_LATIN,
  renderLabelsBatch,
  writeWebp,
} from "./lib/khmer-packaging.mjs";

const ROOT = process.cwd();
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
const MOTIFS_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-motifs");
const REAL_POSTERS_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/posters");
const REAL_POSTERS_R2_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/posters-r2");
const REAL_PKG_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/packaging");
const TAXI_TEX_DIR = path.join(ROOT, "art-source/textures/ep1/taxi");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

function realPosterPath(filename) {
  const p = path.join(REAL_POSTERS_DIR, filename);
  if (!fs.existsSync(p)) throw new Error(`Missing real Cambodian poster: ${p}`);
  return p;
}

function realPosterR2Path(filename) {
  const p = path.join(REAL_POSTERS_R2_DIR, filename);
  if (!fs.existsSync(p)) throw new Error(`Missing real Round-2 Cambodian poster: ${p}`);
  return p;
}

function realPkgPath(filename) {
  const p = path.join(REAL_PKG_DIR, filename);
  if (!fs.existsSync(p)) throw new Error(`Missing real Cambodian packshot: ${p}`);
  return p;
}

function matPath(id, suffix) {
  const p = path.join(MAT_DIR, id, `${id}_${suffix}.jpg`);
  if (!fs.existsSync(p)) throw new Error(`Missing Poly Haven material: ${p}`);
  return p;
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

async function loadRawRgb(filePath, w, h = w) {
  const { data } = await sharp(filePath)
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
  await saveRgbWebp(outFilename, raw, size, size, 86);
}

/**
 * 1. Weathered painted industrial steel PBR pairs (for Moto Shop Air Compressor & Compound Gate).
 * Blends real Poly Haven `metal_plate_02` + `rusty_metal` + `rust_coarse_01` so paint chips,
 * scratches, grime & rust blooms show authentic photographic micro-detail (ZERO cartoon plastic!).
 */
async function buildWeatheredPaintedMetal(
  prefix,
  paintRgb,
  rustIntensity = 0.42,
  grimeScale = 0.85,
) {
  const S = 1024;
  const plate = await loadRawRgb(matPath("metal_plate_02", "BC"), S);
  const plateB = await loadRawRgb(matPath("metal_plate", "BC"), S);
  const coarse = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);

  for (let y = 0; y < S; y++) {
    const v = y / S;
    // Vertical monsoon water/oil streak modulation from bottom & top edges
    const dripBias = Math.pow(Math.abs(v - 0.44), 1.8) * 0.28;
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const pL = (plate[i] * 0.3 + plate[i + 1] * 0.59 + plate[i + 2] * 0.11) / 255;
      const bL = (plateB[i] * 0.3 + plateB[i + 1] * 0.59 + plateB[i + 2] * 0.11) / 255;
      const cL = (coarse[i] * 0.3 + coarse[i + 1] * 0.59 + coarse[i + 2] * 0.11) / 255;

      // Real organic rust blooms where `rust_coarse_01` darkens or edges weather
      const rustMask = Math.max(
        0,
        Math.min(
          0.82,
          ((0.46 - cL) * 2.2 + dripBias) * rustIntensity + Math.max(0, 0.32 - pL) * 0.7,
        ),
      );
      const grain = 0.76 + 0.36 * (0.6 * pL + 0.4 * bL);
      const oilGrime = grimeScale + (1 - grimeScale) * (0.55 + 0.45 * bL);

      const pr = paintRgb[0] * grain * oilGrime;
      const pg = paintRgb[1] * grain * oilGrime;
      const pb = paintRgb[2] * grain * oilGrime;

      // Real oxidized rust palette from `rust_coarse_01`
      const rr = coarse[i] * 0.85 + 24;
      const rg = coarse[i + 1] * 0.58 + 10;
      const rb = coarse[i + 2] * 0.44 + 6;

      out[i] = clampByte(pr * (1 - rustMask) + rr * rustMask);
      out[i + 1] = clampByte(pg * (1 - rustMask) + rg * rustMask);
      out[i + 2] = clampByte(pb * (1 - rustMask) + rb * rustMask);
    }
  }
  await saveRgbWebp(`${prefix}_bc.webp`, out, S, S, 88);
  await exportNormalFromPhoto(matPath("rust_coarse_01", "N"), `${prefix}_n.webp`, S, 0.95);
}

/**
 * 2. Authentic 1999–2000s Cambodian weathered limewash concrete/brick plaster for Compound Gate piers.
 * Blends Poly Haven `rough_plaster_broken`, `white_plaster_rough_01`, `mossy_sandstone`, and `red_brick`
 * so the gate piers have genuine tropical monsoon stains, damp moss near the base, and subtle brick spalls!
 */
async function buildGateConcretePlaster() {
  const S = 1024;
  const rough = await loadRawRgb(matPath("rough_plaster_broken", "BC"), S);
  const white = await loadRawRgb(matPath("white_plaster_rough_01", "BC"), S);
  const moss = await loadRawRgb(matPath("mossy_sandstone", "BC"), S);
  const brick = await loadRawRgb(matPath("red_brick", "BC"), S);
  const out = Buffer.alloc(S * S * 3);

  for (let y = 0; y < S; y++) {
    const v = y / S; // 0 = top, 1 = bottom
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const rL = (rough[i] * 0.3 + rough[i + 1] * 0.59 + rough[i + 2] * 0.11) / 255;
      const wL = (white[i] * 0.3 + white[i + 1] * 0.59 + white[i + 2] * 0.11) / 255;
      const mL = (moss[i] * 0.3 + moss[i + 1] * 0.59 + moss[i + 2] * 0.11) / 255;

      // Aged sun-bleached Cambodian cream/warm-ochre cement limewash
      const base = 0.58 * rL + 0.42 * wL;
      let cr = 184 * base + 18;
      let cg = 172 * base + 14;
      let cb = 148 * base + 10;

      // Tropical dark-green/black rainwater streak staining & basal rising damp moss
      const dampMask = Math.max(
        0,
        Math.min(0.75, (0.52 - mL) * 1.45 + Math.max(0, v - 0.65) * 0.9),
      );
      cr = cr * (1 - dampMask) + moss[i] * 0.52 * dampMask;
      cg = cg * (1 - dampMask) + moss[i + 1] * 0.58 * dampMask;
      cb = cb * (1 - dampMask) + moss[i + 2] * 0.46 * dampMask;

      // Occasional chipped stucco revealing aged terracotta brick underneath
      const spall = Math.max(0, Math.min(1, (0.31 - rL) * 5.2));
      cr = cr * (1 - spall) + brick[i] * 0.82 * spall;
      cg = cg * (1 - spall) + brick[i + 1] * 0.72 * spall;
      cb = cb * (1 - spall) + brick[i + 2] * 0.65 * spall;

      out[i] = clampByte(cr);
      out[i + 1] = clampByte(cg);
      out[i + 2] = clampByte(cb);
    }
  }
  await saveRgbWebp("gate_concrete_plaster_bc.webp", out, S, S, 88);
  await exportNormalFromPhoto(
    matPath("rough_plaster_broken", "N"),
    "gate_concrete_plaster_n.webp",
    S,
    1.35,
  );
}

/**
 * 2b. Authentic 1950s–1999 rural Cambodian aged materials for the covered compound gateway
 * (`ខ្លោងទ្វារផ្ទះជនបទចាស់`): clean, dignified, deeply weathered without cartoonish grime:
 *  - Aged sun-faded colonial yellow-ochre limewash plaster with natural hairline crazing,
 *    subtle rising damp near the base, and realistic aged plaster spall revealing old red brick.
 *  - Weathered burnt-terracotta Marseille clay roof tiles with subtle natural grey-olive patina.
 *  - Deeply seasoned 50-year-old dark Khmer hardwood (`old_planks_02` + `weathered_brown_planks`)
 *    with dry silvery-umber wood grain and crisp micro-relief.
 */
async function buildRuralCambodianGateMaterials(includeBake = false) {
  const S = 1024;

  if (includeBake) {
    // A. Authentic 50-year-old sun-faded colonial warm-ochre Cambodian limewash & subtle exposed old brick
    const yellow = await loadRawRgb(matPath("yellow_plaster", "BC"), S);
    const white = await loadRawRgb(matPath("white_plaster_rough_01", "BC"), S);
    const broken = await loadRawRgb(matPath("rough_plaster_broken", "BC"), S);
    const brick = await loadRawRgb(matPath("red_brick", "BC"), S);
    const moss = await loadRawRgb(matPath("mossy_sandstone", "BC"), S);
    const brickOut = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      const v = y / S; // 0 = top, 1 = bottom
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const bL = (broken[i] * 0.3 + broken[i + 1] * 0.59 + broken[i + 2] * 0.11) / 255;
        const wL = (white[i] * 0.3 + white[i + 1] * 0.59 + white[i + 2] * 0.11) / 255;
        const mL = (moss[i] * 0.3 + moss[i + 1] * 0.59 + moss[i + 2] * 0.11) / 255;

        // Chalky, sun-bleached antique Cambodian ochre-buff limewash (aged & weathered, readable by lantern)
        const plasterGrain = 0.8 + 0.28 * wL;
        let cr = (yellow[i] * 0.65 + white[i] * 0.23 + broken[i] * 0.12) * 0.94 * plasterGrain;
        let cg =
          (yellow[i + 1] * 0.62 + white[i + 1] * 0.24 + broken[i + 1] * 0.12) * 0.9 * plasterGrain;
        let cb =
          (yellow[i + 2] * 0.53 + white[i + 2] * 0.25 + broken[i + 2] * 0.12) * 0.84 * plasterGrain;

        // Subtle, realistic monsoon weathering: soft top-eave shadow patina + natural damp base patina
        const softStreak =
          0.5 + 0.5 * Math.sin(x * 0.032 + Math.sin(x * 0.011) * 2.4 + Math.cos(y * 0.006) * 0.6);
        const topShadow = Math.max(0, 0.16 - v) * 1.05 * (0.55 + 0.45 * softStreak);
        const baseDamp = Math.max(0, v - 0.64) * 1.1;
        const agePatina = Math.max(
          0,
          Math.min(0.6, (0.46 - mL) * 1.08 + softStreak * 0.08 + topShadow + baseDamp),
        );
        cr = cr * (1 - agePatina) + moss[i] * 0.48 * agePatina;
        cg = cg * (1 - agePatina) + moss[i + 1] * 0.52 * agePatina;
        cb = cb * (1 - agePatina) + moss[i + 2] * 0.44 * agePatina;

        // Natural localized plaster spalls revealing real weathered clay brick beneath
        const spall = Math.max(0, Math.min(1, (0.37 - bL) * 4.8));
        cr = cr * (1 - spall) + brick[i] * 0.88 * spall;
        cg = cg * (1 - spall) + brick[i + 1] * 0.66 * spall;
        cb = cb * (1 - spall) + brick[i + 2] * 0.55 * spall;

        brickOut[i] = clampByte(cr);
        brickOut[i + 1] = clampByte(cg);
        brickOut[i + 2] = clampByte(cb);
      }
    }
    await saveRgbWebp("gate_ochre_brick_bc.webp", brickOut, S, S, 88);
    await exportNormalFromPhoto(
      matPath("rough_plaster_broken", "N"),
      "gate_ochre_brick_n.webp",
      S,
      1.35,
    );

    // B. Naturally aged, sun-and-rain weathered burnt-terracotta Marseille clay roof tiles
    const tiles = await loadRawRgb(matPath("clay_roof_tiles_02", "BC"), S);
    const tileOut = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const tL = (tiles[i] * 0.3 + tiles[i + 1] * 0.59 + tiles[i + 2] * 0.11) / 255;
        const mL = (moss[i] * 0.3 + moss[i + 1] * 0.59 + moss[i + 2] * 0.11) / 255;
        // Natural weathered patina settling subtly into darker tile recesses & random aged tiles
        const lichen = Math.max(
          0,
          Math.min(0.56, (0.5 - mL) * 1.25 + Math.max(0, 0.38 - tL) * 0.55),
        );
        const tr = tiles[i] * 0.84;
        const tg = tiles[i + 1] * 0.7;
        const tb = tiles[i + 2] * 0.6;
        tileOut[i] = clampByte(tr * (1 - lichen) + 46 * lichen);
        tileOut[i + 1] = clampByte(tg * (1 - lichen) + 45 * lichen);
        tileOut[i + 2] = clampByte(tb * (1 - lichen) + 36 * lichen);
      }
    }
    await saveRgbWebp("gate_clay_tiles_bc.webp", tileOut, S, S, 88);
    await exportNormalFromPhoto(
      matPath("clay_roof_tiles_02", "N"),
      "gate_clay_tiles_n.webp",
      S,
      1.45,
    );
  }

  // C. Deeply seasoned 50-year-old rural Cambodian hardwood (strictly horizontal grain — ZERO cross-grid!)
  // Combines `dark_wood` (rich tropical hardwood fibers) + `weathered_brown_planks` (sun-aged silvery patina)
  // + `wood_table_worn` (subtle antique surface wear) so beams, rails, and planks look authentically aged.
  const dwood = await loadRawRgb(matPath("dark_wood", "BC"), S);
  const weathered = await loadRawRgb(matPath("weathered_brown_planks", "BC"), S);
  const worn = await loadRawRgb(matPath("wood_table_worn", "BC"), S);
  const woodOut = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const wL = (weathered[i] * 0.3 + weathered[i + 1] * 0.59 + weathered[i + 2] * 0.11) / 255;
      const dL = (dwood[i] * 0.3 + dwood[i + 1] * 0.59 + dwood[i + 2] * 0.11) / 255;
      // Rich weathered outdoor tropical hardwood: dark teak/koki grain with sun-bleached dry silver-brown fibers
      const baseR = dwood[i] * 0.46 + weathered[i] * 0.38 + worn[i] * 0.16;
      const baseG = dwood[i + 1] * 0.46 + weathered[i + 1] * 0.38 + worn[i + 1] * 0.16;
      const baseB = dwood[i + 2] * 0.46 + weathered[i + 2] * 0.38 + worn[i + 2] * 0.16;
      const silverFade = Math.max(0, wL - 0.38) * 0.46;
      const depth = 0.62 + 0.46 * dL;
      const r = baseR * 0.78 * depth * (1 - silverFade) + 122 * silverFade;
      const g = baseG * 0.74 * depth * (1 - silverFade) + 114 * silverFade;
      const b = baseB * 0.68 * depth * (1 - silverFade) + 102 * silverFade;
      woodOut[i] = clampByte(r);
      woodOut[i + 1] = clampByte(g);
      woodOut[i + 2] = clampByte(b);
    }
  }
  await saveRgbWebp("gate_aged_hardwood_bc.webp", woodOut, S, S, 88);
  await exportNormalFromPhoto(matPath("dark_wood", "N"), "gate_aged_hardwood_n.webp", S, 1.55);
}

/**
 * 3. REAL Cambodian Mee Chiet (`មីជាតិ`) instant noodle pillow-pack textures derived directly
 * from real official Mee Chiet flat pouch packshots (`meechiet_pork.webp` & `meechiet_beef.webp`)
 * rotated/framed cleanly onto horizontal 512×384 pillow-pack UVs with serrated left/right crimp
 * seals matching `noodle_pack_n.webp` (`inCrimp = x < 24 || x >= W - 24`), BOPP foil finish,
 * and warm night-lantern calibration (`maxLum <= 224`).
 */
async function buildRealNoodlePackages() {
  const W = 512;
  const H = 384;
  const CRIMP_W = 24;
  const BODY_W = W - CRIMP_W * 2;

  const specs = [
    {
      out: "noodle_pack_indomie_bc.webp",
      src: realPkgPath("meechiet_pork.webp"),
      // Tight crop inside curved side waists (zero black corner gaps!) & trim top/bottom crimps
      crop: { left: 96, top: 102, width: 768, height: 944 },
      crimpColor: "#2e4884",
      seed: "r7_real_meechiet_pork",
    },
    {
      out: "noodle_pack_haohao_bc.webp",
      src: realPkgPath("meechiet_beef.webp"),
      // Tight crop inside curved side waists (zero black corner gaps!) & trim top/bottom crimps
      crop: { left: 266, top: 245, width: 1468, height: 1750 },
      crimpColor: "#5e1518",
      seed: "r7_real_meechiet_beef",
    },
  ];

  // Build crisp serrated vertical crimp overlay matching `noodle_pack_n.webp` (x < 24 || x >= W - 24)
  for (const sp of specs) {
    // Rotate portrait real pouch 90° CCW so the pouch's top/bottom ends align with the pillow pack's
    // left/right heat-seal crimps (natural 1.2:1 landscape aspect fits 464×384 = 1.21:1 almost 1:1!)
    const extractedBuf = await sharp(sp.src).extract(sp.crop).png().toBuffer();
    const bodyBuf = await sharp(extractedBuf)
      .rotate(270)
      .resize(BODY_W, H, { fit: "fill", kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();

    const crimpLines = [];
    for (let y = 0; y < H; y += 6) {
      crimpLines.push(
        `<rect x="0" y="${y}" width="${CRIMP_W}" height="2.2" fill="#0d0805" fill-opacity="0.46"/>`,
      );
      crimpLines.push(
        `<rect x="0" y="${y + 2.2}" width="${CRIMP_W}" height="1.5" fill="#fff6de" fill-opacity="0.22"/>`,
      );
      crimpLines.push(
        `<rect x="${W - CRIMP_W}" y="${y}" width="${CRIMP_W}" height="2.2" fill="#0d0805" fill-opacity="0.46"/>`,
      );
      crimpLines.push(
        `<rect x="${W - CRIMP_W}" y="${y + 2.2}" width="${CRIMP_W}" height="1.5" fill="#fff6de" fill-opacity="0.22"/>`,
      );
    }

    const overlaySvg = Buffer.from(
      `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="pilV" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0b0603" stop-opacity="0.28"/>
            <stop offset="16%" stop-color="#fff8e4" stop-opacity="0.1"/>
            <stop offset="50%" stop-color="#fff8e4" stop-opacity="0.04"/>
            <stop offset="84%" stop-color="#0b0603" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="#0b0603" stop-opacity="0.32"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="${CRIMP_W}" height="${H}" fill="${sp.crimpColor}"/>
        <rect x="${W - CRIMP_W}" y="0" width="${CRIMP_W}" height="${H}" fill="${sp.crimpColor}"/>
        ${crimpLines.join("")}
        <polygon points="0,24 7,28.5 0,33" fill="#0c0805" fill-opacity="0.72"/>
        <rect x="${CRIMP_W}" y="0" width="2.5" height="${H}" fill="#0a0603" fill-opacity="0.44"/>
        <rect x="${W - CRIMP_W - 2.5}" y="0" width="2.5" height="${H}" fill="#0a0603" fill-opacity="0.44"/>
        <rect x="0" y="0" width="${W}" height="${H}" fill="url(#pilV)"/>
      </svg>`,
    );

    const compositePng = await sharp({
      create: {
        width: W,
        height: H,
        channels: 4,
        background: { r: 22, g: 18, b: 14, alpha: 1 },
      },
    })
      .composite([
        { input: bodyBuf, left: CRIMP_W, top: 0 },
        { input: overlaySvg, left: 0, top: 0 },
      ])
      .png()
      .toBuffer();

    const finished = await finishPackagingTexture(compositePng, {
      substrate: "foil_pouch",
      wear: 0.28,
      seed: sp.seed,
      halftone: 0.022,
      desaturate: 0.12,
      warmShift: 0.12,
      maxWhite: 220,
    });
    const info = await writeWebp(path.join(OUT_DIR, sp.out), finished, { quality: 90 });
    console.log(`  wrote ${sp.out} (${(info.bytes / 1024).toFixed(1)} KB)`);
  }

  // Subtle foil crinkle + crimped seal normal map from Poly Haven `fabric_pattern_05`
  const nRaw = await loadRawRgb(matPath("fabric_pattern_05", "N"), W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const inCrimp = x < 24 || x >= W - 24;
      const nx = ((nRaw[i] / 255) * 2 - 1) * (inCrimp ? 0.15 : 0.35);
      let ny = ((nRaw[i + 1] / 255) * 2 - 1) * (inCrimp ? 0.15 : 0.35);
      if (inCrimp) {
        // Horizontal heat-seal crimp teeth ridges
        ny += Math.sin((y / 6) * Math.PI * 2) * 0.58;
      }
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny));
      nRaw[i] = clampByte((nx * 0.5 + 0.5) * 255);
      nRaw[i + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      nRaw[i + 2] = clampByte((nz * 0.5 + 0.5) * 255);
    }
  }
  await saveRgbWebp("noodle_pack_n.webp", nRaw, W, H, 86);
}

/**
 * 4. Authentic REAL Cambodian Mee Chiet (`មីជាតិ`) litho-printed corrugated shipping cartons
 * (`indomie_carton_box.webp` = Blue Minced Pork 24-pack case, `haohao_carton_box.webp` = Crimson-Black
 * Beef Stew 24-pack case, 512×384).
 *
 * Uses the ultra-sharp official flat Mee Chiet pack graphics (`meechiet_pork.webp` & `meechiet_beef.webp`)
 * styled after the real Cambodian Mee Chiet shipping boxes (`meechiet_carton_pork.webp` &
 * `meechiet_carton_beef.webp`) — zero 3/4 box-inside-box illusion, zero white studio backdrop, zero
 * synthetic brand logos! Applies real corrugated cardboard flute relief, scuffed kraft-pulp edge wear
 * from Poly Haven `rust_coarse_01` + `burned_ground_01`, top packing-tape fold, and warm night-lantern
 * calibration (`maxLum <= 222`). Bottom-left margin stays solid carton color for the 3D top UV crop.
 */
async function buildNoodleShippingCartons() {
  const W = 512;
  const H = 384;

  // Extract crisp interior flat graphics straight from real high-res Mee Chiet pouches (zero foil crimps)
  // Preserve alpha on `meechiet_pork.webp` so the full top-right pill badge fits unclipped over the royal-blue wave!
  const porkArtPng = await sharp(realPkgPath("meechiet_pork.webp"))
    .extract({ left: 82, top: 108, width: 804, height: 924 })
    .resize(330, 384, { fit: "cover", position: "center", kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  const beefArtPng = await sharp(realPkgPath("meechiet_beef.webp"))
    .extract({ left: 246, top: 262, width: 1510, height: 1718 })
    .resize(336, 384, { fit: "cover", position: "center", kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const porkDataUri = `data:image/png;base64,${porkArtPng.toString("base64")}`;
  const beefDataUri = `data:image/png;base64,${beefArtPng.toString("base64")}`;

  const handlingIconsSvg = (ink) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="26" viewBox="0 0 84 26" style="display:block;opacity:0.86">` +
    `<g fill="none" stroke="${ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="1" y="1" width="24" height="24" rx="2"/>` +
    `<path d="M6 13 C6 8 20 8 20 13 Z M13 13 V19 C13 20.8 10.6 20.8 10.6 19.2"/>` +
    `<rect x="30" y="1" width="24" height="24" rx="2"/>` +
    `<path d="M38 18 V8 M35.5 10.8 L38 8 L40.5 10.8 M46 18 V8 M43.5 10.8 L46 8 L48.5 10.8 M35 20.5 H49"/>` +
    `<rect x="59" y="1" width="24" height="24" rx="2"/>` +
    `<path d="M66.5 5.5 H75.5 L74.6 12.2 C74.3 14.8 72.7 16 71 16 C69.3 16 67.7 14.8 67.4 12.2 Z M71 16 V20.5 M67.5 20.5 H74.5"/>` +
    `</g></svg>`;

  const cartonSpecs = [
    {
      id: "indomie_carton_box",
      outPath: path.join(OUT_DIR, "indomie_carton_box.webp"),
      artUri: porkDataUri,
      artWidth: 330,
      artRight: 4,
      maskStops: "transparent 0%,rgba(0,0,0,0.65) 3.5%,#000 7%",
      bgCss: "linear-gradient(158deg,#1c4492 0%,#1a3a80 48%,#142c64 100%)",
      waveColor: "rgba(92,166,232,0.16)",
      bottomEdgeColor: "#173575",
      ink: "#eae6dc",
      accentInk: "#f0d47e",
      barcode: "8847105680182",
      lot: "LOT 98-05-P",
      seed: "r2_meechiet_pork_carton",
      wear: 0.44,
    },
    {
      id: "haohao_carton_box",
      outPath: path.join(OUT_DIR, "haohao_carton_box.webp"),
      artUri: beefDataUri,
      artWidth: 336,
      artRight: 0,
      maskStops: "transparent 0%,rgba(0,0,0,0.7) 3%,#000 6%",
      bgCss: "linear-gradient(158deg,#5b0f14 0%,#2c070a 48%,#130507 100%)",
      waveColor: "rgba(198,42,46,0.15)",
      bottomEdgeColor: "#1b0608",
      ink: "#ebe2d2",
      accentInk: "#e6bf64",
      barcode: "8847105680250",
      lot: "LOT 98-05-B",
      seed: "r2_meechiet_beef_carton",
      wear: 0.46,
    },
  ];

  const htmlJobs = cartonSpecs.map((sp) => ({
    id: sp.id,
    width: W,
    height: H,
    html: `
      <div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${sp.bgCss}">
        <!-- Matching subtle Mee Chiet corporate carton wave ribs across left side -->
        <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;z-index:1">
          <path d="M0 34 Q110 10 240 42 T512 28 V68 Q390 88 240 62 T0 64 Z" fill="${sp.waveColor}"/>
          <path d="M0 104 Q120 76 260 112 T512 96 V132 Q380 154 250 128 T0 130 Z" fill="${sp.waveColor}"/>
          <path d="M0 186 Q110 164 230 198 T512 184 V216 Q380 232 230 212 T0 214 Z" fill="${sp.waveColor}"/>
        </svg>
        <!-- Real high-res official Mee Chiet graphic feathered cleanly into right 65% of carton -->
        <div style="position:absolute;right:${sp.artRight}px;top:0;width:${sp.artWidth}px;height:${H}px;z-index:2;
          -webkit-mask-image:linear-gradient(90deg,${sp.maskStops});
          mask-image:linear-gradient(90deg,${sp.maskStops})">
          <img src="${sp.artUri}" style="width:100%;height:100%;object-fit:cover;display:block"/>
        </div>
        <!-- Clean printed carton bottom edge rim (blends cleanly into box bottom & +Z top flap corner) -->
        <div style="position:absolute;left:0;right:0;bottom:0;height:28px;z-index:3;background:linear-gradient(180deg,transparent 0%,${sp.bottomEdgeColor} 78%)"></div>
        <!-- Left shipping specification & Cambodia GS1 884 barcode panel (mirrors real Mee Chiet carton) -->
        <div style="position:relative;z-index:4;width:196px;height:${H}px;padding:24px 10px 44px 16px;display:flex;flex-direction:column;justify-content:space-between">
          <div style="display:flex;flex-direction:column;gap:5px">
            <div style="font-family:${FONT_BODY};font-size:15px;font-weight:700;line-height:1.35;letter-spacing:0;color:${sp.accentInk}">ផលិតផលកម្ពុជា</div>
            <div style="font-family:${FONT_CONDENSED};font-size:15px;font-weight:800;letter-spacing:1.6px;color:${sp.ink}">PRODUCT OF CAMBODIA</div>
            <div style="height:1.5px;width:136px;background:${sp.accentInk};opacity:0.55;margin:3px 0"></div>
            <div style="font-family:${FONT_BODY};font-size:13.5px;font-weight:700;line-height:1.4;letter-spacing:0;color:${sp.ink}">ទម្ងន់សុទ្ធ ៦៥ ក្រាម × ២៤ កញ្ចប់</div>
            <div style="font-family:${FONT_CONDENSED};font-size:13px;font-weight:700;letter-spacing:1.1px;color:${sp.ink};opacity:0.88">NET WEIGHT 65g × 24 PACKS</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px">
            <div style="background:#ece6d8;padding:4px 5px 3px;border-radius:2px;width:fit-content;box-shadow:0 1px 3px rgba(0,0,0,0.45)">
              ${ean13Svg(sp.barcode, { width: 132, height: 48, fg: "#181410", bg: "#ece6d8" })}
            </div>
            ${handlingIconsSvg(sp.ink)}
            <div style="font-family:Menlo,monospace;font-size:10.5px;font-weight:700;letter-spacing:0.8px;color:${sp.ink};opacity:0.78">${sp.lot} · CAMBODIA</div>
          </div>
        </div>
        <!-- Subtle box fold crease & translucent top-center packing tape tab -->
        <div style="position:absolute;left:0;right:0;top:0;height:14px;z-index:5;background:linear-gradient(180deg,rgba(12,8,4,0.34) 0%,transparent 100%)"></div>
        <div style="position:absolute;left:224px;top:0;width:64px;height:24px;z-index:5;background:linear-gradient(180deg,rgba(204,174,122,0.34) 0%,rgba(196,166,114,0.24) 84%,rgba(30,20,10,0.24) 100%);border-left:1px solid rgba(242,226,188,0.26);border-right:1px solid rgba(242,226,188,0.26)"></div>
      </div>`,
  }));

  const rendered = await renderLabelsBatch(htmlJobs, { scale: 2, concurrency: 2, format: "raw" });
  const scuffNoise = await loadRawRgb(matPath("rust_coarse_01", "BC"), W, H);
  const grimeNoise = await loadRawRgb(matPath("burned_ground_01", "BC"), W, H);

  for (const sp of cartonSpecs) {
    const raw = rendered.get(sp.id);
    const baseFinished = await finishPackagingTexture(raw, {
      substrate: "waxed_carton",
      wear: sp.wear,
      seed: sp.seed,
      halftone: 0.026,
      desaturate: 0.14,
      warmShift: 0.13,
      maxWhite: 218,
    });

    // Apply physical horizontal corrugated cardboard flute ribbing + worn brown kraft edge abrasion
    // (exposes realistic matte brown kraft pulp RGB(148,116,80) along scuffed corners & folded rims!)
    const out = Buffer.alloc(W * H * 3);
    const flutePeriod = 7.6;
    for (let y = 0; y < H; y++) {
      const v = y / H;
      const flute = Math.sin((y / flutePeriod) * Math.PI * 2);
      const yEdge = Math.min(y, H - 1 - y);
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const i = (y * W + x) * 3;
        const xEdge = Math.min(x, W - 1 - x);
        const edgeDist = Math.min(xEdge, yEdge);
        const sL =
          (scuffNoise[i] * 0.3 + scuffNoise[i + 1] * 0.59 + scuffNoise[i + 2] * 0.11) / 255;
        const gL =
          (grimeNoise[i] * 0.3 + grimeNoise[i + 1] * 0.59 + grimeNoise[i + 2] * 0.11) / 255;

        // Horizontal corrugated flute light/shadow micro-relief (~5.5% amplitude)
        const fluteMul = 1.0 + flute * 0.052;
        let r = baseFinished.data[i] * fluteMul;
        let g = baseFinished.data[i + 1] * fluteMul;
        let b = baseFinished.data[i + 2] * fluteMul;

        // Corner/edge cardboard abrasion revealing raw brown kraft fiber (skip bottom-left +Z top UV patch)
        const inTopUvPatch = x < 54 && y > H - 46;
        if (!inTopUvPatch) {
          const edgeFactor = Math.max(0, 1 - edgeDist / 20);
          const cornerFactor =
            Math.max(0, 1 - Math.min(u, 1 - u) / 0.11) * Math.max(0, 1 - Math.min(v, 1 - v) / 0.14);
          const scuffMask = Math.max(
            0,
            Math.min(
              0.86,
              (edgeFactor * 0.72 + cornerFactor * 0.58 + (sL - 0.54) * 1.15 - 0.34) * 2.1,
            ),
          );
          if (scuffMask > 0.02) {
            const kraftR = 148 * (0.8 + 0.34 * gL);
            const kraftG = 114 * (0.8 + 0.34 * gL);
            const kraftB = 78 * (0.8 + 0.34 * gL);
            r = r * (1 - scuffMask) + kraftR * scuffMask;
            g = g * (1 - scuffMask) + kraftG * scuffMask;
            b = b * (1 - scuffMask) + kraftB * scuffMask;
          }
        }

        // Enforce warm night-lantern ceiling <= 222
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 220) {
          const s = 220 / lum;
          r *= s;
          g *= s;
          b *= s;
        }
        out[i] = clampByte(r);
        out[i + 1] = clampByte(g);
        out[i + 2] = clampByte(b);
      }
    }

    const info = await writeWebp(
      sp.outPath,
      { data: out, width: W, height: H, channels: 3 },
      { quality: 90 },
    );
    console.log(`  wrote ${sp.id}.webp (${(info.bytes / 1024).toFixed(1)} KB)`);
  }
}

/**
 * 5. Photorealistic top-down savory Cambodian kuy teav / minced-pork noodle soup bowl surface.
 * Crops the interior cooked broth & noodles directly from `khmer-motifs/noodle_bowl_pork.png`
 * and blends seamlessly into dark glistening pork-bone broth with radial vignette.
 */
async function buildKuyTeavSoupSurface() {
  const S = 512;
  const srcPath = path.join(MOTIFS_DIR, "noodle_bowl_pork.png");
  const meta = await sharp(srcPath).metadata();
  const crop = await sharp(srcPath)
    .extract({
      left: Math.round(meta.width * 0.24),
      top: Math.round(meta.height * 0.24),
      width: Math.round(meta.width * 0.52),
      height: Math.round(meta.height * 0.52),
    })
    .resize(S, S, { fit: "cover", kernel: sharp.kernel.lanczos3 })
    .modulate({ brightness: 0.78, saturation: 0.88 })
    .removeAlpha()
    .raw()
    .toBuffer();

  const brothNoise = await loadRawRgb(matPath("burned_ground_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const dx = (x / S - 0.5) * 2;
      const dy = (y / S - 0.5) * 2;
      const r = Math.hypot(dx, dy);
      const nL = (brothNoise[i] * 0.3 + brothNoise[i + 1] * 0.59 + brothNoise[i + 2] * 0.11) / 255;

      const noodleMask = Math.max(0, Math.min(1, 1.0 - Math.max(0, r - 0.52) / 0.42));
      const brothR = (54 + 34 * nL) * (1.0 - 0.28 * r);
      const brothG = (36 + 22 * nL) * (1.0 - 0.28 * r);
      const brothB = (16 + 10 * nL) * (1.0 - 0.28 * r);

      const nr = crop[i] * 0.94 + 8;
      const ng = crop[i + 1] * 0.88 + 4;
      const nb = crop[i + 2] * 0.78;

      out[i] = clampByte(brothR * (1 - noodleMask) + nr * noodleMask);
      out[i + 1] = clampByte(brothG * (1 - noodleMask) + ng * noodleMask);
      out[i + 2] = clampByte(brothB * (1 - noodleMask) + nb * noodleMask);
    }
  }
  await saveRgbWebp("kuyteav_broth_bc.webp", out, S, S, 88);
  await exportNormalFromPhoto(matPath("burned_ground_01", "N"), "kuyteav_broth_n.webp", S, 0.55);
}

/**
 * 6. 8 Weathered 100% FULL-BLEED REAL Cambodian Brand Advertising Tin/Enamel Shop Signs (`sign_*.webp`, 768×480)!
 * Every sign is an official real Cambodian landscape campaign poster edge-to-edge across the full
 * 768×480 tin plate — ZERO synthetic generated sidebars, ZERO header/footer bars, ZERO added text
 * overlays! Applies ONLY authentic physical tin-sign weathering: Poly Haven `metal_plate_02` surface
 * sheen, `rust_coarse_01` chipped enamel rust strictly around outer rim/corners, 4 subtle corner bolt
 * rust spots aligned to the 3D screw positions `(22, 21)`, and warm night-lantern calibration (`maxLum <= 222`).
 */
async function buildVintageEnamelSigns() {
  const W = 768;
  const H = 480;

  // Physical enamel sheen + subtle rolled-rim inner shadow + 4 recessed corner bolt rust spots
  // aligned to the exact 3D forged corner nails of `_add_enamel_sign` (`±(hw-0.018), ±(hh-0.018)`).
  const bolts = [
    [22, 21],
    [W - 22, 21],
    [22, H - 21],
    [W - 22, H - 21],
  ];
  const physicalOverlaySvg = Buffer.from(
    `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sheen" x1="0" y1="0" x2="0.88" y2="1">
          <stop offset="0%" stop-color="#fff8e4" stop-opacity="0.09"/>
          <stop offset="32%" stop-color="#fff8e4" stop-opacity="0.02"/>
          <stop offset="38%" stop-color="#000000" stop-opacity="0"/>
          <stop offset="100%" stop-color="#0b0603" stop-opacity="0.16"/>
        </linearGradient>
        <radialGradient id="boltRust" cx="50%" cy="46%" r="50%">
          <stop offset="0%" stop-color="#1b1009" stop-opacity="0.92"/>
          <stop offset="30%" stop-color="#5c2812" stop-opacity="0.72"/>
          <stop offset="62%" stop-color="#7c3818" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#7c3818" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- Subtle rolled-edge shadow lip where enamel sheet seats into 3D iron frame -->
      <rect x="0" y="0" width="${W}" height="${H}" fill="url(#sheen)"/>
      <rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="none" stroke="#140c07" stroke-opacity="0.62" stroke-width="4"/>
      ${bolts
        .map(
          ([bx, by]) =>
            `<circle cx="${bx}" cy="${by}" r="14" fill="url(#boltRust)"/>` +
            `<circle cx="${bx}" cy="${by}" r="5.5" fill="#2c1c14" fill-opacity="0.86" stroke="#8a6c52" stroke-opacity="0.45" stroke-width="1"/>`,
        )
        .join("")}
    </svg>`,
  );

  // Real Poly Haven oxidized rust & brushed steel scans for strictly rim/corner chipped-enamel rust
  const rustTex = await loadRawRgb(matPath("rust_coarse_01", "BC"), W, H);
  const steelTex = await loadRawRgb(matPath("metal_plate_02", "BC"), W, H);

  // All 8 full-bleed real Cambodian posters with careful focal framing (ZERO clipped real text!)
  const signs = [
    {
      id: "sign_angkor_beer",
      src: realPosterR2Path("poster_r2_angkor_beer_can.jpg"),
      // 1280×720 (1.78): trim 16px safe outer margin each side so `សំណាងពិត` & `ស្នាមញញឹម` stay 100% unclipped
      extract: { left: 16, top: 0, width: 1248, height: 720 },
      fit: "fill",
      wear: 0.42,
      seed: "r2_sign_angkor_beer",
      rustOffset: 17,
    },
    {
      id: "sign_coca_cola",
      src: realPosterPath("poster_ize_cola.jpg"),
      // 2111×1330 (1.59): nearly exact 1.60:1 fit — pure 1:1 cover!
      fit: "cover",
      position: "center",
      wear: 0.4,
      seed: "r2_sign_ize_cola",
      rustOffset: 97,
    },
    {
      id: "sign_castrol_2t",
      src: realPosterR2Path("poster_r2_tela_or_sokimex.jpg"),
      // 1920×1080 (1.78): trim only 8px safe edge each side so `តេលាខ្មែរ`, footnote, nozzle, & right station stay 100% unclipped
      extract: { left: 8, top: 0, width: 1904, height: 1080 },
      fit: "fill",
      wear: 0.46,
      seed: "r2_sign_tela_khmer",
      rustOffset: 173,
    },
    {
      id: "sign_shell_ngk",
      src: realPosterPath("poster_vattanac_dragon.jpg"),
      // 2560×1440 (1.78): generous moody smoke margins both sides -> pure 1:1 cover (0% stretch, 0% clipping!)
      fit: "cover",
      position: "center",
      wear: 0.44,
      seed: "r2_sign_vattanac_dragon",
      rustOffset: 251,
    },
    {
      id: "sign_indomie_haohao",
      src: realPosterPath("poster_meechiet.jpg"),
      // 1920×1080 (1.78): trim 24px safe outer orange edge each side so `មីជាតិ` & `ស្នាដៃខ្មែរ` stay 100% unclipped
      extract: { left: 24, top: 0, width: 1872, height: 1080 },
      fit: "fill",
      wear: 0.42,
      seed: "r2_sign_meechiet",
      rustOffset: 331,
    },
    {
      id: "sign_colgate_panadol",
      src: realPosterR2Path("poster_r2_kinal_ppm.jpg"),
      // 1280×720 with black side pillarboxes (content x=101..1180, top headline starts y=100):
      // Extract exact 1.601:1 frame (1076×672) — ZERO black bars, ZERO distortion, ZERO clipped text or PPM logo!
      extract: { left: 102, top: 46, width: 1076, height: 672 },
      fit: "fill",
      wear: 0.44,
      seed: "r2_sign_kinal_ppm",
      rustOffset: 419,
    },
    {
      id: "sign_tiger_eagle",
      src: realPosterR2Path("poster_r2_cambodia_beer.png"),
      // 1100×605 (1.82): pure 1:1 cover shifted slightly left (left=40, 968×605 = exact 1.600:1)
      // keeps all 4 foreground Cambodia Beer cans + centered golden `20លានរៀល 100រង្វាន់` headline!
      extract: { left: 40, top: 0, width: 968, height: 605 },
      fit: "fill",
      wear: 0.44,
      seed: "r2_sign_cambodia_beer",
      rustOffset: 503,
    },
    {
      id: "sign_milo_nescafe",
      src: realPosterPath("poster_wurkz.png"),
      // 1920×1000 (1.92): inner red-blue Wurkz border is x=[137..1788]; trim only empty outer navy dead space
      extract: { left: 112, top: 0, width: 1696, height: 1000 },
      fit: "fill",
      wear: 0.42,
      seed: "r2_sign_wurkz",
      rustOffset: 587,
    },
  ];

  for (const sp of signs) {
    let pipeline = sharp(sp.src);
    if (sp.extract) pipeline = pipeline.extract(sp.extract);
    const framedPng = await pipeline
      .resize(W, H, {
        fit: sp.fit,
        position: sp.position ?? "center",
        kernel: sharp.kernel.lanczos3,
      })
      .composite([{ input: physicalOverlaySvg, left: 0, top: 0 }])
      .png()
      .toBuffer();

    // Base physical brushed metalplate grain + organic tropical weathering + night-lamp luminance ceiling
    const finished = await finishPackagingTexture(framedPng, {
      substrate: "litho_tin",
      wear: sp.wear,
      seed: sp.seed,
      halftone: 0.018,
      desaturate: 0.14,
      warmShift: 0.14,
      maxWhite: 218,
    });

    // Authentic chipped-enamel rust strictly along outer rim/corners + subtle rainwater drips under corner bolts
    const out = Buffer.alloc(W * H * 3);
    const offX = (sp.rustOffset * 13) % W;
    const offY = (sp.rustOffset * 7) % H;
    for (let y = 0; y < H; y++) {
      const dyEdge = Math.min(y, H - 1 - y);
      for (let x = 0; x < W; x++) {
        const dxEdge = Math.min(x, W - 1 - x);
        const i = (y * W + x) * 3;
        const rx = (x + offX) % W;
        const ry = (y + offY) % H;
        const ri = (ry * W + rx) * 3;

        const rL = (rustTex[ri] * 0.3 + rustTex[ri + 1] * 0.59 + rustTex[ri + 2] * 0.11) / 255;
        const sL = (steelTex[ri] * 0.3 + steelTex[ri + 1] * 0.59 + steelTex[ri + 2] * 0.11) / 255;

        // Strictly outer rim (~14px) and corner pockets (~34px) so real poster artwork & Khmer copy stay 100% legible
        const rimProx = Math.max(0, 1 - Math.min(dxEdge, dyEdge) / 16);
        const cornerProx = Math.max(0, 1 - dxEdge / 38) * Math.max(0, 1 - dyEdge / 34);

        // Short natural rust stain dripping slightly beneath each of the 4 exact `(22, 21)` corner bolts
        let boltDrip = 0;
        for (const [bx, by] of bolts) {
          const bdx = Math.abs(x - bx);
          const bdy = y - by;
          const dist = Math.hypot(bdx, bdy);
          if (dist < 18) {
            boltDrip = Math.max(boltDrip, (1 - dist / 18) * (0.45 + 0.55 * rL));
          }
          if (bdy > 0 && bdy < 46 && bdx < 8) {
            const wFade = 1 - bdx / 8;
            const lFade = 1 - bdy / 46;
            boltDrip = Math.max(boltDrip, wFade * lFade * (0.4 + 0.6 * rL) * 0.65);
          }
        }

        const chipField = rimProx * 0.84 + cornerProx * 0.72 + (0.62 - rL) * 0.58;
        const rimChip = Math.max(0, Math.min(1, (chipField - 0.68) * 3.4));
        const rustAmt = Math.max(rimChip, Math.max(0, boltDrip - 0.28) * 1.15);

        let r = finished.data[i];
        let g = finished.data[i + 1];
        let b = finished.data[i + 2];

        if (rustAmt > 0.02) {
          const steelMix = Math.max(0, 1 - rustAmt * 2.2) * 0.45;
          const oxR = (rustTex[ri] * (1 - steelMix) + steelTex[ri] * steelMix) * 0.84 + 16;
          const oxG = (rustTex[ri + 1] * (1 - steelMix) + steelTex[ri + 1] * steelMix) * 0.64 + 6;
          const oxB = (rustTex[ri + 2] * (1 - steelMix) + steelTex[ri + 2] * steelMix) * 0.5 + 4;
          const k = Math.min(0.92, rustAmt);
          r = r * (1 - k) + oxR * k;
          g = g * (1 - k) + oxG * k;
          b = b * (1 - k) + oxB * k;
        } else {
          // Ultra-subtle bare enamel micro-tooth from `metal_plate_02`
          const sheen = 0.96 + 0.07 * sL;
          r *= sheen;
          g *= sheen;
          b *= sheen;
        }

        // Guarantee warm night-lamp luminance ceiling <= 222
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 220) {
          const scale = 220 / lum;
          r *= scale;
          g *= scale;
          b *= scale;
        }
        out[i] = clampByte(r);
        out[i + 1] = clampByte(g);
        out[i + 2] = clampByte(b);
      }
    }

    const info = await writeWebp(
      path.join(OUT_DIR, `${sp.id}.webp`),
      { data: out, width: W, height: H, channels: 3 },
      { quality: 90 },
    );
    console.log(`  wrote ${sp.id}.webp (${(info.bytes / 1024).toFixed(1)} KB)`);
  }
}

/**
 * 6b. 3 Taxi & Roadside Thailand-Leak Fix + Real Cambodian Posters Atlas + Photorealism Textures:
 *  - `taxi_khmer_posters_clean.webp` (2048×2048, 4×4 grid): keeps 9 iconic authentic vintage
 *    hand-painted Cambodian street signboards (dentist Kim Cheng, Romvong music, classic film,
 *    moto repair, watch/TV repair, Rachana & Maline salons, Chheng & Channa barbers) and replaces
 *    col 3 row 0 ("Chiang Mai Beauty Salon") + 6 repetitive barber cells with 7 REAL Cambodian
 *    brand posters & vintage Khmer music/cinema posters weathered with monsoon paper patina,
 *    tack corners, and matched warm tonal calibration (`maxLum <= 224`)!
 *  - `taxi_radio_dial_khmer.webp` (1024×512): photorealistic warm-amber automotive backlit glass
 *    **វិទ្យុ បាយ័ន** dial with Cambodian stations ONLY (ZERO `BANGKOK`).
 *  - `taxi_meter_face_khmer.webp` (1024×512): photorealistic vintage black wrinkle-enamel mechanical
 *    **ម៉ែត្រតាក់ស៊ី ភ្នំពេញ** faceplate with recessed ivory split-drum counters `៤,០០០ ៛` /
 *    `០៣.៨ គ.ម.` and weathered red/brass `ជួល / HIRED` flag.
 */
async function buildTaxiKhmerAssets() {
  // 1. Prepare 7 weathered REAL Cambodian brand/cinema posters for the 4×4 taxi/village poster atlas (504×504 each)
  const CELL = 504;
  const realAtlasReplacements = [
    // Replaces col 3, row 0 (former "Welcome to Chiang Mai Beauty Salon" leak!)
    {
      col: 3,
      row: 0,
      file: "poster_angkor_beer.jpg",
      fit: "cover",
      position: "center",
      seed: "atlas_angkor_beer",
      wear: 0.44,
    },
    // Replaces 6 repetitive barber cells with real Khmer commercial & vintage music/cinema posters
    {
      col: 1,
      row: 1,
      file: "poster_meechiet_square.jpg",
      fit: "cover",
      position: "center",
      seed: "atlas_meechiet_sq",
      wear: 0.42,
    },
    {
      col: 0,
      row: 2,
      file: "poster_vital_water.jpg",
      fit: "cover",
      position: "center",
      seed: "atlas_vital_water",
      wear: 0.44,
    },
    {
      col: 2,
      row: 2,
      file: "poster_leangleng_sauce.jpg",
      fit: "cover",
      position: "top",
      seed: "atlas_leangleng_sauce",
      wear: 0.46,
    },
    {
      col: 3,
      row: 2,
      file: "poster_lyly_snacks.jpg",
      fit: "contain",
      bg: { r: 244, g: 240, b: 232, alpha: 1 },
      seed: "atlas_lyly_snacks",
      wear: 0.42,
    },
    {
      col: 2,
      row: 3,
      file: "poster_rasmey_hang_meas.jpg",
      fit: "cover",
      position: "center",
      seed: "atlas_rhm_cd",
      wear: 0.46,
    },
    {
      col: 3,
      row: 3,
      file: "poster_khmer_vintage_cinema.jpg",
      fit: "cover",
      position: "top",
      seed: "atlas_vintage_cinema",
      wear: 0.5,
    },
  ];

  // Aged monsoon plaster/paper overlay shared across pasted wall posters for seamless atlas cohesion
  const plasterGrain = await loadRawRgb(matPath("painted_plaster_wall", "BC"), CELL, CELL);
  const tackOverlaySvg = Buffer.from(
    `<svg width="${CELL}" height="${CELL}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${CELL}" height="${CELL}" fill="none" stroke="#18120c" stroke-opacity="0.45" stroke-width="6"/>
      <rect x="8" y="8" width="${CELL - 16}" height="${CELL - 16}" fill="none" stroke="#efe4c8" stroke-opacity="0.22" stroke-width="1.5"/>
      <!-- Aged translucent masking-tape corners + rust tack spots -->
      <rect x="-14" y="10" width="58" height="16" transform="rotate(-38 15 18)" fill="#d6c496" fill-opacity="0.52"/>
      <rect x="${CELL - 44}" y="10" width="58" height="16" transform="rotate(38 ${CELL - 15} 18)" fill="#d6c496" fill-opacity="0.52"/>
      <circle cx="18" cy="18" r="4.5" fill="#2c180c" fill-opacity="0.72"/>
      <circle cx="${CELL - 18}" cy="18" r="4.5" fill="#2c180c" fill-opacity="0.72"/>
      <circle cx="18" cy="${CELL - 18}" r="4.5" fill="#2c180c" fill-opacity="0.72"/>
      <circle cx="${CELL - 18}" cy="${CELL - 18}" r="4.5" fill="#2c180c" fill-opacity="0.72"/>
    </svg>`,
  );

  const atlasComposites = [];
  for (const rep of realAtlasReplacements) {
    const src = realPosterPath(rep.file);
    const resizedPng = await sharp(src)
      .resize(CELL, CELL, {
        fit: rep.fit,
        position: rep.position ?? "center",
        background: rep.bg ?? { r: 28, g: 24, b: 20, alpha: 1 },
        kernel: sharp.kernel.lanczos3,
      })
      .composite([{ input: tackOverlaySvg, left: 0, top: 0 }])
      .png()
      .toBuffer();

    const finished = await finishPackagingTexture(resizedPng, {
      substrate: "aged_newsprint",
      wear: rep.wear,
      seed: rep.seed,
      halftone: 0.032,
      desaturate: 0.16,
      warmShift: 0.16,
      maxWhite: 210,
    });

    // Subtle rain-drip & wall plaster tooth so the real poster matches the aged street boards beside it
    const aged = Buffer.alloc(CELL * CELL * 3);
    for (let y = 0; y < CELL; y++) {
      const v = y / CELL;
      const edgeRain = Math.max(0, 0.1 - v) * 1.4 + Math.max(0, v - 0.86) * 1.7;
      for (let x = 0; x < CELL; x++) {
        const i = (y * CELL + x) * 3;
        const pL =
          (plasterGrain[i] * 0.3 + plasterGrain[i + 1] * 0.59 + plasterGrain[i + 2] * 0.11) / 255;
        const grain = 0.86 + 0.2 * pL;
        const grime = Math.max(0.68, 1.0 - edgeRain * 0.36);
        aged[i] = clampByte(finished.data[i] * grain * grime);
        aged[i + 1] = clampByte(finished.data[i + 1] * grain * grime);
        aged[i + 2] = clampByte(finished.data[i + 2] * grain * grime);
      }
    }
    const cellPng = await sharp(aged, { raw: { width: CELL, height: CELL, channels: 3 } })
      .png()
      .toBuffer();
    atlasComposites.push({
      input: cellPng,
      left: rep.col * 512 + 4,
      top: rep.row * 512 + 4,
    });
  }

  const posterAtlasSrc = path.join(TAXI_TEX_DIR, "T_taxi_khmer_posters_BC.png");
  const posterOutPath = path.join(OUT_DIR, "taxi_khmer_posters_clean.webp");
  await sharp(posterAtlasSrc)
    .composite(atlasComposites)
    .webp({ quality: 88, effort: 5 })
    .toFile(posterOutPath);
  console.log(
    `  wrote taxi_khmer_posters_clean.webp (${(fs.statSync(posterOutPath).size / 1024).toFixed(1)} KB)`,
  );

  // 2. Photorealistic backlit warm-amber automotive glass radio dial (1024×512) — ZERO BANGKOK!
  const dialW = 1024;
  const dialH = 512;
  const mwStations = [
    { kh: "ភ្នំពេញ", freq: "918", x: 162 },
    { kh: "កំពង់ចាម", freq: "1040", x: 326 },
    { kh: "បាត់ដំបង", freq: "1180", x: 492 },
    { kh: "សៀមរាប", freq: "1310", x: 658 },
    { kh: "កំពត", freq: "1420", x: 786 },
    { kh: "ព្រះសីហនុ", freq: "1540", x: 904 },
  ];
  const mwScaleNums = [
    ["550", 96],
    ["700", 232],
    ["900", 374],
    ["1100", 522],
    ["1300", 672],
    ["1500", 814],
    ["1600", 928],
  ];
  let dialTickSvg = "";
  for (let t = 0; t <= 48; t++) {
    const tx = 96 + (t / 48) * 832;
    const major = t % 4 === 0;
    dialTickSvg += `<line x1="${tx.toFixed(1)}" y1="${major ? 196 : 206}" x2="${tx.toFixed(1)}" y2="222" stroke="#1e1005" stroke-width="${major ? 3.2 : 1.5}"/>`;
  }
  for (let t = 0; t <= 40; t++) {
    const tx = 106 + (t / 40) * 812;
    const major = t % 5 === 0;
    dialTickSvg += `<line x1="${tx.toFixed(1)}" y1="316" x2="${tx.toFixed(1)}" y2="${major ? 342 : 332}" stroke="#162e24" stroke-width="${major ? 3 : 1.4}"/>`;
  }
  for (const s of mwStations) {
    dialTickSvg += `<circle cx="${s.x}" cy="222" r="5" fill="#8e1810" stroke="#f0c874" stroke-width="1.2"/>`;
  }

  const taxiRadioHtml = `
    <div style="position:relative;width:${dialW}px;height:${dialH}px;overflow:hidden;background:radial-gradient(ellipse 68% 64% at 48% 50%,#e2a442 0%,#b87020 52%,#6a380c 84%,#331806 100%);box-shadow:inset 0 0 0 14px #1d150f, inset 0 0 0 18px #6e5832, inset 0 0 42px 14px rgba(14,7,2,0.78)">
      <!-- Subtle top/bottom incandescent glass tube glow falloff -->
      <div style="position:absolute;inset:18px;pointer-events:none;background:linear-gradient(180deg,rgba(14,7,2,0.42) 0%,rgba(255,214,128,0.12) 22%,transparent 48%,rgba(255,198,108,0.08) 78%,rgba(14,7,2,0.52) 100%)"></div>
      <!-- Header: Bayon Radio Cambodia -->
      <div style="position:absolute;left:46px;right:46px;top:36px;display:flex;align-items:baseline;justify-content:space-between;z-index:3">
        <div style="display:flex;align-items:baseline;gap:14px">
          <span style="font-family:${FONT_DISPLAY};font-size:40px;line-height:1.2;letter-spacing:0;color:#241104;text-shadow:0 1px 0 rgba(255,220,145,0.45)">វិទ្យុ បាយ័ន</span>
          <span style="font-family:${FONT_CONDENSED};font-size:19px;font-weight:800;letter-spacing:2.4px;color:#3d1d08">BAYON AUTO · MW / SW</span>
        </div>
        <span style="font-family:${FONT_BODY};font-size:16px;font-weight:700;letter-spacing:0;color:#2a1406">វិទ្យុជាតិកម្ពុជា • ភ្នំពេញ</span>
      </div>
      <!-- Cambodian MW Station Callouts (ZERO BANGKOK!) -->
      ${mwStations
        .map(
          (s) =>
            `<div style="position:absolute;left:${s.x - 68}px;top:148px;width:136px;text-align:center;z-index:3">` +
            `<div style="font-family:${FONT_HERITAGE};font-size:21px;line-height:1.3;letter-spacing:0;color:#241105;text-shadow:0 1px 0 rgba(255,220,145,0.35)">${s.kh}</div>` +
            `<div style="font-family:${FONT_CONDENSED};font-size:13px;font-weight:700;letter-spacing:1.2px;color:#6c140c">${s.freq} kHz</div>` +
            `</div>`,
        )
        .join("")}
      <!-- Frequency Numbers along MW scale -->
      ${mwScaleNums
        .map(
          ([num, x]) =>
            `<div style="position:absolute;left:${x - 28}px;top:230px;width:56px;text-align:center;font-family:${FONT_LATIN};font-size:18px;font-weight:700;color:#231105;z-index:3">${num}</div>`,
        )
        .join("")}
      <!-- SW Band Stations (Cambodian regional + BBC / VOA) -->
      <div style="position:absolute;left:96px;right:96px;top:284px;display:flex;justify-content:space-between;align-items:center;z-index:3">
        <span style="font-family:${FONT_BODY};font-size:17px;font-weight:700;letter-spacing:0;color:#781610">ភ្នំពេញ SW</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2px;color:#183426">6.0 MC</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2px;color:#781610">BBC · LONDON</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2px;color:#183426">12.0 MC</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2px;color:#781610">VOA · KHMER</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2px;color:#183426">18.0 MC</span>
      </div>
      <!-- Scale lines & ticks SVG -->
      <svg xmlns="http://www.w3.org/2000/svg" width="${dialW}" height="${dialH}" viewBox="0 0 ${dialW} ${dialH}" style="position:absolute;inset:0;z-index:2">
        <line x1="88" y1="222" x2="936" y2="222" stroke="#1e1005" stroke-width="4"/>
        <line x1="88" y1="316" x2="936" y2="316" stroke="#162e24" stroke-width="3.5"/>
        ${dialTickSvg}
        <!-- Fine hairline dust/wipe glass reflection across dial -->
        <line x1="60" y1="96" x2="964" y2="74" stroke="#fff4d4" stroke-opacity="0.14" stroke-width="2"/>
        <line x1="120" y1="418" x2="880" y2="394" stroke="#fff4d4" stroke-opacity="0.08" stroke-width="1.5"/>
      </svg>
      <!-- Left/Right band markers -->
      <div style="position:absolute;left:42px;top:206px;font-family:${FONT_CONDENSED};font-size:22px;font-weight:800;color:#221005;z-index:3">MW</div>
      <div style="position:absolute;right:38px;top:208px;font-family:${FONT_CONDENSED};font-size:16px;font-weight:700;color:#221005;z-index:3">kHz</div>
      <div style="position:absolute;left:44px;top:304px;font-family:${FONT_CONDENSED};font-size:22px;font-weight:800;color:#162e24;z-index:3">SW</div>
      <div style="position:absolute;right:38px;top:306px;font-family:${FONT_CONDENSED};font-size:16px;font-weight:700;color:#162e24;z-index:3">MC</div>
      <!-- Footer line -->
      <div style="position:absolute;left:56px;right:56px;bottom:38px;border-top:1.5px solid rgba(40,20,6,0.45);padding-top:10px;display:flex;justify-content:space-between;align-items:center;z-index:3">
        <span style="font-family:${FONT_BODY};font-size:17px;font-weight:700;letter-spacing:0;color:#261205">រលកធាតុអាកាស មធ្យម និង ខ្លី • ភ្នំពេញ</span>
        <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2.4px;color:#301808">ONDES MOYENNES · CAMBODGE</span>
      </div>
      <!-- Translucent glowing crimson needle + soft offset cast shadow on scale (clear of all text & ticks!) -->
      <div style="position:absolute;left:316px;top:210px;width:10px;height:212px;background:rgba(28,8,4,0.42);filter:blur(3px);z-index:4"></div>
      <div style="position:absolute;left:310px;top:206px;width:9px;height:218px;background:linear-gradient(90deg,#7c100a,#d4241a 45%,#f46648 62%,#86120c);border-radius:2px;box-shadow:0 0 10px rgba(212,38,24,0.55);z-index:5"></div>
    </div>`;

  // 3. Photorealistic vintage mechanical black wrinkle-enamel taxi meter faceplate (1024×512)
  const meterDrum = (ch, highlight = false) =>
    `<div style="position:relative;width:62px;height:94px;border-radius:5px;overflow:hidden;` +
    `background:linear-gradient(180deg,#090908 0%,#1f1d1a 22%,#262420 50%,#1b1916 78%,#070706 100%);` +
    `border:2px solid #544b3c;box-shadow:inset 0 10px 14px rgba(0,0,0,0.88), inset 0 -10px 14px rgba(0,0,0,0.88);` +
    `display:flex;align-items:center;justify-content:center">` +
    `<div style="position:absolute;left:0;right:0;top:50%;height:1.5px;background:rgba(0,0,0,0.58);z-index:3"></div>` +
    `<span style="font-family:${FONT_DISPLAY};font-size:52px;line-height:1;letter-spacing:0;color:${highlight ? "#e2b254" : "#ece2c6"};text-shadow:0 2px 3px rgba(0,0,0,0.85);position:relative;z-index:2">${ch}</span>` +
    `</div>`;

  const smallDrum = (ch, accent = false) =>
    `<div style="position:relative;width:40px;height:56px;border-radius:4px;overflow:hidden;` +
    `background:linear-gradient(180deg,#0b0a09 0%,#22201c 28%,#272521 50%,#1d1b18 76%,#080807 100%);` +
    `border:1.5px solid #4e4536;box-shadow:inset 0 7px 10px rgba(0,0,0,0.85), inset 0 -7px 10px rgba(0,0,0,0.85);` +
    `display:flex;align-items:center;justify-content:center">` +
    `<div style="position:absolute;left:0;right:0;top:50%;height:1px;background:rgba(0,0,0,0.52);z-index:3"></div>` +
    `<span style="font-family:${FONT_DISPLAY};font-size:31px;line-height:1;letter-spacing:0;color:${accent ? "#d8644a" : "#e5dac0"};position:relative;z-index:2">${ch}</span>` +
    `</div>`;

  const slottedScrew = (x, y) =>
    `<div style="position:absolute;left:${x}px;top:${y}px;width:24px;height:24px;border-radius:50%;` +
    `background:radial-gradient(circle at 35% 32%,#bfa062 0%,#7a602e 58%,#362812 100%);` +
    `border:1.5px solid #16110a;box-shadow:0 2px 4px rgba(0,0,0,0.75);z-index:6">` +
    `<div style="position:absolute;left:3px;right:3px;top:10px;height:3px;background:#1a1309;transform:rotate(-28deg)"></div></div>`;

  const taxiMeterHtml = `
    <div style="position:relative;width:${dialW}px;height:${dialH}px;overflow:hidden;background:radial-gradient(ellipse 86% 80% at 48% 45%,#282522 0%,#1a1816 62%,#0f0e0d 100%);padding:30px 44px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:inset 0 0 0 10px #3a342c, inset 0 0 0 13px #141210, inset 0 0 30px rgba(0,0,0,0.78)">
      <!-- Subtle angled glass reflection streak over faceplate -->
      <div style="position:absolute;inset:14px;pointer-events:none;z-index:5;background:linear-gradient(156deg,rgba(255,248,228,0.08) 0%,rgba(255,248,228,0.02) 32%,transparent 36%,rgba(0,0,0,0.18) 100%)"></div>
      <!-- Brass engraved manufacturer top nameplate -->
      <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:4px 28px 10px;border-bottom:2px solid #6e5c3c">
        <div style="display:flex;align-items:baseline;gap:14px">
          <span style="font-family:${FONT_DISPLAY};font-size:38px;line-height:1.2;letter-spacing:0;color:#e4cfa0;text-shadow:0 2px 4px rgba(0,0,0,0.85)">ម៉ែត្រតាក់ស៊ី ភ្នំពេញ</span>
          <span style="font-family:${FONT_CONDENSED};font-size:17px;font-weight:700;letter-spacing:2.4px;color:#b89e6c">TAXIMÈTRE · PHNOM PENH</span>
        </div>
        <span style="padding:3px 10px;border:1px solid #8a7448;font-family:Menlo,monospace;font-size:13px;font-weight:700;color:#c9b484">NO. 0418</span>
      </div>
      <!-- Center mechanical recessed counters + HIRED flag plate -->
      <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:26px;padding:6px 10px">
        <!-- Left: Main Fare split-drum window (4,000 riels) -->
        <div style="flex:1;display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;align-items:center;justify-content:space-between">
            <span style="font-family:${FONT_BODY};font-size:18px;font-weight:700;letter-spacing:0;color:#d6c6a2">តម្លៃដំណើរ (រៀល)</span>
            <span style="font-family:${FONT_CONDENSED};font-size:15px;font-weight:700;letter-spacing:2px;color:#a8946e">FARE · RIELS</span>
          </div>
          <!-- Recessed steel bezel around fare drums -->
          <div style="padding:12px 14px;background:#0a0908;border:3px solid #6b5b40;border-radius:6px;box-shadow:inset 0 4px 12px rgba(0,0,0,0.92), 0 1px 0 rgba(235,214,168,0.22);display:flex;align-items:center;justify-content:center;gap:14px">
            ${meterDrum("៤")}
            <span style="font-family:${FONT_DISPLAY};font-size:44px;color:#b89f6e;margin-top:26px">,</span>
            ${meterDrum("០")}
            ${meterDrum("០")}
            ${meterDrum("០")}
            <div style="padding-left:10px;font-family:${FONT_DISPLAY};font-size:44px;color:#e0b452">៛</div>
          </div>
          <!-- Secondary Distance & Wait Time counter row (03.8 km) -->
          <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:4px">
            <div style="display:flex;align-items:center;gap:10px">
              <div style="padding:6px 8px;background:#0a0908;border:2px solid #594b36;border-radius:5px;display:flex;align-items:center;gap:5px">
                ${smallDrum("០")}
                ${smallDrum("៣")}
                <span style="font-family:${FONT_DISPLAY};font-size:28px;color:#c9b484;margin-top:14px">.</span>
                ${smallDrum("៨", true)}
              </div>
              <div style="display:flex;flex-direction:column;gap:1px">
                <span style="font-family:${FONT_BODY};font-size:17px;font-weight:700;letter-spacing:0;color:#dfd0ae">គ.ម. • គីឡូម៉ែត្រ</span>
                <span style="font-family:${FONT_CONDENSED};font-size:13px;letter-spacing:1.8px;color:#9e8c68">DISTANCE KM</span>
              </div>
            </div>
            <div style="padding:6px 12px;background:#12110f;border:1.5px solid #4e4230;border-radius:4px;text-align:right">
              <div style="font-family:${FONT_BODY};font-size:15px;font-weight:700;letter-spacing:0;color:#d6c49c">រង់ចាំ៖ ០២ នាទី</div>
              <div style="font-family:${FONT_CONDENSED};font-size:12px;letter-spacing:1.6px;color:#9a8864">WAITING TIME</div>
            </div>
          </div>
        </div>
        <!-- Right: Weathered red & brass mechanical HIRED status flag plate -->
        <div style="width:236px;display:flex;flex-direction:column;gap:12px;align-items:stretch;flex-shrink:0">
          <div style="padding:18px 16px;background:linear-gradient(155deg,#a2221a 0%,#7c1510 62%,#560d0a 100%);border:3.5px solid #b89852;border-radius:6px;box-shadow:inset 0 2px 6px rgba(255,220,170,0.22), 0 4px 12px rgba(0,0,0,0.72);text-align:center;display:flex;flex-direction:column;gap:4px">
            <div style="font-family:${FONT_DISPLAY};font-size:48px;line-height:1.18;letter-spacing:0;color:#f4e6c4;text-shadow:0 2px 4px rgba(18,4,2,0.75)">ជួល</div>
            <div style="height:1.5px;background:rgba(240,210,145,0.55);margin:2px 14px"></div>
            <div style="font-family:${FONT_CONDENSED};font-size:26px;font-weight:800;letter-spacing:4px;color:#f0cf76">HIRED</div>
          </div>
          <div style="padding:8px 12px;background:#141210;border:1.5px solid #6b5a3c;border-radius:4px;text-align:center">
            <div style="font-family:${FONT_BODY};font-size:15px;font-weight:700;letter-spacing:0;color:#d8c49a">តម្លៃគោល៖ ២,០០០ ៛</div>
            <div style="font-family:${FONT_CONDENSED};font-size:13px;letter-spacing:2px;color:#a8946e">TARIF II · NUIT</div>
          </div>
        </div>
      </div>
      <!-- Bottom engraved stamp -->
      <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:8px 28px 2px;border-top:1.5px solid #594b34">
        <span style="font-family:${FONT_BODY};font-size:16px;font-weight:700;letter-spacing:0;color:#c8b48c">ភ្នំពេញ • ព្រះរាជាណាចក្រកម្ពុជា</span>
        <span style="font-family:${FONT_CONDENSED};font-size:14px;font-weight:700;letter-spacing:2px;color:#9e8a64">CONTRÔLE MUNICIPAL · CAMBODGE</span>
      </div>
      ${slottedScrew(22, 22)}
      ${slottedScrew(dialW - 46, 22)}
      ${slottedScrew(22, dialH - 46)}
      ${slottedScrew(dialW - 46, dialH - 46)}
    </div>`;

  // Render taxi radio dial & mechanical meter faceplate in parallel
  const rendered = await renderLabelsBatch(
    [
      { id: "taxi_radio_dial", width: dialW, height: dialH, html: taxiRadioHtml },
      { id: "taxi_meter_face", width: dialW, height: dialH, html: taxiMeterHtml },
    ],
    { scale: 2, concurrency: 2, format: "raw" },
  );

  // B. Finish `taxi_radio_dial_khmer.webp` with subtle glass dust & warm glow preservation
  const radioRaw = rendered.get("taxi_radio_dial").data;
  const glassDust = await loadRawRgb(matPath("rough_linen", "BC"), dialW, dialH);
  const glassMetal = await loadRawRgb(matPath("metal_plate_02", "BC"), dialW, dialH);
  const radioOut = Buffer.alloc(dialW * dialH * 3);
  for (let y = 0; y < dialH; y++) {
    const v = y / dialH;
    for (let x = 0; x < dialW; x++) {
      const u = x / dialW;
      const p = y * dialW + x;
      const s4 = p * 4;
      const s3 = p * 3;
      const dL = (glassDust[s3] * 0.3 + glassDust[s3 + 1] * 0.59 + glassDust[s3 + 2] * 0.11) / 255;
      const mL =
        (glassMetal[s3] * 0.3 + glassMetal[s3 + 1] * 0.59 + glassMetal[s3 + 2] * 0.11) / 255;
      const inBezel = u < 0.022 || u > 0.978 || v < 0.044 || v > 0.956;
      const mod = inBezel ? 0.78 + 0.36 * mL : 0.92 + 0.11 * dL;
      const dustSpeck = !inBezel && dL > 0.84 ? (dL - 0.84) * 90 : 0;
      radioOut[s3] = clampByte(Math.min(224, radioRaw[s4] * mod + dustSpeck));
      radioOut[s3 + 1] = clampByte(Math.min(218, radioRaw[s4 + 1] * mod + dustSpeck * 0.92));
      radioOut[s3 + 2] = clampByte(Math.min(204, radioRaw[s4 + 2] * mod + dustSpeck * 0.76));
    }
  }
  const radioInfo = await writeWebp(
    path.join(OUT_DIR, "taxi_radio_dial_khmer.webp"),
    { data: radioOut, width: dialW, height: dialH, channels: 3 },
    { quality: 90 },
  );
  console.log(`  wrote taxi_radio_dial_khmer.webp (${(radioInfo.bytes / 1024).toFixed(1)} KB)`);

  // C. Finish `taxi_meter_face_khmer.webp` with real black wrinkle-enamel steel texture (`metal_plate_02` + `burned_ground_01`)
  const meterRaw = rendered.get("taxi_meter_face").data;
  const wrinkle = await loadRawRgb(matPath("burned_ground_01", "BC"), dialW, dialH);
  const meterOut = Buffer.alloc(dialW * dialH * 3);
  for (let y = 0; y < dialH; y++) {
    for (let x = 0; x < dialW; x++) {
      const p = y * dialW + x;
      const s4 = p * 4;
      const s3 = p * 3;
      const wL = (wrinkle[s3] * 0.3 + wrinkle[s3 + 1] * 0.59 + wrinkle[s3 + 2] * 0.11) / 255;
      const mL =
        (glassMetal[s3] * 0.3 + glassMetal[s3 + 1] * 0.59 + glassMetal[s3 + 2] * 0.11) / 255;
      const r = meterRaw[s4];
      const g = meterRaw[s4 + 1];
      const b = meterRaw[s4 + 2];
      const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
      // Stronger wrinkle-enamel micro-grain on dark cast-steel housing, gentler on ivory numerals & red flag
      const wrinkleGain = lum < 0.28 ? 0.68 + 0.56 * (0.55 * wL + 0.45 * mL) : 0.88 + 0.2 * mL;
      meterOut[s3] = clampByte(Math.min(224, r * wrinkleGain));
      meterOut[s3 + 1] = clampByte(Math.min(218, g * wrinkleGain));
      meterOut[s3 + 2] = clampByte(Math.min(204, b * wrinkleGain));
    }
  }
  const meterInfo = await writeWebp(
    path.join(OUT_DIR, "taxi_meter_face_khmer.webp"),
    { data: meterOut, width: dialW, height: dialH, channels: 3 },
    { quality: 90 },
  );
  console.log(`  wrote taxi_meter_face_khmer.webp (${(meterInfo.bytes / 1024).toFixed(1)} KB)`);
}

/**
 * 7. Round-11 Hero Photorealistic PBR textures for Village Shop Props & Kitchen Roof:
 *  - `barber_towel_bc/n.webp`: Real 2K `waffle_pique_cotton` + `rough_linen` warm vintage
 *    off-white terry cotton with authentic faded indigo & crimson woven dobby border stripes.
 *  - `brushed_steel_bc/n.webp`: Real `metal_plate_02` machined brushed steel for barber/tailor
 *    scissors, sewing machine faceplates/handwheels, and scale pointers.
 *  - `sewing_japanned_bc/n.webp`: Classic 1960s–1999 black japanned cast-iron enamel with subtle
 *    oil-rubbed edge patina & gold decorative filigree decal for the Singer/Butterfly machine.
 *  - `kitchen_thatch_under_bc/n.webp`: Smoke-cured rural Cambodian palm-leaf thatch underside
 *    (`thatch_roof_angled` + `reed_roof_04`) for the Kitchen House interior roof.
 */
async function buildRound11PropTextures(includeBake = false) {
  const S = 1024;

  // A. Laundered off-white woven terry-cotton barber/salon towel with softly faded dobby stripes (bake-only)
  if (includeBake) {
    const waffle = await loadRawRgb(matPath("waffle_pique_cotton", "BC"), S);
    const linen = await loadRawRgb(matPath("rough_linen", "BC"), S);
    const hess = await loadRawRgb(matPath("hessian_230", "BC"), S);
    const towelOut = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      // Woven dobby stripe bands near both hem edges with soft feathered yarn-bleed transitions
      const bandMask = (a, b) => {
        const mid = (a + b) * 0.5;
        const hw = (b - a) * 0.5;
        return Math.max(
          0,
          Math.min(1, 1 - Math.max(0, Math.abs(v - mid) - hw * 0.72) / (hw * 0.45)),
        );
      };
      const navyAmt = Math.max(
        bandMask(0.13, 0.156),
        bandMask(0.174, 0.184),
        bandMask(0.816, 0.826),
        bandMask(0.844, 0.87),
      );
      const redAmt = Math.max(bandMask(0.161, 0.169), bandMask(0.831, 0.839));
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const wL = (waffle[i] * 0.3 + waffle[i + 1] * 0.59 + waffle[i + 2] * 0.11) / 255;
        const lL = (linen[i] * 0.3 + linen[i + 1] * 0.59 + linen[i + 2] * 0.11) / 255;
        const hL = (hess[i] * 0.3 + hess[i + 1] * 0.59 + hess[i + 2] * 0.11) / 255;
        // Pronounced organic cotton terry loop & laundered slub contrast + soft age wear
        const terry = 0.56 + 0.52 * (0.55 * wL + 0.25 * lL + 0.2 * hL);
        const blotch = 0.92 + 0.1 * Math.sin(x * 0.018 + y * 0.013) * Math.cos(y * 0.022);
        const tone = terry * blotch;
        let r = 202 * tone;
        let g = 192 * tone;
        let b = 172 * tone;
        if (navyAmt > 0.01) {
          const k = navyAmt * (0.68 + 0.22 * wL);
          r = r * (1 - k) + 64 * tone * k;
          g = g * (1 - k) + 84 * tone * k;
          b = b * (1 - k) + 118 * tone * k;
        }
        if (redAmt > 0.01) {
          const k = redAmt * (0.64 + 0.22 * wL);
          r = r * (1 - k) + 148 * tone * k;
          g = g * (1 - k) + 64 * tone * k;
          b = b * (1 - k) + 56 * tone * k;
        }
        towelOut[i] = clampByte(r);
        towelOut[i + 1] = clampByte(g);
        towelOut[i + 2] = clampByte(b);
      }
    }
    await saveRgbWebp("barber_towel_bc.webp", towelOut, S, S, 88);
    await exportNormalFromPhoto(
      matPath("waffle_pique_cotton", "N"),
      "barber_towel_n.webp",
      S,
      1.75,
    );
  }

  // B. Machined brushed steel (scissors blades, sewing machine chrome/steel, scale pointer — RUNTIME)
  const plate = await loadRawRgb(matPath("metal_plate_02", "BC"), S);
  const plateB = await loadRawRgb(matPath("metal_plate", "BC"), S);
  const steelOut = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const pL = (plate[i] * 0.3 + plate[i + 1] * 0.59 + plate[i + 2] * 0.11) / 255;
      const bL = (plateB[i] * 0.3 + plateB[i + 1] * 0.59 + plateB[i + 2] * 0.11) / 255;
      const brush = 0.88 + 0.12 * Math.sin(y * 1.4 + pL * 4.0);
      const val = (0.58 + 0.34 * (0.6 * pL + 0.4 * bL)) * brush;
      steelOut[i] = clampByte(192 * val);
      steelOut[i + 1] = clampByte(194 * val);
      steelOut[i + 2] = clampByte(198 * val);
    }
  }
  await saveRgbWebp("brushed_steel_bc.webp", steelOut, S, S, 88);
  await exportNormalFromPhoto(matPath("metal_plate_02", "N"), "brushed_steel_n.webp", S, 0.72);

  if (includeBake) {
    // C. Vintage black japanned cast-iron enamel (bake-only)
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);
    const japanOut = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const pL = (plate[i] * 0.3 + plate[i + 1] * 0.59 + plate[i + 2] * 0.11) / 255;
        const rL = (rust[i] * 0.3 + rust[i + 1] * 0.59 + rust[i + 2] * 0.11) / 255;
        const speck = Math.max(0, 0.24 - rL) * 1.4;
        const base = 18 + 22 * pL;
        japanOut[i] = clampByte(base + speck * 48);
        japanOut[i + 1] = clampByte(base * 0.98 + speck * 32);
        japanOut[i + 2] = clampByte(base * 1.02 + speck * 18);
      }
    }
    await saveRgbWebp("sewing_japanned_bc.webp", japanOut, S, S, 88);
    await exportNormalFromPhoto(matPath("metal_plate", "N"), "sewing_japanned_n.webp", S, 0.65);

    // D. Smoke-darkened rural Cambodian woven palm-leaf thatch ceiling underside (bake-only)
    const thatch = await loadRawRgb(matPath("thatch_roof_angled", "BC"), S);
    const reed = await loadRawRgb(matPath("reed_roof_04", "BC"), S);
    const thatchOut = Buffer.alloc(S * S * 3);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = (y * S + x) * 3;
        const tL = (thatch[i] * 0.3 + thatch[i + 1] * 0.59 + thatch[i + 2] * 0.11) / 255;
        // Rich dark hearth-smoked golden-umber dried nipa palm & reed thatch (clear woven texture under lantern!)
        const smoke = 0.52 + 0.38 * tL;
        const r = (thatch[i] * 0.65 + reed[i] * 0.35) * 0.68 * smoke;
        const g = (thatch[i + 1] * 0.65 + reed[i + 1] * 0.35) * 0.62 * smoke;
        const b = (thatch[i + 2] * 0.65 + reed[i + 2] * 0.35) * 0.52 * smoke;
        thatchOut[i] = clampByte(r);
        thatchOut[i + 1] = clampByte(g);
        thatchOut[i + 2] = clampByte(b);
      }
    }
    await saveRgbWebp("kitchen_thatch_under_bc.webp", thatchOut, S, S, 88);
    await exportNormalFromPhoto(
      matPath("thatch_roof_angled", "N"),
      "kitchen_thatch_under_n.webp",
      S,
      1.65,
    );
  }
}

async function main() {
  const includeBake = process.argv.includes("--include-bake");
  console.log(
    `[build-round7-textures] Building photorealistic PBR maps & real Cambodian brand assets${includeBake ? " (including bake-only maps)" : " (runtime only)"}...`,
  );
  await buildWeatheredPaintedMetal("moto_red_metal", [132, 30, 24], 0.46, 0.82);
  if (includeBake) {
    await buildWeatheredPaintedMetal("moto_blue_metal", [32, 58, 86], 0.38, 0.84);
    await buildWeatheredPaintedMetal("gate_painted_iron", [34, 62, 58], 0.54, 0.78);
    await buildGateConcretePlaster();
  }
  await buildRuralCambodianGateMaterials(includeBake);
  await buildRealNoodlePackages();
  await buildNoodleShippingCartons();
  if (includeBake) {
    await buildKuyTeavSoupSurface();
  }
  await buildVintageEnamelSigns();
  await buildTaxiKhmerAssets();
  await buildRound11PropTextures(includeBake);
  console.log("[build-round7-textures] Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
