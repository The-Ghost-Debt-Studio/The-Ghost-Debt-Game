#!/usr/bin/env node
/**
 * Builds Episode 2 Scene I's 18 bespoke photorealistic PBR material sets
 * (`_BC`, `_N`, `_ORM`) under `art-source/textures/ep2/shop_pbr/` from our
 * high-resolution orthographic source photographs.
 *
 * Every material set carries:
 *   - `_BC.jpg` (or RGBA `_BC.png` for alpha-cutout funeral wreath)
 *   - `_N.jpg`  (Sobel height-derived tangent-space normal map)
 *   - `_ORM.jpg` (R = micro-AO, G = surface roughness, B = metallic mask)
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ART = "/Users/bondeth/.gemini/antigravity/brain/63caa305-bf3e-4f6f-91f5-cf9a8c8e517c";
const OUT = path.resolve("art-source/textures/ep2/shop_pbr");
fs.mkdirSync(OUT, { recursive: true });

function srcFile(prefix) {
  const files = fs.readdirSync(ART).filter((f) => f.startsWith(prefix) && f.endsWith(".jpg"));
  if (!files.length) throw new Error(`Missing source image matching ${prefix}*.jpg in ${ART}`);
  files.sort();
  return path.join(ART, files[files.length - 1]);
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Generates tangent-space Sobel normal map + ORM map from an RGB buffer.
 * `goldMetallic`: detects warm gilded gold areas (high R, medium-high G, lower B, high saturation)
 * so carved gilded Khmer kbach reliefs & stamped gold leaf shine with realistic antique-gold metalness!
 */
async function writePbrMaps(rgbBuf, w, h, stem, opts = {}) {
  const {
    normalStrength = 2.6,
    baseRough = 0.65,
    roughVar = 0.22,
    baseMetal = 0.0,
    goldMetallic = false,
    lacquerBand = false,
    invertHeight = false,
    alphaCutout = false,
  } = opts;

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgbBuf[i * 3] / 255;
    const g = rgbBuf[i * 3 + 1] / 255;
    const b = rgbBuf[i * 3 + 2] / 255;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = invertHeight ? 1.0 - l : l;
  }

  const nrm = Buffer.alloc(w * h * 3);
  const orm = Buffer.alloc(w * h * 3);

  const at = (x, y) => {
    const cx = Math.max(0, Math.min(w - 1, x));
    const cy = Math.max(0, Math.min(h - 1, y));
    return lum[cy * w + cx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      // 3x3 Sobel gradient for crisp micro-relief normal map
      const tl = at(x - 1, y - 1),
        tc = at(x, y - 1),
        tr = at(x + 1, y - 1);
      const ml = at(x - 1, y),
        mc = at(x, y),
        mr = at(x + 1, y);
      const bl = at(x - 1, y + 1),
        bc = at(x, y + 1),
        br = at(x + 1, y + 1);
      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * normalStrength;
      const gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * normalStrength;
      const gz = 1.0;
      const inv = 1.0 / Math.hypot(gx, gy, gz);
      nrm[i * 3] = clampByte((-gx * inv * 0.5 + 0.5) * 255);
      // OpenGL tangent-space green-up normal
      nrm[i * 3 + 1] = clampByte((gy * inv * 0.5 + 0.5) * 255);
      nrm[i * 3 + 2] = clampByte((gz * inv * 0.5 + 0.5) * 255);

      const r = rgbBuf[i * 3] / 255;
      const g = rgbBuf[i * 3 + 1] / 255;
      const b = rgbBuf[i * 3 + 2] / 255;
      let metal = baseMetal;
      let rough = baseRough + (0.5 - mc) * roughVar;

      if (goldMetallic) {
        // Antique gold leaf / gilded kbach: warm yellow-ochre hue & high chroma relative to dark/ivory ground
        const maxc = Math.max(r, g, b);
        const minc = Math.min(r, g, b);
        const sat = maxc > 0.05 ? (maxc - minc) / maxc : 0;
        const isGold = r > 0.36 && g > 0.25 && r > b * 1.38 && g > b * 1.18 && sat > 0.34;
        if (isGold) {
          metal = 0.72;
          rough = 0.3 + (0.5 - mc) * 0.14;
        }
      }
      if (lacquerBand) {
        // Aged glossy black Khmer lacquer + antique gold rim frieze
        const isGold = r > 0.32 && g > 0.22 && r > b * 1.45;
        if (isGold) {
          metal = 0.74;
          rough = 0.32;
        } else {
          metal = 0.06;
          rough = 0.26 + (0.5 - mc) * 0.14;
        }
      }

      const ao = clampByte((0.68 + 0.32 * Math.min(1, mc * 1.4)) * 255);
      orm[i * 3] = ao;
      orm[i * 3 + 1] = clampByte(Math.max(0.12, Math.min(0.98, rough)) * 255);
      orm[i * 3 + 2] = clampByte(Math.max(0.0, Math.min(1.0, metal)) * 255);
    }
  }

  if (alphaCutout) {
    // Flood-fill pure black background from image edges so interior dark petal creases NEVER punch pinholes!
    const bg = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qh = 0,
      qt = 0;
    const isBgCandidate = (idx) => {
      const r = rgbBuf[idx * 3];
      const g = rgbBuf[idx * 3 + 1];
      const b = rgbBuf[idx * 3 + 2];
      return Math.max(r, g, b) < 26;
    };
    const pushIf = (x, y) => {
      const idx = y * w + x;
      if (!bg[idx] && isBgCandidate(idx)) {
        bg[idx] = 1;
        queue[qt++] = idx;
      }
    };
    for (let x = 0; x < w; x++) {
      pushIf(x, 0);
      pushIf(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushIf(0, y);
      pushIf(w - 1, y);
    }
    while (qh < qt) {
      const idx = queue[qh++];
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) pushIf(x - 1, y);
      if (x + 1 < w) pushIf(x + 1, y);
      if (y > 0) pushIf(x, y - 1);
      if (y + 1 < h) pushIf(x, y + 1);
    }

    const rgba = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const r = rgbBuf[i * 3];
        const g = rgbBuf[i * 3 + 1];
        const b = rgbBuf[i * 3 + 2];
        let a = 255;
        if (bg[i]) {
          a = 0;
        } else {
          // Soft 1px feather if adjacent to exterior background and dim
          const nearBg =
            (x > 0 && bg[i - 1]) ||
            (x + 1 < w && bg[i + 1]) ||
            (y > 0 && bg[i - w]) ||
            (y + 1 < h && bg[i + w]);
          if (nearBg) {
            const mx = Math.max(r, g, b);
            a = mx <= 14 ? 0 : mx >= 42 ? 255 : clampByte(((mx - 14) / 28) * 255);
          }
        }
        rgba[i * 4] = r;
        rgba[i * 4 + 1] = g;
        rgba[i * 4 + 2] = b;
        rgba[i * 4 + 3] = a;
      }
    }
    await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
      .png({ compressionLevel: 9 })
      .toFile(path.join(OUT, `${stem}_BC.png`));
  } else {
    await sharp(rgbBuf, { raw: { width: w, height: h, channels: 3 } })
      .jpeg({ quality: 92, mozjpeg: true })
      .toFile(path.join(OUT, `${stem}_BC.jpg`));
  }

  await sharp(nrm, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(path.join(OUT, `${stem}_N.jpg`));

  await sharp(orm, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(path.join(OUT, `${stem}_ORM.jpg`));
}

async function processRegion(file, crop, size, stem, opts) {
  const img = sharp(file);
  const meta = await img.metadata();
  const W = meta.width;
  const H = meta.height;
  let pipe = sharp(file);
  if (crop) {
    const left = Math.round(crop.x * W);
    const top = Math.round(crop.y * H);
    const width = Math.round(crop.w * W);
    const height = Math.round(crop.h * H);
    pipe = pipe.extract({ left, top, width, height });
  }
  const [rw, rh] = Array.isArray(size) ? size : [size, size];
  const { data, info } = await pipe
    .resize(rw, rh, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  await writePbrMaps(data, info.width, info.height, stem, opts);
  console.log(`  built ${stem} (${info.width}x${info.height})`);
}

async function main() {
  console.log("[build-ep2-shop-pbr] Baking 18 bespoke 3D shop PBR material sets...");
  const fRose = srcFile("ep2_coffin_rosewood_kbach_");
  const fIvory = srcFile("ep2_coffin_ivory_lotus_");
  const fWreath = srcFile("ep2_wreath_botanical_");
  const fBeesCarved = srcFile("ep2_beeswax_carved_");
  const fWaxSplit = srcFile("ep2_dipped_wax_split_");
  const fIncAtlas = srcFile("ep2_incense_paper_atlas_");
  const fBotAtlas = srcFile("ep2_offering_botanical_atlas_");
  const fRobes = srcFile("ep2_monk_robe_cloth_");
  const fLacBrass = srcFile("ep2_lacquer_brass_");
  const fLotusHi = srcFile("ep2_lotus_botanical_hi_");
  const fMeritPkg = srcFile("ep2_merit_packaging_atlas_");
  const fCoffinScary = srcFile("ep2_coffin_white_scary_");
  const fMarigoldSheet = srcFile("ep2_marigold_jasmine_flowers_");
  const fCoffinArt = srcFile("ep2_poster_coffin_art_jpg_");

  // 1-3: Coffin Shop Heroes
  await processRegion(fRose, null, 1024, "coffin_rosewood_kbach", {
    normalStrength: 3.4,
    baseRough: 0.48,
    roughVar: 0.22,
    goldMetallic: true,
  });
  await processRegion(fIvory, null, 1024, "coffin_ivory_lotus", {
    normalStrength: 3.2,
    baseRough: 0.44,
    roughVar: 0.18,
    goldMetallic: true,
  });
  await processRegion(fWreath, null, 1024, "wreath_botanical", {
    normalStrength: 2.8,
    baseRough: 0.62,
    roughVar: 0.18,
    alphaCutout: true,
  });

  // 4-6: Incense & Candle Wax Materials
  await processRegion(fBeesCarved, null, 1024, "beeswax_carved", {
    normalStrength: 3.6,
    baseRough: 0.42,
    roughVar: 0.16,
  });
  await processRegion(fWaxSplit, { x: 0.01, y: 0.0, w: 0.48, h: 1.0 }, 512, "beeswax_dipped", {
    normalStrength: 2.4,
    baseRough: 0.38,
    roughVar: 0.16,
  });
  await processRegion(fWaxSplit, { x: 0.51, y: 0.0, w: 0.48, h: 1.0 }, 512, "wax_crimson", {
    normalStrength: 2.4,
    baseRough: 0.38,
    roughVar: 0.16,
  });

  // 7-10: Incense Shop Papers & Sandalwood Paste
  await processRegion(fIncAtlas, { x: 0.005, y: 0.005, w: 0.488, h: 0.488 }, 512, "blessing_slip", {
    normalStrength: 2.0,
    baseRough: 0.72,
    roughVar: 0.14,
    goldMetallic: true,
  });
  await processRegion(
    fIncAtlas,
    { x: 0.507, y: 0.005, w: 0.488, h: 0.488 },
    512,
    "joss_paper_gold",
    {
      normalStrength: 2.6,
      baseRough: 0.78,
      roughVar: 0.18,
      goldMetallic: true,
    },
  );
  await processRegion(
    fIncAtlas,
    { x: 0.005, y: 0.507, w: 0.488, h: 0.488 },
    512,
    "sandalwood_paste",
    {
      normalStrength: 3.4,
      baseRough: 0.88,
      roughVar: 0.12,
    },
  );
  await processRegion(
    fIncAtlas,
    { x: 0.507, y: 0.507, w: 0.488, h: 0.488 },
    512,
    "incense_wrapper",
    {
      normalStrength: 1.8,
      baseRough: 0.68,
      roughVar: 0.14,
      goldMetallic: true,
    },
  );

  // 11-14: Offering Shop Botanicals & Rattan Weave (upgraded with macro lotus & rich dark emerald banana leaf!)
  await processRegion(fLotusHi, { x: 0.005, y: 0.505, w: 0.49, h: 0.49 }, 512, "banana_leaf", {
    normalStrength: 2.8,
    baseRough: 0.42,
    roughVar: 0.16,
  });
  await processRegion(
    fBotAtlas,
    { x: 0.507, y: 0.005, w: 0.488, h: 0.488 },
    512,
    "marigold_jasmine",
    {
      normalStrength: 3.4,
      baseRough: 0.64,
      roughVar: 0.16,
    },
  );
  await processRegion(fLotusHi, { x: 0.005, y: 0.005, w: 0.49, h: 0.49 }, 512, "lotus_petal", {
    normalStrength: 2.6,
    baseRough: 0.48,
    roughVar: 0.14,
  });
  await processRegion(fBotAtlas, { x: 0.507, y: 0.507, w: 0.488, h: 0.488 }, 512, "rattan_weave", {
    normalStrength: 3.6,
    baseRough: 0.74,
    roughVar: 0.18,
  });

  // 15-16: Woven Theravada Monk Robe Cloths (upgraded saffron to rich macro diagonal cotton twill!)
  await processRegion(fMeritPkg, { x: 0.505, y: 0.505, w: 0.49, h: 0.49 }, 512, "robe_saffron", {
    normalStrength: 3.0,
    baseRough: 0.86,
    roughVar: 0.12,
  });
  await processRegion(fRobes, { x: 0.52, y: 0.0, w: 0.48, h: 1.0 }, 512, "robe_maroon", {
    normalStrength: 2.8,
    baseRough: 0.84,
    roughVar: 0.12,
  });

  // 17-18: Hammered Temple Bronze & Aged Black Khmer Lacquerware
  await processRegion(fLacBrass, { x: 0.0, y: 0.0, w: 0.49, h: 1.0 }, 512, "hammered_bronze", {
    normalStrength: 3.8,
    baseRough: 0.42,
    roughVar: 0.24,
    baseMetal: 0.86,
  });
  await processRegion(fLacBrass, { x: 0.51, y: 0.0, w: 0.49, h: 1.0 }, 512, "khmer_lacquer", {
    normalStrength: 2.4,
    baseRough: 0.28,
    roughVar: 0.14,
    lacquerBand: true,
  });

  // 19-21: Ultra-detailed Sacred Lotus Pad Leaf, Fibrous Stalk Stem & Lotus Seed Pod Receptacle
  await processRegion(fLotusHi, { x: 0.505, y: 0.005, w: 0.49, h: 0.49 }, 512, "lotus_pad_leaf", {
    normalStrength: 3.2,
    baseRough: 0.52,
    roughVar: 0.18,
  });
  await processRegion(fLotusHi, { x: 0.505, y: 0.505, w: 0.24, h: 0.49 }, 512, "lotus_stem", {
    normalStrength: 3.4,
    baseRough: 0.62,
    roughVar: 0.16,
  });
  await processRegion(fLotusHi, { x: 0.752, y: 0.62, w: 0.242, h: 0.256 }, 512, "lotus_seed_pod", {
    normalStrength: 3.6,
    baseRough: 0.68,
    roughVar: 0.16,
  });

  // 22-24: Authentic 1990s Cambodian Buddhist Merit Offering Packaging (Tea Box, Condensed Milk Tin, Incense Box)
  await processRegion(fMeritPkg, { x: 0.008, y: 0.008, w: 0.484, h: 0.484 }, 512, "merit_tea_box", {
    normalStrength: 2.4,
    baseRough: 0.74,
    roughVar: 0.14,
    goldMetallic: true,
  });
  await processRegion(
    fMeritPkg,
    { x: 0.504, y: 0.008, w: 0.488, h: 0.484 },
    512,
    "merit_milk_label",
    {
      normalStrength: 1.8,
      baseRough: 0.56,
      roughVar: 0.16,
    },
  );
  await processRegion(
    fMeritPkg,
    { x: 0.008, y: 0.508, w: 0.484, h: 0.484 },
    512,
    "merit_incense_box",
    {
      normalStrength: 2.4,
      baseRough: 0.76,
      roughVar: 0.14,
      goldMetallic: true,
    },
  );

  // 25: Redesigned scary weathered bone-ivory & tarnished gold Khmer white coffin panel (16:9)
  await processRegion(fCoffinScary, null, [1024, 576], "coffin_white_scary", {
    normalStrength: 3.8,
    baseRough: 0.58,
    roughVar: 0.24,
    goldMetallic: true,
  });

  // 26: Brand-new 1990s Khmer folk Meru cremation pavilion painting for Coffin Shop workshop (3:4)
  await processRegion(fCoffinArt, null, [768, 1024], "coffin_workshop_art", {
    normalStrength: 1.9,
    baseRough: 0.82,
    roughVar: 0.14,
  });

  // 27-30: Real 3D Macro Alpha-Cutout Marigold Blooms, White Jasmine Cluster & Serrated Marigold Leaves
  await processRegion(
    fMarigoldSheet,
    { x: 0.04, y: 0.04, w: 0.42, h: 0.42 },
    512,
    "marigold_bloom_a",
    {
      normalStrength: 3.2,
      baseRough: 0.62,
      roughVar: 0.18,
      alphaCutout: true,
    },
  );
  await processRegion(
    fMarigoldSheet,
    { x: 0.54, y: 0.04, w: 0.42, h: 0.42 },
    512,
    "marigold_bloom_b",
    {
      normalStrength: 3.2,
      baseRough: 0.62,
      roughVar: 0.18,
      alphaCutout: true,
    },
  );
  await processRegion(
    fMarigoldSheet,
    { x: 0.04, y: 0.53, w: 0.42, h: 0.42 },
    512,
    "jasmine_cluster",
    {
      normalStrength: 2.8,
      baseRough: 0.54,
      roughVar: 0.16,
      alphaCutout: true,
    },
  );
  await processRegion(
    fMarigoldSheet,
    { x: 0.52, y: 0.52, w: 0.46, h: 0.46 },
    512,
    "marigold_leaf",
    {
      normalStrength: 3.0,
      baseRough: 0.56,
      roughVar: 0.16,
      alphaCutout: true,
    },
  );

  console.log("[build-ep2-shop-pbr] Done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
