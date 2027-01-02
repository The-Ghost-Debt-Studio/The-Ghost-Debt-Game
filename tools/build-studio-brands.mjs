/**
 * Builds all 32 Episode 1 Studio Khmer product textures (`public/assets/ep1/studio-brands/*.webp`)
 * PLUS the two clean patched Studio wall-print atlases in `public/assets/ep1/village-brands/`:
 *   - `studio_print_nineties_l.webp`: replaces Thailand Chiang Mai Beauty Salon in `POSTER90_8`
 *     with real Cambodian brand poster (`poster_ize_cola.jpg`) aged onto 1990s studio wall paper.
 *   - `studio_print_colour.webp`: replaces non-Khmer `KULING` (China resort) and `SIAM1893`
 *     (Kingdom of Siam map) with real Cambodian brand posters (`poster_leangleng_sauce.jpg` and
 *     `poster_vital_water_pride.jpg`), preserving all authentic Cambodian archival prints.
 *
 * STRICT RULES:
 *  - 100% authentic Cambodian / Khmer brands & typography (real downloaded Cambodian product
 *    packshots & real Cambodian brand posters wherever available + HarfBuzz/Skia Chrome Khmer).
 *  - ZERO Thailand products, ZERO Thai script, ZERO `885` barcodes (Cambodia GS1 `884` ONLY).
 *  - ZERO raw white-background bottle cutouts: every real packshot has its flat front label/face
 *    tightly extracted via `sharp` and seamlessly integrated into a full 360° cylindrical Khmer
 *    bottle/tin sleeve (with color-matched Khmer back-panel ingredients, nutrition table, ministry
 *    seal, LOT stamp & `884` EAN-13 barcode) or full-bleed pouch/bar face.
 *  - Photorealistic physical Poly Haven CC0 substrates, halftone screen, organic tropical patina,
 *    and warm night-lantern highlight calibration (`maxLum <= 224`).
 *  - Every output in `public/assets/ep1/studio-brands/*.webp` is valid WebP and > 4,000 bytes.
 *
 * Usage:
 *   node tools/build-studio-brands.mjs
 *   node tools/build-studio-brands.mjs --contact-sheet=/abs/path/contact.png
 */

import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  FONT_BODY,
  FONT_CONDENSED,
  FONT_DISPLAY,
  FONT_HERITAGE,
  ROOT,
  STUDIO_OUT_DIR,
  STUDIO_RAW_DIR,
  VILLAGE_OUT_DIR,
  angkorCrestSvg,
  buildPackagingBatch,
  buildSleeveHtml,
  ean13Svg,
  escapeHtml,
  finishPackagingTexture,
  kbachBorderSvg,
  khmerNutriTableHtml,
  lotStampHtml,
  ministrySealSvg,
  motifDataUri,
  renderLabelsBatch,
  writeWebp,
} from "./lib/khmer-packaging.mjs";

const REAL_PACK_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/packaging");
const REAL_PACK_R2_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/packaging-r2");
const REAL_POSTER_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/posters");

const NINETIES_L_SRC = path.join(ROOT, "art-source/textures/ep1/T_studio_print_nineties_l_BC.png");
const NINETIES_L_OUT = path.join(VILLAGE_OUT_DIR, "studio_print_nineties_l.webp");

const COLOUR_SRC = path.join(ROOT, "art-source/textures/ep1/T_studio_print_colour_BC.png");
const COLOUR_OUT = path.join(VILLAGE_OUT_DIR, "studio_print_colour.webp");

// ============================================================================
// REAL CAMBODIAN PACKSHOT FLAT-LABEL EXTRACTOR & 360° SLEEVE COMPOSITOR
// ============================================================================

/**
 * Tightly crops a flat label/front-face rectangle from a real downloaded Cambodian
 * packshot in `art-source/textures/ep1/khmer-real/packaging/` (or `packaging-r2/`)
 * and returns a base64 PNG URI.
 */
async function extractRealLabelDataUri(filename, rect, opts = {}) {
  const {
    dir = REAL_PACK_DIR,
    rotate = 0,
    sharpen = 0.65,
    outW = null,
    outH = null,
    fit = "fill",
    background = { r: 242, g: 239, b: 230, alpha: 1 },
  } = opts;
  const fullPath = path.join(dir, filename);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing real Cambodian packshot: ${fullPath}`);
  }
  let pipe = sharp(fullPath).extract(rect);
  if (rotate) pipe = pipe.rotate(rotate);
  if (outW && outH) {
    pipe = pipe.resize(outW, outH, { fit, background, kernel: sharp.kernel.lanczos3 });
  }
  if (sharpen > 0) pipe = pipe.sharpen({ sigma: sharpen });
  const png = await pipe.png().toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

function extractRealR2LabelDataUri(filename, rect, opts = {}) {
  return extractRealLabelDataUri(filename, rect, { ...opts, dir: REAL_PACK_R2_DIR });
}

/**
 * Mounts a tightly-cropped REAL Cambodian product label photo seamlessly onto the center
 * hero panel of a full 360° cylindrical bottle/tin sleeve (`createLabelSleeve` UV geometry),
 * flanked on left & right by color-matched Khmer back-panel ingredients, directions,
 * nutrition/spec grid, Cambodian Ministry seal, LOT stamp, and Cambodia `884` EAN-13 barcode.
 */
function buildRealPhotoSleeveHtml(spec) {
  const {
    width = 512,
    height = 440,
    frontFrac = 0.58,
    photoUri,
    photoFit = "fill", // "fill" | "cover" | "contain"
    photoBg = "#e6dec8",
    photoPad = 0,
    photoHeaderHtml = "",
    photoFooterHtml = "",
    rearBgColor = "#e4dcc6",
    rearTextColor = "#1c1916",
    stripeColor = "#8e1e18",
    accentColor = "#d8b24c",
    brandKh,
    ingredientsKh,
    directionsKh,
    nutrition,
    netWeightKh,
    originKh,
    barcode,
    lot = "98-05",
    exp = "05/2000",
    regNo = "KH-01",
    bandHeight = null,
    rearTableTitle = "តារាងអាហារូបត្ថម្ភ",
  } = spec;

  const frontW = Math.round(width * frontFrac);
  const sideW = Math.floor((width - frontW) / 2);
  const rightW = width - frontW - sideW;
  const compact = height < 310 || sideW < 105;
  const bandH = bandHeight ?? Math.max(8, Math.round(height * 0.042));
  const divider = "rgba(32,26,20,0.28)";
  const bcW = Math.min(rightW - (compact ? 8 : 14), compact ? 74 : 90);
  const bcH = Math.round(bcW * 0.42);
  const darkRear =
    rearBgColor.startsWith("#1") || rearBgColor.startsWith("#2") || rearBgColor.startsWith("#0");
  const rDivider = darkRear ? "rgba(235,220,180,0.28)" : divider;

  const leftPanel =
    `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;overflow:hidden;padding:${compact ? "6px 5px" : "10px 8px"};` +
    `color:${rearTextColor};font-family:${FONT_BODY};font-size:${compact ? 6.2 : 7.2}px;line-height:1.42;letter-spacing:0">` +
    `<div style="display:flex;flex-direction:column;gap:${compact ? 2.5 : 4}px;min-height:0;overflow:hidden">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:${compact ? 7.2 : 8.6}px;line-height:1.38;color:${darkRear ? accentColor : stripeColor};border-bottom:0.8px solid ${rDivider};padding-bottom:2px;text-align:center">${escapeHtml(brandKh)}</div>` +
    `<div><b>គ្រឿងផ្សំ៖</b> <span style="opacity:0.88">${escapeHtml(ingredientsKh)}</span></div>` +
    `<div style="border-top:0.5px solid ${rDivider};padding-top:2.5px"><b>វិធីប្រើប្រាស់៖</b> <span style="opacity:0.86">${escapeHtml(directionsKh)}</span></div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;gap:3px;border-top:0.6px solid ${rDivider};padding-top:4px;flex-shrink:0">` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:3px">` +
    ministrySealSvg({ regNo, color: rearTextColor, size: compact ? 22 : 28 }) +
    `<div style="font-size:${compact ? 5.8 : 6.8}px;line-height:1.32;text-align:right">` +
    `<div style="font-weight:700">${escapeHtml(netWeightKh)}</div>` +
    `<div style="opacity:0.82">${escapeHtml(originKh)}</div>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `</div>`;

  const rightPanel =
    `<div style="display:flex;flex-direction:column;justify-content:space-between;align-items:center;height:100%;overflow:hidden;padding:${compact ? "6px 5px" : "10px 7px"};` +
    `color:${rearTextColor};font-family:${FONT_BODY};font-size:${compact ? 6.2 : 7.0}px;line-height:1.4;letter-spacing:0">` +
    khmerNutriTableHtml({
      title: rearTableTitle,
      rows: compact ? nutrition.slice(0, 3) : nutrition,
      fg: rearTextColor,
      borderColor: rDivider,
      bg: darkRear ? "rgba(0,0,0,0.22)" : "rgba(255,252,242,0.55)",
      compact: true,
    }) +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:${compact ? 3 : 4}px;width:100%;flex-shrink:0">` +
    lotStampHtml({
      lot,
      exp: compact ? "" : exp,
      color: rearTextColor,
      bg: darkRear ? "rgba(0,0,0,0.25)" : "rgba(232,224,204,0.68)",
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
    `<div style="position:relative;width:${width}px;height:${height}px;display:flex;overflow:hidden;background:${photoBg}">` +
    // Top & bottom continuous trim bands spanning full 360° circumference
    (bandH > 0
      ? `<div style="position:absolute;left:0;right:0;top:0;height:${bandH}px;background:${stripeColor};border-bottom:1.2px solid ${accentColor};z-index:5;pointer-events:none"></div>` +
        `<div style="position:absolute;left:0;right:0;bottom:0;height:${bandH}px;background:${stripeColor};border-top:1.2px solid ${accentColor};z-index:5;pointer-events:none"></div>`
      : "") +
    // Left rear-wrap panel
    `<div style="position:relative;width:${sideW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;` +
    `background:${rearBgColor};border-right:1.2px solid ${accentColor};z-index:2">${leftPanel}</div>` +
    // Center REAL Cambodian product packshot front face
    `<div style="position:relative;width:${frontW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;` +
    `background:${photoBg};display:flex;flex-direction:column;overflow:hidden;z-index:3">` +
    photoHeaderHtml +
    `<div style="flex:1;position:relative;overflow:hidden;padding:${photoPad}px;display:flex;align-items:center;justify-content:center">` +
    `<img src="${photoUri}" alt="" style="width:100%;height:100%;display:block;object-fit:${photoFit}"/>` +
    `</div>` +
    photoFooterHtml +
    `</div>` +
    // Right rear-wrap panel
    `<div style="position:relative;width:${rightW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;` +
    `background:${rearBgColor};border-left:1.2px solid ${accentColor};z-index:2">${rightPanel}</div>` +
    `</div>`
  );
}

// ============================================================================
// CUSTOM ENGRAVED SVG EMBLEMS (For heritage non-packshot slots)
// ============================================================================

/** Engraved fountain-pen nib & inkwell crest for Angkor Ink 202. */
function fountainNibCrestSvg(color = "#183052", accent = "#8a1e18") {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46" viewBox="0 0 64 64" style="display:block;flex-shrink:0">` +
    `<circle cx="32" cy="32" r="29" fill="none" stroke="${color}" stroke-width="1.3"/>` +
    `<circle cx="32" cy="32" r="25" fill="none" stroke="${accent}" stroke-width="0.7" stroke-dasharray="2.5 2"/>` +
    `<path d="M32 9 L42 29 L38 49 H26 L22 29 Z" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<line x1="32" y1="10" x2="32" y2="33" stroke="${color}" stroke-width="1.2"/>` +
    `<circle cx="32" cy="34" r="3.2" fill="${accent}"/>` +
    `<rect x="24" y="49" width="16" height="4.5" rx="1" fill="${color}"/>` +
    `</svg>`
  );
}

/** Traditional carved Khmer Bayon geometric crest for Bayon eraser & razor blades. */
function bayonCrestSvg(color = "#d4d6d8", accent = "#9c201a", size = 34) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" style="display:block;flex-shrink:0">` +
    `<polygon points="24,3 44,24 24,45 4,24" fill="none" stroke="${color}" stroke-width="1.3"/>` +
    `<polygon points="24,8 39,24 24,40 9,24" fill="${accent}" fill-opacity="0.22" stroke="${color}" stroke-width="0.75"/>` +
    `<path d="M24 11 L28 19 L31 33 H17 L20 19 Z" fill="${color}" fill-opacity="0.9"/>` +
    `<path d="M15 20 L17 24 L17 33 H12.5 L13.5 24 Z M33 20 L34.5 24 L35.5 33 H31 L31 24 Z" fill="${color}" fill-opacity="0.72"/>` +
    `<rect x="12" y="34" width="24" height="2.4" fill="${color}"/>` +
    `</svg>`
  );
}

/** Woodblock engraved royal Cambodian ceremonial elephant for Angkor Safety Matches. */
function khmerElephantWoodcutSvg() {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="168" height="114" viewBox="0 0 210 142" style="display:block;flex-shrink:0">` +
    `<ellipse cx="105" cy="72" rx="96" ry="62" fill="#9e241b" stroke="#1d1915" stroke-width="2.2"/>` +
    `<ellipse cx="105" cy="72" rx="88" ry="54" fill="none" stroke="#e4bc48" stroke-width="1.1" stroke-dasharray="4 2.5"/>` +
    `<g stroke="#e4bc48" stroke-width="0.9" opacity="0.42">` +
    `<line x1="105" y1="16" x2="105" y2="128"/>` +
    `<line x1="36" y1="72" x2="174" y2="72"/>` +
    `<line x1="52" y1="32" x2="158" y2="112"/>` +
    `<line x1="158" y1="32" x2="52" y2="112"/>` +
    `</g>` +
    `<g fill="#1d1915" stroke="#e6c462" stroke-width="1.1" stroke-linejoin="round">` +
    `<path d="M72 48 C84 36, 124 36, 140 50 C152 60, 155 76, 151 94 L149 114 H136 L134 92 L120 93 L118 114 H106 L104 91 L87 91 L85 114 H72 L70 86 C62 84, 54 78, 49 71 C45 77, 46 89, 53 96 C46 98, 37 91, 36 80 C35 67, 44 52, 56 46 C61 44, 67 45, 72 48 Z"/>` +
    `<path d="M150 67 C159 71, 163 82, 160 94" fill="none" stroke="#1d1915" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M62 51 C56 58, 56 71, 64 76 C71 75, 74 64, 71 54 Z" fill="#2c251f"/>` +
    `<path d="M47 73 C40 76, 32 76, 26 71 C31 71, 39 70, 45 67 Z" fill="#ece0be" stroke="#1d1915" stroke-width="0.9"/>` +
    `<path d="M84 42 H126 L130 62 H80 Z" fill="#d8ab3a" stroke="#1d1915" stroke-width="1.2"/>` +
    `<path d="M88 46 H122 V57 H88 Z" fill="#9e241b" stroke="#e8c86a" stroke-width="0.8"/>` +
    `<path d="M97 42 L105 26 L113 42 Z" fill="#e4bc48" stroke="#1d1915" stroke-width="1"/>` +
    `</g>` +
    `<ellipse cx="105" cy="116" rx="64" ry="4" fill="#1d1915" opacity="0.55"/>` +
    `</svg>`
  );
}

/** Clinical PPM Pharma medical cross + shield emblem (for Rasmei newspaper Kinal ad). */
function ppmMedicalShieldSvg(primary = "#18603a", crossColor = "#98201a", size = 50) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 60 60" style="display:block;flex-shrink:0">` +
    `<path d="M30 4 L52 12 V30 C52 43 42 52 30 56 C18 52 8 43 8 30 V12 Z" fill="#ece7d8" stroke="${primary}" stroke-width="2.2"/>` +
    `<path d="M30 8 L48 15 V30 C48 40 40 48 30 51.5 C20 48 12 40 12 30 V15 Z" fill="none" stroke="${primary}" stroke-width="0.85" stroke-opacity="0.72"/>` +
    `<rect x="25.5" y="16" width="9" height="26" rx="1.2" fill="${crossColor}"/>` +
    `<rect x="17" y="24.5" width="26" height="9" rx="1.2" fill="${crossColor}"/>` +
    `<circle cx="30" cy="29" r="3" fill="#ece7d8"/>` +
    `</svg>`
  );
}

/** Double-edge stainless steel razor blade technical illustration for Bayon Blades. */
function doubleEdgeBladeSvg() {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="194" height="92" viewBox="0 0 210 100" style="display:block;flex-shrink:0">` +
    `<defs>` +
    `<linearGradient id="stBlade" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#dedfd9"/><stop offset="45%" stop-color="#a8adb2"/><stop offset="55%" stop-color="#d4d7d9"/><stop offset="100%" stop-color="#7f868d"/>` +
    `</linearGradient>` +
    `</defs>` +
    `<path d="M16 14 H194 V26 H186 V34 H194 V66 H186 V74 H194 V86 H16 V74 H24 V66 H16 V34 H24 V26 H16 Z" fill="url(#stBlade)" stroke="#122038" stroke-width="1.6"/>` +
    `<line x1="20" y1="22" x2="190" y2="22" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1"/>` +
    `<line x1="20" y1="78" x2="190" y2="78" stroke="#182438" stroke-opacity="0.45" stroke-width="1"/>` +
    `<path d="M46 46 H74 V42 H88 V46 H98 A8 8 0 1 1 112 46 H122 V42 H136 V46 H164 V54 H136 V58 H122 V54 H112 A8 8 0 1 1 98 54 H88 V58 H74 V54 H46 Z" fill="#18325c" stroke="#10203a" stroke-width="1.2"/>` +
    `</svg>`
  );
}

/** Crisp tooth & mint sparkle crest for Khmer Smile Toothpaste. */
function toothMintSealSvg(size = 54) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" style="display:block;flex-shrink:0">` +
    `<circle cx="32" cy="32" r="28" fill="rgba(255,252,244,0.88)" stroke="#287a56" stroke-width="2"/>` +
    `<path d="M22 18 C16 18, 14 25, 16 33 C18 41, 21 51, 25 51 C28 51, 29 42, 32 42 C35 42, 36 51, 39 51 C43 51, 46 41, 48 33 C50 25, 48 18, 42 18 C38 18, 35 21, 32 21 C29 21, 26 18, 22 18 Z" fill="#f2eee4" stroke="#1c5c40" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<path d="M40 16 L43 11 L46 16 L51 19 L46 22 L43 27 L40 22 L35 19 Z" fill="#287a56"/>` +
    `</svg>`
  );
}

// ============================================================================
// REAL-PHOTO UPGRADED STUDIO PACKAGING BUILDERS (21 PRODUCTS)
// ============================================================================

/** 6. nescafe_label (512x384): REAL Mondulkiri Coffee front pouch label on espresso 360° sleeve. */
async function buildRealMondulkiriCoffeeHtml() {
  // Crop cleanly inside front flat face (avoiding left gusset) from MK crest + Khmer title down to cup
  const labelUri = await extractRealLabelDataUri(
    "mondulkiri_coffee.webp",
    { left: 256, top: 375, width: 584, height: 1410 },
    { outW: 308, outH: 344, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 384,
    frontFrac: 0.6,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#1e120c",
    rearBgColor: "#dfd3ba",
    rearTextColor: "#24160e",
    stripeColor: "#3a160c",
    accentColor: "#d4a438",
    brandKh: "កាហ្វេ មណ្ឌលគិរី",
    ingredientsKh: "គ្រាប់កាហ្វេរ៉ូប៊ូស្តាខ្ពង់រាបមណ្ឌលគិរី លីងធម្មជាតិ ១០០%។",
    directionsKh: "ឆុងកាហ្វេ ២ ស្លាបព្រាក្នុងទឹកក្ដៅ ១២០ ម.ល. ឬលាយទឹកដោះគោខាប់តាមចំណូលចិត្ត។",
    nutrition: [
      ["ថាមពល", "១៥ កាឡូរី"],
      ["ជាតិកាហ្វេអ៊ីន", "ធម្មជាតិ"],
      ["ទម្ងន់សុទ្ធ", "២០០ ក្រាម"],
    ],
    netWeightKh: "២០០ ក្រាម",
    originKh: "ផលិតនៅកម្ពុជា • មណ្ឌលគិរី",
    barcode: "8841016002002",
    lot: "98-02",
    exp: "02/2000",
    regNo: "MDK-106",
  });
}

/** 9. jasmine_tea_tin (512x512): REAL Confirel Kirum Herbal Tea front box face on gold/green tin sleeve. */
async function buildRealKirumTeaTinHtml() {
  // Tight crop on the real Kirum Herbal Tea center emblem & title with zero dark letterboxing
  const labelUri = await extractRealLabelDataUri(
    "confirel_kirum_tea.jpg",
    { left: 164, top: 274, width: 930, height: 472 },
    { outW: 300, outH: 152, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 512,
    frontFrac: 0.62,
    photoUri: labelUri,
    photoFit: "contain",
    photoBg: "#f5f4ef",
    photoPad: 8,
    rearBgColor: "#e6dec6",
    rearTextColor: "#1a2b1c",
    stripeColor: "#1c4a2c",
    accentColor: "#c89226",
    brandKh: "តែរុក្ខជាតិ គីរម្យ",
    ingredientsKh: "ស្លឹកគ្រៃធម្មជាតិ, ម្រេចកំពត និងស្លឹកតែគីរម្យសរីរាង្គ ១០០% ផលិតដោយកុងហ្វីរ៉ែល។",
    directionsKh: "ដាក់តែ ១ កញ្ចប់ក្នុងទឹកក្ដៅ ៩០°C ទុករយៈពេល ៣-៥ នាទីមុនពិសា។",
    nutrition: [
      ["សារធាតុសរីរាង្គ", "១០០%"],
      ["ស្ករ", "០ ក្រាម"],
      ["ទម្ងន់សុទ្ធ", "២០០ ក្រាម"],
    ],
    netWeightKh: "២០០ ក្រាម",
    originKh: "ផលិតនៅកម្ពុជា • កំពង់ស្ពឺ",
    barcode: "8841019002003",
    lot: "98-04",
    exp: "04/2000",
    regNo: "CFR-019",
    photoHeaderHtml:
      `<div style="background:linear-gradient(180deg,#c89226,#b07c1c);padding:12px 10px 10px;text-align:center;border-bottom:2px solid #1c4a2c">` +
      `<div style="font-family:${FONT_HERITAGE};font-size:26px;line-height:1.28;color:#172416">តែរុក្ខជាតិ គីរម្យ</div>` +
      `<div style="font-family:${FONT_BODY};font-size:10px;color:#f4ebd2;font-weight:700;line-height:1.35">កុងហ្វីរ៉ែល • តែធម្មជាតិកម្ពុជា • ORGANIC</div>` +
      `</div>`,
    photoFooterHtml:
      `<div style="background:#e9e4d2;padding:6px 12px;text-align:center;border-top:1px solid #c89226;font-family:${FONT_BODY};font-size:9px;color:#1c4a2c;line-height:1.4">` +
      `តែស្លឹកគ្រៃ និងម្រេចកំពតធម្មជាតិ • ជួយរំលាយអាហារ` +
      `</div>` +
      `<div style="background:#1c4a2c;padding:7px 10px;display:flex;align-items:center;justify-content:space-between;border-top:2px solid #c89226;color:#f0e6cc;font-family:${FONT_BODY};font-size:9px">` +
      `<span>ផលិតនៅកម្ពុជា • កំពង់ស្ពឺ</span><b style="color:#ebd078">២០០ ក្រាម</b>` +
      `</div>`,
  });
}

/** 11. dettol_label (512x480): REAL PPM Septyl front box label on clinical 360° bottle sleeve. */
async function buildRealSeptylLabelHtml() {
  // Exact front face of real PPM Septyl box stretched cleanly full-bleed (ZERO black bars!)
  const labelUri = await extractRealLabelDataUri(
    "ppm_septyl.webp",
    { left: 158, top: 102, width: 254, height: 630 },
    { outW: 286, outH: 416, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 480,
    frontFrac: 0.56,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#f2f1ed",
    photoPad: 0,
    rearBgColor: "#e4e2da",
    rearTextColor: "#1d2228",
    stripeColor: "#c8196e",
    accentColor: "#1480b8",
    brandKh: "សិបទីល • ភីភីអឹម",
    ingredientsKh:
      "ក្លរ៉ូអិចស៊ីឌីន ០.១ ក្រាម, ទឹកចម្រោះបរិសុទ្ធ, សារធាតុសម្លាប់មេរោគតាមស្តង់ដារ PPM។",
    directionsKh: "លាយទឹកស្អាតតាមការណែនាំសម្រាប់ខ្ពុរមាត់ ឬសម្លាប់មេរោគ។ ហាមលេប។",
    nutrition: [
      ["សារធាតុសកម្ម", "0.1g / 100mL"],
      ["ប្រើប្រាស់", "២-៣ ដង/ថ្ងៃ"],
      ["ចំណុះសុទ្ធ", "២០០ ម.ល."],
    ],
    netWeightKh: "២០០ ម.ល.",
    originKh: "ក្រុមហ៊ុនឱសថភ្នំពេញ PPM",
    barcode: "8841021002508",
    lot: "98-05",
    exp: "05/2001",
    regNo: "MH-0412",
    rearTableTitle: "កម្រិតប្រើប្រាស់",
    photoHeaderHtml: `<div style="background:#1480b8;padding:4px 8px;text-align:center;color:#f2f0e8;font-family:${FONT_BODY};font-size:9px;font-weight:700;line-height:1.35">ទឹកថ្នាំសម្លាប់មេរោគ សិបទីល • ភ្នំពេញ</div>`,
  });
}

/** 12. eagle_oil_label (512x480): REAL PPM Kinal Baume Cambodian balm front box face on 360° sleeve. */
async function buildRealKinalBalmLabelHtml() {
  // Exact flat front face of the real PPM KINAL BAUME box (natural unstretched proportion, zero tube cutout/top flap)
  const kinalBoxUri = await extractRealR2LabelDataUri(
    "ppm_kinal_balm.png",
    { left: 100, top: 477, width: 822, height: 238 },
    { outW: 318, outH: 132, fit: "fill", sharpen: 0.7 },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 480,
    frontFrac: 0.62,
    photoUri: kinalBoxUri,
    photoFit: "contain",
    photoBg: "#f4f2ea",
    photoPad: 0,
    rearBgColor: "#ebe6d8",
    rearTextColor: "#142e44",
    stripeColor: "#007cc0",
    accentColor: "#b42024",
    bandHeight: 16,
    brandKh: "ប្រេងកូឡា គីណាល់ • ភីភីអឹម",
    ingredientsKh:
      "កំផូរ, ម៉ង់តុលធម្មជាតិ, ប្រេងអឺកាលីបទុស និងសារធាតុបំបាត់ការឈឺចាប់ស្តង់ដារ PPM ភ្នំពេញ។",
    directionsKh:
      "លាប និងម៉ាស្សាស្រាលៗលើក ស្មា និងសាច់ដុំឈឺចុកចាប់ ២-៣ ដងក្នុងមួយថ្ងៃ។ ប្រើតែខាងក្រៅ។",
    nutrition: [
      ["សារធាតុសកម្ម", "កំផូរ + ម៉ង់តុល"],
      ["ប្រើប្រាស់", "២-៣ ដង/ថ្ងៃ"],
      ["ទម្ងន់សុទ្ធ", "៣០ ក្រាម"],
    ],
    netWeightKh: "៣០ ក្រាម",
    originKh: "ក្រុមហ៊ុនឱសថភ្នំពេញ PPM",
    barcode: "8841022000242",
    lot: "98-04",
    exp: "04/2001",
    regNo: "MH-022",
    rearTableTitle: "សារធាតុផ្សំ",
    photoHeaderHtml:
      `<div style="background:linear-gradient(180deg,#0084c6,#006fa8);padding:16px 10px 12px;text-align:center;border-bottom:4px solid #b42024">` +
      `<div style="font-family:${FONT_HERITAGE};font-size:25px;line-height:1.28;color:#f4f2ea">ប្រេងកូឡា គីណាល់</div>` +
      `<div style="font-family:${FONT_BODY};font-size:9.2px;color:#f7d458;font-weight:700;line-height:1.38">ក្រុមហ៊ុនឱសថភ្នំពេញ • P.P.M CAMBODIA</div>` +
      `<div style="margin-top:3px;font-family:${FONT_CONDENSED};font-size:10.5px;font-weight:700;letter-spacing:1.8px;color:#dceef8">PHARMA PRODUCT MANUFACTURING • EST. PHNOM PENH</div>` +
      `</div>`,
    photoFooterHtml:
      `<div style="background:linear-gradient(180deg,#f7c64b,#ecc03c);padding:14px 14px 12px;border-top:2.5px solid #007cc0;display:flex;flex-direction:column;gap:8px;color:#142e44">` +
      `<div style="font-family:${FONT_HERITAGE};font-size:15px;line-height:1.32;color:#9e1a1e;text-align:center">ក្រែមម៉ាស្សាបំបាត់ឈឺក និងស្មា</div>` +
      `<div style="font-family:${FONT_BODY};font-size:9.2px;line-height:1.48;text-align:center">បំបាត់ការឈឺចុកចាប់សាច់ដុំ តឹងក ឈឺស្មា ចុករោយសន្លាក់ និងរមួលក្រពើ • ប្រើតែខាងក្រៅប៉ុណ្ណោះ</div>` +
      `<div style="background:rgba(244,242,234,0.88);border:1px solid #007cc0;padding:7px 10px;display:flex;flex-direction:column;gap:3px;font-family:${FONT_BODY};font-size:8.6px;line-height:1.4;color:#142e44">` +
      `<div style="display:flex;justify-content:space-between"><b>សារធាតុសកម្ម៖</b><span>កំផូរ • ម៉ង់តុល • អឺកាលីបទុស</span></div>` +
      `<div style="display:flex;justify-content:space-between"><b>វិធីប្រើប្រាស់៖</b><span>លាបម៉ាស្សា ២-៣ ដង / ថ្ងៃ</span></div>` +
      `<div style="display:flex;justify-content:space-between"><b>ការណែនាំ៖</b><span style="color:#9e1a1e;font-weight:700">ហាមលេប • Usage externe</span></div>` +
      `</div>` +
      `<div style="display:flex;align-items:center;justify-content:space-between;font-family:${FONT_BODY};font-size:8.8px;font-weight:700;color:#005f94">` +
      `<span>Nuque &amp; Epaule • Crème de massage</span><span>30g</span>` +
      `</div>` +
      `</div>` +
      `<div style="background:#007cc0;padding:8px 12px;display:flex;align-items:center;justify-content:space-between;border-top:2px solid #b42024;color:#f4f2ea;font-family:${FONT_BODY};font-size:9.2px">` +
      `<span>ផលិតនៅកម្ពុជា • ភ្នំពេញ</span><b style="color:#f7d458">៣០ ក្រាម</b>` +
      `</div>`,
  });
}

/** 13. axe_oil_label (512x480): REAL PPM Kinal Alcool de Menthe 80% front panel on 360° sleeve. */
async function buildRealKinalMintOilHtml() {
  // Full-bleed front face of real KINAL 80% Alcool de Menthe (ZERO black pillarbox bars!)
  const labelUri = await extractRealLabelDataUri(
    "kinal_mint_alcohol.jpg",
    { left: 178, top: 68, width: 156, height: 382 },
    { outW: 286, outH: 410, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 480,
    frontFrac: 0.56,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#0a74b6",
    photoPad: 0,
    rearBgColor: "#e6e8df",
    rearTextColor: "#162d42",
    stripeColor: "#0a68a4",
    accentColor: "#e8d238",
    brandKh: "ប្រេងខ្យល់ គីណាល់",
    ingredientsKh: "អាល់កុលជីអង្កាម ៨០% វ៉ុល, ម៉ង់តុលធម្មជាតិ, ប្រេងជីអង្កាមបរិសុទ្ធ PPM។",
    directionsKh: "ហិត ឬលាបស្រាលៗពេលវិលមុខ ឈឺក្បាល ក្អួតចង្អោរ និងតឹងច្រមុះ។",
    nutrition: [
      ["អាល់កុលជីអង្កាម", "៨០% vol."],
      ["ម៉ង់តុល", "ធម្មជាតិ"],
      ["ចំណុះសុទ្ធ", "៦០ ម.ល."],
    ],
    netWeightKh: "៦០ ម.ល.",
    originKh: "ក្រុមហ៊ុនឱសថភ្នំពេញ PPM",
    barcode: "8841023000287",
    lot: "98-03",
    exp: "03/2001",
    regNo: "MH-023",
    rearTableTitle: "សារធាតុសកម្ម",
    photoHeaderHtml: `<div style="background:#08578c;padding:4px 8px;text-align:center;color:#f4ea8a;font-family:${FONT_HERITAGE};font-size:13px;line-height:1.3;border-bottom:1px solid #e8d238">ប្រេងខ្យល់ គីណាល់ • ភីភីអឹម</div>`,
  });
}

/** 14. tiger_balm_label (512x256): REAL Naga Balm Original Khmer bottle label on hexagonal jar sleeve. */
async function buildRealNagaBalmHtml() {
  // Crop the full front orange bottle label (showing Naga head + vertical Khmer ប្រេងខ្យល់ + naga balm)
  const bottleLabelUri = await extractRealLabelDataUri(
    "naga_balm_original.webp",
    { left: 66, top: 774, width: 376, height: 632 },
    { outW: 162, outH: 230, fit: "fill" },
  );
  // Crop clean white front face of Naga Balm box (x=518..960 strictly right of bottle edge — zero sliver!)
  const boxFaceUri = await extractRealLabelDataUri(
    "naga_balm_original.webp",
    { left: 518, top: 136, width: 444, height: 1120 },
    { outW: 156, outH: 230, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 256,
    frontFrac: 0.62,
    photoUri: bottleLabelUri,
    photoFit: "fill",
    photoBg: "#c8521a",
    rearBgColor: "#1c1612",
    rearTextColor: "#ece2c8",
    stripeColor: "#1c1612",
    accentColor: "#dfb54c",
    brandKh: "ប្រេងកូឡា ណាហ្គាបាម",
    ingredientsKh: "កំផូរ ១១%, ម៉ង់តុល ១០%, ប្រេងស្លឹកគ្រៃ, ប្រេងក្លាំពូ, ក្រមួនឃ្មុំធម្មជាតិ។",
    directionsKh: "លាប និងម៉ាស្សាស្រាលៗលើសាច់ដុំ និងសន្លាក់ ៣-៤ ដងក្នុងមួយថ្ងៃ។",
    nutrition: [
      ["កំផូរ", "១១%"],
      ["ម៉ង់តុល", "១០%"],
      ["ទម្ងន់សុទ្ធ", "៣០ ម.ល."],
    ],
    netWeightKh: "៣០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841024000208",
    lot: "98-05",
    exp: "05/2001",
    regNo: "NB-024",
    rearTableTitle: "សារធាតុផ្សំ",
    photoHeaderHtml:
      `<div style="position:absolute;inset:10px 0;display:flex;z-index:4">` +
      `<div style="width:162px;height:100%;overflow:hidden">` +
      `<img src="${bottleLabelUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
      `</div>` +
      `<div style="flex:1;height:100%;overflow:hidden;border-left:1.5px solid #dfb54c">` +
      `<img src="${boxFaceUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
      `</div>` +
      `</div>` +
      `<div style="position:absolute;left:0;right:0;bottom:10px;background:rgba(28,22,18,0.86);padding:3px 6px;text-align:center;border-top:1px solid #dfb54c;z-index:5">` +
      `<span style="font-family:${FONT_DISPLAY};font-size:15px;color:#f2d884;line-height:1.2">ប្រេងកូឡា ណាហ្គាបាម • NAGA BALM</span>` +
      `</div>`,
  });
}

/** 17. imperial_leather (512x320): REAL Bodia Soap & Herbs Jasmine kraft wrapper + Khmer strip & 884 barcode. */
async function buildRealBodiaSoapWrapperHtml() {
  const soapUri = await extractRealLabelDataUri(
    "bodia_soap.webp",
    { left: 26, top: 102, width: 386, height: 242 },
    { outW: 416, outH: 262, fit: "fill" },
  );
  return (
    `<div style="position:relative;width:512px;height:320px;overflow:hidden;display:flex;background:#b08c68">` +
    // Left folded kraft wrapper end-tuck
    `<div style="width:46px;height:320px;background:linear-gradient(90deg,#92704e,#b08c68 72%,#7c5d40);border-right:1.5px solid #2b231b;display:flex;align-items:center;justify-content:center">` +
    `<span style="transform:rotate(-90deg);white-space:nowrap;font-family:${FONT_CONDENSED};font-size:12px;font-weight:700;letter-spacing:2px;color:#221b14">BODIA APOTHECARY</span>` +
    `</div>` +
    // Center REAL Bodia kraft jasmine soap front face + crisp Khmer origin/barcode band
    `<div style="flex:1;height:320px;display:flex;flex-direction:column;justify-content:space-between;background:#ac8864;padding:8px 10px 7px">` +
    `<div style="flex:1;overflow:hidden;border:1.5px solid #2b231b;box-shadow:0 2px 6px rgba(20,14,8,0.28)">` +
    `<img src="${soapUri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>` +
    `</div>` +
    `<div style="margin-top:6px;padding:4px 8px;background:#596b4d;border:1.2px solid #241e18;display:flex;align-items:center;justify-content:space-between;gap:8px">` +
    `<div style="font-family:${FONT_BODY};color:#efe7d2;line-height:1.35">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:13px;color:#f4ebd4">សាប៊ូដុំផ្កាម្លិះ បូឌា • កម្ពុជា</div>` +
    `<div style="font-size:8.2px;opacity:0.9">សាប៊ូរុក្ខជាតិធម្មជាតិ ១០០% • ផលិតនៅកម្ពុជា • ភ្នំពេញ</div>` +
    `</div>` +
    ean13Svg("8841027001008", {
      width: 82,
      height: 28,
      fg: "#181410",
      bg: "#ebe4d2",
      border: true,
    }) +
    `</div>` +
    `</div>` +
    // Right folded kraft wrapper end-tuck
    `<div style="width:46px;height:320px;background:linear-gradient(270deg,#92704e,#b08c68 72%,#7c5d40);border-left:1.5px solid #2b231b;display:flex;align-items:center;justify-content:center">` +
    `<span style="transform:rotate(90deg);white-space:nowrap;font-family:${FONT_BODY};font-size:9px;color:#221b14">១០០ ក្រាម • ភ្នំពេញ</span>` +
    `</div>` +
    `</div>`
  );
}

/** 21. sunsilk_shampoo (512x512): REAL Bodia Aloe Vera & Rice Cambodian shampoo bottle label on 360° sleeve. */
async function buildRealBodiaShampooHtml() {
  // Tight flat crop of the real Bodia Natural Shampoo bottle front (with authentic Khmer សាប៊ូកក់សក់ strip, zero rim)
  const labelUri = await extractRealR2LabelDataUri(
    "bodia_shampoo.jpg",
    { left: 396, top: 420, width: 274, height: 438 },
    { outW: 298, outH: 480, fit: "fill", sharpen: 0.7 },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 512,
    frontFrac: 0.58,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#3d2216",
    rearBgColor: "#e4dcc8",
    rearTextColor: "#28180e",
    stripeColor: "#2e1910",
    accentColor: "#9eb07e",
    bandHeight: 16,
    brandKh: "សាប៊ូកក់សក់ បូឌា",
    ingredientsKh:
      "ចម្រាញ់ពីបន្ទាលកន្ទុយក្រពើ, ទឹកអង្ករផ្កាម្លិះខ្មែរ, ប្រេងដូងធម្មជាតិ និងវីតាមីន E ៩៨%។",
    directionsKh:
      "លាបលើសក់សើម ម៉ាស្សាថ្នមៗឱ្យកើតពពុះ រួចលាងសម្អាតដោយទឹកស្អាត។ ល្អសម្រាប់សក់ធម្មតា។",
    nutrition: [
      ["សារធាតុធម្មជាតិ", "៩៨%"],
      ["ប្រភេទសក់", "សក់ធម្មតា"],
      ["ចំណុះសុទ្ធ", "៤០០ ម.ល."],
    ],
    netWeightKh: "៤០០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841031003504",
    lot: "98-05",
    exp: "05/2001",
    regNo: "BD-031",
    rearTableTitle: "គុណភាពធម្មជាតិ",
  });
}

/** 23. kampot_fish_sauce (512x440): REAL Leang Leng Premium Khmer Fish Sauce label on 360° sleeve. */
async function buildRealKampotFishSauceHtml() {
  const labelUri = await extractRealLabelDataUri(
    "leangleng_fish_sauce.png",
    { left: 6, top: 672, width: 288, height: 334 },
    { outW: 300, outH: 396, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 440,
    frontFrac: 0.58,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#d6a914",
    rearBgColor: "#e8dfc6",
    rearTextColor: "#1d1a14",
    stripeColor: "#c81e24",
    accentColor: "#e0b422",
    brandKh: "ទឹកត្រី លាង ឡេង ព្រីមៀម",
    ingredientsKh: "ត្រីកញ្ចាញ់ច្រាស់ស្រស់ ៧៥%, អំបិលសមុទ្រធម្មជាតិ ២២%, ស្ករស ៣%។ ផ្អាប់ ១៨ ខែ។",
    directionsKh: "ប្រើសម្រាប់ជ្រលក់ ឬផ្សំរសជាតិសម្ល ឆា និងម្ហូបអាហារខ្មែរគ្រប់មុខ។",
    nutrition: [
      ["ថាមពល", "២៥ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "៣.៨ ក្រាម"],
      ["សូដ្យូម", "១,១២០ ម.ក្រ."],
      ["រយៈពេលផ្អាប់", "១៨ ខែ"],
    ],
    netWeightKh: "៧០០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841033007506",
    lot: "98-05",
    exp: "05/2000",
    regNo: "LL-033",
  });
}

/** 24. three_crabs_sauce (512x460): REAL Leang Leng Oyster Sauce Khmer label on 360° bottle sleeve. */
async function buildRealLeangLengOysterHtml() {
  const labelUri = await extractRealLabelDataUri(
    "leangleng_oyster_sauce.png",
    { left: 4, top: 626, width: 288, height: 374 },
    { outW: 300, outH: 416, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 460,
    frontFrac: 0.58,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#f2efe6",
    rearBgColor: "#ebe4d2",
    rearTextColor: "#221814",
    stripeColor: "#c41e1e",
    accentColor: "#d8b42c",
    brandKh: "ទឹកប្រេងខ្យង លាង ឡេង",
    ingredientsKh: "ទឹកចម្រាញ់ពីខ្យងសមុទ្រ ៣៥%, ទឹកស៊ីអ៊ីវធម្មជាតិ, ស្ករ, អំបិល, ម្សៅពោត។",
    directionsKh: "ប្រើសម្រាប់ឆាបន្លែ ប្រឡាក់សាច់ ឬបន្ថែមរសជាតិស៊ុបឱ្យកាន់តែឆ្ងាញ់។",
    nutrition: [
      ["ថាមពល", "៣០ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "១.៦ ក្រាម"],
      ["កាបូអ៊ីដ្រាត", "៥.៥ ក្រាម"],
      ["សូដ្យូម", "៧៨០ ម.ក្រ."],
    ],
    netWeightKh: "៧០០ ក្រាម",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841034007008",
    lot: "98-04",
    exp: "04/2000",
    regNo: "LL-034",
  });
}

/** 25. maggi_seasoning (512x320): REAL Leang Leng Soy Sauce Khmer label on 360° bottle sleeve. */
async function buildRealLeangLengSoyHtml() {
  const labelUri = await extractRealLabelDataUri(
    "leangleng_soy_sauce.png",
    { left: 20, top: 602, width: 262, height: 332 },
    { outW: 318, outH: 292, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 320,
    frontFrac: 0.62,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#d41e22",
    rearBgColor: "#ebe2ca",
    rearTextColor: "#221810",
    stripeColor: "#c81d22",
    accentColor: "#d8b62a",
    brandKh: "ទឹកស៊ីអ៊ីវ លាង ឡេង",
    ingredientsKh: "សណ្ដែកសៀងធម្មជាតិ ៦៥%, អំបិល, ស្ករត្នោត, ទឹកស្អាត។ គ្មាន 3-MCPD។",
    directionsKh: "ជ្រលក់ផ្ទាល់ ឬផ្សំរសជាតិសាច់អាំង គុយទាវ និងម្ហូបឆា។",
    nutrition: [
      ["ថាមពល", "២០ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "២.២ ក្រាម"],
      ["សូដ្យូម", "៩២០ ម.ក្រ."],
    ],
    netWeightKh: "៤៥០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841035007005",
    lot: "98-05",
    exp: "05/2000",
    regNo: "LL-035",
  });
}

/** 28. longevity_milk (512x384): REAL Kirisu Farm 100% Pure Milk Takeo label on 360° tin sleeve. */
async function buildRealKirisuMilkHtml() {
  // Include full top blue Kirisu Farm crest down to "Freshest Guaranteed" without clipping
  const labelUri = await extractRealLabelDataUri(
    "kirisu_milk_bottle.png",
    { left: 196, top: 266, width: 132, height: 184 },
    { outW: 318, outH: 316, fit: "fill" },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 384,
    frontFrac: 0.62,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#7ab5dc",
    rearBgColor: "#e4e2d6",
    rearTextColor: "#18304a",
    stripeColor: "#1a4e8c",
    accentColor: "#78b434",
    brandKh: "ទឹកដោះគោ គីរីស៊ូ តាកែវ",
    ingredientsKh: "ទឹកដោះគោស្រស់ ១០០% ពីកសិដ្ឋានគីរីស៊ូ ខេត្តតាកែវ ប្រទេសកម្ពុជា។",
    directionsKh: "ឆុងជាមួយកាហ្វេ តែ ទឹកក្ដៅ ឬពិសាផ្ទាល់ដើម្បីសុខភាពល្អ។",
    nutrition: [
      ["ថាមពល", "១៣០ កាឡូរី"],
      ["ប្រូតេអ៊ីន", "៣.២ ក្រាម"],
      ["កាល់ស្យូម", "១១០ ម.ក្រ."],
    ],
    netWeightKh: "៣៩០ ក្រាម",
    originKh: "ផលិតនៅកម្ពុជា • តាកែវ",
    barcode: "8841037003904",
    lot: "98-05",
    exp: "05/2000",
    regNo: "KR-390",
    photoFooterHtml:
      `<div style="background:#1a4e8c;padding:4px 10px;display:flex;align-items:center;justify-content:space-between;color:#f2ecd8;font-family:${FONT_BODY};font-size:9px">` +
      `<span>ទឹកដោះគោ គីរីស៊ូ • កសិដ្ឋានតាកែវ</span><b style="color:#f4d45a">៣៩០ ក្រាម</b>` +
      `</div>`,
  });
}

/** 29. haohao_noodles (512x400): REAL Mee Chiet Beef Stew 2026x2245 flat pouch with serrated foil crimps. */
async function buildRealMeeChietBeefHtml() {
  // Crop cleanly inside pouch interior (x=312..1708 avoids top-left/right dark bag cutouts!)
  const packUri = await extractRealLabelDataUri(
    "meechiet_beef.webp",
    { left: 312, top: 282, width: 1396, height: 1696 },
    { outW: 512, outH: 360, fit: "fill" },
  );
  const crimpBg =
    `repeating-linear-gradient(90deg, rgba(255,248,228,0.3) 0px, rgba(255,248,228,0.3) 2px, ` +
    `rgba(24,8,8,0.48) 2px, rgba(24,8,8,0.48) 4.5px, rgba(228,184,52,0.18) 4.5px, rgba(228,184,52,0.18) 6px)`;
  return (
    `<div style="position:relative;width:512px;height:400px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#240808">` +
    // Top serrated BOPP foil crimp
    `<div style="position:relative;height:20px;background:#1e0b0b;background-image:${crimpBg};border-bottom:1.5px solid #d8a830;z-index:5;flex-shrink:0">` +
    `<div style="position:absolute;right:14px;top:5px;width:8px;height:7px;background:rgba(12,4,4,0.75);clip-path:polygon(100% 0, 0 50%, 100% 100%)"></div>` +
    `</div>` +
    // Full-bleed REAL Mee Chiet Beef Stew flat packshot artwork (complete logo + bowl + badges)
    `<div style="flex:1;position:relative;overflow:hidden">` +
    `<img src="${packUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill"/>` +
    // Subtle pillow puff specular highlight & edge roll
    `<div style="position:absolute;inset:0;pointer-events:none;` +
    `background:linear-gradient(96deg, rgba(16,4,6,0.28) 0%, rgba(255,245,220,0.08) 22%, rgba(255,245,220,0.12) 46%, rgba(16,4,6,0.04) 76%, rgba(16,4,6,0.3) 100%)"></div>` +
    `</div>` +
    // Bottom serrated BOPP foil crimp
    `<div style="height:20px;background:#1e0b0b;background-image:${crimpBg};border-top:1.5px solid #d8a830;z-index:5;flex-shrink:0"></div>` +
    `</div>`
  );
}

/** 10. mosquito_coil_box (512x512): REAL Bodia Natural Mosquito Repellent label on apothecary box lid. */
async function buildRealBodiaMosquitoBoxHtml() {
  // Tight flat crop of real Bodia Natural Mosquito Repellent front label (below bottle shoulder highlight)
  const labelUri = await extractRealR2LabelDataUri(
    "bodia_mosquito.jpg",
    { left: 454, top: 506, width: 196, height: 362 },
    { outW: 274, outH: 484, fit: "fill", sharpen: 0.7 },
  );
  return (
    `<div style="position:relative;width:512px;height:512px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#2b1a10">` +
    // Top botanical forest-green box rim connecting harmoniously with #164b2e box sides
    `<div style="height:14px;background:linear-gradient(180deg,#16462b,#1e5a38);border-bottom:1.5px solid #d4982a;flex-shrink:0;z-index:4"></div>` +
    // Main split body: full-height REAL Bodia Mosquito Repellent packshot + matching Khmer apothecary spec panel
    `<div style="flex:1;display:flex;overflow:hidden;position:relative">` +
    `<div style="position:relative;width:280px;height:100%;overflow:hidden;background:#2b1a10">` +
    `<img src="${labelUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    `<div style="position:absolute;top:0;right:0;bottom:0;width:16px;background:linear-gradient(90deg,transparent,#25170e);pointer-events:none"></div>` +
    `</div>` +
    `<div style="flex:1;height:100%;padding:14px 14px 12px 12px;background:#25170e;border-left:1.2px solid rgba(212,152,42,0.58);display:flex;flex-direction:column;justify-content:space-between;color:#eee3ca;font-family:${FONT_BODY}">` +
    `<div style="display:flex;flex-direction:column;gap:7px">` +
    `<div style="border-bottom:1px solid rgba(212,152,42,0.55);padding-bottom:6px">` +
    `<div style="font-family:${FONT_CONDENSED};font-size:11px;font-weight:700;letter-spacing:1.8px;color:#d89c32">BODIA APOTHECARY • CAMBODIA</div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:19px;line-height:1.3;color:#f4e6c2;margin-top:2px">ធូបមូស និងថ្នាំការពារមូស បូឌា</div>` +
    `</div>` +
    `<div style="padding:5px 8px;background:#1a4b2f;border:1px solid #d4982a;font-size:9.5px;line-height:1.4;color:#f2ebd6;text-align:center;font-weight:700">ក្លិនស្លឹកគ្រៃធម្មជាតិ • គ្មាន DEET</div>` +
    `<div style="font-size:9px;line-height:1.5;color:#e4d9be">` +
    `<div><b style="color:#e4b44c">គ្រឿងផ្សំ៖</b> ប្រេងស្លឹកគ្រៃ, ម្រះព្រៅ, ស្លឹកត្របែក និងរុក្ខជាតិខ្មែរធម្មជាតិ។</div>` +
    `<div style="margin-top:5px"><b style="color:#e4b44c">វិធីប្រើប្រាស់៖</b> ដុតធូបមូស ១ ដើម ឆេះបាន ៨ ម៉ោង ផ្សែងតិច មិនឈួលភ្នែក។</div>` +
    `</div>` +
    khmerNutriTableHtml({
      title: "ព័ត៌មានផលិតផល",
      rows: [
        ["បរិមាណ", "១០ ដើម / ប្រអប់"],
        ["រយៈពេលឆេះ", "៨ ម៉ោង"],
        ["ប្រភព", "ផលិតនៅកម្ពុជា"],
      ],
      fg: "#efe4ca",
      borderColor: "rgba(212,152,42,0.4)",
      bg: "rgba(18,10,6,0.45)",
      compact: true,
    }) +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;border-top:0.8px solid rgba(212,152,42,0.45);padding-top:8px">` +
    `<div style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:6px">` +
    ministrySealSvg({ regNo: "BD-020", color: "#d89c32", size: 28 }) +
    lotStampHtml({
      lot: "98-05",
      exp: "05/2001",
      color: "#eee3ca",
      bg: "rgba(26,75,47,0.55)",
      compact: true,
    }) +
    `</div>` +
    ean13Svg("8841020000108", {
      width: 122,
      height: 40,
      fg: "#181410",
      bg: "#ebe4d2",
      border: true,
    }) +
    `<div style="font-size:8px;color:#d6cba8;text-align:center">ផលិតនៅកម្ពុជា • ភ្នំពេញ</div>` +
    `</div>` +
    `</div>` +
    `</div>` +
    // Bottom botanical forest-green rim
    `<div style="height:14px;background:linear-gradient(180deg,#1e5a38,#16462b);border-top:1.5px solid #d4982a;flex-shrink:0;z-index:4"></div>` +
    `</div>`
  );
}

/** 18. lux_soap (384x240): REAL Bodia Saponem Soap (Kaffir Lime & Spirulina) textured Khmer paper band. */
async function buildRealBodiaSaponemSoapHtml() {
  // Exact 1.60:1 crop strictly inside the olive fibrous paper band of real Bodia Saponem Soap (zero white rim or right crease)
  const bandUri = await extractRealR2LabelDataUri(
    "bodia_saponem_soap.jpg",
    { left: 290, top: 538, width: 492, height: 308 },
    { outW: 384, outH: 240, fit: "fill", sharpen: 0.7 },
  );
  return (
    `<div style="position:relative;width:384px;height:240px;overflow:hidden;background:#555d4e">` +
    `<img src="${bandUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    `</div>`
  );
}

/** 19. agnesia_powder (512x480): REAL Bodia Lemongrass Essential Oil cylindrical canister label on 360° sleeve. */
async function buildRealBodiaOilCanisterHtml() {
  // Tight flat-front crop of the real Bodia Lemongrass metal canister label (with Khmer ប្រេងក្រអូបធម្មជាតិ ស្លឹកគ្រៃ)
  const labelUri = await extractRealR2LabelDataUri(
    "bodia_oil.jpg",
    { left: 540, top: 498, width: 238, height: 394 },
    { outW: 298, outH: 448, fit: "fill", sharpen: 0.7 },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 480,
    frontFrac: 0.58,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#5e7538",
    rearBgColor: "#e6e2d2",
    rearTextColor: "#203018",
    stripeColor: "#3e5424",
    accentColor: "#b8c0aa",
    bandHeight: 16,
    brandKh: "ប្រេងក្រអូបធម្មជាតិ បូឌា",
    ingredientsKh: "ប្រេងស្លឹកគ្រៃធម្មជាតិ ១០០% ចម្រាញ់ដោយសហគមន៍តាតៃលើ ខេត្តកោះកុង ប្រទេសកម្ពុជា។",
    directionsKh: "ប្រើសម្រាប់លាប ម៉ាស្សា ឬបន្ទុំក្លិនក្រអូបស្រស់ស្រាយ និងការពារសត្វល្អិត។",
    nutrition: [
      ["សារធាតុធម្មជាតិ", "១០០%"],
      ["ប្រភព", "តាតៃលើ កោះកុង"],
      ["ទម្ងន់សុទ្ធ", "១០០ ក្រាម"],
    ],
    netWeightKh: "១០០ ក្រាម",
    originKh: "ផលិតនៅកម្ពុជា • កោះកុង",
    barcode: "8841029001002",
    lot: "98-05",
    exp: "05/2001",
    regNo: "BD-029",
    rearTableTitle: "គុណភាពធម្មជាតិ",
  });
}

/** 20. johnsons_powder (512x480): REAL Kambio Natural Khmer Body Wash flat front label on 360° sleeve. */
async function buildRealKambioCareHtml() {
  // Full-bleed flat crop strictly inside the peach-framed real Kambio Khmer personal care label (zero border seam)
  const labelUri = await extractRealR2LabelDataUri(
    "kambio_body_wash.jpg",
    { left: 263, top: 47, width: 190, height: 419 },
    { outW: 256, outH: 448, fit: "fill", sharpen: 0.7 },
  );
  return buildRealPhotoSleeveHtml({
    width: 512,
    height: 480,
    frontFrac: 0.5,
    photoUri: labelUri,
    photoFit: "fill",
    photoBg: "#ec8a56",
    photoPad: 0,
    rearBgColor: "#f0eae0",
    rearTextColor: "#422416",
    stripeColor: "#d96d38",
    accentColor: "#e6b868",
    bandHeight: 16,
    brandKh: "កាំប៊ីយ៉ូ • សាប៊ូដុសខ្លួន",
    ingredientsKh:
      "ចម្រាញ់ពីផ្លែស្វាយទុំធម្មជាតិខ្មែរ, ប្រេងដូង, គ្លីសេរីនរុក្ខជាតិ ទន់ភ្លន់សម្រាប់ស្បែក។",
    directionsKh: "ចាក់លើបាតដៃ ឬអេប៉ុងសើម ដុសលាងសម្អាតខ្លួនថ្នមៗ រួចលាងសម្អាតដោយទឹកស្អាត។",
    nutrition: [
      ["ក្លិនក្រអូប", "ស្វាយផ្អែម"],
      ["ប្រភេទស្បែក", "គ្រប់ប្រភេទស្បែក"],
      ["ចំណុះសុទ្ធ", "២៥០ ម.ល."],
    ],
    netWeightKh: "២៥០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    barcode: "8841030002005",
    lot: "98-04",
    exp: "04/2001",
    regNo: "KB-030",
    rearTableTitle: "គុណភាពធម្មជាតិ",
  });
}

/** 22. omo_detergent (384x512): REAL Eco Saart Khmer Laundry Detergent label on upright carton face. */
async function buildRealEcoSaartDetergentHtml() {
  // Tight edge-to-edge crop strictly inside the real crimson+gray Eco Saart Khmer detergent sticker (zero rim seam)
  const labelUri = await extractRealR2LabelDataUri(
    "ecosaart_detergent.png",
    { left: 203, top: 241, width: 191, height: 187 },
    { outW: 384, outH: 372, fit: "fill", sharpen: 0.85 },
  );
  return (
    `<div style="position:relative;width:384px;height:512px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#d8dade">` +
    // Top crimson Eco Saart header band matching exact #890125 label crimson
    `<div style="height:56px;padding:6px 14px;background:linear-gradient(180deg,#7a0420,#890125);border-bottom:2px solid #dcd4be;display:flex;align-items:center;justify-content:space-between;flex-shrink:0">` +
    `<div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:16px;line-height:1.28;color:#f4eee0">អេកូ ស្អាត • កម្ពុជា</div>` +
    `<div style="font-family:${FONT_CONDENSED};font-size:11px;font-weight:700;letter-spacing:1.8px;color:#e4c46a">ECO SAART • SENTEURS D'ANGKOR</div>` +
    `</div>` +
    `<span style="padding:3px 9px;background:#e4c46a;color:#2c0c12;font-family:${FONT_BODY};font-size:11px;font-weight:700;border-radius:2px">៨០០ ក្រាម</span>` +
    `</div>` +
    // Full-bleed edge-to-edge REAL Khmer Eco Saart Laundry Detergent front label
    `<div style="width:384px;height:372px;overflow:hidden;background:#890125;flex-shrink:0">` +
    `<img src="${labelUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    `</div>` +
    // Bottom matching light-gray Khmer usage, LOT & Cambodia 884 barcode strip
    `<div style="flex:1;padding:6px 14px 8px;background:#d8dade;border-top:1.5px solid #890125;display:flex;align-items:center;justify-content:space-between;gap:8px">` +
    `<div style="display:flex;flex-direction:column;gap:4px;font-family:${FONT_BODY};font-size:8.6px;color:#2a2422;line-height:1.38">` +
    `<div style="font-weight:700;color:#890125">បោកដៃ និងម៉ាស៊ីន • ក្លិនផ្កាម្លិះធម្មជាតិ</div>` +
    `<div style="display:flex;align-items:center;gap:6px">` +
    lotStampHtml({
      lot: "98-05",
      exp: "",
      color: "#2a2422",
      bg: "rgba(255,252,244,0.75)",
      compact: true,
    }) +
    `<span>ផលិតនៅកម្ពុជា • សៀមរាប</span>` +
    `</div>` +
    `</div>` +
    ean13Svg("8841032008001", {
      width: 108,
      height: 38,
      fg: "#181410",
      bg: "#f0ece2",
      border: true,
    }) +
    `</div>` +
    `</div>`
  );
}

/** 30. ajinomoto_msg (384x512): REAL Confirel Kirum Prahok Powder Khmer seasoning laminated pouch. */
async function buildRealKirumPrahokSeasoningHtml() {
  // Tight flat crop of real Confirel KIRUM ប្រហុកម្សៅ (Prahok Powder Strong), flood-cleaning top exterior jar glass to exact cocoa brown
  const rawCrop = await sharp(path.join(REAL_PACK_R2_DIR, "khmer_prahok_strong.png"))
    .extract({ left: 264, top: 366, width: 506, height: 454 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { data: px, info } = rawCrop;
  const cw = info.width;
  const ch = info.height;
  const maxCleanY = 58;
  const visited = new Uint8Array(cw * maxCleanY);
  const queue = [];
  const isJarGlass = (x, y) => {
    const i = (y * cw + x) * 3;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];
    const isCrestWhite = r >= 232 && g >= 232 && b >= 232;
    const isLabelBrown = r < 132 && g < 86 && b < 48;
    return !isCrestWhite && !isLabelBrown;
  };
  for (let x = 0; x < cw; x++) {
    if (isJarGlass(x, 0)) {
      visited[x] = 1;
      queue.push(x);
    }
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const idx = queue[qi];
    const x = idx % cw;
    const y = (idx - x) / cw;
    const pi = idx * 3;
    px[pi] = 94;
    px[pi + 1] = 53;
    px[pi + 2] = 15;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= cw || ny < 0 || ny >= maxCleanY) continue;
      const nIdx = ny * cw + nx;
      if (!visited[nIdx] && isJarGlass(nx, ny)) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
  }
  const cleanPng = await sharp(px, { raw: { width: cw, height: ch, channels: 3 } })
    .resize(384, 336, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.7 })
    .png()
    .toBuffer();
  const labelUri = `data:image/png;base64,${cleanPng.toString("base64")}`;

  const crimpBg =
    `repeating-linear-gradient(90deg, rgba(255,248,228,0.28) 0px, rgba(255,248,228,0.28) 2px, ` +
    `rgba(42,10,8,0.45) 2px, rgba(42,10,8,0.45) 4.5px)`;
  return (
    `<div style="position:relative;width:384px;height:512px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#5e350f">` +
    // Top serrated crimson-gold BOPP foil crimp
    `<div style="height:22px;background:#8e201a;background-image:${crimpBg};border-bottom:2px solid #d6a834;flex-shrink:0;z-index:5"></div>` +
    // Seamless matching cocoa-brown Confirel header flowing directly into the cleaned KIRUM two-fish crest
    `<div style="height:46px;padding:4px 14px;background:linear-gradient(180deg,#4c290a 0%,#5e350f 100%);display:flex;align-items:center;justify-content:space-between;flex-shrink:0">` +
    `<div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:14.5px;line-height:1.25;color:#f4e6c2">គ្រឿងទេសកុងហ្វីរ៉ែល</div>` +
    `<div style="font-family:${FONT_CONDENSED};font-size:10.5px;font-weight:700;letter-spacing:1.8px;color:#e6c052">CONFIREL • AUTHENTIC KHMER SEASONING</div>` +
    `</div>` +
    `<span style="padding:2px 8px;background:#8e201a;color:#f4e6c2;font-family:${FONT_BODY};font-size:10.5px;font-weight:700;border:1px solid #d6a834;border-radius:2px">៧០ ក្រាម</span>` +
    `</div>` +
    // Full-width REAL Kirum ប្រហុកម្សៅ (Prahok Powder) label face
    `<div style="position:relative;width:384px;height:336px;overflow:hidden;background:#5e350f;flex-shrink:0">` +
    `<img src="${labelUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    // Subtle foil pillow specular sheen across the pouch
    `<div style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(95deg,rgba(18,8,4,0.22) 0%,rgba(255,246,224,0.08) 25%,rgba(255,246,224,0.12) 48%,rgba(18,8,4,0.04) 76%,rgba(18,8,4,0.24) 100%)"></div>` +
    `</div>` +
    // Bottom seamless roasted-brown Khmer ingredients, LOT & Cambodia 884 barcode band
    `<div style="flex:1;padding:6px 14px 8px;background:#58310c;border-top:1.5px solid #d6a834;display:flex;align-items:center;justify-content:space-between;gap:8px">` +
    `<div style="display:flex;flex-direction:column;gap:4px;font-family:${FONT_BODY};font-size:8.2px;color:#f0e4c8;line-height:1.38">` +
    `<div><b style="color:#ebd072">គ្រឿងផ្សំ៖</b> ប្រហុកខ្មែរធម្មជាតិ ១០០%, អំបិល, គ្រឿងទេស</div>` +
    `<div style="display:flex;align-items:center;gap:6px">` +
    lotStampHtml({
      lot: "98-05",
      exp: "",
      color: "#f2e6cc",
      bg: "rgba(28,12,4,0.5)",
      compact: true,
    }) +
    `<span>ផលិតនៅកម្ពុជា • ភ្នំពេញ</span>` +
    `</div>` +
    `</div>` +
    ean13Svg("8841039002501", {
      width: 102,
      height: 36,
      fg: "#181410",
      bg: "#f0e8d6",
      border: true,
    }) +
    `</div>` +
    // Bottom serrated crimson-gold BOPP foil crimp
    `<div style="height:22px;background:#8e201a;background-image:${crimpBg};border-top:2px solid #d6a834;flex-shrink:0;z-index:5"></div>` +
    `</div>`
  );
}

/** 31. caltex_kerosene (512x512): REAL Kampuchea Tela Lubricant graphic framed onto weathered litho tin. */
async function buildRealTelaKeroseneHtml() {
  // Tight full-bleed crop of real Kampuchea Tela Lubricant graphic (TELA logo + ប្រេងរំអិលសម្រាប់រថយន្តប្រើម៉ាស៊ូត + Telnergy tins)
  const telaUri = await extractRealR2LabelDataUri(
    "tela_lubricant.jpg",
    { left: 6, top: 10, width: 708, height: 626 },
    { outW: 512, outH: 426, fit: "fill", sharpen: 0.65 },
  );
  return (
    `<div style="position:relative;width:512px;height:512px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#266e2c">` +
    // Top rolled galvanized steel tin seam
    `<div style="height:14px;background:linear-gradient(180deg,#524c44,#a69f92 40%,#342f2a 80%,#6c645a);border-bottom:1px solid rgba(12,8,4,0.65);z-index:6;flex-shrink:0"></div>` +
    // Full-bleed REAL Kampuchea Tela Lubricant lithographed tin face with subtle pressed-tin ribs
    `<div style="position:relative;width:512px;height:426px;overflow:hidden;flex-shrink:0">` +
    `<img src="${telaUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    `<div style="position:absolute;left:18px;right:18px;top:14px;height:5px;border-radius:3px;background:linear-gradient(180deg,rgba(255,250,224,0.22),rgba(12,18,8,0.26));pointer-events:none"></div>` +
    `<div style="position:absolute;left:18px;right:18px;bottom:14px;height:5px;border-radius:3px;background:linear-gradient(180deg,rgba(255,250,224,0.2),rgba(12,18,8,0.26));pointer-events:none"></div>` +
    `<div style="position:absolute;inset:0;box-shadow:inset 0 0 24px rgba(12,24,10,0.34);pointer-events:none"></div>` +
    `</div>` +
    // Bottom industrial Kampuchea Tela safety warning & Cambodia 884 barcode band
    `<div style="flex:1;padding:6px 16px;background:linear-gradient(180deg,#e0d8c4,#d2c8ae);border-top:3px solid #a42018;display:flex;align-items:center;justify-content:space-between;gap:10px">` +
    `<div style="font-family:${FONT_BODY};font-size:9px;line-height:1.38;color:#1a140e">` +
    `<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">` +
    `<span style="padding:1px 7px;background:#a42018;color:#f2e9d2;font-weight:700">ប្រយ័ត្ន៖ វត្ថុងាយឆេះ</span>` +
    `<span style="padding:1px 7px;background:#1d5e28;color:#f2e9d2;font-weight:700">៤ លីត្រ • 5W-30</span>` +
    `</div>` +
    `<div>ក្រុមហ៊ុនកម្ពុជាតេលា • រក្សាឱ្យឆ្ងាយពីភ្លើង • ផលិតនៅកម្ពុជា</div>` +
    `</div>` +
    ean13Svg("8841040004000", {
      width: 106,
      height: 36,
      fg: "#181410",
      bg: "#efe8d6",
      border: true,
    }) +
    `</div>` +
    // Bottom rolled galvanized steel tin seam
    `<div style="height:14px;background:linear-gradient(180deg,#342f2a,#9c9588 45%,#4b453e 85%,#221e1a);border-top:1px solid rgba(12,8,4,0.65);z-index:6;flex-shrink:0"></div>` +
    `</div>`
  );
}

/** 32. danisa_tin_lid (512x512): REAL Angkor Cookies packaging composited cleanly inside royal-navy/gold circular lid. */
async function buildRealAngkorCookiesLidHtml() {
  // Real straight-on Angkor Cookies medallion + burgundy kbach pattern (tightly inside, zero golden kraft side edges)
  const petitMedallionUri = await extractRealR2LabelDataUri(
    "angkor_cookies_petit.webp",
    { left: 120, top: 28, width: 109, height: 230 },
    { outW: 160, outH: 336, fit: "fill", sharpen: 0.75 },
  );
  // Real Angkor Cookies burgundy Khmer kbach diamond fabric strip for seamless circular flanking
  const kbachStripUri = await extractRealR2LabelDataUri(
    "angkor_cookies_petit.webp",
    { left: 122, top: 218, width: 106, height: 46 },
    { outW: 220, outH: 96, fit: "fill", sharpen: 0.5 },
  );
  // Real Angkor Wat temple-shaped butter cookies cropped strictly inside cookies (zero bowl rim or cloth)
  const realCookiesUri = await extractRealR2LabelDataUri(
    "angkor_cookies_box.webp",
    { left: 486, top: 308, width: 124, height: 134 },
    { outW: 180, outH: 180, fit: "fill", sharpen: 0.7 },
  );
  return (
    `<div style="position:relative;width:512px;height:512px;overflow:hidden;display:flex;align-items:center;justify-content:center;` +
    `background:radial-gradient(circle at 48% 44%, #223c78 0%, #182c58 62%, #0e1c3a 100%)">` +
    // Embossed circular royal-navy & gold cookie tin lid rims
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" style="position:absolute;inset:0;pointer-events:none;z-index:4">` +
    `<circle cx="256" cy="256" r="245" fill="none" stroke="rgba(255,248,225,0.26)" stroke-width="5"/>` +
    `<circle cx="256" cy="256" r="236" fill="none" stroke="rgba(6,10,22,0.55)" stroke-width="3.5"/>` +
    `<circle cx="256" cy="256" r="224" fill="none" stroke="#d8b24c" stroke-width="2.6"/>` +
    `<circle cx="256" cy="256" r="214" fill="none" stroke="#d8b24c" stroke-width="1.2" stroke-dasharray="5 4" stroke-opacity="0.82"/>` +
    `<circle cx="256" cy="256" r="202" fill="none" stroke="#d8b24c" stroke-width="2.6"/>` +
    `</svg>` +
    // Circular inner centerpiece filled with REAL Angkor Cookies kbach fabric, packaging front & Angkor-shaped cookies
    `<div style="position:relative;z-index:2;width:404px;height:404px;border-radius:50%;overflow:hidden;background:#5e2230;display:flex;flex-direction:column;align-items:center;justify-content:space-between">` +
    // Real Angkor Cookies burgundy kbach textile tiling the background cleanly
    `<div style="position:absolute;inset:0;background-image:url('${kbachStripUri}');background-size:150px 66px;opacity:0.42;pointer-events:none"></div>` +
    `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 48%, rgba(44,14,22,0.18) 0%, rgba(24,14,32,0.52) 100%);pointer-events:none"></div>` +
    // Top gold ribbon header comfortably inset inside the circular chord (zero clipped letters)
    `<div style="position:relative;z-index:3;width:100%;padding:34px 68px 8px;text-align:center;background:linear-gradient(180deg,rgba(24,44,88,0.94),rgba(24,44,88,0.72));border-bottom:1.5px solid #d8b24c">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:21px;line-height:1.22;color:#f2d87c;text-shadow:0 1.5px 4px rgba(10,16,32,0.75)">នំអង្គរ • ANGKOR COOKIES</div>` +
    `</div>` +
    // Center showcase: REAL Angkor Cookies flat packaging medallion + REAL Angkor Wat cookies side-by-side
    `<div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:center;gap:14px;padding:6px 24px">` +
    `<div style="width:120px;height:198px;border-radius:7px;overflow:hidden;border:2px solid #d8b24c;box-shadow:0 4px 14px rgba(12,6,10,0.55);flex-shrink:0">` +
    `<img src="${petitMedallionUri}" alt="" style="width:100%;height:100%;object-fit:fill;display:block"/>` +
    `</div>` +
    `<div style="width:172px;height:172px;border-radius:50%;overflow:hidden;border:2.2px solid #d8b24c;box-shadow:0 4px 14px rgba(12,6,10,0.55);flex-shrink:0">` +
    `<img src="${realCookiesUri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block"/>` +
    `</div>` +
    `</div>` +
    // Bottom royal-navy & gold Khmer origin band
    `<div style="position:relative;z-index:3;width:100%;padding:7px 64px 28px;text-align:center;background:linear-gradient(0deg,rgba(24,44,88,0.94),rgba(24,44,88,0.74));border-top:1.5px solid #d8b24c">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:12px;color:#f2e6c8;line-height:1.3">នំប៊ីស្គីប័រប្រណីត • សៀមរាប</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9.5px;color:#e6c462;font-weight:700;line-height:1.35">៤៥៤ ក្រាម • ផលិតនៅកម្ពុជា</div>` +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

// ============================================================================
// HERITAGE KHMER STUDIO PACKAGING BUILDERS (8 PRODUCTS WITHOUT DIRECT PACKSHOTS)
// ============================================================================

/** 1. hero_ink_label (512x384): Vintage Angkor 202 stationery ink bottle sleeve. */
function buildHeroInkHtml() {
  return buildSleeveHtml({
    width: 512,
    height: 384,
    frontFrac: 0.58,
    bgColor: "#dfd6be",
    bgColor2: "#eae2cc",
    rearBgColor: "#d9cfb5",
    accentColor: "#183052",
    stripeColor: "#183052",
    textColor: "#152642",
    rearTextColor: "#1c222c",
    brandKh: "ទឹកខ្មៅ អង្គរ ២០២",
    brandLatin: "ANGKOR FOUNTAIN INK NO. 202",
    subtitleKh: "ទឹកខ្មៅសរសេរខ្មៅ • មិនស្ទះប៊ិច",
    variantBadgeKh: "ពណ៌ខ្មៅពិសេស • ភ្នំពេញ",
    netWeightKh: "៦០ ម.ល.",
    originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    ingredientsKh: "ទឹកចម្រោះបរិសុទ្ធ, ពណ៌ទឹកខ្មៅរលោងមិនកក, សារធាតុការពារច្រែះប៊ិច។",
    directionsKh: "បិទគម្របឱ្យជិតក្រោយពេលប្រើប្រាស់។ ល្អសម្រាប់ប៊ិចដក់ និងប៊ិចទឹកខ្មៅ។",
    nutrition: [
      ["លេខម៉ូដែល", "អង្គរ ២០២"],
      ["ពណ៌ទឹកខ្មៅ", "ខ្មៅរលោង"],
      ["ចំណុះសុទ្ធ", "៦០ ម.ល."],
    ],
    barcode: "8841011002024",
    lot: "98-03",
    exp: "03/2002",
    regNo: "IND-202",
    borderStyle: "angkor",
    displayFont: FONT_HERITAGE,
    showAngkorCrest: false,
    frontExtraHtml:
      `<div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-top:4px">` +
      fountainNibCrestSvg("#183052", "#8a1e18") +
      `<div style="padding:4px 12px;border:1.5px solid #8a1e18;background:rgba(138,30,24,0.1);border-radius:999px;display:flex;flex-direction:column;align-items:center">` +
      `<span style="font-family:${FONT_DISPLAY};font-size:22px;line-height:1.1;color:#8a1e18">២០២</span>` +
      `<span style="font-family:${FONT_BODY};font-size:7px;color:#183052;line-height:1.2">គុណភាពខ្ពស់</span>` +
      `</div>` +
      angkorCrestSvg({ width: 56, height: 26, color: "#183052", opacity: 0.85 }) +
      `</div>`,
  });
}

/** 2. rooster_mug (512x320): Kampong Chhnang hand-painted glazed stoneware mug wrap. */
function buildRoosterMugHtml() {
  const roosterUri = motifDataUri("rooster_ceramic.png");
  return (
    `<div style="position:relative;width:512px;height:320px;overflow:hidden;` +
    `background:linear-gradient(180deg, #e1d9c5 0%, #ddd5c0 22%, #ddd5c0 78%, #d2c9b3 100%)">` +
    `<div style="position:absolute;left:0;right:0;top:12px;height:6px;background:linear-gradient(180deg,#821f18,#9a2920,#7a1d17);opacity:0.88"></div>` +
    `<div style="position:absolute;left:0;right:0;top:22px;height:1.6px;background:#92261e;opacity:0.6"></div>` +
    `<div style="position:absolute;left:0;right:0;bottom:14px;height:7px;background:linear-gradient(180deg,#1d4229,#265436,#193b24);opacity:0.8"></div>` +
    `<div style="position:absolute;left:0;right:0;bottom:25px;height:1.4px;background:#214a2e;opacity:0.5"></div>` +
    `<div style="position:absolute;left:104px;top:36px;width:304px;height:238px;` +
    `-webkit-mask-image:radial-gradient(ellipse 48% 48% at 50% 50%, #000 60%, rgba(0,0,0,0.45) 82%, transparent 99%);` +
    `mask-image:radial-gradient(ellipse 48% 48% at 50% 50%, #000 60%, rgba(0,0,0,0.45) 82%, transparent 99%)">` +
    `<img src="${roosterUri}" alt="" style="width:100%;height:100%;object-fit:cover;object-position:50% 48%"/>` +
    `</div>` +
    `<div style="position:absolute;left:12px;top:114px;width:82px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;opacity:0.76">` +
    `<div style="padding:3px 6px;border:1.1px solid #8a261f;border-radius:3px;color:#8a261f;font-family:${FONT_HERITAGE};font-size:10px;line-height:1.35">កំពង់ឆ្នាំង</div>` +
    `<div style="font-family:${FONT_BODY};font-size:7px;line-height:1.35;color:#2c4234">កែវមាន់គក<br/>សេរ៉ាមិចប្រពៃណីខ្មែរ</div>` +
    `</div>` +
    `<div style="position:absolute;right:12px;top:118px;width:82px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;opacity:0.74">` +
    `<div style="width:32px;height:32px;border-radius:50%;border:1px solid #214a2e;display:flex;align-items:center;justify-content:center;font-family:${FONT_HERITAGE};font-size:9px;color:#214a2e">ខ្មែរ</div>` +
    `<div style="font-family:${FONT_BODY};font-size:6.8px;line-height:1.35;color:#4a3d2f">ផលិតនៅកម្ពុជា</div>` +
    `</div>` +
    `</div>`
  );
}

/** 3. pelikan_eraser (384x144): Split two-tone dusty terracotta/slate-indigo Bayon rubber eraser. */
function buildPelikanEraserHtml() {
  return (
    `<div style="position:relative;width:384px;height:144px;overflow:hidden;display:flex;` +
    `background:linear-gradient(108deg, #b65846 0%, #ad4e3e 62%, #8e4437 64.6%, #394e70 65.4%, #3d5478 100%)">` +
    `<div style="position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 8px 12px rgba(255,235,215,0.14), inset 0 -10px 14px rgba(18,12,8,0.28), inset 8px 0 12px rgba(18,12,8,0.18), inset -8px 0 12px rgba(18,12,8,0.22)"></div>` +
    `<div style="position:absolute;left:244px;top:-20px;bottom:-20px;width:4px;transform:rotate(18deg);background:linear-gradient(90deg,rgba(20,12,10,0.34),rgba(245,235,220,0.22))"></div>` +
    `<div style="width:248px;height:100%;padding:17px 18px 12px;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2">` +
    `<div style="display:flex;align-items:center;gap:10px">` +
    bayonCrestSvg("#241b17", "#dcd2bc", 35) +
    `<div>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:21px;line-height:1.28;color:rgba(28,22,19,0.82);text-shadow:0 1px 0 rgba(235,210,190,0.28)">ជ័រលុប បាយ័ន</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9px;line-height:1.35;color:rgba(32,24,20,0.76)">ជ័រលុបខ្មៅដៃ និងទឹកខ្មៅ • ភ្នំពេញ</div>` +
    `</div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;border-top:0.8px solid rgba(30,22,18,0.32);padding-top:6px">` +
    `<span style="font-family:${FONT_HERITAGE};font-size:15px;color:rgba(28,22,19,0.84)">បាយ័ន ៤០</span>` +
    `<span style="font-family:${FONT_BODY};font-size:8.5px;color:rgba(32,24,20,0.74)">ផលិតនៅកម្ពុជា</span>` +
    `</div>` +
    `</div>` +
    `<div style="flex:1;height:100%;padding:16px 12px 16px 20px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;position:relative;z-index:2;text-align:center">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="34" viewBox="0 0 36 44" fill="none" stroke="rgba(228,226,218,0.78)" stroke-width="1.6">` +
    `<path d="M18 4 L27 22 L23 38 H13 L9 22 Z"/>` +
    `<line x1="18" y1="5" x2="18" y2="24"/><circle cx="18" cy="25" r="2.2" fill="rgba(228,226,218,0.78)"/>` +
    `</svg>` +
    `<div style="font-family:${FONT_BODY};font-size:10px;line-height:1.3;color:rgba(232,230,222,0.84)">លុបទឹកខ្មៅ</div>` +
    `<div style="font-family:${FONT_CONDENSED};font-size:12px;letter-spacing:1.4px;color:rgba(225,222,212,0.74)">BAYON 40</div>` +
    `</div>` +
    `</div>`
  );
}

/** 5. matchbox_label (512x340): Vintage ochre/soot/vermilion woodblock Angkor Safety Matches. */
function buildMatchboxHtml() {
  return (
    `<div style="position:relative;width:512px;height:340px;overflow:hidden;` +
    `background:radial-gradient(ellipse 92% 86% at 50% 48%, #e4bc48 0%, #d8ab3a 60%, #bf9028 100%);` +
    `padding:14px 16px;display:flex;flex-direction:column;justify-content:space-between">` +
    `<div style="position:absolute;inset:7px;border:3px solid #1d1915;pointer-events:none"></div>` +
    `<div style="position:absolute;inset:13px;border:1.5px solid #9e241b;pointer-events:none"></div>` +
    kbachBorderSvg({
      width: 512,
      height: 340,
      color: "#1d1915",
      accentColor: "#9e241b",
      style: "angkor",
      inset: 16,
      opacity: 0.85,
    }) +
    `<div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;background:#1d1915;padding:5px 14px;border-bottom:2px solid #9e241b">` +
    `<span style="font-family:${FONT_BODY};font-size:10px;color:#e6c462">៤៥ ដើម</span>` +
    `<span style="font-family:${FONT_DISPLAY};font-size:28px;line-height:1.25;color:#e8c456;letter-spacing:0">ឈើគូស អង្គរ</span>` +
    `<span style="font-family:${FONT_CONDENSED};font-size:12px;font-weight:700;letter-spacing:1.4px;color:#e6c462">SAFETY</span>` +
    `</div>` +
    `<div style="position:relative;z-index:2;flex:1;display:flex;align-items:center;justify-content:space-between;padding:4px 12px;gap:8px">` +
    `<div style="width:128px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px">` +
    `<div style="padding:5px 8px;border:1.3px solid #1d1915;background:rgba(158,36,27,0.12);border-radius:3px">` +
    angkorCrestSvg({ width: 84, height: 36, color: "#1d1915", opacity: 0.92 }) +
    `</div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:12px;line-height:1.38;color:#1d1915">ឈើគូសសុវត្ថិភាព</div>` +
    `<div style="font-family:${FONT_BODY};font-size:8.5px;line-height:1.35;color:#6c1912;font-weight:700">រោងចក្រភ្នំពេញ<br/>គុណភាពលេខ ១</div>` +
    `</div>` +
    khmerElephantWoodcutSvg() +
    `<div style="width:128px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px">` +
    `<div style="padding:3px 7px;background:#9e241b;color:#eee4ca;font-family:${FONT_BODY};font-size:9px;line-height:1.35;border:1px solid #1d1915">មិនងាយសើម</div>` +
    lotStampHtml({
      lot: "98-05",
      exp: "",
      color: "#1d1915",
      bg: "rgba(232,208,130,0.65)",
      compact: true,
    }) +
    ean13Svg("8841015000452", {
      width: 102,
      height: 36,
      fg: "#1d1915",
      bg: "#ebd79a",
      border: true,
    }) +
    `</div>` +
    `</div>` +
    `<div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;background:#9e241b;padding:4px 14px;border-top:1.5px solid #1d1915;color:#efe5cc;font-family:${FONT_BODY};font-size:10px;line-height:1.38">` +
    `<span>រោងចក្រឈើគូសភ្នំពេញ</span>` +
    `<span style="font-weight:700">ផលិតនៅកម្ពុជា • ភ្នំពេញ</span>` +
    `</div>` +
    `</div>`
  );
}

/** 15. colgate_tube (512x200): Horizontal Khmer Smile Toothpaste tube laminate print. */
function buildKhmerSmileTubeHtml() {
  const herbUri = motifDataUri("herbal_lemongrass.png");
  return (
    `<div style="position:relative;width:512px;height:200px;overflow:hidden;display:flex;background:#ebe6da">` +
    `<div style="position:relative;width:330px;height:200px;background:linear-gradient(155deg,#c22622 0%,#ad1f1c 62%,#861513 100%);` +
    `clip-path:polygon(0 0, 100% 0, 88% 100%, 0 100%);padding:14px 44px 14px 18px;display:flex;flex-direction:column;justify-content:space-between;z-index:2">` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">` +
    `<span style="padding:2px 8px;background:rgba(235,230,218,0.18);border:0.8px solid rgba(235,230,218,0.65);color:#f2ede0;font-family:${FONT_BODY};font-size:10px;line-height:1.35">រសជាតិជីអង្កាមធម្មជាតិ</span>` +
    `<span style="font-family:${FONT_CONDENSED};font-size:12px;font-weight:700;letter-spacing:1.2px;color:#f2d894;white-space:nowrap">KHMER SMILE</span>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;gap:2px">` +
    `<div style="font-family:${FONT_BODY};font-size:13px;color:#f2d894;line-height:1.3;font-weight:700">ថ្នាំដុសធ្មេញ</div>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:46px;line-height:1.15;color:#f4f0e4;text-shadow:0 2px 5px rgba(45,6,6,0.55)">ញញឹមខ្មែរ</div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;gap:10px;font-family:${FONT_BODY};font-size:10.5px;color:#f0e8d6;line-height:1.35">` +
    `<span>ការពារធ្មេញពុក និងអញ្ចាញធ្មេញ</span>` +
    `<span style="font-weight:700;color:#f2d894">• ១៥០ ក្រាម</span>` +
    `</div>` +
    `</div>` +
    `<div style="position:absolute;left:294px;top:-14px;bottom:-14px;width:16px;transform:skewX(-11deg);background:linear-gradient(180deg,#308e64,#226849);border-left:2px solid #ebe6da;z-index:3"></div>` +
    `<div style="flex:1;height:200px;padding:12px 12px 12px 8px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;background:linear-gradient(180deg,#f0ece0,#e2ddd0)">` +
    `<div style="display:flex;align-items:center;gap:6px">` +
    toothMintSealSvg(50) +
    `<div style="width:50px;height:50px;border-radius:50%;overflow:hidden;border:1.5px solid #287a56">` +
    `<img src="${herbUri}" alt="" style="width:100%;height:100%;object-fit:cover;object-position:62% 28%"/>` +
    `</div>` +
    `</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9px;line-height:1.55;color:#1b4d36;text-align:center;font-weight:700">ហ្វ្លុយអូរីដ + កាល់ស្យូម<br/>ខ្យល់ដង្ហើមស្រស់ថ្លា</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:2px">` +
    ean13Svg("8841025001509", {
      width: 108,
      height: 36,
      fg: "#181410",
      bg: "#f2eee2",
      border: true,
    }) +
    `<span style="font-family:${FONT_BODY};font-size:7.5px;color:#3c3832">ផលិតនៅកម្ពុជា • ភ្នំពេញ</span>` +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

/** 16. gillette_blades (512x340): Bayon Stainless Double-Edge Razor Blades tuck box. */
function buildBayonBladesHtml() {
  return (
    `<div style="position:relative;width:512px;height:340px;overflow:hidden;` +
    `background:linear-gradient(145deg,#214378 0%,#18325c 54%,#102240 100%);` +
    `padding:16px 20px;display:flex;flex-direction:column;justify-content:space-between">` +
    `<div style="position:absolute;left:-40px;right:-40px;top:116px;height:112px;transform:rotate(-7deg);` +
    `background:linear-gradient(180deg,#d8dbde,#b8bec4,#9aa2aa);border-top:3px solid #9c201a;border-bottom:3px solid #9c201a;opacity:0.94"></div>` +
    kbachBorderSvg({
      width: 512,
      height: 340,
      color: "#c6c9cc",
      accentColor: "#9c201a",
      style: "tin",
      inset: 8,
      opacity: 0.78,
    }) +
    `<div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between">` +
    `<div style="display:flex;align-items:center;gap:10px">` +
    bayonCrestSvg("#e0e2e4", "#9c201a", 42) +
    `<div>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:34px;line-height:1.2;color:#ece9de;text-shadow:0 2px 4px rgba(6,10,20,0.6)">កាំបិតកោរ បាយ័ន</div>` +
    `<div style="font-family:${FONT_CONDENSED};font-size:13px;font-weight:700;letter-spacing:2px;color:#c6c9cc">BAYON SUPER STAINLESS BLADES</div>` +
    `</div>` +
    `</div>` +
    `<div style="padding:4px 12px;background:#9c201a;color:#f0eae0;border:1px solid #d4d7da;font-family:${FONT_BODY};font-size:12px;font-weight:700;line-height:1.35">៥ សន្លឹក</div>` +
    `</div>` +
    `<div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:center;gap:18px;margin:4px 0">` +
    doubleEdgeBladeSvg() +
    `<div style="display:flex;flex-direction:column;gap:5px;max-width:210px">` +
    `<div style="padding:3px 10px;background:#18325c;color:#ece8dc;font-family:${FONT_HERITAGE};font-size:13px;line-height:1.38;border-left:3px solid #9c201a">ដែកអ៊ីណុកមុតស្រួច</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9.5px;line-height:1.4;color:#14243e;font-weight:700">កោររលោងស្អាត • ប្រើបានយូរ<br/>ប្រយ័ត្នមុតដៃ • រក្សាឱ្យឆ្ងាយពីកុមារ</div>` +
    `</div>` +
    `</div>` +
    `<div style="position:relative;z-index:3;display:flex;align-items:flex-end;justify-content:space-between;border-top:1px solid rgba(198,201,204,0.42);padding-top:8px">` +
    `<div style="display:flex;align-items:center;gap:8px">` +
    ministrySealSvg({ regNo: "BY-026", color: "#d4d7da", size: 30 }) +
    `<div style="font-family:${FONT_BODY};font-size:9.5px;line-height:1.38;color:#d6d8dc">ផលិតនៅកម្ពុជា • ភ្នំពេញ<br/><span style="font-family:Menlo,monospace;font-size:8.5px;opacity:0.8">LOT 98-04 • STAINLESS</span></div>` +
    `</div>` +
    ean13Svg("8841026000059", {
      width: 110,
      height: 40,
      fg: "#181410",
      bg: "#ebe6da",
      border: true,
    }) +
    `</div>` +
    `</div>`
  );
}

/** 26. ayam_sardines (512x280): Kroya Canned Sardines lithographed OVAL top tin lid. */
function buildKroyaSardinesLidHtml() {
  const sardineUri = motifDataUri("sardines_tomato.png");
  return (
    `<div style="position:relative;width:512px;height:280px;overflow:hidden;` +
    `background:radial-gradient(ellipse 84% 82% at 48% 50%, #b52420 0%, #9a1c1a 60%, #68100f 100%);` +
    `display:flex;align-items:center;justify-content:center">` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="280" viewBox="0 0 512 280" style="position:absolute;inset:0;pointer-events:none">` +
    `<ellipse cx="256" cy="140" rx="248" ry="132" fill="none" stroke="#1a5234" stroke-width="14"/>` +
    `<ellipse cx="256" cy="140" rx="236" ry="122" fill="none" stroke="#dfb84c" stroke-width="2.2"/>` +
    `<ellipse cx="256" cy="140" rx="226" ry="113" fill="none" stroke="rgba(255,248,220,0.32)" stroke-width="2"/>` +
    `<ellipse cx="256" cy="140" rx="222" ry="109" fill="none" stroke="rgba(22,6,4,0.44)" stroke-width="1.6"/>` +
    `</svg>` +
    `<div style="position:relative;z-index:2;width:392px;height:204px;padding:6px 34px 4px 0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center">` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:4px">` +
    `<div style="font-family:${FONT_CONDENSED};font-size:10.5px;font-weight:700;letter-spacing:2px;color:#dfb84c;line-height:1.1">KROYA CAMBODIA • EST. KAMPOT</div>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:28px;line-height:1.25;color:#f4e9cc;text-shadow:0 2px 5px rgba(24,4,4,0.68)">ត្រីខកំប៉ុង ក្រយា</div>` +
    `</div>` +
    `<div style="width:194px;height:86px;border-radius:50%;overflow:hidden;border:2px solid #dfb84c;box-shadow:0 3px 12px rgba(24,4,4,0.58)">` +
    `<img src="${sardineUri}" alt="" style="width:100%;height:100%;object-fit:cover;filter:contrast(1.06) saturate(0.95)"/>` +
    `</div>` +
    `<div style="display:flex;align-items:center;gap:8px;padding:2px 14px;background:#1a5234;border:1px solid #dfb84c;border-radius:999px;font-family:${FONT_BODY};font-size:10px;color:#f2e7ca;line-height:1.38">` +
    `<span>ត្រីខក្នុងទឹកប៉េងប៉ោះ</span>` +
    `<span style="font-weight:700;color:#dfb84c">• ១៥៥ ក្រាម • កំពត</span>` +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

/** 27. ayam_sardines_side (1024x256): Full 360° panoramic Kroya Sardines tin side sleeve. */
function buildKroyaSardinesSideHtml() {
  const sardineUri = motifDataUri("sardines_tomato.png");
  return (
    `<div style="position:relative;width:1024px;height:256px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:linear-gradient(180deg,#7c1412 0%,#9a1c1a 22%,#a8221e 50%,#941918 78%,#6e1110 100%)">` +
    `<div style="height:22px;background:linear-gradient(180deg,#123d26,#1a5234,#123d26);border-bottom:2px solid #dfb84c;flex-shrink:0;z-index:4"></div>` +
    `<div style="flex:1;display:flex;align-items:stretch;width:100%;position:relative;z-index:2">` +
    `<div style="width:256px;padding:12px 16px;display:flex;flex-direction:column;justify-content:space-between;border-right:1.2px solid rgba(223,184,76,0.55);background:rgba(46,8,8,0.22);color:#efe6ce;font-family:${FONT_BODY};font-size:9px;line-height:1.45">` +
    `<div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:12px;color:#dfb84c;border-bottom:0.8px solid rgba(223,184,76,0.5);padding-bottom:3px;margin-bottom:5px">ត្រីខកំប៉ុង ក្រយា • ផលិតនៅកម្ពុជា</div>` +
    `<div><b>គ្រឿងផ្សំ៖</b> ត្រីសាឌីនស្រស់ ៦០%, ទឹកប៉េងប៉ោះធម្មជាតិ ៣៥%, ប្រេងឆា, អំបិលសមុទ្រកំពត, ស្ករត្នោត, ម្រេចកំពត។</div>` +
    `<div style="margin-top:4px"><b>វិធីរក្សាទុក៖</b> រក្សាទុកនៅកន្លែងស្ងួត។ បើករួចគួរពិសាភ្លាម។</div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:0.7px solid rgba(223,184,76,0.42);padding-top:6px">` +
    ministrySealSvg({ regNo: "KR-155", color: "#dfb84c", size: 34 }) +
    lotStampHtml({
      lot: "98-05-KP",
      exp: "05/2000",
      color: "#f2e7ca",
      bg: "rgba(26,82,52,0.55)",
      compact: true,
    }) +
    `</div>` +
    `</div>` +
    `<div style="width:512px;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;position:relative">` +
    `<div style="width:126px;height:146px;border-radius:50%;overflow:hidden;border:2px solid #dfb84c;box-shadow:0 3px 12px rgba(20,4,4,0.55);flex-shrink:0">` +
    `<img src="${sardineUri}" alt="" style="width:100%;height:100%;object-fit:cover"/>` +
    `</div>` +
    `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4px">` +
    `<div style="display:flex;align-items:center;gap:6px">` +
    `<span style="padding:1px 7px;border:1px solid #dfb84c;border-radius:999px;background:#1a5234;color:#f2e7ca;font-family:${FONT_BODY};font-size:8.5px">គុណភាពលេខ ១</span>` +
    `<span style="font-family:${FONT_CONDENSED};font-size:12px;font-weight:700;letter-spacing:1.8px;color:#dfb84c">KROYA SARDINES</span>` +
    `</div>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:40px;line-height:1.18;color:#f4ebd2;text-shadow:0 2px 6px rgba(22,4,4,0.68)">ត្រីខកំប៉ុង ក្រយា</div>` +
    `<div style="padding:3px 12px;background:rgba(26,82,52,0.92);border:1px solid #dfb84c;border-radius:2px;font-family:${FONT_HERITAGE};font-size:12.5px;color:#f4e6b8;line-height:1.35">ត្រីខក្នុងទឹកប៉េងប៉ោះ</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9.5px;color:#f0e2bc;line-height:1.35">ទម្ងន់សុទ្ធ <b>១៥៥ ក្រាម</b> • ផលិតនៅកម្ពុជា • កំពត</div>` +
    `</div>` +
    `<div style="width:126px;height:146px;border-radius:50%;overflow:hidden;border:2px solid #dfb84c;box-shadow:0 3px 12px rgba(20,4,4,0.55);flex-shrink:0">` +
    `<img src="${sardineUri}" alt="" style="width:100%;height:100%;object-fit:cover;transform:scaleX(-1)"/>` +
    `</div>` +
    `</div>` +
    `<div style="width:256px;padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-left:1.2px solid rgba(223,184,76,0.55);background:rgba(46,8,8,0.22)">` +
    `<div style="width:132px;flex-shrink:0">` +
    khmerNutriTableHtml({
      title: "តារាងអាហារូបត្ថម្ភ",
      rows: [
        ["ថាមពល", "១៦០ កាឡូរី"],
        ["ប្រូតេអ៊ីន", "១៨.២ ក្រាម"],
        ["អូមេហ្គា ៣", "១.៨ ក្រាម"],
        ["កាល់ស្យូម", "២៤០ ម.ក្រ."],
        ["សូដ្យូម", "៣៦០ ម.ក្រ."],
      ],
      fg: "#1a140e",
      borderColor: "#1a140e",
      bg: "#e4be4a",
      compact: true,
    }) +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;flex:1">` +
    ean13Svg("8841036001552", {
      width: 96,
      height: 40,
      fg: "#181410",
      bg: "#ebe4d2",
      border: true,
    }) +
    `<div style="font-family:${FONT_BODY};font-size:8px;color:#f0e4c8;text-align:center;line-height:1.35">ផលិតនៅកម្ពុជា<br/>ខេត្តកំពត</div>` +
    `</div>` +
    `</div>` +
    `</div>` +
    `<div style="height:22px;background:linear-gradient(180deg,#123d26,#1a5234,#123d26);border-top:2px solid #dfb84c;flex-shrink:0;z-index:4"></div>` +
    `</div>`
  );
}

// ============================================================================
// RASMEI KAMPUCHEA NEWSPAPER EAR-ADS (REPLACING THAILAND BEGERSHIELD & ORIENT)
// ============================================================================

/** Left ear-ad (152x112): Vital Cambodian Bottled Water newsprint ad. */
function buildRasmeiLeftAdHtml() {
  return (
    `<div style="width:152px;height:112px;background:#eceae2;border:1.4px solid #1e4b82;padding:6px 7px;` +
    `display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;filter:contrast(0.94)">` +
    `<div style="background:#1a5096;color:#f0eee6;padding:3px 6px;display:flex;align-items:center;justify-content:space-between">` +
    `<span style="font-family:${FONT_DISPLAY};font-size:16px;line-height:1.2">ទឹកពិសាវីតាល់</span>` +
    `<span style="font-family:${FONT_CONDENSED};font-size:10px;font-weight:700;letter-spacing:1px">VITAL</span>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;padding:2px 0">` +
    `<div style="width:28px;height:46px;border-radius:6px 6px 3px 3px;background:linear-gradient(180deg,#1a5096 0%,#3a82c4 28%,#d8eaf6 32%,#2868ae 100%);border:1px solid #123664;flex-shrink:0"></div>` +
    `<div style="font-family:${FONT_BODY};font-size:8.4px;line-height:1.42;color:#183052">` +
    `<div style="font-weight:700;color:#1a5096">ទឹកពិសាគុណភាពខ្ពស់</div>` +
    `<div>បរិសុទ្ធ ១០០% • ស្តង់ដារជាតិ</div>` +
    `<div>មានលក់គ្រប់ទីផ្សារកម្ពុជា</div>` +
    `</div>` +
    `</div>` +
    `<div style="border-top:0.8px solid #1a5096;padding-top:2px;font-family:${FONT_BODY};font-size:7px;color:#2c3642;display:flex;justify-content:space-between">` +
    `<span>ភ្នំពេញ • កម្ពុជា</span><span>៥០០ ម.ល.</span>` +
    `</div>` +
    `</div>`
  );
}

/** Right ear-ad (149x112): PPM Pharma Kinal newsprint ad (replaces Thailand BegerShield!). */
function buildRasmeiRightAdHtml() {
  return (
    `<div style="width:149px;height:112px;background:#eceae2;border:1.4px solid #8e1e1a;padding:6px 7px;` +
    `display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;filter:contrast(0.94)">` +
    `<div style="background:#a21e1a;color:#f0ece2;padding:3px 6px;display:flex;align-items:center;justify-content:space-between">` +
    `<span style="font-family:${FONT_DISPLAY};font-size:16px;line-height:1.2">ឱសថ គីណាល់</span>` +
    `<span style="font-family:${FONT_CONDENSED};font-size:10px;font-weight:700;letter-spacing:1px">PPM</span>` +
    `</div>` +
    `<div style="display:flex;align-items:center;gap:6px">` +
    ppmMedicalShieldSvg("#18486e", "#a21e1a", 34) +
    `<div style="font-family:${FONT_BODY};font-size:8.2px;line-height:1.42;color:#1c222a">` +
    `<div style="font-weight:700;color:#8e1e1a">បំបាត់ឈឺក្បាល និងគ្រុនក្ដៅ</div>` +
    `<div>ប៉ារ៉ាសេតាម៉ុល ៥០០ ម.ក្រ.</div>` +
    `<div>ប្រសិទ្ធភាពរហ័សទាន់ចិត្ត</div>` +
    `</div>` +
    `</div>` +
    `<div style="border-top:0.8px solid #8e1e1a;padding-top:2px;font-family:${FONT_BODY};font-size:6.8px;color:#28323e;display:flex;justify-content:space-between">` +
    `<span>ក្រុមហ៊ុនឱសថភ្នំពេញ PPM</span><span>កម្ពុជា</span>` +
    `</div>` +
    `</div>`
  );
}

// ============================================================================
// REAL CAMBODIAN WALL POSTER AGING & STUDIO ATLAS PATCHERS
// ============================================================================

/**
 * Ages a REAL downloaded Cambodian brand poster (`art-source/textures/ep1/khmer-real/posters/`)
 * into a studio wall print with warm off-white paper mat, soft fold creases, pinned brass
 * tack holes, Poly Haven paper grain, and night-lamp highlight compression (`maxLum <= 220`).
 */
async function buildAgedRealPosterTile(posterFile, targetW, targetH, opts = {}) {
  const {
    borderPx = 16,
    seed = posterFile,
    wear = 0.44,
    showTacks = true,
    fit = "contain",
    matBg = { r: 214, g: 201, b: 175, alpha: 1 },
  } = opts;
  const srcPath = path.join(REAL_POSTER_DIR, posterFile);
  if (!existsSync(srcPath)) {
    throw new Error(`Missing real Cambodian poster: ${srcPath}`);
  }
  const innerW = Math.max(32, targetW - borderPx * 2);
  const innerH = Math.max(32, targetH - borderPx * 2);
  const resizedPoster = await sharp(srcPath)
    .resize(innerW, innerH, { fit, background: matBg, kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.6 })
    .png()
    .toBuffer();

  const tackSvg = showTacks
    ? [
        [Math.round(borderPx * 0.72), Math.round(borderPx * 0.72)],
        [targetW - Math.round(borderPx * 0.72), Math.round(borderPx * 0.72)],
        [Math.round(borderPx * 0.72), targetH - Math.round(borderPx * 0.72)],
        [targetW - Math.round(borderPx * 0.72), targetH - Math.round(borderPx * 0.72)],
      ]
        .map(
          ([cx, cy]) =>
            `<circle cx="${cx}" cy="${cy}" r="5.5" fill="#463728" fill-opacity="0.72"/>` +
            `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#9a825a" stroke="#221912" stroke-width="0.9"/>`,
        )
        .join("")
    : "";

  const frameOverlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${targetW}" height="${targetH}">` +
      `<rect x="0" y="0" width="${targetW}" height="${targetH}" fill="none" stroke="#362c22" stroke-opacity="0.45" stroke-width="4"/>` +
      `<rect x="${borderPx}" y="${borderPx}" width="${innerW}" height="${innerH}" fill="none" stroke="#2b2218" stroke-opacity="0.34" stroke-width="2"/>` +
      // Subtle vintage folded-poster cross crease shadow
      `<line x1="${borderPx}" y1="${Math.round(targetH / 2)}" x2="${targetW - borderPx}" y2="${Math.round(targetH / 2)}" stroke="#1e1710" stroke-opacity="0.16" stroke-width="3"/>` +
      `<line x1="${Math.round(targetW / 2)}" y1="${borderPx}" x2="${Math.round(targetW / 2)}" y2="${targetH - borderPx}" stroke="#1e1710" stroke-opacity="0.12" stroke-width="2.5"/>` +
      tackSvg +
      `</svg>`,
  );

  const mounted = await sharp({
    create: {
      width: targetW,
      height: targetH,
      channels: 4,
      background: matBg,
    },
  })
    .composite([
      { input: resizedPoster, left: borderPx, top: borderPx },
      { input: frameOverlay, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();

  const weathered = await finishPackagingTexture(mounted, {
    substrate: "matte_paper",
    wear,
    halftone: 0.026,
    desaturate: 0.18,
    warmShift: 0.18,
    maxWhite: 214,
    seed,
  });

  return sharp(weathered.data, {
    raw: { width: weathered.width, height: weathered.height, channels: 3 },
  })
    .png()
    .toBuffer();
}

/** Patches bottom-left POSTER90_8 in T_studio_print_nineties_l_BC.png -> studio_print_nineties_l.webp with REAL IZE Cola Khmer poster. */
async function buildCleanNinetiesPosterAtlas() {
  if (!existsSync(NINETIES_L_SRC)) {
    throw new Error(`Missing source atlas: ${NINETIES_L_SRC}`);
  }
  // Exact POSTER90_8 rect from studio_prints.json: [0, 760, 1008, 741] — fit: fill preserves full "WHAT THE FUN!" & Khmer headline cleanly
  const izeTile = await buildAgedRealPosterTile("poster_ize_cola.jpg", 1008, 741, {
    borderPx: 20,
    wear: 0.48,
    seed: "studio_nineties_ize_cola",
    showTacks: true,
    fit: "fill",
  });

  const patchedAtlas = await sharp(NINETIES_L_SRC)
    .composite([{ input: izeTile, left: 0, top: 760 }])
    .png()
    .toBuffer();

  const info = await writeWebp(NINETIES_L_OUT, patchedAtlas, { quality: 88, effort: 5 });
  return { id: "studio_print_nineties_l", ...info };
}

/**
 * Patches non-Khmer KULING [0, 0, 700, 977] (China resort) and SIAM1893 [708, 0, 640, 924]
 * (Kingdom of Siam map) in T_studio_print_colour_BC.png -> studio_print_colour.webp
 * using REAL portrait Cambodian brand posters while preserving all authentic archival Cambodian prints.
 */
async function buildCleanColourPosterAtlas() {
  if (!existsSync(COLOUR_SRC)) {
    throw new Error(`Missing source atlas: ${COLOUR_SRC}`);
  }
  const [leangLengTile, vitalTile] = await Promise.all([
    buildAgedRealPosterTile("poster_leangleng_sauce.jpg", 700, 977, {
      borderPx: 18,
      wear: 0.5,
      seed: "studio_colour_leangleng",
      showTacks: true,
      fit: "fill",
    }),
    buildAgedRealPosterTile("poster_vital_water_pride.jpg", 640, 924, {
      borderPx: 16,
      wear: 0.5,
      seed: "studio_colour_vital",
      showTacks: true,
      fit: "cover",
    }),
  ]);

  const patchedAtlas = await sharp(COLOUR_SRC)
    .composite([
      { input: leangLengTile, left: 0, top: 0 },
      { input: vitalTile, left: 708, top: 0 },
    ])
    .png()
    .toBuffer();

  const info = await writeWebp(COLOUR_OUT, patchedAtlas, { quality: 88, effort: 5 });
  return { id: "studio_print_colour", ...info };
}

/** Builds authentic Cambodian archival prints: Rasmei (patched zero-Thai), Koh Santepheap, Cambodia Post stamp. */
async function buildArchivalScans(auxMap) {
  const results = [];

  // 1. rasmei_newspaper (512x768) — seamlessly patch out Thailand BegerShield & Orient ear-ads
  const rasmeiRaw = await sharp(path.join(STUDIO_RAW_DIR, "rasmei_newspaper.jpg"))
    .resize(512, 768, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.7 })
    .composite([
      { input: auxMap.get("rasmei_ad_left"), left: 10, top: 7 },
      { input: auxMap.get("rasmei_ad_right"), left: 358, top: 7 },
    ])
    .png()
    .toBuffer();
  const rasmeiFinished = await finishPackagingTexture(rasmeiRaw, {
    substrate: "aged_newsprint",
    wear: 0.46,
    maxWhite: 214,
    seed: "rasmei_newspaper",
  });
  const rasmeiInfo = await writeWebp(
    path.join(STUDIO_OUT_DIR, "rasmei_newspaper.webp"),
    rasmeiFinished,
    { quality: 88 },
  );
  results.push({ id: "rasmei_newspaper", ...rasmeiInfo });

  // 2. koh_newspaper (512x736) — authentic Koh Santepheap archival scan
  const kohRaw = await sharp(path.join(STUDIO_RAW_DIR, "koh_newspaper.jpg"))
    .resize(512, 736, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.7 })
    .png()
    .toBuffer();
  const kohFinished = await finishPackagingTexture(kohRaw, {
    substrate: "aged_newsprint",
    wear: 0.44,
    maxWhite: 214,
    seed: "koh_newspaper",
  });
  const kohInfo = await writeWebp(path.join(STUDIO_OUT_DIR, "koh_newspaper.webp"), kohFinished, {
    quality: 88,
  });
  results.push({ id: "koh_newspaper", ...kohInfo });

  // 3. cambodia_stamp (256x180) — authentic 1952 Royaume du Cambodge postage stamp w/ perforated rim
  const stampScan = await sharp(path.join(STUDIO_RAW_DIR, "cambodia_stamp.jpg"))
    .extract({ left: 3, top: 2, width: 220, height: 148 })
    .resize(240, 164, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 0.6 })
    .png()
    .toBuffer();
  const perfOverlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="180">` +
      `<rect width="256" height="180" fill="#dfd5ba"/>` +
      `<g fill="#8c806a" opacity="0.48">` +
      Array.from(
        { length: 22 },
        (_, i) =>
          `<circle cx="${8 + i * 11.4}" cy="2" r="2.8"/><circle cx="${8 + i * 11.4}" cy="178" r="2.8"/>`,
      ).join("") +
      Array.from(
        { length: 15 },
        (_, i) =>
          `<circle cx="2" cy="${8 + i * 11.6}" r="2.8"/><circle cx="254" cy="${8 + i * 11.6}" r="2.8"/>`,
      ).join("") +
      `</g></svg>`,
  );
  const cancelMark = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="180" fill="none">` +
      `<g stroke="#24201c" stroke-opacity="0.34">` +
      `<circle cx="218" cy="36" r="46" stroke-width="1.6"/>` +
      `<circle cx="218" cy="36" r="32" stroke-width="1.1"/>` +
      `<path d="M138 22 Q154 16 170 22 T202 22 M138 34 Q154 28 170 34 T202 34 M138 46 Q154 40 170 46 T202 46" stroke-width="1.1"/>` +
      `</g></svg>`,
  );
  const stampComposite = await sharp(perfOverlay)
    .composite([
      { input: stampScan, left: 8, top: 8 },
      { input: cancelMark, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
  const stampFinished = await finishPackagingTexture(stampComposite, {
    substrate: "matte_paper",
    wear: 0.34,
    halftone: 0.024,
    maxWhite: 216,
    seed: "cambodia_stamp",
  });
  const stampInfo = await writeWebp(
    path.join(STUDIO_OUT_DIR, "cambodia_stamp.webp"),
    stampFinished,
    { quality: 92 },
  );
  results.push({ id: "cambodia_stamp", ...stampInfo });

  return results;
}

/** Optional visual QA contact sheet generator (only written when `--contact-sheet=<path>` is passed). */
async function writeContactSheet(records, contactSheetPath) {
  mkdirSync(path.dirname(contactSheetPath), { recursive: true });
  const cols = 6;
  const rows = Math.ceil(records.length / cols);
  const tileW = 280;
  const tileH = 264;
  const composites = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const thumb = await sharp(rec.outPath)
      .resize(tileW - 14, tileH - 42, {
        fit: "contain",
        background: { r: 26, g: 26, b: 30, alpha: 1 },
      })
      .png()
      .toBuffer();
    const kb = (rec.bytes / 1024).toFixed(1);
    const labelSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="32">` +
        `<rect width="${tileW}" height="32" fill="#141418"/>` +
        `<text x="8" y="21" font-family="sans-serif" font-size="12" font-weight="700" fill="#86efac">` +
        `${escapeHtml(rec.id)} (${rec.width}x${rec.height}, ${kb}KB)</text></svg>`,
    );
    const cx = (i % cols) * tileW;
    const cy = Math.floor(i / cols) * tileH;
    composites.push({ input: labelSvg, left: cx, top: cy });
    composites.push({ input: thumb, left: cx + 7, top: cy + 36 });
  }

  await sharp({
    create: {
      width: cols * tileW,
      height: rows * tileH,
      channels: 4,
      background: { r: 20, g: 20, b: 24, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(contactSheetPath);
  console.log(`Contact sheet saved: ${contactSheetPath}`);
}

async function main() {
  const t0 = Date.now();
  mkdirSync(STUDIO_OUT_DIR, { recursive: true });
  mkdirSync(VILLAGE_OUT_DIR, { recursive: true });

  // Pre-extract all 21 real Cambodian product packaging label plates in parallel
  const [
    nescafeHtml,
    jasmineTeaHtml,
    mosquitoCoilHtml,
    dettolHtml,
    eagleOilHtml,
    axeOilHtml,
    tigerBalmHtml,
    imperialLeatherHtml,
    luxSoapHtml,
    agnesiaHtml,
    johnsonsHtml,
    sunsilkHtml,
    omoHtml,
    kampotFishHtml,
    threeCrabsHtml,
    maggiHtml,
    longevityMilkHtml,
    haohaoHtml,
    ajinomotoHtml,
    caltexKeroseneHtml,
    danisaLidHtml,
  ] = await Promise.all([
    buildRealMondulkiriCoffeeHtml(),
    buildRealKirumTeaTinHtml(),
    buildRealBodiaMosquitoBoxHtml(),
    buildRealSeptylLabelHtml(),
    buildRealKinalBalmLabelHtml(),
    buildRealKinalMintOilHtml(),
    buildRealNagaBalmHtml(),
    buildRealBodiaSoapWrapperHtml(),
    buildRealBodiaSaponemSoapHtml(),
    buildRealBodiaOilCanisterHtml(),
    buildRealKambioCareHtml(),
    buildRealBodiaShampooHtml(),
    buildRealEcoSaartDetergentHtml(),
    buildRealKampotFishSauceHtml(),
    buildRealLeangLengOysterHtml(),
    buildRealLeangLengSoyHtml(),
    buildRealKirisuMilkHtml(),
    buildRealMeeChietBeefHtml(),
    buildRealKirumPrahokSeasoningHtml(),
    buildRealTelaKeroseneHtml(),
    buildRealAngkorCookiesLidHtml(),
  ]);

  const designedItems = [
    {
      id: "hero_ink_label",
      width: 512,
      height: 384,
      substrate: "matte_paper",
      wear: 0.38,
      quality: 88,
      html: buildHeroInkHtml(),
    },
    {
      id: "rooster_mug",
      width: 512,
      height: 320,
      substrate: "glazed_ceramic",
      wear: 0.24,
      quality: 90,
      html: buildRoosterMugHtml(),
    },
    {
      id: "pelikan_eraser",
      width: 384,
      height: 144,
      substrate: "matte_rubber",
      wear: 0.42,
      quality: 92,
      html: buildPelikanEraserHtml(),
    },
    {
      id: "matchbox_label",
      width: 512,
      height: 340,
      substrate: "matte_paper",
      wear: 0.46,
      misregister: 1,
      quality: 88,
      html: buildMatchboxHtml(),
    },
    {
      id: "nescafe_label",
      width: 512,
      height: 384,
      substrate: "gloss_label",
      wear: 0.34,
      quality: 88,
      html: nescafeHtml,
    },
    {
      id: "jasmine_tea_tin",
      width: 512,
      height: 512,
      substrate: "litho_tin",
      wear: 0.3,
      quality: 88,
      html: jasmineTeaHtml,
    },
    {
      id: "mosquito_coil_box",
      width: 512,
      height: 512,
      substrate: "waxed_carton",
      wear: 0.38,
      quality: 88,
      html: mosquitoCoilHtml,
    },
    {
      id: "dettol_label",
      width: 512,
      height: 480,
      substrate: "gloss_label",
      wear: 0.28,
      quality: 88,
      html: dettolHtml,
    },
    {
      id: "eagle_oil_label",
      width: 512,
      height: 480,
      substrate: "gloss_label",
      wear: 0.3,
      quality: 88,
      html: eagleOilHtml,
    },
    {
      id: "axe_oil_label",
      width: 512,
      height: 480,
      substrate: "matte_paper",
      wear: 0.3,
      quality: 88,
      html: axeOilHtml,
    },
    {
      id: "tiger_balm_label",
      width: 512,
      height: 256,
      substrate: "litho_tin",
      wear: 0.26,
      quality: 88,
      html: tigerBalmHtml,
    },
    {
      id: "colgate_tube",
      width: 512,
      height: 200,
      substrate: "gloss_label",
      wear: 0.26,
      quality: 90,
      html: buildKhmerSmileTubeHtml(),
    },
    {
      id: "gillette_blades",
      width: 512,
      height: 340,
      substrate: "waxed_carton",
      wear: 0.36,
      quality: 88,
      html: buildBayonBladesHtml(),
    },
    {
      id: "imperial_leather",
      width: 512,
      height: 320,
      substrate: "matte_paper",
      wear: 0.28,
      quality: 88,
      html: imperialLeatherHtml,
    },
    {
      id: "lux_soap",
      width: 384,
      height: 240,
      substrate: "matte_paper",
      wear: 0.24,
      quality: 92,
      html: luxSoapHtml,
    },
    {
      id: "agnesia_powder",
      width: 512,
      height: 480,
      substrate: "litho_tin",
      wear: 0.32,
      quality: 88,
      html: agnesiaHtml,
    },
    {
      id: "johnsons_powder",
      width: 512,
      height: 480,
      substrate: "matte_paper",
      wear: 0.26,
      quality: 88,
      html: johnsonsHtml,
    },
    {
      id: "sunsilk_shampoo",
      width: 512,
      height: 512,
      substrate: "gloss_label",
      wear: 0.24,
      quality: 88,
      html: sunsilkHtml,
    },
    {
      id: "omo_detergent",
      width: 384,
      height: 512,
      substrate: "matte_paper",
      wear: 0.42,
      quality: 88,
      html: omoHtml,
    },
    {
      id: "kampot_fish_sauce",
      width: 512,
      height: 440,
      substrate: "gloss_label",
      wear: 0.3,
      quality: 88,
      html: kampotFishHtml,
    },
    {
      id: "three_crabs_sauce",
      width: 512,
      height: 460,
      substrate: "gloss_label",
      wear: 0.3,
      quality: 88,
      html: threeCrabsHtml,
    },
    {
      id: "maggi_seasoning",
      width: 512,
      height: 320,
      substrate: "gloss_label",
      wear: 0.3,
      quality: 88,
      html: maggiHtml,
    },
    {
      id: "ayam_sardines",
      width: 512,
      height: 280,
      substrate: "litho_tin",
      wear: 0.18,
      circular: true,
      quality: 88,
      html: buildKroyaSardinesLidHtml(),
    },
    {
      id: "ayam_sardines_side",
      width: 1024,
      height: 256,
      substrate: "litho_tin",
      wear: 0.32,
      quality: 88,
      html: buildKroyaSardinesSideHtml(),
    },
    {
      id: "longevity_milk",
      width: 512,
      height: 384,
      substrate: "gloss_label",
      wear: 0.28,
      quality: 88,
      html: longevityMilkHtml,
    },
    {
      id: "haohao_noodles",
      width: 512,
      height: 400,
      substrate: "foil_pouch",
      wear: 0.24,
      quality: 88,
      html: haohaoHtml,
    },
    {
      id: "ajinomoto_msg",
      width: 384,
      height: 512,
      substrate: "foil_pouch",
      wear: 0.28,
      quality: 88,
      html: ajinomotoHtml,
    },
    {
      id: "caltex_kerosene",
      width: 512,
      height: 512,
      substrate: "litho_tin",
      wear: 0.58,
      quality: 88,
      html: caltexKeroseneHtml,
    },
    {
      id: "danisa_tin_lid",
      width: 512,
      height: 512,
      substrate: "litho_tin",
      wear: 0.28,
      circular: true,
      quality: 88,
      html: danisaLidHtml,
    },
  ];

  // 1. Batch-render all 29 designed + real-photo Studio Khmer product packaging textures
  const designedSpecs = designedItems.map((item) => ({
    ...item,
    outPath: path.join(STUDIO_OUT_DIR, `${item.id}.webp`),
  }));
  const batchMap = await buildPackagingBatch(designedSpecs, {
    scale: 2,
    chromeConcurrency: 4,
    finishConcurrency: 6,
    defaultQuality: 88,
  });

  // 2. Render Rasmei Kampuchea Khmer ear-ads in Chrome
  const auxMap = await renderLabelsBatch(
    [
      { id: "rasmei_ad_left", width: 152, height: 112, html: buildRasmeiLeftAdHtml() },
      { id: "rasmei_ad_right", width: 149, height: 112, html: buildRasmeiRightAdHtml() },
    ],
    { scale: 2, concurrency: 2, format: "png" },
  );

  // 3. Process authentic Cambodian archival scans + both patched real-poster studio atlases in parallel
  const [archivalRecords, ninetiesRecord, colourRecord] = await Promise.all([
    buildArchivalScans(auxMap),
    buildCleanNinetiesPosterAtlas(),
    buildCleanColourPosterAtlas(),
  ]);

  const studioRecords = [...designedSpecs.map((s) => batchMap.get(s.id)), ...archivalRecords].sort(
    (a, b) => a.id.localeCompare(b.id),
  );

  let totalBytes = 0;
  for (const rec of studioRecords) {
    totalBytes += rec.bytes;
    if (rec.bytes <= 4000) {
      throw new Error(
        `Studio texture ${rec.id}.webp is ${rec.bytes} bytes (must be > 4000 bytes for studioKhmerProps.test.ts)`,
      );
    }
    console.log(
      `  BUILT ${rec.id.padEnd(22)} ${String(rec.width).padStart(4)}x${String(rec.height).padEnd(4)}  ${(rec.bytes / 1024).toFixed(1).padStart(6)} KB`,
    );
  }
  for (const atlasRec of [ninetiesRecord, colourRecord]) {
    console.log(
      `  BUILT ${atlasRec.id.padEnd(22)} ${atlasRec.width}x${atlasRec.height}  ${(atlasRec.bytes / 1024).toFixed(1).padStart(6)} KB  (village-brands/)`,
    );
  }
  const grandTotalKb = ((totalBytes + ninetiesRecord.bytes + colourRecord.bytes) / 1024).toFixed(1);
  console.log(
    `\nDone: ${studioRecords.length} studio-brands + 2 patched poster atlases (${grandTotalKb} KB total) in ${((Date.now() - t0) / 1000).toFixed(2)}s`,
  );

  const sheetArg = process.argv.find((a) => a.startsWith("--contact-sheet="));
  if (sheetArg) {
    const sheetPath = sheetArg.slice("--contact-sheet=".length);
    await writeContactSheet([...studioRecords, ninetiesRecord, colourRecord], sheetPath);
  }
}

await main();
