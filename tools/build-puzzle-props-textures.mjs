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

  // D. Museum-grade 1931 Service Géographique de l'Indochine — Kampong Speu River Seal Map (1536×1152)
  //    Used BOTH for the physical 3D folded chest/satchel map AND the full-screen Village Pagoda overlay!
  {
    const W = 1536;
    const H = 1152;
    // Topographic hill contours, rice-paddy hachures & sugar-palm cluster glyphs
    let contours = "";
    for (let i = 0; i < 15; i++) {
      const y = 94 + i * 74;
      const w = i % 3 === 0 ? 1.7 : 0.95;
      const op = i % 3 === 0 ? 0.36 : 0.2;
      contours += `<path d="M 46 ${y} C 280 ${y - 46} 610 ${y + 52} 960 ${y - 24} S 1310 ${y + 38} ${W - 46} ${y - 16}" fill="none" stroke="#624d32" stroke-opacity="${op}" stroke-width="${w}"/>`;
    }
    // Hill contour rings in northwest & southeast upland woods
    const hillRings = [
      [255, 292, 130, 62],
      [255, 292, 92, 42],
      [255, 292, 54, 24],
      [1270, 882, 150, 74],
      [1270, 882, 108, 52],
      [1270, 882, 64, 30],
    ]
      .map(
        ([cx, cy, rx, ry]) =>
          `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(-14 ${cx} ${cy})" fill="none" stroke="#5d482d" stroke-opacity="0.34" stroke-width="1.35"/>`,
      )
      .join("");
    // Engraved rice-paddy bund grid patches + tiny ink sugar-palm tufts
    const paddyZones = [
      [152, 640],
      [340, 842],
      [662, 342],
      [964, 728],
    ]
      .map(
        ([px, py]) => `
        <g transform="translate(${px},${py})" stroke="#644f34" stroke-opacity="0.32" stroke-width="1.1">
          <rect x="0" y="0" width="112" height="68" fill="none"/>
          <line x1="38" y1="0" x2="38" y2="68"/><line x1="76" y1="0" x2="76" y2="68"/>
          <line x1="0" y1="34" x2="112" y2="34"/>
          <path d="M 10 18 L 16 14 M 22 20 L 28 16 M 52 50 L 58 46 M 88 22 L 94 18"/>
        </g>`,
      )
      .join("");
    const palmSites = [
      [190, 470],
      [212, 488],
      [430, 310],
      [452, 326],
      [612, 742],
      [634, 756],
      [898, 294],
      [922, 308],
      [1156, 616],
      [1182, 632],
      [1352, 412],
      [1376, 428],
    ]
      .map(
        ([tx, ty]) => `
        <g transform="translate(${tx},${ty})" stroke="#3c2c1b" stroke-width="1.25" fill="none" opacity="0.56">
          <path d="M 0 18 C -2 8 1 2 2 -6"/>
          <path d="M 2 -6 Q -8 -12 -12 -6 M 2 -6 Q -6 -16 1 -18 M 2 -6 Q 11 -14 14 -6 M 2 -6 Q 10 -6 12 2"/>
        </g>`,
      )
      .join("");
    // Graduated colonial survey tick border
    let ticks = "";
    for (let x = 60; x < W - 56; x += 64) {
      ticks += `<rect x="${x}" y="34" width="32" height="10" fill="#2c2115" fill-opacity="0.65"/>`;
      ticks += `<rect x="${x}" y="${H - 44}" width="32" height="10" fill="#2c2115" fill-opacity="0.65"/>`;
    }
    for (let y = 60; y < H - 56; y += 64) {
      ticks += `<rect x="34" y="${y}" width="10" height="32" fill="#2c2115" fill-opacity="0.65"/>`;
      ticks += `<rect x="${W - 44}" y="${y}" width="10" height="32" fill="#2c2115" fill-opacity="0.65"/>`;
    }

    const svg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="mpBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#cdb991"/>
          <stop offset="48%" stop-color="#bca479"/>
          <stop offset="100%" stop-color="#9b835a"/>
        </linearGradient>
        <radialGradient id="mpVig" cx="50%" cy="50%" r="70%">
          <stop offset="64%" stop-color="rgba(50,32,14,0)"/>
          <stop offset="100%" stop-color="rgba(34,20,8,0.48)"/>
        </radialGradient>
        <filter id="inkWear">
          <feTurbulence type="fractalNoise" baseFrequency="0.062" numOctaves="3" seed="17"/>
          <feDisplacementMap in="SourceGraphic" scale="1.7"/>
        </filter>
        <filter id="stainBlurM"><feGaussianBlur stdDeviation="28"/></filter>
        <radialGradient id="dampM" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(76,50,22,0.24)"/>
          <stop offset="66%" stop-color="rgba(68,44,18,0.11)"/>
          <stop offset="100%" stop-color="rgba(60,38,16,0)"/>
        </radialGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#mpBg)"/>
      <!-- Double cartographic frame + alternating survey degree bars -->
      <rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="#241a10" stroke-width="3.6" filter="url(#inkWear)"/>
      <rect x="44" y="44" width="${W - 88}" height="${H - 88}" fill="none" stroke="#241a10" stroke-width="1.6"/>
      ${ticks}
      <!-- Fine coordinate grid lines -->
      <g stroke="#4e3d27" stroke-opacity="0.2" stroke-width="1.15">
        <line x1="384" y1="44" x2="384" y2="${H - 44}"/>
        <line x1="768" y1="44" x2="768" y2="${H - 44}"/>
        <line x1="1152" y1="44" x2="1152" y2="${H - 44}"/>
        <line x1="44" y1="384" x2="${W - 44}" y2="384"/>
        <line x1="44" y1="768" x2="${W - 44}" y2="768"/>
      </g>
      ${contours}
      ${hillRings}
      ${paddyZones}
      ${palmSites}

      <!-- Winding Prêk Thnot River channel (engraved double banks, subtle blue-slate wash & ripples) -->
      <g filter="url(#inkWear)">
        <!-- Outer floodbank contour -->
        <path d="M 88 948 C 240 872 342 664 510 612 C 674 562 728 746 894 702 C 1072 654 1142 446 1304 342 C 1384 290 1440 248 1488 188"
              fill="none" stroke="#364a50" stroke-opacity="0.26" stroke-width="46" stroke-linecap="round"/>
        <!-- Main river body wash -->
        <path d="M 88 948 C 240 872 342 664 510 612 C 674 562 728 746 894 702 C 1072 654 1142 446 1304 342 C 1384 290 1440 248 1488 188"
              fill="none" stroke="#4d656c" stroke-opacity="0.72" stroke-width="26" stroke-linecap="round"/>
        <!-- Crisp inked inner water current linework -->
        <path d="M 88 948 C 240 872 342 664 510 612 C 674 562 728 746 894 702 C 1072 654 1142 446 1304 342 C 1384 290 1440 248 1488 188"
              fill="none" stroke="#23343a" stroke-opacity="0.62" stroke-width="2.2"/>
        <path d="M 96 955 C 248 879 348 671 514 620 C 676 571 731 754 898 710 C 1076 662 1146 454 1308 350"
              fill="none" stroke="#cad8d8" stroke-opacity="0.34" stroke-width="1.4" stroke-dasharray="28 18"/>
        <!-- Narrow tributary creeks branching into paddies -->
        <path d="M 510 612 C 502 522 544 452 574 374" fill="none" stroke="#486067" stroke-opacity="0.58" stroke-width="8"/>
        <path d="M 894 702 C 912 794 870 864 842 968" fill="none" stroke="#486067" stroke-opacity="0.52" stroke-width="7"/>
        <text x="646" y="754" transform="rotate(10 646 754)" font-family="Georgia, serif" font-style="italic" font-size="21" letter-spacing="2.8" fill="#1e2f34" opacity="0.82">Rivière Prêk Thnot · ព្រែកត្នោត</text>
      </g>

      <!-- Official 1931 French-Indochina Cartouche (top-left) -->
      <g filter="url(#inkWear)">
        <rect x="68" y="68" width="530" height="142" fill="rgba(210,192,152,0.88)" stroke="#241a10" stroke-width="2.6"/>
        <rect x="76" y="76" width="514" height="126" fill="none" stroke="#241a10" stroke-width="1" opacity="0.7"/>
        <text x="333" y="106" text-anchor="middle" font-family="Georgia, serif" font-size="16" font-weight="bold" letter-spacing="1.6" fill="#261c12">SERVICE GÉOGRAPHIQUE DE L’INDOCHINE</text>
        <text x="333" y="142" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-weight="bold" letter-spacing="3" fill="#1b120a">KAMPONG SPEU · កំពង់ស្ពឺ</text>
        <line x1="140" y1="156" x2="526" y2="156" stroke="#3c2b18" stroke-width="1.2"/>
        <text x="333" y="182" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="16" fill="#463520">ÉCHELLE 1 : 50 000 · FEUILLE N° 14 (1931)</text>
      </g>

      <!-- Ornate 16-Point Engraved Compass Rose (top-right) -->
      <g transform="translate(1390,158)" stroke="#241a10" fill="none" filter="url(#inkWear)">
        <circle r="64" stroke-width="2.2"/>
        <circle r="55" stroke-width="1" opacity="0.65"/>
        <circle r="16" stroke-width="1.2"/>
        <polygon points="0,-60 11,-11 0,0" fill="#241a10"/>
        <polygon points="0,-60 -11,-11 0,0" fill="rgba(216,198,160,0.9)" stroke-width="1.4"/>
        <polygon points="0,60 11,11 0,0" fill="rgba(216,198,160,0.9)" stroke-width="1.4"/>
        <polygon points="0,60 -11,11 0,0" fill="#241a10"/>
        <polygon points="60,0 11,11 0,0" fill="#241a10"/>
        <polygon points="60,0 11,-11 0,0" fill="rgba(216,198,160,0.9)" stroke-width="1.4"/>
        <polygon points="-60,0 -11,-11 0,0" fill="#241a10"/>
        <polygon points="-60,0 -11,11 0,0" fill="rgba(216,198,160,0.9)" stroke-width="1.4"/>
        <path d="M -38 -38 L 38 38 M 38 -38 L -38 38" stroke-width="1.2" opacity="0.72"/>
        <text x="0" y="-74" text-anchor="middle" font-family="Georgia, serif" font-size="24" font-weight="bold" fill="#1e140b" stroke="none">N</text>
      </g>

      <!-- Uncle Sok's Hand-Drawn Crimson Ink Route Connecting the Five River Seals -->
      <g filter="url(#inkWear)">
        <path d="M 278 824 Q 408 666 544 584 Q 726 672 886 676 Q 1030 572 1118 476 Q 1230 398 1332 308"
              fill="none" stroke="#6c1610" stroke-width="4.2" stroke-dasharray="14 9" opacity="0.82"/>

        <!-- SEAL I: Ancestral Stilt House (ផ្ទះគ្រួសារ — Crossed out as Broken!) -->
        <g transform="translate(278,824)">
          <circle r="36" fill="rgba(98,26,18,0.12)" stroke="#5b1712" stroke-width="3.2"/>
          <!-- Miniature etched Khmer stilt house -->
          <g stroke="#22160c" stroke-width="2" fill="none">
            <polygon points="0,-24 -22,-6 22,-6" fill="rgba(54,36,18,0.2)"/>
            <rect x="-17" y="-6" width="34" height="15" fill="rgba(196,176,136,0.75)"/>
            <line x1="-13" y1="9" x2="-13" y2="22"/><line x1="0" y1="9" x2="0" y2="22"/><line x1="13" y1="9" x2="13" y2="22"/>
          </g>
          <!-- Crossed crimson X (First seal broken) -->
          <line x1="-26" y1="-26" x2="26" y2="26" stroke="#6d140e" stroke-width="3.6"/>
          <line x1="26" y1="-26" x2="-26" y2="26" stroke="#6d140e" stroke-width="3.2" opacity="0.8"/>
          <text x="0" y="64" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="22" fill="#4e1611">I · Ancestral House</text>
          <text x="0" y="90" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="20" fill="#4e1611">ផ្ទះគ្រួសារ (ត្រាទី ១)</text>
        </g>

        <!-- SEAL II: THE VILLAGE PAGODA (វត្តភូមិ — Finely Etched Tiered Khmer Vihear & Stupa Spire!) -->
        <g transform="translate(544,584)">
          <circle r="54" fill="rgba(128,22,16,0.14)" stroke="#7a140e" stroke-width="4.2"/>
          <circle r="46" fill="none" stroke="#7a140e" stroke-width="1.4" stroke-dasharray="6 4"/>
          <!-- Detailed miniature Khmer Pagoda (multi-tiered swept gable roof + tall stupa chedi spire) -->
          <g stroke="#1e130a" stroke-width="2" fill="none">
            <!-- Stupa Chedi spire to right -->
            <path d="M 24 22 L 24 6 L 20 -6 L 24 -32 L 28 -6 L 24 6" fill="rgba(54,36,18,0.28)"/>
            <rect x="16" y="16" width="16" height="8" fill="rgba(54,36,18,0.22)"/>
            <!-- Main tiered Khmer Vihear temple -->
            <path d="M -2 -34 L -2 -24 M -2 -24 L -24 -8 Q -30 -6 -32 -11 M -2 -24 L 20 -8 Q 26 -6 28 -11" stroke-width="2.2"/>
            <polygon points="-2,-24 -22,-8 18,-8" fill="rgba(60,38,20,0.22)"/>
            <polygon points="-2,-14 -26,2 22,2" fill="rgba(60,38,20,0.16)"/>
            <rect x="-20" y="2" width="36" height="22" fill="rgba(210,192,150,0.85)"/>
            <line x1="-11" y1="2" x2="-11" y2="24"/><line x1="-2" y1="2" x2="-2" y2="24"/><line x1="7" y1="2" x2="7" y2="24"/>
            <line x1="-26" y1="24" x2="34" y2="24" stroke-width="2.4"/>
          </g>
          <text x="0" y="-68" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="28" fill="#6f110c">II · VILLAGE PAGODA</text>
          <text x="0" y="-98" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-weight="bold" font-size="26" fill="#6f110c">វត្តភូមិ (ត្រាទី ២)</text>
        </g>

        <!-- SEAL III: Floating Clinic / Water Settlement -->
        <g transform="translate(886,676)">
          <circle r="28" fill="rgba(116,22,16,0.08)" stroke="#681812" stroke-width="3.2"/>
          <path d="M -14 4 L 0 -10 L 14 4 M -11 4 H 11 V 13 H -11 Z M -16 17 Q 0 13 16 17" stroke="#24170d" stroke-width="1.8" fill="none"/>
          <text x="0" y="54" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="20" fill="#3a2318">III · River Clinic</text>
          <text x="0" y="78" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#3a2318">គ្លីនិកទឹក</text>
        </g>

        <!-- SEAL IV: Old Crossing / Ferry Landing -->
        <g transform="translate(1118,476)">
          <circle r="26" fill="rgba(116,22,16,0.08)" stroke="#681812" stroke-width="3"/>
          <path d="M -14 6 Q 0 14 14 6 L 10 -2 H -10 Z M 0 -2 V -12" stroke="#24170d" stroke-width="1.8" fill="none"/>
          <text x="0" y="52" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="20" fill="#3a2318">IV · Old Crossing</text>
          <text x="0" y="76" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#3a2318">កំពង់ចម្លង</text>
        </g>

        <!-- SEAL V: Deep Forest Guardian Shrine -->
        <g transform="translate(1332,308)">
          <circle r="28" fill="rgba(116,22,16,0.1)" stroke="#681812" stroke-width="3.2"/>
          <polygon points="0,-16 -14,-2 14,-2" stroke="#24170d" stroke-width="1.8" fill="rgba(54,36,18,0.2)"/>
          <rect x="-9" y="-2" width="18" height="14" stroke="#24170d" stroke-width="1.8" fill="none"/>
          <text x="0" y="54" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="20" fill="#3a2318">V · Forest Shrine</text>
          <text x="0" y="78" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="18" fill="#3a2318">ខ្ទមអ្នកតាក្នុងព្រៃ</text>
        </g>
      </g>

      <!-- Bottom-right cartographic scale bar & legend -->
      <g transform="translate(1070,1012)" filter="url(#inkWear)">
        <rect x="0" y="0" width="380" height="72" fill="rgba(208,190,150,0.82)" stroke="#2c2115" stroke-width="1.8"/>
        <text x="190" y="24" text-anchor="middle" font-family="Georgia, serif" font-size="14" letter-spacing="2" fill="#261c12">ÉCHELLE KILOMÉTRIQUE</text>
        <rect x="44" y="34" width="72" height="9" fill="#261c12"/>
        <rect x="116" y="34" width="72" height="9" fill="none" stroke="#261c12" stroke-width="1.4"/>
        <rect x="188" y="34" width="72" height="9" fill="#261c12"/>
        <rect x="260" y="34" width="72" height="9" fill="none" stroke="#261c12" stroke-width="1.4"/>
        <text x="44" y="60" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="#261c12">0</text>
        <text x="116" y="60" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="#261c12">1</text>
        <text x="188" y="60" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="#261c12">2</text>
        <text x="332" y="60" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="#261c12">5 km</text>
      </g>

      <!-- Authentic Tri-Fold Wear Creases, Damp Foxing & Vignette -->
      <rect x="504" y="0" width="16" height="${H}" fill="rgba(46,30,14,0.24)"/>
      <rect x="520" y="0" width="4" height="${H}" fill="rgba(248,236,204,0.2)"/>
      <rect x="1016" y="0" width="16" height="${H}" fill="rgba(46,30,14,0.24)"/>
      <rect x="1032" y="0" width="4" height="${H}" fill="rgba(248,236,204,0.2)"/>
      <rect x="0" y="568" width="${W}" height="14" fill="rgba(46,30,14,0.2)"/>
      <rect x="0" y="582" width="${W}" height="4" fill="rgba(248,236,204,0.18)"/>
      <ellipse cx="192" cy="1012" rx="175" ry="96" fill="url(#dampM)" filter="url(#stainBlurM)"/>
      <ellipse cx="1364" cy="792" rx="158" ry="88" fill="url(#dampM)" filter="url(#stainBlurM)"/>
      <rect width="${W}" height="${H}" fill="url(#mpVig)"/>
    </svg>`);
    await compositeAgedPaper(svg, W, H, "sok_seal_map_bc.webp", 92);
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
