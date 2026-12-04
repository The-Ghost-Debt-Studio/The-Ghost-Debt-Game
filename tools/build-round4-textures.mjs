/**
 * Generates high-resolution, photorealistic PBR albedo + normal map pairs (.webp)
 * into `public/assets/ep1/village-brands/` to eliminate flat/cartoon materials across
 * the Episode 1 Village scene:
 *  - `aged_cotton_linen_bc/n`: warm dusty unbleached handwoven Khmer cotton & linen
 *    (replaces blue-grey cartoon `M_hp_cotton` and `M_nr_linen`)
 *  - `khmer_hol_silk_bc/n`: authentic Cambodian Hol ikat silk weave (crimson, gold, ochre, indigo)
 *    for the rebuilt Khmer handloom (`ម៉ាស៊ីនត្បាញ`)
 *  - `khmer_terracotta_bc/n`: hand-thrown unglazed Cambodian earthenware (`ក្អមទឹក`)
 *    with wheel-turning grooves, mineral mottling, and incised shoulder frieze
 *  - `aged_brass_patina_bc/n`: hammered tarnished antique Khmer brass with dark oxide pockets
 *  - `khmer_lacquer_bc/n`: aged Cambodian vermilion-and-black tree-sap lacquer with fine craquelure
 *
 * Run: `node tools/build-round4-textures.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_DIR = path.join(process.cwd(), "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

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

function makeValueNoise(gridSize, seed) {
  const rand = mulberry32(seed);
  const g = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * gridSize;
    const y = (((v % 1) + 1) % 1) * gridSize;
    const x0 = Math.floor(x) % gridSize;
    const y0 = Math.floor(y) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = g[y0 * gridSize + x0];
    const b = g[y0 * gridSize + x1];
    const c = g[y1 * gridSize + x0];
    const d = g[y1 * gridSize + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

function makeFbm(seed, octaves = 4, baseGrid = 8) {
  const layers = [];
  for (let i = 0; i < octaves; i++) {
    layers.push(makeValueNoise(baseGrid << i, seed + i * 1013));
  }
  return (u, v) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const n of layers) {
      sum += n(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

async function saveRawWebp(filename, width, height, rgb, quality = 88) {
  const outPath = path.join(OUT_DIR, filename);
  await sharp(rgb, { raw: { width, height, channels: 3 } })
    .webp({ quality, effort: 5 })
    .toFile(outPath);
  const bytes = fs.statSync(outPath).size;
  console.log(`  wrote ${filename} (${(bytes / 1024).toFixed(1)} KB)`);
}

function heightToNormalRgb(heightField, width, height, strength = 2.4) {
  const out = Buffer.alloc(width * height * 3);
  const at = (x, y) => heightField[((y + height) % height) * width + ((x + width) % width)];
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
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * width + x) * 3;
      out[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

/** 1. Warm dusty unbleached handwoven Khmer cotton/linen fabric. */
async function buildAgedCottonLinen() {
  const W = 512;
  const H = 512;
  const rgb = Buffer.alloc(W * H * 3);
  const hf = new Float32Array(W * H);
  const fbmBroad = makeFbm(4101, 4, 6);
  const fbmFine = makeFbm(4109, 3, 24);
  const slubX = makeValueNoise(64, 4121);
  const slubY = makeValueNoise(64, 4133);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // Plain-weave linen warp/weft crossings (~88 threads across tile)
      const wx = Math.sin(u * Math.PI * 176);
      const wy = Math.sin(v * Math.PI * 176);
      const checker = Math.sin(u * Math.PI * 88) * Math.sin(v * Math.PI * 88) > 0 ? 1 : -1;
      const threadH =
        0.5 +
        0.22 * (checker > 0 ? Math.abs(wx) : Math.abs(wy)) -
        0.12 * (checker > 0 ? Math.abs(wy) : Math.abs(wx));
      // Subtle organic linen slubs (slightly thicker spun yarns)
      const slub = (slubX(u * 0.25, v) - 0.5) * 0.14 + (slubY(u, v * 0.25) - 0.5) * 0.14;
      const stain = fbmBroad(u, v);
      const dust = fbmFine(u, v);
      // Warm unbleached raw cotton base (no blue tint!) with damp age mottling
      const age = Math.max(0, (stain - 0.42) * 1.45);
      const r = 178 - age * 48 + (threadH - 0.5) * 26 + slub * 22 + (dust - 0.5) * 14;
      const g = 164 - age * 50 + (threadH - 0.5) * 24 + slub * 20 + (dust - 0.5) * 13;
      const b = 138 - age * 46 + (threadH - 0.5) * 20 + slub * 16 + (dust - 0.5) * 11;
      const idx = (y * W + x) * 3;
      rgb[idx] = clampByte(r);
      rgb[idx + 1] = clampByte(g);
      rgb[idx + 2] = clampByte(b);
      hf[y * W + x] = threadH * 0.72 + slub * 0.35 + (stain - 0.5) * 0.25 + (dust - 0.5) * 0.15;
    }
  }
  await saveRawWebp("aged_cotton_linen_bc.webp", W, H, rgb, 88);
  await saveRawWebp("aged_cotton_linen_n.webp", W, H, heightToNormalRgb(hf, W, H, 2.2), 86);
}

/** 2. Authentic Cambodian Hol ikat silk brocade (`សំពត់ហូល`). */
async function buildKhmerHolSilk() {
  const W = 512;
  const H = 512;
  const rgb = Buffer.alloc(W * H * 3);
  const hf = new Float32Array(W * H);
  const fbm = makeFbm(5201, 4, 8);
  const ikatJitter = makeValueNoise(128, 5237);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // Traditional Khmer Hol ikat: stepped diamond-lattice motifs + fine horizontal bands
      // Slight warp-bleed jitter authentic to hand-tied resist-dyed silk threads
      const bleed = (ikatJitter(u * 2.0, v * 0.25) - 0.5) * 0.018;
      const uu = (u + bleed + 1) % 1;
      // Twill silk weave ribs (fine diagonal 2/1 twill typical of Khmer Hol)
      const twill = Math.sin((x + y * 0.5) * 0.95) * 0.5 + 0.5;
      const weftRib = Math.sin(y * 1.9) * 0.5 + 0.5;
      const weave = 0.55 * twill + 0.45 * weftRib;

      // Motif lattice: 4 repeats horizontally, 8 rows vertically
      const mx = (uu * 4) % 1;
      const my = (v * 8) % 1;
      const dx = Math.abs(mx - 0.5) * 2; // 0..1
      const dy = Math.abs(my - 0.5) * 2; // 0..1
      const manhattan = dx + dy;

      // Border stripe zones near edges of cloth
      const borderZone = u < 0.09 || u > 0.91;
      const innerStripe = (u >= 0.09 && u < 0.13) || (u > 0.87 && u <= 0.91);

      // Deep lac-dyed burgundy-crimson ground (`ក្រហមល័ក្ដ`)
      let r = 84;
      let g = 22;
      let b = 20;

      if (borderZone) {
        // Traditional Hol border: antique gold & deep indigo chevron stripes
        const chev = Math.abs(((v * 16 + (u < 0.5 ? u : 1 - u) * 12) % 1) - 0.5);
        if (chev < 0.14) {
          r = 168;
          g = 122;
          b = 42;
        } else if (chev < 0.26) {
          r = 28;
          g = 34;
          b = 48;
        } else {
          r = 104;
          g = 30;
          b = 22;
        }
      } else if (innerStripe) {
        // Narrow woven gold & ivory bead line (`ជើងហូល`)
        const dot = Math.sin(v * Math.PI * 64) > 0.15;
        if (dot) {
          r = 186;
          g = 144;
          b = 64;
        } else {
          r = 46;
          g = 18;
          b = 18;
        }
      } else {
        // Stepped ikat diamond medallions (`ក្រឡាហូល`)
        const qx = Math.round(dx * 10) / 10;
        const qy = Math.round(dy * 10) / 10;
        const qm = qx + qy;
        if (Math.abs(qm - 0.82) < 0.12) {
          // Antique golden-ochre diamond frame
          r = 166;
          g = 120;
          b = 44;
        } else if (qm < 0.34) {
          // Inner lotus star in faded saffron-cream & teal-indigo core
          if (qm < 0.16) {
            r = 34;
            g = 56;
            b = 52;
          } else {
            r = 184;
            g = 148;
            b = 84;
          }
        } else if (Math.abs(manhattan - 1.38) < 0.1) {
          // Interstitial ochre cross fleck
          r = 142;
          g = 94;
          b = 38;
        }
      }

      // Subtle age patina & natural hand-dyed silk variation
      const wear = fbm(u, v);
      const tone = 0.78 + wear * 0.28 + (weave - 0.5) * 0.22;
      const idx = (y * W + x) * 3;
      rgb[idx] = clampByte(r * tone);
      rgb[idx + 1] = clampByte(g * tone);
      rgb[idx + 2] = clampByte(b * tone);
      hf[y * W + x] = weave * 0.65 + (wear - 0.5) * 0.2;
    }
  }
  await saveRawWebp("khmer_hol_silk_bc.webp", W, H, rgb, 90);
  await saveRawWebp("khmer_hol_silk_n.webp", W, H, heightToNormalRgb(hf, W, H, 1.9), 86);
}

/** 3. Hand-thrown Cambodian unglazed terracotta clay (`ក្អមទឹក`). */
async function buildKhmerTerracotta() {
  const W = 512;
  const H = 512;
  const rgb = Buffer.alloc(W * H * 3);
  const hf = new Float32Array(W * H);
  const fbmMottle = makeFbm(6301, 5, 6);
  const fbmGrit = makeFbm(6317, 3, 32);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    // Wheel-throwing horizontal finger ribs
    const wheelRib = Math.sin(v * Math.PI * 58) * 0.5 + Math.sin(v * Math.PI * 130) * 0.25;
    // Damp darkened base (porous earthenware absorbs water at the lower third)
    const damp = Math.max(0, 1 - v / 0.38);
    // Incised traditional Khmer combed wave band around upper shoulder (v ~ 0.68..0.76)
    const onShoulder = v > 0.66 && v < 0.76;

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const mottle = fbmMottle(u, v);
      const grit = fbmGrit(u, v);
      let incise = 0;
      if (onShoulder) {
        const waveY = 0.71 + Math.sin(u * Math.PI * 24) * 0.018;
        if (Math.abs(v - waveY) < 0.008) incise = -0.45;
        if (Math.abs(v - 0.675) < 0.005 || Math.abs(v - 0.745) < 0.005) incise = -0.35;
      }
      // Kiln-fired soot patches (wood-fired rural Khmer pottery has dark grey-char blotches)
      const soot = Math.max(0, (mottle - 0.56) * 2.1);
      let r = 136 + (mottle - 0.5) * 34 + (grit - 0.5) * 18;
      let g = 82 + (mottle - 0.5) * 24 + (grit - 0.5) * 14;
      let b = 56 + (mottle - 0.5) * 18 + (grit - 0.5) * 11;
      // Apply kiln soot darkening & damp base darkening
      const dark = 1 - soot * 0.45 - damp * 0.34 + incise * 0.28;
      const idx = (y * W + x) * 3;
      rgb[idx] = clampByte(r * dark);
      rgb[idx + 1] = clampByte(g * dark);
      rgb[idx + 2] = clampByte(b * dark);
      hf[y * W + x] = wheelRib * 0.22 + (grit - 0.5) * 0.48 + (mottle - 0.5) * 0.25 + incise;
    }
  }
  await saveRawWebp("khmer_terracotta_bc.webp", W, H, rgb, 88);
  await saveRawWebp("khmer_terracotta_n.webp", W, H, heightToNormalRgb(hf, W, H, 2.8), 86);
}

/** 4. Hammered tarnished antique Khmer brass patina. */
async function buildAgedBrassPatina() {
  const W = 512;
  const H = 512;
  const rgb = Buffer.alloc(W * H * 3);
  const hf = new Float32Array(W * H);
  const fbm = makeFbm(7401, 4, 8);
  const hammer = makeValueNoise(40, 7417);
  const micro = makeFbm(7433, 3, 32);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const tarnish = fbm(u, v);
      const dimple = hammer(u, v);
      const scratch = micro(u * 2, v * 0.5);
      // Warm antique bronze-brass base, darkened in tarnished pockets with faint olive-verdigris hint
      const ox = Math.max(0, (tarnish - 0.46) * 1.9);
      const r = 164 - ox * 78 + (dimple - 0.5) * 20 + (scratch - 0.5) * 12;
      const g = 128 - ox * 60 + (dimple - 0.5) * 16 + (scratch - 0.5) * 10;
      const b = 62 - ox * 24 + (dimple - 0.5) * 10 + (scratch - 0.5) * 8;
      const idx = (y * W + x) * 3;
      rgb[idx] = clampByte(r);
      rgb[idx + 1] = clampByte(g);
      rgb[idx + 2] = clampByte(b);
      hf[y * W + x] = dimple * 0.55 + (scratch - 0.5) * 0.25 + (tarnish - 0.5) * 0.2;
    }
  }
  await saveRawWebp("aged_brass_patina_bc.webp", W, H, rgb, 88);
  await saveRawWebp("aged_brass_patina_n.webp", W, H, heightToNormalRgb(hf, W, H, 1.8), 86);
}

/** 5. Aged Cambodian vermilion-and-black tree-sap lacquer (`ម្រ័ក្សណ៍`). */
async function buildKhmerLacquer() {
  const W = 512;
  const H = 512;
  const rgb = Buffer.alloc(W * H * 3);
  const hf = new Float32Array(W * H);
  const fbm = makeFbm(8501, 4, 8);
  const crackN = makeFbm(8521, 3, 18);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const wear = fbm(u, v);
      const cVal = crackN(u, v);
      // Fine lacquer craquelure veins where cVal crosses 0.50
      const crack = Math.abs(cVal - 0.5) < 0.012 ? 1.0 : 0.0;
      const darkBase = Math.max(0, (wear - 0.52) * 2.0);
      let r = 98 - darkBase * 52 + (wear - 0.5) * 24;
      let g = 24 - darkBase * 14 + (wear - 0.5) * 8;
      let b = 18 - darkBase * 10 + (wear - 0.5) * 6;
      if (crack > 0.5) {
        r *= 0.45;
        g *= 0.45;
        b *= 0.45;
      }
      const idx = (y * W + x) * 3;
      rgb[idx] = clampByte(r);
      rgb[idx + 1] = clampByte(g);
      rgb[idx + 2] = clampByte(b);
      hf[y * W + x] = (wear - 0.5) * 0.22 - crack * 0.45;
    }
  }
  await saveRawWebp("khmer_lacquer_bc.webp", W, H, rgb, 88);
  await saveRawWebp("khmer_lacquer_n.webp", W, H, heightToNormalRgb(hf, W, H, 2.0), 86);
}

console.log("Generating Round-4 realistic PBR textures...");
await buildAgedCottonLinen();
await buildKhmerHolSilk();
await buildKhmerTerracotta();
await buildAgedBrassPatina();
await buildKhmerLacquer();
console.log("Done!");
