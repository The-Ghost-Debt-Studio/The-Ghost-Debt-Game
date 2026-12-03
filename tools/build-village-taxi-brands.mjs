/**
 * Builds all real 1990s–2000s Cambodian & non-Thai regional brand textures for
 * Episode 1 Driving (Taxi) and Village (Roadside Shops + Village House) scenes:
 *
 *   1. public/assets/ep1/village-brands/T_village_shop_goods_real.webp
 *      2048×2048 replacement atlas matching the exact 64 UV cells of
 *      tools/areas/shop_goods.py (32 WRAP + 32 FACE), keeping authentic Khmer
 *      shop signs (price_list, no_credit, teeth_chart, shrine_paper, lottery,
 *      notebook, incense, candles, calendar grid) while replacing every single
 *      product cell with real internet-sourced non-Thai packaging.
 *
 *   2. Individual compact .webp brand textures under
 *      public/assets/ep1/village-brands/ for 3D props in the Taxi Cabin and
 *      Village House interiors (reusing public/assets/ep1/studio-brands/ too).
 *
 * STRICT ZERO-THAILAND POLICY: zero Thai brands, zero Thai script anywhere.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  buildAllRealisticPropTextures,
  renderCambodianCalendarBuffer,
} from "./build-realistic-props-textures.mjs";

const ROOT = process.cwd();
const STUDIO_RAW = path.join(ROOT, "art-source/textures/ep1/studio-brands/raw");
const VILLAGE_RAW = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
const BASE_ATLAS = path.join(ROOT, "art-source/textures/ep1/T_ep1_shop_goods_BC.png");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");

fs.mkdirSync(OUT_DIR, { recursive: true });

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

function rawPath(src) {
  if (src.startsWith("studio/")) return path.join(STUDIO_RAW, src.slice(7));
  if (src.startsWith("village/")) return path.join(VILLAGE_RAW, src.slice(8));
  return src;
}

/**
 * Loads, optionally rotates & crops (normalized fractions [left, top, width, height]),
 * fits to target W×H, and applies subtle vintage 1990s weathering.
 */
async function renderCrop(spec, w, h) {
  const p = rawPath(spec.src);
  let img = sharp(p);
  if (spec.rotate) img = img.rotate(spec.rotate);
  // Materialize rotation before extracting normalized crop
  const rotBuf = await img.png().toBuffer();
  const meta = await sharp(rotBuf).metadata();
  let pipe = sharp(rotBuf);
  if (spec.crop) {
    const [cl, ct, cw, ch] = spec.crop;
    const left = Math.max(0, Math.round(meta.width * cl));
    const top = Math.max(0, Math.round(meta.height * ct));
    const width = Math.max(8, Math.min(meta.width - left, Math.round(meta.width * cw)));
    const height = Math.max(8, Math.min(meta.height - top, Math.round(meta.height * ch)));
    pipe = pipe.extract({ left, top, width, height });
  }
  const bg = spec.bg ?? { r: 28, g: 24, b: 20, alpha: 1 };
  pipe = pipe
    .resize(w, h, {
      fit: spec.fit ?? "cover",
      position: spec.position ?? "centre",
      background: bg,
    })
    .modulate({
      brightness: spec.brightness ?? 0.94,
      saturation: spec.saturation ?? 0.92,
    });
  if (spec.tint) pipe = pipe.tint(spec.tint);
  const buf = await pipe.png().toBuffer();

  // Subtle vintage paper/grime vignette border for period cohesion
  const grime = Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1a120a" stop-opacity="0.18"/>
          <stop offset="12%" stop-color="#1a120a" stop-opacity="0"/>
          <stop offset="88%" stop-color="#1a120a" stop-opacity="0"/>
          <stop offset="100%" stop-color="#1a120a" stop-opacity="0.22"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#g)"/>
      <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="none" stroke="#18120c" stroke-opacity="0.24" stroke-width="1"/>
    </svg>`,
  );
  return sharp(buf)
    .composite([{ input: grime, blend: "over" }])
    .png()
    .toBuffer();
}

/**
 * Builds a special royal-blue + gold State Express 555 cigarette pack front using
 * the real Wikimedia State Express 555 emblem!
 */
async function renderStateExpress555(w, h) {
  const logoBuf = await sharp(rawPath("village/state_express_555_logo.png"))
    .resize(Math.round(w * 0.78), Math.round(h * 0.52), {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
  const baseSvg = Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#102559"/>
          <stop offset="50%" stop-color="#173475"/>
          <stop offset="100%" stop-color="#0b1a42"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#b)"/>
      <rect x="${Math.round(w * 0.05)}" y="${Math.round(h * 0.04)}" width="${Math.round(w * 0.9)}" height="${Math.round(h * 0.92)}" fill="none" stroke="#d4af37" stroke-width="${Math.max(2, Math.round(w * 0.018))}"/>
      <rect x="0" y="${Math.round(h * 0.24)}" width="${w}" height="${Math.max(3, Math.round(h * 0.02))}" fill="#d4af37"/>
      <text x="${w / 2}" y="${Math.round(h * 0.165)}" text-anchor="middle" fill="#e6c862" font-family="Georgia, serif" font-weight="bold" font-size="${Math.round(w * 0.092)}" letter-spacing="0.5">STATE EXPRESS</text>
      <text x="${w / 2}" y="${Math.round(h * 0.87)}" text-anchor="middle" fill="#e6c862" font-family="Georgia, serif" font-weight="bold" font-size="${Math.round(w * 0.088)}" letter-spacing="2">555 GOLD</text>
      <text x="${w / 2}" y="${Math.round(h * 0.93)}" text-anchor="middle" fill="#c8b070" font-family="sans-serif" font-size="${Math.round(w * 0.052)}">LONDON · FILTER KINGS</text>
    </svg>`,
  );
  const meta = await sharp(logoBuf).metadata();
  return sharp(baseSvg)
    .composite([
      {
        input: logoBuf,
        left: Math.round((w - meta.width) / 2),
        top: Math.round(h * 0.29),
      },
    ])
    .png()
    .toBuffer();
}

/**
 * Builds a 512×128 double-sided bottle/tin wrap cell (two 256×128 copies side-by-side
 * so labels read upright from both sides of cylindrical shop bottles & tins).
 */
async function renderWrapCell(spec) {
  const half = await renderCrop(spec, 256, 128);
  return sharp({
    create: { width: 512, height: 128, channels: 4, background: { r: 24, g: 20, b: 16, alpha: 1 } },
  })
    .composite([
      { input: half, left: 0, top: 0 },
      { input: half, left: 256, top: 0 },
    ])
    .png()
    .toBuffer();
}

// ---------------------------------------------------------------------------
// 1. ALL 32 WRAP CELL SPECS (exact index order of shop_goods.py WRAP)
//    100% real non-Thai Cambodian & regional brands!
// ---------------------------------------------------------------------------
const WRAP_SPECS = {
  fish_sauce: {
    src: "studio/kampot_fish_sauce.jpg",
    crop: [0.39, 0.44, 0.22, 0.34],
    fit: "cover",
  },
  soy_sauce: {
    src: "studio/maggi_seasoning.jpg",
    crop: [0.33, 0.56, 0.34, 0.28],
    fit: "cover",
  },
  chili: {
    src: "village/chinsu_chili.jpg",
    crop: [0.27, 0.15, 0.46, 0.38],
    fit: "cover",
  },
  cooking_oil: {
    src: "village/knife_cooking_oil.jpg",
    crop: [0.16, 0.43, 0.4, 0.34],
    fit: "cover",
  },
  orange: {
    src: "village/fanta_orange.jpg",
    rotate: -90,
    crop: [0.12, 0.2, 0.76, 0.62],
    fit: "cover",
  },
  beer: {
    src: "village/angkor_beer_logo.jpg",
    crop: [0.02, 0.14, 0.46, 0.72],
    fit: "cover",
  },
  rice_spirit: {
    src: "village/erguotou_spirit.jpg",
    crop: [0.32, 0.34, 0.18, 0.38],
    fit: "cover",
  },
  condensed_milk: {
    src: "studio/longevity_milk.jpg",
    crop: [0.2, 0.26, 0.6, 0.56],
    fit: "cover",
  },
  coffee: {
    src: "studio/nescafe_classic.png",
    crop: [0.25, 0.34, 0.5, 0.44],
    fit: "cover",
  },
  hair_oil: {
    src: "village/brylcreem.jpg",
    crop: [0.33, 0.36, 0.42, 0.44],
    fit: "cover",
  },
  balm: {
    src: "studio/eagle_oil.jpg",
    crop: [0.28, 0.2, 0.44, 0.58],
    fit: "cover",
  },
  talc: {
    src: "studio/agnesia_powder.png",
    crop: [0.3, 0.22, 0.4, 0.58],
    fit: "cover",
  },
  shampoo: {
    src: "studio/sunsilk_black.png",
    crop: [0.34, 0.3, 0.32, 0.44],
    fit: "cover",
  },
  vinegar: {
    src: "village/pearl_river_vinegar.jpg",
    crop: [0.12, 0.46, 0.76, 0.4],
    fit: "fill",
  },
  soda: {
    src: "village/coca_cola.jpg",
    rotate: 90,
    crop: [0.18, 0.3, 0.64, 0.4],
    fit: "cover",
  },
  canned_fish: {
    src: "studio/ayam_sardines.jpg",
    crop: [0.14, 0.22, 0.72, 0.64],
    fit: "cover",
  },
  engine_oil: {
    src: "village/castrol_2t.jpg",
    crop: [0.22, 0.24, 0.56, 0.54],
    fit: "cover",
  },
  kerosene: {
    src: "studio/caltex_kerosene.jpg",
    crop: [0.26, 0.16, 0.48, 0.68],
    fit: "cover",
  },
  cough_syrup: {
    src: "village/nin_jiom_sg.jpg",
    crop: [0.26, 0.22, 0.48, 0.54],
    fit: "cover",
  },
  perfume: {
    src: "village/florida_water.jpg",
    crop: [0.06, 0.12, 0.88, 0.74],
    fit: "cover",
  },
  thread: {
    src: "village/coats_thread.jpg",
    crop: [0.04, 0.08, 0.92, 0.84],
    fit: "cover",
  },
  sweets: {
    src: "village/white_rabbit.jpg",
    rotate: -28,
    crop: [0.22, 0.22, 0.52, 0.3],
    fit: "cover",
  },
  palm_sugar: {
    src: "village/milo_tin.jpg",
    crop: [0.6, 0.5, 0.31, 0.38],
    fit: "cover",
  },
  pickles: {
    src: "village/lkk_chili.jpg",
    crop: [0.18, 0.26, 0.66, 0.56],
    fit: "cover",
  },
  prahok: {
    src: "studio/three_crabs_sauce.png",
    crop: [0.36, 0.38, 0.28, 0.44],
    fit: "cover",
  },
  tea: {
    src: "studio/jasmine_tea.jpg",
    crop: [0.26, 0.22, 0.48, 0.56],
    fit: "cover",
  },
  biscuits: {
    src: "studio/danisa_tin.png",
    crop: [0.14, 0.2, 0.72, 0.6],
    fit: "cover",
  },
  battery: {
    src: "village/eveready_battery.jpg",
    crop: [0.16, 0.18, 0.68, 0.68],
    fit: "cover",
  },
  grease: {
    src: "village/shell_x100.jpg",
    crop: [0.06, 0.12, 0.84, 0.76],
    fit: "cover",
  },
  coconut: {
    src: "village/kara_coconut.png",
    crop: [0.2, 0.26, 0.54, 0.48],
    fit: "contain",
    bg: { r: 236, g: 240, b: 232, alpha: 1 },
  },
  lotion: {
    src: "village/nivea_french.jpg",
    crop: [0.1, 0.16, 0.8, 0.68],
    fit: "cover",
  },
  alcohol: {
    src: "studio/dettol_v2.jpg",
    crop: [0.28, 0.3, 0.44, 0.5],
    fit: "cover",
  },
};

// ---------------------------------------------------------------------------
// 2. FACE CELL OVERRIDES (product boxes/packets/tins/cassettes/coasters)
//    Authentic Khmer signs (incense, candles, notebook, lottery, teeth_chart,
//    price_list, shrine_paper, no_credit) remain intact from T_ep1_shop_goods_BC.
// ---------------------------------------------------------------------------
const FACE_OVERRIDES = {
  cig_red: {
    src: "village/marlboro_old.jpg",
    rotate: 90,
    crop: [0.22, 0.16, 0.54, 0.66],
    fit: "cover",
  },
  cig_blue: { special: "state_express_555" },
  matches: {
    src: "studio/matchbox_wiki.jpg",
    crop: [0.27, 0.18, 0.54, 0.42],
    fit: "cover",
  },
  noodles_red: {
    src: "studio/haohao_noodles.png",
    crop: [0.06, 0.08, 0.88, 0.84],
    fit: "cover",
  },
  noodles_yellow: {
    src: "village/indomie_migoreng.jpg",
    crop: [0.03, 0.04, 0.94, 0.92],
    fit: "cover",
  },
  soap: {
    src: "studio/imperial_leather.jpg",
    crop: [0.06, 0.1, 0.88, 0.8],
    fit: "cover",
  },
  washing_powder: {
    src: "studio/omo_vietnam.jpg",
    crop: [0.12, 0.06, 0.76, 0.88],
    fit: "cover",
  },
  tea_box: {
    src: "village/yeos_chrysanthemum.png",
    crop: [0.29, 0.01, 0.42, 0.96],
    fit: "cover",
  },
  toothpaste: {
    src: "studio/colgate.png",
    crop: [0.04, 0.28, 0.92, 0.44],
    fit: "cover",
  },
  medicine: {
    src: "village/panadol_sg.jpg",
    crop: [0.04, 0.16, 0.92, 0.64],
    fit: "cover",
  },
  razor: {
    src: "studio/gillette_blades.png",
    crop: [0.08, 0.12, 0.84, 0.76],
    fit: "cover",
  },
  cassette_a: {
    src: "village/tdk_d_cassette.jpg",
    crop: [0.14, 0.24, 0.72, 0.56],
    fit: "cover",
  },
  cassette_b: {
    src: "village/sony_hf_cassette.jpg",
    crop: [0.08, 0.16, 0.84, 0.52],
    fit: "cover",
  },
  biscuit_box: {
    src: "village/khong_guan.jpg",
    crop: [0.14, 0.08, 0.72, 0.84],
    fit: "cover",
  },
  snacks: {
    src: "village/lyly_crackers.jpg",
    crop: [0.08, 0.08, 0.84, 0.84],
    fit: "cover",
  },
  dried_squid: {
    src: "village/white_rabbit.jpg",
    rotate: -28,
    crop: [0.22, 0.2, 0.52, 0.34],
    fit: "cover",
  },
  shrimp_crackers: {
    src: "village/oishi_prawn.jpg",
    crop: [0.16, 0.04, 0.68, 0.92],
    fit: "cover",
  },
  hair_dye: {
    src: "village/bigen_powder.jpg",
    crop: [0.27, 0.01, 0.46, 0.96],
    fit: "cover",
  },
  spark_plug: {
    src: "village/ngk_plug_real.jpg",
    crop: [0.06, 0.04, 0.88, 0.92],
    fit: "cover",
  },
  needles: {
    src: "village/coats_thread.jpg",
    crop: [0.04, 0.06, 0.92, 0.88],
    fit: "cover",
  },
  face_powder: {
    src: "village/nivea_french.jpg",
    crop: [0.04, 0.04, 0.92, 0.92],
    fit: "cover",
  },
  watch_box: {
    src: "village/casio_f91w_box.jpg",
    crop: [0.06, 0.1, 0.58, 0.78],
    fit: "cover",
  },
  beer_card: {
    src: "village/angkor_beer_logo.jpg",
    crop: [0.51, 0.12, 0.47, 0.76],
    fit: "cover",
  },
};

// ---------------------------------------------------------------------------
// 3. INDIVIDUAL BRAND TEXTURES FOR TAXI CABIN & VILLAGE HOUSE 3D PROPS
// ---------------------------------------------------------------------------
const INDIVIDUAL_BRANDS = [
  {
    id: "cambodia_1997_map",
    w: 768,
    h: 960,
    spec: {
      src: "village/cambodia_1997_map.jpg",
      crop: [0.02, 0.02, 0.96, 0.96],
      fit: "cover",
      brightness: 0.9,
      saturation: 0.84,
      tint: { r: 238, g: 224, b: 196 },
    },
  },
  {
    id: "angkor_beer_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/angkor_beer_logo.jpg",
      crop: [0.02, 0.12, 0.47, 0.76],
      fit: "cover",
    },
  },
  {
    id: "vital_water_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/vital_water.jpg",
      crop: [0.04, 0.24, 0.4, 0.34],
      fit: "cover",
    },
  },
  {
    id: "state_express_555",
    w: 320,
    h: 480,
    special: "state_express_555",
  },
  {
    id: "marlboro_red",
    w: 320,
    h: 480,
    spec: {
      src: "village/marlboro_old.jpg",
      rotate: 90,
      crop: [0.22, 0.16, 0.54, 0.66],
      fit: "cover",
    },
  },
  {
    id: "tdk_cassette",
    w: 512,
    h: 320,
    spec: {
      src: "village/tdk_d_cassette.jpg",
      crop: [0.14, 0.24, 0.72, 0.54],
      fit: "cover",
    },
  },
  {
    id: "yeos_chrysanthemum",
    w: 320,
    h: 512,
    spec: {
      src: "village/yeos_chrysanthemum.png",
      crop: [0.29, 0.01, 0.42, 0.96],
      fit: "cover",
    },
  },
  {
    id: "brylcreem_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/brylcreem.jpg",
      crop: [0.33, 0.36, 0.42, 0.44],
      fit: "cover",
    },
  },
  {
    id: "nivea_tin_lid",
    w: 384,
    h: 384,
    spec: {
      src: "village/nivea_french.jpg",
      crop: [0.04, 0.04, 0.92, 0.92],
      fit: "cover",
    },
  },
  {
    id: "nin_jiom_box",
    w: 320,
    h: 512,
    spec: {
      src: "village/nin_jiom_sg.jpg",
      crop: [0.24, 0.06, 0.52, 0.88],
      fit: "cover",
    },
  },
  {
    id: "panadol_box",
    w: 512,
    h: 320,
    spec: {
      src: "village/panadol_sg.jpg",
      crop: [0.04, 0.16, 0.92, 0.64],
      fit: "cover",
    },
  },
  {
    id: "milo_tin_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/milo_tin.jpg",
      crop: [0.6, 0.5, 0.31, 0.38],
      fit: "cover",
    },
  },
  {
    id: "knife_oil_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/knife_cooking_oil.jpg",
      crop: [0.16, 0.43, 0.4, 0.34],
      fit: "cover",
    },
  },
  {
    id: "chinsu_chili_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/chinsu_chili.jpg",
      crop: [0.27, 0.15, 0.46, 0.38],
      fit: "cover",
    },
  },
  {
    id: "indomie_pack",
    w: 512,
    h: 384,
    spec: {
      src: "village/indomie_migoreng.jpg",
      crop: [0.03, 0.04, 0.94, 0.92],
      fit: "cover",
    },
  },
  {
    id: "khong_guan_tin",
    w: 384,
    h: 480,
    spec: {
      src: "village/khong_guan.jpg",
      crop: [0.14, 0.08, 0.72, 0.84],
      fit: "cover",
    },
  },
  {
    id: "eveready_battery",
    w: 512,
    h: 256,
    spec: {
      src: "village/eveready_battery.jpg",
      crop: [0.16, 0.18, 0.68, 0.68],
      fit: "cover",
    },
  },
  {
    id: "castrol_2t_tin",
    w: 512,
    h: 256,
    spec: {
      src: "village/castrol_2t.jpg",
      crop: [0.22, 0.24, 0.56, 0.54],
      fit: "cover",
    },
  },
  {
    id: "coca_cola_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/coca_cola.jpg",
      rotate: 90,
      crop: [0.18, 0.3, 0.64, 0.4],
      fit: "cover",
    },
  },
  {
    id: "fanta_orange_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/fanta_orange.jpg",
      rotate: -90,
      crop: [0.12, 0.2, 0.76, 0.62],
      fit: "cover",
    },
  },
  {
    id: "pearl_river_vinegar",
    w: 512,
    h: 256,
    spec: {
      src: "village/pearl_river_vinegar.jpg",
      crop: [0.12, 0.46, 0.76, 0.4],
      fit: "fill",
    },
  },
  {
    id: "erguotou_rice_wine",
    w: 512,
    h: 256,
    spec: {
      src: "village/erguotou_spirit.jpg",
      crop: [0.32, 0.34, 0.18, 0.38],
      fit: "cover",
    },
  },
  {
    id: "florida_water_label",
    w: 512,
    h: 256,
    spec: {
      src: "village/florida_water.jpg",
      crop: [0.06, 0.12, 0.88, 0.74],
      fit: "cover",
    },
  },
  {
    id: "nin_jiom_bottle",
    w: 512,
    h: 256,
    spec: {
      src: "village/nin_jiom_sg.jpg",
      crop: [0.26, 0.22, 0.48, 0.54],
      fit: "cover",
    },
  },
];

async function buildAtlas(calStdBuf) {
  const composites = [];

  // 1. All 32 WRAP cells (top half: y = 0..1024, 4×8 cells of 512×128)
  for (let i = 0; i < WRAP_NAMES.length; i++) {
    const key = WRAP_NAMES[i];
    const spec = WRAP_SPECS[key];
    if (!spec) throw new Error(`Missing WRAP_SPECS entry for ${key}`);
    const left = (i % 4) * 512;
    const top = Math.floor(i / 4) * 128;
    const cellBuf = await renderWrapCell(spec);
    composites.push({ input: cellBuf, left, top });
  }

  // 2. FACE overrides (bottom half: y = 1024..2048, 8×4 cells)
  for (let i = 0; i < FACE_SPECS.length; i++) {
    const [key] = FACE_SPECS[i];
    const [left, top, w, h] = faceRect(i);
    if (key === "calendar") {
      // Replace the entire shop calendar cell with the real May 1998 Cambodian wall calendar!
      const calCell = await sharp(calStdBuf).resize(w, h, { fit: "fill" }).png().toBuffer();
      composites.push({ input: calCell, left, top });
      continue;
    }
    const spec = FACE_OVERRIDES[key];
    if (!spec) continue;
    const buf =
      spec.special === "state_express_555"
        ? await renderStateExpress555(w, h)
        : await renderCrop(spec, w, h);
    composites.push({ input: buf, left, top });
  }

  const outPath = path.join(OUT_DIR, "T_village_shop_goods_real.webp");
  await sharp(BASE_ATLAS)
    .resize(2048, 2048)
    .composite(composites)
    .webp({ quality: 86, effort: 5 })
    .toFile(outPath);

  const stat = fs.statSync(outPath);
  console.log(
    `Built atlas: ${outPath} (${(stat.size / 1024).toFixed(1)} KB, ${composites.length} cells)`,
  );
  return outPath;
}

async function buildIndividuals() {
  let totalBytes = 0;
  for (const item of INDIVIDUAL_BRANDS) {
    const buf =
      item.special === "state_express_555"
        ? await renderStateExpress555(item.w, item.h)
        : await renderCrop(item.spec, item.w, item.h);
    const outPath = path.join(OUT_DIR, `${item.id}.webp`);
    await sharp(buf).webp({ quality: 86, effort: 5 }).toFile(outPath);
    totalBytes += fs.statSync(outPath).size;
  }
  console.log(
    `Built ${INDIVIDUAL_BRANDS.length} individual village/taxi brands (${(totalBytes / 1024).toFixed(1)} KB total)`,
  );
}

async function main() {
  const { calStd } = await buildAllRealisticPropTextures();
  const atlasPath = await buildAtlas(calStd ?? (await renderCambodianCalendarBuffer("standard")));
  await buildIndividuals();

  // Optional visual verification contact sheets in scratch/
  const scratchDir =
    "/Users/bondeth/.gemini/antigravity/brain/c4e24dd0-fd25-4bd8-a77b-6b0cc0b32a73/scratch";
  if (fs.existsSync(scratchDir)) {
    await sharp(atlasPath)
      .resize(1024, 1024)
      .png()
      .toFile(path.join(scratchDir, "village_atlas_preview.png"));

    const cols = 6;
    const rows = Math.ceil(INDIVIDUAL_BRANDS.length / cols);
    const tw = 200,
      th = 200,
      pad = 14,
      lh = 24;
    const comps = [];
    for (let i = 0; i < INDIVIDUAL_BRANDS.length; i++) {
      const b = INDIVIDUAL_BRANDS[i];
      const col = i % cols,
        row = Math.floor(i / cols);
      const x = pad + col * (tw + pad),
        y = pad + row * (th + lh + pad);
      const tile = await sharp(path.join(OUT_DIR, `${b.id}.webp`))
        .resize(tw, th, { fit: "contain", background: { r: 24, g: 24, b: 28, alpha: 1 } })
        .png()
        .toBuffer();
      const lbl = Buffer.from(
        `<svg width="${tw}" height="${lh}"><rect width="${tw}" height="${lh}" fill="#111"/><text x="6" y="17" fill="#eee" font-family="sans-serif" font-size="13">${b.id}</text></svg>`,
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
      .toFile(path.join(scratchDir, "village_brands_contact.png"));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
