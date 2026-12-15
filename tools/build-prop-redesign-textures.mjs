#!/usr/bin/env node
/**
 * Generates high-detail, museum-grade photorealistic PBR texture sets (base color, normal,
 * roughness) for the 4 redesigned Episode 1 hero props into `public/assets/ep1/village-brands/`:
 *
 *   1. sok_seal_map_{bc,n,r}.webp        (1024x1024) 1931 Kampong Speu SGI 1:100,000 topographic map
 *   2. chanthou_dummy_linen_{bc,n,r}.webp(1024x1024) Antique stitched tailor's dress-form canvas
 *   3. chanthou_hol_silk_{bc,n,r}.webp   (1024x1024) Fine hand-woven Khmer Hol ikat silk
 *   4. chanthou_wound_silk_{bc,n,r}.webp (512x512)   Tightly wound helical bobbin silk yarn
 *   5. chanthou_red_cord_{bc,n,r}.webp   (512x512)   3-ply twisted blood-crimson ritual cord (អំបោះក្រហម)
 *   6. chanthou_cursed_cloth_{bc,n,r}.webp(1024x1024) Stained tattered loom cloth + muddy hand smear & ច
 *   7. chanthou_ward_slip_{bc,n,r}.webp  (512x512)   Aged mulberry-paper Khmer yant talisman slip
 *
 * Usage: node tools/build-prop-redesign-textures.mjs
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "public/assets/ep1/village-brands");
const PAPER_DIR = path.join(ROOT, "art-source/textures/ep1/chanthou-papers");
const MAT_DIR = path.join(ROOT, "art-source/library/materials");
mkdirSync(OUT, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "google-chrome",
    "chromium",
  ].filter(Boolean);
  for (const c of candidates) {
    if (c.includes("/") && !existsSync(c)) continue;
    return c;
  }
  throw new Error("Chrome not found for high-res cartography & Khmer rendering.");
}

const CHROME = findChrome();
const SCRATCH = mkdtempSync(path.join(tmpdir(), "prop-redesign-"));

const FONT_FACES = [
  ["Chenla", "public/fonts/Chenla-Regular.woff2"],
  ["Preahvihear", "art-source/fonts/Preahvihear-Regular.woff2"],
]
  .filter(([, f]) => existsSync(path.join(ROOT, f)))
  .map(
    ([fam, f]) =>
      `@font-face{font-family:"${fam}";font-display:block;src:url(data:font/woff2;base64,${readFileSync(
        path.join(ROOT, f),
      ).toString("base64")}) format("woff2")}`,
  )
  .join("");

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise2D(seed, grid = 32) {
  const rand = mulberry32(seed);
  const vals = new Float32Array(grid * grid);
  for (let i = 0; i < vals.length; i++) vals[i] = rand();
  return (x, y) => {
    const gx = ((x % grid) + grid) % grid;
    const gy = ((y % grid) + grid) % grid;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = (x0 + 1) % grid;
    const y1 = (y0 + 1) % grid;
    const fx = gx - x0;
    const fy = gy - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = vals[y0 * grid + x0];
    const b = vals[y0 * grid + x1];
    const c = vals[y1 * grid + x0];
    const d = vals[y1 * grid + x1];
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };
}

function fbm(n, x, y, oct = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += n(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

const clamp = (v, lo = 0, hi = 255) => Math.max(lo, Math.min(hi, Math.round(v)));

function heightToNormal(height, W, H, strength = 2.4, wrap = false) {
  const out = Buffer.alloc(W * H * 3);
  const at = wrap
    ? (x, y) => height[((y + H) % H) * W + ((x + W) % W)]
    : (x, y) => height[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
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
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const i = (y * W + x) * 3;
      out[i] = clamp(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = clamp(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = clamp(((nz / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

function renderHtml(name, W, H, bodyHtml, extraCss = "") {
  const htmlPath = path.join(SCRATCH, `${name}.html`);
  const pngPath = path.join(SCRATCH, `${name}.png`);
  writeFileSync(
    htmlPath,
    `<!doctype html><meta charset="utf-8"><style>
      ${FONT_FACES}
      *{box-sizing:border-box}
      html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:transparent;-webkit-font-smoothing:antialiased}
      ${extraCss}
    </style>${bodyHtml}`,
  );
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--default-background-color=00000000",
      "--force-device-scale-factor=1",
      `--window-size=${W},${H}`,
      "--virtual-time-budget=8000",
      `--screenshot=${pngPath}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: "ignore", timeout: 60_000 },
  );
  return readFileSync(pngPath);
}

async function loadRaw(filePath, W, H) {
  return sharp(filePath)
    .resize(W, H, { fit: "cover", kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer();
}

async function soakInk(bc, rough, tooth, overlayPng, W, H, opts = {}) {
  const { toothBreak = 0.28, grainSeed = 505, inkRoughDrop = 0.06, strength = 1.0 } = opts;
  const ov = await sharp(overlayPng).ensureAlpha().raw().toBuffer();
  const nGrain = makeNoise2D(grainSeed, 96);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const o4 = p * 4;
      const a0 = (ov[o4 + 3] / 255) * strength;
      if (a0 < 0.004) continue;
      const u = x / W;
      const t = tooth[p];
      const g = fbm(nGrain, u * 48, v * 48, 2);
      const fiberMask = 1 - toothBreak * (1 - t * 0.72 - g * 0.28);
      const crackSkip = t > 0.78 ? Math.min(0.42, (t - 0.78) * 1.9) : 0;
      const a = Math.max(0, Math.min(0.96, a0 * fiberMask * (1 - crackSkip)));

      const i = p * 3;
      const pr = bc[i];
      const pg = bc[i + 1];
      const pb = bc[i + 2];
      const ir = ov[o4];
      const ig = ov[o4 + 1];
      const ib = ov[o4 + 2];
      const mr = (pr * ir) / 255;
      const mg = (pg * ig) / 255;
      const mb = (pb * ib) / 255;
      const tr = mr * 0.86 + ir * 0.14;
      const tg = mg * 0.86 + ig * 0.14;
      const tb = mb * 0.86 + ib * 0.14;
      bc[i] = clamp(pr * (1 - a) + tr * a);
      bc[i + 1] = clamp(pg * (1 - a) + tg * a);
      bc[i + 2] = clamp(pb * (1 - a) + tb * a);
      if (inkRoughDrop > 0 && a > 0.25) {
        const drop = Math.round(a * inkRoughDrop * 255);
        rough[i] = clamp(rough[i] - drop, 125, 250);
        rough[i + 1] = rough[i];
        rough[i + 2] = rough[i];
      }
    }
  }
}

async function savePbr(prefix, W, H, bc, height, rough, normalStrength = 2.2, wrap = false) {
  await sharp(bc, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 92 })
    .toFile(path.join(OUT, `${prefix}_bc.webp`));
  const norm = heightToNormal(height, W, H, normalStrength, wrap);
  await sharp(norm, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 88 })
    .toFile(path.join(OUT, `${prefix}_n.webp`));
  await sharp(rough, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT, `${prefix}_r.webp`));
  console.log(`Built ${prefix}_{bc,n,r}.webp (${W}x${H})`);
}

/**
 * 1. Museum-Grade 1931 Service Géographique de l'Indochine — Kampong Speu 1:100,000 Topographic Map
 * Real photographic folded cotton-linen backing + dense engraved Indochina topography, Phnom Sruoch
 * contour hills, Stung Prêk Thnot river & tributaries, Route Coloniale N° 4, paddy marsh stippling,
 * 16-point compass rose, archive stamp, and Sok's trembling crimson iron-gall seal annotations.
 */
async function buildSealMap() {
  const W = 1024;
  const H = 1024;
  const paper = await loadRaw(path.join(PAPER_DIR, "blank_tailor_slip.jpg"), W, H);
  const linen = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"), W, H);
  const blurred = await sharp(paper, { raw: { width: W, height: H, channels: 3 } })
    .blur(5)
    .raw()
    .toBuffer();

  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  // Add realistic tri-fold linen-backed map fold ridges (at u=1/3, 2/3 and v=1/2) on top of photo paper
  const n1 = makeNoise2D(19310, 48);
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const jitter = (fbm(n1, u * 16, v * 16, 3) - 0.5) * 0.005;
      const dF1 = u - (0.334 + jitter);
      const dF2 = u - (0.668 - jitter);
      const dFH = v - (0.502 + jitter);
      const foldDark =
        Math.exp(-Math.pow(dF1 / 0.0045, 2)) * 0.14 +
        Math.exp(-Math.pow(dF2 / 0.0045, 2)) * 0.14 +
        Math.exp(-Math.pow(dFH / 0.0045, 2)) * 0.12;
      const foldCrest =
        Math.exp(-Math.pow((dF1 - 0.0045) / 0.004, 2)) * 0.055 +
        Math.exp(-Math.pow((dF2 - 0.0045) / 0.004, 2)) * 0.055 +
        Math.exp(-Math.pow((dFH - 0.0045) / 0.004, 2)) * 0.048;

      const edge = Math.min(u, 1 - u, v, 1 - v);
      const edgeWear = Math.max(0, 1 - edge / 0.055) * 0.22;
      const lL = (linen[i] * 0.299 + linen[i + 1] * 0.587 + linen[i + 2] * 0.114) / 255;
      const shade = 0.85 + lL * 0.15 - foldDark + foldCrest - edgeWear;

      bc[i] = clamp(paper[i] * shade);
      bc[i + 1] = clamp(paper[i + 1] * shade * 0.985);
      bc[i + 2] = clamp(paper[i + 2] * shade * 0.94);

      const lP = (paper[i] * 0.299 + paper[i + 1] * 0.587 + paper[i + 2] * 0.114) / 255;
      const lB = (blurred[i] * 0.299 + blurred[i + 1] * 0.587 + blurred[i + 2] * 0.114) / 255;
      const hp = lP - lB;
      tooth[p] = Math.max(0, Math.min(1, 0.5 + hp * 4.2 + (lL - 0.5) * 0.35 + foldCrest * 3));
      height[p] = lP * 0.4 + hp * 2.0 + lL * 0.25 - foldDark * 2.4 + foldCrest * 1.4;
      const rv = clamp((0.89 + Math.abs(hp) * 0.18 + foldDark * 0.18) * 255, 160, 250);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
    }
  }

  // Generate dense authentic topographic contours (Cardamom foothills west & hillocks east),
  // paddy marsh stippling, palm groves, graduated lat/lon border bars, engraved river hachures,
  // colonial road, 16-point compass rose, and Sok's trembling crimson seal trail.
  const rand = mulberry32(193114);
  let borderTicks = "";
  const m0 = 38;
  const m1 = 986;
  const seg = 52;
  for (let x = m0; x < m1; x += seg) {
    const w = Math.min(seg, m1 - x);
    const idx = Math.floor((x - m0) / seg);
    if (idx % 2 === 0) {
      borderTicks += `<rect x="${x}" y="${m0}" width="${w}" height="6" fill="#2c2116" opacity=".76"/>`;
      borderTicks += `<rect x="${x}" y="${m1 - 6}" width="${w}" height="6" fill="#2c2116" opacity=".76"/>`;
    }
  }
  for (let y = m0; y < m1; y += seg) {
    const h = Math.min(seg, m1 - y);
    const idx = Math.floor((y - m0) / seg);
    if (idx % 2 === 0) {
      borderTicks += `<rect x="${m0}" y="${y}" width="6" height="${h}" fill="#2c2116" opacity=".76"/>`;
      borderTicks += `<rect x="${m1 - 6}" y="${y}" width="6" height="${h}" fill="#2c2116" opacity=".76"/>`;
    }
  }

  // Concentric elevation contour hills (Phnom Sruoch / Phnom Chreav foothills)
  const hillCenters = [
    { cx: 196, cy: 365, rx: 145, ry: 95, rot: -18, rings: 7, peak: "148 m", name: "Phnom Sruoch" },
    { cx: 838, cy: 262, rx: 112, ry: 88, rot: 22, rings: 6, peak: "112 m", name: "Phnom Chreav" },
    { cx: 175, cy: 842, rx: 110, ry: 72, rot: 14, rings: 5, peak: "84 m", name: "" },
    { cx: 865, cy: 740, rx: 125, ry: 92, rot: -26, rings: 6, peak: "96 m", name: "Phnom Tbaeng" },
    { cx: 465, cy: 265, rx: 84, ry: 58, rot: -10, rings: 4, peak: "62 m", name: "" },
  ];
  let topoSvg = "";
  for (const h of hillCenters) {
    for (let r = 1; r <= h.rings; r++) {
      const f = r / h.rings;
      const rx = h.rx * f;
      const ry = h.ry * f;
      const pts = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const wob =
          1 + 0.11 * Math.sin(a * 3 + r * 0.7 + h.cx) + 0.07 * Math.cos(a * 5 - h.cy * 0.05);
        const lx = Math.cos(a) * rx * wob;
        const ly = Math.sin(a) * ry * wob;
        const cr = Math.cos((h.rot * Math.PI) / 180);
        const sr = Math.sin((h.rot * Math.PI) / 180);
        pts.push([Math.round(h.cx + lx * cr - ly * sr), Math.round(h.cy + lx * sr + ly * cr)]);
      }
      const d =
        `M ${pts[0][0]} ${pts[0][1]} ` +
        pts
          .map((pt, idx) => {
            const nxt = pts[(idx + 1) % pts.length];
            const mx = ((pt[0] + nxt[0]) * 0.5).toFixed(1);
            const my = ((pt[1] + nxt[1]) * 0.5).toFixed(1);
            return `Q ${pt[0]} ${pt[1]} ${mx} ${my}`;
          })
          .join(" ") +
        " Z";
      const sw = r % 3 === 0 ? 1.45 : 0.85;
      const op = r % 3 === 0 ? 0.52 : 0.34;
      topoSvg += `<path d="${d}" fill="none" stroke="#6f4f2f" stroke-width="${sw}" opacity="${op}"/>`;
    }
    // Summit elevation triangle & height
    topoSvg += `<polygon points="${h.cx},${h.cy - 5} ${h.cx + 4.5},${h.cy + 3.5} ${h.cx - 4.5},${h.cy + 3.5}" fill="none" stroke="#3c2a19" stroke-width="1.1" opacity=".7"/>`;
    topoSvg += `<text x="${h.cx + 8}" y="${h.cy + 3}" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="11" fill="#463320" opacity=".76">${h.peak}</text>`;
    if (h.name) {
      topoSvg += `<text x="${h.cx}" y="${h.cy + 20}" text-anchor="middle" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="12.5" letter-spacing="1.2" fill="#483420" opacity=".76">${h.name}</text>`;
    }
  }

  // Paddy marsh horizontal stipple bands & sugar-palm orchard clusters in the floodplain
  let marshSvg = "";
  const paddyZones = [
    [280, 610, 150, 95],
    [435, 675, 130, 80],
    [605, 575, 140, 110],
    [350, 445, 120, 70],
    [665, 360, 105, 65],
  ];
  for (const [zx, zy, zw, zh] of paddyZones) {
    for (let k = 0; k < 28; k++) {
      const px = zx + (rand() - 0.5) * zw;
      const py = zy + (rand() - 0.5) * zh;
      const len = 8 + rand() * 14;
      marshSvg += `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${(px + len).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#4e6258" stroke-width="0.9" opacity=".36"/>`;
      if (k % 3 === 0) {
        marshSvg += `<path d="M${(px + 4).toFixed(1)} ${py.toFixed(1)} l-2 -4 m2 4 l2 -4" stroke="#455b4e" stroke-width="0.7" opacity=".4"/>`;
      }
    }
  }
  // Scattered tiny palm/forest tree symbols
  for (let k = 0; k < 65; k++) {
    const tx = 80 + rand() * 860;
    const ty = 190 + rand() * 740;
    if (tx > 55 && tx < 520 && ty > 50 && ty < 185) continue;
    marshSvg += `<circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="${(2.2 + rand() * 2.1).toFixed(1)}" fill="none" stroke="#495a42" stroke-width="0.8" opacity=".34"/>`;
  }

  // Fine cartographic kilometer grid + tiny coordinates
  let gridSvg = "";
  for (let gx = 160; gx < 960; gx += 130) {
    gridSvg += `<line x1="${gx}" y1="46" x2="${gx}" y2="978" stroke="#423322" stroke-width="0.65" opacity=".24"/>`;
    gridSvg += `<text x="${gx + 4}" y="60" font-family="Baskerville,serif" font-size="10" fill="#3c2d1d" opacity=".62">${Math.round(420 + (gx - 160) * 0.08)}</text>`;
  }
  for (let gy = 170; gy < 950; gy += 130) {
    gridSvg += `<line x1="46" y1="${gy}" x2="978" y2="${gy}" stroke="#423322" stroke-width="0.65" opacity=".24"/>`;
    gridSvg += `<text x="52" y="${gy - 4}" font-family="Baskerville,serif" font-size="10" fill="#3c2d1d" opacity=".62">${Math.round(1268 - (gy - 170) * 0.06)}</text>`;
  }

  // 16-point engraved compass rose spokes
  let roseSvg = "";
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    const len = k % 4 === 0 ? 48 : k % 2 === 0 ? 36 : 24;
    roseSvg += `<line x1="0" y1="0" x2="${(Math.sin(a) * len).toFixed(1)}" y2="${(-Math.cos(a) * len).toFixed(1)}" stroke="#2b1e12" stroke-width="${k % 4 === 0 ? 1.4 : 0.75}" opacity=".74"/>`;
  }

  // Shaky hand-drawn crimson double-loops around the 5 seal sites (NOT geometric SVG circles!)
  const sealPts = [
    [274, 676, "I"],
    [438, 522, "II"],
    [734, 412, "III"],
    [806, 206, "IV"],
    [244, 242, "V"],
  ];
  let sealLoopsSvg = "";
  for (const [sx, sy, rom] of sealPts) {
    sealLoopsSvg += `
      <path d="M ${sx - 23} ${sy - 4} C ${sx - 21} ${sy - 26}, ${sx + 22} ${sy - 25}, ${sx + 25} ${sy + 2} C ${sx + 26} ${sy + 24}, ${sx - 20} ${sy + 27}, ${sx - 24} ${sy + 1} C ${sx - 25} ${sy - 14}, ${sx - 8} ${sy - 22}, ${sx + 10} ${sy - 20}" fill="rgba(116,24,18,0.08)" stroke="#6d1711" stroke-width="3.6" opacity=".88"/>
      <path d="M ${sx - 19} ${sy + 6} C ${sx - 18} ${sy - 21}, ${sx + 21} ${sy - 19}, ${sx + 20} ${sy + 5}" fill="none" stroke="#5b120d" stroke-width="1.6" opacity=".62"/>
      <text x="${sx + 28}" y="${sy - 14}" font-family="Baskerville,Georgia,serif" font-style="italic" font-weight="700" font-size="16" fill="#681610" opacity=".88">${rom}</text>
    `;
  }

  const overlay = renderHtml(
    "sok_seal_map",
    W,
    H,
    `<svg viewBox="0 0 1024 1024" width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="pressWear" x="-3%" y="-3%" width="106%" height="106%">
          <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="3" seed="14"/>
          <feDisplacementMap in="SourceGraphic" scale="1.2"/>
        </filter>
        <filter id="handPen" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.11" numOctaves="3" seed="38"/>
          <feDisplacementMap in="SourceGraphic" scale="2.1"/>
        </filter>
        <filter id="stampWear" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="3" seed="61" result="n"/>
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.0 1.6" result="m"/>
          <feComposite in="SourceGraphic" in2="m" operator="in"/>
        </filter>
      </defs>

      <!-- Outer graduated cartographic neatline border & grid -->
      <g filter="url(#pressWear)">
        <rect x="28" y="28" width="968" height="968" fill="none" stroke="#2a1f14" stroke-width="2.6" opacity=".82"/>
        <rect x="38" y="38" width="948" height="948" fill="none" stroke="#2a1f14" stroke-width="1.3" opacity=".76"/>
        <rect x="44" y="44" width="936" height="936" fill="none" stroke="#2a1f14" stroke-width="1.1" opacity=".76"/>
        ${borderTicks}
        ${gridSvg}
        ${topoSvg}
        ${marshSvg}

        <!-- Stung Prêk Thnot River + western & eastern tributaries with fine engraved bank hachures -->
        <path d="M 672 44 C 588 148, 520 228, 608 328 C 702 432, 650 546, 548 648 C 446 748, 488 854, 422 978" fill="none" stroke="#3c5560" stroke-width="11" opacity=".52" stroke-linecap="round"/>
        <path d="M 672 44 C 588 148, 520 228, 608 328 C 702 432, 650 546, 548 648 C 446 748, 488 854, 422 978" fill="none" stroke="#24353d" stroke-width="1.6" opacity=".68"/>
        <path d="M 678 44 C 594 148, 526 228, 614 328 C 708 432, 656 546, 554 648 C 452 748, 494 854, 428 978" fill="none" stroke="#24353d" stroke-width="1.1" opacity=".52"/>
        <!-- Tributaries: O' Krang & Stung Srêng -->
        <path d="M 284 444 C 378 468, 490 456, 618 478" fill="none" stroke="#3c5560" stroke-width="4.2" opacity=".46"/>
        <path d="M 284 444 C 378 468, 490 456, 618 478" fill="none" stroke="#24353d" stroke-width="1.0" opacity=".55"/>
        <path d="M 946 588 C 830 572, 712 608, 580 618" fill="none" stroke="#3c5560" stroke-width="3.6" opacity=".44"/>
        <path d="M 946 588 C 830 572, 712 608, 580 618" fill="none" stroke="#24353d" stroke-width="0.9" opacity=".5"/>
        <text x="588" y="544" transform="rotate(-40 588 544)" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="16" letter-spacing="2.2" fill="#23363e" opacity=".82">Stung Prêk Thnot</text>
        <text x="364" y="454" transform="rotate(6 364 454)" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="12" letter-spacing="1.2" fill="#2b3d44" opacity=".72">O’ Krang</text>

        <!-- Route Coloniale N° 4 (double fine cartographic road + bridge hatch over Prêk Thnot) -->
        <path d="M 46 782 C 188 738, 304 654, 444 612 C 562 576, 694 522, 978 442" fill="none" stroke="#3e2618" stroke-width="4.2" opacity=".55"/>
        <path d="M 46 782 C 188 738, 304 654, 444 612 C 562 576, 694 522, 978 442" fill="none" stroke="#d8c69d" stroke-width="1.6" opacity=".75"/>
        <text x="646" y="512" transform="rotate(-17 646 512)" font-family="Baskerville,Georgia,serif" font-size="10.6" letter-spacing="1.4" fill="#3b2618" opacity=".76">ROUTE COLONIALE N° 4 (VERS PHNOM PENH)</text>

        <!-- Colonial Village & Hamlet Markers -->
        <g fill="#2e2014" font-family="Baskerville,Georgia,serif" opacity=".82">
          <circle cx="516" cy="596" r="4.5"/><circle cx="516" cy="596" r="7.5" fill="none" stroke="#2e2014" stroke-width="1"/>
          <text x="488" y="622" font-size="13.5" font-weight="700" letter-spacing="1.4">KAMPONG SPEU</text>
          <rect x="271" y="673" width="5" height="5"/><text x="150" y="694" font-size="12" font-style="italic">Phum Trapeang Chhouk</text>
          <rect x="435" y="519" width="4.5" height="4.5"/><text x="342" y="508" font-size="11.5" font-style="italic">Khum Prey Kmeng</text>
          <rect x="731" y="409" width="5" height="5"/><text x="762" y="414" font-size="12" font-style="italic">Wat Chas</text>
          <rect x="312" y="794" width="4.5" height="4.5"/><text x="322" y="799" font-size="12" font-style="italic">Srok Basedth</text>
          <text x="72" y="216" font-size="10.5" letter-spacing="1.2">11° 30’ N</text>
          <text x="72" y="968" font-size="10.5" letter-spacing="1.2">104° 30’ E</text>
        </g>

        <!-- Official 1931 French Indochina Cartouche (top-left) -->
        <g transform="translate(64,62)">
          <rect x="0" y="0" width="444" height="122" fill="rgba(222,205,168,0.72)" stroke="#2a1e13" stroke-width="2.2"/>
          <rect x="5" y="5" width="434" height="112" fill="none" stroke="#2a1e13" stroke-width="0.9" opacity=".7"/>
          <text x="222" y="29" text-anchor="middle" font-family="Baskerville,Georgia,serif" font-size="14" font-weight="700" letter-spacing="1.8" fill="#291d12">SERVICE GÉOGRAPHIQUE DE L’INDOCHINE</text>
          <line x1="76" y1="39" x2="368" y2="39" stroke="#2a1e13" stroke-width="0.9" opacity=".6"/>
          <text x="222" y="70" text-anchor="middle" font-family="Baskerville,Georgia,serif" font-size="27" font-weight="700" letter-spacing="4" fill="#1e140c">KAMPONG SPEU</text>
          <text x="222" y="92" text-anchor="middle" font-family="Khmer MN,Chenla,serif" font-size="16" font-weight="700" fill="#3a2819" opacity=".82">ខេត្តកំពង់ស្ពឺ · ផែនទីភូមិសាស្ត្រ</text>
          <text x="222" y="110" text-anchor="middle" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="12.5" letter-spacing="1" fill="#463522">ÉCHELLE 1 : 100 000 · FEUILLE N° 14 (1931)</text>
        </g>

        <!-- Ornate 16-Point Engraved Mariner's Compass Rose -->
        <g transform="translate(894,132)">
          <circle r="48" fill="none" stroke="#2b1e12" stroke-width="1.8" opacity=".78"/>
          <circle r="42" fill="none" stroke="#2b1e12" stroke-width="0.8" opacity=".62"/>
          ${roseSvg}
          <polygon points="0,-46 7,0 0,46 -7,0" fill="#261a10" opacity=".76"/>
          <polygon points="-36,0 0,-5 36,0 0,5" fill="#261a10" opacity=".52"/>
          <circle r="5" fill="#d5c098" stroke="#261a10" stroke-width="1.2"/>
          <text x="0" y="-54" text-anchor="middle" font-family="Baskerville,Georgia,serif" font-size="18" font-weight="700" fill="#23180f">N</text>
        </g>

        <!-- Metric Scale Bar & Legend (bottom-right) -->
        <g transform="translate(658,906)" fill="#2c2014" font-family="Baskerville,Georgia,serif">
          <text x="135" y="-6" text-anchor="middle" font-size="11.5" font-style="italic" letter-spacing="1.4">Échelle en Kilomètres</text>
          <rect x="0" y="0" width="270" height="7" fill="none" stroke="#2c2014" stroke-width="1.2"/>
          <rect x="0" y="0" width="54" height="7" fill="#2c2014" opacity=".78"/>
          <rect x="108" y="0" width="54" height="7" fill="#2c2014" opacity=".78"/>
          <rect x="216" y="0" width="54" height="7" fill="#2c2014" opacity=".78"/>
          <text x="0" y="21" text-anchor="middle" font-size="11">0</text>
          <text x="54" y="21" text-anchor="middle" font-size="11">1</text>
          <text x="108" y="21" text-anchor="middle" font-size="11">2</text>
          <text x="162" y="21" text-anchor="middle" font-size="11">3</text>
          <text x="216" y="21" text-anchor="middle" font-size="11">4</text>
          <text x="270" y="21" text-anchor="middle" font-size="11">5 km</text>
        </g>

        <!-- Faded Indigo Colonial Archive Stamp -->
        <g transform="translate(154,904) rotate(-8)" filter="url(#stampWear)" fill="none" stroke="#283552" opacity=".52">
          <circle r="44" stroke-width="2.4"/>
          <circle r="37" stroke-width="1"/>
          <text x="0" y="-10" text-anchor="middle" fill="#283552" font-family="Baskerville,serif" font-size="9" font-weight="700" letter-spacing="1.2">ARCHIVES</text>
          <text x="0" y="4" text-anchor="middle" fill="#283552" font-family="Baskerville,serif" font-size="10.5" font-weight="700" letter-spacing="1.4">HANOI</text>
          <text x="0" y="18" text-anchor="middle" fill="#283552" font-family="Baskerville,serif" font-size="9.5">1931</text>
        </g>
      </g>

      <!-- Sok's Urgent Hand-Drawn Crimson Iron-Gall Seal Route & Khmer Annotations -->
      <g filter="url(#handPen)">
        <path d="M 284 662 C 334 610, 384 568, 424 532" fill="none" stroke="#6c1610" stroke-width="3.6" stroke-dasharray="12 9" opacity=".88"/>
        <path d="M 456 514 C 546 476, 636 446, 714 418" fill="none" stroke="#6c1610" stroke-width="3.6" stroke-dasharray="12 9" opacity=".88"/>
        <path d="M 744 392 C 768 334, 786 276, 800 226" fill="none" stroke="#6c1610" stroke-width="3.6" stroke-dasharray="12 9" opacity=".88"/>
        <path d="M 270 650 C 260 510, 250 385, 245 268" fill="none" stroke="#6c1610" stroke-width="2.2" stroke-dasharray="6 10" opacity=".52"/>
        ${sealLoopsSvg}
        <!-- Hand-written copperplate + Khmer annotations by Uncle Sok -->
        <text x="116" y="742" font-family="Snell Roundhand,Apple Chancery,cursive" font-size="31" font-weight="600" fill="#63150f" opacity=".92" transform="rotate(-2 116 742)">Le Village (Sceau I)</text>
        <text x="148" y="772" font-family="Khmer MN,Chenla,serif" font-size="22" font-weight="700" fill="#63150f" opacity=".88" transform="rotate(-1.5 148 772)">ភូមិ · ត្រាទី១</text>
        <text x="712" y="468" font-family="Khmer MN,Chenla,serif" font-size="25" font-weight="700" fill="#63150f" opacity=".9" transform="rotate(-3 712 468)">វត្តចាស់</text>
        <text x="176" y="294" font-family="Khmer MN,Chenla,serif" font-size="19" font-weight="700" fill="#63150f" opacity=".82" transform="rotate(2 176 294)">ព្រៃស្ងាត់ (១៩១០)</text>
        <!-- Small dried crimson ink / wax thumb blot near Seal I -->
        <ellipse cx="322" cy="706" rx="11" ry="7" transform="rotate(-24 322 706)" fill="#5e140e" opacity=".32"/>
        <circle cx="337" cy="695" r="2.2" fill="#5e140e" opacity=".48"/>
      </g>
    </svg>`,
  );

  await soakInk(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.25,
    grainSeed: 19315,
    inkRoughDrop: 0.06,
  });
  await savePbr("sok_seal_map", W, H, bc, height, rough, 2.0, false);
}

/**
 * 2. Antique Stitched French-Indochina Dressmaker's Dummy Linen Canvas (`chanthou_dummy_linen_{bc,n,r}`)
 * Built directly over real CC0 Poly Haven `hessian_230` + `rough_linen` scans with vertical stitched
 * princess seams, dusty attic mildew streaks, yellowed damp age mottling, and woven cloth normal relief.
 */
async function buildDummyLinen() {
  const W = 1024;
  const H = 1024;
  const linenBc = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"), W, H);
  const hessBc = await loadRaw(path.join(MAT_DIR, "hessian_230/hessian_230_BC.jpg"), W, H);
  const linenOrm = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_ORM.jpg"), W, H);

  const n1 = makeNoise2D(4410, 24);
  const n2 = makeNoise2D(8820, 64);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);

  // Tileable 4-panel vertical tailor's princess seams (since torso UV tiles u*2.2 -> ~9 real seams around torso!)
  const seamXs = [0.0, 0.25, 0.5, 0.75];

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const dirt = fbm(n1, u * 6, v * 6, 4);
      const streak = fbm(n2, u * 18, v * 3.5, 3); // vertical dust/monsoon gravity streaks
      const mildew = dirt > 0.64 && streak > 0.52 ? (dirt - 0.64) * 1.15 : 0;

      // Real coarse woven unbleached linen + burlap blend
      const lr = linenBc[i] * 0.55 + hessBc[i] * 0.45;
      const lg = linenBc[i + 1] * 0.55 + hessBc[i + 1] * 0.45;
      const lb = linenBc[i + 2] * 0.55 + hessBc[i + 2] * 0.45;
      const weaveLuma = (lr * 0.299 + lg * 0.587 + lb * 0.114) / 255;

      // Vertical tailored princess seam groove + puckered canvas lip + running stitch marks
      let seamDark = 0;
      let seamH = 0;
      for (const sx of seamXs) {
        let du = Math.abs(u - sx);
        if (du > 0.5) du = 1 - du;
        if (du < 0.018) {
          const groove = Math.exp(-Math.pow(du / 0.0028, 2));
          const pucker = Math.exp(-Math.pow((du - 0.0065) / 0.0045, 2));
          // Stitched needle dashes along either side of seam
          const stitchDash =
            du > 0.004 && du < 0.009 && Math.sin(v * Math.PI * 120) > 0.35 ? 0.26 : 0;
          seamDark = Math.max(seamDark, groove * 0.42 + stitchDash);
          seamH += pucker * 0.22 - groove * 0.48;
        }
      }

      // Subtle dusty attic darkening toward shoulders & base (v=0..1)
      const ageShade = 0.86 + (dirt - 0.5) * 0.22 - mildew * 0.34 - seamDark;
      bc[i] = clamp(lr * 0.98 * ageShade + 4);
      bc[i + 1] = clamp(lg * 0.92 * ageShade);
      bc[i + 2] = clamp(lb * 0.78 * ageShade - 4);

      const rv = clamp(Math.max(205, linenOrm[i + 1] * 0.92 + 24 + mildew * 25));
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = weaveLuma * 0.72 + (dirt - 0.5) * 0.15 + seamH;
    }
  }
  await savePbr("chanthou_dummy_linen", W, H, bc, height, rough, 2.8, true);
}

/**
 * 3. Museum-Grade Fine Hand-Woven Khmer Hol Ikat Silk (`chanthou_hol_silk_{bc,n,r}`)
 * Replaces blocky pixel squares with authentic micro-woven crimson-lac, antique-gold, and deep-indigo
 * Cambodian Hol silk ikat weave blended over real CC0 Poly Haven textile photography.
 */
async function buildHolSilk() {
  const W = 1024;
  const H = 1024;
  const fabricBc = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"), W, H);
  const nSlub = makeNoise2D(7711, 64);
  const nDye = makeNoise2D(3399, 24);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const texLuma =
        (fabricBc[i] * 0.299 + fabricBc[i + 1] * 0.587 + fabricBc[i + 2] * 0.114) / 255;

      // Authentic fine Khmer 2/2 diagonal silk twill weave + irregular hand-reeled silk slubbing
      const twill = Math.sin((x + y) * 1.65) * 0.5 + 0.5;
      const warp = Math.sin(x * 2.1) * 0.5 + 0.5;
      const weft = Math.sin(y * 2.1) * 0.5 + 0.5;
      const slub = fbm(nSlub, u * 44, v * 12, 2);
      const dyeVar = 0.88 + fbm(nDye, u * 8, v * 8, 3) * 0.24;

      // Traditional Khmer Hol ikat feathering: weft threads bleed slightly horizontally (±6 px)
      const ikatJitter = (fbm(nSlub, u * 18, v * 96, 2) - 0.5) * 0.018;
      const iu = u + ikatJitter;

      // Side woven golden/indigo selvedge bands + fine diamond *Hol* lattice in central body
      const inBorder = u < 0.095 || u > 0.905;
      const inGuard = (u >= 0.095 && u < 0.125) || (u > 0.875 && u <= 0.905);

      let r = 82;
      let g = 21;
      let b = 18; // deep lac-crimson Khmer silk base (`ក្រហមល័ក្ដ`)
      let goldMask = 0;

      if (inBorder) {
        const stripe = Math.sin((u * 90 + v * 36) * Math.PI);
        if (stripe > 0.25) {
          r = 166;
          g = 122;
          b = 46;
          goldMask = 0.7;
        } else if (stripe < -0.35) {
          r = 24;
          g = 32;
          b = 42;
        } else {
          r = 96;
          g = 26;
          b = 22;
        }
      } else if (inGuard) {
        const dash = Math.sin(v * Math.PI * 52) > 0;
        r = dash ? 174 : 26;
        g = dash ? 132 : 20;
        b = dash ? 56 : 18;
        goldMask = dash ? 0.75 : 0;
      } else {
        // Fine repeating Khmer *Kbach* Hol diamond medallions (10 cols x 14 rows — luxury fine silk!)
        const cu = (((iu - 0.125) / 0.75) * 10) % 1;
        const cv = (v * 14) % 1;
        const du = Math.abs(cu - 0.5) * 2;
        const dv = Math.abs(cv - 0.5) * 2;
        const manh = du + dv;
        const outerRing = Math.abs(manh - 0.86) < 0.085;
        const innerRing = Math.abs(manh - 0.48) < 0.07;
        const centerJewel = manh < 0.19;
        const petalTick = Math.abs(du - dv) < 0.055 && manh > 0.55 && manh < 0.74;

        if (outerRing || petalTick) {
          r = 168;
          g = 124;
          b = 50;
          goldMask = 0.72;
        } else if (innerRing) {
          r = 188;
          g = 152;
          b = 84;
          goldMask = 0.85;
        } else if (centerJewel) {
          r = 26;
          g = 58;
          b = 54; // traditional deep emerald-indigo Khmer ikat center dot
        }
      }

      const weaveMod = 0.76 + texLuma * 0.22 + (twill - 0.5) * 0.14 + (slub - 0.5) * 0.08;
      bc[i] = clamp(r * weaveMod * dyeVar);
      bc[i + 1] = clamp(g * weaveMod * dyeVar);
      bc[i + 2] = clamp(b * weaveMod * dyeVar);

      // Authentic raw Khmer silk sheen: golden weft threads glint slightly more (rough ~0.46 vs 0.62)
      const rv = clamp((0.64 - goldMask * 0.18 + (warp - 0.5) * 0.08) * 255);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = twill * 0.34 + warp * 0.14 + weft * 0.14 + texLuma * 0.22 + goldMask * 0.12;
    }
  }
  await savePbr("chanthou_hol_silk", W, H, bc, height, rough, 2.4, true);
}

/**
 * 4. Tightly Wound Helical Bobbin Silk Yarn (`chanthou_wound_silk_{bc,n,r}`)
 * Parallel fine wound silk thread ridges for the recessed shuttle quill & suspended loom bobbins!
 */
async function buildWoundSilk() {
  const W = 512;
  const H = 512;
  const n1 = makeNoise2D(9123, 48);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const jitter = fbm(n1, u * 14, v * 40, 3);
      // Closely wound criss-cross silk yarn strands wrapped around a bobbin cylinder
      const strandA = Math.sin((v * 86 + u * 5 + jitter * 0.45) * Math.PI * 2) * 0.5 + 0.5;
      const strandB = Math.sin((v * 84 - u * 4 + jitter * 0.35) * Math.PI * 2) * 0.5 + 0.5;
      const ridge = Math.max(strandA, strandB * 0.72);
      const twist = Math.sin((u * 140 + v * 30) * Math.PI) * 0.08;
      const shade = 0.74 + ridge * 0.24 + (jitter - 0.5) * 0.12 + twist;

      bc[i] = clamp(224 * shade);
      bc[i + 1] = clamp(210 * shade);
      bc[i + 2] = clamp(182 * shade);

      const rv = clamp((0.52 + (1 - ridge) * 0.26) * 255);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = ridge * 0.78 + jitter * 0.22;
    }
  }
  await savePbr("chanthou_wound_silk", W, H, bc, height, rough, 2.8, true);
}

/**
 * 5. Fine Matte Blood-Crimson Ritual Cotton Thread (`chanthou_red_cord_{bc,n,r}`)
 * Subtle finely spun Khmer sacred red cotton cord (`អំបោះក្រហម`) — zero zebra striping,
 * authentic matte cotton fuzz & gentle organic crimson-oxblood dye variation.
 */
async function buildRedCord() {
  const W = 512;
  const H = 512;
  const linen = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"), W, H);
  const n1 = makeNoise2D(6661, 32);
  const n2 = makeNoise2D(6667, 96);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const fLuma = (linen[i] * 0.299 + linen[i + 1] * 0.587 + linen[i + 2] * 0.114) / 255;
      const dye = fbm(n1, u * 6, v * 6, 3);
      const fuzz = fbm(n2, u * 44, v * 44, 2);

      // Delicate fine-ply cotton twist (subtle ±10% relief — NEVER high-contrast zebra stripes!)
      const ply = Math.sin((u * 4 + v * 12) * Math.PI) * 0.5 + 0.5;
      const micro = Math.sin((u * 16 + v * 64) * Math.PI) * 0.04;
      const shade = 0.8 + ply * 0.16 + micro + (fLuma - 0.5) * 0.14 + (dye - 0.5) * 0.18;

      // Deep aged arterial crimson / dried lac-red cotton dye
      bc[i] = clamp(124 * shade);
      bc[i + 1] = clamp(18 * shade);
      bc[i + 2] = clamp(16 * shade);

      const rv = clamp((0.91 + (1 - ply) * 0.06 + (fuzz - 0.5) * 0.05) * 255, 210, 250);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = ply * 0.42 + fLuma * 0.35 + fuzz * 0.23;
    }
  }
  await savePbr("chanthou_red_cord", W, H, bc, height, rough, 1.8, true);
}

/**
 * 6. Tattered Cursed Loom Cloth Drape (`chanthou_cursed_cloth_{bc,n,r}`)
 * Weathered unbleached cotton/silk shroud stained with dark river-well mud, dried blood-crimson
 * cord seepage along the top binding fold, eerie faint finger-drag soot smears, and solid-ink ច!
 */
async function buildCursedCloth() {
  const W = 1024;
  const H = 1024;
  const linenBc = await loadRaw(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"), W, H);
  const hessBc = await loadRaw(path.join(MAT_DIR, "hessian_230/hessian_230_BC.jpg"), W, H);
  const n1 = makeNoise2D(19209, 28);
  const n2 = makeNoise2D(19219, 64);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const grime = fbm(n1, u * 7, v * 9, 4);
      const drip = fbm(n2, u * 22, v * 5, 3);
      const lr = linenBc[i] * 0.65 + hessBc[i] * 0.35;
      const lg = linenBc[i + 1] * 0.65 + hessBc[i + 1] * 0.35;
      const lb = linenBc[i + 2] * 0.65 + hessBc[i + 2] * 0.35;
      const weave = (lr * 0.299 + lg * 0.587 + lb * 0.114) / 255;

      // Top binding-cord crimson dye bleed & damp darkness along top hem (v < 0.16)
      const topBleed = Math.max(0, 1 - (v + (drip - 0.5) * 0.12) / 0.16);
      // Muddy water-wicked hem along bottom (v > 0.66)
      const mudHem = Math.max(0, Math.min(1, (v - 0.64 + (grime - 0.5) * 0.26) / 0.36));
      // Organic irregular dried-rust / monsoon damp blotch & mildew seepage (ZERO artificial straight bars!)
      const dBlobA = Math.hypot(
        (u - 0.38 + (grime - 0.5) * 0.16) * 1.2,
        (v - 0.42 + (drip - 0.5) * 0.22) * 0.9,
      );
      const dBlobB = Math.hypot(
        (u - 0.56 + (drip - 0.5) * 0.14) * 1.5,
        (v - 0.56 + (grime - 0.5) * 0.18) * 1.1,
      );
      const stainA = Math.max(0, 1 - dBlobA / 0.24) * (0.45 + 0.55 * grime);
      const stainB = Math.max(0, 1 - dBlobB / 0.18) * (0.4 + 0.6 * drip);
      const drag = Math.min(1, stainA * 0.85 + stainB * 0.65);

      const edge = Math.min(u, 1 - u, v, 1 - v);
      const edgeFray = Math.max(0, 1 - edge / 0.09) * 0.28;
      const baseShade = 0.88 - edgeFray + (grime - 0.5) * 0.24;

      let r = lr * 1.04 * baseShade;
      let g = lg * 0.96 * baseShade;
      let b = lb * 0.8 * baseShade;

      // Crimson red-cord dye bleeding down from the warp bar binding
      r = r * (1 - topBleed * 0.5) + 96 * (topBleed * 0.5);
      g = g * (1 - topBleed * 0.78) + 14 * (topBleed * 0.78);
      b = b * (1 - topBleed * 0.8) + 12 * (topBleed * 0.8);

      // Dark muddy water seepage along bottom hem
      r = r * (1 - mudHem * 0.54) + 38 * (mudHem * 0.54);
      g = g * (1 - mudHem * 0.58) + 32 * (mudHem * 0.58);
      b = b * (1 - mudHem * 0.62) + 25 * (mudHem * 0.62);

      // Faint dried dark-soot/rust finger-drag smears
      r = r * (1 - drag * 0.46) + 52 * (drag * 0.46);
      g = g * (1 - drag * 0.56) + 26 * (drag * 0.56);
      b = b * (1 - drag * 0.58) + 22 * (drag * 0.58);

      bc[i] = clamp(r);
      bc[i + 1] = clamp(g);
      bc[i + 2] = clamp(b);

      const rv = clamp((0.9 - mudHem * 0.16 - drag * 0.1 + (weave - 0.5) * 0.08) * 255);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = weave * 0.7 + (grime - 0.5) * 0.2;
      tooth[p] = weave;
    }
  }

  // Hand-brushed dark-oxblood Khmer mark ច tucked near lower corner (solid stroke, zero cartoon!)
  const overlay = renderHtml(
    "cursed_cloth_ch",
    W,
    H,
    `<svg width="0" height="0" style="position:absolute"><defs>
      <filter id="clothBleed"><feTurbulence type="fractalNoise" baseFrequency="0.14" numOctaves="3" seed="17"/><feDisplacementMap in="SourceGraphic" scale="2.6"/></filter>
    </defs></svg>
    <div style="width:1024px;height:1024px;position:relative">
      <div style="position:absolute;right:168px;bottom:148px;font-family:'Khmer MN','Chenla',serif;font-weight:700;font-size:126px;color:rgba(78,18,14,0.84);transform:rotate(-7deg);filter:url(#clothBleed)">ច</div>
    </div>`,
  );
  await soakInk(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.34,
    grainSeed: 19229,
    inkRoughDrop: 0.04,
  });
  await savePbr("chanthou_cursed_cloth", W, H, bc, height, rough, 2.6, false);
}

/**
 * 7. Slim Antique Pale-Parchment Khmer Spirit-Seal Strip (`chanthou_ward_slip_{bc,n,r}`, 512x1024)
 * Clean, delicate vertical traditional Khmer protective yant paper strip (pale weathered cotton
 * rag — NOT bright orange!) with fine dark-vermilion & iron-gall Khmer script & subtle crease wear.
 */
async function buildWardSlip() {
  const W = 512;
  const H = 1024;
  const rag = await loadRaw(path.join(PAPER_DIR, "blank_tailor_slip.jpg"), W, H);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const edge = Math.min(u, 1 - u, v * 0.5, (1 - v) * 0.5);
      const edgeAge = Math.max(0, 1 - edge / 0.11) * 0.22;
      const shade = 0.88 - edgeAge;
      // Pale weathered bone-parchment (subtle antique tone under dim lantern, never bright orange!)
      bc[i] = clamp(rag[i] * 0.94 * shade);
      bc[i + 1] = clamp(rag[i + 1] * 0.89 * shade);
      bc[i + 2] = clamp(rag[i + 2] * 0.76 * shade);
      const luma = (rag[i] * 0.299 + rag[i + 1] * 0.587 + rag[i + 2] * 0.114) / 255;
      height[p] = luma * 0.65;
      tooth[p] = luma;
      const rv = clamp((0.93 + (0.5 - luma) * 0.06) * 255);
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
    }
  }

  const overlay = renderHtml(
    "ward_slip",
    W,
    H,
    `<svg viewBox="0 0 512 1024" width="512" height="1024" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="yantInk"><feTurbulence type="fractalNoise" baseFrequency="0.14" numOctaves="3" seed="41"/><feDisplacementMap in="SourceGraphic" scale="1.9"/></filter>
      </defs>
      <g filter="url(#yantInk)" fill="none" stroke="#5d1712" stroke-linecap="round">
        <!-- Delicate slim vertical Khmer protective paper seal border -->
        <rect x="44" y="42" width="424" height="940" stroke-width="3.2" opacity=".78"/>
        <rect x="58" y="56" width="396" height="912" stroke-width="1.4" opacity=".64"/>
        <!-- Sacred Unalom spire at crown -->
        <path d="M256 96 C230 96, 228 128, 256 132 C282 136, 282 162, 256 168 C236 174, 240 198, 256 208 L256 236" stroke-width="4" opacity=".82"/>
        <path d="M256 96 L256 72 M234 110 L214 96 M278 110 L298 96" stroke-width="2" opacity=".68"/>
        <!-- Sacred protective diamond yant lattice -->
        <polygon points="256,262 396,432 256,602 116,432" stroke-width="2.4" opacity=".76"/>
        <polygon points="256,294 366,432 256,570 146,432" stroke-width="1.3" opacity=".6"/>
        <line x1="186" y1="347" x2="326" y2="517" stroke-width="1.3" opacity=".56"/>
        <line x1="326" y1="347" x2="186" y2="517" stroke-width="1.3" opacity=".56"/>
        <line x1="94" y1="658" x2="418" y2="658" stroke-width="1.6" opacity=".62"/>
        <line x1="94" y1="868" x2="418" y2="868" stroke-width="1.6" opacity=".62"/>
        <!-- Traditional solid-stroke Khmer protective yant syllables + ច -->
        <g fill="#42140e" font-family="Khmer MN,Chenla,serif" font-weight="700" text-anchor="middle" opacity=".84">
          <text x="256" y="370" font-size="38">ន ម</text>
          <text x="256" y="454" font-size="76" fill="#6b1510">ច</text>
          <text x="256" y="528" font-size="38">ព ធ</text>
          <text x="256" y="734" font-size="40">អ ឧ ម</text>
          <text x="256" y="814" font-size="34" opacity=".76">សូមស្ងប់</text>
          <text x="256" y="924" font-family="Baskerville,Georgia,serif" font-style="italic" font-size="24" letter-spacing="4" opacity=".7">1920 · 01:12</text>
        </g>
      </g>
    </svg>`,
  );
  await soakInk(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.3,
    grainSeed: 41411,
    inkRoughDrop: 0.04,
  });
  await savePbr("chanthou_ward_slip", W, H, bc, height, rough, 2.0, false);
}

const ONLY = process.env.ONLY ?? "";
try {
  if (!ONLY || ONLY === "seal_map") await buildSealMap();
  if (!ONLY || ONLY === "dummy_linen") await buildDummyLinen();
  if (!ONLY || ONLY === "hol_silk") await buildHolSilk();
  if (!ONLY || ONLY === "wound_silk") await buildWoundSilk();
  if (!ONLY || ONLY === "red_cord") await buildRedCord();
  if (!ONLY || ONLY === "cursed_cloth") await buildCursedCloth();
  if (!ONLY || ONLY === "ward_slip") await buildWardSlip();
} finally {
  rmSync(SCRATCH, { recursive: true, force: true });
}
