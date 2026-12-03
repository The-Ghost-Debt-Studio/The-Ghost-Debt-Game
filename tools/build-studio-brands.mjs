/**
 * Builds game-ready weathered 1990s-2000s Cambodian studio product textures (.webp)
 * from real product packaging images in art-source/textures/ep1/studio-brands/raw/.
 *
 * STRICT RULE: Zero Thailand products and zero Thai script anywhere in the catalog.
 * Only authentic Cambodian local brands (Rasmei Kampuchea, Koh Santepheap, Cambodia Post,
 * Ngov Heng Kampot Fish Sauce) and non-Thai international/regional classics common in
 * 1990s-2000s Phnom Penh households (Singapore, Malaysia, China, Vietnam, Indonesia,
 * Japan, Europe/Global).
 *
 * Usage: node tools/build-studio-brands.mjs
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const RAW_DIR = "art-source/textures/ep1/studio-brands/raw";
const OUT_DIR = "public/assets/ep1/studio-brands";
fs.mkdirSync(OUT_DIR, { recursive: true });

/** Deterministic PRNG for repeatable print grain & patina. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Applies subtle 1990s Phnom Penh tropical studio aging to a cropped label image:
 * - Tames harsh modern studio white (which otherwise blows out under warm lamps)
 * - Adds gentle warm paper/tin patina + slight ink fade
 * - Subtle edge wear/handling darkening & fine print grain
 */
async function weatherBuffer(buf, opts = {}) {
  const {
    fade = 0.08,
    warmth = 0.14,
    darken = 0.9,
    edgeWear = 0.16,
    grainAmt = 0.045,
    seed = 101,
    circular = false,
  } = opts;

  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const rng = mulberry32(seed);
  const out = Buffer.from(data);

  // Warm tea/tungsten studio paper tint
  const tintR = 232;
  const tintG = 216;
  const tintB = 186;

  for (let y = 0; y < h; y++) {
    const ny = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5) / w;
      const idx = (y * w + x) * 4;
      let r = out[idx];
      let g = out[idx + 1];
      let b = out[idx + 2];

      // 1. Slight desaturation / vintage ink fade
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      r = r + (lum - r) * fade;
      g = g + (lum - g) * fade;
      b = b + (lum - b) * fade;

      // 2. Warm yellowing / highlight compression (prevents glowing white under tungsten)
      r = r * (1 - warmth) + ((r * tintR) / 255) * warmth;
      g = g * (1 - warmth) + ((g * tintG) / 255) * warmth;
      b = b * (1 - warmth) + ((b * tintB) / 255) * warmth;

      // 3. Soft edge/rim handling patina
      let edge;
      if (circular) {
        const d = Math.hypot(nx - 0.5, ny - 0.5) * 2;
        edge = Math.max(0, Math.min(1, (d - 0.82) / 0.18));
      } else {
        const ex = Math.min(nx, 1 - nx);
        const ey = Math.min(ny, 1 - ny);
        const d = Math.min(ex, ey);
        edge = Math.max(0, Math.min(1, (0.07 - d) / 0.07));
      }

      // 4. Fine micro-grain + subtle mottled wear
      const gVal = (rng() - 0.5) * 2 * grainAmt;
      const mult = darken * (1 - edge * edgeWear) * (1 + gVal);

      out[idx] = Math.max(0, Math.min(255, Math.round(r * mult)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round(g * mult)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round(b * mult)));
    }
  }

  return sharp(out, { raw: { width: w, height: h, channels: 4 } });
}

/**
 * Wraps a front-panel label onto a full 360-degree cylindrical sleeve texture with
 * matching background color so the back of the bottle/tin looks clean and authentic
 * instead of stretching a front photo all the way around.
 */
async function wrapOnSleeve(frontBuf, opts) {
  const { width = 512, height = 512, bgHex = "#f2ead8", frontFrac = 0.62, padY = 0.04 } = opts;
  const fw = Math.round(width * frontFrac);
  const fh = Math.round(height * (1 - padY * 2));
  const resized = await sharp(frontBuf).resize(fw, fh, { fit: "fill" }).png().toBuffer();

  const left = Math.round((width - fw) / 2);
  const top = Math.round((height - fh) / 2);

  // Subtle vertical back-panel ruled lines / bar-style detail so the rear isn't flat blank
  const backSvg = Buffer.from(`
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="${bgHex}"/>
      <rect x="0" y="0" width="${width}" height="${Math.round(height * 0.03)}" fill="rgba(0,0,0,0.08)"/>
      <rect x="0" y="${Math.round(height * 0.97)}" width="${width}" height="${Math.round(height * 0.03)}" fill="rgba(0,0,0,0.08)"/>
    </svg>
  `);

  return sharp(backSvg)
    .composite([{ input: resized, left, top }])
    .png()
    .toBuffer();
}

/**
 * Helper to crop normalized fractional box [left, top, width, height] from raw image.
 */
async function cropFrac(rawFile, [fx, fy, fw, fh], outW, outH, fit = "fill") {
  const fullPath = path.join(RAW_DIR, rawFile);
  const meta = await sharp(fullPath).metadata();
  const left = Math.max(0, Math.round(meta.width * fx));
  const top = Math.max(0, Math.round(meta.height * fy));
  const width = Math.max(1, Math.min(meta.width - left, Math.round(meta.width * fw)));
  const height = Math.max(1, Math.min(meta.height - top, Math.round(meta.height * fh)));
  return sharp(fullPath)
    .extract({ left, top, width, height })
    .resize(outW, outH, { fit })
    .png()
    .toBuffer();
}

/**
 * Specs for every single real 1990s-2000s brand texture exported to public/assets/ep1/studio-brands/.
 */
const SPECS = [
  // 1. Hero 202 Ink (Shanghai, China) — front bottle label (wrapped cleanly around bottle)
  {
    name: "hero_ink_label",
    build: async () => {
      const boxFront = await cropFrac("hero_ink_v2.jpg", [0.552, 0.245, 0.352, 0.555], 320, 384);
      return wrapOnSleeve(boxFront, {
        width: 512,
        height: 384,
        bgHex: "#ebe7dc",
        frontFrac: 0.58,
        padY: 0.04,
      });
    },
    weather: { warmth: 0.14, darken: 0.88, edgeWear: 0.2, seed: 101 },
  },
  // 2. Traditional Chinese/Khmer Rooster Ceramic Mug (rooster painted cleanly on cream glaze)
  {
    name: "rooster_mug",
    build: async () => {
      const { data, info } = await sharp(path.join(RAW_DIR, "rooster_mug.jpg"))
        .extract({ left: 230, top: 298, width: 256, height: 150 })
        .resize(280, 168, { fit: "fill" })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const { width: rw, height: rh } = info;
      const out = Buffer.from(data);
      for (let y = 0; y < rh; y++) {
        const ny = (y + 0.5) / rh;
        for (let x = 0; x < rw; x++) {
          const nx = (x + 0.5) / rw;
          const idx = (y * rw + x) * 4;
          const r = out[idx],
            g = out[idx + 1],
            b = out[idx + 2];
          const ex = (nx - 0.5) * 2;
          const ey = (ny - 0.5) * 2;
          const dist = Math.hypot(ex * 1.0, ey * 1.06);
          let alpha = Math.max(0, Math.min(1, (1.0 - dist) / 0.24));
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          if (lum > 136 && sat < 48) alpha *= Math.max(0, (162 - lum) / 26);
          out[idx + 3] = Math.round(alpha * 255);
        }
      }
      const roosterPng = await sharp(out, { raw: { width: rw, height: rh, channels: 4 } })
        .png()
        .toBuffer();
      const baseSvg = Buffer.from(`
        <svg width="512" height="320" xmlns="http://www.w3.org/2000/svg">
          <rect width="512" height="320" fill="#dfd6c0"/>
          <rect x="0" y="14" width="512" height="5" fill="#9a2b22" opacity="0.72"/>
          <rect x="0" y="294" width="512" height="6" fill="#234d30" opacity="0.52"/>
        </svg>
      `);
      return sharp(baseSvg)
        .composite([{ input: roosterPng, left: 116, top: 76 }])
        .png()
        .toBuffer();
    },
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.14, seed: 102 },
  },
  // 3. Pelikan BR 40 Classic Red-Blue Eraser (tightly cropped inside eraser body, zero blue background)
  {
    name: "pelikan_eraser",
    build: async () => {
      const rot = await sharp(path.join(RAW_DIR, "pelikan_eraser.jpg"))
        .rotate(34, { background: { r: 215, g: 120, b: 92, alpha: 1 } })
        .png()
        .toBuffer();
      const meta = await sharp(rot).metadata();
      return sharp(rot)
        .extract({
          left: Math.round(meta.width * 0.275),
          top: Math.round(meta.height * 0.42),
          width: Math.round(meta.width * 0.445),
          height: Math.round(meta.height * 0.135),
        })
        .resize(384, 144, { fit: "fill" })
        .png()
        .toBuffer();
    },
    weather: { warmth: 0.1, darken: 0.88, edgeWear: 0.16, seed: 103 },
  },
  // 4. Cambodia Post Stamp (Royaume du Cambodge / ព្រះរាជាណាចក្រកម្ពុជា)
  {
    name: "cambodia_stamp",
    build: () => cropFrac("cambodia_stamp.jpg", [0.02, 0.02, 0.96, 0.96], 256, 180),
    weather: { warmth: 0.15, darken: 0.86, edgeWear: 0.2, seed: 104 },
  },
  // 5. Vintage Asian Elephant Safety Matches (Wikimedia Straits/Singapore Swedish matchbox — ZERO Thai)
  {
    name: "matchbox_label",
    build: () => cropFrac("matchbox_wiki.jpg", [0.34, 0.245, 0.505, 0.425], 512, 340),
    weather: { warmth: 0.14, darken: 0.88, edgeWear: 0.2, seed: 105 },
  },
  // 6. Nescafé Classic (Malaysia/Global English glass jar — ZERO Thai)
  {
    name: "nescafe_label",
    build: async () => {
      const front = await cropFrac("nescafe_classic.png", [0.34, 0.31, 0.32, 0.48], 320, 384);
      return wrapOnSleeve(front, {
        width: 512,
        height: 384,
        bgHex: "#8d1c19",
        frontFrac: 0.62,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.14, darken: 0.86, edgeWear: 0.22, seed: 106 },
  },
  // 7. Rasmei Kampuchea Daily (រស្មីកម្ពុជា — Cambodian newspaper front page)
  {
    name: "rasmei_newspaper",
    build: () => cropFrac("rasmei_newspaper.jpg", [0.0, 0.0, 1.0, 1.0], 512, 768),
    weather: { fade: 0.22, warmth: 0.28, darken: 0.84, edgeWear: 0.24, grainAmt: 0.06, seed: 107 },
  },
  // 8. Koh Santepheap Daily (កោះសន្តិភាព — Cambodian newspaper front page)
  {
    name: "koh_newspaper",
    build: () => cropFrac("koh_newspaper.jpg", [0.0, 0.0, 1.0, 1.0], 512, 736),
    weather: { fade: 0.22, warmth: 0.28, darken: 0.84, edgeWear: 0.24, grainAmt: 0.06, seed: 108 },
  },
  // 9. Sunflower Brand Jasmine Tea Yellow Tin (Fujian, China — ZERO Thai, tight inside golden cylinder)
  {
    name: "jasmine_tea_tin",
    build: async () => {
      const front = await cropFrac("jasmine_tea.jpg", [0.305, 0.295, 0.39, 0.56], 360, 480);
      return wrapOnSleeve(front, {
        width: 512,
        height: 512,
        bgHex: "#cb901e",
        frontFrac: 0.68,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.1, darken: 0.88, edgeWear: 0.18, seed: 109 },
  },
  // 10. Baygon Mosquito Coil Box (English/Philippines — ZERO Thai, cleanly cropped above S&R corner)
  {
    name: "mosquito_coil_box",
    build: () => cropFrac("mosquito_coil.jpg", [0.065, 0.035, 0.785, 0.785], 512, 512),
    weather: { warmth: 0.14, darken: 0.84, edgeWear: 0.2, seed: 110 },
  },
  // 11. Dettol Classic Antiseptic Liquid (No COVID-19, Global English — ZERO Thai, clean inside label)
  {
    name: "dettol_label",
    build: async () => {
      const front = await cropFrac("dettol_v2.jpg", [0.352, 0.345, 0.295, 0.495], 320, 460);
      return wrapOnSleeve(front, {
        width: 512,
        height: 480,
        bgHex: "#ebeae2",
        frontFrac: 0.56,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.14, darken: 0.86, edgeWear: 0.18, seed: 111 },
  },
  // 12. Eagle Brand Medicated Oil (Borden, Singapore — ZERO Thai, tight inside green face)
  {
    name: "eagle_oil_label",
    build: async () => {
      const front = await cropFrac("eagle_oil.jpg", [0.255, 0.08, 0.39, 0.83], 320, 460);
      return wrapOnSleeve(front, {
        width: 512,
        height: 480,
        bgHex: "#156333",
        frontFrac: 0.6,
        padY: 0.02,
      });
    },
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.16, seed: 112 },
  },
  // 13. Axe Brand Universal Oil (Leung Kai Fook, Singapore — ZERO Thai)
  {
    name: "axe_oil_label",
    build: async () => {
      const front = await cropFrac("axe_oil.png", [0.18, 0.06, 0.25, 0.81], 280, 460);
      return wrapOnSleeve(front, {
        width: 512,
        height: 480,
        bgHex: "#edf0eb",
        frontFrac: 0.54,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.14, darken: 0.86, edgeWear: 0.18, seed: 113 },
  },
  // 14. Tiger Balm Red Ointment (Haw Par, Singapore — ZERO Thai)
  {
    name: "tiger_balm_label",
    build: async () => {
      const front = await cropFrac("tiger_balm_lid.png", [0.28, 0.34, 0.46, 0.48], 340, 240);
      return wrapOnSleeve(front, {
        width: 512,
        height: 256,
        bgHex: "#c92720",
        frontFrac: 0.64,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.18, seed: 114 },
  },
  // 15. Colgate Great Regular Flavor Red Toothpaste (Global English — ZERO Thai, no white strip)
  {
    name: "colgate_tube",
    build: () => cropFrac("colgate.png", [0.055, 0.425, 0.89, 0.182], 512, 200),
    weather: { warmth: 0.1, darken: 0.84, edgeWear: 0.14, seed: 115 },
  },
  // 16. Super Gillette Blue Blades Tuck Box (Global/Indochina — ZERO Thai)
  {
    name: "gillette_blades",
    build: () => cropFrac("gillette_blades.png", [0.0, 0.0, 1.0, 1.0], 512, 340),
    weather: { warmth: 0.14, darken: 0.86, edgeWear: 0.2, seed: 116 },
  },
  // 17. Cussons Imperial Leather Original Soap Wrapper (UK/Malaysia/Global English — ZERO Thai)
  {
    name: "imperial_leather",
    build: () => cropFrac("imperial_leather.jpg", [0.04, 0.22, 0.92, 0.56], 512, 320),
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.18, seed: 117 },
  },
  // 18. Lux Classic Embossed Soap Bar (Wikimedia — ZERO Thai, tight inside bar surface)
  {
    name: "lux_soap",
    build: () => cropFrac("lux_soap.jpg", [0.29, 0.43, 0.42, 0.24], 384, 240),
    weather: { warmth: 0.1, darken: 0.9, edgeWear: 0.08, seed: 118 },
  },
  // 19. Agnesia Antiseptic Cooling/Dusting Powder (Malaysia/Singapore — ZERO Thai, zero white edges)
  {
    name: "agnesia_powder",
    build: async () => {
      const front = await cropFrac("agnesia_powder.png", [0.365, 0.285, 0.27, 0.545], 300, 460);
      return wrapOnSleeve(front, {
        width: 512,
        height: 480,
        bgHex: "#b32125",
        frontFrac: 0.58,
        padY: 0.02,
      });
    },
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.16, seed: 119 },
  },
  // 20. Vintage Johnson's Baby Powder Classic Bottle (Global English — ZERO Thai, seamless cream)
  {
    name: "johnsons_powder",
    build: async () => {
      const front = await cropFrac("johnsons_powder.jpg", [0.345, 0.285, 0.31, 0.54], 300, 460);
      return wrapOnSleeve(front, {
        width: 512,
        height: 480,
        bgHex: "#c9c9c4",
        frontFrac: 0.58,
        padY: 0.02,
      });
    },
    weather: { warmth: 0.14, darken: 0.86, edgeWear: 0.16, seed: 120 },
  },
  // 21. Sunsilk Black Shine Shampoo (Malaysia/Singapore English — ZERO Thai)
  {
    name: "sunsilk_shampoo",
    build: async () => {
      const front = await cropFrac("sunsilk_black.png", [0.4, 0.23, 0.2, 0.62], 280, 500);
      return wrapOnSleeve(front, {
        width: 512,
        height: 512,
        bgHex: "#18161d",
        frontFrac: 0.54,
        padY: 0.02,
      });
    },
    weather: { warmth: 0.08, darken: 0.9, edgeWear: 0.14, seed: 121 },
  },
  // 22. Classic Vintage OMO Washing Powder Box (Wikimedia retro box — ZERO Thai, full-bleed OMO)
  {
    name: "omo_detergent",
    build: () => cropFrac("omo_classic.jpg", [0.11, 0.045, 0.525, 0.905], 384, 512),
    weather: { warmth: 0.16, darken: 0.84, edgeWear: 0.22, seed: 122 },
  },
  // 23. Ngov Heng Kampot Fish Sauce (Cambodia — ទឹកត្រីកំពត! Tight crop onto Khmer label)
  {
    name: "kampot_fish_sauce",
    build: async () => {
      const front = await cropFrac("kampot_fish_sauce.jpg", [0.44, 0.505, 0.12, 0.24], 280, 420);
      return wrapOnSleeve(front, {
        width: 512,
        height: 440,
        bgHex: "#1e5136",
        frontFrac: 0.56,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.18, seed: 123 },
  },
  // 24. Viet Huong Three Crabs Fish Sauce (Vietnam/Hong Kong — ZERO Thai, tight inside label)
  {
    name: "three_crabs_sauce",
    build: async () => {
      const front = await cropFrac("three_crabs_sauce.png", [0.405, 0.44, 0.19, 0.425], 300, 440);
      return wrapOnSleeve(front, {
        width: 512,
        height: 460,
        bgHex: "#c92c24",
        frontFrac: 0.58,
        padY: 0.02,
      });
    },
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.18, seed: 124 },
  },
  // 25. Maggi Seasoning Sauce (Switzerland/Global — iconic yellow-cap bottle, ZERO Thai)
  {
    name: "maggi_seasoning",
    build: async () => {
      const front = await cropFrac("maggi_seasoning.jpg", [0.39, 0.615, 0.22, 0.245], 320, 300);
      return wrapOnSleeve(front, {
        width: 512,
        height: 320,
        bgHex: "#e4b622",
        frontFrac: 0.62,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.16, seed: 125 },
  },
  // 26. Ayam Brand Sardines in Tomato Sauce — lid & rim band (Singapore/Malaysia — ZERO Thai)
  {
    name: "ayam_sardines",
    build: () => cropFrac("ayam_sardines.jpg", [0.22, 0.3, 0.56, 0.28], 512, 280),
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.16, seed: 126 },
  },
  // 27. Longevity Brand (Sữa Ông Thọ) Sweetened Condensed Milk (Vietnam — ZERO Thai, tight inside can)
  {
    name: "longevity_milk",
    build: async () => {
      const front = await cropFrac("longevity_milk.jpg", [0.275, 0.255, 0.45, 0.595], 360, 360);
      return wrapOnSleeve(front, {
        width: 512,
        height: 384,
        bgHex: "#deddd5",
        frontFrac: 0.7,
        padY: 0.03,
      });
    },
    weather: { warmth: 0.12, darken: 0.88, edgeWear: 0.16, seed: 127 },
  },
  // 28. Acecook Hao Hao Instant Noodles (Vietnam — ZERO Thai)
  {
    name: "haohao_noodles",
    build: () => cropFrac("haohao_noodles.png", [0.05, 0.03, 0.9, 0.94], 512, 400),
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.16, seed: 128 },
  },
  // 29. Ajinomoto MSG Seasoning Pouch (Malaysia/Japan — ZERO Thai)
  {
    name: "ajinomoto_msg",
    build: () => cropFrac("ajinomoto.jpg", [0.16, 0.12, 0.68, 0.75], 384, 512),
    weather: { warmth: 0.12, darken: 0.86, edgeWear: 0.18, seed: 129 },
  },
  // 30. Vintage Caltex Home Kerosine Tin (Global — ZERO Thai, clean wall face)
  {
    name: "caltex_kerosene",
    build: () => cropFrac("caltex_kerosene.jpg", [0.295, 0.145, 0.41, 0.67], 512, 512),
    weather: { warmth: 0.1, darken: 0.84, edgeWear: 0.28, grainAmt: 0.055, seed: 130 },
  },
  // 31. Danisa Butter Cookies Blue Round Tin Lid (Indonesia/Denmark — ZERO Thai)
  {
    name: "danisa_tin_lid",
    build: () => cropFrac("danisa_tin.png", [0.04, 0.04, 0.92, 0.92], 512, 512),
    weather: { warmth: 0.1, darken: 0.88, edgeWear: 0.2, circular: true, seed: 131 },
  },
];

let totalBytes = 0;
const outputs = [];

for (const spec of SPECS) {
  const baseBuf = await spec.build();
  const weathered = await weatherBuffer(baseBuf, spec.weather);
  const outPath = path.join(OUT_DIR, `${spec.name}.webp`);
  await weathered.webp({ quality: 84, effort: 5 }).toFile(outPath);
  const stat = fs.statSync(outPath);
  totalBytes += stat.size;
  outputs.push(outPath);
  console.log(`  BUILT ${spec.name.padEnd(20)} ${(stat.size / 1024).toFixed(1)} KB`);
}

console.log(`\nTotal: ${outputs.length} WebP textures, ${(totalBytes / 1024).toFixed(1)} KB`);

// Build visual verification contact sheets of ALL processed WebPs!
for (let sheet = 0; sheet < 2; sheet++) {
  const batch = outputs.slice(sheet * 16, (sheet + 1) * 16);
  if (!batch.length) continue;
  const cols = 4,
    rows = Math.ceil(batch.length / 4),
    tile = 320;
  const composites = [];
  for (let i = 0; i < batch.length; i++) {
    const p = batch[i];
    const f = path.basename(p, ".webp");
    const meta = await sharp(p).metadata();
    const resized = await sharp(p)
      .resize(tile - 16, tile - 44, {
        fit: "contain",
        background: { r: 30, g: 30, b: 34, alpha: 1 },
      })
      .png()
      .toBuffer();
    const labelSvg = Buffer.from(
      `<svg width="${tile}" height="32"><rect width="${tile}" height="32" fill="#18181b"/><text x="8" y="21" font-family="sans-serif" font-size="14" font-weight="bold" fill="#86efac">${f} (${meta.width}x${meta.height})</text></svg>`,
    );
    const cx = (i % cols) * tile;
    const cy = Math.floor(i / cols) * tile;
    composites.push({ input: resized, left: cx + 8, top: cy + 36 });
    composites.push({ input: labelSvg, left: cx, top: cy });
  }
  const sheetPath = `/Users/bondeth/.gemini/antigravity/brain/c4e24dd0-fd25-4bd8-a77b-6b0cc0b32a73/scratch/processed_sheet_${sheet + 1}.png`;
  await sharp({
    create: {
      width: cols * tile,
      height: rows * tile,
      channels: 4,
      background: { r: 22, g: 22, b: 26, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toFile(sheetPath);
  console.log("Verification sheet:", sheetPath);
}
