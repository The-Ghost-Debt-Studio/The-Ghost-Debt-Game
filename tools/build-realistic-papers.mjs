#!/usr/bin/env node
/**
 * Generates photorealistic aged paper, charcoal drawing, handwritten note,
 * tax receipt/deed, and paper-fiber normal map textures for Episode 1 into
 * `public/assets/ep1/village-brands/`.
 *
 * Strictly zero-cartoon: multi-octave cotton paper fiber noise, damp water
 * stains, fold creases, foxing speckles, burnished dark edges (zero white
 * alpha-fringe artifacts), and hand-shaded graphite/charcoal/fountain-ink work.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  SCRATCH,
  byte,
  clamp01,
  fbm,
  luminance,
  mix,
  noise2,
  normalMap,
  rgb,
} from "./lib/paper.mjs";

const OUT_DIR = path.join(process.cwd(), "public/assets/ep1/village-brands");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Deterministic PRNG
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

// Fast 2D smooth value noise
function makeNoise2D(seed, gridSize) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  return (u, v) => {
    const gx = (((u % 1) + 1) % 1) * gridSize;
    const gy = (((v % 1) + 1) % 1) * gridSize;
    const x0 = Math.floor(gx) % gridSize;
    const y0 = Math.floor(gy) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = gx - Math.floor(gx);
    const fy = gy - Math.floor(gy);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const n00 = grid[y0 * gridSize + x0];
    const n10 = grid[y0 * gridSize + x1];
    const n01 = grid[y1 * gridSize + x0];
    const n11 = grid[y1 * gridSize + x1];
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  };
}

/**
 * Generates an organic aged cotton-rag paper RGBA buffer with:
 * - multi-octave mottled yellowing & monsoon damp stains
 * - fine laid fiber texture & organic speckles / foxing
 * - subtle horizontal/vertical fold creases
 * - darkened, weathered deckled border burnishing (zero white edge fringe!)
 */
function buildAgedPaperBase(size, seed, opts = {}) {
  const {
    baseR = 176,
    baseG = 154,
    baseB = 118,
    edgeDarken = 0.42,
    creases = [], // [{axis: 'x'|'y', pos: 0..1, strength: 0.08}]
    waterRings = [], // [{x, y, r, strength}]
    pinhole = null, // {x, y}
  } = opts;

  const nLow = makeNoise2D(seed + 1, 8);
  const nMid = makeNoise2D(seed + 2, 24);
  const nHi = makeNoise2D(seed + 3, 96);
  const nFibX = makeNoise2D(seed + 4, 160);
  const nFibY = makeNoise2D(seed + 5, 160);
  const rand = mulberry32(seed + 99);

  const buf = Buffer.alloc(size * size * 4);
  const heightMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fbm = nLow(u, v) * 0.55 + nMid(u, v) * 0.3 + nHi(u, v) * 0.15;
      // Laid paper horizontal + vertical cotton fiber micro-grain
      const fib =
        (nFibX(u * 0.4, v * 3.2) - 0.5) * 0.08 +
        (nFibY(u * 3.0, v * 0.45) - 0.5) * 0.06 +
        (rand() - 0.5) * 0.045;

      // Edge weathering & moisture darkening (dark brownish-sepia edge, NEVER bright white)
      const edgeDist = Math.min(u, 1 - u, v, 1 - v);
      const edgeWave = (nMid(u * 1.4, v * 1.4) - 0.5) * 0.04;
      const edgeT = Math.max(0, Math.min(1, (0.14 - (edgeDist + edgeWave)) / 0.14));
      const outerRim = Math.max(0, Math.min(1, (0.022 - edgeDist) / 0.022));

      let shade = 0.86 + (fbm - 0.5) * 0.34 + fib;
      let warmShift = (fbm - 0.45) * 18;
      let hVal = fbm * 0.45 + fib * 1.6;

      // Fold creases
      for (const c of creases) {
        const d = (c.axis === "x" ? u : v) - c.pos;
        const w = c.width ?? 0.012;
        const ad = Math.abs(d);
        if (ad < w * 2.5) {
          const g = Math.exp(-(ad * ad) / (w * w * 0.45));
          const side = d > 0 ? 1 : -1;
          shade -= g * c.strength * (0.7 + 0.3 * side);
          hVal -= g * 0.55;
        }
      }

      // Damp tea/monsoon water rings (warm sepia-brown tea/damp stains, never cold blue)
      for (const wr of waterRings) {
        const dist = Math.hypot(u - wr.x, v - wr.y) + (nMid(u * 2, v * 2) - 0.5) * 0.04;
        if (dist < wr.r * 1.15) {
          const ringEdge = Math.exp(-Math.pow((dist - wr.r * 0.92) / (wr.r * 0.12), 2));
          const inside = dist < wr.r ? (1 - dist / wr.r) * 0.2 : 0;
          shade -= (ringEdge * 0.14 + inside * 0.06) * wr.strength;
          warmShift += (ringEdge * 18 + inside * 8) * wr.strength;
        }
      }

      // Warm sepia edge weathering (natural aged paper deckle, never charcoal-black border)
      shade -= edgeT * edgeT * (edgeDarken * 0.55);
      shade -= outerRim * 0.14;
      warmShift += edgeT * 12;

      // Top nail/pinhole rust stain if pinned to wall
      if (pinhole) {
        const pd = Math.hypot(u - pinhole.x, v - pinhole.y);
        if (pd < 0.032) {
          const rust = Math.exp(-(pd * pd) / (0.015 * 0.015));
          shade -= rust * 0.38;
          warmShift += rust * 24;
        }
        if (pd < 0.007) {
          shade *= 0.22;
        }
      }

      const r = Math.max(24, Math.min(242, Math.round(baseR * shade + warmShift * 0.55)));
      const g = Math.max(19, Math.min(234, Math.round(baseG * shade + warmShift * 0.22)));
      const b = Math.max(14, Math.min(215, Math.round(baseB * shade - warmShift * 0.42)));

      const i = (y * size + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
      heightMap[y * size + x] = hVal;
    }
  }

  // Organic foxing spots (tiny aged iron-oxide brown specks)
  for (let s = 0; s < Math.floor(size * 0.55); s++) {
    const cx = Math.floor(rand() * size);
    const cy = Math.floor(rand() * size);
    const rad = 1 + Math.floor(rand() * (size > 600 ? 4 : 2));
    const dark = 0.74 + rand() * 0.18;
    for (let dy = -rad; dy <= rad; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= size) continue;
      for (let dx = -rad; dx <= rad; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= size) continue;
        const d = Math.hypot(dx, dy) / (rad + 0.5);
        if (d > 1) continue;
        const k = 1 - (1 - dark) * (1 - d);
        const i = (py * size + px) * 4;
        buf[i] = Math.round(buf[i] * k);
        buf[i + 1] = Math.round(buf[i + 1] * (k * 0.96));
        buf[i + 2] = Math.round(buf[i + 2] * (k * 0.9));
      }
    }
  }

  return { buf, heightMap };
}

/**
 * A photographed blank sheet (art-source/textures/ep1/chanthou-papers) as the base to draw on,
 * its middle tone set to `tone`, worn a little darker towards the edges.
 */
async function photographedBase(size, file, { flip = false, flop = false, tone }) {
  let image = sharp(path.join("art-source/textures/ep1/chanthou-papers", file)).resize(size, size);
  if (flip) image = image.flip();
  if (flop) image = image.flop();
  const pixels = await image.removeAlpha().toColourspace("srgb").raw().toBuffer();
  const mean = [0, 0, 0];
  for (let i = 0; i < pixels.length; i++) mean[i % 3] += pixels[i] / (size * size);
  const buf = Buffer.alloc(size * size * 4, 255);
  for (let p = 0; p < size * size; p++) {
    const rim = Math.min(
      p % size,
      size - 1 - (p % size),
      Math.floor(p / size),
      size - 1 - Math.floor(p / size),
    );
    const worn = 1 - 0.3 * Math.exp(-rim / 26);
    for (let c = 0; c < 3; c++)
      buf[p * 4 + c] = Math.min(255, (pixels[p * 3 + c] / mean[c]) * tone[c] * worn);
  }
  return buf;
}

/** Builds a tangent-space normal map from a scalar heightMap. */
function buildNormalMap(heightMap, size, strength = 2.6) {
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heightMap[y * size + xp] - heightMap[y * size + xm]) * strength;
      const dy = (heightMap[yp * size + x] - heightMap[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      out[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Helper to draw multi-stroke sketchy graphite lines (realistic pencil pressure) */
function sketchPath(d, opts = {}) {
  const { stroke = "#231b15", width = 2.4, opacity = 0.75, jitter = 1.6, strokes = 3 } = opts;
  let s = "";
  for (let i = 0; i < strokes; i++) {
    const dx = ((i - 1) * jitter).toFixed(1);
    const dy = (((i % 2) - 0.5) * jitter).toFixed(1);
    const op = (opacity * (0.45 + 0.35 * (i === 1 ? 1 : 0.65))).toFixed(2);
    const w = (width * (0.7 + i * 0.22)).toFixed(1);
    s += `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}" transform="translate(${dx},${dy})"/>`;
  }
  return s;
}

/** Generate hand-drawn cross-hatching lines inside a region */
function hatchLines(cx, cy, rx, ry, count, angleDeg, seed, stroke = "#2a2018", opacity = 0.28) {
  const rand = mulberry32(seed);
  const rad = (angleDeg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  let out = "";
  for (let i = 0; i < count; i++) {
    const t = (i / Math.max(1, count - 1)) * 2 - 1;
    const span = Math.sqrt(Math.max(0, 1 - t * t));
    if (span < 0.15) continue;
    const x1 = cx + (-span * rx * ca - t * ry * sa) + (rand() - 0.5) * 3;
    const y1 = cy + (-span * rx * sa + t * ry * ca) + (rand() - 0.5) * 3;
    const x2 = cx + (span * rx * ca - t * ry * sa) + (rand() - 0.5) * 3;
    const y2 = cy + (span * rx * sa + t * ry * ca) + (rand() - 0.5) * 3;
    out += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${(1.1 + rand() * 0.9).toFixed(1)}" opacity="${(opacity * (0.65 + rand() * 0.5)).toFixed(2)}"/>`;
  }
  return out;
}

/**
 * SVG filter definition that turns crisp vector Khmer glyphs into organic
 * real handwriting: subtle hand-tremor displacement + fountain-pen / graphite
 * paper-fiber bleed (no robotic computer-font edges!).
 */
const HANDWRITTEN_FILTER_DEFS = `
  <filter id="handwrittenInk" x="-6%" y="-12%" width="112%" height="124%">
    <feTurbulence type="fractalNoise" baseFrequency="0.032 0.055" numOctaves="3" seed="17" result="wobble"/>
    <feDisplacementMap in="SourceGraphic" in2="wobble" scale="3.1" xChannelSelector="R" yChannelSelector="G" result="warped"/>
    <feGaussianBlur in="warped" stdDeviation="0.38" result="soft"/>
    <feMerge>
      <feMergeNode in="soft"/>
      <feMergeNode in="warped"/>
    </feMerge>
  </filter>
  <filter id="handwrittenPencil" x="-6%" y="-12%" width="112%" height="124%">
    <feTurbulence type="fractalNoise" baseFrequency="0.06 0.09" numOctaves="3" seed="29" result="grain"/>
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="3.8" xChannelSelector="R" yChannelSelector="G" result="rough"/>
    <feGaussianBlur in="rough" stdDeviation="0.52"/>
  </filter>
`;

/**
 * Render authentic handwritten Khmer script (`អក្សរជ្រៀង`):
 * - Slanted cursive skew (`skewX(-11..-14)`)
 * - Per-chunk organic baseline wobble, subtle tilt, and ink-pressure variation
 * - Filtered through `handwrittenInk` or `handwrittenPencil` for genuine nib/graphite texture
 */
function khmerLinesSvg(lines, x, y0, lineHeight, opts = {}) {
  const {
    fontSize = 27,
    fill = "#241b14",
    opacity = 0.84,
    anchor = "start",
    fontWeight = "normal",
    seed = 101,
    handwritten = true,
    pencil = false,
    slant = -12,
  } = opts;
  const rand = mulberry32(seed);
  const filterAttr = handwritten
    ? ` filter="url(#${pencil ? "handwrittenPencil" : "handwrittenInk"})"`
    : "";
  const body = lines
    .map((line, i) => {
      if (!line) return "";
      const jitterX = handwritten ? (rand() - 0.5) * 9 : 0;
      const jitterY = handwritten ? (rand() - 0.5) * 5.2 : 0;
      const lx = x + jitterX;
      const ly = y0 + i * lineHeight + jitterY;
      const rot = handwritten ? ((rand() - 0.5) * 1.9).toFixed(2) : "0";
      const sk = handwritten ? (slant + (rand() - 0.5) * 3.2).toFixed(1) : "0";
      const op = (opacity * (handwritten ? 0.78 + rand() * 0.22 : 0.94)).toFixed(2);
      const sz = handwritten ? (fontSize * (0.96 + rand() * 0.08)).toFixed(1) : String(fontSize);
      const esc = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      // Transform around the text origin so skewX tilts the letters naturally without shifting x
      const xform = handwritten
        ? ` transform="translate(${lx.toFixed(1)},${ly.toFixed(1)}) rotate(${rot}) skewX(${sk})"`
        : ` transform="translate(${lx.toFixed(1)},${ly.toFixed(1)})"`;
      return `<text x="0" y="0" text-anchor="${anchor}" font-family="Khmer MN, Khmer Sangam MN" font-size="${sz}" font-weight="${fontWeight}" letter-spacing="${handwritten ? "0.6" : "0.2"}" fill="${fill}" opacity="${op}"${xform}>${esc}</text>`;
    })
    .join("\n");
  return `<g${filterAttr}>${body}</g>`;
}

// ============================================================================
// 1. PAPER FIBER NORMAL MAP (`paper_fiber_n.webp`, 512x512)
// ============================================================================
{
  const size = 512;
  const { heightMap } = buildAgedPaperBase(size, 7711, {
    creases: [
      { axis: "x", pos: 0.5, strength: 0.1, width: 0.014 },
      { axis: "y", pos: 0.48, strength: 0.08, width: 0.015 },
    ],
  });
  const normBuf = buildNormalMap(heightMap, size, 3.2);
  await sharp(normBuf, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 90 })
    .toFile(path.join(OUT_DIR, "paper_fiber_n.webp"));
  console.log("Wrote paper_fiber_n.webp");
}

// ============================================================================
// 2. KANHA'S RITUAL BETEL-TRAY DRAWING (`kanha_drawing_real.webp`, 1024x1024)
//    Torn in two: the wall beside the altar keeps the candle, leaves and lime
//    (`kanha_drawing_torn_real.webp`); the servants' hut has the areca and the incense
//    (`papers/drawing_*.webp`, a sheet of letterPapers.ts). Whole again once Sora joins them.
// ============================================================================
{
  const size = 1024;
  const px = 1320;
  const buf = await photographedBase(px, "blank_tailor_slip.jpg", {
    flop: true,
    tone: [216, 198, 160],
  });

  // Hand-drawn graphite / charcoal ritual tray diagram with realistic shading,
  // cross-hatching, smudging, candle wax drips, veined betel leaves, shaded
  // areca nuts, brass lime pot, smoking incense sticks, and aged margin notes.
  const cx = 512;
  const cy = 508;
  let outerRingD = "";
  let innerRingD = "";
  const rand = mulberry32(4209);
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const wob1 = Math.sin(a * 5 + 0.4) * 4.5 + Math.cos(a * 9) * 2.5 + (rand() - 0.5) * 3.5;
    const wob2 = Math.sin(a * 7 + 1.2) * 3.5 + (rand() - 0.5) * 3.0;
    const r1 = 336 + wob1;
    const r2 = 302 + wob2;
    outerRingD +=
      (i === 0 ? "M " : " L ") +
      `${(cx + Math.cos(a) * r1).toFixed(1)} ${(cy + Math.sin(a) * r1).toFixed(1)}`;
    innerRingD +=
      (i === 0 ? "M " : " L ") +
      `${(cx + Math.cos(a) * r2).toFixed(1)} ${(cy + Math.sin(a) * r2).toFixed(1)}`;
  }

  // Hand-shaded betel leaves on left (3 overlapping heart-shaped leaves with ribs & cross-hatching)
  const leavesSvg = [
    { x: 304, y: 472, rot: -28, s: 1.0 },
    { x: 326, y: 522, rot: -10, s: 0.96 },
    { x: 344, y: 562, rot: 14, s: 0.9 },
  ]
    .map(
      (lf, idx) => `
      <g transform="translate(${lf.x},${lf.y}) rotate(${lf.rot}) scale(${lf.s})">
        <path d="M 0 -58 C 36 -38, 44 10, 0 54 C -44 10, -36 -38, 0 -58 Z" fill="#2d261c" opacity="0.16"/>
        ${sketchPath("M 0 -58 C 36 -38, 44 10, 0 54 C -44 10, -36 -38, 0 -58 Z", { width: 2.5, opacity: 0.82 })}
        ${sketchPath("M 0 -54 Q 2 0, 0 56", { width: 1.8, opacity: 0.72, strokes: 2 })}
        ${sketchPath("M 0 -24 Q 18 -14, 24 -2 M 0 -24 Q -18 -14, -24 -2 M 0 4 Q 18 14, 22 24 M 0 4 Q -18 14, -22 24", { width: 1.3, opacity: 0.55, strokes: 2 })}
        ${hatchLines(0, 2, 28, 40, 12, 35 + idx * 12, 500 + idx, "#2a2118", 0.26)}
      </g>`,
    )
    .join("");

  // Three realistically shaded areca nuts on right (clustered ovoids with fibrous caps & cross-hatching)
  const nutsSvg = [
    { x: 702, y: 470, r: 30 },
    { x: 672, y: 522, r: 29 },
    { x: 726, y: 526, r: 28 },
  ]
    .map(
      (nt, idx) => `
      <g transform="translate(${nt.x},${nt.y})">
        <ellipse cx="0" cy="4" rx="${nt.r}" ry="${nt.r * 0.86}" fill="#2b2016" opacity="0.22"/>
        ${sketchPath(`M ${-nt.r} 0 C ${-nt.r} ${-nt.r * 0.95}, ${nt.r} ${-nt.r * 0.95}, ${nt.r} 0 C ${nt.r} ${nt.r * 0.95}, ${-nt.r} ${nt.r * 0.95}, ${-nt.r} 0 Z`, { width: 2.5, opacity: 0.84 })}
        ${sketchPath(`M ${-nt.r * 0.5} ${-nt.r * 0.55} Q 0 ${-nt.r * 0.25}, ${nt.r * 0.5} ${-nt.r * 0.55}`, { width: 1.7, opacity: 0.65, strokes: 2 })}
        ${hatchLines(4, 5, nt.r * 0.72, nt.r * 0.65, 11, -38, 610 + idx, "#221811", 0.34)}
      </g>`,
    )
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size} ${size}">
    <defs>
      ${HANDWRITTEN_FILTER_DEFS}
      <filter id="charcoalBlur" x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur stdDeviation="2.6"/>
      </filter>
      <filter id="smudge" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="9"/>
      </filter>
    </defs>

    <!-- Soft graphite hand-smudge shadows & tray depth -->
    <circle cx="${cx + 6}" cy="${cy + 10}" r="338" fill="none" stroke="#1f1711" stroke-width="18" opacity="0.11" filter="url(#smudge)"/>
    <circle cx="${cx}" cy="${cy}" r="304" fill="#2b2117" opacity="0.06" filter="url(#smudge)"/>
    <ellipse cx="290" cy="790" rx="68" ry="38" fill="#291e14" opacity="0.09" filter="url(#smudge)"/>
    <ellipse cx="755" cy="245" rx="52" ry="32" fill="#291e14" opacity="0.08" filter="url(#smudge)"/>

    <!-- Faint hand-drawn compass guide lines & directional tick marks -->
    <line x1="${cx}" y1="150" x2="${cx}" y2="866" stroke="#36281c" stroke-width="1.2" stroke-dasharray="10 12" opacity="0.22"/>
    <line x1="156" y1="${cy}" x2="868" y2="${cy}" stroke="#36281c" stroke-width="1.2" stroke-dasharray="10 12" opacity="0.22"/>

    <!-- Double hand-drawn charcoal rim of ceremonial silver/brass tray -->
    ${sketchPath(outerRingD, { stroke: "#1f1712", width: 4.2, opacity: 0.86, jitter: 2.2, strokes: 4 })}
    ${sketchPath(innerRingD, { stroke: "#292018", width: 2.6, opacity: 0.72, jitter: 1.8, strokes: 3 })}

    <!-- Subtle tray rim hatching -->
    ${hatchLines(cx, cy - 318, 95, 14, 16, 25, 701, "#2a2018", 0.18)}
    ${hatchLines(cx, cy + 318, 95, 14, 16, -25, 702, "#2a2018", 0.22)}

    <!-- TOP: Detailed beeswax ritual candle with dripping wax, wick & shaded flame halo -->
    <g transform="translate(${cx}, 322)">
      <ellipse cx="0" cy="-64" rx="28" ry="42" fill="#4f3920" opacity="0.16" filter="url(#smudge)"/>
      <path d="M 0 -98 C 14 -76, 16 -56, 0 -46 C -16 -56, -14 -76, 0 -98 Z" fill="#3a2817" opacity="0.22"/>
      ${sketchPath("M 0 -98 C 14 -76, 16 -56, 0 -46 C -16 -56, -14 -76, 0 -98 Z", { width: 2.4, opacity: 0.85 })}
      ${sketchPath("M 0 -84 C 6 -70, 7 -58, 0 -51 C -7 -58, -6 -70, 0 -84 Z", { width: 1.5, opacity: 0.55, strokes: 2 })}
      <!-- Radiant charcoal rays around flame -->
      ${sketchPath("M 0 -118 L 0 -106 M -26 -96 L -18 -88 M 26 -96 L 18 -88 M -32 -70 L -22 -70 M 32 -70 L 22 -70", { width: 1.6, opacity: 0.5, strokes: 2 })}
      <!-- Candle pillar body + melting wax drips -->
      <rect x="-18" y="-36" width="36" height="92" rx="4" fill="#2d2217" opacity="0.18"/>
      ${sketchPath("M -18 -36 L -18 56 C -10 62, 10 62, 18 56 L 18 -36 C 10 -41, -10 -41, -18 -36 Z", { width: 2.6, opacity: 0.88 })}
      ${sketchPath("M -14 -34 C -10 -14, -7 -16, -5 -30 M 6 -34 C 9 -8, 13 -12, 14 -32", { width: 1.8, opacity: 0.72, strokes: 2 })}
      ${hatchLines(6, 12, 13, 38, 12, -22, 801, "#221811", 0.34)}
      <!-- Wax saucer base -->
      ${sketchPath("M -32 54 C -24 68, 24 68, 32 54", { width: 2.2, opacity: 0.74 })}
    </g>

    <!-- LEFT: Clustered betel leaves -->
    ${leavesSvg}

    <!-- CENTER: Ornate small lime paste pot (kam-por) with lid and rim -->
    <g transform="translate(${cx}, 512)">
      <ellipse cx="0" cy="24" rx="34" ry="12" fill="#231a12" opacity="0.22" filter="url(#charcoalBlur)"/>
      <path d="M -32 -6 C -38 22, -24 38, 0 38 C 24 38, 38 22, 32 -6 Z" fill="#2d2217" opacity="0.24"/>
      ${sketchPath("M -32 -6 C -38 22, -24 38, 0 38 C 24 38, 38 22, 32 -6 Z", { width: 2.7, opacity: 0.88 })}
      ${sketchPath("M -34 -6 C -22 -16, 22 -16, 34 -6 C 22 4, -22 4, -34 -6 Z", { width: 2.3, opacity: 0.82 })}
      ${sketchPath("M -16 -14 C -10 -26, 10 -26, 16 -14", { width: 2.2, opacity: 0.78 })}
      <circle cx="0" cy="-26" r="5" fill="#231a12" opacity="0.72"/>
      ${hatchLines(8, 14, 22, 18, 10, -30, 811, "#1e150e", 0.36)}
    </g>

    <!-- RIGHT: Three areca nuts -->
    ${nutsSvg}

    <!-- BOTTOM: Three smoking incense sticks laid side-by-side with wispy charcoal smoke -->
    <g transform="translate(${cx}, 694)">
      ${sketchPath("M -112 -14 L 98 -12", { stroke: "#281b14", width: 3.4, opacity: 0.85, strokes: 3 })}
      ${sketchPath("M -118 2 L 106 4", { stroke: "#281b14", width: 3.4, opacity: 0.88, strokes: 3 })}
      ${sketchPath("M -110 18 L 94 20", { stroke: "#281b14", width: 3.4, opacity: 0.82, strokes: 3 })}
      <!-- Red bamboo stick ends on left -->
      ${sketchPath("M -112 -14 L -68 -13 M -118 2 L -72 3 M -110 18 L -66 19", { stroke: "#6e2219", width: 3.2, opacity: 0.72, strokes: 2 })}
      <!-- Wisps of curled incense smoke rising from glowing tips -->
      ${sketchPath("M 104 -12 C 118 -24, 98 -44, 114 -62 C 128 -78, 106 -94, 120 -110", { stroke: "#3a2e25", width: 1.8, opacity: 0.52, strokes: 2 })}
      ${sketchPath("M 110 4 C 128 -8, 114 -30, 130 -48", { stroke: "#3a2e25", width: 1.5, opacity: 0.42, strokes: 2 })}
    </g>

    <!-- Authentic handwritten pencil Khmer labels around Kanha's betel-tray ritual diagram -->
    ${khmerLinesSvg(["គំនូរពានម្លូស្លា · កញ្ញា"], 112, 112, 34, { fontSize: 30, fill: "#2a1e16", opacity: 0.78, pencil: true, slant: -13, seed: 9101 })}
    ${khmerLinesSvg(["ទៀន"], cx, 412, 28, { fontSize: 25, fill: "#281d14", opacity: 0.78, anchor: "middle", pencil: true, slant: -11, seed: 9102 })}
    ${khmerLinesSvg(["ស្លឹកម្លូ"], 312, 636, 28, { fontSize: 24, fill: "#281d14", opacity: 0.75, anchor: "middle", pencil: true, slant: -13, seed: 9103 })}
    ${khmerLinesSvg(["កំបោរ"], cx, 578, 28, { fontSize: 23, fill: "#281d14", opacity: 0.75, anchor: "middle", pencil: true, slant: -10, seed: 9104 })}
    ${khmerLinesSvg(["ផ្លែស្លា"], 702, 594, 28, { fontSize: 24, fill: "#281d14", opacity: 0.75, anchor: "middle", pencil: true, slant: -12, seed: 9105 })}
    ${khmerLinesSvg(["ធូប ៣ សរសៃ"], cx, 758, 28, { fontSize: 24, fill: "#5a1f16", opacity: 0.78, anchor: "middle", pencil: true, slant: -12, seed: 9106 })}
    ${khmerLinesSvg(["រៀបតាមលំដាប់កុំឱ្យខុស — ឆ្នាំ ១៩១៩"], cx, 926, 32, { fontSize: 26, fill: "#2b1f16", opacity: 0.78, anchor: "middle", pencil: true, slant: -13, seed: 9107 })}

    <!-- A second, younger hand in the corner: leaves folded for practice, and one letter -->
    <g transform="translate(842 872) rotate(-8)">
      ${sketchPath("M 0 0 C -12 -24, -2 -46, 22 -54 C 24 -30, 18 -10, 0 0 Z M 4 -4 C 12 -20, 16 -34, 20 -50", { width: 1.5, opacity: 0.5, strokes: 2 })}
      ${sketchPath("M 36 2 C 32 -22, 46 -40, 70 -44 C 68 -20, 58 -4, 36 2 Z M 38 -2 C 48 -16, 58 -28, 68 -42", { width: 1.5, opacity: 0.5, strokes: 2 })}
    </g>
    ${khmerLinesSvg(["ច"], 884, 914, 28, { fontSize: 27, fill: "#2a1e16", opacity: 0.6, pencil: true, slant: -9, seed: 9108 })}
  </svg>`;

  const whole = await sharp(buf, { raw: { width: px, height: px, channels: 4 } })
    .composite([{ input: Buffer.from(svg), blend: "multiply" }])
    .removeAlpha()
    .raw()
    .toBuffer();

  // The tear: down beside the candle and the lime pot, then back under them, over the incense.
  const route = [
    [612, -20],
    [596, 170],
    [607, 340],
    [592, 500],
    [586, 588],
    [548, 622],
    [430, 640],
    [374, 668],
    [352, 760],
    [362, 880],
    [340, 1044],
  ];
  const n = noise2(4211);
  const edge = [];
  for (let k = 1; k < route.length; k++) {
    const [x0, y0] = route[k - 1];
    const [x1, y1] = route[k];
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2.5);
    for (let t = 0; t < steps; t++) {
      const x = x0 + ((x1 - x0) * t) / steps;
      const y = y0 + ((y1 - y0) * t) / steps;
      const ragged = (fbm(n, x / 34, y / 34, 4) - 0.5) * 34;
      const fine = (fbm(n, x / 5 + 90, y / 5, 2) - 0.5) * 6;
      edge.push([x + ragged + fine, y + ragged * 0.4 + fine]);
    }
  }
  const pieceSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="#000"/>
    <path d="M${edge.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}L1100 1100L1100 -40Z" fill="#fff"/></svg>`;
  const plane = (image) => image.extractChannel(0).raw().toBuffer();
  const piece = await plane(sharp(Buffer.from(pieceSvg)));
  const near = await plane(sharp(Buffer.from(pieceSvg)).blur(5));
  const tearNoise = noise2(77);

  /** One side of the tear, its broken edge showing the paler pulp inside the sheet. */
  const half = (right) => {
    const out = Buffer.alloc(px * px * 4);
    for (let p = 0; p < px * px; p++) {
      const inside = right ? near[p] / 255 : 1 - near[p] / 255;
      const width = 0.72 + 0.26 * fbm(tearNoise, (p % px) / 14, Math.floor(p / px) / 14, 3);
      const pulp = clamp01((width - inside) / 0.12) * 0.8;
      for (let c = 0; c < 3; c++)
        out[p * 4 + c] = byte(mix(whole[p * 3 + c], [226, 212, 180][c], pulp));
      out[p * 4 + 3] = right ? piece[p] : 255 - piece[p];
    }
    return out;
  };
  const raw4 = { raw: { width: px, height: px, channels: 4 } };

  // Whole again: the two halves held edge to edge, the join still showing.
  const joined = Buffer.from(whole);
  for (let p = 0; p < px * px; p++) {
    const join = 1 - Math.abs(near[p] / 255 - 0.5) * 2;
    const at = clamp01((join - 0.6) / 0.4);
    const pale = clamp01((join - 0.15) / 0.4) * (1 - at) * 0.3;
    for (let c = 0; c < 3; c++)
      joined[p * 3 + c] = byte(mix(whole[p * 3 + c], [226, 212, 180][c], pale) * (1 - at * 0.45));
  }
  await sharp(joined, { raw: { width: px, height: px, channels: 3 } })
    .resize(size, size)
    .webp({ quality: 92 })
    .toFile(path.join(OUT_DIR, "kanha_drawing_real.webp"));
  await sharp(half(false), raw4)
    .resize(size, size)
    .webp({ quality: 92 })
    .toFile(path.join(OUT_DIR, "kanha_drawing_torn_real.webp"));

  // The piece from the hut, on a letter's sheet (1024 x 1320: its right side, full height).
  const crop = { left: px - 1024, top: 0, width: 1024, height: px };
  const papers = "public/assets/ep1/papers";
  await sharp(half(true), raw4)
    .extract(crop)
    .webp({ quality: 88 })
    .toFile(path.join(papers, "drawing_bc.webp"));
  const bare = await rgb(
    sharp(buf, { raw: { width: px, height: px, channels: 4 } })
      .extract(crop)
      .blur(1.2),
  );
  const relief = new Float32Array(1024 * px);
  const shade = luminance(bare);
  for (let p = 0; p < relief.length; p++) relief[p] = (shade[p] / 255) * 9;
  const surface = normalMap(relief, 1024, px, 1);
  await sharp(Buffer.from(surface), {
    raw: { width: 1024, height: px, channels: surface.length / relief.length },
  })
    .resize(512, 660)
    .webp({ quality: 88 })
    .toFile(path.join(papers, "drawing_n.webp"));
  console.log("Wrote kanha_drawing_real, kanha_drawing_torn_real and papers/drawing");

  // Pinned up in her old room: a page of marigolds, never the tray (that would give it away).
  const flowers = await sharp(path.join(papers, "art_offerings.webp"))
    .extract({ left: 520, top: 0, width: 280, height: 194 })
    .resize(470)
    .toBuffer();
  const small = await sharp(flowers).resize(230).rotate(24, { background: "#0000" }).toBuffer();
  const signed = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="590">
    <defs>${HANDWRITTEN_FILTER_DEFS}</defs>
    ${khmerLinesSvg(["ផ្កាស្បៃរឿង · កញ្ញា"], 60, 530, 34, { fontSize: 32, fill: "#2a1e16", opacity: 0.8, pencil: true, slant: -13, seed: 9109 })}</svg>`;
  await sharp(await photographedBase(768, "blank_tailor_slip.jpg", { tone: [214, 196, 158] }), {
    raw: { width: 768, height: 768, channels: 4 },
  })
    .extract({ left: 0, top: 0, width: 768, height: 590 })
    .composite([
      { input: flowers, left: 60, top: 70, blend: "multiply" },
      { input: small, left: 490, top: 220, blend: "multiply" },
      { input: Buffer.from(signed), blend: "multiply" },
    ])
    .webp({ quality: 90 })
    .toFile(path.join(OUT_DIR, "kanha_flowers_real.webp"));
  console.log("Wrote kanha_flowers_real.webp");
}

// (Yay Mey's note is a sheet of its own now: build-letter-papers.mjs.)

// ============================================================================
// 3. AGED KHMER DOCUMENT / LEDGER / TAX RECEIPT (`old_document_real.webp`, 1024x1024)
//    Replaces flat untextured `M_old_paper` (vuthy_letter, ledger pages, land_deed)
//    and upgrades `hall_tax_receipt` with real Cambodian Khmer script & stamp!
// ============================================================================
{
  const size = 1024;
  const buf = await photographedBase(size, "blank_tailor_slip.jpg", {
    flip: true,
    tone: [212, 193, 153],
  });

  let rules = "";
  for (let y = 248; y <= 780; y += 52) {
    rules += `<line x1="90" y1="${y}" x2="934" y2="${y}" stroke="#4e4031" stroke-width="1.2" opacity="0.28"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs>${HANDWRITTEN_FILTER_DEFS}</defs>
    <!-- Double official document border -->
    <rect x="74" y="68" width="876" height="888" fill="none" stroke="#3c2f23" stroke-width="2.4" opacity="0.48"/>
    <rect x="84" y="78" width="856" height="868" fill="none" stroke="#3c2f23" stroke-width="1.2" opacity="0.34"/>
    <line x1="90" y1="192" x2="934" y2="192" stroke="#3c2f23" stroke-width="2" opacity="0.48"/>
    <line x1="684" y1="192" x2="684" y2="780" stroke="#5e3229" stroke-width="1.5" opacity="0.38"/>
    ${rules}

    <!-- Official printed Cambodian Document Header (slightly aged letterpress) -->
    ${khmerLinesSvg(["ព្រះរាជាណាចក្រកម្ពុជា"], 512, 126, 36, { fontSize: 30, fill: "#241911", opacity: 0.86, anchor: "middle", fontWeight: "bold", handwritten: false, seed: 9401 })}
    ${khmerLinesSvg(["បញ្ជីបំណុល និងបង្កាន់ដៃពន្ធដីធ្លី — ខេត្តកំពង់ស្ពឺ"], 512, 170, 32, { fontSize: 23, fill: "#362519", opacity: 0.82, anchor: "middle", handwritten: false, seed: 9402 })}

    <!-- Left column: handwritten fountain-pen Khmer land deed / debt ledger entries -->
    ${khmerLinesSvg(
      [
        "ឈ្មោះម្ចាស់ដី ៖ លោក សុខ សម្បត្តិ (ពូសុខ)",
        "ភូមិត្រពាំងឈូក ឃុំព្រៃក្មេង ស្រុកបសេដ្ឋ",
        "ដីស្រែខាងជើងផ្ទះ ទំហំ ២ ហិកតា",
        "បង្កាន់ដៃពន្ធដីធ្លីប្រចាំឆ្នាំ ១៩៣១",
        "ប្រាក់ជំពាក់បំណុលចាស់ (មិនទាន់សង)",
        "ថ្លៃចំណាយបុណ្យសព និងពិធីឧទ្ទិសកុសល",
        "កំណត់ហេតុ ៖ ម្ចាស់ដីទទួលមរណភាព",
        "សល់បំណុលគ្រួសារត្រូវដោះស្រាយឱ្យចប់",
        "អ្នករក្សាបញ្ជី ៖ វុទ្ធី (ខែឧសភា ១៩៣២)",
        "ស្ថានភាពបញ្ជី ៖ នៅជំពាក់មិនទាន់ផុត",
      ],
      108,
      234,
      52,
      { fontSize: 24, fill: "#1e243b", opacity: 0.84, slant: -13, seed: 9403 },
    )}

    <!-- Right column: handwritten Khmer numerals & amounts -->
    ${khmerLinesSvg(
      [
        "លេខ ០៤២",
        "ឆ្នាំ ១៩៣១",
        "២.០ ហិកតា",
        "១២ រៀល",
        "៤៥ រៀល",
        "១៨ រៀល",
        "ថ្ងៃទី ០៧",
        "៦៣ រៀល",
        "ពិនិត្យរួច",
        "មិនទាន់សង",
      ],
      704,
      234,
      52,
      { fontSize: 23, fill: "#2a1f33", opacity: 0.84, slant: -13, seed: 9404 },
    )}

    <!-- Faded crimson official Cambodian commune rubber stamp seal in lower-right -->
    <g transform="translate(760, 855) rotate(-12)" opacity="0.62" filter="url(#handwrittenInk)">
      <circle cx="0" cy="0" r="68" fill="none" stroke="#7d1f18" stroke-width="4.5" stroke-dasharray="16 3 9 2"/>
      <circle cx="0" cy="0" r="53" fill="none" stroke="#7d1f18" stroke-width="2"/>
      <text x="0" y="-8" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="16" font-weight="bold" fill="#7d1f18">ឃុំព្រៃក្មេង</text>
      <text x="0" y="18" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="14" fill="#7d1f18">កំពង់ស្ពឺ</text>
    </g>

    <!-- Bottom handwritten signature line in real Khmer -->
    ${khmerLinesSvg(["ហត្ថលេខាអ្នកកាន់បញ្ជី ៖ វុទ្ធី", "ថ្ងៃទី ១២ ខែឧសភា ឆ្នាំ ១៩៣២"], 114, 848, 44, { fontSize: 25, fill: "#192038", opacity: 0.86, slant: -15, seed: 9405 })}
  </svg>`;

  await sharp(buf, { raw: { width: size, height: size, channels: 4 } })
    .composite([{ input: Buffer.from(svg), blend: "multiply" }])
    .webp({ quality: 92 })
    .toFile(path.join(OUT_DIR, "old_document_real.webp"));
  console.log("Wrote old_document_real.webp");
}

// ============================================================================
// 6. KANHA'S FADED SEPIA PHOTOGRAPH (`kanha_photo_real.webp`, 768x1024)
//    The eldest daughter of the hall wall's family print (Léon Busy, Archives de la Planète,
//    1921, A36130, CC0), as a silver-gelatin print: toned, foxed and water-stained. It was a
//    drawn silhouette before, which nobody could read (December 2026, the user).
// ============================================================================
{
  const W = 768;
  const H = 1024;
  const M = 44; // the print's white border
  const { buf } = buildAgedPaperBase(1024, 4601, {
    baseR: 196,
    baseG: 184,
    baseB: 158,
    edgeDarken: 0.3,
    creases: [{ axis: "x", pos: 0.83, strength: 0.16, width: 0.006 }],
  });
  const paper = await sharp(buf, { raw: { width: 1024, height: 1024, channels: 4 } })
    .resize(W, H, { fit: "fill" })
    .png()
    .toBuffer();
  // Pixels in the 2560 x 1898 original: the girl, clear of her sister.
  const box = { left: 1925, top: 735, width: 345, height: 474 };
  const print = await sharp(
    "art-source/library/archive/Un_fonctionnaire_cambodgien_et_sa_famille_A36130.jpg",
  )
    .extract(box)
    .median(3)
    .resize(W - 2 * M, H - 2 * M, { fit: "fill", kernel: "lanczos3" })
    .blur(0.9)
    .greyscale()
    .normalise({ lower: 2, upper: 99 })
    .linear(0.86, 14)
    .png()
    .toBuffer();
  // The toner: warm greys, a step of its own (sharp drops a tint on a greyscale pipeline).
  const toned = await sharp(await sharp(print).toColourspace("srgb").png().toBuffer())
    .recomb([
      [0.36, 0.36, 0.36],
      [0.305, 0.305, 0.305],
      [0.232, 0.232, 0.232],
    ])
    .png()
    .toBuffer();
  const iw = W - 2 * M;
  const ih = H - 2 * M;
  const ageing = `<svg xmlns="http://www.w3.org/2000/svg" width="${iw}" height="${ih}">
    <defs>
      <radialGradient id="fade" cx="50%" cy="42%" r="72%">
        <stop offset="45%" stop-color="#20160c" stop-opacity="0"/>
        <stop offset="100%" stop-color="#20160c" stop-opacity="0.72"/>
      </radialGradient>
      <radialGradient id="tide" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#c9b48c" stop-opacity="0.26"/>
        <stop offset="86%" stop-color="#c9b48c" stop-opacity="0.2"/>
        <stop offset="94%" stop-color="#5b3f22" stop-opacity="0.5"/>
        <stop offset="100%" stop-color="#5b3f22" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${iw}" height="${ih}" fill="url(#fade)"/>
    <ellipse cx="${iw * 0.96}" cy="${ih * 0.93}" rx="210" ry="180" fill="url(#tide)"/>
    <g stroke="#efe2c4" fill="none">
      <path d="M 70 30 L 62 ${ih - 60}" stroke-width="1.3" opacity="0.4"/>
      <path d="M ${iw - 96} 120 L ${iw - 70} ${ih * 0.72}" stroke-width="0.9" opacity="0.35"/>
      <path d="M ${iw * 0.62} ${ih * 0.8} l 90 34 l 60 -8" stroke-width="1.6" opacity="0.45"/>
    </g>
    <g fill="#4b3218">
      ${[
        [0.12, 0.31, 5],
        [0.2, 0.72, 3],
        [0.83, 0.22, 6],
        [0.9, 0.5, 4],
        [0.34, 0.12, 3],
        [0.72, 0.9, 5],
        [0.08, 0.55, 3],
      ]
        .map(([x, y, r]) => `<circle cx="${x * iw}" cy="${y * ih}" r="${r}" opacity="0.42"/>`)
        .join("")}
    </g>
    <rect x="1" y="1" width="${iw - 2}" height="${ih - 2}" fill="none" stroke="#2c2016" stroke-width="2" opacity="0.6"/>
  </svg>`;
  await sharp(paper)
    .composite([
      { input: toned, left: M, top: M },
      { input: Buffer.from(ageing), left: M, top: M },
    ])
    .webp({ quality: 90 })
    .toFile(path.join(OUT_DIR, "kanha_photo_real.webp"));
  console.log("Wrote kanha_photo_real.webp");
}

// ============================================================================
// 7. GIANT CAMBODIAN SHOWER WATER JAR (`shower_jar_real_bc.webp` & `_n.webp`, 1024x1024)
//    Authentic weathered Khmer hand-molded cement/stoneware rainwater jar (`ពាងទឹកធំ`):
//    mottled damp cement-stoneware, rainwater mineral drip streaks, subtle monochrome
//    molded ribs & Khmer lotus band relief, and organic damp dark-algae base patina
//    (ZERO bright orange stripes, ZERO cartoon neon-green grass).
// ============================================================================
{
  const size = 1024;
  const nLow = makeNoise2D(8801, 10);
  const nMid = makeNoise2D(8802, 32);
  const nHi = makeNoise2D(8803, 128);
  const nStreak = makeNoise2D(8804, 64);
  const rand = mulberry32(8809);

  const buf = Buffer.alloc(size * size * 4);
  const hMap = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    // v = 0 at top (rim), v = 1 at bottom (ground base) — matches UV (1 - z/H)
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fbm = nLow(u, v) * 0.5 + nMid(u, v) * 0.32 + nHi(u, v) * 0.18;
      // Vertical monsoon water-runoff mineral streaks down the jar belly
      const streak = nStreak(u * 4.5, v * 0.35);
      const streakMask = Math.max(0, streak - 0.45) * 1.4;
      const pores = (rand() - 0.5) * 0.055;

      // Subtle monochrome molded horizontal ridges & Khmer scalloped shoulder band
      let relief = 0;
      for (const bandV of [0.18, 0.25, 0.52, 0.78]) {
        const d = Math.abs(v - bandV);
        if (d < 0.016) relief += Math.cos((d / 0.016) * Math.PI * 0.5) * 0.45;
      }
      // Subtle molded Khmer lotus-petal scallops around upper shoulder (v = 0.27..0.38)
      if (v > 0.26 && v < 0.38) {
        const petalWave = Math.abs(Math.sin(u * Math.PI * 16));
        const petalEdge = 0.26 + 0.09 * petalWave;
        const d = Math.abs(v - petalEdge);
        if (d < 0.012) relief += Math.cos((d / 0.012) * Math.PI * 0.5) * 0.35;
      }

      // Base weathered grey-brown Khmer cement-stoneware tone
      let r = 104 + (fbm - 0.5) * 38 + pores * 34;
      let g = 99 + (fbm - 0.5) * 35 + pores * 32;
      let b = 88 + (fbm - 0.5) * 30 + pores * 28;

      // Dark wet mineral water-drip streaks descending from rim
      const damp = streakMask * (0.28 + 0.45 * Math.exp(-v * 2.2));
      r *= 1 - damp * 0.38;
      g *= 1 - damp * 0.34;
      b *= 1 - damp * 0.3;

      // Subtle darker weathered rim & upper shoulder wetness
      if (v < 0.12) {
        const rimDark = (1 - v / 0.12) * 0.22;
        r *= 1 - rimDark;
        g *= 1 - rimDark;
        b *= 1 - rimDark;
      }

      // Subtle sculpted ridge highlight & crease shadow (same monochrome stone family!)
      r += relief * 16;
      g += relief * 15;
      b += relief * 12;

      // Natural organic damp dark-olive algae/earth patina blended softly along the bottom 24%
      const baseNoise = (nMid(u * 2.2, v * 1.4) - 0.5) * 0.14 + (nLow(u * 1.3, v) - 0.5) * 0.1;
      const mossT = Math.max(0, Math.min(1, (v - (0.76 + baseNoise)) / 0.24));
      if (mossT > 0) {
        const mSmooth = mossT * mossT * (3 - 2 * mossT) * 0.72;
        const mR = 46 + fbm * 20;
        const mG = 56 + fbm * 24;
        const mB = 34 + fbm * 14;
        r = r * (1 - mSmooth) + mR * mSmooth;
        g = g * (1 - mSmooth) + mG * mSmooth;
        b = b * (1 - mSmooth) + mB * mSmooth;
      }

      // Ground-contact dark soil wick along very bottom 6%
      if (v > 0.92) {
        const soil = ((v - 0.92) / 0.08) * 0.42;
        r *= 1 - soil;
        g *= 1 - soil;
        b *= 1 - soil;
      }

      const i = (y * size + x) * 4;
      buf[i] = Math.max(16, Math.min(220, Math.round(r)));
      buf[i + 1] = Math.max(16, Math.min(215, Math.round(g)));
      buf[i + 2] = Math.max(14, Math.min(200, Math.round(b)));
      buf[i + 3] = 255;
      hMap[y * size + x] = fbm * 0.55 + pores * 1.4 + relief * 1.2;
    }
  }

  const normBuf = buildNormalMap(hMap, size, 3.6);
  await sharp(buf, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 92 })
    .toFile(path.join(OUT_DIR, "shower_jar_real_bc.webp"));
  await sharp(normBuf, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality: 90 })
    .toFile(path.join(OUT_DIR, "shower_jar_real_n.webp"));
  console.log("Wrote shower_jar_real_bc.webp & shower_jar_real_n.webp");
}

fs.rmSync(SCRATCH, { recursive: true, force: true });
