/**
 * Generates high-resolution, photorealistic PBR materials and authentic 1930s–1998
 * real-branded hero prop textures for ALL Episode 1 Village puzzle props into
 * `public/assets/ep1/village-brands/`.
 *
 * Derived directly from real CC0 Poly Haven photographic scans (`art-source/library/materials/`)
 * and genuine non-Thai regional product photography (`art-source/textures/ep1/{village,studio}-brands/raw/`).
 *
 * STRICT ZERO-THAILAND POLICY: Cambodian & non-Thai regional/international brands ONLY
 * (Angkor Beer, Yale, National/Matsushita, Caltex, Castrol, NGK, Staedtler Noris, Seikosha,
 * His Master's Voice, Hero Ink, Jönköpings Safety Matches, Service Géographique de l'Indochine).
 *
 * Run: `node tools/build-puzzle-props-textures.mjs`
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

async function saveRgbaWebp(filename, rgba, w, h = w, quality = 88) {
  const outPath = path.join(OUT_DIR, filename);
  await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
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
 * 3. Compound Gate Padlock — Real Vintage YALE Solid Brass Combination Padlock (`P02`)
 */
async function buildYalePadlockTextures() {
  const S = 512;
  const plate = await loadSeamlessMetal("BC", S);
  const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S);

  // Embossed YALE solid brass padlock front face
  const faceSvg = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="br" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#c29c52"/>
        <stop offset="48%" stop-color="#9c7836"/>
        <stop offset="100%" stop-color="#6c5020"/>
      </linearGradient>
    </defs>
    <rect width="${S}" height="${S}" fill="url(#br)"/>
    <!-- Chamfered outer brass frame -->
    <rect x="14" y="14" width="${S - 28}" height="${S - 28}" rx="12" fill="none" stroke="#473314" stroke-width="6"/>
    <rect x="22" y="22" width="${S - 44}" height="${S - 44}" rx="8" fill="none" stroke="#dec07c" stroke-opacity="0.45" stroke-width="2.5"/>
    <!-- Authentic stamped YALE trefoil / oval crest at top -->
    <ellipse cx="256" cy="76" rx="108" ry="42" fill="#7c5d26" stroke="#36240c" stroke-width="4.5"/>
    <ellipse cx="256" cy="76" rx="98" ry="34" fill="none" stroke="#d8b66c" stroke-opacity="0.5" stroke-width="2"/>
    <text x="256" y="92" text-anchor="middle" font-family="Georgia, serif" font-size="52" font-weight="bold" letter-spacing="6" fill="#261908">YALE</text>
    <!-- Recessed vertical combination dial housing border (center) -->
    <rect x="74" y="138" width="364" height="256" rx="8" fill="#2b2012" stroke="#463216" stroke-width="5"/>
    <!-- Alignment pointer arrows etched left & right -->
    <polygon points="40,252 68,266 40,280" fill="#241708"/>
    <polygon points="472,252 444,266 472,280" fill="#241708"/>
    <!-- Bottom stamped provenance & serial -->
    <text x="256" y="432" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" letter-spacing="3" fill="#2c1d0a">SOLID BRASS · ENGLAND</text>
    <text x="256" y="466" text-anchor="middle" font-family="Courier New, monospace" font-size="20" font-weight="bold" letter-spacing="4" fill="#3a2810">NO. 193-B</text>
    <!-- Corner brass pin rivets -->
    <circle cx="48" cy="48" r="10" fill="#5e461d" stroke="#2c1d0a" stroke-width="3"/>
    <circle cx="464" cy="48" r="10" fill="#5e461d" stroke="#2c1d0a" stroke-width="3"/>
    <circle cx="48" cy="464" r="10" fill="#5e461d" stroke="#2c1d0a" stroke-width="3"/>
    <circle cx="464" cy="464" r="10" fill="#5e461d" stroke="#2c1d0a" stroke-width="3"/>
  </svg>`);

  const baseRaw = await sharp(faceSvg).removeAlpha().raw().toBuffer();
  const out = Buffer.alloc(S * S * 3);
  const hgt = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 3;
      const pL = luma(plate, i);
      const rL = luma(rust, i);
      const bL = luma(baseRaw, i);
      const patina = Math.max(0, Math.min(0.45, (0.4 - rL) * 1.4));
      const grain = 0.8 + 0.34 * pL;
      out[i] = clampByte(baseRaw[i] * grain * (1 - patina) + 52 * patina);
      out[i + 1] = clampByte(baseRaw[i + 1] * grain * (1 - patina) + 48 * patina);
      out[i + 2] = clampByte(baseRaw[i + 2] * grain * (1 - patina) + 28 * patina);
      hgt[y * S + x] = bL * 0.72 + pL * 0.28;
    }
  }
  await saveRgbWebp("padlock_yale_face_bc.webp", out, S, S, 88);
  const metalN = await loadSeamlessMetal("N", S);
  await saveRgbWebp(
    "padlock_yale_face_n.webp",
    blendNormals(metalN, normalFromHeight(hgt, S, S, 3.0, false), 0.78),
    S,
    S,
    86,
  );

  // Knurled solid brass combination number wheel (512×128)
  // Cylinder is mounted horizontally (rotation.z = PI/2), so +U wraps upward along the front
  // face and V spans the wheel width — rotate each digit +90° with aspect correction so 0–9 stand
  // crisp, classically proportioned, and 100% upright facing the player!
  const W = 512;
  const H = 128;
  let ticks = "";
  for (let d = 0; d < 10; d++) {
    const cx = (d + 0.5) * (W / 10);
    const x0 = d * (W / 10);
    ticks += `<rect x="${x0.toFixed(1)}" y="0" width="2.5" height="${H}" fill="#2b1e0a" fill-opacity="0.72"/>`;
    ticks += `<g transform="translate(${cx.toFixed(1)} 64) rotate(90) scale(-0.68 1.38)"><text x="0" y="10" text-anchor="middle" font-family="Georgia, serif" font-size="28" font-weight="bold" fill="#181006">${d}</text></g>`;
  }
  // Diamond knurl bands along top & bottom edges of the wheel
  let knurl = "";
  for (let x = 0; x < W; x += 6) {
    knurl += `<line x1="${x}" y1="0" x2="${x + 14}" y2="24" stroke="#2c1f0c" stroke-opacity="0.55" stroke-width="2"/>`;
    knurl += `<line x1="${x + 14}" y1="0" x2="${x}" y2="24" stroke="#e4c67c" stroke-opacity="0.35" stroke-width="1.5"/>`;
    knurl += `<line x1="${x}" y1="${H - 24}" x2="${x + 14}" y2="${H}" stroke="#2c1f0c" stroke-opacity="0.55" stroke-width="2"/>`;
    knurl += `<line x1="${x + 14}" y1="${H - 24}" x2="${x}" y2="${H}" stroke="#e4c67c" stroke-opacity="0.35" stroke-width="1.5"/>`;
  }
  const wheelSvg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="wg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6b5020"/>
        <stop offset="22%" stop-color="#b89248"/>
        <stop offset="50%" stop-color="#cca85c"/>
        <stop offset="78%" stop-color="#a8843e"/>
        <stop offset="100%" stop-color="#5e441a"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#wg)"/>
    ${knurl}
    <line x1="0" y1="25" x2="${W}" y2="25" stroke="#3a2810" stroke-width="2.5"/>
    <line x1="0" y1="${H - 25}" x2="${W}" y2="${H - 25}" stroke="#3a2810" stroke-width="2.5"/>
    ${ticks}
  </svg>`);
  const wRaw = await sharp(wheelSvg).removeAlpha().raw().toBuffer();
  const wHgt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) wHgt[i] = luma(wRaw, i * 3);
  await saveRgbWebp("padlock_wheel_brass_bc.webp", wRaw, W, H, 88);
  await saveRgbWebp(
    "padlock_wheel_brass_n.webp",
    normalFromHeight(wHgt, W, H, 3.2, true),
    W,
    H,
    86,
  );
}

/**
 * 4. Upgraded Noodle Stall May 1998 Angkor Beer Promotional Wall Calendar (`P04`)
 *    Darker warm aged newsprint + genuine vintage Angkor Beer (SKD Sihanoukville) header badge
 *    so it NEVER blows out white under Sora's lantern!
 */
async function buildAngkorNoodleCalendar() {
  const W = 768;
  const H = 1024;
  const KHMER_DIGITS = ["០", "១", "២", "៣", "៤", "៥", "៦", "៧", "៨", "៩"];
  const toKm = (n) =>
    String(n)
      .split("")
      .map((ch) => (ch >= "0" && ch <= "9" ? KHMER_DIGITS[Number(ch)] : ch))
      .join("");

  const photoW = W - 56;
  const photoH = 266;
  const sunrisePath = path.join(VILLAGE_RAW, "angkor_wat_sunrise.jpg");
  const sunriseMeta = await sharp(sunrisePath).metadata();
  // Frame the iconic 5 golden sunrise spires of Angkor Wat cleanly (upper 56% of photo)
  const angkorPhoto = await sharp(sunrisePath)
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

  // Crop the genuine left-hand vintage Angkor Beer emblem from angkor_beer_logo.jpg
  const logoPath = path.join(VILLAGE_RAW, "angkor_beer_logo.jpg");
  const logoMeta = await sharp(logoPath).metadata();
  const angkorBadge = await sharp(logoPath)
    .extract({
      left: Math.round(logoMeta.width * 0.01),
      top: Math.round(logoMeta.height * 0.03),
      width: Math.round(logoMeta.width * 0.44),
      height: Math.round(logoMeta.height * 0.94),
    })
    .resize(138, 102, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .modulate({ brightness: 0.9, saturation: 0.86 })
    .png()
    .toBuffer();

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
    if (day <= 10) return `${toKm(day + 5)} កើត`;
    if (day <= 25) return `${toKm(day - 10)} រោច`;
    return `${toKm(day - 25)} កើត`;
  };

  const gx = 32;
  const gy = 456;
  const gw = W - 64;
  const cw = gw / 7;
  const ch = 72;

  let gridSvg = "";
  gridSvg += `<rect x="${gx}" y="${gy - 48}" width="${gw}" height="48" fill="#7c1814" rx="2"/>`;
  for (let c = 0; c < 7; c++) {
    const [km, en, isSun] = daysHeader[c];
    const cx = gx + c * cw + cw / 2;
    const fill = isSun ? "#f5d478" : "#eee0be";
    gridSvg += `<text x="${cx.toFixed(1)}" y="${gy - 25}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="15" font-weight="bold" fill="${fill}">${km}</text>`;
    gridSvg += `<text x="${cx.toFixed(1)}" y="${gy - 8}" text-anchor="middle" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="${isSun ? "#ecc35a" : "#dfd0ab"}">${en}</text>`;
    if (c > 0) {
      gridSvg += `<line x1="${(gx + c * cw).toFixed(1)}" y1="${gy - 48}" x2="${(gx + c * cw).toFixed(1)}" y2="${gy + ch * 6}" stroke="rgba(68,42,24,0.44)" stroke-width="1.5"/>`;
    }
  }
  gridSvg += `<rect x="${gx}" y="${gy}" width="${gw}" height="${ch * 6}" fill="rgba(218,200,164,0.48)" stroke="#58341c" stroke-width="2.2"/>`;
  for (let r = 1; r < 6; r++) {
    gridSvg += `<line x1="${gx}" y1="${gy + r * ch}" x2="${gx + gw}" y2="${gy + r * ch}" stroke="rgba(68,42,24,0.4)" stroke-width="1.5"/>`;
  }

  for (let day = 1; day <= 31; day++) {
    const idx = 5 + (day - 1);
    const r = Math.floor(idx / 7);
    const c = idx % 7;
    const x = gx + c * cw;
    const y = gy + r * ch;
    const cx = x + cw / 2;
    const isRed = c === 0 || holyDays.has(day);
    const numColor = isRed ? "#8c1512" : "#1c1510";

    gridSvg += `<text x="${(x + 13).toFixed(1)}" y="${(y + 38).toFixed(1)}" font-family="Georgia, serif" font-size="31" font-weight="bold" fill="${numColor}">${day}</text>`;
    gridSvg += `<text x="${(x + cw - 10).toFixed(1)}" y="${(y + 25).toFixed(1)}" text-anchor="end" font-family="Khmer Sangam MN, Khmer MN" font-size="15" font-weight="bold" fill="${isRed ? "#8a1814" : "#4a3828"}">${toKm(day)}</text>`;
    gridSvg += `<text x="${cx.toFixed(1)}" y="${(y + 59).toFixed(1)}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="11.5" fill="${holyDays.has(day) ? "#8f1b16" : "#584634"}">${day === 10 ? "វិសាខបូជា" : lunarNote(day)}</text>`;
    if (holyDays.has(day)) {
      gridSvg += `<circle cx="${(x + cw - 15).toFixed(1)}" cy="${(y + 40).toFixed(1)}" r="4" fill="#9a1e16"/>`;
    }
    if (day === 7) {
      // Hand-drawn greasy crimson betel-juice double ring around Day 7
      gridSvg += `<ellipse cx="${cx.toFixed(1)}" cy="${(y + ch * 0.48).toFixed(1)}" rx="${(cw * 0.44).toFixed(1)}" ry="${(ch * 0.44).toFixed(1)}" transform="rotate(-7 ${cx.toFixed(1)} ${(y + ch * 0.48).toFixed(1)})" fill="rgba(140,16,12,0.18)" stroke="#84100c" stroke-width="8"/>`;
      gridSvg += `<ellipse cx="${(cx + 2).toFixed(1)}" cy="${(y + ch * 0.5).toFixed(1)}" rx="${(cw * 0.48).toFixed(1)}" ry="${(ch * 0.42).toFixed(1)}" transform="rotate(6 ${cx.toFixed(1)} ${(y + ch * 0.48).toFixed(1)})" fill="none" stroke="rgba(116,14,10,0.72)" stroke-width="3.5"/>`;
    }
  }

  const baseSvg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="pbg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c9b894"/>
        <stop offset="52%" stop-color="#beab84"/>
        <stop offset="100%" stop-color="#a28e67"/>
      </linearGradient>
      <linearGradient id="mbar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#9e824c"/>
        <stop offset="50%" stop-color="#6e5628"/>
        <stop offset="100%" stop-color="#483616"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#pbg)"/>
    <rect x="0" y="0" width="${W}" height="24" fill="url(#mbar)"/>
    <circle cx="${W / 2}" cy="12" r="6" fill="#221910" stroke="#c8ad72" stroke-width="2"/>
    <rect x="20" y="34" width="${W - 40}" height="${photoH + 16}" fill="#6e1512" rx="3"/>
    <rect x="24" y="38" width="${W - 48}" height="${photoH + 8}" fill="none" stroke="#cfa954" stroke-width="2.5" rx="2"/>
    <!-- Authentic Khmer Title Banner -->
    <rect x="20" y="324" width="${W - 40}" height="62" fill="#6e1512" rx="3"/>
    <rect x="24" y="328" width="${W - 48}" height="54" fill="none" stroke="#cfa954" stroke-width="1.5" rx="2"/>
    <text x="${W / 2}" y="352" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="23" font-weight="bold" fill="#efd8a0">ប្រតិទិន ឆ្នាំ ១៩៩៨ · ព.ស. ២៥៤២ · ខែពិសាខ</text>
    <text x="${W / 2}" y="374" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="bold" letter-spacing="2" fill="#dfc076">KINGDOM OF CAMBODIA · MAY 1998</text>
    ${gridSvg}
    <!-- Authentic 1998 Angkor Beer (Cambrew / SKD Sihanoukville) Promotional Footer Strip -->
    <rect x="28" y="${H - 122}" width="${W - 56}" height="106" fill="#182e4a" stroke="#c29c46" stroke-width="2.5" rx="3"/>
    <text x="456" y="${H - 80}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="25" font-weight="bold" fill="#f0d690">ស្រាបៀរអង្គរ · ANGKOR BEER</text>
    <text x="456" y="${H - 52}" text-anchor="middle" font-family="Georgia, serif" font-size="15" font-weight="bold" letter-spacing="1.4" fill="#d9c698">BRASSERIE DE LA SKD · SIHANOUKVILLE · CAMBODIA</text>
    <text x="456" y="${H - 29}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="15" fill="#e0a694">“7th night of mourning — betel mark on Day 7”</text>
    <!-- Monsoon water stain & broth ring -->
    <ellipse cx="185" cy="790" rx="145" ry="52" fill="rgba(76,52,24,0.22)"/>
    <ellipse cx="620" cy="610" rx="68" ry="64" fill="none" stroke="rgba(74,44,18,0.28)" stroke-width="9"/>
    <line x1="0" y1="455" x2="${W}" y2="455" stroke="rgba(54,36,18,0.24)" stroke-width="2.5"/>
  </svg>`);

  const comp = await sharp(baseSvg)
    .composite([
      { input: angkorPhoto, left: 28, top: 42 },
      { input: angkorBadge, left: 42, top: H - 120 },
    ])
    .removeAlpha()
    .raw()
    .toBuffer();

  // Multiply subtle Poly Haven organic paper fiber & damp grime over the calendar
  const grime = await loadRawRgb(matPath("rough_linen", "BC"), W, H);
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < comp.length; i += 3) {
    const gL = luma(grime, i);
    const mod = 0.86 + 0.18 * gL;
    out[i] = clampByte(comp[i] * mod);
    out[i + 1] = clampByte(comp[i + 1] * mod);
    out[i + 2] = clampByte(comp[i + 2] * mod);
  }
  await saveRgbWebp("cambodia_calendar_noodle.webp", out, W, H, 90);
}

/**
 * 5. Barber Shop Vintage Valve Radio — Real NATIONAL (Matsushita Electric · Osaka, Japan) (`P05`)
 */
async function buildNationalRadioTextures() {
  // A. Illuminated backlit glass multi-band shortwave tuning dial (1024×512)
  const W = 1024;
  const H = 512;
  let mwTicks = "";
  const mwFreqs = [
    ["550", 96],
    ["650", 205],
    ["800", 345],
    ["1000", 495],
    ["1200", 645],
    ["1400", 785],
    ["1600", 928],
  ];
  for (const [f, x] of mwFreqs) {
    mwTicks += `<text x="${x}" y="148" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="28" font-weight="bold" fill="#221208">${f}</text>`;
    mwTicks += `<line x1="${x}" y1="158" x2="${x}" y2="194" stroke="#221208" stroke-width="4"/>`;
  }
  for (let t = 0; t <= 42; t++) {
    const x = 96 + (t / 42) * 832;
    mwTicks += `<line x1="${x.toFixed(1)}" y1="174" x2="${x.toFixed(1)}" y2="194" stroke="#2a1608" stroke-width="${t % 5 === 0 ? 3 : 1.5}"/>`;
  }

  let swTicks = "";
  const swCities = [
    ["PHNOM PENH", 160],
    ["SAIGON", 300],
    ["SINGAPORE", 455],
    ["HONG KONG", 620],
    ["TOKYO", 765],
    ["BBC · VOA", 890],
  ];
  for (const [city, x] of swCities) {
    swTicks += `<text x="${x}" y="274" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#7c1810">${city}</text>`;
    swTicks += `<circle cx="${x}" cy="292" r="4.5" fill="#7c1810"/>`;
  }
  const swFreqs = [
    ["4.0", 110],
    ["6.0", 245],
    ["9.0", 415],
    ["12", 570],
    ["16", 735],
    ["22", 915],
  ];
  for (const [f, x] of swFreqs) {
    swTicks += `<text x="${x}" y="352" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="24" font-weight="bold" fill="#183226">${f}</text>`;
    swTicks += `<line x1="${x}" y1="306" x2="${x}" y2="328" stroke="#183226" stroke-width="3.5"/>`;
  }
  for (let t = 0; t <= 36; t++) {
    const x = 110 + (t / 36) * 805;
    swTicks += `<line x1="${x.toFixed(1)}" y1="306" x2="${x.toFixed(1)}" y2="318" stroke="#183226" stroke-width="1.5"/>`;
  }

  const dialSvg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="glow" cx="50%" cy="50%" r="64%">
        <stop offset="0%" stop-color="#f8d88a"/>
        <stop offset="56%" stop-color="#dfa042"/>
        <stop offset="88%" stop-color="#9e5e1c"/>
        <stop offset="100%" stop-color="#5a320e"/>
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>
    <!-- Outer metallic brass mask frame -->
    <rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="8" fill="none" stroke="#2b1908" stroke-width="8"/>
    <rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="4" fill="none" stroke="#5c3614" stroke-width="2"/>
    <!-- Brand header -->
    <text x="115" y="78" font-family="Georgia, serif" font-style="italic" font-size="44" font-weight="bold" fill="#261406">National</text>
    <text x="${W - 54}" y="72" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="bold" letter-spacing="2" fill="#3a200c">ALL WAVE · 5 TUBE SUPERHETERODYNE</text>
    <!-- Horizontal scale bands -->
    <line x1="68" y1="194" x2="${W - 56}" y2="194" stroke="#221208" stroke-width="4"/>
    <text x="58" y="182" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="bold" fill="#221208">MW</text>
    <text x="${W - 44}" y="182" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="bold" fill="#221208">KC</text>
    ${mwTicks}
    <line x1="68" y1="306" x2="${W - 56}" y2="306" stroke="#183226" stroke-width="3.5"/>
    <text x="58" y="316" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="bold" fill="#183226">SW</text>
    <text x="${W - 44}" y="316" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="bold" fill="#183226">MC</text>
    ${swTicks}
    <!-- Vintage footer -->
    <line x1="64" y1="406" x2="${W - 64}" y2="406" stroke="#3a200c" stroke-opacity="0.5" stroke-width="2"/>
    <text x="${W / 2}" y="446" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" letter-spacing="3" fill="#2a1608">MATSUSHITA ELECTRIC · OSAKA · JAPAN</text>
    <!-- Red celluloid pointer needle shadow & shaft -->
    <rect x="572" y="96" width="8" height="304" fill="#a81610"/>
    <rect x="575" y="96" width="2" height="304" fill="#ff7a66" fill-opacity="0.7"/>
  </svg>`);
  await sharp(dialSvg)
    .webp({ quality: 90, effort: 5 })
    .toFile(path.join(OUT_DIR, "radio_national_dial_bc.webp"));
  console.log("  wrote radio_national_dial_bc.webp");

  // B. Stamped brass & enamel "National" speaker-grille badge (512×160)
  const badgeSvg = Buffer.from(`<svg width="512" height="160" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3c1110"/>
        <stop offset="50%" stop-color="#5a1814"/>
        <stop offset="100%" stop-color="#2a0a09"/>
      </linearGradient>
    </defs>
    <rect width="512" height="160" rx="14" fill="url(#bg)" stroke="#cfa854" stroke-width="10"/>
    <rect x="14" y="14" width="484" height="132" rx="8" fill="none" stroke="#e4c578" stroke-opacity="0.6" stroke-width="2.5"/>
    <text x="256" y="106" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="78" font-weight="bold" letter-spacing="3" fill="#e6c36c">National</text>
    <circle cx="34" cy="80" r="8" fill="#b48f40" stroke="#241608" stroke-width="2"/>
    <circle cx="478" cy="80" r="8" fill="#b48f40" stroke="#241608" stroke-width="2"/>
  </svg>`);
  await sharp(badgeSvg)
    .webp({ quality: 90, effort: 5 })
    .toFile(path.join(OUT_DIR, "radio_national_badge_bc.webp"));
  console.log("  wrote radio_national_badge_bc.webp");

  // C. Ventilated Masonite radio back panel with real manufacturer specs (512×384)
  let vents = "";
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 11; c++) {
      const vx = 48 + c * 40;
      const vy = 44 + r * 30;
      vents += `<rect x="${vx}" y="${vy}" width="24" height="11" rx="5" fill="#120d09"/>`;
    }
  }
  const backSvg = Buffer.from(`<svg width="512" height="384" xmlns="http://www.w3.org/2000/svg">
    <rect width="512" height="384" fill="#2c2219"/>
    <rect x="12" y="12" width="488" height="360" fill="none" stroke="#18120c" stroke-width="6"/>
    ${vents}
    <rect x="52" y="236" width="408" height="118" fill="#c7b590" stroke="#2a1d10" stroke-width="3"/>
    <text x="256" y="266" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" fill="#22150a">NATIONAL · MODEL R-508</text>
    <text x="256" y="294" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="bold" fill="#3a2818">MATSUSHITA ELECTRIC INDUSTRIAL CO., LTD.</text>
    <text x="256" y="318" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="13" fill="#46321e">OSAKA, JAPAN · AC 220V 50Hz · 5 VALVES</text>
    <text x="256" y="340" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" font-weight="bold" fill="#7c1812">CAUTION: DISCONNECT MAINS BEFORE REMOVING BACK</text>
  </svg>`);
  await sharp(backSvg)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "radio_backpanel_bc.webp"));
  console.log("  wrote radio_backpanel_bc.webp");
}

/**
 * 6. Moto Shop Workbench Props — Real CALTEX Home Kerosene Tin, STAEDTLER NORIS Pencil,
 *    and Photorealistic Weathered Khmer Kerosene Account Ledger (`P06`)
 */
async function buildMotoBenchTextures() {
  // A. Real weathered 4L CALTEX Home Kerosene metal tin (cropped cleanly from real caltex_kerosene.jpg!)
  {
    const S = 512;
    const calPath = path.join(STUDIO_RAW, "caltex_kerosene.jpg");
    const cMeta = await sharp(calPath).metadata();
    const rawCaltex = await sharp(calPath)
      .extract({
        left: Math.round(cMeta.width * 0.27),
        top: Math.round(cMeta.height * 0.12),
        width: Math.round(cMeta.width * 0.45),
        height: Math.round(cMeta.height * 0.65),
      })
      .resize(S, S, { fit: "fill", kernel: sharp.kernel.lanczos3 })
      .removeAlpha()
      .raw()
      .toBuffer();
    const rust = await loadRawRgb(matPath("rust_coarse_01", "BC"), S, S);
    const out = Buffer.alloc(S * S * 3);
    const hgt = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      const ny = y / S;
      // Horizontal embossed structural tin ribs at top & bottom bands
      const rib =
        Math.exp(-Math.pow((ny - 0.14) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.2) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.8) / 0.018, 2)) +
        Math.exp(-Math.pow((ny - 0.86) / 0.018, 2));
      for (let x = 0; x < S; x++) {
        const nx = x / S;
        const i = (y * S + x) * 3;
        const rL = luma(rust, i);
        const edge = Math.min(nx, 1 - nx, ny, 1 - ny);
        const edgeRust = Math.max(0, 1 - edge / 0.075) * (0.65 + 0.5 * (1 - rL));
        const oilGrime = 0.72 + 0.22 * rL - Math.max(0, ny - 0.75) * 0.45;
        const rustAmt = Math.max(0, Math.min(0.8, edgeRust * 0.65 + Math.max(0, 0.25 - rL) * 1.4));
        const ribShade = 0.94 + rib * 0.12;
        const cr = rawCaltex[i] * oilGrime * ribShade;
        const cg = rawCaltex[i + 1] * oilGrime * ribShade;
        const cb = rawCaltex[i + 2] * oilGrime * ribShade;
        out[i] = clampByte(cr * (1 - rustAmt) + (rust[i] * 0.75 + 20) * rustAmt);
        out[i + 1] = clampByte(cg * (1 - rustAmt) + (rust[i + 1] * 0.52 + 8) * rustAmt);
        out[i + 2] = clampByte(cb * (1 - rustAmt) + (rust[i + 2] * 0.38 + 4) * rustAmt);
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

  // B. Real STAEDTLER NORIS HB striped mechanic's pencil wrap (512×128)
  {
    const W = 512;
    const H = 128;
    // Cylinder side maps U around the 6 hex faces, V along length -> vertical yellow/black stripes!
    let stripes = "";
    const stripeW = W / 12;
    for (let k = 0; k < 12; k++) {
      stripes += `<rect x="${(k * stripeW).toFixed(1)}" y="0" width="${(stripeW + 0.5).toFixed(1)}" height="${H}" fill="${k % 2 === 0 ? "#c88e1c" : "#181512"}"/>`;
    }
    const pSvg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      ${stripes}
      <text x="64" y="72" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="bold" fill="#e5c874" transform="rotate(-90 64 72)">STAEDTLER NORIS · HB</text>
      <text x="234" y="72" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="bold" fill="#e5c874" transform="rotate(-90 234 72)">STAEDTLER NORIS · HB</text>
    </svg>`);
    await sharp(pSvg)
      .webp({ quality: 88, effort: 5 })
      .toFile(path.join(OUT_DIR, "pencil_staedtler_bc.webp"));
    console.log("  wrote pencil_staedtler_bc.webp");
  }

  // C. Photorealistic Aged Kerosene Account Ledger Open Spread (1024×1024)
  //    Pre-rotated -90° so CreateBox +Y top face reads upright facing the player!
  {
    const S = 1024;
    let ruled = "";
    for (let y = 148; y < S - 72; y += 44) {
      ruled += `<line x1="48" y1="${y}" x2="${S / 2 - 28}" y2="${y}" stroke="#2f567a" stroke-opacity="0.34" stroke-width="2"/>`;
      ruled += `<line x1="${S / 2 + 28}" y1="${y}" x2="${S - 48}" y2="${y}" stroke="#2f567a" stroke-opacity="0.34" stroke-width="2"/>`;
    }
    const svg = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pg" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#a8936d"/>
          <stop offset="44%" stop-color="#bfa982"/>
          <stop offset="50%" stop-color="#6a5436"/>
          <stop offset="56%" stop-color="#bfa982"/>
          <stop offset="100%" stop-color="#a48e68"/>
        </linearGradient>
      </defs>
      <rect width="${S}" height="${S}" fill="url(#pg)"/>
      <!-- Double-entry accounting vertical columns -->
      <line x1="126" y1="112" x2="126" y2="${S - 56}" stroke="#8e2820" stroke-opacity="0.45" stroke-width="2.5"/>
      <line x1="418" y1="112" x2="418" y2="${S - 56}" stroke="#8e2820" stroke-opacity="0.45" stroke-width="2.5"/>
      <line x1="428" y1="112" x2="428" y2="${S - 56}" stroke="#8e2820" stroke-opacity="0.3" stroke-width="1.5"/>
      <line x1="${S / 2 + 44}" y1="112" x2="${S / 2 + 44}" y2="${S - 56}" stroke="#8e2820" stroke-opacity="0.4" stroke-width="2"/>
      ${ruled}
      <!-- Left Page Header & Entries -->
      <text x="58" y="84" font-family="Khmer Sangam MN, Khmer MN" font-size="24" font-weight="bold" fill="#2a1c12">បញ្ជីប្រេងកាត · CALTEX</text>
      <text x="58" y="120" font-family="Georgia, serif" font-size="24" font-weight="bold" letter-spacing="1.5" fill="#241810">KEROSENE ACCOUNT LEDGER</text>
      <text x="64" y="182" font-family="Georgia, serif" font-size="18" fill="#3a281a">02/05</text>
      <text x="142" y="182" font-family="Georgia, serif" font-size="22" fill="#221710">Wat Road Stall · 2 tins</text>
      <text x="64" y="226" font-family="Georgia, serif" font-size="18" fill="#3a281a">04/05</text>
      <text x="142" y="226" font-family="Georgia, serif" font-size="22" fill="#221710">Barber Shop · 1 tin</text>
      <text x="64" y="270" font-family="Georgia, serif" font-size="18" fill="#3a281a">07/05</text>
      <text x="142" y="270" font-family="Georgia, serif" font-size="24" font-weight="bold" fill="#1e130b">Sok Family Farm</text>
      <text x="142" y="314" font-family="Georgia, serif" font-size="21" fill="#2b1c12">Caltex Lamp Oil · 4 tins</text>
      <text x="142" y="358" font-family="Georgia, serif" font-style="italic" font-size="19" fill="#463222">Paid in full — Funeral Vigil</text>
      <!-- Authentic weathered red rubber stamp: LOT 2 -->
      <g transform="rotate(-4 240 460)">
        <rect x="118" y="408" width="244" height="96" rx="6" fill="rgba(130,22,16,0.08)" stroke="#7c1610" stroke-width="6.5" stroke-opacity="0.86"/>
        <rect x="128" y="418" width="224" height="76" rx="3" fill="none" stroke="#7c1610" stroke-width="2" stroke-opacity="0.72"/>
        <text x="240" y="472" text-anchor="middle" font-family="Georgia, serif" font-size="52" font-weight="bold" letter-spacing="4" fill="#7c1610" fill-opacity="0.9">LOT 2</text>
      </g>
      <text x="142" y="576" font-family="Georgia, serif" font-size="20" fill="#322216">Castrol 2T · 2 tins (credit)</text>
      <text x="142" y="620" font-family="Georgia, serif" font-size="20" fill="#322216">NGK Spark Plug × 3</text>

      <!-- Right Page Gate Lock Order & Vigil Note -->
      <text x="${S / 2 + 64}" y="94" font-family="Khmer Sangam MN, Khmer MN" font-size="24" font-weight="bold" fill="#281a10">កំណត់ត្រាសោទ្វាររបង</text>
      <text x="${S / 2 + 64}" y="132" font-family="Georgia, serif" font-size="25" font-weight="bold" letter-spacing="1.5" fill="#22160d">GATE LOCK ORDER</text>
      <text x="${S / 2 + 78}" y="224" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#6e1610">1.  Calendar</text>
      <text x="${S / 2 + 78}" y="294" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#6e1610">2.  Knocks</text>
      <text x="${S / 2 + 78}" y="364" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#6e1610">3.  Lot</text>
      <line x1="${S / 2 + 68}" y1="422" x2="${S - 72}" y2="422" stroke="#3a2618" stroke-opacity="0.45" stroke-width="2"/>
      <text x="${S / 2 + 66}" y="502" font-family="Georgia, serif" font-style="italic" font-size="26" fill="#24180f">“Vigil begins one</text>
      <text x="${S / 2 + 66}" y="544" font-family="Georgia, serif" font-style="italic" font-size="26" fill="#24180f">hour past midnight.”</text>
      <text x="${S / 2 + 66}" y="618" font-family="Khmer Sangam MN, Khmer MN" font-size="22" fill="#442e1e">— ទុកសោនៅហាងជួសជុលម៉ូតូ</text>
      <!-- Realistic dark engine-oil thumbprint & kerosene ring stain -->
      <ellipse cx="268" cy="774" rx="88" ry="62" transform="rotate(14 268 774)" fill="rgba(42,30,16,0.28)"/>
      <ellipse cx="274" cy="768" rx="54" ry="38" fill="rgba(28,20,10,0.22)"/>
      <circle cx="808" cy="792" r="96" fill="none" stroke="rgba(68,46,20,0.24)" stroke-width="14"/>
      <ellipse cx="784" cy="842" rx="124" ry="72" fill="rgba(62,42,18,0.14)"/>
    </svg>`);

    // Rotate -90 deg (270 CW) to match CreateBox +Y face UV orientation and multiply real paper noise
    const rotRaw = await sharp(svg).rotate(270).removeAlpha().raw().toBuffer();
    const paperN = await loadRawRgb(matPath("rough_linen", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < rotRaw.length; i += 3) {
      const pL = luma(paperN, i);
      const m = 0.84 + 0.22 * pL;
      out[i] = clampByte(rotRaw[i] * m);
      out[i + 1] = clampByte(rotRaw[i + 1] * m);
      out[i + 2] = clampByte(rotRaw[i + 2] * m);
    }
    await saveRgbWebp("ledger_kerosene_spread_bc.webp", out, S, S, 90);
  }
}

/**
 * 7. 1932 Colonial Regulator Wall Clock — Real SEIKOSHA · TOKYO Porcelain Dial & Gold Etched Glass (`P16`)
 */
async function buildSeikoshaClockTextures() {
  const S = 1024;
  const cx = S / 2;
  const cy = S / 2;
  let ticks = "";
  for (let m = 0; m < 60; m++) {
    const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const major = m % 5 === 0;
    const r0 = major ? 414 : 434;
    const r1 = 460;
    ticks += `<line x1="${(cx + Math.cos(a) * r0).toFixed(1)}" y1="${(cy + Math.sin(a) * r0).toFixed(1)}" x2="${(cx + Math.cos(a) * r1).toFixed(1)}" y2="${(cy + Math.sin(a) * r1).toFixed(1)}" stroke="#1a140f" stroke-width="${major ? 8 : 3}"/>`;
  }
  const romans = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  let numSvg = "";
  romans.forEach((rn, idx) => {
    const a = (idx / 12) * Math.PI * 2 - Math.PI / 2;
    const tx = cx + Math.cos(a) * 342;
    const ty = cy + Math.sin(a) * 342;
    numSvg += `<text x="${tx.toFixed(1)}" y="${(ty + 22).toFixed(1)}" text-anchor="middle" font-family="Georgia, serif" font-size="72" font-weight="bold" fill="#18120c">${rn}</text>`;
  });

  const dialSvg = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="enamel" cx="48%" cy="46%" r="54%">
        <stop offset="0%" stop-color="#d2c3a4"/>
        <stop offset="68%" stop-color="#bca984"/>
        <stop offset="92%" stop-color="#96815c"/>
        <stop offset="100%" stop-color="#705d3f"/>
      </radialGradient>
    </defs>
    <rect width="${S}" height="${S}" fill="url(#enamel)"/>
    <!-- Outer & inner railroad chapter rings -->
    <circle cx="${cx}" cy="${cy}" r="462" fill="none" stroke="#18120c" stroke-width="8"/>
    <circle cx="${cx}" cy="${cy}" r="428" fill="none" stroke="#18120c" stroke-width="3.5"/>
    <circle cx="${cx}" cy="${cy}" r="254" fill="none" stroke="#2c2116" stroke-opacity="0.45" stroke-width="2.5"/>
    ${ticks}
    ${numSvg}
    <!-- Authentic 1930s SEIKOSHA · TOKYO heritage emblem above center -->
    <polygon points="${cx},288 ${cx + 22},310 ${cx},332 ${cx - 22},310" fill="none" stroke="#1e160e" stroke-width="3.5"/>
    <text x="${cx}" y="318" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" fill="#1e160e">S</text>
    <text x="${cx}" y="366" text-anchor="middle" font-family="Georgia, serif" font-size="36" font-weight="bold" letter-spacing="6" fill="#1a130c">SEIKOSHA</text>
    <text x="${cx}" y="394" text-anchor="middle" font-family="Georgia, serif" font-size="16" letter-spacing="4" fill="#3a2c1e">TOKYO · REGULATOR</text>
    <!-- Dual antique brass-rimmed winding arbor keyholes (at 4 & 8 o'clock) -->
    <circle cx="${cx - 145}" cy="${cy + 115}" r="24" fill="#9a7a3e" stroke="#2a1e10" stroke-width="4"/>
    <circle cx="${cx - 145}" cy="${cy + 115}" r="14" fill="#120e0a"/>
    <circle cx="${cx + 145}" cy="${cy + 115}" r="24" fill="#9a7a3e" stroke="#2a1e10" stroke-width="4"/>
    <circle cx="${cx + 145}" cy="${cy + 115}" r="14" fill="#120e0a"/>
    <!-- Horologist Phnom Penh 1932 signature -->
    <text x="${cx}" y="${cy + 206}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="24" fill="#36281a">PHNOM PENH · 1932</text>
    <!-- Hairline porcelain enamel age cracks & oil halo around center -->
    <circle cx="${cx}" cy="${cy}" r="42" fill="rgba(54,38,20,0.16)"/>
    <path d="M 740 165 L 650 280 L 605 368 L 542 440" fill="none" stroke="rgba(42,28,16,0.55)" stroke-width="2.6"/>
    <path d="M 650 280 L 705 322 L 732 374" fill="none" stroke="rgba(42,28,16,0.4)" stroke-width="1.8"/>
    <path d="M 245 780 L 348 660 L 392 595" fill="none" stroke="rgba(42,28,16,0.42)" stroke-width="2"/>
  </svg>`);

  const rawDial = await sharp(dialSvg).removeAlpha().raw().toBuffer();
  const plaster = await loadRawRgb(matPath("white_plaster_rough_01", "BC"), S);
  const out = Buffer.alloc(S * S * 3);
  const hgt = new Float32Array(S * S);
  for (let i = 0; i < rawDial.length; i += 3) {
    const pL = luma(plaster, i);
    const mod = 0.88 + 0.16 * pL;
    out[i] = clampByte(rawDial[i] * mod);
    out[i + 1] = clampByte(rawDial[i + 1] * mod);
    out[i + 2] = clampByte(rawDial[i + 2] * mod);
    hgt[i / 3] = luma(rawDial, i) * 0.65 + pL * 0.35;
  }
  await saveRgbWebp("clock_seikosha_dial_bc.webp", out, S, S, 90);
  await saveRgbWebp(
    "clock_seikosha_dial_n.webp",
    normalFromHeight(hgt, S, S, 1.8, false),
    S,
    S,
    86,
  );

  // Reverse-painted antique gold scrollwork glass decal for lower pendulum door (512×768 RGBA)
  const GW = 512;
  const GH = 768;
  const glassSvg =
    Buffer.from(`<svg width="${GW}" height="${GH}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${GW}" height="${GH}" fill="rgba(22,26,24,0.22)"/>
    <!-- Delicate double gold colonial pinstripe border -->
    <rect x="28" y="28" width="${GW - 56}" height="${GH - 56}" fill="none" stroke="#c8a252" stroke-opacity="0.72" stroke-width="4"/>
    <rect x="40" y="40" width="${GW - 80}" height="${GH - 80}" fill="none" stroke="#c8a252" stroke-opacity="0.48" stroke-width="2"/>
    <!-- Arched top scrollwork filigree -->
    <path d="M 72 96 Q 256 36 440 96" fill="none" stroke="#cfa854" stroke-opacity="0.76" stroke-width="3.5"/>
    <path d="M 96 112 Q 256 64 416 112" fill="none" stroke="#cfa854" stroke-opacity="0.48" stroke-width="2"/>
    <!-- Bottom floral medallion crest -->
    <path d="M 72 ${GH - 96} Q 256 ${GH - 34} 440 ${GH - 96}" fill="none" stroke="#cfa854" stroke-opacity="0.76" stroke-width="3.5"/>
    <text x="${GW / 2}" y="${GH - 60}" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" letter-spacing="5" fill="#d4af5c" fill-opacity="0.78">REGULATOR</text>
    <!-- Subtle diagonal specular dust sheen on glass -->
    <polygon points="0,0 190,0 0,320" fill="rgba(220,224,210,0.06)"/>
    <polygon points="${GW},${GH} ${GW - 170},${GH} ${GW},${GH - 280}" fill="rgba(220,224,210,0.05)"/>
  </svg>`);
  const gRgba = await sharp(glassSvg).ensureAlpha().raw().toBuffer();
  await saveRgbaWebp("clock_pendulum_glass_bc.webp", gRgba, GW, GH, 88);
}

/**
 * 8. Sok's Study Gramophone — Real HIS MASTER'S VOICE Brass Plaque, 78 RPM Shellac Disc & Governor (`P18`)
 */
async function buildGramophoneTextures() {
  // A. Tarnished brass manufacturer's nameplate (`HIS MASTER'S VOICE`)
  {
    const W = 512;
    const H = 256;
    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pl" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#9e7b38"/>
          <stop offset="50%" stop-color="#c29e52"/>
          <stop offset="100%" stop-color="#6c501f"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="#1a140d"/>
      <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="8" fill="url(#pl)" stroke="#38270e" stroke-width="6"/>
      <rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="4" fill="none" stroke="#2e1f0a" stroke-width="2.5"/>
      <text x="${W / 2}" y="76" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" letter-spacing="3" fill="#221608">THE GRAMOPHONE CO. LTD.</text>
      <text x="${W / 2}" y="136" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="36" font-weight="bold" fill="#180e04">“His Master’s Voice”</text>
      <line x1="72" y1="160" x2="${W - 72}" y2="160" stroke="#2c1d0a" stroke-width="2"/>
      <text x="${W / 2}" y="196" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="bold" letter-spacing="4" fill="#261909">MODEL IV · LONDON · 1928</text>
      <circle cx="38" cy="38" r="9" fill="#5e4418" stroke="#1e1306" stroke-width="3"/>
      <circle cx="${W - 38}" cy="38" r="9" fill="#5e4418" stroke="#1e1306" stroke-width="3"/>
      <circle cx="38" cy="${H - 38}" r="9" fill="#5e4418" stroke="#1e1306" stroke-width="3"/>
      <circle cx="${W - 38}" cy="${H - 38}" r="9" fill="#5e4418" stroke="#1e1306" stroke-width="3"/>
    </svg>`);
    await sharp(svg)
      .webp({ quality: 90, effort: 5 })
      .toFile(path.join(OUT_DIR, "gramophone_hmv_plaque_bc.webp"));
    console.log("  wrote gramophone_hmv_plaque_bc.webp");
  }

  // B. Authentic 78 RPM black shellac disc with concentric micro-grooves + crimson & gold HMV label (1024×1024)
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
        // Anisotropic sheen + dense fine 78 RPM shellac grooves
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

    const labelSvg =
      Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${cx}" cy="${cy}" r="154" fill="#6b1a16" stroke="#c8a252" stroke-width="5"/>
      <circle cx="${cx}" cy="${cy}" r="142" fill="none" stroke="#dfc076" stroke-width="2.5"/>
      <circle cx="${cx}" cy="${cy}" r="134" fill="none" stroke="#dfc076" stroke-opacity="0.5" stroke-width="1"/>
      <text x="${cx}" y="${cy - 68}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="22" font-weight="bold" fill="#ebd18c">His Master’s Voice</text>
      <text x="${cx}" y="${cy - 34}" text-anchor="middle" font-family="Georgia, serif" font-size="36" font-weight="bold" letter-spacing="4" fill="#f2deb0">SOK</text>
      <line x1="${cx - 88}" y1="${cy - 18}" x2="${cx + 88}" y2="${cy - 18}" stroke="#d6b462" stroke-width="1.8"/>
      <text x="${cx}" y="${cy + 48}" text-anchor="middle" font-family="Georgia, serif" font-size="18" font-weight="bold" letter-spacing="2" fill="#e8cf90">PRIVATE RECORD</text>
      <text x="${cx}" y="${cy + 78}" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#dfc484">PHNOM PENH · 1932</text>
      <text x="${cx}" y="${cy + 106}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="bold" letter-spacing="2" fill="#d4b468">78 R.P.M.</text>
      <circle cx="${cx}" cy="${cy}" r="16" fill="#181512" stroke="#c49e4c" stroke-width="2"/>
    </svg>`);
    const labelBuf = await sharp(labelSvg).png().toBuffer();

    await sharp(bc, { raw: { width: S, height: S, channels: 3 } })
      .composite([{ input: labelBuf, left: 0, top: 0 }])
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
 *    1930s Service Géographique de l'Indochine Battambang Seal Map,
 *    Incense Bundle Collar & Caltex Lamp Oil Bottle Label (`P17`, `P19`, `P20`, `P21`, `P22`)
 */
async function buildRelicAndDocumentTextures() {
  // A. Sok's Journal B (open desk drawer — warm darkened parchment so it never clips white!)
  {
    const W = 768;
    const H = 1024;
    let lines = "";
    for (let y = 140; y < H - 64; y += 44) {
      lines += `<line x1="48" y1="${y}" x2="${W - 48}" y2="${y}" stroke="#5a4934" stroke-opacity="0.22" stroke-width="1.5"/>`;
    }
    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="jp" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#b49f78"/>
          <stop offset="55%" stop-color="#a8926c"/>
          <stop offset="100%" stop-color="#8c7752"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#jp)"/>
      <rect x="24" y="24" width="${W - 48}" height="${H - 48}" fill="none" stroke="#4e3b24" stroke-opacity="0.32" stroke-width="2"/>
      ${lines}
      <!-- Aged iron-gall ink Khmer headings & notes -->
      <text x="68" y="102" font-family="Khmer Sangam MN, Khmer MN" font-size="38" font-weight="bold" fill="#2c1f14">ត្រាទីមួយ · កំណត់ត្រាសុខ</text>
      <text x="68" y="176" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#322316">ហិបដែកក្រោមក្ដារ — កូនសោបីបំណែក</text>
      <text x="68" y="242" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#322316">ពាងទឹកក្រោមផ្ទះ (J1 · J4 · ជង្រុក)</text>
      <text x="68" y="308" font-family="Khmer Sangam MN, Khmer MN" font-size="25" fill="#6b1b14">មុនម៉ោងបី — កុំងាកក្រោយ</text>
      <!-- Hand-drawn ink sketches of 3 Martaban water jars + key fragments -->
      <g stroke="#2f2216" stroke-width="3.2" fill="none">
        <ellipse cx="164" cy="548" rx="64" ry="80"/>
        <ellipse cx="164" cy="472" rx="44" ry="13"/>
        <path d="M 142 544 L 186 544 M 148 532 A 12 12 0 1 0 148 556"/>
        <ellipse cx="384" cy="548" rx="64" ry="80"/>
        <ellipse cx="384" cy="472" rx="44" ry="13"/>
        <path d="M 358 548 L 410 548"/>
        <ellipse cx="604" cy="548" rx="64" ry="80"/>
        <ellipse cx="604" cy="472" rx="44" ry="13"/>
        <path d="M 582 544 L 624 544 M 610 544 L 610 562 M 622 544 L 622 558"/>
      </g>
      <!-- Iron chest & bronze seal sketch -->
      <rect x="172" y="704" width="424" height="168" fill="rgba(54,36,18,0.06)" stroke="#2e2014" stroke-width="3.5"/>
      <line x1="252" y1="704" x2="252" y2="872" stroke="#2e2014" stroke-width="5"/>
      <line x1="516" y1="704" x2="516" y2="872" stroke="#2e2014" stroke-width="5"/>
      <circle cx="384" cy="788" r="42" fill="none" stroke="#6c1c14" stroke-width="3.5"/>
      <circle cx="384" cy="788" r="24" fill="none" stroke="#6c1c14" stroke-width="2"/>
      <text x="580" y="954" font-family="Khmer Sangam MN, Khmer MN" font-size="30" font-weight="bold" fill="#2a1d12">— សុខ (១៩៣២)</text>
      <!-- Damp foxing & ink blot stains -->
      <ellipse cx="128" cy="884" rx="92" ry="54" fill="rgba(68,46,22,0.22)"/>
      <circle cx="662" cy="142" r="48" fill="rgba(64,42,20,0.18)"/>
      <circle cx="520" cy="402" r="10" fill="rgba(34,22,12,0.34)"/>
    </svg>`);
    const raw = await sharp(svg).removeAlpha().raw().toBuffer();
    const pap = await loadRawRgb(matPath("rough_linen", "BC"), W, H);
    const out = Buffer.alloc(W * H * 3);
    for (let i = 0; i < raw.length; i += 3) {
      const pL = luma(pap, i);
      const m = 0.84 + 0.22 * pL;
      out[i] = clampByte(raw[i] * m);
      out[i + 1] = clampByte(raw[i + 1] * m);
      out[i + 2] = clampByte(raw[i + 2] * m);
    }
    await saveRgbWebp("sok_journal_b_bc.webp", out, W, H, 90);
  }

  // B. Sok's Wall Journal A (hidden behind study wall plank)
  {
    const W = 768;
    const H = 1152;
    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ja" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#b8a27a"/>
          <stop offset="50%" stop-color="#a89066"/>
          <stop offset="100%" stop-color="#8a744e"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#ja)"/>
      <text x="64" y="106" font-family="Khmer Sangam MN, Khmer MN" font-size="38" font-weight="bold" fill="#2c1f14">សៀវភៅកំណត់ហេតុ · សុខ</text>
      <line x1="60" y1="126" x2="${W - 60}" y2="126" stroke="#3c2a1a" stroke-width="2.5"/>
      <text x="72" y="218" font-family="Khmer Sangam MN, Khmer MN" font-size="30" fill="#2f2216">ឆ្នាំ ១៩១០ · ជីតា — ជា</text>
      <text x="72" y="308" font-family="Khmer Sangam MN, Khmer MN" font-size="30" fill="#2f2216">ឆ្នាំ ១៩២០ — កញ្ញា</text>
      <text x="72" y="398" font-family="Khmer Sangam MN, Khmer MN" font-size="30" fill="#2f2216">អ្នកតា · ជីវិតបួន · ត្រាប្រាំ</text>
      <text x="72" y="488" font-family="Khmer Sangam MN, Khmer MN" font-size="28" fill="#6b1a14">បំណុលមិនទាន់សងដាច់...</text>
      <path d="M 65 760 C 240 800 330 750 610 795" fill="none" stroke="#3e2c1a" stroke-width="3"/>
      <!-- 4 payments (3 crossed out) + 5 seals -->
      <g stroke="#342416" stroke-width="3.2" fill="none">
        <circle cx="170" cy="890" r="28"/><line x1="148" y1="868" x2="192" y2="912"/>
        <circle cx="310" cy="890" r="28"/><line x1="288" y1="868" x2="332" y2="912"/>
        <circle cx="450" cy="890" r="28"/><line x1="428" y1="868" x2="472" y2="912"/>
        <circle cx="590" cy="890" r="28" stroke="#7c1812"/>
        <circle cx="145" cy="1008" r="18"/><circle cx="265" cy="1008" r="16"/>
        <circle cx="385" cy="1008" r="18"/><circle cx="505" cy="1008" r="16"/>
        <circle cx="625" cy="1008" r="18"/>
      </g>
      <ellipse cx="620" cy="640" rx="115" ry="74" fill="rgba(66,44,20,0.2)"/>
    </svg>`);
    const raw = await sharp(svg).removeAlpha().raw().toBuffer();
    const pap = await loadRawRgb(matPath("rough_linen", "BC"), W, H);
    const out = Buffer.alloc(W * H * 3);
    for (let i = 0; i < raw.length; i += 3) {
      const pL = luma(pap, i);
      const m = 0.84 + 0.22 * pL;
      out[i] = clampByte(raw[i] * m);
      out[i + 1] = clampByte(raw[i + 1] * m);
      out[i + 2] = clampByte(raw[i + 2] * m);
    }
    await saveRgbWebp("sok_journal_a_bc.webp", out, W, H, 90);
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

  // D. Authentic 1930s Service Géographique de l'Indochine — Battambang Seal Map (1024×1024)
  {
    const S = 1024;
    let contours = "";
    for (let i = 0; i < 8; i++) {
      const y = 120 + i * 110;
      contours += `<path d="M 36 ${y} C 260 ${y - 68} 640 ${y + 82} ${S - 36} ${y - 24}" fill="none" stroke="#6c593c" stroke-opacity="0.42" stroke-width="2"/>`;
    }
    const svg = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="mp" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#bca880"/>
          <stop offset="50%" stop-color="#ae976c"/>
          <stop offset="100%" stop-color="#8f7952"/>
        </linearGradient>
      </defs>
      <rect width="${S}" height="${S}" fill="url(#mp)"/>
      <!-- Double cartographic border & grid -->
      <rect x="24" y="24" width="${S - 48}" height="${S - 48}" fill="none" stroke="#2c2216" stroke-width="5"/>
      <rect x="34" y="34" width="${S - 68}" height="${S - 68}" fill="none" stroke="#2c2216" stroke-width="1.8"/>
      <line x1="256" y1="34" x2="256" y2="${S - 34}" stroke="#4e3e28" stroke-opacity="0.25" stroke-width="1.5"/>
      <line x1="512" y1="34" x2="512" y2="${S - 34}" stroke="#4e3e28" stroke-opacity="0.25" stroke-width="1.5"/>
      <line x1="768" y1="34" x2="768" y2="${S - 34}" stroke="#4e3e28" stroke-opacity="0.25" stroke-width="1.5"/>
      <line x1="34" y1="340" x2="${S - 34}" y2="340" stroke="#4e3e28" stroke-opacity="0.25" stroke-width="1.5"/>
      <line x1="34" y1="680" x2="${S - 34}" y2="680" stroke="#4e3e28" stroke-opacity="0.25" stroke-width="1.5"/>
      ${contours}
      <!-- Sangkae River winding blue-grey channel -->
      <path d="M 684 34 C 460 265 820 400 548 654 C 330 848 560 924 415 990" fill="none" stroke="#495f66" stroke-width="12" stroke-opacity="0.72"/>
      <path d="M 684 34 C 460 265 820 400 548 654 C 330 848 560 924 415 990" fill="none" stroke="#2c3a40" stroke-width="2" stroke-opacity="0.6"/>
      <!-- Official French Indochina Cartouche -->
      <rect x="52" y="52" width="440" height="106" fill="rgba(196,178,140,0.82)" stroke="#2c2216" stroke-width="2.5"/>
      <text x="272" y="84" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="bold" letter-spacing="1.5" fill="#261c12">SERVICE GÉOGRAPHIQUE DE L’INDOCHINE</text>
      <text x="272" y="118" text-anchor="middle" font-family="Georgia, serif" font-size="26" font-weight="bold" letter-spacing="3" fill="#1e150c">BATTAMBANG</text>
      <text x="272" y="144" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="15" fill="#463622">ÉCHELLE 1 : 100 000 · FEUILLE N° 14 (1931)</text>
      <!-- Compass rose -->
      <g transform="translate(888,136)" stroke="#261c12" stroke-width="2.2" fill="none">
        <circle r="46"/>
        <polygon points="0,-42 9,0 0,42 -9,0" fill="#261c12" fill-opacity="0.65"/>
        <line x1="-42" y1="0" x2="42" y2="0"/>
        <text x="0" y="-54" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="#261c12">N</text>
      </g>
      <!-- Sok's red-ink hand-drawn seal route & 5 circled seal locations -->
      <path d="M 278 680 L 438 522 L 744 412 L 818 206" fill="none" stroke="#7c1610" stroke-width="5" stroke-dasharray="14 10"/>
      <g stroke="#7c1610" stroke-width="4.5" fill="rgba(124,22,16,0.14)">
        <circle cx="278" cy="680" r="22"/><circle cx="438" cy="522" r="22"/>
        <circle cx="744" cy="412" r="22"/><circle cx="818" cy="206" r="22"/>
        <circle cx="240" cy="222" r="22"/>
      </g>
      <text x="114" y="756" font-family="Georgia, serif" font-style="italic" font-size="28" font-weight="bold" fill="#6b1610">The Village (Seal I)</text>
      <text x="720" y="468" font-family="Khmer Sangam MN, Khmer MN" font-size="24" font-weight="bold" fill="#6b1610">វត្តចាស់</text>
      <!-- Vertical & horizontal map fold wear creases -->
      <rect x="336" y="0" width="12" height="${S}" fill="rgba(48,32,14,0.22)"/>
      <rect x="678" y="0" width="12" height="${S}" fill="rgba(48,32,14,0.22)"/>
      <rect x="0" y="506" width="${S}" height="12" fill="rgba(48,32,14,0.2)"/>
    </svg>`);
    const raw = await sharp(svg).removeAlpha().raw().toBuffer();
    const lin = await loadRawRgb(matPath("rough_linen", "BC"), S);
    const out = Buffer.alloc(S * S * 3);
    for (let i = 0; i < raw.length; i += 3) {
      const lL = luma(lin, i);
      const m = 0.84 + 0.22 * lL;
      out[i] = clampByte(raw[i] * m);
      out[i + 1] = clampByte(raw[i + 1] * m);
      out[i + 2] = clampByte(raw[i + 2] * m);
    }
    await saveRgbWebp("sok_seal_map_bc.webp", out, S, S, 90);
  }

  // E. Vintage Khmer/Chinese Incense Stick Bundle Paper Collar (256×256)
  {
    const svg = Buffer.from(`<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">
      <rect width="256" height="256" fill="#7c1814"/>
      <rect x="10" y="10" width="236" height="236" fill="none" stroke="#d8b04c" stroke-width="5"/>
      <text x="128" y="106" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="30" font-weight="bold" fill="#f0d484">ធូបក្រអូប</text>
      <text x="128" y="152" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="bold" fill="#ebd28c">SANDALWOOD</text>
      <text x="128" y="192" text-anchor="middle" font-family="Georgia, serif" font-size="16" fill="#d8be74">PHNOM PENH</text>
    </svg>`);
    await sharp(svg)
      .webp({ quality: 88, effort: 5 })
      .toFile(path.join(OUT_DIR, "incense_collar_khmer_bc.webp"));
    console.log("  wrote incense_collar_khmer_bc.webp");
  }

  // F. Weathered Vintage Caltex Lamp Oil Glass Bottle Label (512×256, for Act 3 Jar Oil Bottle)
  {
    const svg = Buffer.from(`<svg width="512" height="256" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="256" fill="#c7b68e"/>
      <rect x="10" y="10" width="492" height="236" fill="none" stroke="#7c1814" stroke-width="6"/>
      <rect x="20" y="20" width="472" height="216" fill="none" stroke="#241c14" stroke-width="2"/>
      <text x="256" y="78" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="bold" letter-spacing="5" fill="#881612">CALTEX</text>
      <text x="256" y="128" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="30" font-weight="bold" fill="#221810">ប្រេងកាត · LAMP OIL</text>
      <line x1="64" y1="150" x2="448" y2="150" stroke="#7c1814" stroke-width="2"/>
      <text x="256" y="194" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="bold" fill="#3a2a1a">REFINED KEROSENE · 500 ml</text>
      <text x="256" y="224" text-anchor="middle" font-family="Georgia, serif" font-size="15" fill="#523e28">CAMBODIA · KEEP AWAY FROM FLAME</text>
      <ellipse cx="92" cy="186" rx="68" ry="44" fill="rgba(78,52,20,0.22)"/>
      <ellipse cx="424" cy="76" rx="54" ry="38" fill="rgba(72,48,18,0.18)"/>
    </svg>`);
    await sharp(svg)
      .webp({ quality: 88, effort: 5 })
      .toFile(path.join(OUT_DIR, "caltex_oil_bottle_label_bc.webp"));
    console.log("  wrote caltex_oil_bottle_label_bc.webp");
  }
}

async function main() {
  console.log("Building Episode 1 photorealistic puzzle prop PBR & real-brand textures...");
  await buildCorePbrPairs();
  await buildBotanicalTextures();
  await buildYalePadlockTextures();
  await buildAngkorNoodleCalendar();
  await buildNationalRadioTextures();
  await buildMotoBenchTextures();
  await buildSeikoshaClockTextures();
  await buildGramophoneTextures();
  await buildRelicAndDocumentTextures();
  console.log("Done! All Episode 1 puzzle prop textures generated.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
