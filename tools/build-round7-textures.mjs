/**
 * Generates Round-7 photorealistic PBR materials, real 1990s–2000s instant noodle pillow-pack
 * & shipping-carton textures, savory kuy teav broth bowl maps, weathered compound gate concrete
 * & painted wrought-iron maps, weathered moto-shop painted metal maps, and weathered enamel/tin
 * street advertising signs into `public/assets/ep1/village-brands/`.
 *
 * Derived directly from real CC0 Poly Haven photographic scans (`art-source/library/materials/`)
 * and genuine non-Thai regional product photography (`art-source/textures/ep1/{village,studio}-brands/raw/`).
 *
 * STRICT ZERO-THAILAND POLICY: Cambodian & non-Thai regional brands ONLY.
 *
 * Run: `node tools/build-round7-textures.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
const VILLAGE_RAW = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
const STUDIO_RAW = path.join(ROOT, "art-source/textures/ep1/studio-brands/raw");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

function matPath(id, suffix) {
  const p = path.join(MAT_DIR, id, `${id}_${suffix}.jpg`);
  if (!fs.existsSync(p)) throw new Error(`Missing Poly Haven material: ${p}`);
  return p;
}

function rawPath(src) {
  if (src.startsWith("studio/")) return path.join(STUDIO_RAW, src.slice(7));
  if (src.startsWith("village/")) return path.join(VILLAGE_RAW, src.slice(8));
  return src;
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
async function buildRuralCambodianGateMaterials() {
  const S = 1024;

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
      const lichen = Math.max(0, Math.min(0.56, (0.5 - mL) * 1.25 + Math.max(0, 0.38 - tL) * 0.55));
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
 * 3. Real photographic instant noodle pillow-pack textures (Indomie Mi Goreng & Hảo Hảo Shrimp)
 * with realistic metallic crimped foil end-seal stripes + glossy crinkle normal map!
 * ZERO Thailand: Indomie (Indonesia) & Hảo Hảo (Vietnam) — ubiquitous in 1990s–2000s Cambodia!
 */
async function buildRealNoodlePackages() {
  const W = 512;
  const H = 384;
  const specs = [
    {
      out: "noodle_pack_indomie_bc.webp",
      src: rawPath("village/indomie_migoreng.jpg"),
      crop: [0.02, 0.03, 0.96, 0.94],
      crimpColor: "#d9c9a3",
    },
    {
      out: "noodle_pack_haohao_bc.webp",
      src: rawPath("studio/haohao_noodles.png"),
      crop: [0.04, 0.06, 0.92, 0.88],
      crimpColor: "#c82438",
    },
  ];

  for (const sp of specs) {
    const meta = await sharp(sp.src).metadata();
    const left = Math.round(meta.width * sp.crop[0]);
    const top = Math.round(meta.height * sp.crop[1]);
    const width = Math.min(meta.width - left, Math.round(meta.width * sp.crop[2]));
    const height = Math.min(meta.height - top, Math.round(meta.height * sp.crop[3]));

    const bodyW = W - 44;
    let bodyBuf = await sharp(sp.src)
      .extract({ left, top, width, height })
      .resize(bodyW, H, { fit: "fill", kernel: sharp.kernel.lanczos3 })
      .modulate({ brightness: 0.93, saturation: 0.96 })
      .png()
      .toBuffer();

    // Softly paint over the modern 2026 expiry print on Indomie's white header so it fits 1998/1999!
    if (sp.out === "noodle_pack_indomie_bc.webp") {
      const maskSvg = Buffer.from(
        `<svg width="${bodyW}" height="${H}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="p" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stop-color="#c4c3be" stop-opacity="1"/>
              <stop offset="72%" stop-color="#c0bfba" stop-opacity="0.96"/>
              <stop offset="100%" stop-color="#c0bfba" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <ellipse cx="${Math.round(bodyW * 0.74)}" cy="${Math.round(H * 0.14)}" rx="${Math.round(bodyW * 0.24)}" ry="${Math.round(H * 0.1)}" fill="url(#p)"/>
        </svg>`,
      );
      bodyBuf = await sharp(bodyBuf)
        .composite([{ input: maskSvg, left: 0, top: 0 }])
        .png()
        .toBuffer();
    }

    // Realistic crimped foil seal borders on left & right edges + subtle specular pillow vignette
    const crimpLines = [];
    for (let y = 0; y < H; y += 6) {
      crimpLines.push(
        `<rect x="0" y="${y}" width="22" height="2" fill="#000" fill-opacity="0.24"/>`,
      );
      crimpLines.push(
        `<rect x="${W - 22}" y="${y}" width="22" height="2" fill="#000" fill-opacity="0.24"/>`,
      );
    }
    const overlaySvg = Buffer.from(
      `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="pil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#000" stop-opacity="0.22"/>
            <stop offset="16%" stop-color="#fff" stop-opacity="0.06"/>
            <stop offset="50%" stop-color="#fff" stop-opacity="0.03"/>
            <stop offset="84%" stop-color="#000" stop-opacity="0.06"/>
            <stop offset="100%" stop-color="#000" stop-opacity="0.26"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="22" height="${H}" fill="${sp.crimpColor}"/>
        <rect x="${W - 22}" y="0" width="22" height="${H}" fill="${sp.crimpColor}"/>
        ${crimpLines.join("")}
        <rect x="22" y="0" width="3" height="${H}" fill="#000" fill-opacity="0.32"/>
        <rect x="${W - 25}" y="0" width="3" height="${H}" fill="#000" fill-opacity="0.32"/>
        <rect x="0" y="0" width="${W}" height="${H}" fill="url(#pil)"/>
      </svg>`,
    );

    await sharp({
      create: {
        width: W,
        height: H,
        channels: 4,
        background: { r: 220, g: 210, b: 195, alpha: 1 },
      },
    })
      .composite([
        { input: bodyBuf, left: 22, top: 0 },
        { input: overlaySvg, left: 0, top: 0 },
      ])
      .webp({ quality: 90, effort: 5 })
      .toFile(path.join(OUT_DIR, sp.out));
    const kb = (fs.statSync(path.join(OUT_DIR, sp.out)).size / 1024).toFixed(1);
    console.log(`  wrote ${sp.out} (${kb} KB)`);
  }

  // Subtle foil crinkle + crimped seal normal map from Poly Haven `fabric_pattern_05`
  const nRaw = await loadRawRgb(matPath("fabric_pattern_05", "N"), W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const inCrimp = x < 24 || x >= W - 24;
      let nx = ((nRaw[i] / 255) * 2 - 1) * (inCrimp ? 0.15 : 0.35);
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
 * 4. Real weathered corrugated cardboard shipping cartons for Indomie & Hảo Hảo (30-pack cases).
 */
async function buildNoodleShippingCartons() {
  const W = 512;
  const H = 384;
  const kraft = await loadRawRgb(matPath("hessian_230", "BC"), W, H);
  const grime = await loadRawRgb(matPath("old_planks_02", "BC"), W, H);
  const baseCard = Buffer.alloc(W * H * 3);
  for (let i = 0; i < kraft.length; i += 3) {
    const kL = (kraft[i] * 0.3 + kraft[i + 1] * 0.59 + kraft[i + 2] * 0.11) / 255;
    const gL = (grime[i] * 0.3 + grime[i + 1] * 0.59 + grime[i + 2] * 0.11) / 255;
    const tone = 0.72 + 0.28 * kL * (0.78 + 0.22 * gL);
    baseCard[i] = clampByte(178 * tone);
    baseCard[i + 1] = clampByte(138 * tone);
    baseCard[i + 2] = clampByte(94 * tone);
  }
  const cardPng = await sharp(baseCard, { raw: { width: W, height: H, channels: 3 } })
    .png()
    .toBuffer();

  const cartons = [
    {
      out: "indomie_carton_box.webp",
      src: rawPath("village/indomie_migoreng.jpg"),
      crop: [0.03, 0.04, 0.94, 0.92],
      accent: "#9e1c14",
      title: "INDOMIE · MI GORENG",
      sub: "30 PACKS × 80g · មីកញ្ចប់",
    },
    {
      out: "haohao_carton_box.webp",
      src: rawPath("studio/haohao_noodles.png"),
      crop: [0.05, 0.07, 0.9, 0.86],
      accent: "#b21e38",
      title: "HẢO HẢO · INSTANT NOODLES",
      sub: "30 PACKS × 75g · មីកញ្ចប់",
    },
  ];

  for (const c of cartons) {
    const meta = await sharp(c.src).metadata();
    const left = Math.round(meta.width * c.crop[0]);
    const top = Math.round(meta.height * c.crop[1]);
    const width = Math.min(meta.width - left, Math.round(meta.width * c.crop[2]));
    const height = Math.min(meta.height - top, Math.round(meta.height * c.crop[3]));
    const logo = await sharp(c.src)
      .extract({ left, top, width, height })
      .resize(260, 170, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .modulate({ brightness: 0.9, saturation: 0.88 })
      .png()
      .toBuffer();

    const svg = Buffer.from(
      `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
        <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="${c.accent}" stroke-width="6" stroke-opacity="0.82"/>
        <rect x="24" y="24" width="${W - 48}" height="52" fill="${c.accent}" fill-opacity="0.84"/>
        <text x="${W / 2}" y="58" text-anchor="middle" fill="#f3ebd6" font-family="Helvetica, Arial, sans-serif" font-weight="bold" font-size="24" letter-spacing="1.5">${c.title}</text>
        <rect x="24" y="${H - 68}" width="${W - 48}" height="40" fill="#2c1e14" fill-opacity="0.72"/>
        <text x="${W / 2}" y="${H - 42}" text-anchor="middle" fill="#ece0c2" font-family="Georgia, serif" font-weight="bold" font-size="18">${c.sub}</text>
        <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#3e2d1e" stroke-opacity="0.18" stroke-width="2"/>
        <rect x="0" y="0" width="${W}" height="16" fill="#1c140d" fill-opacity="0.28"/>
        <rect x="0" y="${H - 18}" width="${W}" height="18" fill="#1c140d" fill-opacity="0.34"/>
      </svg>`,
    );

    await sharp(cardPng)
      .composite([
        { input: svg, left: 0, top: 0 },
        { input: logo, left: Math.round((W - 260) / 2), top: 96 },
      ])
      .webp({ quality: 88, effort: 5 })
      .toFile(path.join(OUT_DIR, c.out));
    console.log(
      `  wrote ${c.out} (${(fs.statSync(path.join(OUT_DIR, c.out)).size / 1024).toFixed(1)} KB)`,
    );
  }
}

/**
 * 5. Photorealistic top-down savory Cambodian kuy teav / instant noodle soup bowl surface.
 * Crops the REAL cooked noodle photography directly from `indomie_migoreng.jpg` and blends it
 * seamlessly into dark glistening savory pork-bone broth with radial vignette — ZERO SVG clipart!
 */
async function buildKuyTeavSoupSurface() {
  const S = 512;
  // Extract the real high-res cooked noodles bowl region from `indomie_migoreng.jpg` (x: 34%..92%, y: 28%..92%)
  const srcPath = rawPath("village/indomie_migoreng.jpg");
  const meta = await sharp(srcPath).metadata();
  const crop = await sharp(srcPath)
    .extract({
      left: Math.round(meta.width * 0.37),
      top: Math.round(meta.height * 0.34),
      width: Math.round(meta.width * 0.54),
      height: Math.round(meta.height * 0.54),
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

      // Rich dark savory amber broth around the outer 28% ring, real photo noodles emerging in center!
      const noodleMask = Math.max(0, Math.min(1, 1.0 - Math.max(0, r - 0.52) / 0.42));
      const brothR = (54 + 34 * nL) * (1.0 - 0.28 * r);
      const brothG = (36 + 22 * nL) * (1.0 - 0.28 * r);
      const brothB = (16 + 10 * nL) * (1.0 - 0.28 * r);

      // Subtle glossy broth tint over noodles so they look soaked in steaming soup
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
 * 6. Weathered 1999–2000s Cambodian enamel/tin street advertising signs!
 * Every sign uses real non-Thai brand art + Poly Haven `rust_coarse_01` + `metal_plate_02`
 * flat steel edge-chipping & monsoon grime (ZERO corrugated roof stripes!).
 */
async function buildVintageEnamelSigns() {
  const rustTex = await loadRawRgb(matPath("rust_coarse_01", "BC"), 512, 320);

  async function makeSign({ out, w = 512, h = 320, bgHex, borderHex, header, sub, images }) {
    // 1. Base enamel plate + typography + corner mounting bolts + rust vignette
    const boltPos = [
      [18, 18],
      [w - 18, 18],
      [18, h - 18],
      [w - 18, h - 18],
    ];
    const bolts = boltPos
      .map(
        ([bx, by]) =>
          `<circle cx="${bx}" cy="${by}" r="7" fill="#3a1c0d" fill-opacity="0.72"/>
           <circle cx="${bx}" cy="${by}" r="3.5" fill="#160c07"/>`,
      )
      .join("");

    const baseSvg = Buffer.from(
      `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${w}" height="${h}" fill="${bgHex}"/>
        <rect x="8" y="8" width="${w - 16}" height="${h - 16}" fill="none" stroke="${borderHex}" stroke-width="5"/>
        <rect x="15" y="15" width="${w - 30}" height="${h - 30}" fill="none" stroke="${borderHex}" stroke-opacity="0.45" stroke-width="2"/>
        ${header ? `<text x="${w / 2}" y="52" text-anchor="middle" fill="${borderHex}" font-family="Georgia, serif" font-weight="bold" font-size="28" letter-spacing="1.2">${header}</text>` : ""}
        ${sub ? `<rect x="20" y="${h - 54}" width="${w - 40}" height="32" fill="#140f0b" fill-opacity="0.62"/><text x="${w / 2}" y="${h - 32}" text-anchor="middle" fill="#efe4c8" font-family="Georgia, serif" font-weight="bold" font-size="18">${sub}</text>` : ""}
        ${bolts}
      </svg>`,
    );

    const comps = [];
    for (const im of images) {
      const p = rawPath(im.src);
      let sh = sharp(p);
      if (im.rotate) sh = sh.rotate(im.rotate);
      const rotBuf = await sh.png().toBuffer();
      const meta = await sharp(rotBuf).metadata();
      let pipe = sharp(rotBuf);
      if (im.crop) {
        const [cl, ct, cw, ch] = im.crop;
        const left = Math.max(0, Math.round(meta.width * cl));
        const top = Math.max(0, Math.round(meta.height * ct));
        const width = Math.max(8, Math.min(meta.width - left, Math.round(meta.width * cw)));
        const height = Math.max(8, Math.min(meta.height - top, Math.round(meta.height * ch)));
        pipe = pipe.extract({ left, top, width, height });
      }
      const imgBuf = await pipe
        .resize(im.w, im.h, {
          fit: im.fit ?? "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .modulate({ brightness: 0.92, saturation: 0.9 })
        .png()
        .toBuffer();
      comps.push({ input: imgBuf, left: im.left, top: im.top });
    }

    const cleanRaw = await sharp(baseSvg)
      .composite(comps)
      .resize(w, h)
      .removeAlpha()
      .raw()
      .toBuffer();

    // Blend genuine Poly Haven `rusty_metal` edge corrosion & rain grime onto the tin sign!
    const rustResized =
      w === 512 && h === 320 ? rustTex : await loadRawRgb(matPath("rust_coarse_01", "BC"), w, h);

    const weathered = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      const ny = y / h;
      for (let x = 0; x < w; x++) {
        const nx = x / w;
        const i = (y * w + x) * 3;
        const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
        const rL =
          (rustResized[i] * 0.3 + rustResized[i + 1] * 0.59 + rustResized[i + 2] * 0.11) / 255;
        // Edge chips + subtle random rust pits + rain dirt darkening
        const edgeChip = Math.max(0, 1 - edgeDist / 0.085) * (0.65 + 0.55 * (1 - rL));
        const pit = Math.max(0, (0.28 - rL) * 2.4);
        const rustAmt = Math.max(0, Math.min(0.88, edgeChip * 0.72 + pit * 0.55));
        const dirt = 0.8 + 0.2 * rL - Math.max(0, 0.14 - ny) * 0.6 - Math.max(0, ny - 0.84) * 0.7;

        const cr = cleanRaw[i] * dirt;
        const cg = cleanRaw[i + 1] * dirt;
        const cb = cleanRaw[i + 2] * dirt;

        const rr = rustResized[i] * 0.75 + 24;
        const rg = rustResized[i + 1] * 0.52 + 10;
        const rb = rustResized[i + 2] * 0.38 + 6;

        weathered[i] = clampByte(cr * (1 - rustAmt) + rr * rustAmt);
        weathered[i + 1] = clampByte(cg * (1 - rustAmt) + rg * rustAmt);
        weathered[i + 2] = clampByte(cb * (1 - rustAmt) + rb * rustAmt);
      }
    }
    await saveRgbWebp(out, weathered, w, h, 88);
  }

  await makeSign({
    out: "sign_angkor_beer.webp",
    bgHex: "#102848",
    borderHex: "#d8b04a",
    header: "ស្រាបៀរអង្គរ · ANGKOR BEER",
    sub: "ភេសជ្ជៈត្រជាក់ · COLD DRINKS",
    images: [
      {
        src: "village/angkor_beer_logo.jpg",
        crop: [0.47, 0.04, 0.52, 0.92],
        left: 72,
        top: 64,
        w: 368,
        h: 194,
        fit: "contain",
      },
    ],
  });

  await makeSign({
    out: "sign_coca_cola.webp",
    bgHex: "#8d1414",
    borderHex: "#efe4d0",
    header: "ភេសជ្ជៈត្រជាក់ · ICE COLD",
    sub: "COCA-COLA · FANTA · VITAL WATER",
    images: [
      {
        src: "village/coca_cola.jpg",
        rotate: 90,
        crop: [0.16, 0.26, 0.68, 0.48],
        left: 36,
        top: 68,
        w: 440,
        h: 186,
        fit: "cover",
      },
    ],
  });

  await makeSign({
    out: "sign_castrol_2t.webp",
    bgHex: "#154026",
    borderHex: "#e6d8b4",
    header: "ជួសជុលម៉ូតូ · MOTO OIL",
    sub: "CASTROL 2T · ប្រេងម៉ាស៊ីនម៉ូតូ",
    images: [
      {
        src: "village/castrol_2t.jpg",
        crop: [0.16, 0.14, 0.68, 0.72],
        left: 76,
        top: 66,
        w: 360,
        h: 190,
        fit: "cover",
      },
    ],
  });

  await makeSign({
    out: "sign_shell_ngk.webp",
    bgHex: "#8a2216",
    borderHex: "#e8be3a",
    header: "SHELL X100 · NGK PLUGS",
    sub: "គ្រឿងបន្លាស់ម៉ូតូ · SPARE PARTS",
    images: [
      {
        src: "village/shell_x100.jpg",
        crop: [0.06, 0.1, 0.88, 0.8],
        left: 34,
        top: 68,
        w: 215,
        h: 186,
        fit: "cover",
      },
      {
        src: "village/ngk_plug_real.jpg",
        crop: [0.04, 0.04, 0.92, 0.92],
        left: 263,
        top: 68,
        w: 215,
        h: 186,
        fit: "cover",
      },
    ],
  });

  await makeSign({
    out: "sign_indomie_haohao.webp",
    bgHex: "#7c1a16",
    borderHex: "#edd696",
    header: "គុយទាវ · មីកញ្ចប់ · NOODLES",
    sub: "INDOMIE · HẢO HẢO · កាហ្វេទឹកកក",
    images: [
      {
        src: "village/indomie_migoreng.jpg",
        crop: [0.03, 0.04, 0.94, 0.92],
        left: 32,
        top: 68,
        w: 216,
        h: 184,
        fit: "cover",
      },
      {
        src: "studio/haohao_noodles.png",
        crop: [0.05, 0.06, 0.9, 0.88],
        left: 264,
        top: 68,
        w: 216,
        h: 184,
        fit: "cover",
      },
    ],
  });

  await makeSign({
    out: "sign_colgate_panadol.webp",
    bgHex: "#1c3258",
    borderHex: "#eae4d6",
    header: "ថ្នាំដុសធ្មេញ · ឱសថ",
    sub: "COLGATE · PANADOL · DETTOL",
    images: [
      {
        src: "studio/colgate.png",
        crop: [0.04, 0.24, 0.92, 0.52],
        left: 32,
        top: 72,
        w: 224,
        h: 176,
        fit: "contain",
      },
      {
        src: "village/panadol_sg.jpg",
        crop: [0.04, 0.14, 0.92, 0.7],
        left: 268,
        top: 72,
        w: 212,
        h: 176,
        fit: "contain",
      },
    ],
  });

  await makeSign({
    out: "sign_tiger_eagle.webp",
    bgHex: "#1f472a",
    borderHex: "#e6c468",
    header: "ប្រេងកូឡា · ប្រេងខ្យល់",
    sub: "TIGER BALM · EAGLE BRAND OIL",
    images: [
      {
        src: "studio/tiger_balm.png",
        left: 40,
        top: 68,
        w: 204,
        h: 184,
        fit: "contain",
      },
      {
        src: "studio/eagle_oil.jpg",
        crop: [0.16, 0.1, 0.68, 0.8],
        left: 268,
        top: 68,
        w: 204,
        h: 184,
        fit: "contain",
      },
    ],
  });

  await makeSign({
    out: "sign_milo_nescafe.webp",
    bgHex: "#1b4a2b",
    borderHex: "#e8d298",
    header: "កាហ្វេទឹកដោះគោ · មីឡូ",
    sub: "MILO · NESCAFÉ · KHONG GUAN",
    images: [
      {
        src: "village/milo_tin.jpg",
        crop: [0.54, 0.42, 0.42, 0.52],
        left: 38,
        top: 68,
        w: 206,
        h: 184,
        fit: "cover",
      },
      {
        src: "studio/nescafe_classic.png",
        crop: [0.18, 0.24, 0.64, 0.58],
        left: 268,
        top: 68,
        w: 206,
        h: 184,
        fit: "cover",
      },
    ],
  });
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
async function buildRound11PropTextures() {
  const S = 1024;

  // A. Laundered off-white woven terry-cotton barber/salon towel with softly faded dobby stripes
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
      return Math.max(0, Math.min(1, 1 - Math.max(0, Math.abs(v - mid) - hw * 0.72) / (hw * 0.45)));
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
  await exportNormalFromPhoto(matPath("waffle_pique_cotton", "N"), "barber_towel_n.webp", S, 1.75);

  // B. Machined brushed steel (scissors blades, sewing machine chrome/steel, scale pointer)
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

  // C. Vintage black japanned cast-iron enamel (Singer/Butterfly sewing machine + heavy tailor shear handles)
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

  // D. Smoke-darkened rural Cambodian woven palm-leaf thatch ceiling underside (`fs_kitchen`)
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

async function main() {
  console.log("[build-round7-textures] Building photorealistic PBR maps & 1990s brand assets...");
  await buildWeatheredPaintedMetal("moto_red_metal", [132, 30, 24], 0.46, 0.82);
  await buildWeatheredPaintedMetal("moto_blue_metal", [32, 58, 86], 0.38, 0.84);
  await buildWeatheredPaintedMetal("gate_painted_iron", [34, 62, 58], 0.54, 0.78);
  await buildGateConcretePlaster();
  await buildRuralCambodianGateMaterials();
  await buildRealNoodlePackages();
  await buildNoodleShippingCartons();
  await buildKuyTeavSoupSurface();
  await buildVintageEnamelSigns();
  await buildRound11PropTextures();
  console.log("[build-round7-textures] Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
