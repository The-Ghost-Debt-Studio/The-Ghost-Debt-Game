/**
 * Generates high-resolution, photorealistic PBR materials for Episode 1's newly added
 * haunt, poltergeist, and Krasue folklore obstacle props into `public/assets/ep1/village-brands/`:
 *
 * - `haunt_ward_post_bark_{bc,n}.webp`  (1024×1024): Poly Haven `moss_wood` + `bark_brown_02`
 *   with tropical damp mud-splash base darkening for weathered rural Khmer ward stakes.
 * - `haunt_thorny_bamboo_culm_{bc,n}.webp` (1024×1024): Poly Haven `bamboo_wall` enhanced with
 *   organic olive-ochre woody culm striations, dark swollen node rings, and rain stains.
 * - `haunt_bamboo_sprig_{bc,n}.webp` (1024×1024 RGBA cutout): Botanical thorny Cambodian bamboo
 *   (`បន្លាឫស្សី` / Bambusa blumeana) foliage sprig with woody twig, hooked spines, and pointed
 *   veined lanceolate leaf clusters (alpha-cutout for organic 3D drooping foliage cards).
 * - `haunt_horn_comb_{bc,n}.webp` (512×512): Translucent mottled amber-espresso carved
 *   Cambodian water-buffalo horn texture with organic keratin striations.
 * - `haunt_shattered_glass_bc.webp` (512×512 RGBA): Spiderweb impact fracture overlay with
 *   radial stress cracks & bright specular splinters for the fallen corridor family photo.
 * - `haunt_brass_chased_{bc,n}.webp` (1024×1024): Antique hammered brass with embossed Khmer
 *   kbach lotus-petal decorative band and oxidized patina for the fallen offering bowl (`ផ្តិល`).
 *
 * Run: `node tools/build-haunt-props-textures.mjs`
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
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

function hash2(x, y, seed = 1) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function vnoise(x, y, seed = 1) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, seed = 1, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise(x * freq, y * freq, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

async function loadRawRgb(filePath, w, h = w) {
  const { data } = await sharp(filePath)
    .resize(w, h, { fit: "fill", kernel: sharp.kernel.lanczos3 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

function normalFromHeight(height, w, h, strength = 2.6) {
  const out = Buffer.alloc(w * h * 3);
  const at = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 3;
      out[i] = clampByte((nx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = clampByte((ny * inv * 0.5 + 0.5) * 255);
      out[i + 2] = clampByte((nz * inv * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

async function saveRgbWebp(name, buf, w, h = w, quality = 90) {
  await sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality })
    .toFile(path.join(OUT_DIR, `${name}.webp`));
  console.log(`  wrote ${name}.webp (${w}x${h})`);
}

async function saveRgbaWebp(name, buf, w, h = w, quality = 92) {
  await sharp(buf, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality, alphaQuality: 96 })
    .toFile(path.join(OUT_DIR, `${name}.webp`));
  console.log(`  wrote ${name}.webp (${w}x${h} RGBA)`);
}

/** 1. Weathered rough-barked tropical ward post with moss patches & damp monsoon clay base. */
async function buildWardPostBark() {
  const W = 1024;
  const moss = await loadRawRgb(matPath("moss_wood", "BC"), W);
  const bark = await loadRawRgb(matPath("bark_brown_02", "BC"), W);
  const mossN = await loadRawRgb(matPath("moss_wood", "N"), W);
  const barkN = await loadRawRgb(matPath("bark_brown_02", "N"), W);
  const bc = Buffer.alloc(W * W * 3);
  const nm = Buffer.alloc(W * W * 3);

  for (let y = 0; y < W; y++) {
    const v = y / W;
    // Lower quarter darkened and spattered with wet Cambodian clay soil
    const mudMask = Math.max(0, Math.min(1, (v - 0.72) / 0.28));
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = (y * W + x) * 3;
      const m = fbm(u * 6.5, v * 5.0, 41, 4);
      const blend = Math.max(0.18, Math.min(0.86, 0.45 + (m - 0.5) * 0.9));
      let r = bark[i] * (1 - blend) + moss[i] * blend;
      let g = bark[i + 1] * (1 - blend) + moss[i + 1] * blend;
      let b = bark[i + 2] * (1 - blend) + moss[i + 2] * blend;
      // Damp tropical moss tint & dark rain streaks along grain
      const streak = 0.84 + 0.24 * fbm(u * 26, v * 4.5, 99, 3);
      r *= streak;
      g *= streak * 1.03;
      b *= streak * 0.94;
      // Muddy splash near soil line
      const splash = mudMask * (0.55 + 0.45 * fbm(u * 14, v * 14, 13, 3));
      r = r * (1 - splash * 0.65) + 48 * splash * 0.65;
      g = g * (1 - splash * 0.68) + 34 * splash * 0.68;
      b = b * (1 - splash * 0.72) + 22 * splash * 0.72;
      bc[i] = clampByte(r);
      bc[i + 1] = clampByte(g);
      bc[i + 2] = clampByte(b);

      nm[i] = clampByte(barkN[i] * (1 - blend) + mossN[i] * blend);
      nm[i + 1] = clampByte(barkN[i + 1] * (1 - blend) + mossN[i + 1] * blend);
      nm[i + 2] = clampByte(barkN[i + 2] * (1 - blend) + mossN[i + 2] * blend);
    }
  }
  await saveRgbWebp("haunt_ward_post_bark_bc", bc, W);
  await saveRgbWebp("haunt_ward_post_bark_n", nm, W);
}

/**
 * 2. Authentic single-culm Cambodian spiny bamboo skin (Bambusa blumeana):
 *    Continuous waxy olive-green/aged-ochre fibrous culm epidermis (ZERO multi-slat wall seams!),
 *    fine longitudinal vascular striations, powdery pale wax ring beneath each node, dark brown
 *    nodal sheath scar, and subtle tropical rain mottling.
 */
async function buildThornyBambooCulm() {
  const W = 1024;
  const bc = Buffer.alloc(W * W * 3);
  const h = new Float32Array(W * W);

  for (let y = 0; y < W; y++) {
    // 1 seamless internode per V tile (KrasueObstacles assigns v = (y / length) * nodes on an
    // updatable lathe mesh so EVERY sculpted 3D twin-ridge bamboo joint lines up to the exact pixel!)
    const v = 1 - y / W;
    const nodeDist = Math.min(v, 1 - v);
    // Double-lip dark-chocolate bamboo nodal sheath scar + upper supranodal ridge line
    const primaryScar = Math.exp(-(nodeDist * nodeDist) / 0.00075);
    const upperLip = Math.exp(-Math.pow((v - 0.042) / 0.013, 2)) * 0.72;
    const lowerLip = Math.exp(-Math.pow((v - 0.962) / 0.014, 2)) * 0.58;
    const nodeScar = Math.min(1, primaryScar + upperLip * 0.65 + lowerLip * 0.5);
    // Classic Bambusa blumeana dusty whitish-ochre powdery wax bloom right beneath each node
    const waxBloom =
      Math.exp(-Math.pow((v - 0.895) / 0.055, 2)) * 0.78 +
      Math.exp(-Math.pow((v - 0.088) / 0.036, 2)) * 0.34;
    // Weathered darkening near nodal joints vs warmer olive-khaki sun-cured mid-internode
    const internodeMid = Math.sin(v * Math.PI);
    const cv = Math.cos(v * Math.PI * 2);
    const sv = Math.sin(v * Math.PI * 2);

    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = (y * W + x) * 3;
      const cu = Math.cos(u * Math.PI * 2);
      const su = Math.sin(u * Math.PI * 2);
      // Fine longitudinal vascular striations & micro grain
      const fineFiber = fbm(cu * 22 + 20, su * 22 + cv * 0.7 + sv * 0.7, 211, 3);
      const microStr = vnoise(cu * 64 + 5, su * 64 + cv * 1.2, 229);
      const mottle = fbm(cu * 2.8 + 10 + cv * 0.9, su * 2.8 + sv * 0.9, 307, 4);
      const weatherPatch = Math.max(
        0,
        (fbm(cu * 5.2 + 3 + cv * 1.6, su * 5.2 + sv * 1.6, 419, 3) - 0.58) / 0.42,
      );
      const speck = Math.max(
        0,
        (vnoise(cu * 26 + 11 + cv * 7, su * 26 + sv * 7, 577) - 0.76) / 0.24,
      );

      // Authentic weathered cut tropical Cambodian bamboo (earthy olive-khaki / dried golden-sage,
      // NEVER bright neon lime plastic!)
      let r = 82 + internodeMid * 30 + (mottle - 0.5) * 30;
      let g = 88 + internodeMid * 22 + (mottle - 0.5) * 24;
      let b = 46 + internodeMid * 14 + (mottle - 0.5) * 14;

      // Crisp longitudinal woody fiber striations
      const striation = 0.85 + fineFiber * 0.22 + (microStr - 0.5) * 0.1;
      r *= striation;
      g *= striation;
      b *= striation;

      // Natural monsoon rain stains / greyish-brown lichen patches
      if (weatherPatch > 0.01) {
        const wp = weatherPatch * 0.46;
        r = r * (1 - wp) + 52 * wp;
        g = g * (1 - wp) + 49 * wp;
        b = b * (1 - wp) + 34 * wp;
      }

      // Tiny dark organic bamboo skin freckles / lenticels
      if (speck > 0.01) {
        const sp = speck * 0.55;
        r = r * (1 - sp) + 34 * sp;
        g = g * (1 - sp) + 28 * sp;
        b = b * (1 - sp) + 18 * sp;
      }

      // Dusty pale-ochre powdery sub-nodal wax bloom ring
      if (waxBloom > 0.02) {
        const wb = Math.min(0.72, waxBloom * 0.58);
        r = r * (1 - wb) + 162 * wb;
        g = g * (1 - wb) + 156 * wb;
        b = b * (1 - wb) + 122 * wb;
      }

      // Deep dark-chocolate woody nodal sheath scar groove
      if (nodeScar > 0.03) {
        const ns = Math.min(0.88, nodeScar * 0.82);
        r = r * (1 - ns) + 26 * ns;
        g = g * (1 - ns) + 19 * ns;
        b = b * (1 - ns) + 11 * ns;
      }

      bc[i] = clampByte(r);
      bc[i + 1] = clampByte(g);
      bc[i + 2] = clampByte(b);
      h[y * W + x] =
        fineFiber * 0.24 +
        microStr * 0.1 +
        primaryScar * -0.45 +
        (upperLip + lowerLip) * 0.65 +
        waxBloom * 0.12;
    }
  }
  const nm = normalFromHeight(h, W, W, 3.2);
  await saveRgbWebp("haunt_thorny_bamboo_culm_bc", bc, W);
  await saveRgbWebp("haunt_thorny_bamboo_culm_n", nm, W);
}

/**
 * 3. Photorealistic RGBA cutout sprig of Cambodian spiny bamboo (Bambusa blumeana):
 *    Composites REAL Poly Haven photographic leaf (`banana_leaf_bc` + `forest_leaves_03_BC`)
 *    and woody bark (`bark_brown_02_BC`) scans into an asymmetrical wild drooping leaf-and-thorn
 *    cluster with ZERO vector outlines — indistinguishable from a scanned jungle foliage card.
 */
async function buildBambooSprig() {
  const W = 1024;
  const leafPhoto = await loadRawRgb(path.join(OUT_DIR, "banana_leaf_bc.webp"), W);
  const forestPhoto = await loadRawRgb(matPath("forest_leaves_03", "BC"), W);
  const barkPhoto = await loadRawRgb(matPath("bark_brown_02", "BC"), W);
  const leafNorm = await loadRawRgb(path.join(OUT_DIR, "banana_leaf_n.webp"), W);

  // Asymmetric organic drooping fans of slender bamboo leaves (NO symmetrical rows, NO dark strokes!)
  const leaves = [
    // [bx, by, angleDeg, len, halfWidth, droop, shade]
    [495, 895, -148, 330, 32, 68, 0.85],
    [512, 870, -162, 260, 26, 75, 0.72],
    [515, 855, -24, 345, 34, 72, 0.9],
    [504, 760, -135, 355, 35, 62, 0.94],
    [522, 745, -42, 315, 31, 60, 0.84],
    [525, 720, -14, 370, 34, 88, 0.78],
    [492, 620, -166, 380, 36, 92, 0.88],
    [498, 595, -124, 320, 31, 48, 0.96],
    [520, 580, -32, 365, 35, 74, 0.92],
    [496, 470, -144, 350, 34, 64, 0.9],
    [514, 455, -52, 310, 30, 44, 0.95],
    [522, 435, -18, 340, 32, 76, 0.82],
    [498, 345, -126, 305, 29, 42, 0.96],
    [514, 330, -38, 315, 30, 50, 0.88],
    [505, 245, -96, 265, 27, 22, 0.94],
    [508, 255, -68, 250, 25, 26, 0.86],
  ];

  // Build pure alpha/shading masks (red = leaf coverage, green = stem/thorn coverage, blue = midrib height)
  const leafMaskSvg = leaves
    .map(([bx, by, ang, len, wid, droop, shade]) => {
      const rad = (ang * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const px = -sin;
      const py = cos;
      const tipX = bx + cos * len;
      const tipY = by + sin * len + droop;
      const c1x = bx + cos * (len * 0.28) + px * wid;
      const c1y = by + sin * (len * 0.28) + py * wid + droop * 0.18;
      const c2x = bx + cos * (len * 0.68) + px * (wid * 0.52);
      const c2y = by + sin * (len * 0.68) + py * (wid * 0.52) + droop * 0.68;
      const d1x = bx + cos * (len * 0.28) - px * wid;
      const d1y = by + sin * (len * 0.28) - py * wid + droop * 0.18;
      const d2x = bx + cos * (len * 0.68) - px * (wid * 0.52);
      const d2y = by + sin * (len * 0.68) - py * (wid * 0.52) + droop * 0.68;
      const mx = bx + cos * (len * 0.5);
      const my = by + sin * (len * 0.5) + droop * 0.44;
      const sh = clampByte(shade * 255);
      return `
        <path d="M ${bx} ${by} C ${c1x} ${c1y} ${c2x} ${c2y} ${tipX} ${tipY} C ${d2x} ${d2y} ${d1x} ${d1y} ${bx} ${by} Z" fill="rgb(${sh},0,40)"/>
        <path d="M ${bx} ${by} Q ${mx} ${my} ${tipX} ${tipY}" fill="none" stroke="rgb(${sh},0,230)" stroke-width="3.2" stroke-linecap="round"/>
      `;
    })
    .join("\n");

  const thornMaskSvg = [875, 745, 605, 455, 335]
    .map((ny, i) => {
      const nx = 508 + Math.sin(i * 1.4) * 14;
      const s = i % 2 === 0 ? 1 : -1;
      return `
        <ellipse cx="${nx}" cy="${ny}" rx="15" ry="9" fill="rgb(0,240,180)"/>
        <path d="M ${nx - 5} ${ny + 2} Q ${nx - 56} ${ny - 20} ${nx - 106} ${ny + 24} Q ${nx - 54} ${ny - 2} ${nx - 3} ${ny + 10} Z" fill="rgb(0,255,200)"/>
        <path d="M ${nx + 5} ${ny - 2} Q ${nx + 60} ${ny - 24} ${nx + 112} ${ny + 20} Q ${nx + 56} ${ny - 4} ${nx + 3} ${ny + 8} Z" fill="rgb(0,255,200)"/>
        <path d="M ${nx} ${ny - 4} Q ${nx + s * 44} ${ny - 58} ${nx + s * 82} ${ny - 76} Q ${nx + s * 36} ${ny - 40} ${nx + s * 4} ${ny + 6} Z" fill="rgb(0,245,190)"/>
      `;
    })
    .join("\n");

  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">
    ${leafMaskSvg}
    <path d="M 505 998 Q 490 800 516 600 Q 495 420 510 225" fill="none" stroke="rgb(0,235,220)" stroke-width="16" stroke-linecap="round"/>
    ${thornMaskSvg}
  </svg>`;

  const { data: mask } = await sharp(Buffer.from(maskSvg))
    .resize(W, W)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgba = Buffer.alloc(W * W * 4);
  const h = new Float32Array(W * W);
  for (let y = 0; y < W; y++) {
    const v = y / W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const mi = (y * W + x) * 4;
      const pi = (y * W + x) * 3;
      const leafShade = mask[mi] / 255;
      const woodMask = mask[mi + 1] / 255;
      const midrib = mask[mi + 2] / 255;
      const alpha = mask[mi + 3];
      if (alpha < 10) {
        rgba[mi + 3] = 0;
        h[y * W + x] = 0;
        continue;
      }

      if (woodMask > 0.35) {
        // Real Poly Haven rough bark & weathered woody bamboo twig coloration
        const r = barkPhoto[pi] * 0.72 + 24;
        const g = barkPhoto[pi + 1] * 0.78 + 26;
        const b = barkPhoto[pi + 2] * 0.62 + 12;
        rgba[mi] = clampByte(r);
        rgba[mi + 1] = clampByte(g);
        rgba[mi + 2] = clampByte(b);
        rgba[mi + 3] = alpha;
        h[y * W + x] = 0.65 + (barkPhoto[pi] / 255) * 0.35;
      } else {
        // Real Poly Haven botanical leaf scans (`banana_leaf_bc` + `forest_leaves_03`)
        const mottle = fbm(u * 14, v * 14, 709, 4);
        const drySpot = Math.max(0, (mottle - 0.64) / 0.36);
        let r = leafPhoto[pi] * 0.62 + forestPhoto[pi] * 0.38;
        let g = leafPhoto[pi + 1] * 0.66 + forestPhoto[pi + 1] * 0.34;
        let b = leafPhoto[pi + 2] * 0.56 + forestPhoto[pi + 2] * 0.44;
        // Ground toward authentic deep rain-soaked tropical bamboo green + ochre dry blotches
        r = (r * 0.68 + 18) * leafShade + drySpot * 54;
        g = (g * 0.78 + 22) * leafShade + drySpot * 32;
        b = (b * 0.52 + 8) * leafShade;
        // Subtle pale-olive central midrib ridge
        if (midrib > 0.45) {
          const mr = (midrib - 0.45) / 0.55;
          r = r * (1 - mr * 0.38) + 126 * mr * 0.38;
          g = g * (1 - mr * 0.38) + 142 * mr * 0.38;
          b = b * (1 - mr * 0.38) + 78 * mr * 0.38;
        }
        rgba[mi] = clampByte(r);
        rgba[mi + 1] = clampByte(g);
        rgba[mi + 2] = clampByte(b);
        rgba[mi + 3] = alpha;
        h[y * W + x] = (leafNorm[pi] / 255) * 0.4 + midrib * 0.55 + mottle * 0.15;
      }
    }
  }
  const nm = normalFromHeight(h, W, W, 3.0);
  await saveRgbaWebp("haunt_bamboo_sprig_bc", rgba, W);
  await saveRgbWebp("haunt_bamboo_sprig_n", nm, W);
}

/** 4. Carved water-buffalo horn comb texture (translucent mottled amber & espresso keratin grain). */
async function buildHornComb() {
  const W = 512;
  const bc = Buffer.alloc(W * W * 3);
  const h = new Float32Array(W * W);
  for (let y = 0; y < W; y++) {
    const v = y / W;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const swirl = fbm(u * 6.5 + Math.sin(v * 5) * 0.35, v * 12, 811, 4);
      const streak = fbm(u * 42, v * 6, 823, 3);
      const m = Math.max(0, Math.min(1, swirl * 0.72 + streak * 0.28));
      // Deep espresso-brown horn blending into warm honey-amber translucent pockets
      const r = 34 + m * 158;
      const g = 22 + m * 116;
      const b = 12 + m * 56;
      const i = (y * W + x) * 3;
      bc[i] = clampByte(r);
      bc[i + 1] = clampByte(g);
      bc[i + 2] = clampByte(b);
      h[y * W + x] = streak * 0.45 + swirl * 0.3;
    }
  }
  const nm = normalFromHeight(h, W, W, 1.8);
  await saveRgbWebp("haunt_horn_comb_bc", bc, W);
  await saveRgbWebp("haunt_horn_comb_n", nm, W);
}

/** 5. Photorealistic spiderweb shattered picture glass overlay (RGBA alpha-blended). */
async function buildShatteredGlass() {
  const W = 512;
  const cx = 335;
  const cy = 310;
  const rays = [];
  const rayAngles = [
    -2.95, -2.52, -2.18, -1.85, -1.52, -1.16, -0.78, -0.35, 0.08, 0.46, 0.88, 1.32, 1.76, 2.22,
    2.64,
  ];
  for (const [k, ang] of rayAngles.entries()) {
    const len = 360 + (k % 3) * 70;
    const mid = 0.48;
    const jag = (k % 2 === 0 ? 1 : -1) * 14;
    const mx = cx + Math.cos(ang) * len * mid - Math.sin(ang) * jag;
    const my = cy + Math.sin(ang) * len * mid + Math.cos(ang) * jag;
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    rays.push(
      `<path d="M ${cx} ${cy} Q ${mx} ${my} ${ex} ${ey}" fill="none" stroke="rgba(235,244,248,0.88)" stroke-width="${k % 3 === 0 ? 2.4 : 1.35}"/>`,
    );
    rays.push(
      `<path d="M ${cx} ${cy} Q ${mx + 1.5} ${my + 1.5} ${ex + 1.5} ${ey + 1.5}" fill="none" stroke="rgba(18,22,26,0.5)" stroke-width="1.2"/>`,
    );
  }
  // Concentric spiderweb fracture arcs connecting adjacent radial cracks
  const rings = [26, 56, 98, 152, 224];
  const webs = [];
  for (const r of rings) {
    for (let k = 0; k < rayAngles.length; k++) {
      if ((k + Math.round(r)) % 4 === 0 && r > 90) continue;
      const a0 = rayAngles[k];
      const a1 = rayAngles[(k + 1) % rayAngles.length];
      const r0 = r * (0.9 + ((k * 7) % 5) * 0.045);
      const r1 = r * (0.9 + (((k + 1) * 7) % 5) * 0.045);
      const x0 = cx + Math.cos(a0) * r0;
      const y0 = cy + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r1;
      const y1 = cy + Math.sin(a1) * r1;
      webs.push(
        `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="rgba(228,238,244,0.72)" stroke-width="1.15"/>`,
      );
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}">
    <defs>
      <radialGradient id="imp" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.85)"/>
        <stop offset="28%" stop-color="rgba(220,234,242,0.42)"/>
        <stop offset="100%" stop-color="rgba(200,220,230,0)"/>
      </radialGradient>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="42" fill="url(#imp)"/>
    ${webs.join("\n")}
    ${rays.join("\n")}
  </svg>`;

  const { data } = await sharp(Buffer.from(svg))
    .resize(W, W)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  await saveRgbaWebp("haunt_shattered_glass_bc", data, W);
}

/** 6. Chased Khmer antique brass with embossed kbach lotus-petal band & verdigris patina. */
async function buildChasedBrass() {
  const W = 1024;
  const basePath = path.join(OUT_DIR, "prop_antique_brass_bc.webp");
  const baseNPath = path.join(OUT_DIR, "prop_antique_brass_n.webp");
  const brass = await loadRawRgb(basePath, W);
  const brassN = await loadRawRgb(baseNPath, W);
  const bc = Buffer.alloc(W * W * 3);
  const h = new Float32Array(W * W);

  for (let y = 0; y < W; y++) {
    const v = y / W;
    // Decorative Khmer lotus-petal chased frieze across the bowl belly (v in 0.35..0.68)
    const inBand = v > 0.32 && v < 0.72;
    const bv = (v - 0.32) / 0.4;
    const borderLine =
      Math.exp(-Math.pow((v - 0.34) / 0.008, 2)) + Math.exp(-Math.pow((v - 0.7) / 0.008, 2));
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const i = (y * W + x) * 3;
      const petalPhase = (u * 18) % 1;
      const px = Math.abs(petalPhase - 0.5) * 2;
      let emboss = borderLine * 0.7;
      if (inBand) {
        const arch = Math.sqrt(Math.max(0, 1 - px * px));
        const petalEdge = Math.exp(-Math.pow((bv - (0.18 + 0.65 * arch)) / 0.055, 2));
        const innerBud = Math.exp(-Math.pow((bv - (0.28 + 0.38 * arch)) / 0.045, 2)) * 0.75;
        emboss = Math.max(emboss, petalEdge, innerBud);
      }
      // Tarnished patina inside hammered dimples and recessed kbach grooves
      const hammer = fbm(u * 26, v * 26, 907, 3);
      const patina = Math.max(0, 1 - emboss * 1.15) * (0.18 + 0.25 * (1 - hammer));
      const highlight = 1 + emboss * 0.22;
      bc[i] = clampByte(brass[i] * highlight * (1 - patina * 0.48) + 46 * patina * 0.48);
      bc[i + 1] = clampByte(brass[i + 1] * highlight * (1 - patina * 0.42) + 52 * patina * 0.42);
      bc[i + 2] = clampByte(brass[i + 2] * highlight * (1 - patina * 0.38) + 34 * patina * 0.38);
      h[y * W + x] = emboss * 0.78 + hammer * 0.16 + (brassN[i] / 255 - 0.5) * 0.2;
    }
  }
  const nm = normalFromHeight(h, W, W, 3.0);
  await saveRgbWebp("haunt_brass_chased_bc", bc, W);
  await saveRgbWebp("haunt_brass_chased_n", nm, W);
}

async function main() {
  console.log("Building photorealistic Episode 1 haunt & obstacle PBR textures…");
  await buildWardPostBark();
  await buildThornyBambooCulm();
  await buildBambooSprig();
  await buildHornComb();
  await buildShatteredGlass();
  await buildChasedBrass();
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
