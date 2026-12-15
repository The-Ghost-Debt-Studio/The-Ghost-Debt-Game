#!/usr/bin/env node
/**
 * Generates museum-grade 1920 Kampong Speu PBR texture sets (base color, normal, roughness)
 * for the expanded Chanthou mystery & puzzle props across Episode 1 into
 * `public/assets/ep1/village-brands/`:
 *
 *   - chanthou_tailor_slip_{bc,n,r}.webp   (1024x1024) 1920 Kampong Speu tailor alteration slip
 *   - chanthou_silk_sash_{bc,n,r}.webp     (1024x1024) damp raw-ivory Khmer silk sash + embroidered ច
 *   - chanthou_tally_ledger_{bc,n,r}.webp  (1024x1024) 1919-1920 open stitched household ledger
 *   - chanthou_lacquer_box_{bc,n,r}.webp   (1024x1024) antique oxblood Khmer lacquerware with gold border
 *   - chanthou_attic_tag_{bc,n,r}.webp     (512x768)   woven raw-linen dressmaker hang-tag + brass eyelet
 *   - chanthou_trunk_note_{bc,n,r}.webp    (1024x1024) crumpled mulberry-paper charcoal note
 *
 * Composites authentic 1920 French-Indochina & solid-stroke Khmer calligraphy (`Khmer MN`, `Chenla`,
 * `Snell Roundhand`, `Baskerville`) via headless Chrome onto genuine high-res photographic paper &
 * CC0 Poly Haven linen/metal scans with physical ink-soak multiply blending, paper-tooth breakup,
 * and fold-crack relief normals.
 *
 * Usage: node tools/build-chanthou-puzzle-textures.mjs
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
  throw new Error("Chrome not found for Khmer typography shaping.");
}

const CHROME = findChrome();
const SCRATCH = mkdtempSync(path.join(tmpdir(), "chanthou-tex-"));

// Solid traditional Khmer serif/calligraphy + project fonts (NEVER hollow outline Freehand!)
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

function heightToNormal(height, W, H, strength = 2.4) {
  const out = Buffer.alloc(W * H * 3);
  const at = (x, y) =>
    height[Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))];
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

/** Loads a photographic paper base + computes photographic micro-tooth, relief height, and roughness. */
async function loadPhotoPaper(filePath, W, H, opts = {}) {
  const {
    baseRough = 0.9,
    roughAmp = 0.08,
    exposure = 0.92,
    warmShift = 0,
    reliefScale = 0.85,
  } = opts;
  const raw = await sharp(filePath)
    .resize(W, H, { fit: "fill", kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const blurred = await sharp(raw, { raw: { width: W, height: H, channels: 3 } })
    .blur(5.5)
    .raw()
    .toBuffer();

  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  for (let p = 0; p < W * H; p++) {
    const i = p * 3;
    // Slight warm vintage darkroom exposure so paper sits realistically under lantern light
    const r = clamp(raw[i] * exposure + warmShift * 0.5);
    const g = clamp(raw[i + 1] * exposure + warmShift * 0.15);
    const b = clamp(raw[i + 2] * exposure - warmShift * 0.4);
    bc[i] = r;
    bc[i + 1] = g;
    bc[i + 2] = b;

    const luma = (raw[i] * 0.299 + raw[i + 1] * 0.587 + raw[i + 2] * 0.114) / 255;
    const blurLuma = (blurred[i] * 0.299 + blurred[i + 1] * 0.587 + blurred[i + 2] * 0.114) / 255;
    const hp = luma - blurLuma; // high-pass fiber & sharp crease ridges
    tooth[p] = Math.max(0, Math.min(1, 0.5 + hp * 4.5));
    height[p] = (luma * 0.42 + hp * 2.2) * reliefScale;

    const rv = clamp((baseRough + (0.5 - luma) * roughAmp + Math.abs(hp) * 0.16) * 255, 130, 250);
    rough[i] = rv;
    rough[i + 1] = rv;
    rough[i + 2] = rv;
  }
  return { bc, rough, height, tooth };
}

/**
 * Physically soaks an RGBA ink overlay into photographic paper:
 * - Paper micro-tooth & fold ridges break up dry pigment/charcoal naturally
 * - True optical multiply + slight iron-gall pigment tinting (never pasted digital stickers)
 * - Heavy ink/stains subtly lower local roughness (dried ink sheen)
 */
async function soakInkIntoPaper(bc, rough, tooth, overlayPng, W, H, opts = {}) {
  const {
    toothBreak = 0.28, // higher for charcoal/graphite (0.55), lower for wet dip-pen ink (0.24)
    grainSeed = 404,
    inkRoughDrop = 0.08,
    strength = 1.0,
  } = opts;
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
      // Organic paper-tooth + micro-absorption variation
      const g = fbm(nGrain, u * 48, v * 48, 2);
      const fiberMask = 1 - toothBreak * (1 - t * 0.72 - g * 0.28);
      // Slight ink skip along bright cracked paper fold crests (t > 0.78)
      const crackSkip = t > 0.76 ? Math.min(0.42, (t - 0.76) * 1.9) : 0;
      const a = Math.max(0, Math.min(0.96, a0 * fiberMask * (1 - crackSkip)));

      const i = p * 3;
      const pr = bc[i];
      const pg = bc[i + 1];
      const pb = bc[i + 2];
      const ir = ov[o4];
      const ig = ov[o4 + 1];
      const ib = ov[o4 + 2];

      // Multiply + slight opaque pigment body so sepia/crimson ink keeps authentic chroma in dark stains
      const mr = (pr * ir) / 255;
      const mg = (pg * ig) / 255;
      const mb = (pb * ib) / 255;
      const targetR = mr * 0.88 + ir * 0.12;
      const targetG = mg * 0.88 + ig * 0.12;
      const targetB = mb * 0.88 + ib * 0.12;

      bc[i] = clamp(pr * (1 - a) + targetR * a);
      bc[i + 1] = clamp(pg * (1 - a) + targetG * a);
      bc[i + 2] = clamp(pb * (1 - a) + targetB * a);

      if (inkRoughDrop > 0 && a > 0.25) {
        const drop = Math.round(a * inkRoughDrop * 255);
        rough[i] = clamp(rough[i] - drop, 120, 250);
        rough[i + 1] = rough[i];
        rough[i + 2] = rough[i];
      }
    }
  }
}

/** Renders an HTML overlay with transparent background via Chrome so Khmer shaping is authentic. */
function renderHtmlOverlay(name, W, H, bodyHtml, extraCss = "") {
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

async function savePbrRaw(prefix, W, H, bcBuf, height, roughBuf, normalStrength = 2.1) {
  await sharp(bcBuf, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 92 })
    .toFile(path.join(OUT, `${prefix}_bc.webp`));
  const norm = heightToNormal(height, W, H, normalStrength);
  await sharp(norm, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 88 })
    .toFile(path.join(OUT, `${prefix}_n.webp`));
  await sharp(roughBuf, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT, `${prefix}_r.webp`));
  console.log(`Built ${prefix}_{bc,n,r}.webp (${W}x${H})`);
}

/** 1. 1920 Kampong Speu Tailor's Alteration Slip (Real Archival Paper + Copperplate Dip-Pen Ink) */
async function buildTailorSlip() {
  const W = 1024;
  const H = 1024;
  const { bc, rough, height, tooth } = await loadPhotoPaper(
    path.join(PAPER_DIR, "blank_tailor_slip.jpg"),
    W,
    H,
    { baseRough: 0.9, roughAmp: 0.08, exposure: 0.94, warmShift: 4, reliefScale: 0.9 },
  );

  // Authentic 1920 French-Indochina tailor billhead — zero boxy CSS frames, worn letterpress,
  // copperplate dip-pen handwriting (Snell Roundhand), solid-ink Khmer MN script, distressed oval
  // rubber stamp, and aggressive iron-gall fountain-pen censorship over her name past ច.
  const overlay = renderHtmlOverlay(
    "tailor_slip",
    W,
    H,
    `<svg class="defs" width="0" height="0" style="position:absolute">
      <defs>
        <filter id="pressWear" x="-4%" y="-4%" width="108%" height="108%">
          <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="14" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.25" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
        <filter id="nibFlow" x="-4%" y="-4%" width="108%" height="108%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" seed="27" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
        <filter id="stampDry" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="4" seed="52" result="noise"/>
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.1 1.68" result="mask"/>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.4" result="disp"/>
          <feComposite in="disp" in2="mask" operator="in"/>
        </filter>
      </defs>
    </svg>
    <div class="sheet">
      <!-- Subtle weathered 1920 letterpress invoice billhead (open top, no synthetic box card!) -->
      <div class="billhead">
        <div class="ornament">
          <svg viewBox="0 0 760 22" width="760" height="22">
            <line x1="10" y1="11" x2="338" y2="11" stroke="#3c2a1b" stroke-width="1.3" opacity=".62"/>
            <line x1="28" y1="15" x2="328" y2="15" stroke="#3c2a1b" stroke-width="0.6" opacity=".45"/>
            <path d="M352 11 L380 4 L408 11 L380 18 Z" fill="none" stroke="#3c2a1b" stroke-width="1.2" opacity=".68"/>
            <circle cx="380" cy="11" r="2.2" fill="#3c2a1b" opacity=".68"/>
            <line x1="422" y1="11" x2="750" y2="11" stroke="#3c2a1b" stroke-width="1.3" opacity=".62"/>
            <line x1="432" y1="15" x2="732" y2="15" stroke="#3c2a1b" stroke-width="0.6" opacity=".45"/>
          </svg>
        </div>
        <div class="title-fr">ATELIER DE COUTURE · KAMPONG SPEU</div>
        <div class="title-km">ហាងកាត់ដេរ · កំពង់ស្ពឺ</div>
        <div class="sub-fr">Soieries, Reprises &amp; Retouches · Route de Phnom Penh</div>
        <div class="meta">
          <span><em class="mlbl">Reçu N°</em> <b class="hand-sm">114</b></span>
          <span><em class="mlbl">Date :</em> <b class="hand-sm">14 Août 1920</b></span>
        </div>
      </div>

      <div class="form">
        <div class="field">
          <span class="lbl">Pièce :</span>
          <span class="dots"></span>
          <span class="ink-hand f1">Robe de soie blanche (soie ancienne)</span>
        </div>
        <div class="field">
          <span class="lbl">Travail :</span>
          <span class="dots"></span>
          <span class="ink-hand f2">Reprise épaules &amp; taille — très menue</span>
        </div>
        <div class="field">
          <span class="lbl">Mesures :</span>
          <span class="dots"></span>
          <span class="ink-hand f3">Épaules 33 cm · Taille 56 cm · Ourlet −11 cm</span>
        </div>
        <div class="field">
          <span class="lbl">Somme :</span>
          <span class="dots"></span>
          <span class="ink-hand f4">1 $ 20 — réglé en espèces</span>
        </div>

        <!-- Handwritten Khmer tailor's margin remark in solid traditional calligraphy -->
        <div class="km-hand">កាត់តម្រូវអាវសូត្រស — សម្រាប់អ្នកបម្រើតូច</div>
      </div>

      <!-- Lower section: distressed vintage French-Indochina oval rubber stamp + scratched-out ច -->
      <div class="foot">
        <div class="stamp-wrap">
          <svg viewBox="0 0 280 185" width="270" height="178" filter="url(#stampDry)">
            <g transform="rotate(-11 140 92)" fill="none" stroke="#7d231a">
              <ellipse cx="140" cy="92" rx="122" ry="68" stroke-width="4.2" opacity=".78"/>
              <ellipse cx="140" cy="92" rx="112" ry="59" stroke-width="1.6" opacity=".68"/>
              <line x1="36" y1="71" x2="244" y2="71" stroke-width="1.4" opacity=".62"/>
              <line x1="36" y1="113" x2="244" y2="113" stroke-width="1.4" opacity=".62"/>
              <text x="140" y="61" text-anchor="middle" fill="#7d231a" font-family="Baskerville, Georgia, serif" font-size="13.5" font-weight="700" letter-spacing="1.5" opacity=".82">ATELIER · KAMPONG SPEU</text>
              <text x="140" y="102" text-anchor="middle" fill="#7d231a" font-family="Baskerville, Georgia, serif" font-size="30" font-weight="700" letter-spacing="5" opacity=".86">PAYÉ</text>
              <text x="140" y="135" text-anchor="middle" fill="#7d231a" font-family="Baskerville, Georgia, serif" font-size="16.5" font-weight="700" letter-spacing="2.8" opacity=".78">AOÛT 1920</text>
            </g>
          </svg>
        </div>

        <div class="pour-block">
          <div class="pour-lbl">Livré pour :</div>
          <div class="name-line">
            <span class="initial-ch">ច</span>
            <svg class="scratch-svg" viewBox="0 0 260 92" width="250" height="88">
              <defs>
                <filter id="nibScr"><feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves="3" seed="9"/><feDisplacementMap in="SourceGraphic" scale="2.8"/></filter>
              </defs>
              <g filter="url(#nibScr)" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <!-- Dense rapid back-and-forth fountain-pen nib scrubbing + soaked iron-gall ink bleed -->
                <path d="M6 49 C38 44, 88 53, 146 46 C178 43, 206 49, 226 45" stroke="#26180f" stroke-width="14" opacity=".46"/>
                <path d="M8 52 C48 47, 102 52, 168 45 C192 43, 214 48, 230 46" stroke="#21140c" stroke-width="9" opacity=".68"/>
                <path d="M4 51 L214 44 L10 55 L224 47 L6 46 L218 52 L14 54 L228 43 L18 48 L206 51" stroke="#1c110a" stroke-width="3.6" opacity=".88"/>
                <path d="M12 45 C24 56, 36 42, 48 54 C60 43, 74 55, 88 43 C102 54, 118 42, 134 54 C148 43, 164 53, 180 43 C194 52, 208 44, 222 50" stroke="#180e08" stroke-width="2.9" opacity=".84"/>
                <path d="M2 53 C52 46, 126 51, 232 45" stroke="#2c1b10" stroke-width="1.8" opacity=".76"/>
                <!-- Subtle soaked nib ink blot & flecks -->
                <ellipse cx="78" cy="49" rx="18" ry="8" transform="rotate(-5 78 49)" fill="#1f130b" opacity=".52"/>
                <ellipse cx="152" cy="48" rx="15" ry="6.5" transform="rotate(4 152 48)" fill="#1f130b" opacity=".44"/>
                <circle cx="116" cy="64" r="1.9" fill="#23160e" opacity=".62"/>
                <circle cx="184" cy="34" r="1.5" fill="#23160e" opacity=".55"/>
              </g>
            </svg>
          </div>
          <div class="sig-line"></div>
        </div>
      </div>
    </div>`,
    `
      .sheet{width:1024px;height:1024px;padding:118px 94px 86px 104px;position:relative;color:#2b1d13}
      .billhead{text-align:center;filter:url(#pressWear);padding-left:28px}
      .ornament{margin-bottom:10px}
      .title-fr{font-family:"Baskerville","Hoefler Text",Georgia,serif;font-size:29px;letter-spacing:3.6px;font-weight:700;color:#2e1f14;opacity:.88}
      .title-km{font-family:"Khmer MN","Chenla",serif;font-size:31px;font-weight:700;margin-top:8px;color:#342216;opacity:.88;letter-spacing:.6px}
      .sub-fr{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:18px;letter-spacing:1.2px;color:#4f3a28;margin-top:6px;opacity:.78}
      .meta{display:flex;justify-content:space-between;align-items:baseline;margin:28px 18px 0 8px;padding-bottom:12px;border-bottom:1.2px solid rgba(64,45,28,.45)}
      .mlbl{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:20px;color:#4d3826;font-weight:400}
      .hand-sm{font-family:"Snell Roundhand","Apple Chancery","Baskerville",cursive;font-size:31px;font-weight:600;color:#271a11;margin-left:8px;filter:url(#nibFlow)}
      .form{margin-top:34px;padding:0 14px 0 6px}
      .field{position:relative;height:78px;display:flex;align-items:flex-end;padding-bottom:10px}
      .lbl{font-family:"Baskerville",Georgia,serif;font-size:21px;color:#4a3524;letter-spacing:.6px;z-index:2;padding-right:12px;filter:url(#pressWear);opacity:.84}
      .dots{flex:1;border-bottom:1.4px dotted rgba(68,48,30,.5);margin-bottom:5px}
      .ink-hand{position:absolute;left:112px;bottom:14px;font-family:"Snell Roundhand","Apple Chancery",cursive;font-size:37px;font-weight:600;color:#271910;white-space:nowrap;filter:url(#nibFlow);opacity:.9}
      .f1{transform:rotate(-.65deg);left:108px}
      .f2{transform:rotate(-.3deg);left:118px;font-size:36px}
      .f3{transform:rotate(-.85deg);left:122px;font-size:33px}
      .f4{transform:rotate(-.4deg);left:116px;font-size:34px;color:#322116}
      .km-hand{margin-top:30px;padding-left:22px;font-family:"Khmer MN","Chenla",serif;font-size:33px;line-height:1.6;color:#291b12;transform:rotate(-.8deg);filter:url(#nibFlow);opacity:.88;letter-spacing:.3px}
      .foot{position:absolute;left:92px;right:86px;bottom:56px;display:flex;justify-content:space-between;align-items:flex-end}
      .stamp-wrap{margin-bottom:-12px}
      .pour-block{width:330px;padding-bottom:16px}
      .pour-lbl{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:21px;color:#4c3624;margin-bottom:2px;filter:url(#pressWear)}
      .name-line{position:relative;height:90px;display:flex;align-items:center}
      .initial-ch{font-family:"Khmer MN","Chenla",serif;font-size:74px;font-weight:700;line-height:1;color:#2c1810;transform:rotate(-5deg);filter:url(#nibFlow);margin-left:14px;z-index:2;opacity:.92}
      .scratch-svg{position:absolute;left:56px;top:4px;z-index:3}
      .sig-line{height:1px;border-bottom:1.3px dotted rgba(64,45,28,.5);margin-top:-12px}
    `,
  );
  await soakInkIntoPaper(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.24,
    grainSeed: 19201,
    inkRoughDrop: 0.08,
  });
  await savePbrRaw("chanthou_tailor_slip", W, H, bc, height, rough, 2.0);
}

/** 2. Damp Raw-Ivory Khmer Silk Sash with Twill Weave, Mud/Rust Hem, and Solid Embroidered ច */
async function buildSilkSash() {
  const W = 1024;
  const H = 1024;
  const n1 = makeNoise2D(2026, 32);
  const n2 = makeNoise2D(7183, 64);
  const n3 = makeNoise2D(9921, 128);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      const twill = Math.sin((x + y) * 0.72) * 0.5 + 0.5;
      const warp = Math.sin(x * 1.15) * 0.5 + 0.5;
      const weft = Math.sin(y * 1.15) * 0.5 + 0.5;
      const slub = fbm(n3, u * 90, v * 8, 2);
      const drape = fbm(n1, u * 7, v * 7, 4);
      const dampNoise = fbm(n2, u * 14, v * 14, 4);

      const mudBand = Math.max(0, Math.min(1, (v - 0.62 + (dampNoise - 0.5) * 0.24) / 0.34));
      const stainD = Math.hypot((u - 0.72) * 1.4, (v - 0.76) * 1.1);
      const rustStain = Math.max(0, 1 - stainD / (0.18 + dampNoise * 0.08)) * 0.72;
      const borderStripe =
        Math.exp(-Math.pow((v - 0.11) / 0.008, 2)) +
        Math.exp(-Math.pow((v - 0.145) / 0.004, 2)) +
        Math.exp(-Math.pow((v - 0.89) / 0.008, 2));

      const weaveLuma = 0.94 + (twill - 0.5) * 0.06 + (slub - 0.5) * 0.05 + (drape - 0.5) * 0.08;
      let r = 214 * weaveLuma;
      let g = 204 * weaveLuma;
      let b = 180 * weaveLuma;

      const sb = Math.min(1, borderStripe * 0.55);
      r = r * (1 - sb) + 158 * sb;
      g = g * (1 - sb) + 124 * sb;
      b = b * (1 - sb) + 76 * sb;

      r = r * (1 - mudBand * 0.42) + 64 * (mudBand * 0.42);
      g = g * (1 - mudBand * 0.46) + 56 * (mudBand * 0.46);
      b = b * (1 - mudBand * 0.5) + 46 * (mudBand * 0.5);

      r = r * (1 - rustStain * 0.52) + 86 * (rustStain * 0.52);
      g = g * (1 - rustStain * 0.68) + 34 * (rustStain * 0.68);
      b = b * (1 - rustStain * 0.72) + 28 * (rustStain * 0.72);

      const p = y * W + x;
      const idx = p * 3;
      bc[idx] = clamp(r);
      bc[idx + 1] = clamp(g);
      bc[idx + 2] = clamp(b);

      const rVal = clamp((0.58 - mudBand * 0.24 + (warp - 0.5) * 0.06) * 255);
      rough[idx] = rVal;
      rough[idx + 1] = rVal;
      rough[idx + 2] = rVal;

      height[p] = twill * 0.16 + warp * 0.08 + weft * 0.08 + drape * 0.36 + slub * 0.1;
      tooth[p] = twill * 0.6 + slub * 0.4;
    }
  }

  // Hand-embroidered solid dark-crimson silk-thread Khmer initial ច (NO hollow outline font!)
  const overlay = renderHtmlOverlay(
    "silk_sash",
    W,
    H,
    `<svg width="0" height="0" style="position:absolute"><defs>
      <filter id="thread"><feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves="3" seed="3"/><feDisplacementMap in="SourceGraphic" scale="1.5"/></filter>
    </defs></svg><div class="wrap"><div class="stitch">ច</div></div>`,
    `
      .wrap{width:1024px;height:1024px;position:relative}
      .stitch{position:absolute;left:215px;top:240px;font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:132px;color:rgba(116,30,24,.84);transform:rotate(-8deg);filter:url(#thread);text-shadow:0 2px 1px rgba(42,10,8,.35)}
    `,
  );
  await soakInkIntoPaper(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.22,
    grainSeed: 20261,
    inkRoughDrop: 0.02,
  });
  await savePbrRaw("chanthou_silk_sash", W, H, bc, height, rough, 2.2);
}

/** 3. 1919–1920 Kampong Speu Household Account Book (Real Photographed Stitched Ledger Spread!) */
async function buildTallyLedger() {
  const W = 1024;
  const H = 1024;
  const { bc, rough, height, tooth } = await loadPhotoPaper(
    path.join(PAPER_DIR, "blank_tally_ledger.jpg"),
    W,
    H,
    { baseRough: 0.9, roughAmp: 0.08, exposure: 0.93, warmShift: 3, reliefScale: 0.92 },
  );

  // Align every single handwritten row cleanly to the REAL photographed ruled lines in
  // `blank_tally_ledger.jpg` (measured: double red header at y=111, blue lines at y=150 + k*31.2,
  // left date columns x=14..89, main column x=96..408, quantity column x=416..488, spine x=505).
  const rows = [
    { y: 150, dt: "1919", mo: "០៤", desc: "Riz blanc (grenier)", qty: "14 pic." },
    { y: 181, dt: "1919", mo: "០៦", desc: "Sel & prahok (jarres)", qty: "3 jar." },
    { y: 212, dt: "1919", mo: "០៩", desc: "Soie brute (métier)", qty: "6 pcs" },
    { y: 244, dt: "1919", mo: "១១", desc: "Offrande · Pagode", qty: "2 $ 00" },
    { y: 275, dt: "1920", mo: "០១", desc: "Bois de chauffe", qty: "4 char." },
    { y: 306, dt: "1920", mo: "០៣", desc: "Huile de lampe", qty: "8 lit." },
    { y: 337, dt: "1920", mo: "០៥", desc: "Coton blanc · fil", qty: "1 $ 40" },
    { y: 368, dt: "1920", mo: "០៦", desc: "Cierges & encens", qty: "4 bot." },
    { y: 399, dt: "1920", mo: "០៨", desc: "Tailleur (soie blanche)", qty: "1 $ 20" },
    { y: 462, dt: "1920", mo: "០៨", struck: true, qty: "partie" },
    { y: 524, dt: "1920", mo: "០៩", desc: "Autel · 3 baguettes", qty: "—" },
    { y: 555, dt: "1920", mo: "១០", desc: "Riz (nouvelle récolte)", qty: "11 pic." },
    { y: 586, dt: "1920", mo: "១២", desc: "Huile de lampe", qty: "6 lit." },
    { y: 617, dt: "1921", mo: "០២", desc: "Aumône des bonzes", qty: "1 $ 50" },
  ];

  const rowsHtml = rows
    .map((r, idx) => {
      const tilt = ((idx % 3) - 1) * 0.25;
      if (r.struck) {
        return `<div class="lrow struck" style="top:${r.y - 26}px">
          <span class="c-yr">${r.dt}</span>
          <span class="c-mo">${r.mo}</span>
          <span class="c-desc victim">
            <span class="v-ch">ច</span>
            <svg class="v-blot" viewBox="0 0 225 46" width="215" height="44">
              <g filter="url(#nibFlow)" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 24 C42 20, 96 27, 156 21 C184 19, 204 24, 214 22" stroke="#25160e" stroke-width="11" opacity=".48"/>
                <path d="M8 25 L204 20 L10 28 L212 22 L6 21 L208 26 L14 27 L214 19" stroke="#1c110a" stroke-width="3.2" opacity=".9"/>
                <path d="M10 21 C22 29, 34 18, 48 28 C62 19, 76 28, 92 19 C108 28, 124 19, 140 27 C156 19, 172 27, 190 20 C200 25, 208 21, 214 23" stroke="#180e08" stroke-width="2.5" opacity=".84"/>
                <ellipse cx="86" cy="24" rx="16" ry="6.5" transform="rotate(-6 86 24)" fill="#1b110a" opacity=".52"/>
                <circle cx="144" cy="34" r="1.8" fill="#1e120b" opacity=".62"/>
                <circle cx="164" cy="12" r="1.4" fill="#1e120b" opacity=".54"/>
              </g>
            </svg>
          </span>
          <span class="c-qty gone">${r.qty}</span>
        </div>`;
      }
      return `<div class="lrow" style="top:${r.y - 24}px;transform:rotate(${tilt}deg)">
        <span class="c-yr">${r.dt}</span>
        <span class="c-mo">${r.mo}</span>
        <span class="c-desc">${r.desc}</span>
        <span class="c-qty">${r.qty}</span>
      </div>`;
    })
    .join("");

  const overlay = renderHtmlOverlay(
    "tally_ledger",
    W,
    H,
    `<svg width="0" height="0" style="position:absolute">
      <defs>
        <filter id="nibFlow" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.075" numOctaves="3" seed="31"/>
          <feDisplacementMap in="SourceGraphic" scale="1.45"/>
        </filter>
        <filter id="graphite" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves="3" seed="71" result="g"/>
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 1.52" result="m"/>
          <feDisplacementMap in="SourceGraphic" in2="g" scale="1.35" result="d"/>
          <feComposite in="d" in2="m" operator="in"/>
        </filter>
      </defs>
    </svg>
    <div class="spread">
      <!-- LEFT PAGE: Head titles above photographed double-red rule + aligned handwritten entries -->
      <div class="left-head">
        <div class="hd-fr">LIVRE DE MAISON · 1919–1921</div>
        <div class="hd-km">បញ្ជីផ្ទះ · ខេត្តកំពង់ស្ពឺ</div>
      </div>
      ${rowsHtml}

      <!-- Subtle handwritten subtotal & quill blotch lower-left -->
      <div class="subtotal">Total vérifié — M.</div>

      <!-- RIGHT PAGE: Yay Mey's personal iron-gall handwriting + shaky graphite 01:12 margin note -->
      <div class="right-page">
        <div class="r-hd">Notes particulières · 1920</div>
        <div class="r-rule"></div>

        <div class="r-fr">
          Ne plus ouvrir le coffre du grenier.<br/>
          Le mannequin garde encore<br/>
          la coupe et les épingles de 1920.
        </div>

        <div class="r-km">
          កុំនិយាយឈ្មោះគេទៀត —<br/>
          ប្រាប់ក្មេងថាគេត្រឡប់ទៅស្រុកវិញហើយ។
        </div>

        <div class="pencil-note">
          <div class="p-line">Horloge du salon — <span class="p-time">01:12</span></div>
          <div class="p-sub">quand le puits s’est tu.</div>
        </div>

        <!-- Organic feathered resting fountain-pen ink spatter -->
        <svg class="ink-drop" viewBox="0 0 90 90" width="84" height="84" filter="url(#nibFlow)">
          <path d="M36 30 C44 26, 52 31, 51 39 C50 47, 41 51, 34 48 C27 45, 25 36, 30 32 C32 30, 34 31, 36 30 Z" fill="#271910" opacity=".48"/>
          <path d="M39 34 C44 33, 47 37, 45 41 C43 45, 37 45, 35 41 C33 38, 35 35, 39 34 Z" fill="#1f130c" opacity=".64"/>
          <circle cx="57" cy="27" r="2.1" fill="#23160e" opacity=".52"/>
          <circle cx="62" cy="48" r="1.4" fill="#23160e" opacity=".45"/>
          <circle cx="24" cy="52" r="1.6" fill="#23160e" opacity=".42"/>
        </svg>
      </div>
    </div>`,
    `
      .spread{width:1024px;height:1024px;position:relative;color:#281a11}
      .left-head{position:absolute;left:22px;top:36px;width:468px;text-align:center;filter:url(#nibFlow)}
      .hd-fr{font-family:"Baskerville",Georgia,serif;font-size:19px;font-weight:700;letter-spacing:2.4px;color:#2f1f14;opacity:.88}
      .hd-km{font-family:"Khmer MN","Chenla",serif;font-size:21px;font-weight:700;color:#3a2719;margin-top:4px;opacity:.86}
      .lrow{position:absolute;left:0;width:494px;height:28px;filter:url(#nibFlow)}
      .c-yr{position:absolute;left:12px;width:44px;font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:16px;color:#3c2a1c;top:5px}
      .c-mo{position:absolute;left:62px;width:26px;text-align:center;font-family:"Khmer MN",serif;font-size:15px;color:#3c2a1c;top:3px}
      .c-desc{position:absolute;left:98px;width:310px;font-family:"Snell Roundhand","Apple Chancery",cursive;font-size:25px;font-weight:600;color:#26180f;white-space:nowrap;top:-1px;opacity:.92}
      .c-qty{position:absolute;left:419px;width:68px;font-family:"Snell Roundhand","Baskerville",cursive;font-size:21px;font-weight:600;color:#312015;white-space:nowrap;top:2px;opacity:.88}
      .struck .c-yr,.struck .c-mo{color:#351912}
      .victim{display:flex;align-items:center;top:-6px !important}
      .v-ch{font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:34px;color:#2e150e;line-height:1;z-index:2;transform:rotate(-4deg)}
      .v-blot{position:absolute;left:22px;top:-4px;z-index:3}
      .gone{color:#5e1d16 !important;text-decoration:line-through;font-style:italic;font-family:"Baskerville",Georgia,serif !important;font-size:18px !important;top:6px !important}
      .subtotal{position:absolute;left:272px;top:676px;font-family:"Snell Roundhand",cursive;font-size:24px;color:#3d2b1d;opacity:.76;transform:rotate(-1.2deg);filter:url(#nibFlow)}
      .right-page{position:absolute;left:546px;top:76px;width:434px;height:880px}
      .r-hd{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:22px;letter-spacing:1.2px;color:#3b281a;filter:url(#nibFlow);opacity:.85}
      .r-rule{width:290px;height:1.5px;background:linear-gradient(90deg,rgba(60,40,24,.55),rgba(60,40,24,0));margin:8px 0 42px}
      .r-fr{font-family:"Snell Roundhand","Apple Chancery",cursive;font-size:29px;font-weight:600;line-height:1.58;color:#261810;transform:rotate(-.8deg);filter:url(#nibFlow);opacity:.9}
      .r-km{margin-top:52px;font-family:"Khmer MN","Chenla",serif;font-size:27px;line-height:1.85;color:#2a1b12;transform:rotate(-.5deg);filter:url(#nibFlow);opacity:.88}
      .pencil-note{margin-top:96px;margin-left:22px;padding-left:18px;border-left:2px solid rgba(72,62,52,.45);transform:rotate(-1.6deg);filter:url(#graphite);color:#423930;opacity:.86}
      .p-line{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:25px;letter-spacing:.6px}
      .p-time{font-style:normal;font-weight:700;font-size:36px;letter-spacing:3px;margin-left:4px;color:#332b23}
      .p-sub{font-family:"Snell Roundhand","Baskerville",cursive;font-size:27px;margin-top:6px;color:#4a4036}
      .ink-drop{position:absolute;right:24px;bottom:52px}
    `,
  );
  await soakInkIntoPaper(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.22,
    grainSeed: 19202,
    inkRoughDrop: 0.07,
  });
  await savePbrRaw("chanthou_tally_ledger", W, H, bc, height, rough, 2.0);
}

/** 4. Antique Oxblood Khmer Lacquerware (`ម្រ័ក្សណ៍ខ្មែរ`) with Gold Lotus & Crackled Sheen */
async function buildLacquerBox() {
  const W = 1024;
  const H = 1024;
  const n1 = makeNoise2D(3301, 24);
  const n2 = makeNoise2D(6602, 72);
  const n3 = makeNoise2D(9903, 140);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      const wood = fbm(n1, u * 18, v * 4, 4);
      const grain = fbm(n3, u * 70, v * 14, 2);
      const crackA = Math.abs(fbm(n2, u * 22, v * 22, 3) - 0.5);
      const crackB = Math.abs(fbm(n3, u * 48, v * 48, 2) - 0.5);
      const crack = (crackA < 0.011 ? 1 : 0) * 0.55 + (crackB < 0.008 ? 1 : 0) * 0.35;
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const edgeWear = Math.max(0, 1 - edge / 0.055);
      const patina = fbm(n1, u * 5 + 3, v * 5 + 7, 3);

      const shade = 0.72 + wood * 0.24 + (grain - 0.5) * 0.08 - patina * 0.16;
      const r = 68 * shade - edgeWear * 28 - crack * 26;
      const g = 19 * shade - edgeWear * 5 - crack * 10;
      const b = 15 * shade - edgeWear * 4 - crack * 8;

      const idx = (y * W + x) * 3;
      bc[idx] = clamp(r);
      bc[idx + 1] = clamp(g);
      bc[idx + 2] = clamp(b);

      const rVal = clamp((0.32 + crack * 0.38 + edgeWear * 0.4 + patina * 0.14) * 255);
      rough[idx] = rVal;
      rough[idx + 1] = rVal;
      rough[idx + 2] = rVal;

      height[y * W + x] = wood * 0.14 + grain * 0.08 - crack * 0.45 - edgeWear * 0.16;
    }
  }

  const petals = Array.from({ length: 16 }, (_, k) => {
    const a = (k * 360) / 16;
    return `<path d="M512 318 C528 358, 536 402, 512 438 C488 402, 496 358, 512 318 Z" transform="rotate(${a} 512 512)"/>`;
  }).join("");
  const innerPetals = Array.from({ length: 8 }, (_, k) => {
    const a = (k * 360) / 8 + 22.5;
    return `<path d="M512 390 C524 418, 526 446, 512 468 C498 446, 500 418, 512 390 Z" transform="rotate(${a} 512 512)"/>`;
  }).join("");
  const corners = [
    "translate(0,0)",
    "translate(1024,0) scale(-1,1)",
    "translate(0,1024) scale(1,-1)",
    "translate(1024,1024) scale(-1,-1)",
  ]
    .map(
      (tr) =>
        `<g transform="${tr}"><path d="M118 228 C118 158, 158 118, 228 118 M132 198 C138 154, 154 138, 198 132 M118 118 L156 156" stroke-width="4.5"/><circle cx="164" cy="164" r="5" fill="#c79e4e"/></g>`,
    )
    .join("");
  const goldSvg = renderHtmlOverlay(
    "lacquer_gold",
    W,
    H,
    `<svg viewBox="0 0 1024 1024" width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="wear"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" seed="21" result="n"/>
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.9 1.65" result="m"/>
          <feComposite in="SourceGraphic" in2="m" operator="in"/>
        </filter>
      </defs>
      <g filter="url(#wear)" stroke="#caa04e" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".82">
        <rect x="78" y="78" width="868" height="868" stroke-width="9"/>
        <rect x="98" y="98" width="828" height="828" stroke-width="3.5"/>
        <rect x="114" y="114" width="796" height="796" stroke-width="2" stroke-dasharray="14 8"/>
        ${corners}
        <circle cx="512" cy="512" r="206" stroke-width="4.5"/>
        <circle cx="512" cy="512" r="194" stroke-width="2" stroke-dasharray="8 6"/>
        <g stroke-width="3.2" fill="rgba(196,154,72,.14)">${petals}</g>
        <g stroke-width="3.2" fill="rgba(196,154,72,.22)">${innerPetals}</g>
        <circle cx="512" cy="512" r="58" stroke-width="3.5" fill="rgba(196,154,72,.16)"/>
        <circle cx="512" cy="512" r="24" stroke-width="2.5"/>
      </g>
    </svg>`,
  );
  await sharp(bc, { raw: { width: W, height: H, channels: 3 } })
    .composite([{ input: goldSvg, blend: "over" }])
    .webp({ quality: 90 })
    .toFile(path.join(OUT, "chanthou_lacquer_box_bc.webp"));
  const norm = heightToNormal(height, W, H, 2.2);
  await sharp(norm, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 88 })
    .toFile(path.join(OUT, "chanthou_lacquer_box_n.webp"));
  await sharp(rough, { raw: { width: W, height: H, channels: 3 } })
    .webp({ quality: 86 })
    .toFile(path.join(OUT, "chanthou_lacquer_box_r.webp"));
  console.log(`Built chanthou_lacquer_box_{bc,n,r}.webp (${W}x${H})`);
}

/** 5. Real-Photographic Woven Raw-Linen Dressmaker Hang-Tag + Oxidized Brass Eyelet (Poly Haven CC0) */
async function buildAtticTag() {
  const W = 512;
  const H = 768;
  // Blend real Poly Haven CC0 `rough_linen` + `hessian_230` photography for genuine woven cloth!
  const linenBc = await sharp(path.join(MAT_DIR, "rough_linen/rough_linen_BC.jpg"))
    .resize(W, H, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const hessBc = await sharp(path.join(MAT_DIR, "hessian_230/hessian_230_BC.jpg"))
    .resize(W, H, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const linenOrm = await sharp(path.join(MAT_DIR, "rough_linen/rough_linen_ORM.jpg"))
    .resize(W, H, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer();
  const rustBc = await sharp(path.join(MAT_DIR, "rusty_metal/rusty_metal_BC.jpg"))
    .resize(W, H, { fit: "cover" })
    .removeAlpha()
    .raw()
    .toBuffer();

  const n1 = makeNoise2D(5150, 28);
  const bc = Buffer.alloc(W * H * 3);
  const rough = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);

  const eyeX = W * 0.5;
  const eyeY = H * 0.115;

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const p = y * W + x;
      const i = p * 3;
      const dirt = fbm(n1, u * 7, v * 11, 4);
      const edge = Math.min(u, 1 - u, v, 1 - v);
      const edgeWear = Math.max(0, 1 - edge / 0.11) * (0.26 + dirt * 0.14);
      const bottomDamp = Math.max(0, (v - 0.68 + (dirt - 0.5) * 0.2) / 0.34) * 0.19;
      // Soft horizontal handling crease across lower-middle tag
      const crease = Math.exp(-Math.pow((v - 0.57 + (dirt - 0.5) * 0.015) / 0.008, 2)) * 0.11;
      const shade = 0.96 - edgeWear - bottomDamp - crease + (dirt - 0.5) * 0.14;

      // Natural warm unbleached hemp-linen tint over real woven fabric scan
      const lr = linenBc[i] * 0.62 + hessBc[i] * 0.38;
      const lg = linenBc[i + 1] * 0.62 + hessBc[i + 1] * 0.38;
      const lb = linenBc[i + 2] * 0.62 + hessBc[i + 2] * 0.38;
      let r = clamp(lr * 1.12 * shade + 10);
      let g = clamp(lg * 1.05 * shade + 4);
      let b = clamp(lb * 0.88 * shade - 4);
      let rv = clamp(Math.max(190, linenOrm[i + 1] * 0.85 + 38));
      const weaveLuma = (lr * 0.299 + lg * 0.587 + lb * 0.114) / 255;
      let hVal = weaveLuma * 0.65 - crease * 0.4;
      tooth[p] = weaveLuma;

      // Physically shaded tarnished antique brass grommet + paper reinforcement ring + dark punched hole
      const dEye = Math.hypot(x - eyeX, y - eyeY);
      if (dEye < 54) {
        // Oxidized rust/verdigris halo soaked into linen around grommet
        const halo = Math.exp(-Math.pow(Math.max(0, dEye - 29) / 14, 2)) * 0.38;
        r = clamp(r * (1 - halo * 0.65) + 84 * halo);
        g = clamp(g * (1 - halo * 0.72) + 56 * halo);
        b = clamp(b * (1 - halo * 0.78) + 34 * halo);
      }
      if (dEye < 34 && dEye >= 25) {
        // Stitched linen reinforcement collar
        r = clamp(r * 0.78);
        g = clamp(g * 0.76);
        b = clamp(b * 0.72);
        hVal += 0.22;
      }
      if (dEye < 25 && dEye >= 14) {
        // Real tarnished antique brass grommet with specular bevel & Poly Haven rust patina
        const ang = Math.atan2(y - eyeY, x - eyeX);
        const rimProfile = Math.sin(((dEye - 14) / 11) * Math.PI);
        const light = 0.65 + 0.42 * Math.cos(ang + 2.2) + rimProfile * 0.32;
        const patina = (rustBc[i] / 255) * 0.45 + 0.55;
        r = clamp(128 * light * patina);
        g = clamp(98 * light * patina);
        b = clamp(52 * light * patina);
        rv = clamp(96 + (1 - rimProfile) * 65); // metallic sheen
        hVal += 0.55 * rimProfile;
      } else if (dEye < 14) {
        // Deep punched shadow hole
        const rimDark = dEye / 14;
        r = clamp(18 + rimDark * 12);
        g = clamp(14 + rimDark * 10);
        b = clamp(11 + rimDark * 8);
        rv = 240;
        hVal -= 0.7;
      }

      bc[i] = r;
      bc[i + 1] = g;
      bc[i + 2] = b;
      rough[i] = rv;
      rough[i + 1] = rv;
      rough[i + 2] = rv;
      height[p] = hVal;
    }
  }

  // Authentic fabric-marking ink soaked into coarse linen (NO CSS dashed box border, NO hollow ច!)
  const overlay = renderHtmlOverlay(
    "attic_tag",
    W,
    H,
    `<svg width="0" height="0" style="position:absolute"><defs>
      <filter id="linenInk"><feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="3" seed="19"/><feDisplacementMap in="SourceGraphic" scale="1.9"/></filter>
    </defs></svg>
    <div class="tag">
      <div class="yr">1920</div>
      <div class="ch">ច</div>
      <div class="sub">soie blanche · reprise</div>
      <div class="loc">Kampong Speu</div>
      <div class="div"></div>
      <div class="clk">01:12</div>
    </div>`,
    `
      .tag{width:512px;height:768px;padding:172px 44px 58px;display:flex;flex-direction:column;align-items:center;color:#2b1d14;filter:url(#linenInk)}
      .yr{font-family:"Baskerville",Georgia,serif;font-size:40px;letter-spacing:7px;font-weight:700;color:#3d2a1c;opacity:.84}
      .ch{font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:158px;line-height:1.1;color:#611c14;margin:18px 0 8px;transform:rotate(-5deg);opacity:.88}
      .sub{font-family:"Snell Roundhand","Apple Chancery",cursive;font-size:34px;font-weight:600;color:#312116;margin-top:8px;transform:rotate(-1.2deg);opacity:.88}
      .loc{font-family:"Baskerville",Georgia,serif;font-style:italic;font-size:21px;letter-spacing:2px;color:#4a3525;margin-top:10px;opacity:.76}
      .div{width:170px;height:1.5px;background:linear-gradient(90deg,transparent,rgba(56,38,24,.55),transparent);margin:34px 0 26px}
      .clk{font-family:"Baskerville",Georgia,serif;font-size:34px;letter-spacing:5px;color:#36261a;opacity:.8}
    `,
  );
  await soakInkIntoPaper(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.36,
    grainSeed: 51502,
    inkRoughDrop: 0.04,
  });
  await savePbrRaw("chanthou_attic_tag", W, H, bc, height, rough, 2.5);
}

/** 6. Folded Crumpled Mulberry-Paper Charcoal Note on Attic Camphorwood Trunk */
async function buildTrunkNote() {
  const W = 1024;
  const H = 1024;
  const { bc, rough, height, tooth } = await loadPhotoPaper(
    path.join(PAPER_DIR, "blank_trunk_note.jpg"),
    W,
    H,
    { baseRough: 0.94, roughAmp: 0.06, exposure: 0.92, warmShift: 2, reliefScale: 1.05 },
  );

  // Shaky raw charcoal & graphite writing broken heavily by coarse mulberry-paper fibers & creases!
  const overlay = renderHtmlOverlay(
    "trunk_note",
    W,
    H,
    `<svg width="0" height="0" style="position:absolute"><defs>
      <filter id="charcoal" x="-6%" y="-6%" width="112%" height="112%">
        <feTurbulence type="fractalNoise" baseFrequency="0.19" numOctaves="4" seed="83" result="c"/>
        <feColorMatrix in="c" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.9 1.56" result="m"/>
        <feDisplacementMap in="SourceGraphic" in2="c" scale="2.4" result="d"/>
        <feComposite in="d" in2="m" operator="in"/>
      </filter>
    </defs></svg>
    <div class="note">
      <div class="top-mark">ច</div>
      <div class="km">ធូបតែមួយដើមនៅមាត់អណ្ដូង</div>
      <div class="km2">សម្រាប់អ្នកដែលគ្មានបុណ្យសព។</div>
      <svg class="rule-svg" viewBox="0 0 540 16" width="520" height="16">
        <path d="M4 9 C110 5, 240 12, 380 7 C440 6, 495 10, 528 8" stroke="#2c221b" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".62"/>
      </svg>
      <div class="fr l1">Une seule baguette d’encens au bord du puits,</div>
      <div class="fr l2">avec ce qui lui appartient —</div>
      <div class="fr l3">pour apaiser sa colère.</div>
    </div>`,
    `
      .note{width:1024px;height:1024px;padding:128px 86px 104px 96px;display:flex;flex-direction:column;justify-content:center;color:#241c16;filter:url(#charcoal)}
      .top-mark{font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:112px;line-height:1;color:#3d1d15;margin-bottom:28px;transform:rotate(-5.5deg);opacity:.88}
      .km{font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:44px;line-height:1.68;color:#231b15;transform:rotate(-1.2deg);white-space:nowrap;opacity:.9}
      .km2{font-family:"Khmer MN","Chenla",serif;font-weight:700;font-size:42px;line-height:1.68;color:#292019;margin-bottom:32px;transform:rotate(-.6deg);white-space:nowrap;opacity:.86}
      .rule-svg{margin:4px 0 34px}
      .fr{font-family:"Snell Roundhand","Apple Chancery",cursive;font-weight:600;font-size:42px;line-height:1.48;color:#261e18;opacity:.88}
      .l1{transform:rotate(-1.1deg)}
      .l2{transform:rotate(-.5deg);padding-left:14px}
      .l3{transform:rotate(-1.4deg);padding-left:8px}
    `,
  );
  await soakInkIntoPaper(bc, rough, tooth, overlay, W, H, {
    toothBreak: 0.42, // strong powdery charcoal grain breaking over mulberry fibers while staying legible in dim attic light
    grainSeed: 71709,
    inkRoughDrop: 0.02,
    strength: 1.15,
  });
  await savePbrRaw("chanthou_trunk_note", W, H, bc, height, rough, 2.3);
}

const ONLY = process.env.ONLY ?? "";
try {
  if (!ONLY || ONLY === "tailor_slip") await buildTailorSlip();
  if (!ONLY || ONLY === "silk_sash") await buildSilkSash();
  if (!ONLY || ONLY === "tally_ledger") await buildTallyLedger();
  if (!ONLY || ONLY === "lacquer_box") await buildLacquerBox();
  if (!ONLY || ONLY === "attic_tag") await buildAtticTag();
  if (!ONLY || ONLY === "trunk_note") await buildTrunkNote();
} finally {
  rmSync(SCRATCH, { recursive: true, force: true });
}
