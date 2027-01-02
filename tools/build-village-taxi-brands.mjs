/**
 * Builds 100% authentic, photorealistic 1990s–2000s Cambodian/Khmer product
 * packaging textures for Episode 1 Driving (Taxi), Village Roadside Shops,
 * Village House interiors, and shared Ep2/Ep3 bottles:
 *
 *   1. public/assets/ep1/village-brands/T_village_shop_goods_real.webp
 *      2048×2048 shop goods atlas matching the EXACT 64 UV cells of
 *      tools/areas/shop_goods.py (32 WRAP cells 512×128 + 32 FACE cells at
 *      exact FACE_SPECS aspect ratios), driven by tightly-cropped REAL
 *      Cambodian product packaging photos (`packaging-r2/`, `packaging/`,
 *      `posters-r2/`) with ZERO half-synthetic split front panels, plus
 *      authentic Khmer shop cards, CC0 Poly Haven physical substrates, and
 *      warm night-lantern luminance calibration (`maxLum <= 224`).
 *
 *   2. ALL 23 individual village/taxi/house product .webp textures in
 *      public/assets/ep1/village-brands/ (`angkor_beer_label`..`castrol_2t_tin`).
 *
 * STRICT ZERO-THAILAND POLICY:
 *   Zero Thai brands, zero Thai script (U+0E00–U+0E7F), zero `885` barcodes.
 *   Every GS1 barcode uses Cambodia's official `884` prefix.
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { renderCambodianCalendarBuffer } from "./build-realistic-props-textures.mjs";
import {
  FONT_BODY,
  FONT_CONDENSED,
  FONT_DISPLAY,
  FONT_HAND,
  FONT_HERITAGE,
  ROOT,
  VILLAGE_OUT_DIR,
  angkorCrestSvg,
  buildHandLetteredCardHtml,
  buildPackagingBatch,
  buildSleeveHtml,
  cambodiaEan13,
  ean13Svg,
  escapeHtml,
  kbachBorderSvg,
  khmerNutriTableHtml,
  lotStampHtml,
  ministrySealSvg,
  motifImgHtml,
  writeWebp,
} from "./lib/khmer-packaging.mjs";

const OUT_DIR = VILLAGE_OUT_DIR;
const REAL_PKG_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/packaging");
const REAL_PKG_R2_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/packaging-r2");
const REAL_POSTER_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/posters");
const REAL_POSTER_R2_DIR = path.join(ROOT, "art-source/textures/ep1/khmer-real/posters-r2");
fs.mkdirSync(OUT_DIR, { recursive: true });

// ============================================================================
// 0. VERIFIED REAL CAMBODIAN PACKSHOT CROP & SEAMLESS EXTENSION ENGINE
// ============================================================================

/**
 * Visually verified normalized flat-label crop rectangles:
 * `[dir, filename, [left, top, width, height], rotateDeg?]`
 * Every crop extracts strictly inside the real printed flat packaging face with
 * zero white studio margins, zero 3D bottle silhouettes, and zero Thai script.
 */
const REAL_CROPS = {
  // Drinks & Beer
  angkor_beer_panel: [REAL_PKG_DIR, "angkor_beer_can.jpg", [0.278, 0.362, 0.48, 0.342]],
  vital_kh_panel: [REAL_POSTER_R2_DIR, "poster_r2_vital_or_kulen.jpg", [0.015, 0.13, 0.42, 0.56]],
  cambodia_water_lbl: [REAL_PKG_R2_DIR, "cambodia_water_pack.jpg", [0.642, 0.272, 0.276, 0.195]],
  ize_cola_strip: [REAL_PKG_R2_DIR, "ize_cola_can_clean.jpg", [0.345, 0.548, 0.4, 0.154]],
  vattanac_lemon_tea: [REAL_PKG_R2_DIR, "vattanac_lemon_tea.webp", [0.402, 0.376, 0.194, 0.218]],
  angkor_milk_sweet: [REAL_PKG_R2_DIR, "angkor_milk_sweet.jpg", [0.314, 0.205, 0.372, 0.675]],
  samai_rum: [REAL_PKG_DIR, "samai_rum.jpg", [0.125, 0.452, 0.75, 0.27]],
  confirel_tea_wide: [REAL_PKG_DIR, "confirel_kirum_tea.jpg", [0.185, 0.29, 0.675, 0.475]],
  confirel_tea_center: [REAL_PKG_DIR, "confirel_kirum_tea.jpg", [0.295, 0.285, 0.375, 0.505]],
  cambodia_beer_coaster: [
    REAL_POSTER_R2_DIR,
    "poster_r2_cambodia_beer.png",
    [0.08, 0.01, 0.84, 0.98],
  ],

  // Sauces, Oils, Pantry & Snacks
  leangleng_chili: [REAL_PKG_DIR, "leangleng_chili_sauce.png", [0.06, 0.568, 0.88, 0.282]],
  leangleng_vinegar: [REAL_PKG_DIR, "leangleng_vinegar.png", [0.08, 0.565, 0.84, 0.278]],
  leangleng_soy: [REAL_PKG_DIR, "leangleng_soy_sauce.png", [0.06, 0.592, 0.88, 0.258]],
  leangleng_fish: [REAL_PKG_DIR, "leangleng_fish_sauce.png", [0.06, 0.628, 0.88, 0.208]],
  sokhak_oil_rice: [REAL_PKG_R2_DIR, "khmer_cooking_oil_rice.png", [0.408, 0.355, 0.184, 0.41]],
  mondulkiri_3in1: [REAL_PKG_R2_DIR, "mondulkiri_3in1.png", [0.258, 0.32, 0.635, 0.338]],
  sovannak_palm: [REAL_PKG_DIR, "sovannak_palm_sugar.webp", [0.245, 0.205, 0.51, 0.65]],
  thnot_cashew: [REAL_PKG_R2_DIR, "thnot_cashew_bag.png", [0.255, 0.255, 0.49, 0.61]],
  khmer_pickles_pepper: [REAL_PKG_R2_DIR, "khmer_pickles_pepper.jpg", [0.354, 0.392, 0.304, 0.388]],
  khmer_prahok_strong: [REAL_PKG_R2_DIR, "khmer_prahok_strong.png", [0.255, 0.432, 0.49, 0.325]],
  angkor_cookies: [REAL_PKG_R2_DIR, "angkor_cookies_box.webp", [0.01, 0.01, 0.98, 0.98]],
  meechiet_pork: [REAL_PKG_DIR, "meechiet_pork.webp", [0.088, 0.045, 0.824, 0.905]],
  meechiet_beef: [REAL_PKG_DIR, "meechiet_beef.webp", [0.055, 0.045, 0.89, 0.905]],
  lyly_crackers_flat: [REAL_PKG_R2_DIR, "lyly_crackers_flat.jpg", [0.1, 0.185, 0.795, 0.715]],
  lyly_squid: [REAL_POSTER_DIR, "poster_lyly_snacks.jpg", [0.735, 0.055, 0.19, 0.265]],
  lyly_durian_bag: [REAL_PKG_R2_DIR, "lyly_durian_crackers.jpg", [0.062, 0.305, 0.242, 0.46]],

  // Pharmacy, Toiletries, Household, Lubricants, Tobacco & Music
  ppm_caltoux_box: [REAL_PKG_R2_DIR, "ppm_caltoux_syrup.png", [0.5, 0.125, 0.285, 0.768]],
  ppm_carbotoux_box: [REAL_PKG_R2_DIR, "ppm_carbotoux_syrup.png", [0.498, 0.118, 0.278, 0.742]],
  kinal_box: [REAL_PKG_DIR, "kinal_capsules.jpg", [0.078, 0.294, 0.512, 0.412]],
  ppm_kinal_balm: [REAL_PKG_R2_DIR, "ppm_kinal_balm.png", [0.115, 0.46, 0.77, 0.265]],
  kinal_mint: [REAL_PKG_DIR, "kinal_mint_alcohol.jpg", [0.32, 0.112, 0.36, 0.765]],
  bodia_oil_tube: [REAL_PKG_R2_DIR, "bodia_oil.jpg", [0.478, 0.452, 0.205, 0.32]],
  bodia_shampoo_lbl: [REAL_PKG_R2_DIR, "bodia_shampoo.jpg", [0.405, 0.44, 0.19, 0.355]],
  bodia_body_wash_lbl: [REAL_PKG_R2_DIR, "bodia_body_wash.jpg", [0.383, 0.44, 0.212, 0.36]],
  bodia_lotion: [REAL_PKG_DIR, "bodia_lotion.png", [0.378, 0.225, 0.244, 0.505]],
  bodia_soap: [REAL_PKG_DIR, "bodia_soap.webp", [0.105, 0.165, 0.79, 0.665]],
  senteurs_balm: [REAL_PKG_DIR, "senteurs_angkor_balm.webp", [0.318, 0.478, 0.354, 0.144]],
  senteurs_oil_horiz: [
    REAL_PKG_R2_DIR,
    "senteurs_soothing_oil.webp",
    [0.436, 0.415, 0.128, 0.355],
    90,
  ],
  krukhmer_balm: [REAL_PKG_R2_DIR, "krukhmer_balm.jpg", [0.03, 0.14, 0.94, 0.72]],
  ecosaart_detergent: [REAL_PKG_R2_DIR, "ecosaart_detergent.png", [0.282, 0.382, 0.422, 0.372]],
  tela_lubricant_full: [REAL_PKG_R2_DIR, "tela_lubricant.jpg", [0.015, 0.04, 0.97, 0.87]],
  tela_lubricant_top: [REAL_PKG_R2_DIR, "tela_lubricant.jpg", [0.015, 0.04, 0.97, 0.51]],
  tela_lubricant_jugs: [REAL_PKG_R2_DIR, "tela_lubricant.jpg", [0.02, 0.55, 0.96, 0.36]],
  ara_cig: [REAL_PKG_R2_DIR, "ara_cigarette.jpg", [0.015, 0.01, 0.97, 0.98]],
  angkor_cig: [REAL_PKG_R2_DIR, "angkor_cigarette.jpg", [0.012, 0.01, 0.976, 0.98]],
  rhm_vol539: [REAL_PKG_R2_DIR, "rhm_cd_vol539.jpg", [0.105, 0.01, 0.885, 0.98]],
  rhm_vol565: [REAL_PKG_R2_DIR, "rhm_cd_vol565.jpg", [0.015, 0.01, 0.97, 0.98]],
  rhm_vol565_top: [REAL_PKG_R2_DIR, "rhm_cd_vol565.jpg", [0.015, 0.01, 0.97, 0.56]],
};

const rawCropBuffers = new Map();
const realCropUris = new Map();
const preparedHeroUris = new Map();

async function preloadRealCropUris() {
  if (rawCropBuffers.size > 0) return;
  await Promise.all(
    Object.entries(REAL_CROPS).map(async ([key, [dir, file, [cl, ct, cw, ch], rotateDeg = 0]]) => {
      const fullPath = path.join(dir, file);
      const meta = await sharp(fullPath).metadata();
      const left = Math.max(0, Math.round(meta.width * cl));
      const top = Math.max(0, Math.round(meta.height * ct));
      const width = Math.max(8, Math.min(meta.width - left, Math.round(meta.width * cw)));
      const height = Math.max(8, Math.min(meta.height - top, Math.round(meta.height * ch)));
      let buf = await sharp(fullPath)
        .extract({ left, top, width, height })
        .png({ compressionLevel: 4 })
        .toBuffer();
      if (rotateDeg) {
        buf = await sharp(buf).rotate(rotateDeg).png({ compressionLevel: 4 }).toBuffer();
      }
      rawCropBuffers.set(key, buf);
      realCropUris.set(key, `data:image/png;base64,${buf.toString("base64")}`);
    }),
  );
}

function realCropUri(key) {
  const uri = realCropUris.get(key);
  if (!uri) throw new Error(`Real packshot crop not preloaded: "${key}"`);
  return uri;
}

function smoothstep01(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function hexToRgbTriplet(hex) {
  const clean = String(hex).replace(/^#/, "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Seamlessly prepares a tightly-cropped REAL Cambodian packaging photo to fill 100% of a
 * target `(targetW × targetH)` hero panel with ZERO split HTML sidebars, ZERO borders,
 * ZERO white studio edges, and ZERO noticeable aspect distortion.
 *
 * - `mode: "cover"` — edge-to-edge lanczos3 cover when crop AR matches target AR closely.
 * - `mode: "extend-x"` — for portrait/square real bottle/box labels inside wider panels:
 *   centers the real label at full height (with <= `ease` horizontal tolerance) and extends
 *   vertically-smoothed row-wise edge colors (or uniform `edgeBgColor` when typography sits
 *   near crop edges) seamlessly left & right with soft feathering and subtle wrap shading.
 * - `mode: "extend-y"` — for wide horizontal label strips (e.g., IZE Cola, Senteurs Oil)
 *   inside taller sleeves: centers full-width and extends horizontally-smoothed edge colors
 *   (or uniform `edgeBgColor`) seamlessly up & down with soft feathering.
 */
async function prepareHeroUri(cropKey, targetW, targetH, opts = {}) {
  const {
    mode = "auto",
    ease = 1.12,
    position = "center",
    wrapShade = 0.06,
    edgeBgColor = null,
  } = opts;
  const cacheKey = `${cropKey}|${targetW}x${targetH}|${mode}|${ease}|${position}|${wrapShade}|${edgeBgColor ?? ""}`;
  if (preparedHeroUris.has(cacheKey)) return preparedHeroUris.get(cacheKey);

  const rawBuf = rawCropBuffers.get(cropKey);
  if (!rawBuf) throw new Error(`Real packshot crop not preloaded: "${cropKey}"`);

  // Render at 2× pixel density to match Chrome deviceScaleFactor = 2 cleanly
  const outW = Math.round(targetW * 2);
  const outH = Math.round(targetH * 2);
  const meta = await sharp(rawBuf).metadata();
  const cropAR = meta.width / meta.height;
  const targetAR = outW / outH;

  let resolvedMode = mode;
  if (resolvedMode === "auto") {
    if (cropAR >= targetAR * 0.86 && cropAR <= targetAR * 1.18) {
      resolvedMode = "cover";
    } else if (cropAR < targetAR * 0.86) {
      resolvedMode = "extend-x";
    } else {
      resolvedMode = "extend-y";
    }
  }

  let finalBuf;
  if (resolvedMode === "cover") {
    finalBuf = await sharp(rawBuf)
      .resize(outW, outH, { fit: "cover", position, kernel: sharp.kernel.lanczos3 })
      .png({ compressionLevel: 4 })
      .toBuffer();
  } else if (resolvedMode === "extend-x") {
    const innerW = Math.min(outW, Math.max(16, Math.round(outH * cropAR * ease)));
    if (innerW >= outW - 6) {
      finalBuf = await sharp(rawBuf)
        .resize(outW, outH, { fit: "fill", kernel: sharp.kernel.lanczos3 })
        .png({ compressionLevel: 4 })
        .toBuffer();
    } else {
      const { data: inData } = await sharp(rawBuf)
        .resize(innerW, outH, { fit: "fill", kernel: sharp.kernel.lanczos3 })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const leftSm = new Float32Array(outH * 3);
      const rightSm = new Float32Array(outH * 3);
      if (edgeBgColor) {
        const [er, eg, eb] = hexToRgbTriplet(edgeBgColor);
        for (let y = 0; y < outH; y++) {
          leftSm[y * 3] = er;
          leftSm[y * 3 + 1] = eg;
          leftSm[y * 3 + 2] = eb;
          rightSm[y * 3] = er;
          rightSm[y * 3 + 1] = eg;
          rightSm[y * 3 + 2] = eb;
        }
      } else {
        // Row-wise left & right sampled edge RGB (inset 2px to avoid border antialiasing)
        const inset = Math.min(4, Math.max(1, Math.floor(innerW * 0.015)));
        const sampleW = Math.min(10, Math.max(4, Math.floor(innerW * 0.035)));
        const leftRaw = new Float32Array(outH * 3);
        const rightRaw = new Float32Array(outH * 3);
        for (let y = 0; y < outH; y++) {
          let lr = 0;
          let lg = 0;
          let lb = 0;
          let rr = 0;
          let rg = 0;
          let rb = 0;
          for (let dx = 0; dx < sampleW; dx++) {
            const li = (y * innerW + inset + dx) * 4;
            lr += inData[li];
            lg += inData[li + 1];
            lb += inData[li + 2];
            const ri = (y * innerW + innerW - 1 - inset - dx) * 4;
            rr += inData[ri];
            rg += inData[ri + 1];
            rb += inData[ri + 2];
          }
          leftRaw[y * 3] = lr / sampleW;
          leftRaw[y * 3 + 1] = lg / sampleW;
          leftRaw[y * 3 + 2] = lb / sampleW;
          rightRaw[y * 3] = rr / sampleW;
          rightRaw[y * 3 + 1] = rg / sampleW;
          rightRaw[y * 3 + 2] = rb / sampleW;
        }

        const smoothR = 6;
        for (let y = 0; y < outH; y++) {
          let lr = 0;
          let lg = 0;
          let lb = 0;
          let rr = 0;
          let rg = 0;
          let rb = 0;
          let cnt = 0;
          for (let dy = -smoothR; dy <= smoothR; dy++) {
            const yy = Math.max(0, Math.min(outH - 1, y + dy));
            lr += leftRaw[yy * 3];
            lg += leftRaw[yy * 3 + 1];
            lb += leftRaw[yy * 3 + 2];
            rr += rightRaw[yy * 3];
            rg += rightRaw[yy * 3 + 1];
            rb += rightRaw[yy * 3 + 2];
            cnt++;
          }
          leftSm[y * 3] = lr / cnt;
          leftSm[y * 3 + 1] = lg / cnt;
          leftSm[y * 3 + 2] = lb / cnt;
          rightSm[y * 3] = rr / cnt;
          rightSm[y * 3 + 1] = rg / cnt;
          rightSm[y * 3 + 2] = rb / cnt;
        }
      }

      const out = Buffer.alloc(outW * outH * 4);
      const padL = Math.floor((outW - innerW) / 2);
      const padR = padL + innerW;
      const feather = Math.min(14, Math.max(4, Math.floor(innerW * 0.055)));
      const maxPad = Math.max(1, padL, outW - padR);

      for (let y = 0; y < outH; y++) {
        const l0 = leftSm[y * 3];
        const l1 = leftSm[y * 3 + 1];
        const l2 = leftSm[y * 3 + 2];
        const r0 = rightSm[y * 3];
        const r1 = rightSm[y * 3 + 1];
        const r2 = rightSm[y * 3 + 2];
        for (let x = 0; x < outW; x++) {
          const oi = (y * outW + x) * 4;
          if (x < padL) {
            const dist = (padL - x) / maxPad;
            const shade = 1 - wrapShade * Math.pow(dist, 1.35);
            out[oi] = Math.round(l0 * shade);
            out[oi + 1] = Math.round(l1 * shade);
            out[oi + 2] = Math.round(l2 * shade);
            out[oi + 3] = 255;
          } else if (x >= padR) {
            const dist = (x - padR + 1) / maxPad;
            const shade = 1 - wrapShade * Math.pow(dist, 1.35);
            out[oi] = Math.round(r0 * shade);
            out[oi + 1] = Math.round(r1 * shade);
            out[oi + 2] = Math.round(r2 * shade);
            out[oi + 3] = 255;
          } else {
            const ix = x - padL;
            const ii = (y * innerW + ix) * 4;
            let pr = inData[ii];
            let pg = inData[ii + 1];
            let pb = inData[ii + 2];
            if (ix < feather) {
              const t = smoothstep01(ix / feather);
              pr = l0 * (1 - t) + pr * t;
              pg = l1 * (1 - t) + pg * t;
              pb = l2 * (1 - t) + pb * t;
            } else if (innerW - 1 - ix < feather) {
              const t = smoothstep01((innerW - 1 - ix) / feather);
              pr = r0 * (1 - t) + pr * t;
              pg = r1 * (1 - t) + pg * t;
              pb = r2 * (1 - t) + pb * t;
            }
            out[oi] = Math.round(pr);
            out[oi + 1] = Math.round(pg);
            out[oi + 2] = Math.round(pb);
            out[oi + 3] = 255;
          }
        }
      }
      finalBuf = await sharp(out, { raw: { width: outW, height: outH, channels: 4 } })
        .png({ compressionLevel: 4 })
        .toBuffer();
    }
  } else {
    // extend-y: center horizontally-filling label strip & extend top/bottom edge bands seamlessly
    const innerH = Math.min(outH, Math.max(16, Math.round((outW / cropAR) * ease)));
    if (innerH >= outH - 6) {
      finalBuf = await sharp(rawBuf)
        .resize(outW, outH, { fit: "fill", kernel: sharp.kernel.lanczos3 })
        .png({ compressionLevel: 4 })
        .toBuffer();
    } else {
      const { data: inData } = await sharp(rawBuf)
        .resize(outW, innerH, { fit: "fill", kernel: sharp.kernel.lanczos3 })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const topSm = new Float32Array(outW * 3);
      const botSm = new Float32Array(outW * 3);
      if (edgeBgColor) {
        const [er, eg, eb] = hexToRgbTriplet(edgeBgColor);
        for (let x = 0; x < outW; x++) {
          topSm[x * 3] = er;
          topSm[x * 3 + 1] = eg;
          topSm[x * 3 + 2] = eb;
          botSm[x * 3] = er;
          botSm[x * 3 + 1] = eg;
          botSm[x * 3 + 2] = eb;
        }
      } else {
        const inset = Math.min(4, Math.max(1, Math.floor(innerH * 0.02)));
        const sampleH = Math.min(10, Math.max(4, Math.floor(innerH * 0.045)));
        const topRaw = new Float32Array(outW * 3);
        const botRaw = new Float32Array(outW * 3);
        for (let x = 0; x < outW; x++) {
          let tr = 0;
          let tg = 0;
          let tb = 0;
          let br = 0;
          let bg = 0;
          let bb = 0;
          for (let dy = 0; dy < sampleH; dy++) {
            const ti = ((inset + dy) * outW + x) * 4;
            tr += inData[ti];
            tg += inData[ti + 1];
            tb += inData[ti + 2];
            const bi = ((innerH - 1 - inset - dy) * outW + x) * 4;
            br += inData[bi];
            bg += inData[bi + 1];
            bb += inData[bi + 2];
          }
          topRaw[x * 3] = tr / sampleH;
          topRaw[x * 3 + 1] = tg / sampleH;
          topRaw[x * 3 + 2] = tb / sampleH;
          botRaw[x * 3] = br / sampleH;
          botRaw[x * 3 + 1] = bg / sampleH;
          botRaw[x * 3 + 2] = bb / sampleH;
        }

        const smoothR = 12;
        for (let x = 0; x < outW; x++) {
          let tr = 0;
          let tg = 0;
          let tb = 0;
          let br = 0;
          let bg = 0;
          let bb = 0;
          let cnt = 0;
          for (let dx = -smoothR; dx <= smoothR; dx++) {
            const xx = Math.max(0, Math.min(outW - 1, x + dx));
            tr += topRaw[xx * 3];
            tg += topRaw[xx * 3 + 1];
            tb += topRaw[xx * 3 + 2];
            br += botRaw[xx * 3];
            bg += botRaw[xx * 3 + 1];
            bb += botRaw[xx * 3 + 2];
            cnt++;
          }
          topSm[x * 3] = tr / cnt;
          topSm[x * 3 + 1] = tg / cnt;
          topSm[x * 3 + 2] = tb / cnt;
          botSm[x * 3] = br / cnt;
          botSm[x * 3 + 1] = bg / cnt;
          botSm[x * 3 + 2] = bb / cnt;
        }
      }

      const out = Buffer.alloc(outW * outH * 4);
      const padT = Math.floor((outH - innerH) / 2);
      const padB = padT + innerH;
      const feather = Math.min(12, Math.max(4, Math.floor(innerH * 0.06)));
      const maxPad = Math.max(1, padT, outH - padB);

      for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
          const oi = (y * outW + x) * 4;
          const t0 = topSm[x * 3];
          const t1 = topSm[x * 3 + 1];
          const t2 = topSm[x * 3 + 2];
          const b0 = botSm[x * 3];
          const b1 = botSm[x * 3 + 1];
          const b2 = botSm[x * 3 + 2];
          if (y < padT) {
            const dist = (padT - y) / maxPad;
            const shade = 1 - wrapShade * 0.7 * Math.pow(dist, 1.3);
            out[oi] = Math.round(t0 * shade);
            out[oi + 1] = Math.round(t1 * shade);
            out[oi + 2] = Math.round(t2 * shade);
            out[oi + 3] = 255;
          } else if (y >= padB) {
            const dist = (y - padB + 1) / maxPad;
            const shade = 1 - wrapShade * 0.7 * Math.pow(dist, 1.3);
            out[oi] = Math.round(b0 * shade);
            out[oi + 1] = Math.round(b1 * shade);
            out[oi + 2] = Math.round(b2 * shade);
            out[oi + 3] = 255;
          } else {
            const iy = y - padT;
            const ii = (iy * outW + x) * 4;
            let pr = inData[ii];
            let pg = inData[ii + 1];
            let pb = inData[ii + 2];
            if (iy < feather) {
              const t = smoothstep01(iy / feather);
              pr = t0 * (1 - t) + pr * t;
              pg = t1 * (1 - t) + pg * t;
              pb = t2 * (1 - t) + pb * t;
            } else if (innerH - 1 - iy < feather) {
              const t = smoothstep01((innerH - 1 - iy) / feather);
              pr = b0 * (1 - t) + pr * t;
              pg = b1 * (1 - t) + pg * t;
              pb = b2 * (1 - t) + pb * t;
            }
            out[oi] = Math.round(pr);
            out[oi + 1] = Math.round(pg);
            out[oi + 2] = Math.round(pb);
            out[oi + 3] = 255;
          }
        }
      }
      finalBuf = await sharp(out, { raw: { width: outW, height: outH, channels: 4 } })
        .png({ compressionLevel: 4 })
        .toBuffer();
    }
  }

  const uri = `data:image/png;base64,${finalBuf.toString("base64")}`;
  preparedHeroUris.set(cacheKey, uri);
  return uri;
}

/**
 * Builds a realistic 360° cylindrical bottle/can/jar sleeve (`512×256`) whose center hero panel
 * (`frontFrac` = 0.58–0.62) is filled **100% FULL-FRONT** by a tightly-cropped REAL Cambodian
 * packaging label (ZERO split panels, ZERO generated front text!), flanked on the left & right
 * back-wrap edges by authentic Khmer rear ingredients, nutrition/technical table, ministry seal,
 * lot stamp, and Cambodia `884` EAN-13 barcode.
 */
async function buildRealPhotoSleeveHtml(spec) {
  const {
    width = 512,
    height = 256,
    frontFrac = 0.6,
    cropKey,
    heroMode = "auto",
    heroEase = 1.12,
    heroPos = "center",
    edgeBgColor = null,
    stripeColor = "#24160e",
    accentColor = "#d8b24c",
    rearBgColor = "#e2dac4",
    rearTextColor = "#1e1915",
    brandKh,
    netWeightKh,
    originKh = "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
    ingredientsKh,
    directionsKh,
    tableTitle = "តារាងអាហារូបត្ថម្ភ",
    tableRows = [],
    barcode,
    lot = "98-05",
    regNo = "KH-01",
    cropFilter = "contrast(1.03) saturate(0.95)",
  } = spec;

  const frontW = Math.round(width * frontFrac);
  const sideW = Math.floor((width - frontW) / 2);
  const rightW = width - frontW - sideW;
  const bandH = 7;
  const panelH = height - bandH * 2;
  const heroUri = await prepareHeroUri(cropKey, frontW, panelH, {
    mode: heroMode,
    ease: heroEase,
    position: heroPos,
    edgeBgColor,
  });

  const leftPanel =
    `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;overflow:hidden;padding:6px 5px;` +
    `color:${rearTextColor};font-family:${FONT_BODY};font-size:6.1px;line-height:1.4;letter-spacing:0">` +
    `<div style="display:flex;flex-direction:column;gap:2.5px;min-height:0;overflow:hidden">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:7.3px;line-height:1.34;color:${stripeColor};border-bottom:0.8px solid rgba(30,24,18,0.28);padding-bottom:2px;text-align:center">${escapeHtml(brandKh)}</div>` +
    `<div><b>គ្រឿងផ្សំ៖</b> <span style="opacity:0.88">${escapeHtml(ingredientsKh)}</span></div>` +
    `<div style="border-top:0.5px solid rgba(30,24,18,0.24);padding-top:2px"><b>វិធីប្រើប្រាស់៖</b> <span style="opacity:0.86">${escapeHtml(directionsKh)}</span></div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:3px;border-top:0.6px solid rgba(30,24,18,0.28);padding-top:3px;flex-shrink:0">` +
    ministrySealSvg({ regNo, color: rearTextColor, size: 22 }) +
    `<div style="font-size:5.8px;line-height:1.3;text-align:right">` +
    `<div style="font-weight:700">${escapeHtml(netWeightKh)}</div>` +
    `<div style="opacity:0.82">${escapeHtml(originKh)}</div>` +
    `</div></div></div>`;

  const rightPanel =
    `<div style="display:flex;flex-direction:column;justify-content:space-between;align-items:center;height:100%;overflow:hidden;padding:6px 5px;` +
    `color:${rearTextColor};font-family:${FONT_BODY};font-size:6.1px;line-height:1.38;letter-spacing:0">` +
    khmerNutriTableHtml({
      title: tableTitle,
      rows: tableRows,
      fg: rearTextColor,
      borderColor: "rgba(30,24,18,0.28)",
      bg: "rgba(255,252,242,0.52)",
      compact: true,
    }) +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;width:100%;flex-shrink:0">` +
    lotStampHtml({ lot, exp: "", color: rearTextColor, compact: true }) +
    ean13Svg(cambodiaEan13(barcode), {
      width: Math.min(rightW - 10, 76),
      height: 30,
      fg: "#181410",
      bg: "#ebe4d2",
      border: true,
    }) +
    `<div style="font-size:5.5px;opacity:0.78;text-align:center">ចុះបញ្ជីក្រសួងពាណិជ្ជកម្ម</div>` +
    `</div></div>`;

  return (
    `<div style="position:relative;width:${width}px;height:${height}px;display:flex;overflow:hidden;background:${stripeColor}">` +
    `<div style="position:absolute;left:0;right:0;top:0;height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor};z-index:5;pointer-events:none"></div>` +
    `<div style="position:absolute;left:0;right:0;bottom:0;height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor};z-index:5;pointer-events:none"></div>` +
    `<div style="width:${sideW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;background:${rearBgColor};border-right:1px solid ${accentColor};z-index:2;flex-shrink:0">${leftPanel}</div>` +
    `<div style="position:relative;width:${frontW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;overflow:hidden;z-index:3;flex-shrink:0">` +
    `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill;filter:${cropFilter}"/>` +
    `<div style="position:absolute;inset:${bandH}px 0;pointer-events:none;box-shadow:inset 0 5px 9px -5px rgba(10,6,2,0.42), inset 0 -5px 9px -5px rgba(10,6,2,0.42)"></div>` +
    `</div>` +
    `<div style="width:${rightW}px;height:${height}px;padding-top:${bandH}px;padding-bottom:${bandH}px;background:${rearBgColor};border-left:1px solid ${accentColor};z-index:2;flex-shrink:0">${rightPanel}</div>` +
    `</div>`
  );
}

/**
 * Builds a realistic `512×128` Shop Goods Atlas WRAP cell whose left `256×128` front panel is
 * **100% FULL-FRONT** REAL Cambodian packaging (ZERO split thumbnail + synthetic text!) paired
 * with an authentic Khmer rear panel (`គ្រឿងផ្សំ`, `LOT 98-05`, Cambodia `884` EAN-13 barcode).
 */
async function buildRealWrapCellHtml(spec) {
  const {
    cropKey,
    heroMode = "auto",
    heroEase = 1.12,
    heroPos = "center",
    edgeBgColor = null,
    stripeColor,
    accentColor,
    rearBgColor = "#e2dac4",
    rearTextColor = "#1d1814",
    brandKh,
    netWeightKh,
    originKh = "ផលិតនៅកម្ពុជា",
    ingredientsKh,
    barcode,
    cropFilter = "contrast(1.03) saturate(0.95)",
  } = spec;

  const bandH = 6;
  const frontH = 128 - bandH * 2;
  const heroUri = await prepareHeroUri(cropKey, 256, frontH, {
    mode: heroMode,
    ease: heroEase,
    position: heroPos,
    edgeBgColor,
  });

  const frontHalf =
    `<div style="position:relative;width:256px;height:128px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:${stripeColor}">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor};flex-shrink:0"></div>` +
    `<div style="position:relative;width:256px;height:${frontH}px;overflow:hidden;flex-shrink:0">` +
    `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill;filter:${cropFilter}"/>` +
    `</div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor};flex-shrink:0"></div>` +
    `</div>`;

  const backHalf =
    `<div style="position:relative;width:256px;height:128px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:${rearBgColor};border-left:1px solid ${accentColor}">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor};flex-shrink:0"></div>` +
    `<div style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:4px 9px;color:${rearTextColor};font-family:${FONT_BODY};font-size:6.8px;line-height:1.36;letter-spacing:0">` +
    `<div style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:8.6px;line-height:1.3;color:${stripeColor}">${escapeHtml(brandKh)}</div>` +
    `<div style="opacity:0.88"><b>គ្រឿងផ្សំ៖</b> ${escapeHtml(ingredientsKh)}</div>` +
    `<div style="opacity:0.8">${escapeHtml(originKh)} • <b>${escapeHtml(netWeightKh)}</b></div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex-shrink:0">` +
    ean13Svg(cambodiaEan13(barcode), {
      width: 74,
      height: 29,
      fg: "#181410",
      bg: "#ece4d0",
      border: true,
    }) +
    `<span style="font-family:Menlo,monospace;font-size:6.2px;opacity:0.78">LOT 98-05</span>` +
    `</div></div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor};flex-shrink:0"></div>` +
    `</div>`;

  return `<div style="display:flex;width:512px;height:128px;overflow:hidden">${frontHalf}${backHalf}</div>`;
}

/**
 * Full-bleed REAL rectangular box/pack/tin face (ZERO synthetic headers or sidebars!).
 */
async function buildRealFullBoxHtml({
  width,
  height,
  cropKey,
  heroMode = "auto",
  heroEase = 1.12,
  heroPos = "center",
  edgeBgColor = null,
  tinBevel = false,
  cropFilter = "contrast(1.03) saturate(0.95)",
}) {
  const heroUri = await prepareHeroUri(cropKey, width, height, {
    mode: heroMode,
    ease: heroEase,
    position: heroPos,
    edgeBgColor,
  });
  const bevelOverlay = tinBevel
    ? `<div style="position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 3px rgba(216,184,96,0.45), inset 0 0 18px rgba(14,8,4,0.45)"></div>`
    : `<div style="position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 10px rgba(12,8,4,0.22)"></div>`;
  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden">` +
    `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill;filter:${cropFilter}"/>` +
    bevelOverlay +
    `</div>`
  );
}

/**
 * Full-bleed REAL foil pillow pouch (Mee Chiet noodles & LyLy snack bags) with serrated metallic
 * heat-seal crimp bands and ZERO synthetic text sidebars.
 */
async function buildRealFullPouchHtml({
  width,
  height,
  cropKey,
  crimpSide = "lr", // "lr" for horizontal noodle packs, "tb" for vertical snack bags
  crimpColor = "#c88e1c",
  heroMode = "auto",
  heroEase = 1.12,
  cropFilter = "contrast(1.03) saturate(0.95)",
}) {
  if (crimpSide === "lr") {
    const crimpW = Math.max(12, Math.round(width * 0.068));
    const innerW = width - crimpW * 2;
    const heroUri = await prepareHeroUri(cropKey, innerW, height, {
      mode: heroMode,
      ease: heroEase,
    });
    const crimpBg =
      "repeating-linear-gradient(180deg, rgba(255,250,235,0.28) 0px, rgba(255,250,235,0.28) 2px, " +
      "rgba(18,10,6,0.46) 2px, rgba(18,10,6,0.46) 4.5px, rgba(210,185,130,0.16) 4.5px, rgba(210,185,130,0.16) 6px)";
    return (
      `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;background:${crimpColor}">` +
      `<div style="width:${crimpW}px;height:${height}px;background:${crimpColor};background-image:${crimpBg};border-right:1.5px solid rgba(18,10,6,0.52);flex-shrink:0"></div>` +
      `<div style="position:relative;width:${innerW}px;height:${height}px;overflow:hidden;flex-shrink:0">` +
      `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill;filter:${cropFilter}"/>` +
      `</div>` +
      `<div style="width:${crimpW}px;height:${height}px;background:${crimpColor};background-image:${crimpBg};border-left:1.5px solid rgba(18,10,6,0.52);flex-shrink:0"></div>` +
      `</div>`
    );
  }

  const crimpH = Math.max(10, Math.round(height * 0.05));
  const innerH = height - crimpH * 2;
  const heroUri = await prepareHeroUri(cropKey, width, innerH, {
    mode: heroMode,
    ease: heroEase,
  });
  const crimpBg =
    "repeating-linear-gradient(90deg, rgba(255,250,235,0.28) 0px, rgba(255,250,235,0.28) 2px, " +
    "rgba(18,10,6,0.44) 2px, rgba(18,10,6,0.44) 4.5px, rgba(210,185,130,0.16) 4.5px, rgba(210,185,130,0.16) 6px)";
  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;display:flex;flex-direction:column;background:${crimpColor}">` +
    `<div style="height:${crimpH}px;background:${crimpColor};background-image:${crimpBg};border-bottom:1.2px solid rgba(18,10,6,0.5);flex-shrink:0"></div>` +
    `<div style="position:relative;width:${width}px;height:${innerH}px;overflow:hidden;flex-shrink:0">` +
    `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:fill;filter:${cropFilter}"/>` +
    `</div>` +
    `<div style="height:${crimpH}px;background:${crimpColor};background-image:${crimpBg};border-top:1.2px solid rgba(18,10,6,0.5);flex-shrink:0"></div>` +
    `</div>`
  );
}

/** Full-bleed circular pulpboard beer coaster (`beer_card`, 240×240) using REAL Cambodia Beer poster. */
async function buildRealCoasterHtml({ width, height, cropKey }) {
  const heroUri = await prepareHeroUri(cropKey, width, height, {
    mode: "extend-y",
    ease: 1.08,
    edgeBgColor: "#9c2414",
  });
  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;border-radius:50%">` +
    `<img src="${heroUri}" alt="" style="width:100%;height:100%;display:block;object-fit:cover;filter:contrast(1.03) saturate(0.95)"/>` +
    `<div style="position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 4px rgba(226,196,112,0.55), inset 0 0 18px rgba(18,8,4,0.48);pointer-events:none"></div>` +
    `<div style="position:absolute;left:36px;top:38px;width:168px;height:168px;border-radius:50%;border:5px solid rgba(42,20,10,0.14);pointer-events:none"></div>` +
    `</div>`
  );
}

// Exact WRAP & FACE orders from tools/areas/shop_goods.py (lines 35–45)
const WRAP_NAMES = [
  "fish_sauce",
  "soy_sauce",
  "chili",
  "cooking_oil",
  "orange",
  "beer",
  "rice_spirit",
  "condensed_milk",
  "coffee",
  "hair_oil",
  "balm",
  "talc",
  "shampoo",
  "vinegar",
  "soda",
  "canned_fish",
  "engine_oil",
  "kerosene",
  "cough_syrup",
  "perfume",
  "thread",
  "sweets",
  "palm_sugar",
  "pickles",
  "prahok",
  "tea",
  "biscuits",
  "battery",
  "grease",
  "coconut",
  "lotion",
  "alcohol",
];

const FACE_SPECS = [
  ["cig_red", 0.62],
  ["cig_blue", 0.62],
  ["matches", 1.45],
  ["noodles_red", 1.3],
  ["noodles_yellow", 1.3],
  ["soap", 1.5],
  ["incense", 0.34],
  ["candles", 0.5],
  ["washing_powder", 0.75],
  ["tea_box", 0.7],
  ["toothpaste", 3.4],
  ["medicine", 1.6],
  ["razor", 1.6],
  ["cassette_a", 0.62],
  ["cassette_b", 0.62],
  ["biscuit_box", 1.4],
  ["snacks", 0.75],
  ["dried_squid", 0.75],
  ["shrimp_crackers", 0.75],
  ["hair_dye", 0.75],
  ["spark_plug", 0.45],
  ["needles", 1.5],
  ["calendar", 0.72],
  ["notebook", 0.72],
  ["lottery", 2.2],
  ["face_powder", 1.0],
  ["watch_box", 1.0],
  ["teeth_chart", 0.72],
  ["price_list", 0.72],
  ["shrine_paper", 0.6],
  ["no_credit", 2.0],
  ["beer_card", 1.0],
];

function faceRect(i) {
  const aspect = FACE_SPECS[i][1];
  const cx = (i % 8) * 256 + 128;
  const cy = 1024 + Math.floor(i / 8) * 256 + 128;
  const w = aspect >= 1 ? 240 : Math.round(240 * aspect);
  const h = aspect >= 1 ? Math.round(240 / aspect) : 240;
  return [cx - Math.floor(w / 2), cy - Math.floor(h / 2), w, h];
}

// ============================================================================
// 1. EMBLEMS FOR TRADITIONAL KHMER HARDWARE / HERITAGE CELLS
// ============================================================================

/** Kampuchea Tela crimson star & mechanical oil gear seal for Tela Kerosene (ប្រេងកាត តេលា). */
function telaStarEmblemSvg(size = 48, primary = "#a81e18", gold = "#e0d6be") {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" style="display:block;flex-shrink:0">` +
    `<circle cx="32" cy="32" r="28" fill="${primary}" stroke="${gold}" stroke-width="2"/>` +
    `<circle cx="32" cy="32" r="22" fill="none" stroke="${gold}" stroke-width="0.9" stroke-dasharray="4 2"/>` +
    `<polygon points="32,12 36.8,25 50.5,25.5 39.5,33.8 43.4,47 32,39.2 20.6,47 24.5,33.8 13.5,25.5 27.2,25" fill="${gold}"/>` +
    `<circle cx="32" cy="32" r="6" fill="${primary}" stroke="${gold}" stroke-width="1.2"/>` +
    `</svg>`
  );
}

/** Real Senteurs d'Angkor circular embossed tin lid (`nivea_tin_lid` 384×384 & atlas `face_powder` 240×240). */
function buildRealSenteursLidHtml({ width, height }) {
  const compact = width < 300;
  const uri = realCropUri("senteurs_balm");
  return (
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;border-radius:50%;` +
    `background:radial-gradient(circle at 46% 36%,#234286 0%,#142654 64%,#0c1736 100%);` +
    `display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#efe6ce">` +
    `<div style="position:absolute;inset:${compact ? 8 : 12}px;border-radius:50%;border:${compact ? 1.8 : 2.4}px solid rgba(216,184,96,0.88);pointer-events:none"></div>` +
    `<div style="position:absolute;inset:${compact ? 13 : 20}px;border-radius:50%;border:0.9px dashed rgba(216,184,96,0.52);pointer-events:none"></div>` +
    `<div style="position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:${compact ? 5 : 9}px;width:82%">` +
    `<div style="font-family:${FONT_CONDENSED};font-size:${compact ? 9 : 13}px;letter-spacing:2px;color:#e4c468">SENTEURS D'ANGKOR</div>` +
    `<div style="font-family:${FONT_HERITAGE};font-size:${compact ? 17 : 28}px;line-height:1.28;letter-spacing:0;color:#f2e8cc;text-shadow:0 2px 4px rgba(4,8,20,0.6)">សង់ទ័រដ៍អង្គរ</div>` +
    `<div style="width:${compact ? 176 : 282}px;height:${compact ? 70 : 112}px;border-radius:4px;overflow:hidden;border:1.4px solid #d8b454;box-shadow:0 3px 10px rgba(4,8,18,0.55)">` +
    `<img src="${uri}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;filter:contrast(1.04) saturate(0.96)"/>` +
    `</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${compact ? 8.2 : 12}px;line-height:1.36;letter-spacing:0;color:#e6d4a2">ក្រែមថែរក្សាស្បែក • ផ្កាឈូក</div>` +
    `<div style="font-family:${FONT_BODY};font-size:${compact ? 7.4 : 10.5}px;color:#d0c4a4;letter-spacing:0">១៥០ ម.ល. • សៀមរាប កម្ពុជា</div>` +
    `</div></div>`
  );
}

/** Metallic lightning bolt & polarity seal for Angkor Power D-Cell Battery (ថ្មពិល អង្គរ). */
function batteryBoltSvg(size = 44, gold = "#e0b840", red = "#a81e1a") {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 60 60" style="display:block;flex-shrink:0">` +
    `<circle cx="30" cy="30" r="26" fill="${red}" stroke="${gold}" stroke-width="2"/>` +
    `<polygon points="34,8 17,33 28,33 24,52 44,26 32,26" fill="${gold}" stroke="#22140a" stroke-width="0.8"/>` +
    `</svg>`
  );
}

/** Woodblock Cambodian royal elephant engraving for Angkor Safety Matches (ឈើគូស អង្គរ). */
function royalElephantSvg(w = 88, h = 64, ink = "#1d1712", accent = "#9e2218") {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 110 80" style="display:block;flex-shrink:0">` +
    `<rect x="2" y="2" width="106" height="76" rx="4" fill="rgba(158,34,24,0.1)" stroke="${accent}" stroke-width="1.4"/>` +
    `<g fill="${ink}">` +
    `<path d="M36 22 C48 16, 74 17, 84 26 C90 32, 92 43, 88 50 L88 68 H78 L77 52 H66 L65 68 H55 L54 53 H44 L43 68 H33 L34 48 C27 48, 22 45, 20 56 C19 62, 13 62, 13 55 C13 42, 18 33, 25 27 C28 24, 32 23, 36 22 Z"/>` +
    `<path d="M88 30 Q98 38 95 52" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>` +
    `<path d="M24 44 Q14 48 10 42" fill="none" stroke="#efe4c6" stroke-width="3.2" stroke-linecap="round"/>` +
    `</g>` +
    `<path d="M44 20 H72 L75 34 H41 Z" fill="${accent}" stroke="#e2bc54" stroke-width="1.2"/>` +
    `<path d="M46 25 H70" stroke="#e2bc54" stroke-width="1.2"/>` +
    `<circle cx="29" cy="31" r="1.8" fill="#efe4c6"/>` +
    `</svg>`
  );
}

/** Precision stainless double-edge razor blade technical diagram (កាំបិតកោរ បាយ័ន). */
function razorBladeSvg(w = 82, h = 44) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 110 56" style="display:block;flex-shrink:0">` +
    `<defs><linearGradient id="st" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dadce0"/><stop offset="50%" stop-color="#9aa2aa"/><stop offset="100%" stop-color="#cfd4d8"/></linearGradient></defs>` +
    `<path d="M8 6 H102 V15 H96 V41 H102 V50 H8 V41 H14 V15 H8 Z" fill="url(#st)" stroke="#182a48" stroke-width="1.3"/>` +
    `<rect x="24" y="24" width="62" height="8" rx="2" fill="#18325a"/>` +
    `<circle cx="55" cy="28" r="8" fill="#18325a"/>` +
    `<rect x="34" y="21" width="6" height="14" rx="1" fill="#18325a"/>` +
    `<rect x="70" y="21" width="6" height="14" rx="1" fill="#18325a"/>` +
    `<line x1="12" y1="11" x2="98" y2="11" stroke="#eef2f6" stroke-width="0.9" opacity="0.75"/>` +
    `<line x1="12" y1="45" x2="98" y2="45" stroke="#eef2f6" stroke-width="0.9" opacity="0.75"/>` +
    `</svg>`
  );
}

/** Technical moto spark-plug blueprint illustration for Sokimex spark plug box (ប៊ូហ្ស៊ីម៉ូតូ សូគីម៉ិច). */
function sparkPlugSvg(w = 42, h = 92) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 48 112" style="display:block;flex-shrink:0">` +
    `<g stroke="#1c1814" stroke-width="1.1">` +
    `<rect x="20" y="4" width="8" height="10" rx="2" fill="#b8bcc2"/>` +
    `<rect x="16" y="14" width="16" height="32" rx="2" fill="#e8e2d4"/>` +
    `<line x1="16" y1="21" x2="32" y2="21" stroke="#9e1e18" stroke-width="1.6"/>` +
    `<line x1="16" y1="27" x2="32" y2="27" stroke="#9e1e18" stroke-width="1.6"/>` +
    `<line x1="16" y1="33" x2="32" y2="33" stroke="#9e1e18" stroke-width="1.6"/>` +
    `<rect x="11" y="46" width="26" height="15" rx="1.5" fill="#9ea4ac"/>` +
    `<rect x="14" y="61" width="20" height="8" fill="#6e747c"/>` +
    `<rect x="15" y="69" width="18" height="24" fill="#b2b6bc"/>` +
    `<path d="M15 73 H33 M15 78 H33 M15 83 H33 M15 88 H33" stroke="#3c4046" stroke-width="1.2"/>` +
    `<rect x="21" y="93" width="6" height="6" fill="#d8b44c"/>` +
    `<path d="M31 93 V104 H22" fill="none" stroke="#363a40" stroke-width="2.4" stroke-linecap="round"/>` +
    `</g></svg>`
  );
}

/** Vintage tailor's needle fan & thread spool emblem for Chaktomuk sewing goods (ចតុមុខ). */
function needleFanSvg(w = 68, h = 48, ink = "#1a325c", gold = "#d2aa44") {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 80 56" style="display:block;flex-shrink:0">` +
    `<g stroke="${ink}" stroke-width="1.15" stroke-linecap="round">` +
    `<line x1="40" y1="50" x2="14" y2="8"/>` +
    `<line x1="40" y1="50" x2="26" y2="6"/>` +
    `<line x1="40" y1="50" x2="40" y2="4"/>` +
    `<line x1="40" y1="50" x2="54" y2="6"/>` +
    `<line x1="40" y1="50" x2="66" y2="8"/>` +
    `</g>` +
    `<rect x="20" y="34" width="40" height="14" rx="2" fill="#9c201a" stroke="${gold}" stroke-width="1.2"/>` +
    `<path d="M24 41 H56" stroke="${gold}" stroke-width="0.9" stroke-dasharray="3 2"/>` +
    `</svg>`
  );
}

/** Precision gold/navy watchmaker dial emblem for Phnom Penh Watch Box (នាឡិកាដៃ ភ្នំពេញ). */
function watchDialSvg(size = 86, gold = "#d8b44c") {
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 31 : 34;
    const r2 = 39;
    ticks += `<line x1="${(50 + Math.cos(a) * r1).toFixed(1)}" y1="${(50 + Math.sin(a) * r1).toFixed(1)}" x2="${(50 + Math.cos(a) * r2).toFixed(1)}" y2="${(50 + Math.sin(a) * r2).toFixed(1)}" stroke="${gold}" stroke-width="${i % 3 === 0 ? 2 : 1.1}"/>`;
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block;flex-shrink:0">` +
    `<circle cx="50" cy="50" r="45" fill="#0f182a" stroke="${gold}" stroke-width="2.6"/>` +
    `<circle cx="50" cy="50" r="41" fill="none" stroke="${gold}" stroke-width="0.7" opacity="0.7"/>` +
    ticks +
    `<line x1="50" y1="50" x2="50" y2="22" stroke="#ebe2c8" stroke-width="2.2" stroke-linecap="round"/>` +
    `<line x1="50" y1="50" x2="70" y2="42" stroke="${gold}" stroke-width="1.8" stroke-linecap="round"/>` +
    `<circle cx="50" cy="50" r="3.4" fill="${gold}"/>` +
    `</svg>`
  );
}

/** Temple beeswax candle & lotus bud engraving for Phnom Penh Candles (ទៀនក្រមួន ភ្នំពេញ). */
function beeswaxCandleSvg(w = 54, h = 76) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 64 90" style="display:block;flex-shrink:0">` +
    `<path d="M32 6 C37 16, 40 22, 32 29 C24 22, 27 16, 32 6 Z" fill="#d8921e" stroke="#941e18" stroke-width="1"/>` +
    `<path d="M32 14 C35 19, 36 23, 32 27 C28 23, 29 19, 32 14 Z" fill="#f0d472"/>` +
    `<rect x="26" y="31" width="12" height="44" rx="2" fill="#d8aa42" stroke="#7a5418" stroke-width="1.2"/>` +
    `<rect x="15" y="39" width="9" height="36" rx="1.5" fill="#cca03c" stroke="#7a5418" stroke-width="1"/>` +
    `<rect x="40" y="39" width="9" height="36" rx="1.5" fill="#cca03c" stroke="#7a5418" stroke-width="1"/>` +
    `<path d="M10 75 Q32 84 54 75" fill="none" stroke="#941e18" stroke-width="1.8"/>` +
    `</svg>`
  );
}

// ============================================================================
// 2. CASSETTE SHELL STICKER & NON-PHOTO WRAP BUILDER
// ============================================================================

/**
 * Rasmey Hang Meas 3D Cassette Shell Sticker (`tdk_cassette.webp`, 512×320).
 * Top band frames the REAL Rasmey Hang Meas album cover (`rhm_cd_vol565.jpg`) cleanly above
 * TaxiKhmerProps' 3D molded reels/window (`taxi_prop_tdk_window`); bottom band carries C-60 footer.
 */
async function buildCassetteShellLabelHtml() {
  const rhmCoverUri = await prepareHeroUri("rhm_vol565_top", 168, 108, {
    mode: "cover",
    position: "top",
  });
  const rhmQueenUri = await prepareHeroUri("rhm_vol539", 118, 108, {
    mode: "cover",
    position: "top",
  });
  return (
    `<div style="position:relative;width:512px;height:320px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:linear-gradient(160deg,#252220 0%,#1a1817 55%,#121110 100%);padding:11px 16px;color:#ece2c6">` +
    kbachBorderSvg({
      width: 512,
      height: 320,
      color: "#d6ae46",
      accentColor: "#a81e18",
      style: "tin",
      inset: 6,
      opacity: 0.78,
    }) +
    // TOP HERO STRIP: REAL uncropped Rasmey Hang Meas Vol. 565 + Vol. 539 album art framed above 3D window
    `<div style="position:relative;width:480px;height:112px;display:flex;align-items:stretch;gap:8px;padding:3px 6px;` +
    `background:linear-gradient(90deg,#7a1614,#961c18 52%,#5c1012);border:1.4px solid #d8b24c;border-radius:3px;z-index:2;flex-shrink:0;box-shadow:0 2px 8px rgba(0,0,0,0.55)">` +
    `<div style="width:166px;height:104px;border:1px solid #e2be5a;border-radius:2px;overflow:hidden;flex-shrink:0">` +
    `<img src="${rhmCoverUri}" alt="" style="width:100%;height:100%;display:block;object-fit:cover;filter:contrast(1.04) saturate(0.95)"/>` +
    `</div>` +
    `<div style="flex:1;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:3px;min-width:0">` +
    `<span style="padding:1px 7px;background:#e0be5a;color:#1a140e;font-family:${FONT_CONDENSED};font-size:12.5px;font-weight:700;letter-spacing:1.3px;border-radius:2px">C-60 STEREO</span>` +
    `<div style="font-family:${FONT_DISPLAY};font-size:23px;line-height:1.25;letter-spacing:0;color:#f4e4b6;text-shadow:0 1.5px 3px rgba(0,0,0,0.6)">រស្មីហង្សមាស</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9px;color:#ead498;letter-spacing:0">វ៉ុលទី ៥៦៥ • ៥៣៩ • ភ្នំពេញ</div>` +
    `</div>` +
    `<div style="width:116px;height:104px;border:1px solid #e2be5a;border-radius:2px;overflow:hidden;flex-shrink:0">` +
    `<img src="${rhmQueenUri}" alt="" style="width:100%;height:100%;display:block;object-fit:cover;filter:contrast(1.04) saturate(0.95)"/>` +
    `</div>` +
    `</div>` +
    // CENTER TAPE-WINDOW BEZEL & INDEX LINES (aligned cleanly with 3D hubs/window)
    `<div style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 4px;position:relative;z-index:2">` +
    `<div style="width:94px;display:flex;flex-direction:column;gap:5px;font-family:${FONT_BODY};font-size:9px;color:#d6cbb2;letter-spacing:0">` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">១. រាត្រីភ្នំពេញ</div>` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">២. សម្រស់អង្គរ</div>` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">៣. ផ្ការំដួល</div>` +
    `</div>` +
    `<div style="flex:1;height:104px;border:1.5px solid rgba(214,174,70,0.62);border-radius:6px;background:rgba(12,11,10,0.78);` +
    `display:flex;flex-direction:column;justify-content:space-between;padding:5px 14px">` +
    `<div style="display:flex;justify-content:space-between;font-family:Menlo,monospace;font-size:9px;color:#d6ae46;opacity:0.85"><span>100</span><span>75</span><span>50</span><span>25</span><span>0</span></div>` +
    `<div style="height:2px;background:repeating-linear-gradient(90deg,#d6ae46 0 2px,transparent 2px 10px);opacity:0.55"></div>` +
    `<div style="font-family:${FONT_CONDENSED};font-size:10px;letter-spacing:2px;text-align:center;color:#bfb49a">HIGH PRECISION MAGNETIC TAPE</div>` +
    `</div>` +
    `<div style="width:94px;display:flex;flex-direction:column;gap:5px;font-family:${FONT_BODY};font-size:9px;color:#d6cbb2;text-align:right;letter-spacing:0">` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">៤. ស្ទឹងសង្កែ</div>` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">៥. កំពង់សោម</div>` +
    `<div style="border-bottom:0.8px solid rgba(214,174,70,0.45);padding-bottom:2px">៦. ម្លប់ដូង</div>` +
    `</div>` +
    `</div>` +
    // BOTTOM FOOTER BAR
    `<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 12px;border-top:1px solid rgba(214,174,70,0.55);background:rgba(136,26,24,0.34);position:relative;z-index:2">` +
    `<span style="font-family:${FONT_HERITAGE};font-size:11px;color:#e4c468;letter-spacing:0">ផលិតកម្ម រស្មីហង្សមាស • វ៉ុលទី ៥៦៥</span>` +
    `<span style="font-family:${FONT_BODY};font-size:9px;color:#cfc4aa;letter-spacing:0">៦០ នាទី • SIDE A • ភ្នំពេញ</span>` +
    `</div>` +
    `</div>`
  );
}

/**
 * Native 512×128 Atlas WRAP cell for the 4 hardware/heritage goods without real packshots
 * (`canned_fish`, `kerosene`, `thread`, `battery`).
 */
function buildWrapCellHtml(spec) {
  const {
    bgColor,
    bgColor2,
    stripeColor,
    accentColor,
    textColor = "#efe8d4",
    rearBgColor = "#e2dac4",
    rearTextColor = "#1d1814",
    brandKh,
    subtitleKh,
    netWeightKh,
    originKh = "ផលិតនៅកម្ពុជា",
    ingredientsKh,
    barcode,
    motif = null,
    motifFrame = "oval",
    motifPos = "center center",
    emblemHtml = "",
    borderStyle = "classic",
    displayFont = FONT_DISPLAY,
  } = spec;

  const bandH = 9;
  const titleSize =
    brandKh.length > 22 ? 13 : brandKh.length > 16 ? 15 : brandKh.length > 11 ? 18 : 21;
  const visualHtml = motif
    ? motifImgHtml(motif, {
        optional: true,
        frame: motifFrame,
        objectPosition: motifPos,
        borderColor: accentColor,
        borderWidth: 1.1,
        style: "width:66px;height:66px;flex-shrink:0;",
      })
    : emblemHtml;

  const frontHalf =
    `<div style="position:relative;width:256px;height:128px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:radial-gradient(ellipse 85% 82% at 50% 48%,${bgColor2 ?? bgColor},${bgColor} 78%)">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor};flex-shrink:0"></div>` +
    kbachBorderSvg({
      width: 256,
      height: 128 - bandH * 2,
      color: accentColor,
      style: borderStyle,
      inset: 4,
      opacity: 0.72,
    }) +
    `<div style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px;padding:2px 9px;position:relative;z-index:2">` +
    visualHtml +
    `<div style="display:flex;flex-direction:column;align-items:${visualHtml ? "flex-start" : "center"};text-align:${visualHtml ? "left" : "center"};min-width:0;gap:1px">` +
    `<div style="font-family:${displayFont};font-size:${titleSize}px;line-height:1.28;letter-spacing:0;color:${textColor};text-shadow:${
      textColor === "#efe8d4" ? "0 1px 2px rgba(6,4,2,0.55)" : "0 1px 0 rgba(255,250,235,0.45)"
    }">${escapeHtml(brandKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9px;font-weight:700;line-height:1.32;letter-spacing:0;color:${accentColor}">${escapeHtml(subtitleKh)}</div>` +
    `<div style="font-family:${FONT_BODY};font-size:7.6px;line-height:1.3;letter-spacing:0;color:${textColor};opacity:0.86">${escapeHtml(netWeightKh)} • ${escapeHtml(originKh)}</div>` +
    `</div>` +
    `</div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor};flex-shrink:0"></div>` +
    `</div>`;

  const backHalf =
    `<div style="position:relative;width:256px;height:128px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
    `background:${rearBgColor};border-left:1px solid ${accentColor}">` +
    `<div style="height:${bandH}px;background:${stripeColor};border-bottom:1px solid ${accentColor};flex-shrink:0"></div>` +
    `<div style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:7px;padding:4px 9px;color:${rearTextColor};font-family:${FONT_BODY};font-size:6.8px;line-height:1.36;letter-spacing:0">` +
    `<div style="flex:1;display:flex;flex-direction:column;gap:2px;min-width:0">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:8.6px;line-height:1.3;color:${stripeColor}">${escapeHtml(brandKh)}</div>` +
    `<div style="opacity:0.88"><b>គ្រឿងផ្សំ៖</b> ${escapeHtml(ingredientsKh)}</div>` +
    `<div style="opacity:0.8">${escapeHtml(originKh)} • <b>${escapeHtml(netWeightKh)}</b></div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex-shrink:0">` +
    ean13Svg(cambodiaEan13(barcode), {
      width: 74,
      height: 29,
      fg: "#181410",
      bg: "#ece4d0",
      border: true,
    }) +
    `<span style="font-family:Menlo,monospace;font-size:6.2px;opacity:0.78">LOT 98-05</span>` +
    `</div>` +
    `</div>` +
    `<div style="height:${bandH}px;background:${stripeColor};border-top:1px solid ${accentColor};flex-shrink:0"></div>` +
    `</div>`;

  return `<div style="display:flex;width:512px;height:128px;overflow:hidden">${frontHalf}${backHalf}</div>`;
}

// ============================================================================
// 3. ALL 32 SHOP ATLAS WRAP CELLS (28 FULL-FRONT REAL PACKSHOTS + 4 HARDWARE)
// ============================================================================

const WRAP_DEFS = {
  fish_sauce: {
    realCrop: "leangleng_fish",
    heroMode: "extend-x",
    heroEase: 1.15,
    substrate: "gloss_label",
    wear: 0.34,
    stripeColor: "#1e4a7c",
    accentColor: "#e2bc3e",
    brandKh: "ទឹកត្រី លាង ឡេង",
    netWeightKh: "៧៥០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ត្រីកញ្ចាញ់ច្រាស់ ៧២%, អំបិលកំពត ២៥%, ស្ករត្នោត ៣%។",
    barcode: "884103300750",
  },
  soy_sauce: {
    realCrop: "leangleng_soy",
    heroMode: "extend-x",
    heroEase: 1.15,
    substrate: "gloss_label",
    wear: 0.34,
    stripeColor: "#1e1612",
    accentColor: "#e6be42",
    brandKh: "ទឹកស៊ីអ៊ីវ លាង ឡេង",
    netWeightKh: "៤៥០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "សណ្ដែកសៀងធម្មជាតិ អំបិល ទឹកស្អាត និងស្ករ។",
    barcode: "884103500700",
  },
  chili: {
    realCrop: "leangleng_chili",
    heroMode: "extend-x",
    heroEase: 1.15,
    edgeBgColor: "#b81a18",
    substrate: "gloss_label",
    wear: 0.32,
    stripeColor: "#1e1715",
    accentColor: "#dfb446",
    brandKh: "ទឹកម្ទេស លាង ឡេង",
    netWeightKh: "៤៧០ ក្រាម",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ម្ទេសស្រស់ ខ្ទឹមស ស្ករស អំបិល និងទឹកខ្មេះ។",
    barcode: "884201400250",
  },
  cooking_oil: {
    realCrop: "sokhak_oil_rice",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "gloss_label",
    wear: 0.32,
    stripeColor: "#1d5a2c",
    accentColor: "#e6c44c",
    rearBgColor: "#e6dfc6",
    brandKh: "ប្រេងឆា សុខៈ",
    netWeightKh: "១ លីត្រ",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ប្រេងកន្ទក់អង្ករធម្មជាតិសុទ្ធ ១០០% គ្មានកូឡេស្តេរ៉ុល។",
    barcode: "884201300100",
  },
  orange: {
    realCrop: "vattanac_lemon_tea",
    heroMode: "extend-x",
    heroEase: 1.14,
    edgeBgColor: "#ead018",
    substrate: "gloss_label",
    wear: 0.28,
    stripeColor: "#183e7c",
    accentColor: "#f0d470",
    brandKh: "វឌ្ឍនៈ តែក្រូចឆ្មារ",
    netWeightKh: "៣៣០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកបរិសុទ្ធ ស្ករ ទឹកក្រូចឆ្មារធម្មជាតិ និងតែបៃតង។",
    barcode: "884201600330",
  },
  beer: {
    realCrop: "angkor_beer_panel",
    heroMode: "extend-x",
    heroEase: 1.12,
    substrate: "gloss_label",
    wear: 0.3,
    stripeColor: "#22160f",
    accentColor: "#d8b24c",
    brandKh: "ស្រាបៀរអង្គរ",
    netWeightKh: "៣៣០ ម.ល.",
    originKh: "ព្រះសីហនុ • កម្ពុជា",
    ingredientsKh: "ទឹកបរិសុទ្ធ ស្រូវបាលី ផ្កាហ៊ុប ជាតិអាល់កុល ៥%។",
    barcode: "884200100330",
  },
  rice_spirit: {
    realCrop: "samai_rum",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "matte_paper",
    wear: 0.42,
    stripeColor: "#2c180c",
    accentColor: "#e2be68",
    brandKh: "ស្រា សម័យ",
    netWeightKh: "៧០០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "អង្ករដំណើប អំពៅធម្មជាតិ ដំបែបុរាណខ្មែរ និងទឹកស្អាត។",
    barcode: "884201800750",
  },
  condensed_milk: {
    realCrop: "angkor_milk_sweet",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "litho_tin",
    wear: 0.34,
    stripeColor: "#164e2e",
    accentColor: "#e4d898",
    brandKh: "ទឹកដោះគោស្រស់ អង្គរមីល",
    netWeightKh: "៣៩០ ក្រាម",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកដោះគោស្រស់ ១០០% ស្ករស និងវីតាមីន A, D3។",
    barcode: "884103700390",
  },
  coffee: {
    realCrop: "mondulkiri_3in1",
    heroMode: "extend-x",
    heroEase: 1.12,
    edgeBgColor: "#482268",
    substrate: "gloss_label",
    wear: 0.34,
    stripeColor: "#3c1c4e",
    accentColor: "#e2be58",
    brandKh: "កាហ្វេ មណ្ឌលគិរី",
    netWeightKh: "៣២០ ក្រាម",
    originKh: "មណ្ឌលគិរី • កម្ពុជា",
    ingredientsKh: "គ្រាប់កាហ្វេមណ្ឌលគិរីសុទ្ធ ក្រែម និងស្ករស។",
    barcode: "884101600200",
  },
  hair_oil: {
    realCrop: "bodia_oil_tube",
    heroMode: "extend-x",
    heroEase: 1.14,
    edgeBgColor: "#5e7246",
    substrate: "gloss_label",
    wear: 0.34,
    stripeColor: "#2e3d24",
    accentColor: "#dfc068",
    brandKh: "ប្រេងក្រអូប បូឌា",
    netWeightKh: "១៥០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ប្រេងស្លឹកគ្រៃធម្មជាតិសុទ្ធ ប្រេងដូង និងរុក្ខជាតិខ្មែរ។",
    barcode: "884200700150",
  },
  balm: {
    realCrop: "ppm_kinal_balm",
    heroMode: "extend-y",
    heroEase: 1.12,
    substrate: "gloss_label",
    wear: 0.34,
    stripeColor: "#144886",
    accentColor: "#e6c858",
    brandKh: "ប្រេងកូឡា គីណាល់ ភីភីអឹម",
    netWeightKh: "៣០ ក្រាម",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ម៉ង់តុល កំបោរ ប្រេងស្លឹកគ្រៃ និងឱសថបុរាណភ្នំពេញ PPM។",
    barcode: "884102200024",
  },
  talc: {
    realCrop: "krukhmer_balm",
    heroMode: "cover",
    substrate: "litho_tin",
    wear: 0.38,
    stripeColor: "#2a1e14",
    accentColor: "#e4c468",
    brandKh: "ប្រេងរឹត គ្រូខ្មែរ",
    netWeightKh: "១០០ ក្រាម",
    originKh: "សៀមរាប • កម្ពុជា",
    ingredientsKh: "រុក្ខជាតិឱសថបុរាណខ្មែរ ប្រេងក្រអូបធម្មជាតិ និងក្រមួនឃ្មុំ។",
    barcode: "884102900100",
  },
  shampoo: {
    realCrop: "bodia_shampoo_lbl",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "gloss_label",
    wear: 0.3,
    stripeColor: "#28160e",
    accentColor: "#d8b454",
    brandKh: "សាប៊ូកក់សក់ បូឌា",
    netWeightKh: "៤០០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ចំរាញ់ប្រទាលកន្ទុយក្រពើ អង្ករខ្មែរ និងប្រេងដូងធម្មជាតិ។",
    barcode: "884103100350",
  },
  vinegar: {
    realCrop: "leangleng_vinegar",
    heroMode: "extend-x",
    heroEase: 1.15,
    edgeBgColor: "#267e3e",
    substrate: "matte_paper",
    wear: 0.36,
    stripeColor: "#9c221a",
    accentColor: "#e8d262",
    brandKh: "ទឹកខ្មេះ លាង ឡេង",
    netWeightKh: "៧៥០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកខ្មេះអង្ករធម្មជាតិ ១០% និងទឹកបរិសុទ្ធ។",
    barcode: "884201700700",
  },
  soda: {
    realCrop: "ize_cola_strip",
    heroMode: "cover",
    substrate: "gloss_label",
    wear: 0.28,
    stripeColor: "#9c1616",
    accentColor: "#e8e0ce",
    brandKh: "អាយស៍ កូឡា",
    netWeightKh: "៣៣០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកបរិសុទ្ធ ស្ករស ឧស្ម័នកាបូនិច រសជាតិកូឡា។",
    barcode: "884201500330",
  },
  canned_fish: {
    substrate: "litho_tin",
    wear: 0.38,
    bgColor: "#961c1a",
    bgColor2: "#b02420",
    stripeColor: "#1a5032",
    accentColor: "#dfb84c",
    brandKh: "ត្រីខកំប៉ុង ក្រយា",
    subtitleKh: "ត្រីខក្នុងទឹកប៉េងប៉ោះ",
    netWeightKh: "១៥៥ ក្រាម",
    originKh: "កំពត • កម្ពុជា",
    ingredientsKh: "ត្រីសាឌីនស្រស់ ៦២%, ទឹកប៉េងប៉ោះខាប់, អំបិល, ប្រេងឆា។",
    barcode: "884103600155",
    motif: "sardines_tomato.png",
  },
  engine_oil: {
    realCrop: "tela_lubricant_top",
    heroMode: "cover",
    substrate: "litho_tin",
    wear: 0.44,
    stripeColor: "#a41e18",
    accentColor: "#e6d868",
    brandKh: "ប្រេងរំអិល កម្ពុជាតេលា",
    netWeightKh: "១ លីត្រ",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ប្រេងរំអិលសុទ្ធសម្រាប់ម៉ាស៊ីនម៉ាស៊ូត និងម៉ូតូ ២ តង់។",
    barcode: "884202500100",
  },
  kerosene: {
    substrate: "litho_tin",
    wear: 0.52,
    bgColor: "#c29424",
    bgColor2: "#d4a630",
    stripeColor: "#a02018",
    accentColor: "#241a10",
    textColor: "#1e1610",
    rearBgColor: "#dcd2b8",
    brandKh: "ប្រេងកាត តេលា",
    subtitleKh: "ប្រេងកាតចង្កៀងប្រើក្នុងផ្ទះ",
    netWeightKh: "១ លីត្រ",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ប្រេងកាតចម្រាញ់បរិសុទ្ធ ភ្លឺច្បាស់ ឆេះស្មើ គ្មានផ្សែង។",
    barcode: "884104000100",
    emblemHtml: telaStarEmblemSvg(48, "#a42018", "#ebe2ca"),
    borderStyle: "tin",
  },
  cough_syrup: {
    realCrop: "ppm_caltoux_box",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "matte_paper",
    wear: 0.36,
    stripeColor: "#1c5a2c",
    accentColor: "#e4d46c",
    brandKh: "ឱសថក្អក កាល់ទូ ភីភីអឹម",
    netWeightKh: "១០០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកថ្នាំបំបាត់ក្អកស្ងួត CALTOUX ផលិតដោយឱសថភ្នំពេញ PPM។",
    barcode: "884200900150",
  },
  perfume: {
    realCrop: "senteurs_oil_horiz",
    heroMode: "extend-y",
    heroEase: 1.14,
    edgeBgColor: "#6d802c",
    substrate: "matte_paper",
    wear: 0.34,
    stripeColor: "#42521c",
    accentColor: "#d8c468",
    brandKh: "ប្រេងក្រអូប សង់ទ័រដ៍អង្គរ",
    netWeightKh: "២០០ ម.ល.",
    originKh: "សៀមរាប • កម្ពុជា",
    ingredientsKh: "ប្រេងក្រអូបស្លឹកគ្រៃ ប្រេងខ្យល់ និងរុក្ខជាតិធម្មជាតិខ្មែរ។",
    barcode: "884201900200",
  },
  thread: {
    substrate: "matte_paper",
    wear: 0.38,
    bgColor: "#e4dcc6",
    bgColor2: "#ece4d0",
    stripeColor: "#1b3868",
    accentColor: "#9c201a",
    textColor: "#182848",
    rearBgColor: "#e2dac4",
    brandKh: "អំបោះដេរ ចតុមុខ",
    subtitleKh: "កប្បាសមាំល្អ • លេខ ៤០",
    netWeightKh: "៥០០ ម.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "អំបោះកប្បាស ១០០% មិនងាយដាច់ សម្រាប់ដេរសម្លៀកបំពាក់។",
    barcode: "884203100500",
    emblemHtml: needleFanSvg(54, 40, "#1b3868", "#d2aa44"),
  },
  sweets: {
    realCrop: "thnot_cashew",
    heroMode: "extend-x",
    heroEase: 1.15,
    substrate: "waxed_carton",
    wear: 0.36,
    stripeColor: "#7a4e1c",
    accentColor: "#e0be58",
    rearBgColor: "#e4dcc6",
    brandKh: "គ្រាប់ស្វាយចន្ទី ត្នោត",
    netWeightKh: "១៥០ ក្រាម",
    originKh: "កំពង់ស្ពឺ • កម្ពុជា",
    ingredientsKh: "គ្រាប់ស្វាយចន្ទីលីង ស្ករត្នោតធម្មជាតិកំពង់ស្ពឺ និងអំបិល។",
    barcode: "884203200500",
  },
  palm_sugar: {
    realCrop: "sovannak_palm",
    heroMode: "extend-x",
    heroEase: 1.15,
    substrate: "matte_paper",
    wear: 0.38,
    stripeColor: "#2d5a20",
    accentColor: "#e6cf62",
    brandKh: "ស្ករត្នោត សុវណ្ណៈ",
    netWeightKh: "៥០០ ក្រាម",
    originKh: "កំពង់ស្ពឺ • កម្ពុជា",
    ingredientsKh: "ទឹកត្នោតធម្មជាតិ ១០០% គ្មានសារធាតុរក្សាទុក។",
    barcode: "884203300500",
  },
  pickles: {
    realCrop: "khmer_pickles_pepper",
    heroMode: "extend-x",
    heroEase: 1.15,
    substrate: "gloss_label",
    wear: 0.36,
    stripeColor: "#8a1e1a",
    accentColor: "#d8be68",
    brandKh: "ជ្រក់ម្រេចកំពត គីរម្យ",
    netWeightKh: "៣០ ក្រាម",
    originKh: "កំពត • កម្ពុជា",
    ingredientsKh: "ម្រេចកំពតស្រស់ ស្ករត្នោត ទឹកខ្មេះសរីរាង្គ និងអំបិលកំពត។",
    barcode: "884203400500",
  },
  prahok: {
    realCrop: "khmer_prahok_strong",
    heroMode: "extend-x",
    heroEase: 1.12,
    substrate: "matte_paper",
    wear: 0.42,
    stripeColor: "#543018",
    accentColor: "#e4c468",
    brandKh: "ប្រហុកម្សៅ គីរម្យ",
    netWeightKh: "៧០ ក្រាម",
    originKh: "សៀមរាប • កម្ពុជា",
    ingredientsKh: "ប្រហុកត្រីរៀលបឹងទន្លេសាប ៨២% និងអំបិលសមុទ្រកំពត ១៨%។",
    barcode: "884203500500",
  },
  tea: {
    realCrop: "confirel_tea_wide",
    heroMode: "cover",
    substrate: "litho_tin",
    wear: 0.34,
    stripeColor: "#245c2a",
    accentColor: "#c89624",
    brandKh: "តែរុក្ខជាតិ គីរម្យ",
    netWeightKh: "៥០ ក្រាម",
    originKh: "កំពត • កម្ពុជា",
    ingredientsKh: "ស្លឹកគ្រៃ ម្រេចកំពត និងរុក្ខជាតិសរីរាង្គកម្ពុជា។",
    barcode: "884101900200",
  },
  biscuits: {
    realCrop: "angkor_cookies",
    heroMode: "cover",
    substrate: "litho_tin",
    wear: 0.36,
    stripeColor: "#7a1a18",
    accentColor: "#d8b24c",
    brandKh: "នំអង្គរ សៀមរាប",
    netWeightKh: "៤៥៤ ក្រាម",
    originKh: "សៀមរាប • កម្ពុជា",
    ingredientsKh: "ម្សៅស្រូវសាលី ប័រសុទ្ធ គ្រាប់ស្វាយចន្ទី និងស្ករត្នោត។",
    barcode: "884104100454",
  },
  battery: {
    substrate: "litho_tin",
    wear: 0.4,
    bgColor: "#181718",
    bgColor2: "#282628",
    stripeColor: "#a41e1a",
    accentColor: "#dcb442",
    brandKh: "ថ្មពិល អង្គរ",
    subtitleKh: "កម្លាំងខ្លាំង • + ១.៥ វ៉ុល -",
    netWeightKh: "D-CELL 1.5V",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ថ្មពិលកាបូនស័ង្កសី ១.៥ វ៉ុល ប្រើបានយូរសម្រាប់វិទ្យុ និងពិល។",
    barcode: "884202400015",
    emblemHtml: batteryBoltSvg(48, "#e0b840", "#a81e1a"),
    borderStyle: "tin",
  },
  grease: {
    realCrop: "tela_lubricant_jugs",
    heroMode: "cover",
    substrate: "litho_tin",
    wear: 0.46,
    stripeColor: "#164428",
    accentColor: "#e0b234",
    brandKh: "ប្រេងម៉ាស៊ីន តេលា ថែលណឺជី",
    netWeightKh: "៥០០ ក្រាម",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ប្រេង និងខាញ់រំអិលកម្ពុជាតេលា ធន់កម្ដៅខ្ពស់សម្រាប់យានយន្ត។",
    barcode: "884203800500",
  },
  coconut: {
    realCrop: "cambodia_water_lbl",
    heroMode: "extend-x",
    heroEase: 1.14,
    edgeBgColor: "#145ca6",
    substrate: "gloss_label",
    wear: 0.3,
    stripeColor: "#0e3e7c",
    accentColor: "#c8e0f4",
    brandKh: "ទឹកពិសា កម្ពុជា",
    netWeightKh: "៥០០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ទឹកពិសាបរិសុទ្ធចម្រោះតាមស្តង់ដារអឺរ៉ុប ខេមបូឌា បេវើរីជីស។",
    barcode: "884203900330",
  },
  lotion: {
    realCrop: "bodia_lotion",
    heroMode: "extend-x",
    heroEase: 1.15,
    cropFilter: "contrast(1.18) saturate(1.24) brightness(0.92)",
    substrate: "gloss_label",
    wear: 0.3,
    stripeColor: "#5c2e44",
    accentColor: "#ead6dc",
    brandKh: "ឡេលាបខ្លួន បូឌា",
    netWeightKh: "៣២០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "ចំរាញ់អង្ករខ្មែរ ផ្កាឈូក និងវីតាមីន E ជួយថែស្បែកទន់ភ្លឺ។",
    barcode: "884204000200",
  },
  alcohol: {
    realCrop: "kinal_mint",
    heroMode: "extend-x",
    heroEase: 1.14,
    substrate: "matte_paper",
    wear: 0.36,
    stripeColor: "#0e3c72",
    accentColor: "#dce8f4",
    brandKh: "អាល់កុលជីអង្កាម គីណាល់",
    netWeightKh: "៦០ ម.ល.",
    originKh: "ភ្នំពេញ • កម្ពុជា",
    ingredientsKh: "អាល់កុលជីអង្កាម ៨០% ផលិតដោយក្រុមហ៊ុនឱសថភ្នំពេញ PPM។",
    barcode: "884102100250",
  },
};

// ============================================================================
// 4. ALL 32 SHOP ATLAS FACE CELLS (REAL CAMBODIAN PACKSHOTS + KHMER SHOP CARDS)
// ============================================================================

async function buildAtlasFaceItems() {
  const items = [];
  for (let i = 0; i < FACE_SPECS.length; i++) {
    const [key] = FACE_SPECS[i];
    const [, , w, h] = faceRect(i);
    if (key === "calendar") continue; // Populated directly from upgraded May 1998 calendar!

    let item;
    switch (key) {
      case "cig_red":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "angkor_cig",
            heroMode: "cover",
          }),
        };
        break;
      case "cig_blue":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "ara_cig",
            heroMode: "cover",
          }),
        };
        break;
      case "matches":
        item = {
          substrate: "matte_paper",
          wear: 0.44,
          misregister: 0.5,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
            `background:linear-gradient(155deg,#dcaf3e,#c89624 68%,#ae7e18);padding:10px 12px;color:#1d1712">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#9e2218",
              accentColor: "#1d1712",
              style: "classic",
              inset: 5,
            }) +
            `<div style="display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2">` +
            `<span style="font-family:${FONT_DISPLAY};font-size:21px;line-height:1.25;letter-spacing:0;color:#8e1a14">ឈើគូស អង្គរ</span>` +
            `<span style="padding:1px 6px;background:#9e2218;color:#efe5cc;font-family:${FONT_BODY};font-size:8px;letter-spacing:0;border-radius:2px">៤៥ ដើម</span>` +
            `</div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;position:relative;z-index:2">` +
            royalElephantSvg(94, 68, "#1d1712", "#9e2218") +
            `<div style="flex:1;display:flex;flex-direction:column;gap:3px;font-family:${FONT_BODY};font-size:8.5px;line-height:1.36;letter-spacing:0">` +
            `<div style="font-weight:700;color:#1d1712">ឈើគូសសុវត្ថិភាព</div>` +
            `<div style="color:#462e18">រោងចក្រភ្នំពេញ</div>` +
            ean13Svg(cambodiaEan13("884101500045"), {
              width: 72,
              height: 24,
              fg: "#181410",
              bg: "#ebe2c8",
              border: true,
            }) +
            `</div></div>` +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;text-align:center;color:#342212;border-top:0.8px solid rgba(158,34,24,0.45);padding-top:3px;letter-spacing:0;position:relative;z-index:2">ផលិតនៅកម្ពុជា • រក្សាទុកកន្លែងស្ងួត</div>` +
            `</div>`,
        };
        break;
      case "noodles_red":
        item = {
          substrate: "foil_pouch",
          wear: 0.26,
          html: await buildRealFullPouchHtml({
            width: w,
            height: h,
            cropKey: "meechiet_beef",
            crimpSide: "lr",
            crimpColor: "#8c1a22",
            heroMode: "extend-x",
            heroEase: 1.14,
          }),
        };
        break;
      case "noodles_yellow":
        item = {
          substrate: "foil_pouch",
          wear: 0.26,
          html: await buildRealFullPouchHtml({
            width: w,
            height: h,
            cropKey: "meechiet_pork",
            crimpSide: "lr",
            crimpColor: "#c88e1c",
            heroMode: "extend-x",
            heroEase: 1.14,
          }),
        };
        break;
      case "soap":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "bodia_soap",
            heroMode: "extend-x",
            heroEase: 1.14,
          }),
        };
        break;
      case "incense":
        item = {
          substrate: "matte_paper",
          wear: 0.44,
          misregister: 0.5,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
            `padding:10px 6px;background:linear-gradient(180deg,#9a1e18,#7e1612 60%,#64100d);color:#ebd078;text-align:center">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#dfb84c",
              accentColor: "#f0d478",
              style: "angkor",
              inset: 4,
              opacity: 0.9,
            }) +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;line-height:1.3;letter-spacing:0;color:#f0d47a;border-bottom:0.8px solid rgba(223,184,76,0.65);padding-bottom:3px;width:86%;position:relative;z-index:2">ឈើចន្ទន៍គ្រឹស្នា</div>` +
            `<div style="display:flex;flex-direction:column;align-items:center;gap:6px;position:relative;z-index:2">` +
            motifImgHtml("naga_emblem.png", {
              optional: true,
              frame: "circle",
              borderColor: "#dfb84c",
              borderWidth: 1.2,
              style: "width:48px;height:48px;",
            }) +
            `<div style="font-family:${FONT_HERITAGE};font-size:15px;line-height:1.42;letter-spacing:0;color:#f4dd92;text-shadow:0 1px 3px rgba(12,4,2,0.65)">ធូបក្រអូប<br/>អង្គរ</div>` +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;line-height:1.36;letter-spacing:0;color:#e6c878">ក្លិនក្រអូបជាប់យូរ<br/>១០០ ដើម</div>` +
            `</div>` +
            `<div style="font-family:${FONT_BODY};font-size:7px;line-height:1.3;letter-spacing:0;color:#e4c472;border-top:0.8px solid rgba(223,184,76,0.6);padding-top:3px;width:86%;position:relative;z-index:2">ភ្នំពេញ • កម្ពុជា</div>` +
            `</div>`,
        };
        break;
      case "candles":
        item = {
          substrate: "waxed_carton",
          wear: 0.42,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
            `padding:10px 8px;background:linear-gradient(180deg,#e6dec6,#dbd0b4 62%,#cec09e);color:#241812;text-align:center">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#941e18",
              accentColor: "#c88e20",
              style: "classic",
              inset: 4,
              opacity: 0.85,
            }) +
            `<div style="width:90%;padding:3px 4px;background:#941e18;color:#efe4c6;font-family:${FONT_BODY};font-size:8px;letter-spacing:0;position:relative;z-index:2">ក្រមួនឃ្មុំធម្មជាតិ</div>` +
            `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;position:relative;z-index:2">` +
            beeswaxCandleSvg(50, 70) +
            `<div style="font-family:${FONT_DISPLAY};font-size:17px;line-height:1.3;letter-spacing:0;color:#8e1a14">ទៀនក្រមួន<br/>ភ្នំពេញ</div>` +
            `<div style="font-family:${FONT_BODY};font-size:8px;color:#4a341c;letter-spacing:0">១២ ដើម • ឆេះយូរ</div>` +
            `</div>` +
            `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;position:relative;z-index:2">` +
            ean13Svg(cambodiaEan13("884204100012"), {
              width: 76,
              height: 22,
              fg: "#181410",
              bg: "#eee6d2",
              border: true,
            }) +
            `<span style="font-family:${FONT_BODY};font-size:7px;color:#4a3826;letter-spacing:0">ផលិតនៅកម្ពុជា</span>` +
            `</div></div>`,
        };
        break;
      case "washing_powder":
        item = {
          substrate: "matte_paper",
          wear: 0.36,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "ecosaart_detergent",
            heroMode: "extend-y",
            heroEase: 1.12,
          }),
        };
        break;
      case "tea_box":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "confirel_tea_center",
            heroMode: "extend-y",
            heroEase: 1.12,
            edgeBgColor: "#e6e4dc",
          }),
        };
        break;
      case "toothpaste":
        item = {
          substrate: "waxed_carton",
          wear: 0.3,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;align-items:stretch;` +
            `background:linear-gradient(96deg,#9e1b18 0%,#b4221e 62%,#e6e0d2 62.6%,#ddd6c4 100%)">` +
            `<div style="width:148px;padding:6px 8px 6px 14px;display:flex;flex-direction:column;justify-content:center;gap:4px;color:#f0e9d6">` +
            `<div style="font-family:${FONT_DISPLAY};font-size:17px;line-height:1.38;letter-spacing:0;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,0.48)">ញញឹមខ្មែរ</div>` +
            `<div style="font-family:${FONT_BODY};font-size:8.2px;line-height:1.35;letter-spacing:0;white-space:nowrap;color:#edd69c">ថ្នាំដុសធ្មេញ • ជីអង្កាម</div>` +
            `</div>` +
            `<div style="flex:1;padding:6px 11px 6px 6px;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;color:#1b4834">` +
            `<span style="padding:1px 6px;background:#24704e;color:#eef2e6;font-family:${FONT_BODY};font-size:7.2px;font-weight:700;line-height:1.35;letter-spacing:0;border-radius:2px">១៥០ ក្រាម</span>` +
            ean13Svg(cambodiaEan13("884102500150"), {
              width: 60,
              height: 20,
              fg: "#181410",
              bg: "#ebe4d2",
              showDigits: false,
              border: true,
            }) +
            `<span style="font-family:${FONT_BODY};font-size:6.8px;line-height:1.3;letter-spacing:0;white-space:nowrap">ផលិតនៅកម្ពុជា</span>` +
            `</div></div>`,
        };
        break;
      case "medicine":
        item = {
          substrate: "matte_paper",
          wear: 0.36,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "kinal_box",
            heroMode: "extend-x",
            heroEase: 1.15,
          }),
        };
        break;
      case "razor":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
            `background:linear-gradient(145deg,#1d3a68,#142a4e 65%,#0e1e3a);padding:9px 11px;color:#e6e8ec">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#c2c6ca",
              accentColor: "#a6201a",
              style: "tin",
              inset: 4,
            }) +
            `<div style="display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2">` +
            `<span style="font-family:${FONT_DISPLAY};font-size:19px;line-height:1.25;letter-spacing:0;color:#eef0f2">កាំបិតកោរ បាយ័ន</span>` +
            `<span style="padding:1px 6px;background:#a6201a;color:#f0e6d2;font-family:${FONT_BODY};font-size:8px;letter-spacing:0;border-radius:2px">៥ សន្លឹក</span>` +
            `</div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;position:relative;z-index:2">` +
            razorBladeSvg(96, 48) +
            `<div style="flex:1;display:flex;flex-direction:column;gap:2px;font-family:${FONT_BODY};font-size:8px;line-height:1.35;color:#cfd4da;letter-spacing:0">` +
            `<div style="font-weight:700;color:#e2c060">ដែកអ៊ីណុកមុតស្រួច</div>` +
            `<div>BAYON STAINLESS</div>` +
            `<div>ភ្នំពេញ • កម្ពុជា</div>` +
            `</div></div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;border-top:0.8px solid rgba(198,204,212,0.4);padding-top:3px;position:relative;z-index:2">` +
            `<span style="font-family:${FONT_BODY};font-size:7.2px;color:#b8c0ca;letter-spacing:0">ផលិតនៅកម្ពុជា</span>` +
            ean13Svg(cambodiaEan13("884102600005"), {
              width: 68,
              height: 22,
              fg: "#181410",
              bg: "#ebe4d2",
              showDigits: false,
              border: true,
            }) +
            `</div></div>`,
        };
        break;
      case "cassette_a":
        item = {
          substrate: "waxed_carton",
          wear: 0.36,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "rhm_vol539",
            heroMode: "extend-y",
            heroEase: 1.12,
            edgeBgColor: "#1a1418",
          }),
        };
        break;
      case "cassette_b":
        item = {
          substrate: "waxed_carton",
          wear: 0.36,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "rhm_vol565",
            heroMode: "cover",
            heroPos: "top",
          }),
        };
        break;
      case "biscuit_box":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "angkor_cookies",
            heroMode: "cover",
          }),
        };
        break;
      case "snacks":
        item = {
          substrate: "foil_pouch",
          wear: 0.28,
          html: await buildRealFullPouchHtml({
            width: w,
            height: h,
            cropKey: "lyly_crackers_flat",
            crimpSide: "tb",
            crimpColor: "#4886be",
            heroMode: "cover",
          }),
        };
        break;
      case "dried_squid":
        item = {
          substrate: "foil_pouch",
          wear: 0.28,
          html: await buildRealFullPouchHtml({
            width: w,
            height: h,
            cropKey: "lyly_squid",
            crimpSide: "tb",
            crimpColor: "#1e7a28",
            heroMode: "cover",
          }),
        };
        break;
      case "shrimp_crackers":
        item = {
          substrate: "foil_pouch",
          wear: 0.28,
          html: await buildRealFullPouchHtml({
            width: w,
            height: h,
            cropKey: "lyly_durian_bag",
            crimpSide: "tb",
            crimpColor: "#448a62",
            heroMode: "cover",
          }),
        };
        break;
      case "hair_dye":
        item = {
          substrate: "waxed_carton",
          wear: 0.34,
          html: await buildRealFullBoxHtml({
            width: w,
            height: h,
            cropKey: "bodia_body_wash_lbl",
            heroMode: "extend-x",
            heroEase: 1.14,
          }),
        };
        break;
      case "spark_plug":
        item = {
          substrate: "waxed_carton",
          wear: 0.4,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
            `padding:8px 7px;background:linear-gradient(180deg,#e4dcc8 0%,#d8ceb8 68%,#cac0a8 100%);color:#1c1814;text-align:center">` +
            `<div style="width:100%;padding:5px 4px;background:#9e1e18;color:#f2e6c8;border-bottom:2px solid #e0b034">` +
            `<div style="font-family:${FONT_CONDENSED};font-size:13px;font-weight:700;letter-spacing:1.4px">SOKIMEX</div>` +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;letter-spacing:0">BP6HS • ម៉ូតូ</div>` +
            `</div>` +
            `<div style="display:flex;flex-direction:column;align-items:center;gap:4px">` +
            sparkPlugSvg(44, 96) +
            `<div style="font-family:${FONT_DISPLAY};font-size:15px;line-height:1.28;letter-spacing:0;color:#8e1a14">ប៊ូហ្ស៊ីម៉ូតូ<br/>សូគីម៉ិច</div>` +
            `</div>` +
            `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;width:100%">` +
            ean13Svg(cambodiaEan13("884204300001"), {
              width: 82,
              height: 22,
              fg: "#181410",
              bg: "#efe8d6",
              showDigits: false,
              border: true,
            }) +
            `<span style="font-family:${FONT_BODY};font-size:7px;color:#3c3024;letter-spacing:0">១ គ្រាប់ • ភ្នំពេញ</span>` +
            `</div></div>`,
        };
        break;
      case "needles":
        item = {
          substrate: "matte_paper",
          wear: 0.4,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
            `background:linear-gradient(150deg,#e4dcc6,#d8ceba);padding:10px 12px;color:#182848">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#1a325c",
              accentColor: "#9c201a",
              style: "classic",
              inset: 5,
            }) +
            `<div style="display:flex;align-items:center;justify-content:space-between;position:relative;z-index:2">` +
            `<span style="font-family:${FONT_DISPLAY};font-size:19px;line-height:1.28;letter-spacing:0;color:#1a325c">ម្ជុលដេរ ចតុមុខ</span>` +
            `<span style="padding:1px 6px;background:#9c201a;color:#efe5ce;font-family:${FONT_BODY};font-size:8px;letter-spacing:0">២០ ដើម</span>` +
            `</div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;position:relative;z-index:2">` +
            needleFanSvg(76, 54, "#1a325c", "#d2aa44") +
            `<div style="flex:1;font-family:${FONT_BODY};font-size:8.5px;line-height:1.4;letter-spacing:0;color:#2c3648">` +
            `<div style="font-weight:700;color:#9c201a">ម្ជុលដែកថែបមុតស្រួច</div>` +
            `<div>ទំហំលេខ ៣ – ៩ ចម្រុះ</div>` +
            `<div>ភ្នំពេញ • កម្ពុជា</div>` +
            `</div></div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;border-top:0.8px solid rgba(26,50,92,0.38);padding-top:3px;position:relative;z-index:2">` +
            `<span style="font-family:${FONT_BODY};font-size:7.5px;letter-spacing:0">CHAKTOMUK NEEDLES</span>` +
            ean13Svg(cambodiaEan13("884204400020"), {
              width: 68,
              height: 20,
              fg: "#181410",
              bg: "#efe8d4",
              showDigits: false,
              border: true,
            }) +
            `</div></div>`,
        };
        break;
      case "notebook":
        item = {
          substrate: "matte_paper",
          wear: 0.48,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;` +
            `background:linear-gradient(155deg,#285282,#1e4068 65%,#163050);color:#ebe4d0">` +
            `<div style="width:16px;height:100%;background:linear-gradient(90deg,#121a28,#223044 65%,#121a28);border-right:1px solid rgba(235,224,196,0.3);flex-shrink:0"></div>` +
            `<div style="flex:1;padding:12px 10px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;position:relative">` +
            kbachBorderSvg({
              width: w - 16,
              height: h,
              color: "#d6b868",
              style: "classic",
              inset: 5,
              opacity: 0.72,
            }) +
            `<div style="position:relative;z-index:2">` +
            `<div style="font-family:${FONT_HERITAGE};font-size:15px;line-height:1.34;letter-spacing:0;color:#f0dca0">សៀវភៅសរសេរ</div>` +
            `<div style="font-family:${FONT_DISPLAY};font-size:19px;line-height:1.28;letter-spacing:0;color:#f2ecdc">អង្គរ</div>` +
            `</div>` +
            angkorCrestSvg({ width: 66, height: 28, color: "#dec06a", opacity: 0.85 }) +
            `<div style="width:94%;padding:7px 8px;background:#e4dcc4;border:1px solid #8a7448;border-radius:2px;color:#221c16;text-align:left;` +
            `font-family:${FONT_BODY};font-size:8px;line-height:1.6;letter-spacing:0;position:relative;z-index:2">` +
            `<div style="border-bottom:0.7px dotted #685844">ឈ្មោះ៖ <span style="font-family:${FONT_HAND};color:#1d345a">សុខា</span></div>` +
            `<div style="border-bottom:0.7px dotted #685844">ថ្នាក់៖ <span style="font-family:${FONT_HAND};color:#1d345a">ទី ៦ ក</span></div>` +
            `<div>សាលា៖ ......................</div>` +
            `</div>` +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;color:#d6cbb0;letter-spacing:0;position:relative;z-index:2">១០០ ទំព័រ • ក្រសួងអប់រំ កម្ពុជា</div>` +
            `</div></div>`,
        };
        break;
      case "lottery":
        item = {
          substrate: "matte_paper",
          wear: 0.4,
          misregister: 0.5,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;align-items:stretch;` +
            `background:radial-gradient(ellipse 90% 80% at 50% 50%,#ebe0c0,#decda2 78%);color:#1e1812">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#981e18",
              accentColor: "#1b3a6c",
              style: "guilloche",
              inset: 4,
              opacity: 0.88,
            }) +
            `<div style="flex:1;padding:9px 12px;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2">` +
            `<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:0.9px solid rgba(152,30,24,0.45);padding-bottom:3px">` +
            `<span style="font-family:${FONT_DISPLAY};font-size:16px;line-height:1.25;letter-spacing:0;color:#8e1a14">ឆ្នោតជាតិកម្ពុជា</span>` +
            `<span style="padding:1px 6px;background:#1b3a6c;color:#f0e4c2;font-family:${FONT_BODY};font-size:8.5px;font-weight:700;letter-spacing:0">៥០០ រៀល</span>` +
            `</div>` +
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">` +
            `<div style="display:flex;flex-direction:column;gap:1px">` +
            `<span style="font-family:${FONT_BODY};font-size:7.6px;color:#3c3024;letter-spacing:0">លេខឆ្នោតសំណាង • ឧសភា ១៩៩៨</span>` +
            `<span style="font-family:Menlo,Consolas,monospace;font-size:19px;font-weight:700;letter-spacing:2.4px;color:#921a16">481927</span>` +
            `</div>` +
            ministrySealSvg({ regNo: "98-05", color: "#1b3a6c", size: 36, label: "ឆ្នោត" }) +
            `</div>` +
            `<div style="display:flex;justify-content:space-between;font-family:${FONT_BODY};font-size:7px;color:#4a3c2c;letter-spacing:0">` +
            `<span>ក្រសួងសេដ្ឋកិច្ច និងហិរញ្ញវត្ថុ</span><span>ភ្នំពេញ • កម្ពុជា</span>` +
            `</div></div></div>`,
        };
        break;
      case "face_powder":
        item = {
          substrate: "litho_tin",
          wear: 0.34,
          circular: true,
          html: buildRealSenteursLidHtml({ width: w, height: h }),
        };
        break;
      case "watch_box":
        item = {
          substrate: "matte_paper",
          wear: 0.36,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
            `padding:14px 12px;background:radial-gradient(circle at 50% 44%,#223254 0%,#141f38 68%,#0d1426 100%);color:#e8dcb8;text-align:center">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#d8b44c",
              style: "classic",
              inset: 7,
              opacity: 0.82,
            }) +
            `<div style="font-family:${FONT_CONDENSED};font-size:11px;letter-spacing:2.4px;color:#d8b44c;position:relative;z-index:2">PHNOM PENH HORLOGERIE</div>` +
            watchDialSvg(94, "#d8b44c") +
            `<div style="display:flex;flex-direction:column;gap:2px;position:relative;z-index:2">` +
            `<div style="font-family:${FONT_HERITAGE};font-size:18px;line-height:1.3;letter-spacing:0;color:#efe4c4">នាឡិកាដៃ ភ្នំពេញ</div>` +
            `<div style="font-family:${FONT_BODY};font-size:8.5px;color:#cbb886;letter-spacing:0">គុណភាពល្អ • ធានា ១ ឆ្នាំ</div>` +
            `</div></div>`,
        };
        break;
      case "teeth_chart": {
        let teethSvg = "";
        for (const [cy, dir] of [
          [76, 1],
          [148, -1],
        ]) {
          for (let k = 0; k < 8; k++) {
            const a = Math.PI * (0.14 + (k / 7) * 0.72);
            const tx = 86 - Math.cos(a) * 58;
            const ty = cy - dir * Math.sin(a) * 28;
            const num = "១២៣៤៥៦៧៨"[k];
            teethSvg +=
              `<g transform="translate(${tx.toFixed(1)},${ty.toFixed(1)})">` +
              `<path d="M-7 -6 Q0 -10 7 -6 Q8 1 4 9 Q0 4 -4 9 Q-8 1 -7 -6 Z" fill="#efe9d8" stroke="#5a382c" stroke-width="1"/>` +
              `<text x="0" y="${dir > 0 ? -12 : 17}" text-anchor="middle" fill="#6e241e" font-family="${escapeHtml(FONT_BODY)}" font-size="7.5">${num}</text>` +
              `</g>`;
          }
        }
        item = {
          substrate: "matte_paper",
          wear: 0.54,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;` +
            `padding:9px 8px;background:linear-gradient(165deg,#e2dac4,#d5cbb0 70%,#c8bc9e);color:#1f1a16">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#28425c",
              accentColor: "#8c221c",
              style: "pharmacy",
              inset: 4,
            }) +
            `<div style="text-align:center;border-bottom:0.9px solid rgba(140,34,28,0.45);padding-bottom:3px;position:relative;z-index:2">` +
            `<div style="font-family:${FONT_DISPLAY};font-size:16px;line-height:1.25;letter-spacing:0;color:#8c221c">តារាងធ្មេញ</div>` +
            `<div style="font-family:${FONT_BODY};font-size:7.6px;color:#28425c;letter-spacing:0">គ្លីនិកពេទ្យធ្មេញ ភ្នំពេញ</div>` +
            `</div>` +
            `<svg width="${w}" height="170" viewBox="0 0 173 190" style="display:block;margin:-8px auto 0;position:relative;z-index:2">` +
            `<path d="M22 90 Q86 24 150 90" fill="none" stroke="rgba(162,64,62,0.36)" stroke-width="14" stroke-linecap="round"/>` +
            `<path d="M22 136 Q86 198 150 136" fill="none" stroke="rgba(162,64,62,0.36)" stroke-width="14" stroke-linecap="round"/>` +
            teethSvg +
            `</svg>` +
            `<div style="font-family:${FONT_BODY};font-size:7px;text-align:center;color:#4a3c2e;letter-spacing:0;position:relative;z-index:2">ពិនិត្យ និងព្យាបាលធ្មេញគ្រប់ប្រភេទ</div>` +
            `</div>`,
        };
        break;
      }
      case "price_list":
        item = {
          substrate: "corrugated_kraft",
          wear: 0.54,
          html: buildHandLetteredCardHtml({
            width: w,
            height: h,
            bgColor: "#ae895a",
            inkColor: "#1c1610",
            accentInk: "#881914",
            titleKh: "តារាងតម្លៃ",
            lines: [
              ["កាហ្វេ", "៥០០ ៛"],
              ["តែក្ដៅ", "៣០០ ៛"],
              ["មីកញ្ចប់", "៨០០ ៛"],
              ["បារី", "១៥០០ ៛"],
              ["ទឹកក្រូច", "៧០០ ៛"],
              ["ស្រាបៀរ", "១២០០ ៛"],
            ],
            footerKh: "អរគុណដែលបានគាំទ្រ",
            showRuledLines: true,
            showTape: true,
          }),
        };
        break;
      case "shrine_paper":
        item = {
          substrate: "matte_paper",
          wear: 0.42,
          html:
            `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-between;` +
            `padding:14px 10px;background:radial-gradient(ellipse 80% 75% at 50% 48%,#a6201a,#821612 75%);color:#ecd078;text-align:center">` +
            kbachBorderSvg({
              width: w,
              height: h,
              color: "#e0ba4c",
              accentColor: "#f2d67c",
              style: "angkor",
              inset: 5,
              opacity: 0.92,
            }) +
            `<div style="font-family:${FONT_HERITAGE};font-size:12px;color:#f2d882;letter-spacing:0;position:relative;z-index:2">ជ័យមង្គល</div>` +
            `<div style="width:86px;height:108px;border:1.5px solid #f2d880;background:linear-gradient(145deg,#dcb448,#b68a24 55%,#d4aa3c);` +
            `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;box-shadow:inset 0 0 8px rgba(80,40,8,0.45);position:relative;z-index:2">` +
            `<div style="font-family:${FONT_HERITAGE};font-size:18px;line-height:1.4;letter-spacing:0;color:#6e120e">សេចក្ដី<br/>សុខ</div>` +
            `<div style="width:46px;height:1px;background:#7a1812"></div>` +
            `<div style="font-family:${FONT_BODY};font-size:9px;color:#5a100c;letter-spacing:0">សិរីសួស្ដី</div>` +
            `</div>` +
            `<div style="font-family:${FONT_HERITAGE};font-size:11px;color:#eccf76;letter-spacing:0;position:relative;z-index:2">សុខចម្រើន</div>` +
            `</div>`,
        };
        break;
      case "no_credit":
        item = {
          substrate: "corrugated_kraft",
          wear: 0.56,
          html: buildHandLetteredCardHtml({
            width: w,
            height: h,
            bgColor: "#a88254",
            inkColor: "#241b14",
            accentInk: "#8c1712",
            titleKh: "សុំកុំជំពាក់",
            lines: [],
            footerKh: "លក់ដាច់ • សូមអរគុណ",
            showRuledLines: false,
            showTape: true,
          }),
        };
        break;
      case "beer_card":
        item = {
          substrate: "matte_paper",
          wear: 0.44,
          circular: true,
          html: await buildRealCoasterHtml({
            width: w,
            height: h,
            cropKey: "cambodia_beer_coaster",
          }),
        };
        break;
      default:
        throw new Error(`Unhandled FACE cell key: ${key}`);
    }

    items.push({
      id: `face_${key}`,
      faceIndex: i,
      key,
      width: w,
      height: h,
      ...item,
    });
  }
  return items;
}

// ============================================================================
// 5. ALL 23 INDIVIDUAL VILLAGE / TAXI / HOUSE PRODUCT TEXTURES (FULL-FRONT REAL)
// ============================================================================

async function buildIndividualItems() {
  return [
    // 1. angkor_beer_label (512×256) -> 100% FULL-FRONT REAL Angkor Beer carton face
    {
      id: "angkor_beer_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.3,
      outPath: path.join(OUT_DIR, "angkor_beer_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "angkor_beer_panel",
        heroMode: "cover",
        stripeColor: "#24160e",
        accentColor: "#d8b24c",
        brandKh: "ស្រាបៀរអង្គរ",
        netWeightKh: "៣៣០ ម.ល.",
        originKh: "ព្រះសីហនុ • កម្ពុជា",
        ingredientsKh: "ទឹកបរិសុទ្ធ ស្រូវបាលី ផ្កាហ៊ុប ដំបែស្រាបៀរ ៥% វ៉ុល។",
        directionsKh: "ពិសាត្រជាក់កាន់តែឆ្ងាញ់។ សម្រាប់មនុស្សពេញវ័យប៉ុណ្ណោះ។",
        tableRows: [
          ["ជាតិអាល់កុល", "៥.០%"],
          ["ថាមពល", "១៤២ កាឡូរី"],
          ["ចំណុះសុទ្ធ", "៣៣០ ម.ល."],
        ],
        barcode: "884200100330",
        lot: "98-05",
        regNo: "CB-001",
      }),
    },

    // 2. vital_water_label (512×256) -> 100% FULL-FRONT REAL Vital Cambodia official Khmer artwork
    {
      id: "vital_water_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.24,
      outPath: path.join(OUT_DIR, "vital_water_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "vital_kh_panel",
        heroMode: "cover",
        stripeColor: "#0c3568",
        accentColor: "#9cc8e8",
        rearBgColor: "#dce6ee",
        rearTextColor: "#142a48",
        brandKh: "ទឹកពិសាវីតាល់",
        netWeightKh: "៥០០ ម.ល.",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "ទឹកបរិសុទ្ធចម្រោះតាមស្តង់ដារអន្តរជាតិ គ្មានក្លិន គ្មានសារធាតុគីមី។",
        directionsKh: "រក្សាទុកកន្លែងត្រជាក់ ជៀសវាងពន្លឺថ្ងៃផ្ទាល់។",
        tableTitle: "តារាងសារធាតុរ៉ែ",
        tableRows: [
          ["កាល់ស្យូម", "១៨ ម.ក្រ."],
          ["ម៉ាញេស្យូម", "៦ ម.ក្រ."],
          ["កម្រិត pH", "៧.៤"],
        ],
        barcode: "884200200500",
        lot: "98-05",
        regNo: "NVC-02",
      }),
    },

    // 3. state_express_555 (320×480) -> FULL-BLEED REAL ARA King Size (iconic Cambodian pack)
    {
      id: "state_express_555",
      width: 320,
      height: 480,
      substrate: "waxed_carton",
      wear: 0.34,
      outPath: path.join(OUT_DIR, "state_express_555.webp"),
      html: await buildRealFullBoxHtml({
        width: 320,
        height: 480,
        cropKey: "ara_cig",
        heroMode: "cover",
      }),
    },

    // 4. marlboro_red (320×480) -> FULL-BLEED REAL ANGKOR 20 Classic Virginia (iconic Cambodian pack)
    {
      id: "marlboro_red",
      width: 320,
      height: 480,
      substrate: "matte_paper",
      wear: 0.36,
      outPath: path.join(OUT_DIR, "marlboro_red.webp"),
      html: await buildRealFullBoxHtml({
        width: 320,
        height: 480,
        cropKey: "angkor_cig",
        heroMode: "cover",
      }),
    },

    // 5. tdk_cassette (512×320) -> REAL Rasmey Hang Meas Vol 565 cover above 3D tape window
    {
      id: "tdk_cassette",
      width: 512,
      height: 320,
      substrate: "matte_paper",
      wear: 0.38,
      outPath: path.join(OUT_DIR, "tdk_cassette.webp"),
      html: await buildCassetteShellLabelHtml(),
    },

    // 6. yeos_chrysanthemum (320×512) -> FULL-FRONT REAL Confirel Kirum Herbal Tea carton
    {
      id: "yeos_chrysanthemum",
      width: 320,
      height: 512,
      substrate: "waxed_carton",
      wear: 0.32,
      outPath: path.join(OUT_DIR, "yeos_chrysanthemum.webp"),
      html: await buildRealFullBoxHtml({
        width: 320,
        height: 512,
        cropKey: "confirel_tea_center",
        heroMode: "extend-y",
        heroEase: 1.12,
        edgeBgColor: "#e6e4dc",
      }),
    },

    // 7. brylcreem_label (512×256) -> 100% FULL-FRONT REAL Bodia Essential Oil Khmer label
    {
      id: "brylcreem_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.36,
      outPath: path.join(OUT_DIR, "brylcreem_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "bodia_oil_tube",
        heroMode: "extend-x",
        heroEase: 1.14,
        edgeBgColor: "#5e7246",
        stripeColor: "#2e3d24",
        accentColor: "#d8c468",
        brandKh: "ប្រេងក្រអូប បូឌា",
        netWeightKh: "១៥០ ម.ល.",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ប្រេងស្លឹកគ្រៃធម្មជាតិសុទ្ធ ប្រេងដូង និងរុក្ខជាតិឱសថខ្មែរ។",
        directionsKh: "លាបបន្តិចលើសក់ ឬស្បែកសម្រាប់ក្លិនក្រអូបធម្មជាតិ។",
        tableTitle: "ព័ត៌មានផលិតផល",
        tableRows: [
          ["ស្លឹកគ្រៃ", "ធម្មជាតិ ១០០%"],
          ["វីតាមីន E", "បំប៉នសក់"],
          ["ចំណុះ", "១៥០ ម.ល."],
        ],
        barcode: "884200700150",
        lot: "98-04",
        regNo: "BD-150",
      }),
    },

    // 8. nivea_tin_lid (384×384, circular) -> REAL Senteurs d'Angkor Balm lid (matches bodyHex #142654)
    {
      id: "nivea_tin_lid",
      width: 384,
      height: 384,
      substrate: "litho_tin",
      wear: 0.34,
      circular: true,
      outPath: path.join(OUT_DIR, "nivea_tin_lid.webp"),
      html: buildRealSenteursLidHtml({ width: 384, height: 384 }),
    },

    // 9. nin_jiom_box (320×512) -> FULL-FRONT REAL PPM Caltoux Cambodian Cough Syrup carton
    {
      id: "nin_jiom_box",
      width: 320,
      height: 512,
      substrate: "matte_paper",
      wear: 0.38,
      outPath: path.join(OUT_DIR, "nin_jiom_box.webp"),
      html: await buildRealFullBoxHtml({
        width: 320,
        height: 512,
        cropKey: "ppm_caltoux_box",
        heroMode: "extend-x",
        heroEase: 1.15,
      }),
    },

    // 10. nin_jiom_bottle (512×256) -> 100% FULL-FRONT REAL PPM Carbotoux Cambodian Cough Syrup wrap
    {
      id: "nin_jiom_bottle",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.4,
      outPath: path.join(OUT_DIR, "nin_jiom_bottle.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "ppm_carbotoux_box",
        heroMode: "extend-x",
        heroEase: 1.15,
        stripeColor: "#9c1e1a",
        accentColor: "#2474b8",
        rearBgColor: "#e4dfd2",
        rearTextColor: "#1d1a16",
        brandKh: "ឱសថក្អក ការបូទូ ភីភីអឹម",
        netWeightKh: "១០០ ម.ល.",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "ទឹកថ្នាំព្យាបាលក្អកស្លេស្ម CARBOTOUX ផលិតដោយឱសថភ្នំពេញ PPM។",
        directionsKh: "មនុស្សពេញវ័យ ១ ស្លាបព្រា × ៣ ដង/ថ្ងៃ តាមវេជ្ជបញ្ជា។",
        tableTitle: "កម្រិតប្រើប្រាស់",
        tableRows: [
          ["មនុស្សធំ", "១៥ ម.ល."],
          ["កុមារ", "៥ ម.ល."],
          ["ចំណុះ", "១០០ ម.ល."],
        ],
        barcode: "884200900150",
        lot: "98-04",
        regNo: "PPM-09",
      }),
    },

    // 11. panadol_box (512×320) -> FULL-FRONT REAL Kinal PPM Pain & Fever Tablets carton
    {
      id: "panadol_box",
      width: 512,
      height: 320,
      substrate: "matte_paper",
      wear: 0.36,
      outPath: path.join(OUT_DIR, "panadol_box.webp"),
      html: await buildRealFullBoxHtml({
        width: 512,
        height: 320,
        cropKey: "kinal_box",
        heroMode: "extend-x",
        heroEase: 1.15,
      }),
    },

    // 12. milo_tin_label (512×256) -> 100% FULL-FRONT REAL AngkorMilk 100% Fresh Milk Khmer wrap
    {
      id: "milo_tin_label",
      width: 512,
      height: 256,
      substrate: "litho_tin",
      wear: 0.36,
      outPath: path.join(OUT_DIR, "milo_tin_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "angkor_milk_sweet",
        heroMode: "extend-x",
        heroEase: 1.15,
        stripeColor: "#145428",
        accentColor: "#e4c858",
        rearBgColor: "#e4e4d8",
        rearTextColor: "#1a281c",
        brandKh: "ទឹកដោះគោស្រស់ អង្គរមីល",
        netWeightKh: "៤០០ ក្រាម",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "ទឹកដោះគោស្រស់ ១០០% ស្ករស វីតាមីន A, D3 និងកាល់ស្យូម។",
        directionsKh: "ពិសាត្រជាក់ជារៀងរាល់ថ្ងៃសម្រាប់សុខភាពល្អ។",
        tableRows: [
          ["ថាមពល", "១២០ កាឡូរី"],
          ["ប្រូតេអ៊ីន", "៤.២ ក្រាម"],
          ["កាល់ស្យូម", "២៤០ ម.ក្រ."],
        ],
        barcode: "884201200400",
        lot: "98-05",
        regNo: "ADM-12",
      }),
    },

    // 13. knife_oil_label (512×256) -> 100% FULL-FRONT REAL Sokhak (`សុខៈ`) Cambodian Cooking Oil
    {
      id: "knife_oil_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.34,
      outPath: path.join(OUT_DIR, "knife_oil_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "sokhak_oil_rice",
        heroMode: "extend-x",
        heroEase: 1.14,
        stripeColor: "#1b582a",
        accentColor: "#e4c246",
        rearBgColor: "#e6dec2",
        rearTextColor: "#1e1a14",
        brandKh: "ប្រេងឆា សុខៈ",
        netWeightKh: "១ លីត្រ",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ប្រេងកន្ទក់អង្ករធម្មជាតិសុទ្ធ ១០០% វីតាមីន E គ្មានកូឡេស្តេរ៉ុល។",
        directionsKh: "ស័ក្ដិសមសម្រាប់ឆា បំពង និងចម្អិនម្ហូបខ្មែរគ្រប់មុខ។",
        tableRows: [
          ["ថាមពល", "១២០ កាឡូរី"],
          ["ខ្លាញ់ឆ្អែត", "៣ ក្រាម"],
          ["កូឡេស្តេរ៉ុល", "០ ម.ក្រ."],
        ],
        barcode: "884201300100",
        lot: "98-05",
        regNo: "SKH-13",
      }),
    },

    // 14. chinsu_chili_label (512×256) -> 100% FULL-FRONT REAL Leang Leng Chili Sauce wrap
    {
      id: "chinsu_chili_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.34,
      outPath: path.join(OUT_DIR, "chinsu_chili_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "leangleng_chili",
        heroMode: "extend-x",
        heroEase: 1.14,
        edgeBgColor: "#b81a18",
        stripeColor: "#1a1614",
        accentColor: "#dfb446",
        brandKh: "ទឹកម្ទេស លាង ឡេង",
        netWeightKh: "៤៧០ ក្រាម",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "ម្ទេសក្រហមស្រស់ ខ្ទឹមសកំពត ស្ករស អំបិល ទឹកខ្មេះអង្ករ។",
        directionsKh: "ក្រឡុកមុនប្រើ ប្រើសម្រាប់ជ្រលក់ម្ហូបអាហារគ្រប់មុខ។",
        tableRows: [
          ["ថាមពល", "២០ កាឡូរី"],
          ["ស្ករ", "៣.៥ ក្រាម"],
          ["សូដ្យូម", "២៩០ ម.ក្រ."],
        ],
        barcode: "884201400250",
        lot: "98-05",
        regNo: "LL-014",
      }),
    },

    // 15. coca_cola_label (512×256) -> 100% FULL-FRONT REAL IZE Cola wrap (matches capHex #b81d18)
    {
      id: "coca_cola_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.28,
      outPath: path.join(OUT_DIR, "coca_cola_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "ize_cola_strip",
        heroMode: "extend-y",
        heroEase: 1.15,
        stripeColor: "#9c1616",
        accentColor: "#ece4d4",
        brandKh: "អាយស៍ កូឡា",
        netWeightKh: "៣៣០ ម.ល.",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ទឹកបរិសុទ្ធ ស្ករស ឧស្ម័នកាបូនិច ពណ៌ការ៉ាមែល ក្លិនកូឡា។",
        directionsKh: "ពិសាត្រជាក់កាន់តែឆ្ងាញ់ រក្សាទុកកន្លែងស្ងួត។",
        tableRows: [
          ["ថាមពល", "១៣៥ កាឡូរី"],
          ["ស្ករ", "៣២ ក្រាម"],
          ["សូដ្យូម", "២៥ ម.ក្រ."],
        ],
        barcode: "884201500330",
        lot: "98-05",
        regNo: "KB-330",
      }),
    },

    // 16. fanta_orange_label (512×256) -> 100% FULL-FRONT REAL Vattanac Lemon Tea wrap
    {
      id: "fanta_orange_label",
      width: 512,
      height: 256,
      substrate: "gloss_label",
      wear: 0.28,
      outPath: path.join(OUT_DIR, "fanta_orange_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "vattanac_lemon_tea",
        heroMode: "extend-x",
        heroEase: 1.14,
        edgeBgColor: "#ead018",
        stripeColor: "#183e7c",
        accentColor: "#f0d470",
        rearBgColor: "#ebe4c8",
        rearTextColor: "#1a2438",
        brandKh: "វឌ្ឍនៈ តែក្រូចឆ្មារ",
        netWeightKh: "៣៣០ ម.ល.",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ទឹកបរិសុទ្ធ ស្ករស ទឹកក្រូចឆ្មារធម្មជាតិ តែបៃតង និងវីតាមីន C។",
        directionsKh: "ក្រឡុកមុនពិសា ពិសាត្រជាក់កាន់តែស្រស់ស្រាយ។",
        tableRows: [
          ["ថាមពល", "១២០ កាឡូរី"],
          ["ស្ករ", "២៨ ក្រាម"],
          ["វីតាមីន C", "១៥ ម.ក្រ."],
        ],
        barcode: "884201600330",
        lot: "98-05",
        regNo: "VT-331",
      }),
    },

    // 17. pearl_river_vinegar (512×256) -> 100% FULL-FRONT REAL Leang Leng Vinegar wrap
    {
      id: "pearl_river_vinegar",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.38,
      outPath: path.join(OUT_DIR, "pearl_river_vinegar.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "leangleng_vinegar",
        heroMode: "extend-x",
        heroEase: 1.15,
        edgeBgColor: "#267e3e",
        stripeColor: "#9c221a",
        accentColor: "#e8d262",
        rearBgColor: "#e0d8c2",
        rearTextColor: "#1d1a14",
        brandKh: "ទឹកខ្មេះ លាង ឡេង",
        netWeightKh: "៧៥០ ម.ល.",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "ទឹកខ្មេះបន្ទំពីអង្ករខ្មែរធម្មជាតិ ១០% និងទឹកបរិសុទ្ធ។",
        directionsKh: "ប្រើសម្រាប់ធ្វើជ្រក់ សម្លម្ជូរ និងផ្សំរសជាតិម្ហូប។",
        tableRows: [
          ["អាស៊ីត", "១០.០%"],
          ["ថាមពល", "៥ កាឡូរី"],
          ["សូដ្យូម", "១០ ម.ក្រ."],
        ],
        barcode: "884201700700",
        lot: "98-04",
        regNo: "LL-017",
      }),
    },

    // 18. erguotou_rice_wine (512×256) -> 100% FULL-FRONT REAL Samai Cambodian Craft Spirit wrap
    {
      id: "erguotou_rice_wine",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.44,
      misregister: 0.5,
      outPath: path.join(OUT_DIR, "erguotou_rice_wine.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "samai_rum",
        heroMode: "cover",
        stripeColor: "#921d18",
        accentColor: "#e2be68",
        rearBgColor: "#dfd4ba",
        rearTextColor: "#221a14",
        brandKh: "ស្រា សម័យ • ភ្នំពេញ",
        netWeightKh: "៧០០ ម.ល.",
        originKh: "ភ្នំពេញ • កម្ពុជា",
        ingredientsKh: "អង្ករដំណើប អំពៅធម្មជាតិ ដំបែបុរាណខ្មែរ និងទឹកស្អាត។",
        directionsKh: "ពិសាដោយការទទួលខុសត្រូវ។ ហាមក្មេងអាយុក្រោម ១៨ ឆ្នាំ។",
        tableRows: [
          ["ជាតិស្រា", "៣៨% វ៉ុល"],
          ["វត្ថុធាតុ", "ធម្មជាតិខ្មែរ"],
          ["ចំណុះ", "៧០០ ម.ល."],
        ],
        barcode: "884201800750",
        lot: "98-03",
        regNo: "SR-018",
      }),
    },

    // 19. florida_water_label (512×256) -> 100% FULL-FRONT REAL Senteurs d'Angkor Soothing Oil wrap
    {
      id: "florida_water_label",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.4,
      misregister: 0.5,
      outPath: path.join(OUT_DIR, "florida_water_label.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "senteurs_oil_horiz",
        heroMode: "extend-y",
        heroEase: 1.15,
        edgeBgColor: "#6d802c",
        stripeColor: "#3e4e18",
        accentColor: "#d6be64",
        rearBgColor: "#e2dac4",
        rearTextColor: "#222418",
        brandKh: "ប្រេងក្រអូប សង់ទ័រដ៍អង្គរ",
        netWeightKh: "២០០ ម.ល.",
        originKh: "ផលិតនៅកម្ពុជា • សៀមរាប",
        ingredientsKh: "ប្រេងក្រអូបស្លឹកគ្រៃ ម៉ង់តុល កំបោរ និងរុក្ខជាតិធម្មជាតិខ្មែរ។",
        directionsKh: "លាបលើសៀតផ្កា ក ឬប្រើក្នុងទឹកងូតសម្រាប់ក្លិនក្រអូបស្រស់ស្រាយ។",
        tableTitle: "ព័ត៌មានផលិតផល",
        tableRows: [
          ["ក្លិនធម្មជាតិ", "ស្លឹកគ្រៃ"],
          ["ប្រេងក្រអូប", "ធម្មជាតិ"],
          ["ចំណុះ", "២០០ ម.ល."],
        ],
        barcode: "884201900200",
        lot: "98-04",
        regNo: "SA-200",
      }),
    },

    // 20. indomie_pack (512×384) -> FULL-BLEED REAL Mee Chiet Minced Pork flat pouch (ZERO side column!)
    {
      id: "indomie_pack",
      width: 512,
      height: 384,
      substrate: "foil_pouch",
      wear: 0.28,
      outPath: path.join(OUT_DIR, "indomie_pack.webp"),
      html: await buildRealFullPouchHtml({
        width: 512,
        height: 384,
        cropKey: "meechiet_pork",
        crimpSide: "lr",
        crimpColor: "#c88e1c",
        heroMode: "extend-x",
        heroEase: 1.14,
      }),
    },

    // 21. khong_guan_tin (384×480) -> FULL-FRONT REAL Angkor Cookies Cambodia biscuit tin face
    {
      id: "khong_guan_tin",
      width: 384,
      height: 480,
      substrate: "litho_tin",
      wear: 0.38,
      outPath: path.join(OUT_DIR, "khong_guan_tin.webp"),
      html: await buildRealFullBoxHtml({
        width: 384,
        height: 480,
        cropKey: "angkor_cookies",
        heroMode: "cover",
        tinBevel: true,
      }),
    },

    // 22. eveready_battery (512×256) -> ថ្មពិល អង្គរ (Angkor Power 1.5V D-Cell)
    {
      id: "eveready_battery",
      width: 512,
      height: 256,
      substrate: "litho_tin",
      wear: 0.4,
      outPath: path.join(OUT_DIR, "eveready_battery.webp"),
      html: buildSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        bgColor: "#181718",
        bgColor2: "#2a282a",
        stripeColor: "#a41e1a",
        accentColor: "#dcb442",
        textColor: "#f0e6cc",
        rearBgColor: "#242224",
        rearTextColor: "#e4dcc6",
        brandKh: "ថ្មពិល អង្គរ",
        brandLatin: "ANGKOR POWER • D-CELL 1.5V",
        subtitleKh: "កម្លាំងខ្លាំងជាប់យូរ • គ្មានជាតិបារត",
        variantBadgeKh: "+ ១.៥ វ៉ុល -",
        netWeightKh: "UM-1 / D",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ថ្មពិលកាបូនស័ង្កសីគុណភាពខ្ពស់ ប្រើសម្រាប់ពិល និងវិទ្យុ។",
        directionsKh: "ដាក់ឱ្យត្រូវប៉ូល (+) និង (-) ហាមដុត ឬសាកភ្លើងឡើងវិញ។",
        nutrition: [
          ["តង់ស្យុង", "១.៥ វ៉ុល"],
          ["ប្រភេទ", "D / UM-1"],
          ["សុវត្ថិភាព", "០% បារត"],
        ],
        barcode: "8842024000150",
        lot: "98-05",
        regNo: "AP-024",
        borderStyle: "tin",
        showAngkorCrest: false,
        frontExtraHtml:
          `<div style="display:flex;align-items:center;justify-content:center;gap:14px;margin-top:3px">` +
          `<span style="font-family:${FONT_CONDENSED};font-size:24px;font-weight:700;color:#e0b840">−</span>` +
          batteryBoltSvg(40, "#e0b840", "#a81e1a") +
          `<span style="font-family:${FONT_CONDENSED};font-size:24px;font-weight:700;color:#e0b840">+</span>` +
          `</div>`,
        rightExtraHtml:
          `<div style="display:flex;flex-direction:column;justify-content:space-between;align-items:center;height:100%;padding:6px 5px;color:#e4dcc6;font-family:${FONT_BODY};font-size:6.2px;line-height:1.4;letter-spacing:0">` +
          khmerNutriTableHtml({
            title: "ព័ត៌មានបច្ចេកទេស",
            rows: [
              ["តង់ស្យុង", "១.៥ វ៉ុល"],
              ["ប្រភេទ", "D / UM-1"],
              ["សុវត្ថិភាព", "០% បារត"],
            ],
            fg: "#e4dcc6",
            borderColor: "rgba(228,220,198,0.28)",
            bg: "rgba(0,0,0,0.2)",
            compact: true,
          }) +
          `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;width:100%">` +
          lotStampHtml({
            lot: "98-05",
            exp: "",
            color: "#e4dcc6",
            bg: "rgba(0,0,0,0.25)",
            compact: true,
          }) +
          ean13Svg("8842024000150", {
            width: 74,
            height: 31,
            fg: "#181410",
            bg: "#ebe4d2",
            border: true,
          }) +
          `<div style="font-size:5.6px;opacity:0.78;text-align:center">ភ្នំពេញ • កម្ពុជា</div>` +
          `</div></div>`,
      }),
    },

    // 23. castrol_2t_tin (512×256) -> 100% FULL-FRONT REAL Kampuchea Tela Lubricant Khmer graphic
    {
      id: "castrol_2t_tin",
      width: 512,
      height: 256,
      substrate: "litho_tin",
      wear: 0.44,
      outPath: path.join(OUT_DIR, "castrol_2t_tin.webp"),
      html: await buildRealPhotoSleeveHtml({
        width: 512,
        height: 256,
        frontFrac: 0.6,
        cropKey: "tela_lubricant_full",
        heroMode: "cover",
        stripeColor: "#a41e18",
        accentColor: "#e6d868",
        rearBgColor: "#dfd6be",
        rearTextColor: "#1c1812",
        brandKh: "ប្រេងរំអិល កម្ពុជាតេលា",
        netWeightKh: "១ លីត្រ",
        originKh: "ផលិតនៅកម្ពុជា • ភ្នំពេញ",
        ingredientsKh: "ប្រេងមូលដ្ឋានចម្រាញ់ និងសារធាតុបន្ថែមការពារសឹករិចរឹលម៉ាស៊ីន។",
        directionsKh: "ស័ក្ដិសមសម្រាប់ម៉ាស៊ីនម៉ាស៊ូត និងម៉ូតូ ២ តង់គ្រប់ប្រភេទ។",
        tableTitle: "លក្ខណៈបច្ចេកទេស",
        tableRows: [
          ["កម្រិត", "SAE 2T"],
          ["ស្តង់ដារ", "API TC"],
          ["ចំណុះ", "១ លីត្រ"],
        ],
        barcode: "884202500100",
        lot: "98-05",
        regNo: "TL-2T1",
      }),
    },
  ];
}

// ============================================================================
// 6. ATLAS COMPOSITOR & MAIN RUNNER
// ============================================================================

async function buildAtlas(calStdBuf) {
  const wrapItems = await Promise.all(
    WRAP_NAMES.map(async (key, idx) => {
      const def = WRAP_DEFS[key];
      if (!def) throw new Error(`Missing WRAP_DEFS entry for ${key}`);
      return {
        id: `wrap_${key}`,
        wrapIndex: idx,
        width: 512,
        height: 128,
        substrate: def.substrate,
        wear: def.wear,
        misregister: def.misregister ?? 0,
        html: def.realCrop
          ? await buildRealWrapCellHtml({ ...def, cropKey: def.realCrop })
          : buildWrapCellHtml(def),
      };
    }),
  );

  const faceItems = await buildAtlasFaceItems();
  const rendered = await buildPackagingBatch([...wrapItems, ...faceItems], {
    scale: 2,
    chromeConcurrency: 4,
    finishConcurrency: 6,
  });

  const composites = [];

  // 1. Place all 32 WRAP cells (top half: y = 0..1024, 4 cols × 8 rows of 512×128)
  for (const item of wrapItems) {
    const rec = rendered.get(item.id);
    const left = (item.wrapIndex % 4) * 512;
    const top = Math.floor(item.wrapIndex / 4) * 128;
    composites.push({
      input: rec.data,
      raw: { width: rec.width, height: rec.height, channels: rec.channels },
      left,
      top,
    });
  }

  // 2. Place all 32 FACE cells (bottom half: y = 1024..2048, centered at exact faceRect(i))
  const calIndex = FACE_SPECS.findIndex(([k]) => k === "calendar");
  const [calLeft, calTop, calW, calH] = faceRect(calIndex);
  const calCellBuf = await sharp(calStdBuf)
    .resize(calW, calH, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  composites.push({ input: calCellBuf, left: calLeft, top: calTop });

  for (const item of faceItems) {
    const rec = rendered.get(item.id);
    const [left, top] = faceRect(item.faceIndex);
    composites.push({
      input: rec.data,
      raw: { width: rec.width, height: rec.height, channels: rec.channels },
      left,
      top,
    });
  }

  const outPath = path.join(OUT_DIR, "T_village_shop_goods_real.webp");
  const atlasImg = sharp({
    create: {
      width: 2048,
      height: 2048,
      channels: 4,
      background: { r: 34, g: 27, b: 21, alpha: 1 },
    },
  })
    .composite(composites)
    // Gentle 1.5% headroom damp so WebP lossy DCT overshoot never exceeds warm-lantern <= 224 cap
    .linear(0.985, 0);

  const info = await writeWebp(outPath, atlasImg, { quality: 88, effort: 5 });
  console.log(
    `Built atlas: ${outPath} (${(info.bytes / 1024).toFixed(1)} KB, ${composites.length} cells — ALL 32 WRAP + ALL 32 FACE)`,
  );
  return outPath;
}

async function buildIndividuals() {
  const items = await buildIndividualItems();
  const results = await buildPackagingBatch(items, {
    scale: 2,
    chromeConcurrency: 4,
    finishConcurrency: 6,
    defaultQuality: 88,
  });

  let totalBytes = 0;
  for (const item of items) {
    const rec = results.get(item.id);
    totalBytes += rec.bytes;
  }
  console.log(
    `Built ${items.length} individual village/taxi/house Khmer brands (${(totalBytes / 1024).toFixed(1)} KB total)`,
  );
  return items;
}

async function writeScratchPreviews(scratchDir, atlasPath, individualItems) {
  fs.mkdirSync(scratchDir, { recursive: true });
  const quadrants = [
    ["atlas_q1_wrap_tl.png", 0, 0],
    ["atlas_q2_wrap_tr.png", 1024, 0],
    ["atlas_q3_face_bl.png", 0, 1024],
    ["atlas_q4_face_br.png", 1024, 1024],
  ];
  for (const [name, left, top] of quadrants) {
    await sharp(atlasPath)
      .extract({ left, top, width: 1024, height: 1024 })
      .png()
      .toFile(path.join(scratchDir, name));
  }

  const previewIds = individualItems.map((it) => it.id);
  const cols = 6;
  const rows = Math.ceil(previewIds.length / cols);
  const tw = 240;
  const th = 220;
  const pad = 12;
  const lh = 24;
  const comps = [];
  for (let i = 0; i < previewIds.length; i++) {
    const id = previewIds[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (tw + pad);
    const y = pad + row * (th + lh + pad);
    const tile = await sharp(path.join(OUT_DIR, `${id}.webp`))
      .resize(tw, th, { fit: "contain", background: { r: 22, g: 22, b: 26, alpha: 1 } })
      .png()
      .toBuffer();
    const lbl = Buffer.from(
      `<svg width="${tw}" height="${lh}" xmlns="http://www.w3.org/2000/svg"><rect width="${tw}" height="${lh}" fill="#121216"/><text x="6" y="17" fill="#eee" font-family="sans-serif" font-size="13">${id}</text></svg>`,
    );
    comps.push({ input: tile, left: x, top: y }, { input: lbl, left: x, top: y + th });
  }
  await sharp({
    create: {
      width: cols * (tw + pad) + pad,
      height: rows * (th + lh + pad) + pad,
      channels: 4,
      background: { r: 14, g: 14, b: 18, alpha: 1 },
    },
  })
    .composite(comps)
    .png()
    .toFile(path.join(scratchDir, "r2_village_verify.png"));
  console.log(`Wrote 4 atlas quadrants + r2_village_verify.png to ${scratchDir}`);
}

async function main() {
  const t0 = Date.now();
  await preloadRealCropUris();

  // Read existing upgraded May 1998 standard calendar cleanly without touching unrelated files
  const existingCalPath = path.join(OUT_DIR, "cambodia_real_calendar.webp");
  const calStd = fs.existsSync(existingCalPath)
    ? await sharp(existingCalPath).png().toBuffer()
    : await renderCambodianCalendarBuffer("standard");

  const atlasPath = await buildAtlas(calStd);
  const individualItems = await buildIndividuals();

  const previewFlagIdx = process.argv.indexOf("--preview");
  if (previewFlagIdx !== -1 && process.argv[previewFlagIdx + 1]) {
    await writeScratchPreviews(process.argv[previewFlagIdx + 1], atlasPath, individualItems);
  }
  console.log(
    `All Village Atlas & Brand textures built in ${((Date.now() - t0) / 1000).toFixed(2)}s`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
