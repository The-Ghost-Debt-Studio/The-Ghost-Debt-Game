#!/usr/bin/env node
/**
 * Generates Episode 2 Scene I shop banners, service boards, sponsor tin plaques, ritual
 * packaging atlas, and real Cambodian photo crops — styled to match Episode 1's exact
 * vintage enamel & weathered Khmer roadside poster aesthetic (`tools/build-round7-textures.mjs`):
 *
 *   - Deep muted vintage enamel grounds (#102848, #7c1a16, #8d1414, #154026, #1c3258, #1f472a)
 *   - Classic double hairline gold/cream inner frame + corroded corner mounting bolts
 *   - Refined serif & Khmer lettering with dark translucent footer bar (#140f0b)
 *   - Genuine Poly Haven `rust_coarse_01` pixel-level edge corrosion, rust pitting, rain grime,
 *     and matching tangent-space normal maps (`*_n.webp`)
 *   - Authentic Khmer funeral & pagoda motifs (zero Chinese coffin imagery, STRICT ZERO-THAILAND)
 *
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
const ROAD_REAL = path.join(ROOT, "art-source/textures/ep2/road_real");
const OUT_DIR = path.join(ROOT, "public/assets/ep2/road-brands");
const VILLAGE_RAW = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
const STUDIO_RAW = path.join(ROOT, "art-source/textures/ep1/studio-brands/raw");
const RUST_DIFF = path.join(
  ROOT,
  "art-source/library/materials/rust_coarse_01/rust_coarse_01_BC.jpg",
);
const FONTS = path.join(ROOT, "art-source/fonts");

fs.mkdirSync(ROAD_REAL, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

// ------------------------------------------------------------------ 1. Real Cambodian Commons crops

async function buildCommonsCrops() {
  await sharp(path.join(COMMONS, "sign_danger_mines.jpg"))
    .extract({ left: 154, top: 40, width: 240, height: 256 })
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "sign_danger_mines.jpg"));

  await sharp(path.join(COMMONS, "milestone_sihanoukville.jpg"))
    .extract({ left: 222, top: 32, width: 595, height: 713 })
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "milestone_face.jpg"));

  await sharp(path.join(COMMONS, "sign_drink_beer.jpg"))
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "sign_drink_beer.jpg"));

  await sharp(path.join(COMMONS, "sign_land_for_sale.jpg"))
    .extract({ left: 196, top: 18, width: 3188, height: 1920 })
    .jpeg({ quality: 92 })
    .toFile(path.join(ROAD_REAL, "sign_land_for_sale.jpg"));

  console.log(`[road-textures] cropped 4 real Cambodian Commons photos -> ${ROAD_REAL}`);
}

// ------------------------------------------------------------------ 2. Prepare embedded real brand photos

async function brandDataUrl(filePath, opts = {}) {
  let pipe = sharp(filePath);
  if (opts.rotate) pipe = pipe.rotate(opts.rotate);
  const rotBuf = await pipe.png().toBuffer();
  const meta = await sharp(rotBuf).metadata();
  let p = sharp(rotBuf);
  if (opts.crop) {
    const [cl, ct, cw, ch] = opts.crop;
    const left = Math.max(0, Math.round(meta.width * cl));
    const top = Math.max(0, Math.round(meta.height * ct));
    const width = Math.max(8, Math.min(meta.width - left, Math.round(meta.width * cw)));
    const height = Math.max(8, Math.min(meta.height - top, Math.round(meta.height * ch)));
    p = p.extract({ left, top, width, height });
  }
  if (opts.maxW) p = p.resize({ width: opts.maxW, withoutEnlargement: true });
  const buf = await p
    .modulate({ brightness: 0.92, saturation: 0.88 })
    .jpeg({ quality: 90 })
    .toBuffer();
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

function fontDataUrl(file, mime) {
  return `data:${mime};base64,${fs.readFileSync(path.join(FONTS, file)).toString("base64")}`;
}

async function prepareAssets() {
  return {
    angkorLogo: await brandDataUrl(path.join(VILLAGE_RAW, "angkor_beer_logo.jpg"), {
      crop: [0.46, 0.04, 0.52, 0.92],
      maxW: 520,
    }),
    angkorBottles: await brandDataUrl(path.join(VILLAGE_RAW, "angkor_beer_bottles.jpg"), {
      maxW: 520,
    }),
    cocaCola: await brandDataUrl(path.join(VILLAGE_RAW, "coca_cola.jpg"), {
      rotate: 90,
      crop: [0.16, 0.25, 0.68, 0.5],
      maxW: 560,
    }),
    vital: await brandDataUrl(path.join(VILLAGE_RAW, "vital_water.jpg"), { maxW: 480 }),
    fanta: await brandDataUrl(path.join(VILLAGE_RAW, "fanta_orange.jpg"), { maxW: 420 }),
    milo: await brandDataUrl(path.join(VILLAGE_RAW, "milo_tin.jpg"), { maxW: 420 }),
    nescafe: await brandDataUrl(path.join(STUDIO_RAW, "nescafe_classic.png"), { maxW: 420 }),
    haohao: await brandDataUrl(path.join(STUDIO_RAW, "haohao_noodles.png"), { maxW: 460 }),
    indomie: await brandDataUrl(path.join(VILLAGE_RAW, "indomie_migoreng.jpg"), { maxW: 460 }),
    caltex: await brandDataUrl(path.join(STUDIO_RAW, "caltex_kerosene.jpg"), { maxW: 460 }),
    castrol: await brandDataUrl(path.join(VILLAGE_RAW, "castrol_2t.jpg"), { maxW: 460 }),
    tigerBalm: await brandDataUrl(path.join(STUDIO_RAW, "tiger_balm.png"), { maxW: 400 }),
    angkorWat: await brandDataUrl(path.join(VILLAGE_RAW, "angkor_wat_sunrise.jpg"), { maxW: 560 }),
    matchbox: await brandDataUrl(path.join(STUDIO_RAW, "matchbox_wiki.jpg"), { maxW: 360 }),
  };
}

// ------------------------------------------------------------------ 3. Episode 1 exact Poly Haven rust weathering

const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/**
 * Applies Episode 1's exact `build-round7-textures.mjs` Poly Haven `rust_coarse_01`
 * edge-corrosion, rust pitting, and monsoon rain-dirt weathering onto a rendered sign,
 * AND derives a matching tangent-space normal map so rust edges & embossed frames catch light.
 */
async function applyEp1RustWeathering(cleanPngBuf, outBase, opts = {}) {
  const { isAtlas = false, edgeFrac = 0.068, rustScale = 1.0 } = opts;
  const meta = await sharp(cleanPngBuf).metadata();
  const w = meta.width;
  const h = meta.height;

  if (isAtlas) {
    const info = await sharp(cleanPngBuf)
      .modulate({ brightness: 0.9, saturation: 0.88 })
      .removeAlpha()
      .webp({ quality: 88, smartSubsample: true })
      .toFile(`${outBase}_bc.webp`);
    console.log(
      `✔ ${path.relative(ROOT, `${outBase}_bc.webp`)} (${info.width}x${info.height}, ${Math.round(info.size / 1024)} KB)`,
    );
    return;
  }

  const cleanRaw = await sharp(cleanPngBuf).removeAlpha().raw().toBuffer();
  // Tile/resize genuine Poly Haven rust_coarse_01 to match sign aspect without stretching
  const tileH = Math.min(h, 512);
  const tileW = tileH;
  const rustTile = await sharp(RUST_DIFF).resize(tileW, tileH).removeAlpha().raw().toBuffer();

  const weathered = Buffer.alloc(w * h * 3);
  const heightMap = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    const ry = y % tileH;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const rx = x % tileW;
      const i = (y * w + x) * 3;
      const ri = (ry * tileW + rx) * 3;
      // Scale edge distance proportionally in pixels so wide 4:1 banners match 1.6:1 signs!
      const minDim = Math.min(w, h);
      const edgePx = Math.min(x, w - 1 - x, y, h - 1 - y);
      const edgeDist = edgePx / minDim;

      const rL = (rustTile[ri] * 0.3 + rustTile[ri + 1] * 0.59 + rustTile[ri + 2] * 0.11) / 255;
      const edgeChip = Math.max(0, 1 - edgeDist / edgeFrac) * (0.65 + 0.55 * (1 - rL));
      const pit = Math.max(0, (0.28 - rL) * 2.2);
      const rustAmt = Math.max(0, Math.min(0.86, (edgeChip * 0.72 + pit * 0.5) * rustScale));
      const dirt = 0.82 + 0.18 * rL - Math.max(0, 0.14 - ny) * 0.55 - Math.max(0, ny - 0.84) * 0.65;

      const cr = cleanRaw[i] * dirt;
      const cg = cleanRaw[i + 1] * dirt;
      const cb = cleanRaw[i + 2] * dirt;

      const rr = rustTile[ri] * 0.75 + 24;
      const rg = rustTile[ri + 1] * 0.52 + 10;
      const rb = rustTile[ri + 2] * 0.38 + 6;

      weathered[i] = clampByte(cr * (1 - rustAmt) + rr * rustAmt);
      weathered[i + 1] = clampByte(cg * (1 - rustAmt) + rg * rustAmt);
      weathered[i + 2] = clampByte(cb * (1 - rustAmt) + rb * rustAmt);

      // Height for normal map: embossed frame lip + recessed rust corrosion pits + faint metal wave
      const rim = edgePx >= 8 && edgePx <= 16 ? 0.25 : 0.0;
      const wave = 0.04 * Math.sin(nx * Math.PI * 5.0 + ny * 2.0);
      heightMap[y * w + x] = 0.5 + rim + wave - rustAmt * 0.32 + (rL - 0.5) * 0.08;
    }
  }

  // Tangent-space normal map from heightMap
  const normalBuf = Buffer.alloc(w * h * 3);
  const strength = 2.4;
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

// ------------------------------------------------------------------ 4. Headless Chrome Episode 1 Vintage Poster Renderer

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

function drawFitted(g, img, x, y, w, h, mode = "cover") {
  if (!img) return;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const ir = img.width / img.height;
  const br = w / h;
  let dw = w, dh = h, dx = x, dy = y;
  if ((mode === "cover" && ir > br) || (mode === "contain" && ir < br)) {
    dh = h;
    dw = h * ir;
    dx = x + (w - dw) / 2;
  } else {
    dw = w;
    dh = w / ir;
    dy = y + (h - dh) / 2;
  }
  g.drawImage(img, dx, dy, dw, dh);
  g.restore();
}

/** Episode 1 vintage enamel plate frame: solid deep ground, double border hairline, corner bolts, dark footer bar. */
function ep1EnamelBase(g, w, h, bgHex, borderHex, boltsCount = 4) {
  g.fillStyle = bgHex;
  g.fillRect(0, 0, w, h);
  const pad = Math.round(Math.min(w, h) * 0.028);
  const pad2 = pad + Math.round(Math.min(w, h) * 0.022);
  g.strokeStyle = borderHex;
  g.lineWidth = Math.max(4, Math.round(Math.min(w, h) * 0.015));
  g.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
  g.save();
  g.globalAlpha = 0.45;
  g.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.006));
  g.strokeRect(pad2, pad2, w - pad2 * 2, h - pad2 * 2);
  g.restore();
  // Corroded corner & top/bottom mounting bolts matching Episode 1's sign_angkor_beer.webp
  const bx = Math.round(Math.min(w, h) * 0.056);
  const cols = boltsCount > 4 ? Math.ceil(boltsCount / 2) : 2;
  for (let k = 0; k < cols; k++) {
    const x = bx + (w - bx * 2) * (k / Math.max(1, cols - 1));
    for (const y of [bx, h - bx]) {
      g.fillStyle = "rgba(58,28,13,0.72)";
      g.beginPath(); g.arc(x, y, Math.max(6, bx * 0.38), 0, Math.PI * 2); g.fill();
      g.fillStyle = "#160c07";
      g.beginPath(); g.arc(x, y, Math.max(3, bx * 0.19), 0, Math.PI * 2); g.fill();
    }
  }
}

function ep1FooterBar(g, w, h, text, fontSize = 40) {
  const bh = Math.round(h * 0.155);
  const pad = Math.round(Math.min(w, h) * 0.055);
  const by = h - pad - bh;
  g.fillStyle = "rgba(20,15,11,0.68)";
  g.fillRect(pad, by, w - pad * 2, bh);
  g.fillStyle = "#efe4c8";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = \`bold \${fontSize}px "Preah Vihear", Georgia, serif\`;
  g.fillText(text, w / 2, by + bh * 0.52, w - pad * 2 - 36);
}

/** Subtle traditional Khmer stupa & lotus emblem in vintage muted gold (for Khmer funeral & offering signs). */
function drawKhmerStupa(g, cx, cy, scale, fill) {
  g.save();
  g.translate(cx, cy);
  g.scale(scale, scale);
  g.fillStyle = fill;
  g.fillRect(-56, 56, 112, 14);
  g.fillRect(-44, 40, 88, 16);
  g.beginPath();
  g.moveTo(-34, 40);
  g.quadraticCurveTo(-38, -6, 0, -24);
  g.quadraticCurveTo(38, -6, 34, 40);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-11, -20); g.lineTo(0, -96); g.lineTo(11, -20); g.closePath();
  g.fill();
  g.restore();
}

function drawLotus(g, cx, cy, r, fill, stroke) {
  g.save();
  g.translate(cx, cy);
  for (const [ang, sc] of [[-0.55, 0.84], [0.55, 0.84], [-0.27, 0.96], [0.27, 0.96], [0, 1.05]]) {
    g.save();
    g.rotate(ang);
    g.fillStyle = fill;
    g.strokeStyle = stroke;
    g.lineWidth = Math.max(2, r * 0.05);
    g.beginPath();
    g.moveTo(0, r * 0.34);
    g.quadraticCurveTo(r * 0.4 * sc, -r * 0.14, 0, -r * sc);
    g.quadraticCurveTo(-r * 0.4 * sc, -r * 0.14, 0, r * 0.34);
    g.fill();
    g.stroke();
    g.restore();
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

  // --------------------------------------------------- 1. SOK HENG KHMER COFFIN SHOP BANNER (Ep1 vintage enamel style)
  {
    const w = 2048, h = 512;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#102848", "#d8b04a", 8);
    drawKhmerStupa(g, 190, 224, 1.15, "#c9a44c");
    drawKhmerStupa(g, w - 190, 224, 1.15, "#c9a44c");
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#e6c368";
    g.font = 'bold 108px "Preah Vihear", Georgia, serif';
    g.fillText("ហាងលក់មឈូស សុខ ហេង", w / 2, 140, 1400);
    g.fillStyle = "#f2ebd8";
    g.font = 'bold 48px Georgia, serif';
    g.fillText("SOK HENG KHMER COFFIN & FUNERAL SERVICES  ·  ២៤ ម៉ោង", w / 2, 246, 1400);
    g.fillStyle = "#e4d5ae";
    g.font = 'bold 38px "Preah Vihear", serif';
    g.fillText("មឈូសឈើប្រណីត · មឈូសប្រពៃណីខ្មែរ · ក្រណាត់ស · ទង់ក្រពើ · កោដ្ឋ · កម្រងផ្កា", w / 2, 328, 1400);
    ep1FooterBar(g, w, h, "សេវាកម្មបុណ្យសពខ្មែរ  ·  ដឹកជញ្ជូនដល់ទីកន្លែង  ·  TEL: 012 847 392 / 097 441 8209", 40);
    out.banner_coffin_shop = pngOf(c);
  }

  // --------------------------------------------------- 2. KHMER COFFIN SERVICES SIDE BOARD (Ep1 enamel style)
  {
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#14243c", "#d8b04a", 4);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#e4be62";
    g.font = 'bold 58px "Preah Vihear", Georgia, serif';
    g.fillText("សេវាកម្មបុណ្យសព ប្រពៃណីខ្មែរ", w / 2, 108, 860);
    g.strokeStyle = "rgba(216,176,74,0.45)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(76, 162); g.lineTo(w - 76, 162); g.stroke();
    const rows = [
      ["មឈូសឈើបេង · ឈើធ្នង់", "KHMER HARDWOOD COFFIN"],
      ["មឈូសប្រាក់មាស · ក្បាច់ខ្មែរ", "ORNATE KHMER COFFIN"],
      ["ក្រណាត់ស · ទង់ក្រពើ", "MOURNING CLOTH & FLAGS"],
      ["កោដ្ឋចេតិយ · កោដ្ឋស្ពាន់", "KHMER STUPA URNS"],
      ["កម្រងផ្កា · បាយសី · ទៀនធូប", "WREATHS & FUNERAL SETS"],
    ];
    rows.forEach(([km, en], i) => {
      const y = 232 + i * 82;
      g.fillStyle = i % 2 === 0 ? "rgba(20,15,11,0.34)" : "rgba(255,244,218,0.04)";
      g.fillRect(68, y - 32, w - 136, 64);
      g.textAlign = "left";
      g.fillStyle = "#efe4c8";
      g.font = '34px "Preah Vihear", serif';
      g.fillText("✦  " + km, 90, y);
      g.textAlign = "right";
      g.fillStyle = "#d8b45c";
      g.font = 'bold 24px Georgia, serif';
      g.fillText(en, w - 90, y + 2);
    });
    ep1FooterBar(g, w, h, "បើក ២៤ ម៉ោង  ·  TEL: 012 847 392 / 097 441 8209", 30);
    out.board_coffin_services = pngOf(c);
  }

  // --------------------------------------------------- 3. CHHEANG LY INCENSE & CANDLE SHOP BANNER (Ep1 enamel style)
  {
    const w = 2048, h = 512;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#7c1a16", "#e6c468", 8);
    // Real product photos framed cleanly on left & right just like Episode 1's sign_indomie_haohao / sign_milo_nescafe
    drawFitted(g, imgs.vital, 70, 74, 300, 296, "cover");
    g.strokeStyle = "rgba(230,196,104,0.65)"; g.lineWidth = 4; g.strokeRect(70, 74, 300, 296);
    drawFitted(g, imgs.tigerBalm, w - 370, 74, 300, 296, "cover");
    g.strokeRect(w - 370, 74, 300, 296);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ebd07a";
    g.font = 'bold 102px "Preah Vihear", Georgia, serif';
    g.fillText("ហាងលក់ធូប ទៀន ឈាង លី", w / 2, 140, 1240);
    g.fillStyle = "#f4ebd4";
    g.font = 'bold 46px Georgia, serif';
    g.fillText("CHHEANG LY INCENSE, CANDLES & JOSS PAPER", w / 2, 244, 1240);
    g.fillStyle = "#ecd8ac";
    g.font = 'bold 38px "Preah Vihear", serif';
    g.fillText("ធូបក្រអូប · ធូបវិល · ទៀនក្រមួនឃ្មុំ · ក្រដាសសែន · ប្រេងកាត · ឈើគូស", w / 2, 326, 1240);
    ep1FooterBar(g, w, h, "VITAL WATER · METFONE · TIGER BALM  ·  លក់ដុំ និង រាយ  ·  016 723 510 / 088 912 3044", 38);
    out.banner_incense_shop = pngOf(c);
  }

  // --------------------------------------------------- 4. INCENSE & CANDLE WALL POSTER (Ep1 enamel style)
  {
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#6b1814", "#e6c468", 4);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ecd078";
    g.font = 'bold 54px "Preah Vihear", Georgia, serif';
    g.fillText("ធូបក្រអូប អង្គរ · ទៀនក្រមួនឃ្មុំ", w / 2, 108, 880);
    const cols = [
      { bg: "#4e1110", title: "ធូបក្រអូប អង្គរ", sub: "ANGKOR SANDALWOOD", price: "៤,០០០ ៛" },
      { bg: "#5b2d0c", title: "ធូបវិល នាគមាស", sub: "GOLDEN DRAGON COIL", price: "១២,០០០ ៛" },
      { bg: "#1a3c24", title: "ទៀនក្រមួនឃ្មុំ", sub: "BEESWAX CANDLES", price: "៨,០០០ ៛" },
    ];
    cols.forEach((col, i) => {
      const x = 66 + i * 304, y = 176, cw = 284, ch = 416;
      g.fillStyle = col.bg; g.fillRect(x, y, cw, ch);
      g.strokeStyle = "rgba(230,196,104,0.68)"; g.lineWidth = 4; g.strokeRect(x, y, cw, ch);
      drawLotus(g, x + cw / 2, y + 116, 54, "#d9b04a", "#3a100c");
      g.fillStyle = "#f2e6c8";
      g.font = 'bold 34px "Preah Vihear", serif';
      g.fillText(col.title, x + cw / 2, y + 234, cw - 24);
      g.fillStyle = "#d8c494";
      g.font = 'bold 21px Georgia, serif';
      g.fillText(col.sub, x + cw / 2, y + 294, cw - 24);
      g.fillStyle = "#ebd07a";
      g.font = 'bold 42px "Preah Vihear", serif';
      g.fillText(col.price, x + cw / 2, y + 364, cw - 24);
    });
    ep1FooterBar(g, w, h, "ក្រដាសប្រាក់ · ក្រដាសមាស · ជើងធូប · ប្រេងកាត · ឈើគូស", 30);
    out.board_incense_brands = pngOf(c);
  }

  // --------------------------------------------------- 5. MENG HOUR OFFERINGS SHOP BANNER (Ep1 enamel style)
  {
    const w = 2048, h = 512;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#1f472a", "#e6c468", 8);
    // Authentic Khmer lotus medallions + Vital offering water & golden offering bowls on left & right
    g.fillStyle = "rgba(14,28,18,0.72)";
    g.fillRect(72, 74, 300, 296);
    g.fillRect(w - 372, 74, 300, 296);
    drawLotus(g, 222, 222, 92, "#e8c45e", "#163520");
    drawFitted(g, imgs.vital, w - 364, 82, 284, 280, "cover");
    g.strokeStyle = "rgba(230,196,104,0.68)"; g.lineWidth = 4; g.strokeRect(72, 74, 300, 296);
    g.strokeRect(w - 372, 74, 300, 296);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#edd078";
    g.font = 'bold 98px "Preah Vihear", Georgia, serif';
    g.fillText("ហាងលក់គ្រឿងសំណែន ម៉េង ហួរ", w / 2, 140, 1240);
    g.fillStyle = "#f4ebd4";
    g.font = 'bold 46px Georgia, serif';
    g.fillText("MENG HOUR PAGODA OFFERINGS & PCHUM BEN SUPPLIES", w / 2, 244, 1240);
    g.fillStyle = "#e8d8ae";
    g.font = 'bold 38px "Preah Vihear", serif';
    g.fillText("បាយសី · ផ្កាឈូក · ផ្កាស្បៃរឿង · ស្បង់ចីពរ · ធុងទាន · ប្រគេនព្រះសង្ឃ", w / 2, 326, 1240);
    ep1FooterBar(g, w, h, "ធុងទានព្រះសង្ឃ · បាយសីស្លាធម៌ · ផ្លែឈើស្រស់ · ទឹកបរិសុទ្ធ VITAL  ·  012 659 104 / 096 802 4118", 36);
    out.banner_offering_shop = pngOf(c);
  }

  // --------------------------------------------------- 6. OFFERING SETS PRICE BOARD (Ep1 enamel style)
  {
    const w = 1024, h = 768;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#183c24", "#e6c468", 4);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ecd078";
    g.font = 'bold 54px "Preah Vihear", Georgia, serif';
    g.fillText("ឈុតសំណែន ពិធីបុណ្យភ្ជុំបិណ្ឌ", w / 2, 108, 860);
    g.strokeStyle = "rgba(230,196,104,0.45)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(76, 160); g.lineTo(w - 76, 160); g.stroke();
    const items = [
      ["ឈុត ធុងទានព្រះសង្ឃ (វីតាល់ · មីឡូ · កាហ្វេ)", "២៥,០០០ ៛"],
      ["ឈុត បាយសី · ផ្កាឈូក · ទៀនធូប", "១៥,០០០ ៛"],
      ["ស្បង់ចីពរ · ត្រៃចីវរ ប្រគេនសង្ឃ", "៤៥,០០០ ៛"],
      ["កម្រងផ្កាស្បៃរឿង ១ ខ្សែ", "៥,០០០ ៛"],
      ["ផ្កាឈូកស្រស់ ១ បាច់", "៦,០០០ ៛"],
    ];
    items.forEach(([label, price], i) => {
      const y = 232 + i * 82;
      g.fillStyle = i % 2 === 0 ? "rgba(20,15,11,0.34)" : "rgba(255,244,218,0.04)";
      g.fillRect(68, y - 32, w - 136, 64);
      g.textAlign = "left";
      g.fillStyle = "#efe4c8";
      g.font = '30px "Preah Vihear", serif';
      g.fillText(label, 88, y, 640);
      g.textAlign = "right";
      g.fillStyle = "#ecd078";
      g.font = 'bold 34px "Preah Vihear", serif';
      g.fillText(price, w - 88, y);
    });
    ep1FooterBar(g, w, h, "បើក ២៤ ម៉ោងថ្ងៃភ្ជុំបិណ្ឌ  ·  MENG HOUR OFFERINGS · 012 659 104", 29);
    out.board_offering_prices = pngOf(c);
  }

  // --------------------------------------------------- 7. MING NARY NOODLE SHOP BANNER (Ep1 enamel style)
  {
    const w = 2048, h = 512;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#7c1a16", "#edd696", 8);
    g.fillStyle = "rgba(38,10,9,0.78)";
    g.fillRect(68, 72, 168, 298); g.fillRect(248, 72, 168, 298);
    g.fillRect(w - 416, 72, 168, 298); g.fillRect(w - 236, 72, 168, 298);
    drawFitted(g, imgs.indomie, 74, 78, 156, 286, "contain");
    drawFitted(g, imgs.haohao, 254, 78, 156, 286, "contain");
    drawFitted(g, imgs.cocaCola, w - 410, 78, 156, 286, "contain");
    drawFitted(g, imgs.angkorBottles, w - 230, 78, 156, 286, "cover");
    g.strokeStyle = "rgba(237,214,150,0.6)"; g.lineWidth = 3;
    g.strokeRect(68, 72, 168, 298); g.strokeRect(248, 72, 168, 298);
    g.strokeRect(w - 416, 72, 168, 298); g.strokeRect(w - 236, 72, 168, 298);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#f0d68a";
    g.font = 'bold 96px "Preah Vihear", Georgia, serif';
    g.fillText("គុយទាវ · កាហ្វេទឹកកក មីង ណារី", w / 2, 142, 1160);
    g.fillStyle = "#f4ebd4";
    g.font = 'bold 46px Georgia, serif';
    g.fillText("MING NARY NOODLES · ICED COFFEE · COLD DRINKS", w / 2, 244, 1160);
    g.fillStyle = "#ebdcb6";
    g.font = 'bold 38px "Preah Vihear", serif';
    g.fillText("គុយទាវភ្នំពេញ · មីកញ្ចប់ · បាយសាច់ជ្រូក · កាហ្វេទឹកកក", w / 2, 326, 1160);
    ep1FooterBar(g, w, h, "INDOMIE · HẢO HẢO · ANGKOR BEER · COCA-COLA · CELLCARD 012 418 773", 38);
    out.banner_noodle_shop = pngOf(c);
  }

  // --------------------------------------------------- 8. SREY MOM GROCERY BANNER (Ep1 enamel style)
  {
    const w = 2048, h = 512;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#102848", "#e6d8b4", 8);
    g.fillStyle = "rgba(10,24,46,0.78)";
    g.fillRect(68, 72, 168, 298); g.fillRect(248, 72, 168, 298);
    g.fillRect(w - 416, 72, 168, 298); g.fillRect(w - 236, 72, 168, 298);
    drawFitted(g, imgs.milo, 74, 78, 156, 286, "contain");
    drawFitted(g, imgs.nescafe, 254, 78, 156, 286, "contain");
    drawFitted(g, imgs.vital, w - 410, 78, 156, 286, "contain");
    drawFitted(g, imgs.angkorLogo, w - 230, 78, 156, 286, "contain");
    g.strokeStyle = "rgba(230,216,180,0.6)"; g.lineWidth = 3;
    g.strokeRect(68, 72, 168, 298); g.strokeRect(248, 72, 168, 298);
    g.strokeRect(w - 416, 72, 168, 298); g.strokeRect(w - 236, 72, 168, 298);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#edd284";
    g.font = 'bold 100px "Preah Vihear", Georgia, serif';
    g.fillText("ហាងលក់ចាប់ហួយ ស្រីមុំ", w / 2, 142, 1160);
    g.fillStyle = "#f4ebd4";
    g.font = 'bold 46px Georgia, serif';
    g.fillText("SREY MOM GROCERY · COLD DRINKS · WING & TOP-UP", w / 2, 244, 1160);
    g.fillStyle = "#e5dcc2";
    g.font = 'bold 38px "Preah Vihear", serif';
    g.fillText("ភេសជ្ជៈត្រជាក់ · អង្ករ · ប្រេងកាត · គ្រឿងទេស · កាតទូរស័ព្ទ · វេរលុយ", w / 2, 326, 1160);
    ep1FooterBar(g, w, h, "ANGKOR BEER · CAMBODIA BEER · COCA-COLA · MILO · VITAL · SMART · WING · 017 302 915", 37);
    out.banner_grocery_shop = pngOf(c);
  }

  // --------------------------------------------------- 9. TA SAING'S SHOP SIGN (Ep1 vintage painted wood/enamel)
  {
    const w = 2048, h = 384;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, "#a89c80", "#8e2018", 8);
    drawLotus(g, 165, h * 0.48, 68, "rgba(156,44,36,0.85)", "rgba(62,88,42,0.8)");
    drawLotus(g, w - 165, h * 0.48, 68, "rgba(156,44,36,0.85)", "rgba(62,88,42,0.8)");
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#8a1c15";
    g.font = 'bold 120px "Preah Vihear", Georgia, serif';
    g.fillText("ហាង តាសាំង · អាចារ្យវត្តព្រៃស្រែ", w / 2, 130, 1540);
    g.fillStyle = "#162a56";
    g.font = 'bold 52px "Preah Vihear", serif';
    g.fillText("ប្រេងកាត · អង្ករ · ទៀន · ធូប · ស្បង់ចីពរ · គ្រឿងសំណែន", w / 2, 246, 1560);
    ep1FooterBar(g, w, h, "TA SAING PAGODA SHOP · CALTEX KEROSENE · MATCHES · OFFERINGS", 34);
    out.banner_tasaing_shop = pngOf(c);
  }

  // --------------------------------------------------- 10. EPISODE 1 STYLE TIN SPONSOR PLAQUES (512x320 exact match!)
  function makePlaque(name, bgHex, borderHex, header, sub, drawCenter) {
    const w = 512, h = 320;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    ep1EnamelBase(g, w, h, bgHex, borderHex, 4);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = borderHex;
    g.font = 'bold 26px "Preah Vihear", Georgia, serif';
    g.fillText(header, w / 2, 44, 456);
    drawCenter(g, w, h);
    g.fillStyle = "rgba(20,15,11,0.62)";
    g.fillRect(20, h - 54, w - 40, 32);
    g.fillStyle = "#efe4c8";
    g.font = 'bold 17px "Preah Vihear", Georgia, serif';
    g.fillText(sub, w / 2, h - 38, 452);
    out[name] = pngOf(c);
  }

  makePlaque("plaque_cambodia_beer", "#7e1416", "#e6c468", "ស្រាបៀរកម្ពុជា · CAMBODIA BEER", "ភេសជ្ជៈត្រជាក់ · ICE COLD BEER", (g) => {
    drawFitted(g, imgs.angkorWat, 44, 68, 424, 184, "cover");
    g.fillStyle = "rgba(18,12,10,0.45)"; g.fillRect(44, 188, 424, 64);
    g.fillStyle = "#f2d274"; g.font = 'bold 46px Georgia, serif';
    g.fillText("CAMBODIA BEER", 256, 222);
  });

  makePlaque("plaque_vital_water", "#103568", "#e2e9f4", "ទឹកបរិសុទ្ធ វីតាល់ · VITAL WATER", "VITAL PREMIUM WATER · កម្ពុជា", (g) => {
    drawFitted(g, imgs.vital, 64, 68, 384, 188, "cover");
  });

  makePlaque("plaque_wing_telco", "#164426", "#e8d68c", "WING · វេរលុយ · បញ្ចូលកាត", "SMART · CELLCARD · METFONE · 012/010/097", (g) => {
    g.fillStyle = "#5c8416"; g.fillRect(42, 74, 428, 78);
    g.strokeStyle = "#e8d68c"; g.lineWidth = 2; g.strokeRect(42, 74, 428, 78);
    g.fillStyle = "#f4f2e0"; g.font = 'bold 46px Georgia, serif';
    g.fillText("WING  ·  វេរលុយ", 256, 114, 400);
    const ops = [["#166930", "SMART", "010 / 096"], ["#a64c12", "CELLCARD", "012 / 017"], ["#8f1a1c", "METFONE", "097 / 088"]];
    ops.forEach(([bg, nm, num], i) => {
      const x = 42 + i * 146;
      g.fillStyle = bg; g.fillRect(x, 166, 136, 86);
      g.strokeRect(x, 166, 136, 86);
      g.fillStyle = "#f2ecda"; g.font = 'bold 20px Georgia, serif'; g.fillText(nm, x + 68, 196, 122);
      g.font = 'bold 17px Georgia, serif'; g.fillText(num, x + 68, 230, 122);
    });
  });

  makePlaque("plaque_coca_cola", "#8d1414", "#efe4d0", "ភេសជ្ជៈត្រជាក់ · ICE COLD", "COCA-COLA · FANTA · VITAL WATER", (g) => {
    drawFitted(g, imgs.cocaCola, 36, 68, 440, 186, "cover");
  });

  makePlaque("plaque_caltex_castrol", "#154026", "#e6d8b4", "ប្រេងកាត · ប្រេងម៉ាស៊ីន · OIL", "CALTEX KEROSENE · CASTROL 2T", (g) => {
    drawFitted(g, imgs.caltex, 36, 68, 212, 186, "cover");
    drawFitted(g, imgs.castrol, 264, 68, 212, 186, "cover");
  });

  makePlaque("plaque_angkor_beer", "#102848", "#d8b04a", "ស្រាបៀរអង្គរ · ANGKOR BEER", "ភេសជ្ជៈត្រជាក់ · COLD DRINKS", (g) => {
    drawFitted(g, imgs.angkorLogo, 72, 64, 368, 194, "contain");
  });

  // --------------------------------------------------- 11. RITUAL PACKAGING ATLAS (vintage Khmer incense/candle packs)
  {
    const w = 1024, h = 1024;
    const c = mkCanvas(w, h), g = c.getContext("2d");
    const cells = [
      [0, 0, "#7a1614", "ធូបក្រអូប អង្គរ", "ANGKOR INCENSE", "#e6c468"],
      [1, 0, "#8f1d18", "ធូបនាគមាស", "GOLDEN DRAGON", "#f0d47a"],
      [2, 0, "#5c1212", "ធូបផ្កាឈូក", "LOTUS JOSS", "#e4bc62"],
      [3, 0, "#855210", "ទៀនក្រមួនឃ្មុំ", "BEESWAX CANDLE", "#f5e4b4"],
      [0, 1, "#9a7220", "ក្រដាសសែនមាស", "GOLD JOSS PAPER", "#6e1010"],
      [1, 1, "#7c776c", "ក្រដាសប្រាក់", "SILVER JOSS", "#2c2218"],
      [2, 1, "#1e4826", "រំលែកទុក្ខ", "KHMER CONDOLENCE", "#efe4c8"],
      [3, 1, "#14243c", "ប្រពៃណីខ្មែរ", "KHMER KBACH", "#d8b45c"],
    ];
    for (const [cx, cy, bg, km, en, acc] of cells) {
      const x = cx * 256, y = cy * 512;
      g.fillStyle = bg; g.fillRect(x, y, 256, 512);
      g.strokeStyle = acc; g.lineWidth = 6; g.strokeRect(x + 12, y + 12, 232, 488);
      drawLotus(g, x + 128, y + 148, 52, acc, "#3a100c");
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = acc;
      g.font = 'bold 30px "Preah Vihear", serif';
      g.fillText(km, x + 128, y + 292, 212);
      g.fillStyle = "#efe4c8";
      g.font = 'bold 21px Georgia, serif';
      g.fillText(en, x + 128, y + 362, 212);
      g.font = '22px "Preah Vihear", serif';
      g.fillText("ភ្ជុំបិណ្ឌ · កម្ពុជា", x + 128, y + 432, 212);
    }
    out.atlas_ritual_packs = pngOf(c);
  }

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
  for (const [name, png] of Object.entries(baked)) {
    const isAtlas = name === "atlas_ritual_packs";
    const isBanner = name.startsWith("banner_");
    await applyEp1RustWeathering(Buffer.from(png, "base64"), path.join(OUT_DIR, name), {
      isAtlas,
      edgeFrac: isBanner ? 0.095 : 0.085,
      rustScale: isBanner ? 0.92 : 1.0,
    });
  }
}

await buildCommonsCrops();
const assets = await prepareAssets();
await runChromeBaker(assets);
console.log("[road-textures] done (Episode 1 vintage enamel style).");
