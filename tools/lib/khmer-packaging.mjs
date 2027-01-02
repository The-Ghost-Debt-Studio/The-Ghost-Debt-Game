/**
 * Photorealistic Cambodian / Khmer Product Packaging Toolkit
 *
 * Shared ES module used by Episode 1 texture builders (`build-studio-brands.mjs`,
 * `build-village-taxi-brands.mjs`, `build-round7-textures.mjs`, `build-puzzle-props-textures.mjs`,
 * `build-round6-textures.mjs`, `build-realistic-props-textures.mjs`) to render crisp,
 * grammatically exact Khmer Unicode packaging via batched headless Chrome + real CC0 Poly Haven
 * physical substrates, halftone micro-grain, organic tropical patina, warm night-lantern color
 * calibration, and matching tangent-space normal maps.
 *
 * STRICT RULES:
 *  - 100% HarfBuzz/Skia Khmer shaping via headless Chrome (NEVER librsvg for Khmer text).
 *  - Cambodia GS1 EAN-13 prefix `884` ONLY (throws on Thailand `885` prefix).
 *  - Zero cartoon outlines, zero flat geometric stain ovals, zero pure-white night blowout.
 */

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

// ============================================================================
// 1. PATHS, CONSTANTS & FONT STACKS
// ============================================================================

export const ROOT = process.cwd();
export const MAT_DIR = path.join(ROOT, "art-source/library/materials");
export const MOTIFS_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-motifs");
export const STUDIO_RAW_DIR = path.join(ROOT, "art-source/textures/ep1/studio-brands/raw");
export const VILLAGE_RAW_DIR = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
export const PAPERS_DIR = path.join(ROOT, "art-source/textures/ep1/chanthou-papers");
export const STUDIO_OUT_DIR = path.join(ROOT, "public/assets/ep1/studio-brands");
export const VILLAGE_OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");

export const FONT_DISPLAY = `'Koulen', 'Khmer Sangam MN', 'Khmer MN', sans-serif`;
export const FONT_HERITAGE = `'Preahvihear', 'Khmer MN', 'Khmer Sangam MN', serif`;
export const FONT_BODY = `'Chenla', 'Khmer Sangam MN', 'Khmer MN', sans-serif`;
export const FONT_HAND = `'Freehand', 'PatrickHand', 'Khmer Sangam MN', cursive`;
export const FONT_CONDENSED = `'BigShoulders', 'Ubuntu', 'Helvetica Neue', Arial, sans-serif`;
export const FONT_LATIN = `'Ubuntu', 'Helvetica Neue', Arial, sans-serif`;

export const SUBSTRATE_PRESETS = Object.freeze([
  "matte_paper",
  "gloss_label",
  "foil_pouch",
  "litho_tin",
  "enamel_sign",
  "waxed_carton",
  "corrugated_kraft",
  "glazed_ceramic",
  "aged_newsprint",
  "matte_rubber",
  "brushed_brass",
]);

const FORBIDDEN_THAI_FILE_RE =
  /(oishi|mama_noodles|siang_pure|snake_brand|parrot_soap|tiparos|mae_?pranom|chaokoh|lactasoy|dutch_?mill|carabao|krating|chang_beer|singha|beger)/i;

const CHROME_CANDIDATES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

let cachedChromePath = null;
function resolveChromePath() {
  if (cachedChromePath) return cachedChromePath;
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) {
      cachedChromePath = candidate;
      return candidate;
    }
  }
  throw new Error(
    "Headless Chrome not found. Install Google Chrome or set CHROME=/path/to/chrome.",
  );
}

const LOCAL_FONTS = [
  { family: "Koulen", file: "public/fonts/Koulen-Regular.woff2", weight: "400" },
  { family: "Preahvihear", file: "art-source/fonts/Preahvihear-Regular.woff2", weight: "400" },
  { family: "Chenla", file: "public/fonts/Chenla-Regular.woff2", weight: "400" },
  { family: "Freehand", file: "public/fonts/Freehand-Regular.woff2", weight: "400" },
  { family: "BigShoulders", file: "public/fonts/BigShouldersDisplay-VF.woff2", weight: "100 900" },
  { family: "Ubuntu", file: "public/fonts/Ubuntu-Regular.woff2", weight: "400" },
  { family: "Ubuntu", file: "public/fonts/Ubuntu-Bold.woff2", weight: "700" },
  { family: "PatrickHand", file: "public/fonts/PatrickHand-Regular.woff2", weight: "400" },
];

let cachedFontFacesCss = null;

/**
 * Loads and caches embedded `@font-face` WOFF2 base64 rules for all local Khmer and Latin fonts.
 */
export function getFontFacesCss() {
  if (cachedFontFacesCss !== null) return cachedFontFacesCss;
  const rules = [];
  for (const f of LOCAL_FONTS) {
    const abs = path.join(ROOT, f.file);
    if (!existsSync(abs)) continue;
    const b64 = readFileSync(abs).toString("base64");
    rules.push(
      `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:normal;font-display:block;src:url(data:font/woff2;base64,${b64}) format("woff2");}`,
    );
  }
  cachedFontFacesCss = rules.join("\n");
  return cachedFontFacesCss;
}

// ============================================================================
// 2. DETERMINISTIC MATH, NOISE & STRING UTILITIES
// ============================================================================

export function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

export function mix(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic 32-bit unsigned seed from string or number. */
export function hashSeed(input) {
  if (typeof input === "number" && Number.isFinite(input)) return input >>> 0;
  const str = String(input ?? "khmer-packaging");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Fast deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function mulberry32(seed) {
  let a = hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeValueNoise2D(seed, grid = 64) {
  const rand = mulberry32(seed);
  const mask = grid - 1;
  const vals = new Float32Array(grid * grid);
  for (let i = 0; i < vals.length; i++) vals[i] = rand();
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const ix0 = x0 & mask;
    const iy0 = y0 & mask;
    const ix1 = (ix0 + 1) & mask;
    const iy1 = (iy0 + 1) & mask;
    const a = vals[iy0 * grid + ix0];
    const b = vals[iy0 * grid + ix1];
    const c = vals[iy1 * grid + ix0];
    const d = vals[iy1 * grid + ix1];
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };
}

function fbm2D(n, x, y, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += n(x * freq + o * 13.7, y * freq + o * 7.3) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Converts an ASCII/integer value to Khmer numerals (០-៩). */
export function toKhmerDigits(value) {
  const digits = "០១២៣៤៥៦៧៨៩";
  return String(value).replace(/[0-9]/g, (d) => digits[Number(d)]);
}

function hexToRgb(hex) {
  const clean = String(hex ?? "#e2d9c4")
    .trim()
    .replace(/^#/, "");
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [226, 217, 196];
}

function rgbToHex(r, g, b) {
  return (
    "#" +
    [clampByte(r), clampByte(g), clampByte(b)].map((v) => v.toString(16).padStart(2, "0")).join("")
  );
}

function shadeHex(hex, factor) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

function hexAlpha(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

function isDarkHex(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.48;
}

// ============================================================================
// 3. MOTIF & PHOTOGRAPHIC PLATE EMBEDDING
// ============================================================================

const dataUriCache = new Map();

function resolveMotifPath(filename) {
  if (!filename) return null;
  if (path.isAbsolute(filename)) return filename;
  if (filename.startsWith("studio/")) return path.join(STUDIO_RAW_DIR, filename.slice(7));
  if (filename.startsWith("village/")) return path.join(VILLAGE_RAW_DIR, filename.slice(8));
  if (filename.startsWith("papers/")) return path.join(PAPERS_DIR, filename.slice(7));
  const inMotifs = path.join(MOTIFS_DIR, filename);
  if (existsSync(inMotifs)) return inMotifs;
  const fromRoot = path.join(ROOT, filename);
  if (existsSync(fromRoot)) return fromRoot;
  return inMotifs;
}

function mimeFromPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".svg") return "image/svg+xml";
  return "image/jpeg";
}

/** Returns true if a motif or raw image path exists on disk. */
export function hasMotif(filename) {
  const resolved = resolveMotifPath(filename);
  return Boolean(resolved && existsSync(resolved));
}

/**
 * Loads a photorealistic motif plate from `art-source/textures/ep1/khmer-motifs/`
 * (or `studio/<file>`, `village/<file>`, `papers/<file>`, or an explicit path)
 * and returns a cached base64 `data:image/...` URI ready for CSS/HTML embedding.
 */
export function motifDataUri(filename, opts = {}) {
  const { optional = false } = opts;
  const resolved = resolveMotifPath(filename);
  if (!resolved || !existsSync(resolved)) {
    if (optional) return null;
    throw new Error(`Motif image not found: "${filename}" (resolved: ${resolved})`);
  }
  const base = path.basename(resolved);
  if (FORBIDDEN_THAI_FILE_RE.test(base)) {
    throw new Error(`Forbidden Thailand product image blocked by policy: "${base}"`);
  }
  if (dataUriCache.has(resolved)) return dataUriCache.get(resolved);
  const mime = mimeFromPath(resolved);
  const uri = `data:${mime};base64,${readFileSync(resolved).toString("base64")}`;
  dataUriCache.set(resolved, uri);
  return uri;
}

/**
 * Builds a photorealistic masked & print-toned HTML motif vignette block.
 * Supports smooth radial/elliptical vignette feathering, CSS blend modes, and print-ink toning
 * so photographic plates integrate seamlessly into packaging without harsh rectangular cutouts.
 */
export function motifImgHtml(filename, opts = {}) {
  const {
    optional = true,
    frame = "vignette", // "vignette" | "oval" | "circle" | "arch" | "rect"
    blendMode = "normal",
    opacity = 0.94,
    filter = "contrast(1.06) saturate(0.92) sepia(0.06)",
    objectFit = "cover",
    objectPosition = "center center",
    borderColor = null,
    borderWidth = 1.2,
    shadow = "0 2px 8px rgba(10,6,2,0.34)",
    style = "",
    className = "",
  } = opts;

  const uri = motifDataUri(filename, { optional });
  if (!uri) return "";

  let maskCss = "";
  let radiusCss = "";
  if (frame === "vignette") {
    maskCss =
      "-webkit-mask-image:radial-gradient(ellipse 50% 50% at 50% 50%, #000 50%, rgba(0,0,0,0.55) 74%, transparent 98%);" +
      "mask-image:radial-gradient(ellipse 50% 50% at 50% 50%, #000 50%, rgba(0,0,0,0.55) 74%, transparent 98%);";
  } else if (frame === "oval") {
    radiusCss = "border-radius:50%;";
  } else if (frame === "circle") {
    radiusCss = "border-radius:9999px;";
  } else if (frame === "arch") {
    radiusCss = "border-radius:48% 48% 8% 8% / 38% 38% 6% 6%;";
  }

  const borderCss = borderColor
    ? `border:${borderWidth}px solid ${borderColor};box-shadow:${shadow}, inset 0 0 8px rgba(12,8,4,0.32);`
    : frame === "vignette"
      ? ""
      : `box-shadow:${shadow};`;

  return (
    `<div class="kp-motif ${escapeHtml(className)}" style="position:relative;overflow:hidden;${radiusCss}${borderCss}${maskCss}mix-blend-mode:${blendMode};opacity:${opacity};${style}">` +
    `<img src="${uri}" alt="" style="width:100%;height:100%;display:block;object-fit:${objectFit};object-position:${objectPosition};filter:${filter};"/>` +
    `</div>`
  );
}

// ============================================================================
// 4. CAMBODIA GS1 EAN-13 BARCODE GENERATOR (STRICT `884` PREFIX)
// ============================================================================

const EAN_L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const EAN_G = [
  "0100111",
  "0110011",
  "0011011",
  "0100001",
  "0011101",
  "0111001",
  "0000101",
  "0010001",
  "0001001",
  "0010111",
];
const EAN_R = [
  "1110010",
  "1100110",
  "1101100",
  "1000010",
  "1011100",
  "1001110",
  "1010000",
  "1000100",
  "1001000",
  "1110100",
];
// ISO/IEC 15420 first-digit parity table (digit 8 => LGLGGL)
const EAN_PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

function computeEan13CheckDigit(digits12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = digits12.charCodeAt(i) - 48;
    sum += i % 2 === 0 ? d : d * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Validates or deterministically derives a valid 13-digit Cambodia GS1 EAN-13 code (`884...`).
 * Throws immediately if a Thailand `885` prefix is supplied.
 */
export function cambodiaEan13(codeOrSeed = "884101100101") {
  const raw = String(codeOrSeed ?? "").replace(/[^0-9]/g, "");
  if (raw.startsWith("885")) {
    throw new Error(
      `Forbidden Thailand GS1 barcode prefix "885" in "${codeOrSeed}" — Cambodian products MUST use "884".`,
    );
  }
  if (raw.length === 12 || raw.length === 13) {
    if (!raw.startsWith("884")) {
      throw new Error(
        `Non-Cambodian GS1 barcode "${codeOrSeed}" — Cambodian products must start with "884".`,
      );
    }
    const base12 = raw.slice(0, 12);
    return base12 + String(computeEan13CheckDigit(base12));
  }
  // Deterministic 884 code from any seed string
  const rand = mulberry32(`ean884:${codeOrSeed}`);
  let body = "884";
  for (let i = 0; i < 9; i++) body += Math.floor(rand() * 10);
  return body + String(computeEan13CheckDigit(body));
}

/**
 * Renders a crisp, ISO-valid EAN-13 SVG barcode starting with Cambodia's `884` GS1 prefix.
 */
export function ean13Svg(code13, opts = {}) {
  const code = cambodiaEan13(code13);
  const {
    width = 116,
    height = 46,
    fg = "#1c1814",
    bg = "#e8e1ce",
    orientation = "horizontal", // "horizontal" | "vertical"
    showDigits = true,
    border = false,
  } = opts;

  const first = Number(code[0]);
  const parity = EAN_PARITY[first];
  let bits = "101"; // left guard
  for (let i = 1; i <= 6; i++) {
    const d = Number(code[i]);
    bits += parity[i - 1] === "L" ? EAN_L[d] : EAN_G[d];
  }
  bits += "01010"; // center guard
  for (let i = 7; i <= 12; i++) {
    bits += EAN_R[Number(code[i])];
  }
  bits += "101"; // right guard (95 modules total)

  const qLeft = 11;
  const qRight = 7;
  const totalMods = qLeft + 95 + qRight; // 113 modules
  const barTop = 3;
  const barH = showDigits ? 31 : 40;
  const guardH = showDigits ? 35 : 40;
  const vbW = totalMods;
  const vbH = showDigits ? 44 : 46;

  // Coalesce adjacent '1' runs into single crisp SVG rects (zero hairline seams)
  const rects = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] !== "1") {
      i++;
      continue;
    }
    const isGuard = i < 3 || (i >= 45 && i < 50) || i >= 92;
    let j = i + 1;
    while (
      j < bits.length &&
      bits[j] === "1" &&
      (j < 3 || (j >= 45 && j < 50) || j >= 92) === isGuard
    ) {
      j++;
    }
    const h = isGuard ? guardH : barH;
    rects.push(`<rect x="${qLeft + i}" y="${barTop}" width="${j - i}" height="${h}"/>`);
    i = j;
  }

  const digitsSvg = showDigits
    ? `<g fill="${fg}" font-family="Menlo,Consolas,'Courier New',monospace" font-size="8.4" font-weight="700" text-anchor="middle">` +
      `<text x="5.4" y="42.2">${code[0]}</text>` +
      `<text x="${qLeft + 24.5}" y="42.2">${code.slice(1, 7)}</text>` +
      `<text x="${qLeft + 71.5}" y="42.2">${code.slice(7, 13)}</text>` +
      `</g>`
    : "";

  const borderSvg = border
    ? `<rect x="0.4" y="0.4" width="${vbW - 0.8}" height="${vbH - 0.8}" fill="none" stroke="${fg}" stroke-opacity="0.35" stroke-width="0.6"/>`
    : "";

  if (orientation === "vertical") {
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${height}" height="${width}" viewBox="0 0 ${vbH} ${vbW}" style="display:block;flex-shrink:0">` +
      `<g transform="translate(${vbH},0) rotate(90)">` +
      `<rect width="${vbW}" height="${vbH}" fill="${bg}" rx="1.2"/>` +
      borderSvg +
      `<g fill="${fg}">${rects.join("")}</g>` +
      digitsSvg +
      `</g></svg>`
    );
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${vbW} ${vbH}" style="display:block;flex-shrink:0">` +
    `<rect width="${vbW}" height="${vbH}" fill="${bg}" rx="1.2"/>` +
    borderSvg +
    `<g fill="${fg}">${rects.join("")}</g>` +
    digitsSvg +
    `</svg>`
  );
}

// ============================================================================
// 5. TRADITIONAL KHMER KBACH, GUILLOCHÉ, SEALS & COMMERCIAL ANATOMY
// ============================================================================

/**
 * Fine lithographic hairline Khmer kbach / rosette / guilloché ornamental border SVG.
 * Uses delicate engraving line weights (0.6-1.3px) — NEVER thick black cartoon outlines.
 */
export function kbachBorderSvg(opts = {}) {
  const {
    width = 300,
    height = 200,
    color = "#d6b04c",
    accentColor = null,
    style = "classic", // "classic" | "angkor" | "guilloche" | "pharmacy" | "tin"
    inset = 6,
    opacity = 0.82,
  } = opts;

  const w = Math.max(40, width);
  const h = Math.max(40, height);
  const p = clamp(inset, 2, Math.min(w, h) * 0.14);
  const p2 = p + 3.4;
  const acc = accentColor ?? color;
  const cSize = Math.min(18, Math.min(w, h) * 0.12);

  let inner;

  if (style === "guilloche") {
    // Interwoven fine lathe-engraved sine-wave security border (lottery / pharma / heritage spirits)
    const step = 6;
    let topWaveA = "";
    let topWaveB = "";
    let botWaveA = "";
    let botWaveB = "";
    for (let x = p2; x <= w - p2; x += 2) {
      const t = ((x - p2) / step) * Math.PI;
      const dyA = Math.sin(t) * 2.1;
      const dyB = Math.sin(t + Math.PI) * 2.1;
      const cmd = x === p2 ? "M" : "L";
      topWaveA += `${cmd}${x.toFixed(1)} ${(p + 2.2 + dyA).toFixed(1)} `;
      topWaveB += `${cmd}${x.toFixed(1)} ${(p + 2.2 + dyB).toFixed(1)} `;
      botWaveA += `${cmd}${x.toFixed(1)} ${(h - p - 2.2 + dyA).toFixed(1)} `;
      botWaveB += `${cmd}${x.toFixed(1)} ${(h - p - 2.2 + dyB).toFixed(1)} `;
    }
    let leftWaveA = "";
    let leftWaveB = "";
    let rightWaveA = "";
    let rightWaveB = "";
    for (let y = p2; y <= h - p2; y += 2) {
      const t = ((y - p2) / step) * Math.PI;
      const dxA = Math.sin(t) * 2.1;
      const dxB = Math.sin(t + Math.PI) * 2.1;
      const cmd = y === p2 ? "M" : "L";
      leftWaveA += `${cmd}${(p + 2.2 + dxA).toFixed(1)} ${y.toFixed(1)} `;
      leftWaveB += `${cmd}${(p + 2.2 + dxB).toFixed(1)} ${y.toFixed(1)} `;
      rightWaveA += `${cmd}${(w - p - 2.2 + dxA).toFixed(1)} ${y.toFixed(1)} `;
      rightWaveB += `${cmd}${(w - p - 2.2 + dxB).toFixed(1)} ${y.toFixed(1)} `;
    }
    inner =
      `<rect x="${p}" y="${p}" width="${w - p * 2}" height="${h - p * 2}" stroke="${color}" stroke-width="0.9"/>` +
      `<rect x="${p + 4.4}" y="${p + 4.4}" width="${w - (p + 4.4) * 2}" height="${h - (p + 4.4) * 2}" stroke="${color}" stroke-width="0.65" stroke-opacity="0.75"/>` +
      `<path d="${topWaveA}${botWaveA}${leftWaveA}${rightWaveA}" stroke="${color}" stroke-width="0.6" stroke-opacity="0.85"/>` +
      `<path d="${topWaveB}${botWaveB}${leftWaveB}${rightWaveB}" stroke="${acc}" stroke-width="0.55" stroke-opacity="0.68"/>`;
  } else if (style === "pharmacy") {
    // Crisp clinical double rule + fine corner micro-brackets & registration ticks
    const tick = Math.min(10, cSize * 0.7);
    inner =
      `<rect x="${p}" y="${p}" width="${w - p * 2}" height="${h - p * 2}" stroke="${color}" stroke-width="1.05" rx="2"/>` +
      `<rect x="${p2}" y="${p2}" width="${w - p2 * 2}" height="${h - p2 * 2}" stroke="${acc}" stroke-width="0.55" stroke-opacity="0.7" rx="1"/>` +
      `<path d="M${p + 2} ${p + tick}V${p + 2}H${p + tick} M${w - p - tick} ${p + 2}H${w - p - 2}V${p + tick} M${p + 2} ${h - p - tick}V${h - p - 2}H${p + tick} M${w - p - tick} ${h - p - 2}H${w - p - 2}V${h - p - tick}" stroke="${acc}" stroke-width="1.2"/>`;
  } else if (style === "tin") {
    // Rolled metallic bead border + subtle embossed inner hairline
    inner =
      `<rect x="${p}" y="${p}" width="${w - p * 2}" height="${h - p * 2}" stroke="${color}" stroke-width="1.3" rx="4"/>` +
      `<rect x="${p + 2.8}" y="${p + 2.8}" width="${w - (p + 2.8) * 2}" height="${h - (p + 2.8) * 2}" stroke="${acc}" stroke-width="0.6" stroke-dasharray="3 2" stroke-opacity="0.72" rx="2.5"/>`;
  } else {
    // "classic" or "angkor": double hairline + traditional Khmer kbach lotus corner flourishes
    const corners = [
      [p, p, 1, 1],
      [w - p, p, -1, 1],
      [p, h - p, 1, -1],
      [w - p, h - p, -1, -1],
    ];
    let cornerPaths = "";
    for (const [cx, cy, sx, sy] of corners) {
      if (style === "angkor") {
        // Stepped Angkor temple pediment corner (ក្បាច់ជ្រុងអង្គរ)
        const s1 = cSize * 0.32;
        const s2 = cSize * 0.64;
        const s3 = cSize;
        cornerPaths +=
          `<path d="M${cx} ${cy + sy * s3} L${cx + sx * s1} ${cy + sy * s3} L${cx + sx * s1} ${cy + sy * s2} L${cx + sx * s2} ${cy + sy * s2} L${cx + sx * s2} ${cy + sy * s1} L${cx + sx * s3} ${cy + sy * s1} L${cx + sx * s3} ${cy}" stroke="${acc}" stroke-width="0.95"/>` +
          `<circle cx="${cx + sx * s1 * 1.1}" cy="${cy + sy * s1 * 1.1}" r="1.4" fill="${acc}" stroke="none"/>`;
      } else {
        // Classic Khmer kbach lotus petal scroll (ក្បាច់ភ្ញីទេស)
        const r1 = cSize * 0.45;
        const r2 = cSize * 0.92;
        cornerPaths +=
          `<path d="M${cx + sx * 2} ${cy + sy * r2} Q${cx + sx * r1} ${cy + sy * r1} ${cx + sx * r2} ${cy + sy * 2}" stroke="${acc}" stroke-width="0.9"/>` +
          `<path d="M${cx + sx * 2} ${cy + sy * (r2 * 0.62)} Q${cx + sx * (r1 * 0.7)} ${cy + sy * (r1 * 0.7)} ${cx + sx * (r2 * 0.62)} ${cy + sy * 2}" stroke="${color}" stroke-width="0.65" stroke-opacity="0.8"/>` +
          `<path d="M${cx + sx * (r1 * 0.55)} ${cy + sy * (r1 * 0.55)} l${sx * 3.2} ${sy * 0.8} l${-sx * 2.4} ${sy * 2.4} Z" fill="${acc}" fill-opacity="0.85" stroke="none"/>`;
      }
    }
    // Delicate beaded diamond ticks along horizontal midpoints
    const midX = w / 2;
    const midDiamond =
      `<path d="M${midX - 5} ${p} L${midX} ${p - 2.6} L${midX + 5} ${p} L${midX} ${p + 2.6} Z" fill="${acc}" stroke="none"/>` +
      `<path d="M${midX - 5} ${h - p} L${midX} ${h - p - 2.6} L${midX + 5} ${h - p} L${midX} ${h - p + 2.6} Z" fill="${acc}" stroke="none"/>`;

    inner =
      `<rect x="${p}" y="${p}" width="${w - p * 2}" height="${h - p * 2}" stroke="${color}" stroke-width="1.05"/>` +
      `<rect x="${p2}" y="${p2}" width="${w - p2 * 2}" height="${h - p2 * 2}" stroke="${color}" stroke-width="0.55" stroke-opacity="0.72"/>` +
      cornerPaths +
      midDiamond;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ` +
    `style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:${opacity}" fill="none">` +
    inner +
    `</svg>`
  );
}

/**
 * Fine-line lithographic engraved 5-tower Angkor Wat heritage crest SVG (for gold/ink seals).
 */
export function angkorCrestSvg(opts = {}) {
  const { width = 92, height = 40, color = "#d8b24c", opacity = 0.88 } = opts;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 120 52" style="display:block;opacity:${opacity}">` +
    `<g fill="${color}" stroke="${color}" stroke-width="0.5" stroke-linejoin="round">` +
    `<rect x="14" y="42" width="92" height="3.2" rx="0.6"/>` +
    `<rect x="20" y="38.2" width="80" height="3.2" rx="0.4"/>` +
    `<path d="M60 6 L63.5 14 L65.5 21 L67.2 38 L52.8 38 L54.5 21 L56.5 14 Z"/>` +
    `<path d="M44 14 L46.6 20 L48.2 38 L39.8 38 L41.4 20 Z"/>` +
    `<path d="M76 14 L78.6 20 L80.2 38 L71.8 38 L73.4 20 Z"/>` +
    `<path d="M30 22 L32.2 27 L33.5 38 L26.5 38 L27.8 27 Z"/>` +
    `<path d="M90 22 L92.2 27 L93.5 38 L86.5 38 L87.8 27 Z"/>` +
    `<rect x="25" y="34.5" width="70" height="3.5" opacity="0.88"/>` +
    `</g>` +
    `<path d="M18 48 H102" stroke="${color}" stroke-width="0.7" stroke-opacity="0.65"/>` +
    `</svg>`
  );
}

/**
 * Tiny Cambodian Ministry registration seal (`ចុះបញ្ជីក្រសួង...`) for rear/side packaging panels.
 */
export function ministrySealSvg(opts = {}) {
  const { regNo = "0418/97", color = "#1f3a34", size = 34, label = "កម្ពុជា" } = opts;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 44 44" style="display:block;flex-shrink:0;opacity:0.82">` +
    `<circle cx="22" cy="22" r="20" fill="none" stroke="${color}" stroke-width="1.1"/>` +
    `<circle cx="22" cy="22" r="16.2" fill="none" stroke="${color}" stroke-width="0.55" stroke-dasharray="1.8 1.2"/>` +
    `<path d="M22 8.5 L24 14.5 L26 19.5 H18 L20 14.5 Z" fill="${color}" fill-opacity="0.78"/>` +
    `<text x="22" y="27.2" fill="${color}" font-family="${escapeHtml(FONT_BODY)}" font-size="6.4" text-anchor="middle">${escapeHtml(label)}</text>` +
    `<text x="22" y="34.5" fill="${color}" font-family="Menlo,monospace" font-size="4.9" font-weight="700" text-anchor="middle">${escapeHtml(regNo)}</text>` +
    `</svg>`
  );
}

/**
 * Dot-matrix / rubber-stamped batch & expiry block (`ឡូត៍ / LOT 98-05`).
 */
export function lotStampHtml(opts = {}) {
  const {
    lot = "98-05",
    exp = "05/2000",
    color = "#2a2018",
    bg = "rgba(232,224,204,0.65)",
    rotate = -1.4,
    compact = false,
  } = opts;
  const fs = compact ? 7.5 : 8.5;
  return (
    `<div style="display:inline-flex;flex-direction:column;gap:1px;padding:${compact ? "1px 4px" : "2px 6px"};` +
    `border:0.75px dashed ${hexAlpha(color, 0.52)};background:${bg};color:${color};` +
    `transform:rotate(${rotate}deg);opacity:0.84;line-height:1.25;">` +
    `<span style="font-family:${FONT_BODY};font-size:${fs}px;letter-spacing:0">ឡូត៍ / LOT: <b style="font-family:Menlo,monospace">${escapeHtml(lot)}</b></span>` +
    (exp
      ? `<span style="font-family:Menlo,monospace;font-size:${fs - 0.8}px">EXP: ${escapeHtml(exp)}</span>`
      : "") +
    `</div>`
  );
}

/**
 * Crisp ruled Khmer Nutrition Facts (`តារាងអាហារូបត្ថម្ភ`) table for commercial rear panels.
 */
export function khmerNutriTableHtml(opts = {}) {
  const {
    title = "តារាងអាហារូបត្ថម្ភ",
    rows = [
      ["ថាមពល", "៤៥ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "២.៤ ក្រាម"],
      ["សូដ្យូម", "៣៨០ ម.ក្រ."],
      ["កាបូអ៊ីដ្រាត", "៦.០ ក្រាម"],
    ],
    fg = "#201a14",
    borderColor = "rgba(32,26,20,0.45)",
    bg = "rgba(238,232,216,0.52)",
    compact = false,
  } = opts;

  const fs = compact ? 6.2 : 7.0;
  const headFs = compact ? 6.8 : 7.6;
  const pad = compact ? "1px 2.5px" : "1.5px 3.5px";
  const rowsHtml = rows
    .map(
      ([k, v]) =>
        `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:3px;border-top:0.55px solid ${borderColor};padding:${pad}">` +
        `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(k)}</span><span style="font-weight:700;white-space:nowrap;flex-shrink:0">${escapeHtml(v)}</span></div>`,
    )
    .join("");

  return (
    `<div style="border:0.8px solid ${borderColor};background:${bg};color:${fg};font-family:${FONT_BODY};font-size:${fs}px;line-height:1.38;letter-spacing:0;width:100%">` +
    `<div style="font-size:${headFs}px;font-weight:700;padding:${pad};border-bottom:1px solid ${borderColor};text-align:center">${escapeHtml(title)}</div>` +
    rowsHtml +
    `</div>`
  );
}

/**
 * Full Khmer commercial back/side info block (`គ្រឿងផ្សំ`, `វិធីប្រើប្រាស់`, `តារាងអាហារូបត្ថម្ភ`,
 * `ផលិតនៅកម្ពុជា`, ministry seal, `ឡូត៍ / LOT`, and `884` EAN-13 barcode).
 */
export function khmerBackPanelHtml(opts = {}) {
  const {
    ingredients = "គ្រឿងផ្សំធម្មជាតិ ១០០% គ្មានសារធាតុគីមីប៉ះពាល់សុខភាព។",
    directions = "រក្សាទុកនៅកន្លែងស្ងួត និងត្រជាក់ ជៀសវាងពន្លឺថ្ងៃផ្ទាល់។",
    nutrition = null,
    origin = "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    netWeight = "",
    barcode = "8841011001014",
    lot = "98-05",
    exp = "05/2000",
    regNo = "0418/97",
    fg = "#1e1915",
    bg = "transparent",
    barcodeBg = "#ebe4d2",
    barcodeWidth = 88,
    barcodeHeight = 34,
    compact = false,
  } = opts;

  const fs = compact ? 6.8 : 8.2;
  const mutedFg = hexAlpha(fg, 0.78);
  const divider = hexAlpha(fg, 0.32);

  return (
    `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;width:100%;` +
    `background:${bg};color:${fg};font-family:${FONT_BODY};font-size:${fs}px;line-height:1.44;letter-spacing:0;gap:${compact ? 3 : 5}px">` +
    `<div style="display:flex;flex-direction:column;gap:${compact ? 2 : 4}px">` +
    `<div><b style="color:${fg}">គ្រឿងផ្សំ៖</b> <span style="color:${mutedFg}">${escapeHtml(ingredients)}</span></div>` +
    (directions
      ? `<div style="border-top:0.5px solid ${divider};padding-top:2px"><b style="color:${fg}">វិធីប្រើប្រាស់៖</b> <span style="color:${mutedFg}">${escapeHtml(directions)}</span></div>`
      : "") +
    (nutrition
      ? khmerNutriTableHtml({
          rows: nutrition,
          fg,
          borderColor: divider,
          bg: isDarkHex(fg) ? "rgba(255,250,236,0.38)" : "rgba(0,0,0,0.18)",
          compact,
        })
      : "") +
    `</div>` +
    `<div style="display:flex;flex-direction:column;gap:3px;border-top:0.6px solid ${divider};padding-top:3px">` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:4px">` +
    lotStampHtml({
      lot,
      exp: compact ? "" : exp,
      color: fg,
      bg: isDarkHex(fg) ? "rgba(236,229,210,0.55)" : "rgba(0,0,0,0.22)",
      compact,
    }) +
    ministrySealSvg({ regNo, color: fg, size: compact ? 24 : 30 }) +
    `</div>` +
    `<div style="display:flex;align-items:flex-end;justify-content:space-between;gap:4px">` +
    `<div style="font-size:${compact ? 6.4 : 7.4}px;line-height:1.35">` +
    (netWeight ? `<div style="font-weight:700">${escapeHtml(netWeight)}</div>` : "") +
    `<div style="color:${mutedFg}">${escapeHtml(origin)}</div>` +
    `</div>` +
    ean13Svg(barcode, {
      width: barcodeWidth,
      height: barcodeHeight,
      fg: "#181410",
      bg: barcodeBg,
      border: true,
    }) +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

// ============================================================================
// 6. COMMERCIAL PACKAGING HTML TEMPLATES
// ============================================================================

/**
 * 1. 360° Cylindrical Bottle/Jar/Can/Tin Sleeve (`createLabelSleeve` UV geometry).
 * Center `frontFrac` (default 0.58) is the front hero label; left & right rear-wrap panels
 * carry authentic Khmer ingredients, directions, nutrition table, lot stamp, ministry seal,
 * and Cambodia `884` EAN-13 barcode (NEVER blank flat sides!).
 */
export function buildSleeveHtml(spec) {
  const {
    width = 512,
    height = 384,
    frontFrac = 0.58,
    bgColor = "#1a4d32",
    bgColor2 = null,
    rearBgColor = null,
    accentColor = "#d8b24c",
    stripeColor = "#9e221a",
    textColor = "#ece4ce",
    rearTextColor = null,
    brandKh = "ទឹកត្រីកំពត ង៉ូវ ហេង",
    brandLatin = "",
    subtitleKh = "ទឹកត្រីសុទ្ធពិសេស • កំពត",
    variantBadgeKh = "",
    netWeightKh = "៧៥០ ម.ល.",
    originKh = "ផលិតនៅកម្ពុជា • កំពត",
    ingredientsKh = "ត្រីកាកើមស្រស់ ៧២%, អំបិលសមុទ្រកំពត ២៥%, ស្ករត្នោតធម្មជាតិ ៣%។",
    directionsKh = "ប្រើសម្រាប់ជ្រលក់ ឬផ្សំរសជាតិម្ហូបអាហារខ្មែរគ្រប់មុខ។",
    nutrition = [
      ["ថាមពល", "២៥ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "៣.៥ ក្រាម"],
      ["សូដ្យូម", "១,១០០ ម.ក្រ."],
    ],
    barcode = "8841033007506",
    lot = "98-05",
    exp = "05/2000",
    regNo = "0312/97",
    motif = null,
    motifFrame = "oval",
    motifBlend = "normal",
    motifOpacity = 0.94,
    motifSize = null,
    borderStyle = "classic",
    displayFont = FONT_DISPLAY,
    showAngkorCrest = true,
    frontExtraHtml = "",
    leftExtraHtml = "",
    rightExtraHtml = "",
  } = spec;

  const frontW = Math.round(width * clamp(frontFrac, 0.5, 0.68));
  const sideW = Math.floor((width - frontW) / 2);
  const rightW = width - frontW - sideW;
  const compact = height < 310 || sideW < 105;

  const bgTop = bgColor2 ?? shadeHex(bgColor, 1.12);
  const bgBot = shadeHex(bgColor, 0.82);
  const rBg = rearBgColor ?? (isDarkHex(bgColor) ? "#e2dac4" : shadeHex(bgColor, 0.95));
  const rFg = rearTextColor ?? (isDarkHex(rBg) ? "#e6dec8" : "#1e1a16");
  const rDivider = hexAlpha(rFg, 0.28);

  const titleSize = Math.round(
    clamp((frontW / Math.max(8, brandKh.length * 0.62)) * (height >= 360 ? 1.05 : 0.92), 16, 40),
  );
  const subSize = Math.round(clamp(titleSize * 0.44, 9.5, 16));
  const bandH = Math.max(10, Math.round(height * 0.055));
  const mW = motifSize?.w ?? Math.round(frontW * 0.46);
  const mH = motifSize?.h ?? Math.round(height * (height < 280 ? 0.34 : 0.36));

  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: motifFrame,
        blendMode: motifBlend,
        opacity: motifOpacity,
        borderColor: motifFrame === "vignette" ? null : hexAlpha(accentColor, 0.82),
        borderWidth: 1.3,
        style: `width:${mW}px;height:${mH}px;flex-shrink:0;`,
      })
    : "";

  const leftPanel =
    leftExtraHtml ||
    `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;overflow:hidden;padding:${compact ? "6px 5px" : "10px 8px"};` +
      `color:${rFg};font-family:${FONT_BODY};font-size:${compact ? 6.2 : 7.2}px;line-height:1.42;letter-spacing:0">` +
      `<div style="display:flex;flex-direction:column;gap:${compact ? 2.5 : 4}px;min-height:0;overflow:hidden">` +
      `<div style="font-family:${FONT_HERITAGE};font-size:${compact ? 7.2 : 8.6}px;line-height:1.38;color:${isDarkHex(rBg) ? accentColor : stripeColor};border-bottom:0.8px solid ${rDivider};padding-bottom:2px;text-align:center">${escapeHtml(brandKh)}</div>` +
      `<div><b>គ្រឿងផ្សំ៖</b> <span style="opacity:0.88">${escapeHtml(ingredientsKh)}</span></div>` +
      `<div style="border-top:0.5px solid ${rDivider};padding-top:2.5px"><b>វិធីប្រើប្រាស់៖</b> <span style="opacity:0.86">${escapeHtml(directionsKh)}</span></div>` +
      `</div>` +
      `<div style="display:flex;flex-direction:column;gap:3px;border-top:0.6px solid ${rDivider};padding-top:4px;flex-shrink:0">` +
      `<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">` +
      ministrySealSvg({ regNo, color: rFg, size: compact ? 22 : 28 }) +
      `<div style="font-size:${compact ? 5.8 : 6.8}px;line-height:1.32;text-align:right">` +
      `<div style="font-weight:700">${escapeHtml(netWeightKh)}</div>` +
      `<div style="opacity:0.82">${escapeHtml(originKh)}</div>` +
      `</div>` +
      `</div>` +
      `</div>` +
      `</div>`;

  const bcW = Math.min(rightW - (compact ? 8 : 14), compact ? 74 : 90);
  const bcH = Math.round(bcW * 0.42);
  const rightPanel =
    rightExtraHtml ||
    `<div style="display:flex;flex-direction:column;justify-content:space-between;align-items:center;height:100%;overflow:hidden;padding:${compact ? "6px 5px" : "10px 7px"};` +
      `color:${rFg};font-family:${FONT_BODY};font-size:${compact ? 6.2 : 7.0}px;line-height:1.4;letter-spacing:0">` +
      khmerNutriTableHtml({
        rows: compact ? nutrition.slice(0, 3) : nutrition,
        fg: rFg,
        borderColor: rDivider,
        bg: isDarkHex(rBg) ? "rgba(0,0,0,0.18)" : "rgba(255,252,242,0.52)",
        compact: true,
      }) +
      `<div style="display:flex;flex-direction:column;align-items:center;gap:${compact ? 3 : 4}px;width:100%;flex-shrink:0">` +
      lotStampHtml({
        lot,
        exp: compact ? "" : exp,
        color: rFg,
        bg: isDarkHex(rBg) ? "rgba(0,0,0,0.22)" : "rgba(232,224,204,0.68)",
        compact: true,
      }) +
      ean13Svg(barcode, {
        width: bcW,
        height: bcH,
        fg: "#181410",
        bg: "#ebe4d2",
        border: true,
      }) +
      `<div style="font-size:${compact ? 5.6 : 6.4}px;opacity:0.78;text-align:center;line-height:1.3">ចុះបញ្ជីក្រសួងពាណិជ្ជកម្ម</div>` +
      `</div>` +
      `</div>`;

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;display:flex;overflow:hidden;background:${bgColor}">` +
    // Top & bottom subtle accent litho trim bands across full 360° wrap
    `<div style="position:absolute;left:0;right:0;top:0;height:${bandH}px;background:linear-gradient(180deg,${shadeHex(stripeColor, 0.85)},${stripeColor});border-bottom:1.2px solid ${accentColor};z-index:4;pointer-events:none"></div>` +
    `<div style="position:absolute;left:0;right:0;bottom:0;height:${bandH}px;background:linear-gradient(0deg,${shadeHex(stripeColor, 0.82)},${stripeColor});border-top:1.2px solid ${accentColor};z-index:4;pointer-events:none"></div>` +
    // Left rear-wrap panel
    `<div style="position:relative;width:${sideW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;` +
    `background:linear-gradient(90deg,${shadeHex(rBg, 0.89)} 0%,${rBg} 14%,${rBg} 92%,${shadeHex(rBg, 0.92)} 100%);` +
    `border-right:1px solid ${hexAlpha(accentColor, 0.55)};z-index:2">${leftPanel}</div>` +
    // Center front hero panel
    `<div style="position:relative;width:${frontW}px;height:${height}px;padding:${bandH + (compact ? 6 : 10)}px ${compact ? 10 : 14}px;` +
    `background:radial-gradient(ellipse 85% 75% at 50% 44%, ${bgTop} 0%, ${bgColor} 58%, ${bgBot} 100%);` +
    `display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;z-index:3">` +
    kbachBorderSvg({
      width: frontW,
      height: height - bandH * 2,
      color: accentColor,
      accentColor,
      style: borderStyle,
      inset: compact ? 5 : 8,
      opacity: 0.78,
    }) +
    // Top crest / badge
    `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;position:relative;z-index:2">` +
    (showAngkorCrest
      ? angkorCrestSvg({
          width: compact ? 54 : 74,
          height: compact ? 22 : 30,
          color: accentColor,
          opacity: 0.9,
        })
      : "") +
    (variantBadgeKh
      ? `<div style="padding:1px 9px;border:0.8px solid ${hexAlpha(accentColor, 0.82)};background:${hexAlpha(stripeColor, 0.86)};` +
        `color:#efe7d4;font-family:${FONT_BODY};font-size:${compact ? 8 : 9.5}px;line-height:1.45;letter-spacing:0;border-radius:2px">${escapeHtml(variantBadgeKh)}</div>`
      : "") +
    `</div>` +
    // Hero motif + Khmer logotype
    `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${compact ? 3 : 5}px;position:relative;z-index:2;width:100%">` +
    motifHtml +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.38;letter-spacing:0;color:${textColor};` +
    `text-shadow:0 1.5px 2px rgba(8,5,2,0.52), 0 -0.5px 0 ${hexAlpha(accentColor, 0.35)};padding:1px 4px">${escapeHtml(brandKh)}</div>` +
    (subtitleKh
      ? `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.42;letter-spacing:0;color:${hexAlpha(accentColor, 0.96)};` +
        `text-shadow:0 1px 1.5px rgba(8,5,2,0.45)">${escapeHtml(subtitleKh)}</div>`
      : "") +
    (brandLatin
      ? `<div style="font-family:${FONT_LATIN};font-size:${Math.max(8, subSize - 2)}px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;` +
        `color:${hexAlpha(textColor, 0.78)}">${escapeHtml(brandLatin)}</div>`
      : "") +
    frontExtraHtml +
    `</div>` +
    // Bottom net weight & origin bar
    `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:2px 6px;` +
    `border-top:0.75px solid ${hexAlpha(accentColor, 0.55)};font-family:${FONT_BODY};font-size:${compact ? 7.5 : 9.2}px;line-height:1.4;letter-spacing:0;color:${hexAlpha(textColor, 0.92)};position:relative;z-index:2">` +
    `<span>${escapeHtml(originKh)}</span>` +
    `<span style="font-weight:700;color:${accentColor}">${escapeHtml(netWeightKh)}</span>` +
    `</div>` +
    `</div>` +
    // Right rear-wrap panel
    `<div style="position:relative;width:${rightW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;` +
    `background:linear-gradient(90deg,${shadeHex(rBg, 0.92)} 0%,${rBg} 8%,${rBg} 86%,${shadeHex(rBg, 0.88)} 100%);` +
    `border-left:1px solid ${hexAlpha(accentColor, 0.55)};z-index:2">${rightPanel}</div>` +
    `</div>`
  );
}

/**
 * 2. Box / Carton / Medicine Pack / Cigarette Pack / Toothpaste (`3.4:1`) / Incense (`0.34:1`).
 * Automatically adapts typography, motif placement, and chrome to ANY target aspect ratio.
 */
export function buildBoxFaceHtml(spec) {
  const {
    width = 512,
    height = 320,
    bgColor = "#e6e0d0",
    bgColor2 = null,
    headerColor = "#a81e1a",
    accentColor = "#18345e",
    textColor = "#182438",
    headerTextColor = "#efe8d6",
    brandKh = "គីណាល់",
    brandLatin = "KINAL • PPM",
    subtitleKh = "ថ្នាំបំបាត់ឈឺចាប់ និងគ្រុនក្ដៅ",
    variantBadgeKh = "ប៉ារ៉ាសេតាម៉ុល ៥០០ ម.ក្រ.",
    netWeightKh = "២០ គ្រាប់",
    originKh = "ក្រុមហ៊ុនឱសថភ្នំពេញ PPM • ផលិតនៅកម្ពុជា",
    barcode = "8842011000201",
    lot = "98-04",
    regNo = "MH-0812",
    motif = null,
    motifFrame = "vignette",
    motifBlend = "normal",
    borderStyle = "pharmacy",
    displayFont = FONT_DISPLAY,
    showBarcode = true,
    showFolds = true,
    extraHtml = "",
  } = spec;

  const aspect = width / height;
  const minDim = Math.min(width, height);
  const bgTop = bgColor2 ?? shadeHex(bgColor, 1.04);
  const bgBot = shadeHex(bgColor, 0.92);
  const foldShadow = showFolds
    ? `box-shadow:inset 0 6px 10px -6px rgba(15,10,5,0.34), inset 0 -6px 10px -6px rgba(15,10,5,0.36), inset 5px 0 9px -6px rgba(15,10,5,0.28), inset -5px 0 9px -6px rgba(15,10,5,0.28);`
    : "";

  // Ultra-wide aspect (e.g. toothpaste 3.4:1, lottery 2.2:1)
  if (aspect >= 2.15) {
    const titleSize = Math.round(clamp(height * 0.34, 15, 44));
    const subSize = Math.round(clamp(height * 0.14, 8, 16));
    const leftBandW = Math.round(width * 0.2);
    const rightBandW = Math.round(width * 0.22);
    const motifHtml = motif
      ? motifImgHtml(motif, {
          optional: true,
          frame: motifFrame,
          blendMode: motifBlend,
          style: `width:${Math.round(leftBandW * 0.78)}px;height:${Math.round(height * 0.72)}px;`,
        })
      : angkorCrestSvg({
          width: Math.round(leftBandW * 0.72),
          height: Math.round(height * 0.4),
          color: headerTextColor,
        });

    return (
      `<div style="position:relative;width:${width}px;height:${height}px;display:flex;overflow:hidden;` +
      `background:linear-gradient(135deg,${bgTop} 0%,${bgColor} 65%,${bgBot} 100%);${foldShadow}">` +
      kbachBorderSvg({
        width,
        height,
        color: accentColor,
        accentColor: headerColor,
        style: borderStyle,
        inset: 4,
        opacity: 0.68,
      }) +
      `<div style="width:${leftBandW}px;height:100%;background:linear-gradient(160deg,${headerColor},${shadeHex(headerColor, 0.78)});` +
      `display:flex;align-items:center;justify-content:center;border-right:1.5px solid ${accentColor};padding:4px">${motifHtml}</div>` +
      `<div style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:6px 14px;gap:2px;min-width:0">` +
      `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.3;letter-spacing:0;color:${textColor}">${escapeHtml(brandKh)}</div>` +
      `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.35;letter-spacing:0;color:${headerColor};font-weight:700">${escapeHtml(subtitleKh)}</div>` +
      (variantBadgeKh
        ? `<div style="font-family:${FONT_BODY};font-size:${Math.max(7.5, subSize - 1.5)}px;line-height:1.35;letter-spacing:0;color:${hexAlpha(textColor, 0.78)}">${escapeHtml(variantBadgeKh)}</div>`
        : "") +
      `</div>` +
      `<div style="width:${rightBandW}px;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:7px 8px;` +
      `border-left:0.8px solid ${hexAlpha(accentColor, 0.45)};background:${hexAlpha(accentColor, 0.08)}">` +
      `<div style="font-family:${FONT_BODY};font-size:${Math.max(8, subSize)}px;font-weight:700;color:${accentColor};line-height:1.35;letter-spacing:0">${escapeHtml(netWeightKh)}</div>` +
      (showBarcode
        ? ean13Svg(barcode, {
            width: Math.min(rightBandW - 12, 86),
            height: Math.min(Math.round(height * 0.44), 34),
            fg: "#181410",
            bg: "#ebe4d2",
            border: true,
          })
        : lotStampHtml({ lot, exp: "", color: textColor, compact: true })) +
      `<div style="font-family:${FONT_BODY};font-size:${Math.max(6.5, subSize - 3)}px;color:${hexAlpha(textColor, 0.75)};line-height:1.25;letter-spacing:0;text-align:center">${escapeHtml(originKh)}</div>` +
      `</div>` +
      extraHtml +
      `</div>`
    );
  }

  // Ultra-tall aspect (e.g. incense 0.34:1, spark_plug 0.45:1, candles 0.50:1)
  if (aspect <= 0.54) {
    const titleSize = Math.round(clamp(width * 0.22, 13, 28));
    const subSize = Math.round(clamp(width * 0.11, 7.5, 13));
    const motifHtml = motif
      ? motifImgHtml(motif, {
          optional: true,
          frame: motifFrame === "vignette" ? "oval" : motifFrame,
          blendMode: motifBlend,
          borderColor: hexAlpha(accentColor, 0.78),
          style: `width:${Math.round(width * 0.68)}px;height:${Math.round(width * 0.68)}px;`,
        })
      : angkorCrestSvg({
          width: Math.round(width * 0.72),
          height: Math.round(width * 0.32),
          color: accentColor,
        });

    return (
      `<div style="position:relative;width:${width}px;height:${height}px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
      `padding:10px 7px;text-align:center;overflow:hidden;background:linear-gradient(180deg,${bgTop} 0%,${bgColor} 55%,${bgBot} 100%);${foldShadow}">` +
      kbachBorderSvg({
        width,
        height,
        color: accentColor,
        accentColor: headerColor,
        style: borderStyle,
        inset: 4,
        opacity: 0.82,
      }) +
      `<div style="width:100%;padding:4px 3px;background:${headerColor};color:${headerTextColor};font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.35;letter-spacing:0;position:relative;z-index:2">${escapeHtml(netWeightKh)}</div>` +
      `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;position:relative;z-index:2">` +
      motifHtml +
      `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.4;letter-spacing:0;color:${textColor};padding:2px">${escapeHtml(brandKh)}</div>` +
      `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.42;letter-spacing:0;color:${hexAlpha(textColor, 0.84)}">${escapeHtml(subtitleKh)}</div>` +
      `</div>` +
      `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;position:relative;z-index:2;width:100%">` +
      (showBarcode && width >= 78
        ? ean13Svg(barcode, {
            width: Math.min(width - 14, 72),
            height: 28,
            fg: "#181410",
            bg: "#ebe4d2",
            border: true,
          })
        : "") +
      `<div style="font-family:${FONT_BODY};font-size:${Math.max(6.8, subSize - 1.5)}px;line-height:1.32;letter-spacing:0;color:${hexAlpha(textColor, 0.78)}">${escapeHtml(originKh)}</div>` +
      `</div>` +
      extraHtml +
      `</div>`
    );
  }

  // Standard landscape or portrait carton
  const isPortrait = aspect < 0.92;
  const compact = minDim < 220;
  const headerH = Math.round(height * (isPortrait ? 0.16 : 0.2));
  const footerH = Math.round(height * (isPortrait ? 0.15 : 0.17));
  const titleSize = Math.round(
    clamp(
      (width / Math.max(7, brandKh.length * 0.56)) * (isPortrait ? 0.92 : 0.98),
      compact ? 16 : 24,
      compact ? 32 : 52,
    ),
  );
  const subSize = Math.round(clamp(titleSize * 0.36, 9, 17));
  const motifDim = Math.round(minDim * (isPortrait ? 0.4 : 0.44));

  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: motifFrame,
        blendMode: motifBlend,
        borderColor: motifFrame === "vignette" ? null : hexAlpha(accentColor, 0.75),
        style: `width:${motifDim}px;height:${Math.round(motifDim * (isPortrait ? 0.88 : 0.78))}px;flex-shrink:0;`,
      })
    : !compact && borderStyle === "pharmacy" && !isPortrait
      ? `<div style="width:${Math.round(width * 0.22)}px;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;` +
        `border-right:1px solid ${hexAlpha(accentColor, 0.28)};padding-right:12px;flex-shrink:0">` +
        `<div style="width:54px;height:54px;border-radius:50%;border:1.5px solid ${headerColor};background:${hexAlpha(headerColor, 0.08)};` +
        `display:flex;align-items:center;justify-content:center">` +
        `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">` +
        `<rect x="11.5" y="4" width="7" height="22" rx="1" fill="${headerColor}"/>` +
        `<rect x="4" y="11.5" width="22" height="7" rx="1" fill="${headerColor}"/>` +
        `</svg></div>` +
        `<span style="font-family:${FONT_CONDENSED};font-size:13px;font-weight:700;letter-spacing:1.4px;color:${accentColor}">PPM</span>` +
        `<span style="font-family:${FONT_BODY};font-size:7.5px;color:${hexAlpha(textColor, 0.78)};text-align:center;line-height:1.3;letter-spacing:0">ឱសថស្ថាន<br/>ភ្នំពេញ</span>` +
        `</div>`
      : "";

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;display:flex;flex-direction:column;justify-content:space-between;` +
    `overflow:hidden;background:radial-gradient(ellipse 90% 80% at 50% 48%, ${bgTop} 0%, ${bgColor} 65%, ${bgBot} 100%);${foldShadow}">` +
    kbachBorderSvg({
      width,
      height,
      color: accentColor,
      accentColor: headerColor,
      style: borderStyle,
      inset: compact ? 4 : 7,
      opacity: 0.72,
    }) +
    // Top color header band
    `<div style="height:${headerH}px;background:linear-gradient(90deg,${shadeHex(headerColor, 0.86)},${headerColor} 50%,${shadeHex(headerColor, 0.84)});` +
    `display:flex;align-items:center;justify-content:space-between;padding:0 ${compact ? 10 : 18}px;` +
    `border-bottom:1.5px solid ${accentColor};position:relative;z-index:2">` +
    `<span style="font-family:${FONT_BODY};font-size:${compact ? 8.5 : 11}px;line-height:1.4;letter-spacing:0;color:${headerTextColor};font-weight:700">${escapeHtml(variantBadgeKh || subtitleKh)}</span>` +
    `<span style="font-family:${FONT_BODY};font-size:${compact ? 8.5 : 11.5}px;line-height:1.4;letter-spacing:0;color:${headerTextColor};padding:1px 7px;border:0.75px solid ${hexAlpha(headerTextColor, 0.55)};border-radius:2px">${escapeHtml(netWeightKh)}</span>` +
    `</div>` +
    // Center hero body
    `<div style="flex:1;display:flex;flex-direction:${isPortrait ? "column" : "row"};align-items:center;justify-content:${motifHtml ? "space-around" : "center"};` +
    `padding:${compact ? "6px 10px" : "10px 20px"};gap:${compact ? 6 : 14}px;position:relative;z-index:2;text-align:${isPortrait || !motifHtml ? "center" : "left"}">` +
    motifHtml +
    `<div style="display:flex;flex-direction:column;align-items:${isPortrait || !motifHtml ? "center" : "flex-start"};gap:${compact ? 3 : 6}px;min-width:0">` +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.34;letter-spacing:0;color:${textColor};` +
    `text-shadow:0 1px 1.5px rgba(10,6,2,0.22)">${escapeHtml(brandKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.42;letter-spacing:0;color:${headerColor};font-weight:700">${escapeHtml(subtitleKh)}</div>` +
    (brandLatin
      ? `<div style="font-family:${FONT_LATIN};font-size:${Math.max(8, subSize - 2)}px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;color:${hexAlpha(accentColor, 0.85)}">${escapeHtml(brandLatin)}</div>`
      : "") +
    (!compact
      ? `<div style="display:flex;align-items:center;gap:8px;margin-top:2px">` +
        lotStampHtml({ lot, exp: "", color: textColor, compact: true }) +
        ministrySealSvg({ regNo, color: accentColor, size: 28 }) +
        `</div>`
      : "") +
    `</div>` +
    `</div>` +
    // Bottom footer bar with origin + 884 barcode
    `<div style="height:${footerH}px;display:flex;align-items:center;justify-content:space-between;padding:0 ${compact ? 10 : 18}px;` +
    `border-top:0.9px solid ${hexAlpha(accentColor, 0.42)};background:${hexAlpha(accentColor, 0.08)};position:relative;z-index:2">` +
    `<div style="font-family:${FONT_BODY};font-size:${compact ? 7.5 : 10}px;line-height:1.38;letter-spacing:0;color:${hexAlpha(textColor, 0.86)}">${escapeHtml(originKh)}</div>` +
    (showBarcode
      ? ean13Svg(barcode, {
          width: compact ? 68 : 96,
          height: Math.min(footerH - 6, compact ? 26 : 38),
          fg: "#181410",
          bg: "#ebe4d2",
          border: true,
        })
      : "") +
    `</div>` +
    extraHtml +
    `</div>`
  );
}

/**
 * 3. Glossy BOPP Crimped Foil Pillow Pack (Mee Chiet noodles, MSG, snacks, dried squid, shrimp crackers).
 * Features authentic serrated metallic top/bottom heat-seal crimp bands, tear-notch, and central pillow puff.
 */
export function buildFoilPouchHtml(spec) {
  const {
    width = 512,
    height = 400,
    bgColor = "#a81e28",
    bgColor2 = null,
    accentColor = "#e4b834",
    bannerColor = "#2c110e",
    textColor = "#f2e7cc",
    brandKh = "មីជាតិ",
    brandLatin = "MEE CHIET",
    subtitleKh = "មីកញ្ចប់កម្ពុជា",
    variantBadgeKh = "រសជាតិខគោ",
    netWeightKh = "៧៥ ក្រាម",
    originKh = "ផលិតនៅកម្ពុជា • កណ្ដាល",
    barcode = "8841038000753",
    motif = null,
    motifPosition = "right", // "right" | "bottom" | "center"
    displayFont = FONT_DISPLAY,
    extraHtml = "",
  } = spec;

  const crimpH = Math.max(12, Math.round(height * 0.068));
  const bgHi = bgColor2 ?? shadeHex(bgColor, 1.2);
  const bgLo = shadeHex(bgColor, 0.68);
  const compact = Math.min(width, height) < 230;
  const titleSize = Math.round(
    clamp(
      (width / Math.max(6, brandKh.length * 0.52)) * 0.72,
      compact ? 20 : 34,
      compact ? 38 : 62,
    ),
  );
  const subSize = Math.round(clamp(titleSize * 0.34, 9, 17));

  // Repeating serrated vertical foil heat-seal crimp grooves
  const crimpBg =
    `repeating-linear-gradient(90deg, rgba(255,250,235,0.28) 0px, rgba(255,250,235,0.28) 2px, ` +
    `rgba(18,10,6,0.42) 2px, rgba(18,10,6,0.42) 4.5px, rgba(210,185,130,0.16) 4.5px, rgba(210,185,130,0.16) 6px)`;

  const isPortrait = height > width * 1.1;
  const mSize = Math.round(Math.min(width, height) * (isPortrait ? 0.54 : 0.62));
  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: "vignette",
        blendMode: "normal",
        opacity: 0.98,
        filter: "contrast(1.08) saturate(0.96)",
        style: `width:${mSize}px;height:${Math.round(mSize * 0.86)}px;flex-shrink:0;`,
      })
    : "";

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:radial-gradient(ellipse 78% 68% at 45% 42%, ${bgHi} 0%, ${bgColor} 58%, ${bgLo} 100%)">` +
    // Top serrated crimp band + tear notch
    `<div style="position:relative;height:${crimpH}px;background:${bgColor};background-image:${crimpBg};border-bottom:1.5px solid rgba(18,10,6,0.52);z-index:5;flex-shrink:0">` +
    `<div style="position:absolute;right:12px;top:${Math.round(crimpH * 0.25)}px;width:8px;height:6px;background:rgba(12,8,4,0.65);clip-path:polygon(100% 0, 0 50%, 100% 100%)"></div>` +
    `</div>` +
    // Pillow puff specular & edge curvature shading
    `<div style="position:absolute;inset:${crimpH}px 0;pointer-events:none;z-index:4;` +
    `background:linear-gradient(90deg, rgba(10,5,2,0.34) 0%, rgba(255,248,225,0.10) 22%, rgba(255,248,225,0.16) 46%, rgba(10,5,2,0.04) 76%, rgba(10,5,2,0.36) 100%)"></div>` +
    // Main pouch layout
    `<div style="flex:1;position:relative;z-index:3;display:flex;flex-direction:${isPortrait || motifPosition === "bottom" ? "column" : "row"};` +
    `align-items:center;justify-content:space-between;padding:${compact ? "6px 10px" : "10px 18px"};gap:${compact ? 4 : 10}px">` +
    `<div style="display:flex;flex-direction:column;align-items:${isPortrait ? "center" : "flex-start"};justify-content:center;gap:${compact ? 3 : 6}px;` +
    `text-align:${isPortrait ? "center" : "left"};z-index:3;flex:1;min-width:0">` +
    `<div style="display:inline-flex;align-items:center;gap:6px">` +
    angkorCrestSvg({ width: compact ? 38 : 52, height: compact ? 16 : 22, color: accentColor }) +
    (brandLatin
      ? `<span style="font-family:${FONT_CONDENSED};font-size:${compact ? 10 : 13}px;font-weight:700;letter-spacing:1.4px;color:${accentColor}">${escapeHtml(brandLatin)}</span>`
      : "") +
    `</div>` +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.3;letter-spacing:0;color:${accentColor};` +
    `text-shadow:0 2px 4px rgba(10,4,2,0.65), 0 -0.6px 0 rgba(255,248,220,0.42)">${escapeHtml(brandKh)}</div>` +
    `<div style="padding:${compact ? "2px 8px" : "3px 12px"};background:linear-gradient(90deg,${bannerColor},${shadeHex(bannerColor, 1.3)});` +
    `border:1px solid ${accentColor};border-radius:3px;color:${textColor};font-family:${FONT_HERITAGE};font-size:${subSize}px;line-height:1.42;letter-spacing:0;` +
    `box-shadow:0 2px 5px rgba(8,4,2,0.45)">${escapeHtml(variantBadgeKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${Math.max(8, subSize - 2.5)}px;line-height:1.38;letter-spacing:0;color:${hexAlpha(textColor, 0.9)}">${escapeHtml(subtitleKh)}</div>` +
    `<div style="display:flex;align-items:center;gap:8px;margin-top:2px">` +
    `<span style="padding:1px 7px;background:${hexAlpha(accentColor, 0.92)};color:#1a120a;font-family:${FONT_BODY};font-size:${compact ? 8 : 10}px;font-weight:700;line-height:1.4;letter-spacing:0;border-radius:2px">${escapeHtml(netWeightKh)}</span>` +
    (!compact
      ? `<span style="font-family:${FONT_BODY};font-size:8.5px;color:${hexAlpha(textColor, 0.82)};letter-spacing:0">${escapeHtml(originKh)}</span>`
      : "") +
    `</div>` +
    `</div>` +
    motifHtml +
    `</div>` +
    // Subtle corner barcode + serving suggestion line above bottom crimp
    (!compact
      ? `<div style="position:relative;z-index:4;display:flex;align-items:flex-end;justify-content:space-between;padding:0 16px 5px">` +
        `<span style="font-family:${FONT_BODY};font-size:7.5px;color:${hexAlpha(textColor, 0.72)};letter-spacing:0">រូបភាពសម្រាប់ជាឧទាហរណ៍ប៉ុណ្ណោះ • ${escapeHtml(originKh)}</span>` +
        ean13Svg(barcode, { width: 78, height: 28, fg: "#181410", bg: "#ebe4d2", border: true }) +
        `</div>`
      : "") +
    // Bottom serrated crimp band
    `<div style="height:${crimpH}px;background:${bgColor};background-image:${crimpBg};border-top:1.5px solid rgba(18,10,6,0.52);z-index:5;flex-shrink:0"></div>` +
    extraHtml +
    `</div>`
  );
}

/**
 * 4. Lithographed Metal Tin / Oil Can / Kerosene Tin / Biscuit Tin / Battery Jacket.
 * Includes rolled metallic top/bottom seam beads, optional embossed horizontal tin ribs,
 * diagonal heritage sash option, and industrial spec blocks.
 */
export function buildTinPanelHtml(spec) {
  const {
    width = 512,
    height = 512,
    bgColor = "#c69a28",
    bgColor2 = null,
    sashColor = "#dcd4be",
    accentColor = "#a42018",
    textColor = "#1a140e",
    brandKh = "ប្រេងកាត តេលា",
    brandLatin = "KAMPUCHEA TELA",
    subtitleKh = "ក្រុមហ៊ុនកម្ពុជាតេលា • ប្រេងកាតប្រើក្នុងផ្ទះ",
    specBadge = "៤ លីត្រ",
    originKh = "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode = "8841040004000",
    motif = null,
    motifFrame = "oval",
    showDiagonalSash = false,
    ribs = 0, // e.g. 2 or 3 for embossed kerosene can structural ribs
    displayFont = FONT_DISPLAY,
    showBarcode = true,
    extraHtml = "",
  } = spec;

  const seamH = Math.max(8, Math.round(height * 0.036));
  const compact = Math.min(width, height) < 270;
  const bgHi = bgColor2 ?? shadeHex(bgColor, 1.12);
  const bgLo = shadeHex(bgColor, 0.78);
  const titleSize = Math.round(
    clamp(
      (width / Math.max(8, brandKh.length * 0.56)) * 0.85,
      compact ? 18 : 28,
      compact ? 36 : 54,
    ),
  );
  const subSize = Math.round(clamp(titleSize * 0.34, 8.5, 16));

  let ribsHtml = "";
  if (ribs > 0) {
    for (let r = 0; r < ribs; r++) {
      const topPct = 14 + r * 6;
      const botPct = 14 + r * 6;
      ribsHtml +=
        `<div style="position:absolute;left:4%;right:4%;top:${topPct}%;height:5px;border-radius:3px;` +
        `background:linear-gradient(180deg,rgba(255,248,225,0.28),rgba(15,10,5,0.34));z-index:2;pointer-events:none"></div>` +
        `<div style="position:absolute;left:4%;right:4%;bottom:${botPct}%;height:5px;border-radius:3px;` +
        `background:linear-gradient(180deg,rgba(255,248,225,0.26),rgba(15,10,5,0.34));z-index:2;pointer-events:none"></div>`;
    }
  }

  const sashHtml = showDiagonalSash
    ? `<div style="position:absolute;left:-15%;right:-15%;top:32%;height:36%;transform:rotate(-11deg);` +
      `background:linear-gradient(180deg,${shadeHex(sashColor, 1.04)},${sashColor},${shadeHex(sashColor, 0.92)});` +
      `border-top:2.2px solid ${accentColor};border-bottom:2.2px solid ${accentColor};box-shadow:0 3px 10px rgba(10,6,2,0.28);z-index:2;pointer-events:none"></div>`
    : "";

  const mDim = Math.round(Math.min(width, height) * 0.3);
  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: motifFrame,
        borderColor: accentColor,
        borderWidth: 1.4,
        style: `width:${mDim}px;height:${Math.round(mDim * 0.85)}px;`,
      })
    : `<div style="width:${Math.round(mDim * 0.65)}px;height:${Math.round(mDim * 0.65)}px;border-radius:50%;` +
      `border:2px solid ${accentColor};background:radial-gradient(circle,${shadeHex(accentColor, 1.15)},${shadeHex(accentColor, 0.72)});` +
      `display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(10,6,2,0.38)">` +
      angkorCrestSvg({
        width: Math.round(mDim * 0.52),
        height: Math.round(mDim * 0.28),
        color: "#ece4ce",
      }) +
      `</div>`;

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:linear-gradient(145deg,${bgHi} 0%,${bgColor} 52%,${bgLo} 100%)">` +
    // Top rolled metal seam
    `<div style="height:${seamH}px;background:linear-gradient(180deg,#524c44,#a69f92 38%,#342f2a 78%,#6c645a);border-bottom:1px solid rgba(10,8,5,0.6);z-index:6;flex-shrink:0"></div>` +
    sashHtml +
    ribsHtml +
    kbachBorderSvg({
      width,
      height: height - seamH * 2,
      color: accentColor,
      accentColor: textColor,
      style: "tin",
      inset: compact ? 7 : 14,
      opacity: 0.76,
    }) +
    `<div style="flex:1;position:relative;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:${compact ? "10px 14px" : "22px 26px"};text-align:center">` +
    `<div style="display:flex;align-items:center;justify-content:space-between;width:100%">` +
    `<span style="font-family:${FONT_CONDENSED};font-size:${compact ? 11 : 16}px;font-weight:700;letter-spacing:1.8px;color:${accentColor}">${escapeHtml(brandLatin)}</span>` +
    `<span style="padding:2px 9px;background:${accentColor};color:#efe7d4;font-family:${FONT_BODY};font-size:${compact ? 9 : 13}px;font-weight:700;line-height:1.38;letter-spacing:0;border-radius:2px">${escapeHtml(specBadge)}</span>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:${compact ? 4 : 8}px">` +
    motifHtml +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.34;letter-spacing:0;color:${textColor};` +
    `text-shadow:0 1px 0 rgba(255,250,235,0.35), 0 2px 4px rgba(10,6,2,0.28)">${escapeHtml(brandKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.42;letter-spacing:0;color:${accentColor};font-weight:700">${escapeHtml(subtitleKh)}</div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;border-top:0.9px solid ${hexAlpha(textColor, 0.32)};padding-top:${compact ? 4 : 8}px">` +
    `<span style="font-family:${FONT_BODY};font-size:${compact ? 7.5 : 10.5}px;line-height:1.38;letter-spacing:0;color:${hexAlpha(textColor, 0.85)}">${escapeHtml(originKh)}</span>` +
    (showBarcode
      ? ean13Svg(barcode, {
          width: compact ? 74 : 102,
          height: compact ? 28 : 38,
          fg: "#181410",
          bg: "#ebe4d2",
          border: true,
        })
      : "") +
    `</div>` +
    `</div>` +
    // Bottom rolled metal seam
    `<div style="height:${seamH}px;background:linear-gradient(180deg,#342f2a,#9c9588 45%,#4b453e 85%,#221e1a);border-top:1px solid rgba(10,8,5,0.6);z-index:6;flex-shrink:0"></div>` +
    extraHtml +
    `</div>`
  );
}

/**
 * 5. Circular Embossed Tin Lid / Cosmetic Compact / Beer Coaster (`danisa_tin_lid`, `nivea_tin_lid`, etc.).
 */
export function buildCircularLidHtml(spec) {
  const {
    width = 512,
    height = 512,
    bgColor = "#182c58",
    bgColor2 = null,
    accentColor = "#d8b24c",
    textColor = "#ece4ce",
    brandKh = "នំអង្គរ",
    brandLatin = "ANGKOR COOKIES",
    subtitleKh = "នំប៊ីស្គីប័រប្រណីត • សៀមរាប",
    netWeightKh = "៤៥៤ ក្រាម",
    originKh = "ផលិតនៅកម្ពុជា • សៀមរាប",
    motif = null,
    displayFont = FONT_DISPLAY,
    extraHtml = "",
  } = spec;

  const size = Math.min(width, height);
  const bgHi = bgColor2 ?? shadeHex(bgColor, 1.24);
  const bgLo = shadeHex(bgColor, 0.68);
  const titleSize = Math.round(clamp(size * 0.105, 22, 54));
  const subSize = Math.round(clamp(size * 0.036, 10, 18));
  const motifSize = Math.round(size * 0.34);

  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: "circle",
        borderColor: hexAlpha(accentColor, 0.85),
        borderWidth: 1.5,
        style: `width:${motifSize}px;height:${motifSize}px;flex-shrink:0;`,
      })
    : angkorCrestSvg({
        width: Math.round(size * 0.3),
        height: Math.round(size * 0.14),
        color: accentColor,
      });

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;align-items:center;justify-content:center;` +
    `background:radial-gradient(circle at 46% 42%, ${bgHi} 0%, ${bgColor} 58%, ${bgLo} 96%)">` +
    // Concentric embossed tin rim rings & beaded kbach filigree
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 512 512" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">` +
    `<circle cx="256" cy="256" r="244" fill="none" stroke="rgba(255,250,235,0.28)" stroke-width="5"/>` +
    `<circle cx="256" cy="256" r="236" fill="none" stroke="rgba(8,5,2,0.45)" stroke-width="3"/>` +
    `<circle cx="256" cy="256" r="224" fill="none" stroke="${accentColor}" stroke-width="2.2" stroke-opacity="0.88"/>` +
    `<circle cx="256" cy="256" r="215" fill="none" stroke="${accentColor}" stroke-width="1.1" stroke-dasharray="5 4" stroke-opacity="0.72"/>` +
    `<circle cx="256" cy="256" r="206" fill="none" stroke="${accentColor}" stroke-width="0.9" stroke-opacity="0.64"/>` +
    `</svg>` +
    `<div style="position:relative;z-index:2;width:74%;height:74%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(size * 0.02)}px;text-align:center">` +
    `<div style="font-family:${FONT_CONDENSED};font-size:${Math.round(size * 0.032)}px;font-weight:700;letter-spacing:2.4px;color:${accentColor}">${escapeHtml(brandLatin)}</div>` +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.3;letter-spacing:0;color:${textColor};` +
    `text-shadow:0 2px 4px rgba(6,4,2,0.58)">${escapeHtml(brandKh)}</div>` +
    motifHtml +
    `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.4;letter-spacing:0;color:${accentColor}">${escapeHtml(subtitleKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${Math.max(8.5, subSize - 2)}px;line-height:1.35;letter-spacing:0;color:${hexAlpha(textColor, 0.8)}">${escapeHtml(netWeightKh)} • ${escapeHtml(originKh)}</div>` +
    `</div>` +
    extraHtml +
    `</div>`
  );
}

/**
 * 6. Weathered Cambodian Street Enamel / Tin Advertising Sign (`sign_*`).
 * Supports single-brand or dual split-brand panels, folded enamel flange border,
 * and 4 corner mounting bolt holes with steel washers ready for rust streaks in `enamel_sign`.
 */
export function buildEnamelSignHtml(spec) {
  const {
    width = 1024,
    height = 384,
    bgColor = "#164628",
    bgColor2 = null,
    secondaryBgColor = null,
    accentColor = "#e2b846",
    stripeColor = "#a81e18",
    textColor = "#ece5d0",
    brandKh = "ប្រេងម៉ាស៊ីនម៉ូតូ 2T តេលា",
    secondaryBrandKh = "",
    subtitleKh = "ជួសជុលម៉ូតូ • ក្រុមហ៊ុនកម្ពុជាតេលា",
    brandLatin = "KAMPUCHEA TELA 2T",
    badgeKh = "២ តង់ • SAE 2T",
    motif = null,
    motifFrame = "circle",
    displayFont = FONT_DISPLAY,
    showBolts = true,
    extraHtml = "",
  } = spec;

  const pad = Math.round(Math.min(width, height) * 0.048);
  const bgHi = bgColor2 ?? shadeHex(bgColor, 1.15);
  const bgLo = shadeHex(bgColor, 0.74);
  const isDual = Boolean(secondaryBrandKh);
  const titleSize = Math.round(
    clamp(
      (width /
        Math.max(
          8,
          (isDual
            ? Math.max(brandKh.length, secondaryBrandKh.length) * 1.2
            : brandKh.length * 0.92) * 0.62,
        )) *
        0.74,
      30,
      Math.round(height * 0.24),
    ),
  );
  const subSize = Math.round(clamp(titleSize * 0.36, 13, 24));

  const boltInset = pad + 18;
  const boltPositions = [
    [boltInset, boltInset],
    [width - boltInset, boltInset],
    [boltInset, height - boltInset],
    [width - boltInset, height - boltInset],
  ];
  const boltsHtml = showBolts
    ? boltPositions
        .map(
          ([bx, by]) =>
            `<div style="position:absolute;left:${bx - 9}px;top:${by - 9}px;width:18px;height:18px;border-radius:50%;` +
            `background:radial-gradient(circle at 38% 36%,#8a6c54 0%,#35241a 52%,#140d0a 100%);` +
            `box-shadow:0 0 0 2.5px rgba(112,54,24,0.8), 0 0 10px 3px rgba(72,28,10,0.62);z-index:6;pointer-events:none">` +
            `<div style="position:absolute;inset:4px;border-radius:50%;border:1px solid rgba(205,180,145,0.52)"></div>` +
            `</div>`,
        )
        .join("")
    : "";

  const mDim = Math.round(height * 0.56);
  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: motifFrame,
        borderColor: accentColor,
        borderWidth: 2,
        style: `width:${mDim}px;height:${mDim}px;flex-shrink:0;`,
      })
    : `<div style="width:${Math.round(mDim * 0.84)}px;height:${Math.round(mDim * 0.84)}px;border-radius:50%;` +
      `border:2.5px solid ${accentColor};background:radial-gradient(circle,${shadeHex(stripeColor, 1.15)},${shadeHex(stripeColor, 0.7)});` +
      `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;flex-shrink:0;box-shadow:0 4px 12px rgba(8,4,2,0.45)">` +
      angkorCrestSvg({
        width: Math.round(mDim * 0.62),
        height: Math.round(mDim * 0.3),
        color: accentColor,
      }) +
      (badgeKh
        ? `<span style="font-family:${FONT_BODY};font-size:${Math.round(clamp(subSize * 0.72, 11, 16))}px;line-height:1.35;color:${textColor};letter-spacing:0">${escapeHtml(badgeKh)}</span>`
        : "") +
      `</div>`;

  const mainContent = isDual
    ? `<div style="flex:1;display:flex;width:100%;height:100%;position:relative;z-index:3">` +
      `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:${pad + 14}px ${pad + 26}px;text-align:center;gap:8px;` +
      `border-right:2px solid ${accentColor}">` +
      `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.34;letter-spacing:0;color:${textColor};text-shadow:0 2px 4px rgba(6,4,2,0.52)">${escapeHtml(brandKh)}</div>` +
      `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.4;letter-spacing:0;color:${accentColor}">${escapeHtml(subtitleKh)}</div>` +
      `</div>` +
      `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:${pad + 14}px ${pad + 26}px;text-align:center;gap:8px;` +
      `background:${secondaryBgColor ? `linear-gradient(145deg,${shadeHex(secondaryBgColor, 1.12)},${secondaryBgColor})` : "rgba(0,0,0,0.16)"}">` +
      `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.34;letter-spacing:0;color:${accentColor};text-shadow:0 2px 4px rgba(6,4,2,0.52)">${escapeHtml(secondaryBrandKh)}</div>` +
      (brandLatin
        ? `<div style="font-family:${FONT_CONDENSED};font-size:${Math.round(subSize * 0.92)}px;font-weight:700;letter-spacing:2px;color:${hexAlpha(textColor, 0.86)}">${escapeHtml(brandLatin)}</div>`
        : "") +
      `</div>` +
      `</div>`
    : `<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:${pad + 16}px ${pad + 44}px;gap:34px;position:relative;z-index:3">` +
      motifHtml +
      `<div style="flex:1;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:8px;min-width:0">` +
      (brandLatin
        ? `<div style="font-family:${FONT_CONDENSED};font-size:${Math.round(subSize * 0.95)}px;font-weight:700;letter-spacing:2.6px;color:${accentColor}">${escapeHtml(brandLatin)}</div>`
        : "") +
      `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.28;letter-spacing:0;color:${textColor};` +
      `text-shadow:0 2px 5px rgba(6,4,2,0.58), 0 -0.8px 0 rgba(255,250,235,0.22)">${escapeHtml(brandKh)}</div>` +
      `<div style="padding:4px 16px;background:${hexAlpha(stripeColor, 0.9)};border:1.2px solid ${accentColor};border-radius:2px;` +
      `font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.42;letter-spacing:0;color:#efe7d2">${escapeHtml(subtitleKh)}</div>` +
      `</div>` +
      `</div>`;

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;` +
    `background:linear-gradient(155deg,${bgHi} 0%,${bgColor} 54%,${bgLo} 100%);` +
    `box-shadow:inset 0 0 0 ${Math.max(4, Math.round(pad * 0.35))}px ${shadeHex(bgColor, 0.62)}, inset 0 0 22px rgba(8,4,2,0.45)">` +
    // Baked porcelain enamel glossy curved reflection sheen
    `<div style="position:absolute;inset:0;pointer-events:none;z-index:4;` +
    `background:linear-gradient(168deg, rgba(255,250,236,0.14) 0%, rgba(255,250,236,0.03) 34%, transparent 38%, rgba(8,4,2,0.14) 100%)"></div>` +
    kbachBorderSvg({
      width,
      height,
      color: accentColor,
      accentColor: textColor,
      style: "tin",
      inset: pad,
      opacity: 0.84,
    }) +
    mainContent +
    boltsHtml +
    extraHtml +
    `</div>`
  );
}

/**
 * 7. Corrugated Kraft Shipping Carton (`indomie_carton_box`, `haohao_carton_box`).
 * Features kraft-flute aesthetic, 2-color flexographic Khmer stencil ink, packing-tape seam,
 * handling icons, and wide shipping `884` barcode.
 */
export function buildCorrugatedCartonHtml(spec) {
  const {
    width = 512,
    height = 384,
    bgColor = "#a88358",
    inkColor = "#6e1c18",
    secondaryInk = "#201812",
    brandKh = "មីជាតិ",
    subtitleKh = "រសជាតិខគោ • មីកញ្ចប់កម្ពុជា",
    countKh = "៣០ កញ្ចប់ × ៧៥ ក្រាម",
    originKh = "ផលិតនៅកម្ពុជា • កណ្ដាល",
    lot = "LOT 98-05-K",
    barcode = "8841038003006",
    showTapeSeam = true,
    extraHtml = "",
  } = spec;

  const titleSize = Math.round(clamp(width * 0.135, 32, 74));
  const subSize = Math.round(clamp(width * 0.044, 14, 24));

  // Crisp hairline shipping handling icons (keep dry umbrella, upright arrows, fragile glass)
  const handlingIcons =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="30" viewBox="0 0 96 30" fill="none" stroke="${secondaryInk}" stroke-width="1.4" opacity="0.78">` +
    `<rect x="1" y="1" width="28" height="28" rx="1.5"/>` +
    `<path d="M15 6 C9 6 6 11 6 14 H24 C24 11 21 6 15 6 Z M15 14 V22 C15 24 12 24 12 22"/>` +
    `<rect x="34" y="1" width="28" height="28" rx="1.5"/>` +
    `<path d="M43 22 V10 M40 13 L43 9 L46 13 M53 22 V10 M50 13 L53 9 L56 13 M39 24 H57"/>` +
    `<rect x="67" y="1" width="28" height="28" rx="1.5"/>` +
    `<path d="M76 7 H86 L84 16 C83 19 79 19 78 16 Z M81 18 V24 M77 24 H85"/>` +
    `</svg>`;

  const tapeHtml = showTapeSeam
    ? `<div style="position:absolute;left:0;right:0;top:50%;height:26px;margin-top:-13px;z-index:2;pointer-events:none;` +
      `background:linear-gradient(180deg,rgba(196,164,108,0.44),rgba(176,142,88,0.52) 48%,rgba(62,44,24,0.28) 50%,rgba(192,158,102,0.44));` +
      `border-top:0.8px solid rgba(255,244,215,0.24);border-bottom:0.8px solid rgba(60,42,20,0.34)"></div>`
    : "";

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `padding:18px 22px;background:linear-gradient(160deg,${shadeHex(bgColor, 1.08)},${bgColor} 58%,${shadeHex(bgColor, 0.86)})">` +
    tapeHtml +
    // Outer flexo print box frame
    `<div style="position:absolute;inset:10px;border:2px solid ${hexAlpha(inkColor, 0.72)};pointer-events:none;z-index:3"></div>` +
    `<div style="position:relative;z-index:4;display:flex;align-items:flex-start;justify-content:space-between">` +
    `<div style="display:flex;flex-direction:column;gap:4px">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:${titleSize}px;line-height:1.25;letter-spacing:0;color:${inkColor};opacity:0.9">${escapeHtml(brandKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${subSize}px;font-weight:700;line-height:1.38;letter-spacing:0;color:${secondaryInk};opacity:0.88">${escapeHtml(subtitleKh)}</div>` +
    `</div>` +
    `<div style="padding:4px 10px;border:1.5px solid ${inkColor};color:${inkColor};font-family:${FONT_BODY};font-size:${Math.round(subSize * 0.86)}px;font-weight:700;line-height:1.38;letter-spacing:0">${escapeHtml(countKh)}</div>` +
    `</div>` +
    `<div style="position:relative;z-index:4;display:flex;align-items:flex-end;justify-content:space-between;gap:12px">` +
    `<div style="display:flex;flex-direction:column;gap:6px">` +
    handlingIcons +
    `<div style="font-family:${FONT_BODY};font-size:12px;line-height:1.38;letter-spacing:0;color:${secondaryInk};opacity:0.82">${escapeHtml(originKh)}</div>` +
    `<div style="font-family:Menlo,monospace;font-size:11px;font-weight:700;color:${secondaryInk};opacity:0.75">${escapeHtml(lot)}</div>` +
    `</div>` +
    ean13Svg(barcode, {
      width: 122,
      height: 46,
      fg: secondaryInk,
      bg: hexAlpha("#efe5cc", 0.72),
      border: true,
    }) +
    `</div>` +
    extraHtml +
    `</div>`
  );
}

/**
 * 8. Hand-Lettered Cambodian Shop Cardboard / Joss / Notebook / Chart Card (`Freehand` script).
 * Perfect for `price_list`, `no_credit`, `shrine_paper`, `notebook`, `teeth_chart`.
 */
export function buildHandLetteredCardHtml(spec) {
  const {
    width = 240,
    height = 330,
    bgColor = "#b59164",
    inkColor = "#1f1812",
    accentInk = "#8e1c16",
    titleKh = "តារាងតម្លៃ",
    lines = [], // Array<string | [leftKh, rightKh]>
    footerKh = "",
    borderStyle = null, // null | "classic" | "angkor" | "pharmacy"
    showRuledLines = false,
    showTape = true,
    font = FONT_HAND,
    extraHtml = "",
  } = spec;

  const aspect = width / height;
  const titleSize = Math.round(clamp(aspect >= 1.4 ? height * 0.34 : width * 0.145, 16, 44));
  const lineSize = Math.round(clamp(Math.min(width, height) * 0.082, 10, 20));

  const tapeHtml = showTape
    ? `<div style="position:absolute;top:-5px;left:50%;width:44px;height:14px;margin-left:-22px;transform:rotate(-2deg);` +
      `background:rgba(222,208,168,0.58);border:0.5px solid rgba(110,92,62,0.35);z-index:4;pointer-events:none"></div>`
    : "";

  const linesHtml = lines
    .map((entry) => {
      if (Array.isArray(entry)) {
        return (
          `<div style="display:flex;justify-content:space-between;align-items:baseline;width:100%;gap:6px;` +
          `${showRuledLines ? `border-bottom:0.75px solid ${hexAlpha(inkColor, 0.28)};` : ""}padding:2px 0">` +
          `<span>${escapeHtml(entry[0])}</span>` +
          `<span style="color:${accentInk};font-weight:700;white-space:nowrap">${escapeHtml(entry[1])}</span>` +
          `</div>`
        );
      }
      return (
        `<div style="${showRuledLines ? `border-bottom:0.75px solid ${hexAlpha(inkColor, 0.28)};` : ""}padding:2px 0">` +
        `${escapeHtml(entry)}</div>`
      );
    })
    .join("");

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;flex-direction:column;` +
    `align-items:center;justify-content:${lines.length ? "space-between" : "center"};padding:${aspect >= 1.4 ? "10px 16px" : "14px 14px"};` +
    `background:linear-gradient(155deg,${shadeHex(bgColor, 1.07)},${bgColor} 58%,${shadeHex(bgColor, 0.88)})">` +
    tapeHtml +
    (borderStyle
      ? kbachBorderSvg({
          width,
          height,
          color: accentInk,
          accentColor: inkColor,
          style: borderStyle,
          inset: 6,
          opacity: 0.78,
        })
      : "") +
    `<div style="font-family:${font};font-size:${titleSize}px;line-height:1.38;letter-spacing:0;color:${accentInk};` +
    `text-align:center;transform:rotate(-0.8deg);position:relative;z-index:2">${escapeHtml(titleKh)}</div>` +
    (linesHtml
      ? `<div style="width:100%;flex:1;display:flex;flex-direction:column;justify-content:center;gap:2px;font-family:${font};` +
        `font-size:${lineSize}px;line-height:1.45;letter-spacing:0;color:${inkColor};position:relative;z-index:2">${linesHtml}</div>`
      : "") +
    (footerKh
      ? `<div style="font-family:${FONT_BODY};font-size:${Math.max(8, lineSize - 3)}px;line-height:1.38;letter-spacing:0;color:${hexAlpha(inkColor, 0.76)};position:relative;z-index:2">${escapeHtml(footerKh)}</div>`
      : "") +
    extraHtml +
    `</div>`
  );
}

/**
 * 9. Native Shop Goods Atlas WRAP Cell (`512×128` = two upright `256×128` panels).
 * Supports `mode: "front_back"` (crisp 256×128 front hero + rich Khmer rear panel with `884` barcode)
 * or `mode: "dual"` (two crisp 256×128 upright front labels).
 */
export function buildAtlasWrapCellHtml(spec) {
  const {
    width = 512,
    height = 128,
    mode = "front_back", // "front_back" | "dual"
    bgColor = "#1a4d32",
    accentColor = "#e0b83c",
    stripeColor = "#9e221a",
    textColor = "#efe8d4",
    rearBgColor = null,
    brandKh = "ទឹកត្រីកំពត ង៉ូវ ហេង",
    subtitleKh = "ទឹកត្រីសុទ្ធ • កំពត",
    netWeightKh = "៧៥០ ម.ល.",
    originKh = "ផលិតនៅកម្ពុជា",
    ingredientsKh = "គ្រឿងផ្សំធម្មជាតិ ១០០% ផលិតនៅកម្ពុជា។",
    barcode = "8841033007506",
    motif = null,
    borderStyle = "classic",
  } = spec;

  const halfW = Math.floor(width / 2);
  const bandH = Math.max(7, Math.round(height * 0.08));
  const titleSize = Math.round(clamp(halfW / Math.max(9, brandKh.length * 0.62), 13, 24));
  const subSize = Math.round(clamp(titleSize * 0.52, 7.5, 11));
  const mDim = Math.round(height * 0.56);

  const motifHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: "oval",
        borderColor: hexAlpha(accentColor, 0.85),
        borderWidth: 1,
        style: `width:${mDim}px;height:${mDim}px;flex-shrink:0;`,
      })
    : "";

  const frontHalf =
    `<div style="position:relative;width:${halfW}px;height:${height}px;overflow:hidden;` +
    `background:radial-gradient(ellipse 85% 80% at 50% 48%,${shadeHex(bgColor, 1.14)},${bgColor} 65%,${shadeHex(bgColor, 0.78)});` +
    `display:flex;flex-direction:column;justify-content:space-between">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor}"></div>` +
    kbachBorderSvg({
      width: halfW,
      height: height - bandH * 2,
      color: accentColor,
      style: borderStyle,
      inset: 4,
      opacity: 0.7,
    }) +
    `<div style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:2px 10px;position:relative;z-index:2">` +
    motifHtml +
    `<div style="display:flex;flex-direction:column;align-items:${motifHtml ? "flex-start" : "center"};text-align:${motifHtml ? "left" : "center"};min-width:0">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:${titleSize}px;line-height:1.32;letter-spacing:0;color:${textColor};text-shadow:0 1px 2px rgba(6,4,2,0.55)">${escapeHtml(brandKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${subSize}px;line-height:1.36;letter-spacing:0;color:${accentColor}">${escapeHtml(subtitleKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${Math.max(6.8, subSize - 1.5)}px;line-height:1.32;letter-spacing:0;color:${hexAlpha(textColor, 0.85)}">${escapeHtml(netWeightKh)} • ${escapeHtml(originKh)}</div>` +
    `</div>` +
    `</div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor}"></div>` +
    `</div>`;

  if (mode === "dual") {
    return `<div style="display:flex;width:${width}px;height:${height}px;overflow:hidden">${frontHalf}${frontHalf}</div>`;
  }

  const rBg = rearBgColor ?? (isDarkHex(bgColor) ? "#e2dac4" : shadeHex(bgColor, 0.94));
  const rFg = isDarkHex(rBg) ? "#ece4ce" : "#1d1814";
  const backHalf =
    `<div style="position:relative;width:${width - halfW}px;height:${height}px;overflow:hidden;background:${rBg};` +
    `display:flex;flex-direction:column;justify-content:space-between;border-left:1px solid ${hexAlpha(accentColor, 0.5)}">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor}"></div>` +
    `<div style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 10px;color:${rFg};font-family:${FONT_BODY};font-size:7px;line-height:1.38;letter-spacing:0">` +
    `<div style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0">` +
    `<div style="font-weight:700;font-size:8px;color:${isDarkHex(rBg) ? accentColor : stripeColor}">${escapeHtml(brandKh)}</div>` +
    `<div style="opacity:0.86"><b>គ្រឿងផ្សំ៖</b> ${escapeHtml(ingredientsKh)}</div>` +
    `<div style="opacity:0.78">${escapeHtml(originKh)} • <b>${escapeHtml(netWeightKh)}</b></div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;flex-shrink:0">` +
    ean13Svg(barcode, { width: 76, height: 30, fg: "#181410", bg: "#ebe4d2", border: true }) +
    `<span style="font-family:Menlo,monospace;font-size:6.2px;opacity:0.78">LOT 98-05</span>` +
    `</div>` +
    `</div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor}"></div>` +
    `</div>`;

  return `<div style="display:flex;width:${width}px;height:${height}px;overflow:hidden">${frontHalf}${backHalf}</div>`;
}

// ============================================================================
// 7. FAST BATCHED HEADLESS CHROME RENDERER
// ============================================================================

const BASE_RESET_CSS = `
*{box-sizing:border-box;margin:0;padding:0;}
html,body{margin:0;padding:0;overflow:hidden;background:transparent;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;}
img{image-rendering:-webkit-optimize-contrast;}
`;

/**
 * Shelf-packs heterogeneous label cards onto minimal sheets while ensuring
 * `sheetW * scale <= 4096` and `sheetH * scale <= 4096` for pixel-exact Chrome screenshots.
 */
function packItemsIntoSheets(items, { maxSheetWidth, maxSheetHeight, gutter, scale }) {
  const maxBitmap = 4096;
  const sheets = [];

  // Sort tallest first (keeping original index) for tighter shelf packing
  const sorted = items
    .map((item, index) => ({ ...item, _index: index }))
    .sort((a, b) => b.height - a.height || b.width - a.width);

  let current = null;

  function openSheet(cardScale, minW, minH) {
    const capW = Math.max(minW, Math.min(maxSheetWidth, Math.floor(maxBitmap / cardScale)));
    const capH = Math.max(minH, Math.min(maxSheetHeight, Math.floor(maxBitmap / cardScale)));
    return {
      scale: cardScale,
      capW,
      capH,
      cursorX: gutter,
      cursorY: gutter,
      rowH: 0,
      usedW: gutter * 2,
      usedH: gutter * 2,
      placements: [],
    };
  }

  for (const item of sorted) {
    const w = Math.round(item.width);
    const h = Math.round(item.height);
    // If single card would exceed 4096 at requested scale, step down scale for its sheet
    const itemScale =
      item.scale ??
      (w * scale + gutter * 2 * scale <= maxBitmap && h * scale + gutter * 2 * scale <= maxBitmap
        ? scale
        : 1);

    if (!current || current.scale !== itemScale) {
      if (current && current.placements.length > 0) sheets.push(current);
      current = openSheet(itemScale, w + gutter * 2, h + gutter * 2);
    }

    // Wrap to next row if card doesn't fit horizontally
    if (current.cursorX + w + gutter > current.capW && current.placements.length > 0) {
      current.cursorX = gutter;
      current.cursorY += current.rowH + gutter;
      current.rowH = 0;
    }

    // Open a fresh sheet if card doesn't fit vertically
    if (current.cursorY + h + gutter > current.capH && current.placements.length > 0) {
      sheets.push(current);
      current = openSheet(itemScale, w + gutter * 2, h + gutter * 2);
    }

    current.placements.push({
      item,
      x: current.cursorX,
      y: current.cursorY,
      w,
      h,
    });
    current.cursorX += w + gutter;
    current.rowH = Math.max(current.rowH, h);
    current.usedW = Math.max(current.usedW, current.cursorX);
    current.usedH = Math.max(current.usedH, current.cursorY + current.rowH + gutter);
  }

  if (current && current.placements.length > 0) sheets.push(current);
  return sheets;
}

async function renderSingleSheet(sheet, sheetIdx, scratchDir, { baseCss, timeoutMs, format }) {
  const chrome = resolveChromePath();
  const sheetW = Math.max(16, Math.ceil(sheet.usedW));
  const sheetH = Math.max(16, Math.ceil(sheet.usedH));
  const s = sheet.scale;

  const extraCssParts = [];
  const cardDivs = [];
  for (let i = 0; i < sheet.placements.length; i++) {
    const p = sheet.placements[i];
    if (p.item.css) extraCssParts.push(p.item.css);
    cardDivs.push(
      `<div class="kp-slot" style="position:absolute;left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;overflow:hidden;contain:strict;isolation:isolate;">` +
        p.item.html +
        `</div>`,
    );
  }

  const htmlDoc =
    `<!doctype html><meta charset="utf-8"><style>` +
    `${getFontFacesCss()}\n${BASE_RESET_CSS}\n${baseCss}\n${extraCssParts.join("\n")}` +
    `html,body{width:${sheetW}px;height:${sheetH}px;position:relative;}` +
    `</style><body>${cardDivs.join("")}</body>`;

  const htmlPath = path.join(scratchDir, `sheet-${sheetIdx}.html`);
  const pngPath = path.join(scratchDir, `sheet-${sheetIdx}.png`);
  const profileDir = path.join(scratchDir, `profile-${sheetIdx}`);
  writeFileSync(htmlPath, htmlDoc);

  await execFileAsync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profileDir}`,
      "--default-background-color=00000000",
      `--force-device-scale-factor=${s}`,
      `--window-size=${sheetW},${sheetH}`,
      `--screenshot=${pngPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 },
  ).catch(async (err) => {
    // Handle macOS Chrome headless shutdown hiccup after screenshot is already saved cleanly
    const ok =
      existsSync(pngPath) &&
      (await sharp(pngPath)
        .metadata()
        .catch(() => null));
    if (!ok) throw err;
  });

  // Decode the full sheet PNG ONCE into raw RGBA so slicing 30+ cards avoids repeated PNG decode!
  const { data: sheetRaw, info } = await sharp(pngPath)
    .ensureAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });

  const actualScaleX = info.width / sheetW;
  const actualScaleY = info.height / sheetH;
  const rawSpec = { raw: { width: info.width, height: info.height, channels: 4 } };

  const extracted = await Promise.all(
    sheet.placements.map(async (p) => {
      const left = Math.round(p.x * actualScaleX);
      const top = Math.round(p.y * actualScaleY);
      const exW = Math.max(1, Math.min(info.width - left, Math.round(p.w * actualScaleX)));
      const exH = Math.max(1, Math.min(info.height - top, Math.round(p.h * actualScaleY)));
      let pipe = sharp(sheetRaw, rawSpec).extract({ left, top, width: exW, height: exH });
      if (exW !== p.w || exH !== p.h) {
        pipe = pipe.resize(p.w, p.h, { fit: "fill", kernel: sharp.kernel.lanczos3 });
      }
      const id = p.item.id ?? String(p.item._index);
      if (format === "raw") {
        const data = await pipe.raw().toBuffer();
        return { id, value: { data, width: p.w, height: p.h, channels: 4 } };
      }
      const png = await pipe.png({ compressionLevel: 3 }).toBuffer();
      return { id, value: png };
    }),
  );
  return extracted;
}

async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx], idx);
    }
  }
  const workers = [];
  const count = Math.max(1, Math.min(concurrency, items.length));
  for (let i = 0; i < count; i++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

/**
 * Renders a batch of HTML packaging labels at maximum speed using shelf-packed multi-card
 * sheets rendered across bounded parallel headless Chrome processes, then slices each card
 * pixel-exactly via `sharp.extract()` with zero inter-card bleed.
 *
 * @param {Array<{id?: string, width: number, height: number, html: string, css?: string, scale?: number}>} items
 * @param {object} [opts]
 * @returns {Promise<Map<string, Buffer>>} Map from `item.id` (or string index) to RGBA PNG Buffer
 */
export async function renderLabelsBatch(items, opts = {}) {
  if (!Array.isArray(items) || items.length === 0) return new Map();
  const {
    scale = 2,
    concurrency = 4,
    maxSheetWidth = 2048,
    maxSheetHeight = 2048,
    gutter = 16,
    baseCss = "",
    timeoutMs = 90_000,
    format = "png", // "png" | "raw"
  } = opts;

  const sheets = packItemsIntoSheets(items, { maxSheetWidth, maxSheetHeight, gutter, scale });
  const scratchDir = mkdtempSync(path.join(tmpdir(), "khmer-pkg-"));
  try {
    const sheetResults = await mapWithConcurrency(sheets, concurrency, (sheet, idx) =>
      renderSingleSheet(sheet, idx, scratchDir, { baseCss, timeoutMs, format }),
    );
    const out = new Map();
    for (const group of sheetResults) {
      for (const entry of group) {
        out.set(entry.id, entry.value);
      }
    }
    return out;
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }
}

/** Alias for `renderLabelsBatch`. */
export const renderBatch = renderLabelsBatch;

/**
 * Convenience single-label HTML renderer returning a pixel-exact PNG Buffer.
 */
export async function renderHtmlLabel({ width, height, html, css = "", scale = 2 }) {
  const map = await renderLabelsBatch([{ id: "single", width, height, html, css }], {
    scale,
    concurrency: 1,
  });
  return map.get("single");
}

// ============================================================================
// 8. POLY HAVEN CC0 MATERIAL CACHE & PHYSICAL SUBSTRATE POST-PROCESSOR
// ============================================================================

const POLY_CACHE_SIZE = 1024;
const polyHavenCache = new Map();

/**
 * Loads and caches a real CC0 Poly Haven material texture (`art-source/library/materials/`)
 * normalized to 1024×1024 RGB raw pixels. Automatically extracts the seam-free interior region
 * of `metal_plate_02` so metal tins and signs show pure anisotropic grain without panel seams.
 */
async function getCachedMaterialRgb(materialId, suffix = "BC") {
  const key = `${materialId}:${suffix}`;
  if (polyHavenCache.has(key)) return polyHavenCache.get(key);

  const filePath = path.join(MAT_DIR, materialId, `${materialId}_${suffix}.jpg`);
  if (!existsSync(filePath)) {
    throw new Error(`Missing Poly Haven CC0 material texture: ${filePath}`);
  }

  let pipe = sharp(filePath);
  if (materialId === "metal_plate_02") {
    // Extract a single interior panel free of architectural plate seams (row 2, col 3)
    const meta = await pipe.metadata();
    const mw = meta.width ?? 2048;
    const mh = meta.height ?? 2048;
    pipe = pipe.extract({
      left: Math.round(mw * 0.355),
      top: Math.round(mh * 0.195),
      width: Math.round(mw * 0.13),
      height: Math.round(mh * 0.215),
    });
  }

  const data = await pipe
    .resize(POLY_CACHE_SIZE, POLY_CACHE_SIZE, { fit: "cover", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();

  // Compute mean luminance once so high-frequency relief preserves true packaging brightness
  let lumaSum = 0;
  const pxCount = POLY_CACHE_SIZE * POLY_CACHE_SIZE;
  for (let i = 0; i < data.length; i += 3) {
    lumaSum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
  }
  const entry = {
    data,
    size: POLY_CACHE_SIZE,
    meanLuma: lumaSum / (pxCount * 255),
  };
  polyHavenCache.set(key, entry);
  return entry;
}

function mirrorCoord(v, size) {
  const period = size * 2;
  const m = ((v % period) + period) % period;
  return m >= size ? period - 1 - m : m;
}

/**
 * Exported helper to sample a deterministically offset & mirror-tiled Poly Haven CC0 tile at any size
 * (mirror-tiling guarantees zero wrap seams even on interior sub-crops like `metal_plate_02`).
 */
export async function loadPolyHavenTile(materialId, suffix, width, height, opts = {}) {
  const { seed = 1, tileScale = 1 } = opts;
  const mat = await getCachedMaterialRgb(materialId, suffix);
  const rand = mulberry32(`tile:${materialId}:${seed}`);
  const ox = Math.floor(rand() * mat.size);
  const oy = Math.floor(rand() * mat.size);
  const flipX = rand() < 0.5;
  const flipY = rand() < 0.5;
  const out = Buffer.alloc(width * height * 3);

  for (let y = 0; y < height; y++) {
    const sy = mirrorCoord(Math.floor((flipY ? height - 1 - y : y) * tileScale) + oy, mat.size);
    for (let x = 0; x < width; x++) {
      const sx = mirrorCoord(Math.floor((flipX ? width - 1 - x : x) * tileScale) + ox, mat.size);
      const si = (sy * mat.size + sx) * 3;
      const di = (y * width + x) * 3;
      out[di] = mat.data[si];
      out[di + 1] = mat.data[si + 1];
      out[di + 2] = mat.data[si + 2];
    }
  }
  return out;
}

function sampleMatPixel(mat, x, y, ox, oy, flipX, flipY, scale) {
  const sx = mirrorCoord(Math.floor((flipX ? -x : x) * scale) + ox, mat.size);
  const sy = mirrorCoord(Math.floor((flipY ? -y : y) * scale) + oy, mat.size);
  return (sy * mat.size + sx) * 3;
}

const SUBSTRATE_CONFIGS = {
  matte_paper: {
    baseMat: "rough_linen",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.16,
    toothScale: 1.15,
    wearDefault: 0.36,
    edgeWear: 0.24,
    foxing: 0.18,
    halftone: 0.036,
    desaturate: 0.15,
    warmShift: 0.14,
    maxWhite: 222,
    heightGain: 0.65,
  },
  gloss_label: {
    baseMat: "rough_linen",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.065,
    toothScale: 1.4,
    wearDefault: 0.28,
    edgeWear: 0.2,
    foxing: 0.08,
    halftone: 0.03,
    desaturate: 0.13,
    warmShift: 0.11,
    maxWhite: 224,
    ripple: true,
    lampRolloff: 0.09,
    heightGain: 0.38,
  },
  foil_pouch: {
    baseMat: "metal_plate_02",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.055,
    toothScale: 1.0,
    wearDefault: 0.24,
    edgeWear: 0.14,
    foxing: 0.04,
    halftone: 0.025,
    desaturate: 0.12,
    warmShift: 0.1,
    maxWhite: 224,
    crinkle: true,
    scratches: true,
    heightGain: 0.85,
  },
  litho_tin: {
    baseMat: "metal_plate_02",
    wearMat: "rust_coarse_01",
    grimeMat: "burned_ground_01",
    rustMat: "rust_coarse_01",
    steelMat: "metal_plate_02",
    grainStrength: 0.11,
    toothScale: 1.0,
    wearDefault: 0.48,
    edgeWear: 0.3,
    rustChip: 0.42,
    halftone: 0.028,
    desaturate: 0.15,
    warmShift: 0.12,
    maxWhite: 222,
    brushedAniso: true,
    heightGain: 0.78,
  },
  enamel_sign: {
    baseMat: "metal_plate_02",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    rustMat: "rust_coarse_01",
    steelMat: "metal_plate_02",
    grainStrength: 0.075,
    toothScale: 0.9,
    wearDefault: 0.68,
    edgeWear: 0.34,
    rustChip: 0.72,
    boltRustStreaks: true,
    halftone: 0.02,
    desaturate: 0.16,
    warmShift: 0.13,
    maxWhite: 220,
    heightGain: 0.92,
  },
  waxed_carton: {
    baseMat: "rough_linen",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.1,
    toothScale: 1.25,
    wearDefault: 0.32,
    edgeWear: 0.22,
    foxing: 0.1,
    halftone: 0.032,
    desaturate: 0.14,
    warmShift: 0.12,
    maxWhite: 223,
    foldCreases: true,
    heightGain: 0.55,
  },
  corrugated_kraft: {
    baseMat: "hessian_230",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.22,
    toothScale: 1.0,
    wearDefault: 0.44,
    edgeWear: 0.28,
    foxing: 0.16,
    halftone: 0.03,
    desaturate: 0.16,
    warmShift: 0.14,
    maxWhite: 218,
    kraftFlutes: true,
    heightGain: 0.88,
  },
  glazed_ceramic: {
    baseMat: "clay_plaster",
    wearMat: "white_plaster_rough_01",
    grimeMat: "mossy_sandstone",
    grainStrength: 0.085,
    toothScale: 0.95,
    wearDefault: 0.26,
    edgeWear: 0.16,
    foxing: 0.06,
    halftone: 0.0,
    desaturate: 0.12,
    warmShift: 0.14,
    maxWhite: 223,
    ceramicSpeckle: true,
    heightGain: 0.45,
  },
  aged_newsprint: {
    baseMat: "hessian_230",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.2,
    toothScale: 1.35,
    wearDefault: 0.5,
    edgeWear: 0.28,
    foxing: 0.24,
    halftone: 0.052,
    desaturate: 0.18,
    warmShift: 0.18,
    maxWhite: 216,
    centerFold: true,
    heightGain: 0.62,
  },
  matte_rubber: {
    baseMat: "white_plaster_rough_01",
    wearMat: "mossy_sandstone",
    grimeMat: "burned_ground_01",
    grainStrength: 0.14,
    toothScale: 1.5,
    wearDefault: 0.35,
    edgeWear: 0.24,
    foxing: 0.08,
    halftone: 0.01,
    desaturate: 0.16,
    warmShift: 0.12,
    maxWhite: 218,
    heightGain: 0.5,
  },
  brushed_brass: {
    baseMat: "metal_plate_02",
    wearMat: "rust_coarse_01",
    grimeMat: "burned_ground_01",
    grainStrength: 0.14,
    toothScale: 1.0,
    wearDefault: 0.42,
    edgeWear: 0.28,
    foxing: 0.1,
    halftone: 0.0,
    desaturate: 0.14,
    warmShift: 0.16,
    maxWhite: 220,
    brushedAniso: true,
    heightGain: 0.72,
  },
};

async function decodeInputToRgba(input) {
  if (Buffer.isBuffer(input)) {
    const { data, info } = await sharp(input)
      .ensureAlpha()
      .toColourspace("srgb")
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  }
  if (input && input.data && input.width && input.height) {
    const ch = input.channels ?? 4;
    if (ch === 4) return { data: input.data, width: input.width, height: input.height };
    const rgba = Buffer.alloc(input.width * input.height * 4);
    for (let p = 0; p < input.width * input.height; p++) {
      rgba[p * 4] = input.data[p * 3];
      rgba[p * 4 + 1] = input.data[p * 3 + 1];
      rgba[p * 4 + 2] = input.data[p * 3 + 2];
      rgba[p * 4 + 3] = 255;
    }
    return { data: rgba, width: input.width, height: input.height };
  }
  throw new Error(
    "finishPackagingTexture expects a PNG Buffer or { data, width, height, channels }",
  );
}

/**
 * Photorealistic physical substrate, print halftone, organic Poly Haven tropical patina,
 * chipped rust, and warm night-lantern calibration post-processor.
 *
 * @param {Buffer | {data: Buffer, width: number, height: number, channels?: number}} input
 * @param {object} [opts]
 * @returns {Promise<{data: Buffer, width: number, height: number, channels: 3|4, heightMap?: Float32Array}>}
 */
export async function finishPackagingTexture(input, opts = {}) {
  const {
    substrate = "matte_paper",
    seed = 101,
    circular = false,
    keepAlpha = false,
    returnHeight = false,
    misregister = 0,
  } = opts;

  const cfg = SUBSTRATE_CONFIGS[substrate];
  if (!cfg) {
    throw new Error(
      `Unknown substrate preset "${substrate}". Valid presets: ${SUBSTRATE_PRESETS.join(", ")}`,
    );
  }

  const wear = clamp(opts.wear ?? cfg.wearDefault, 0, 1);
  const halftone = clamp(opts.halftone ?? cfg.halftone, 0, 0.12);
  const maxWhite = clamp(opts.maxWhite ?? cfg.maxWhite, 190, 232);
  const desaturate = clamp(opts.desaturate ?? cfg.desaturate, 0, 0.4);
  const warmShift = clamp(opts.warmShift ?? cfg.warmShift, 0, 0.35);

  const { data: src, width: W, height: H } = await decodeInputToRgba(input);

  // Load needed CC0 Poly Haven scans in parallel (cached after first load)
  const [baseMat, wearMat, grimeMat, rustMat, steelMat] = await Promise.all([
    getCachedMaterialRgb(cfg.baseMat, "BC"),
    getCachedMaterialRgb(cfg.wearMat, "BC"),
    getCachedMaterialRgb(cfg.grimeMat, "BC"),
    cfg.rustMat ? getCachedMaterialRgb(cfg.rustMat, "BC") : null,
    cfg.steelMat ? getCachedMaterialRgb(cfg.steelMat, "BC") : null,
  ]);

  const sHash = hashSeed(`${substrate}:${seed}`);
  const rand = mulberry32(sHash);
  const oxBase = Math.floor(rand() * POLY_CACHE_SIZE);
  const oyBase = Math.floor(rand() * POLY_CACHE_SIZE);
  const fxBase = rand() < 0.5;
  const fyBase = rand() < 0.5;

  const oxWear = Math.floor(rand() * POLY_CACHE_SIZE);
  const oyWear = Math.floor(rand() * POLY_CACHE_SIZE);
  const fxWear = rand() < 0.5;
  const fyWear = rand() < 0.5;

  const oxGrime = Math.floor(rand() * POLY_CACHE_SIZE);
  const oyGrime = Math.floor(rand() * POLY_CACHE_SIZE);
  const fxGrime = rand() < 0.5;
  const fyGrime = rand() < 0.5;

  const oxRust = Math.floor(rand() * POLY_CACHE_SIZE);
  const oyRust = Math.floor(rand() * POLY_CACHE_SIZE);

  const nLow = makeValueNoise2D(sHash ^ 0x9e3779b9, 64);
  const nFine = makeValueNoise2D(sHash ^ 0x85ebca6b, 64);

  const outCh = keepAlpha ? 4 : 3;
  const out = Buffer.alloc(W * H * outCh);
  const heightMap = returnHeight ? new Float32Array(W * H) : null;

  const misX = Math.round(misregister);
  const cos45 = 0.70710678;
  const sin45 = 0.70710678;
  const boltPadPx = Math.round(Math.min(W, H) * 0.048) + 18;
  const boltMarginX = clamp(boltPadPx, 18, W * 0.14) / W;
  const boltMarginY = clamp(boltPadPx, 18, H * 0.18) / H;
  const boltXs = [boltMarginX, 1 - boltMarginX];
  const boltYs = [boltMarginY, 1 - boltMarginY];

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const p = y * W + x;
      const s4 = p * 4;

      let r = src[s4];
      let g = src[s4 + 1];
      let b = src[s4 + 2];
      const a = src[s4 + 3];

      // Optional subtle vintage offset ink plate misregistration (0.5-1px red/blue channel shift)
      if (misX > 0) {
        const xr = Math.min(W - 1, x + misX);
        const xb = Math.max(0, x - misX);
        r = mix(r, src[(y * W + xr) * 4], 0.42);
        b = mix(b, src[(y * W + xb) * 4 + 2], 0.42);
      }

      // Sample real CC0 Poly Haven scans
      const bi = sampleMatPixel(baseMat, x, y, oxBase, oyBase, fxBase, fyBase, cfg.toothScale);
      const baseLuma =
        (baseMat.data[bi] * 0.299 + baseMat.data[bi + 1] * 0.587 + baseMat.data[bi + 2] * 0.114) /
        255;
      const baseDelta = baseLuma - baseMat.meanLuma;

      const wi = sampleMatPixel(wearMat, x, y, oxWear, oyWear, fxWear, fyWear, 0.85);
      const wearLuma =
        (wearMat.data[wi] * 0.299 + wearMat.data[wi + 1] * 0.587 + wearMat.data[wi + 2] * 0.114) /
        255;

      const gi = sampleMatPixel(grimeMat, x, y, oxGrime, oyGrime, fxGrime, fyGrime, 0.72);
      const grimeLuma =
        (grimeMat.data[gi] * 0.299 +
          grimeMat.data[gi + 1] * 0.587 +
          grimeMat.data[gi + 2] * 0.114) /
        255;

      // Normalized distance from edge (circular or rectangular)
      let edgeProx;
      if (circular) {
        const dist = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        edgeProx = smoothstep(0.76, 1.0, dist);
      } else {
        const dxEdge = Math.min(u, 1 - u);
        const dyEdge = Math.min(v, 1 - v);
        edgeProx = Math.max(smoothstep(0.085, 0.0, dxEdge), smoothstep(0.085, 0.0, dyEdge));
      }

      let hVal = 0.55 + baseDelta * 0.45 * cfg.heightGain;

      // 1. Base physical substrate micro-relief (paper fiber / brushed steel / kraft / porcelain)
      let relief = 1 + baseDelta * cfg.grainStrength * 2.1;

      if (cfg.brushedAniso) {
        // Horizontal anisotropic brushed tinplate / brass micro-streaks
        const brush = fbm2D(nFine, u * 5, v * 84, 2) - 0.5;
        relief += brush * 0.11;
        hVal += brush * 0.18;
      }

      if (cfg.ripple) {
        // Subtle semi-gloss bottle paper adhesive ripple + gentle warm lamp rolloff
        const rip = Math.sin(u * 26 + fbm2D(nLow, u * 5, v * 5, 2) * 5.2) * 0.028;
        const lamp = Math.exp(-Math.pow((u - 0.46) / 0.34, 2)) * (cfg.lampRolloff ?? 0.08);
        relief += rip + lamp - 0.03;
        hVal += rip * 3.5;
      }

      if (cfg.crinkle) {
        // Glossy BOPP foil pouch diagonal crinkle folds + crimped edge specular catch + micro-scuffs
        const crkA = fbm2D(nLow, u * 7 + v * 3.2, v * 7 - u * 2.4, 3);
        const crkB = fbm2D(nFine, u * 16 - v * 8, v * 14 + u * 6, 2);
        const foldHighlight = Math.pow(clamp(crkA * 1.15 - 0.15, 0, 1), 2.2) * 0.18 - 0.06;
        const crimpBand = v < 0.075 || v > 0.925 ? Math.sin(x * 1.05) * 0.07 : 0;
        const scuff = crkB > 0.77 ? (crkB - 0.77) * 0.38 * wear : 0;
        relief += foldHighlight + crimpBand;
        r += scuff * 95;
        g += scuff * 90;
        b += scuff * 82;
        hVal += (crkA - 0.5) * 0.55 + crimpBand * 2.8;
      }

      if (cfg.foldCreases) {
        // Waxed carton vertical/horizontal crease shadows & subtle rub near edges
        const creaseV =
          Math.exp(-Math.pow((u - 0.04) / 0.012, 2)) + Math.exp(-Math.pow((u - 0.96) / 0.012, 2));
        const creaseH =
          Math.exp(-Math.pow((v - 0.05) / 0.014, 2)) + Math.exp(-Math.pow((v - 0.95) / 0.014, 2));
        const cr = Math.min(1, (creaseV + creaseH) * 0.7);
        relief -= cr * 0.09;
        hVal -= cr * 0.22;
      }

      if (cfg.kraftFlutes) {
        // Authentic horizontal corrugated cardboard flute ribbing + dust
        const fluteFreq = Math.max(28, Math.round(H / 9.5));
        const flute = Math.sin(v * Math.PI * 2 * fluteFreq) * 0.5 + 0.5;
        relief += (flute - 0.5) * 0.12;
        hVal += (flute - 0.5) * 0.36;
        // Subtle shipping dust near corners
        const dust = smoothstep(0.54, 0.85, wearLuma) * (0.25 + edgeProx * 0.75) * wear * 0.26;
        r = mix(r, 178, dust);
        g = mix(g, 162, dust);
        b = mix(b, 134, dust);
      }

      if (cfg.ceramicSpeckle) {
        // Stoneware kiln iron-fleck speckles + faint crazing crackle web
        const fleck = nFine(u * 62, v * 62);
        if (fleck > 0.984) {
          relief *= 0.72;
        }
        const crazeField = fbm2D(nLow, u * 11, v * 11, 3);
        const craze = smoothstep(0.022, 0.0, Math.abs(crazeField - 0.52)) * (0.14 + wear * 0.18);
        relief -= craze * 0.22;
        hVal -= craze * 0.18;
      }

      if (cfg.centerFold) {
        // Aged newsprint horizontal center crease shadow + pulp yellowing
        const fold = Math.exp(-Math.pow((v - 0.5) / 0.015, 2));
        relief -= fold * 0.15;
        hVal -= fold * 0.35;
      }

      r *= relief;
      g *= relief;
      b *= relief;

      // 2. Subtle CMYK offset halftone dot screen (strongest in midtones, gentle 3-4%)
      if (halftone > 0.001) {
        const lum0 = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        const midWeight = 1 - Math.abs(lum0 - 0.52) * 1.45;
        if (midWeight > 0) {
          const rx = (x * cos45 - y * sin45) * 2.45;
          const ry = (x * sin45 + y * cos45) * 2.45;
          const dot = Math.sin(rx) * Math.sin(ry);
          const hm = 1 + dot * halftone * midWeight;
          r *= hm;
          g *= hm;
          b *= hm;
        }
      }

      // 3. Organic tropical humidity, foxing & handling grime from Poly Haven noise maps
      const macroNoise = fbm2D(nLow, u * 5.5, v * 5.5, 3);
      const grimeMask =
        smoothstep(0.46, 0.84, (1 - grimeLuma) * 0.62 + macroNoise * 0.38) *
        (0.28 + edgeProx * 0.72) *
        wear;
      if (grimeMask > 0.01) {
        const gm = clamp(grimeMask * 0.36, 0, 0.42);
        r = mix(r, r * 0.64 + 28, gm);
        g = mix(g, g * 0.58 + 22, gm);
        b = mix(b, b * 0.48 + 14, gm);
      }

      if (cfg.foxing) {
        // Warm organic tea/humidity foxing blooms driven by mossy_sandstone (ZERO geometric ovals)
        const fox =
          smoothstep(0.62, 0.88, wearLuma * 0.72 + (1 - macroNoise) * 0.28) *
          cfg.foxing *
          (0.35 + wear * 0.9);
        if (fox > 0.005) {
          r = mix(r, r * 0.84 + 34, fox);
          g = mix(g, g * 0.75 + 22, fox);
          b = mix(b, b * 0.56 + 10, fox);
        }
      }

      // Soft edge handling patina / corner rub
      const edgeDark = edgeProx * cfg.edgeWear * (0.45 + wear * 0.75);
      if (edgeDark > 0.002) {
        const em = 1 - clamp(edgeDark, 0, 0.42);
        r *= em;
        g *= em * 0.985;
        b *= em * 0.96;
      }

      // 4. Real Poly Haven chipped paint & oxide rust for `litho_tin` & `enamel_sign`
      if (rustMat && cfg.rustChip) {
        const ri = sampleMatPixel(rustMat, x, y, oxRust, oyRust, fxWear, fyWear, 0.92);
        const rustLuma =
          (rustMat.data[ri] * 0.299 + rustMat.data[ri + 1] * 0.587 + rustMat.data[ri + 2] * 0.114) /
          255;

        // Fracture mask: strong along borders/corners, plus isolated blisters inside
        const cornerBoost = circular
          ? edgeProx
          : smoothstep(0.16, 0.0, Math.min(u, 1 - u)) * smoothstep(0.16, 0.0, Math.min(v, 1 - v));
        const chipNoise =
          rustLuma * 0.52 + macroNoise * 0.34 + fbm2D(nFine, u * 18, v * 18, 2) * 0.14;
        const chipField = edgeProx * 0.58 + cornerBoost * 0.36 + chipNoise * 0.56;
        const chipThresh = 1.04 - cfg.rustChip * wear * 0.56;

        // Vertical rain-washed rust streaks dripping beneath mounting bolt holes on enamel signs
        let boltStreak = 0;
        if (cfg.boltRustStreaks) {
          for (const bx of boltXs) {
            for (const by of boltYs) {
              const dx = Math.abs(u - bx);
              const dy = v - by;
              const radial = Math.hypot(
                (u - bx) * (W / Math.min(W, H)),
                (v - by) * (H / Math.min(W, H)),
              );
              if (radial < 0.085) {
                boltStreak = Math.max(
                  boltStreak,
                  smoothstep(0.085, 0.022, radial) * (0.52 + 0.48 * rustLuma),
                );
              }
              if (dy > 0 && dy < 0.42 && dx < 0.036) {
                const sway = (fbm2D(nFine, u * 24, v * 7, 2) - 0.5) * 0.011;
                const widthFade = smoothstep(0.02, 0.0, Math.abs(u - bx + sway));
                const lenFade = smoothstep(0.4, 0.0, dy);
                boltStreak = Math.max(boltStreak, widthFade * lenFade * (0.55 + 0.45 * rustLuma));
              }
            }
          }
        }

        // Occasional interior blistered rust flecks + edge fractures + bolt rain-rust streaks
        const interiorSpot = smoothstep(0.74, 0.9, chipNoise) * wear * 0.24;
        const totalChip = Math.max(
          chipField + interiorSpot - chipThresh,
          boltStreak * wear * 0.72 - 0.16,
        );
        if (totalChip > 0) {
          const rustBlend = smoothstep(0.0, 0.09, totalChip);
          const si = steelMat
            ? sampleMatPixel(steelMat, x, y, oxBase, oyBase, fxBase, fyBase, 1.0)
            : ri;
          // Mix dark bare steel at chip perimeter with rich oxide rust_coarse_01 in core
          const bareSteelMix = smoothstep(0.08, 0.0, totalChip) * 0.55;
          const rr = mix(rustMat.data[ri], steelMat ? steelMat.data[si] : 82, bareSteelMix) * 0.82;
          const rg =
            mix(rustMat.data[ri + 1], steelMat ? steelMat.data[si + 1] : 76, bareSteelMix) * 0.78;
          const rb =
            mix(rustMat.data[ri + 2], steelMat ? steelMat.data[si + 2] : 70, bareSteelMix) * 0.74;
          r = mix(r, rr, rustBlend * 0.94);
          g = mix(g, rg, rustBlend * 0.94);
          b = mix(b, rb, rustBlend * 0.94);
          hVal -= rustBlend * 0.34;
        } else if (totalChip > -0.045) {
          // Tiny dark lifted-enamel / primer shadow rim right along the chipped paint edge
          const rim = smoothstep(-0.045, 0.0, totalChip) * 0.32;
          r *= 1 - rim;
          g *= 1 - rim;
          b *= 1 - rim;
          hVal += rim * 0.08;
        }
      }

      // 5. Warm Night-Lantern Calibration (#5 Section F.1.4):
      //    - Tame neon primaries by 12-18% (chroma-adaptive so vivid neons calm down naturally)
      //    - Warm tungsten highlight shift (#e8d8b8 @ 10-16%)
      //    - Smooth highlight knee compression capping luminance <= maxWhite (<= 224 / #e2d9c4)
      r = clamp(r, 0, 255);
      g = clamp(g, 0, 255);
      b = clamp(b, 0, 255);

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = (maxC - minC) / 255;
      const effDesat = clamp(desaturate * (0.68 + 0.52 * sat), 0, 0.35);
      r = mix(r, lum, effDesat);
      g = mix(g, lum, effDesat);
      b = mix(b, lum, effDesat);

      // Warm lantern tint (#e8d8b8 multiply blend)
      r = mix(r, (r * 238) / 255, warmShift);
      g = mix(g, (g * 222) / 255, warmShift);
      b = mix(b, (b * 194) / 255, warmShift);

      // Smooth highlight knee above 178 so pure whites compress softly to <= maxWhite (#e2d9c4)
      const lumPost = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lumPost > 178) {
        const knee = 178;
        const span = maxWhite - knee;
        const excess = lumPost - knee;
        const compressed = knee + (span * excess) / (excess + span * 0.92);
        const scaleL = compressed / lumPost;
        r *= scaleL;
        g *= scaleL;
        b *= scaleL;
      }

      // Hard warm-white ceiling safeguard (never exceeds warm paper luminance ~224)
      r = Math.min(r, maxWhite + 4);
      g = Math.min(g, maxWhite - 2);
      b = Math.min(b, maxWhite - 16);

      const oi = p * outCh;
      out[oi] = clampByte(r);
      out[oi + 1] = clampByte(g);
      out[oi + 2] = clampByte(b);
      if (keepAlpha) out[oi + 3] = a;
      if (heightMap) heightMap[p] = clamp(hVal, 0, 1);
    }
  }

  const result = { data: out, width: W, height: H, channels: outCh };
  if (heightMap) result.heightMap = heightMap;
  return result;
}

// ============================================================================
// 9. NORMAL MAP GENERATION, WEBP EXPORT & ALL-IN-ONE BATCH ORCHESTRATOR
// ============================================================================

/**
 * Converts a normalized [0..1] Float32Array height map into an OpenGL tangent-space
 * RGB normal map Buffer using a 3x3 Sobel kernel.
 */
export function generateNormalFromHeight(heightMap, width, height, opts = {}) {
  const { strength = 2.0, wrap = false } = opts;
  const out = Buffer.alloc(width * height * 3);
  const at = wrap
    ? (x, y) => heightMap[((y + height) % height) * width + ((x + width) % width)]
    : (x, y) =>
        heightMap[
          Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))
        ];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx =
        at(x + 1, y - 1) +
        2 * at(x + 1, y) +
        at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy =
        at(x - 1, y + 1) +
        2 * at(x, y + 1) +
        at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      const nx = -dx * strength;
      const ny = -dy * strength;
      const len = Math.hypot(nx, ny, 1) || 1;
      const i = (y * width + x) * 3;
      out[i] = clampByte(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = clampByte(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = clampByte(((1 / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

/**
 * Generates a tangent-space RGB normal map directly from a finished PNG or raw RGB/RGBA image.
 */
export async function generateNormalFromImage(input, opts = {}) {
  const { strength = 1.6, blur = 0.6, wrap = false } = opts;
  let pipe;
  if (Buffer.isBuffer(input)) {
    pipe = sharp(input);
  } else if (input && input.data && input.width && input.height) {
    pipe = sharp(input.data, {
      raw: { width: input.width, height: input.height, channels: input.channels ?? 3 },
    });
  } else {
    throw new Error("generateNormalFromImage expects a PNG Buffer or { data, width, height }");
  }
  if (blur > 0.3) pipe = pipe.blur(blur);
  const { data, info } = await pipe.greyscale().raw().toBuffer({ resolveWithObject: true });

  const hMap = new Float32Array(info.width * info.height);
  for (let i = 0; i < hMap.length; i++) hMap[i] = data[i * info.channels] / 255;
  return {
    data: generateNormalFromHeight(hMap, info.width, info.height, { strength, wrap }),
    width: info.width,
    height: info.height,
    channels: 3,
  };
}

/**
 * Writes a PNG Buffer, raw `{ data, width, height, channels }` object, or Sharp instance
 * to an optimized `.webp` file, creating parent directories automatically.
 */
export async function writeWebp(outPath, image, opts = {}) {
  const { quality = 88, effort = 5, smartSubsample = true, alphaQuality = 90 } = opts;
  mkdirSync(path.dirname(outPath), { recursive: true });

  let pipe;
  if (Buffer.isBuffer(image)) {
    pipe = sharp(image);
  } else if (image && image.data && image.width && image.height) {
    pipe = sharp(image.data, {
      raw: { width: image.width, height: image.height, channels: image.channels ?? 3 },
    });
  } else if (image && typeof image.webp === "function") {
    pipe = image;
  } else {
    throw new Error("writeWebp expects a Buffer, raw { data, width, height, channels }, or Sharp");
  }

  const info = await pipe.webp({ quality, effort, smartSubsample, alphaQuality }).toFile(outPath);

  return {
    outPath,
    width: info.width,
    height: info.height,
    bytes: info.size,
  };
}

/**
 * High-level end-to-end packaging batch builder:
 *  1. Renders all HTML cards in fast shelf-packed parallel Chrome sheets (`renderLabelsBatch`).
 *  2. Applies physical Poly Haven substrate, halftone, night-lantern calibration & organic wear
 *     (`finishPackagingTexture`).
 *  3. Optionally generates matching `_n` normal maps and writes `.webp` files to disk.
 *
 * @param {Array<object>} items
 * @param {object} [opts]
 * @returns {Promise<Map<string, object>>}
 */
export async function buildPackagingBatch(items, opts = {}) {
  const {
    scale = 2,
    chromeConcurrency = 4,
    finishConcurrency = 6,
    maxSheetWidth = 2048,
    maxSheetHeight = 2048,
    gutter = 16,
    baseCss = "",
    defaultQuality = 88,
  } = opts;

  const renderedMap = await renderLabelsBatch(items, {
    scale,
    concurrency: chromeConcurrency,
    maxSheetWidth,
    maxSheetHeight,
    gutter,
    baseCss,
    format: "raw",
  });

  const finishedList = await mapWithConcurrency(items, finishConcurrency, async (item, idx) => {
    const id = item.id ?? String(idx);
    const png = renderedMap.get(id);
    const wantHeight = Boolean(item.returnHeight || item.normalOutPath);
    const finished = await finishPackagingTexture(png, {
      substrate: item.substrate ?? "matte_paper",
      wear: item.wear,
      seed: item.seed ?? id,
      circular: Boolean(item.circular),
      keepAlpha: Boolean(item.keepAlpha),
      halftone: item.halftone,
      misregister: item.misregister ?? 0,
      maxWhite: item.maxWhite,
      desaturate: item.desaturate,
      warmShift: item.warmShift,
      returnHeight: wantHeight,
    });

    const record = { id, ...finished };

    if (item.outPath) {
      const info = await writeWebp(item.outPath, finished, {
        quality: item.quality ?? defaultQuality,
      });
      record.outPath = info.outPath;
      record.bytes = info.bytes;
    }

    if (item.normalOutPath && finished.heightMap) {
      const normBuf = generateNormalFromHeight(
        finished.heightMap,
        finished.width,
        finished.height,
        {
          strength: item.normalStrength ?? 2.2,
          wrap: Boolean(item.normalWrap),
        },
      );
      const nInfo = await writeWebp(
        item.normalOutPath,
        { data: normBuf, width: finished.width, height: finished.height, channels: 3 },
        { quality: item.normalQuality ?? 88 },
      );
      record.normalOutPath = nInfo.outPath;
      record.normalBytes = nInfo.bytes;
    }

    return record;
  });

  const out = new Map();
  for (const rec of finishedList) out.set(rec.id, rec);
  return out;
}
