#!/usr/bin/env node
// Sora at the telephone, drawn from behind (Episode 1 studio haunting, December 1, 2026).
//
// After the call, a loose sheet lies on the drafting table that was not there before: a
// quick, sure pencil study of Sora standing at the wall telephone with the receiver at
// her ear, her back to whoever drew it, drawn from the walkway behind her, just where the
// breath came from during the call. The graphite is still loose on the paper.
//
// Both references are the game's own view from that spot, one frame apart
// (refs/studio_call_room.jpg, refs/studio_call_figure.jpg): the studio with the weak
// supply on and the receiver off its hook, then the same with a woman of Sora's height
// standing at the telephone, her right hand raised to her ear, in plain cloth so her
// form reads (the Preay's figure, re-dressed for the capture). The difference between
// them is her silhouette. The room's long edges become ruled-by-eye pencil lines and its
// darks light hatching, fading towards the paper's edges; her outline and folds are
// traced closer and firmer, her hair hatched as one dark mass, and what the capture
// cannot give (the hem and bare ankles of a sampot, the receiver, its cord) is drawn in.
//
// Usage: node tools/drawings/studioCallSketch.mjs
// Writes public/assets/ep1/drafting/sora_call.jpg (1536 x 2048).

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { random, spline } from "./pen.mjs";

const ROOM = "tools/drawings/refs/studio_call_room.jpg";
const FIGURE = "tools/drawings/refs/studio_call_figure.jpg";
const OUT = "public/assets/ep1/drafting/sora_call.jpg";
const W = 1500;
const H = 2000;
/** The portrait crop of the 16:9 references (fractions of their width). */
const CROP = { x0: 0.219, x1: 0.641 };
const GRAPHITE = "#36322d";
/** Working resolution of the references once cropped. */
const RW = 600;
const RH = 800;
const S = W / RW;

/** A point in the reference (fractions of width and height) in design units. */
const ref = ([fx, fy]) => [((fx - CROP.x0) / (CROP.x1 - CROP.x0)) * W, fy * H];

// Projected from the game camera that took the references (Blender (2.85, 8.75), eye
// 1.58 m, pitched 0.28 rad down; the figure at (2.9, 6.6)).
const A = {
  wrist: ref([0.4632, 0.2958]),
  ear: ref([0.4344, 0.2635]),
  hook: ref([0.4732, 0.1522]),
  hem: ref([0.4319, 0.8022]),
  feet: ref([0.4342, 0.9252]),
  wallFoot: ref([0.4472, 0.8076]),
};
/** Design units per metre at her depth (about 1075). */
const M = 1075;

const out = [];

/** One graphite line: `o` darkness, `w` width; a hand's slow wander along it. */
function line(r, pts, { o = 0.5, w = 1.6, smooth = true, tremor = 0.8 } = {}) {
  if (pts.length < 2) return;
  const path = smooth && pts.length > 2 ? spline(pts, 3) : densify(pts, 3);
  const a = r(0, 6.3);
  const b = r(0, 6.3);
  let s = 0;
  const shaken = path.map((p, i) => {
    if (i) s += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    const q = path[Math.min(i + 1, path.length - 1)];
    const z = path[Math.max(i - 1, 0)];
    const tx = q[0] - z[0];
    const ty = q[1] - z[1];
    const len = Math.hypot(tx, ty) || 1;
    const off = tremor * (0.7 * Math.sin(s / 37 + a) + 0.3 * Math.sin(s / 11 + b));
    return [p[0] - (ty / len) * off, p[1] + (tx / len) * off];
  });
  const d = "M" + shaken.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
  out.push(
    `<path d="${d}" stroke-opacity="${Math.min(1, o).toFixed(2)}" stroke-width="${w.toFixed(2)}"/>`,
  );
}

function densify(pts, step) {
  const res = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++)
      res.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  res.push(pts.at(-1));
  return res;
}

/** Ramer–Douglas–Peucker: the few points a hand would put a line through. */
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let best = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d =
      Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / len;
    if (d > best) ((best = d), (at = i));
  }
  if (best <= eps) return [a, b];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

function inPoly(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** A reference, cropped, at working size: grey (0–1) and colour. */
async function load(file, blur = 0) {
  const meta = await sharp(file).metadata();
  const left = Math.round(CROP.x0 * meta.width);
  const width = Math.round((CROP.x1 - CROP.x0) * meta.width);
  const base = () =>
    sharp(file).extract({ left, top: 0, width, height: meta.height }).resize(RW, RH);
  const g = await (blur ? base().greyscale().blur(blur) : base().greyscale()).raw().toBuffer();
  const c = await base().removeAlpha().raw().toBuffer();
  return { grey: Float32Array.from(g, (v) => v / 255), rgb: c };
}

/** Edges (Sobel, thinned, hysteresis) of a grey image, as chains of points (design units). */
function edgeChains(L, { keepHigh = 0.86, lowRatio = 0.42, minLength = 9, where = () => true }) {
  const w = RW;
  const h = RH;
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!where(x * S, y * S)) continue;
      const a = (dx, dy) => L[i + dy * w + dx];
      gx[i] = a(1, -1) + 2 * a(1, 0) + a(1, 1) - a(-1, -1) - 2 * a(-1, 0) - a(-1, 1);
      gy[i] = a(-1, 1) + 2 * a(0, 1) + a(1, 1) - a(-1, -1) - 2 * a(0, -1) - a(1, -1);
      mag[i] = Math.hypot(gx[i], gy[i]);
    }
  const thin = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mag[i]) continue;
      const ang = Math.atan2(gy[i], gx[i]);
      const dx = Math.round(Math.cos(ang));
      const dy = Math.round(Math.sin(ang));
      if (mag[i] >= mag[i + dy * w + dx] && mag[i] >= mag[i - dy * w - dx]) thin[i] = mag[i];
    }
  const strong = Float32Array.from(thin.filter((v) => v > 0)).sort();
  const high = strong[Math.floor(strong.length * keepHigh)] || 1;
  const low = high * lowRatio;
  const edge = new Uint8Array(w * h);
  const stack = [];
  for (let i = 0; i < w * h; i++) if (thin[i] >= high) ((edge[i] = 1), stack.push(i));
  while (stack.length) {
    const i = stack.pop();
    for (const d of [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]) {
      const j = i + d;
      if (j > 0 && j < w * h && !edge[j] && thin[j] >= low) ((edge[j] = 1), stack.push(j));
    }
  }
  const seen = new Uint8Array(w * h);
  const chains = [];
  for (let start = 0; start < w * h; start++) {
    if (!edge[start] || seen[start]) continue;
    const chain = [];
    let i = start;
    let strength = 0;
    while (i >= 0) {
      seen[i] = 1;
      chain.push([(i % w) * S, Math.floor(i / w) * S]);
      strength += thin[i] / high;
      let next = -1;
      for (const d of [1, w, -1, -w, w + 1, w - 1, -w + 1, -w - 1]) {
        const j = i + d;
        if (j > 0 && j < w * h && edge[j] && !seen[j]) {
          next = j;
          break;
        }
      }
      i = next;
    }
    if (chain.length >= minLength) chains.push({ pts: chain, strength: strength / chain.length });
  }
  return chains;
}

/** Parallel hatching over wherever `want(x, y)` holds, in short hand strokes. */
function hatch(r, want, { angle, gap, o, w = 1.2, run = [40, 110], shift = 0, step = 4 }) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const span = Math.hypot(W, H);
  for (let off = -span; off <= span; off += gap * r(0.85, 1.15)) {
    let seg = null;
    let limit = r(run[0], run[1]);
    for (let t = -span; t <= span; t += step) {
      const x = W / 2 + dx * t - dy * (off + shift);
      const y = H / 2 + dy * t + dx * (off + shift);
      const ok = x >= 0 && x < W && y >= 0 && y < H && want(x, y);
      if (ok && !seg) seg = [[x, y]];
      else if (ok) seg.push([x, y]);
      if (seg && (!ok || seg.length * step > limit)) {
        if (seg.length > 2)
          line(r, [seg[0], seg.at(-1)], {
            o: o * r(0.75, 1.15),
            w: w * r(0.85, 1.15),
            smooth: false,
            tremor: 0.6,
          });
        seg = null;
        limit = r(run[0], run[1]);
      }
    }
  }
}

async function main() {
  const r = random(1932_1201);
  const room = await load(ROOM, 1.2);
  const fig = await load(FIGURE, 1.0);
  const roomSoft = await load(ROOM, 7);
  const figSoft = await load(FIGURE, 3);

  // Her silhouette: where the two frames differ.
  const raw = new Float32Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) {
    const d =
      Math.abs(room.rgb[i * 3] - fig.rgb[i * 3]) +
      Math.abs(room.rgb[i * 3 + 1] - fig.rgb[i * 3 + 1]) +
      Math.abs(room.rgb[i * 3 + 2] - fig.rgb[i * 3 + 2]);
    raw[i] = d > 42 ? 1 : 0;
  }
  // Closed up (a little dilation then erosion), and cut off at the hem: below it the
  // capture's ragged dress is not Sora's; the sampot's hem and her ankles are drawn in.
  const close = (src, rad, op) => {
    const dst = new Float32Array(RW * RH);
    for (let y = 0; y < RH; y++)
      for (let x = 0; x < RW; x++) {
        let v = op === "max" ? 0 : 1;
        for (let j = -rad; j <= rad; j++)
          for (let k = -rad; k <= rad; k++) {
            const yy = Math.min(RH - 1, Math.max(0, y + j));
            const xx = Math.min(RW - 1, Math.max(0, x + k));
            const s = src[yy * RW + xx];
            v = op === "max" ? Math.max(v, s) : Math.min(v, s);
          }
        dst[y * RW + x] = v;
      }
    return dst;
  };
  const sil = close(close(raw, 2, "max"), 2, "min");
  const hemY = A.hem[1] - 0.04 * M;
  const inFigure = (x, y) => {
    if (y > hemY) return false;
    const i = Math.floor(y / S) * RW + Math.floor(x / S);
    return sil[i] > 0.5;
  };
  const nearFigure = (x, y) => {
    for (const [dx, dy] of [
      [0, 0],
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
    ])
      if (inFigure(x + dx, y + dy)) return true;
    return false;
  };
  // Her hair: the darkest of her, high up.
  const figL = (x, y) => figSoft.grey[Math.floor(y / S) * RW + Math.floor(x / S)];
  // Her hair (it is no darker than the shaded cloth in the capture, so its outline is
  // given): from the crown down past the shoulder blades, inside her silhouette.
  const HAIR = [
    [600, 500],
    [650, 468],
    [760, 462],
    [840, 498],
    [858, 600],
    [848, 760],
    [818, 900],
    [768, 1010],
    [690, 1022],
    [622, 962],
    [596, 820],
    [586, 650],
  ];
  const hairZone = (x, y) => inFigure(x, y) && inPoly(HAIR, x, y);
  const inHair = (x, y) => hairZone(x, y) && figL(x, y) < 0.5;

  // Fading out towards the paper's edges, unevenly, as a sketch does, and kept lighter on
  // the floor (where the tiles would only be noise).
  const fade = (x, y) => {
    const d = Math.hypot((x - W * 0.46) / (W * 0.58), (y - H * 0.47) / (H * 0.6));
    const wob = Math.sin(x * 0.011 + y * 0.004) * 0.08 + Math.sin(y * 0.019 - x * 0.006) * 0.06;
    return 1 - Math.min(1, Math.max(0, (d + wob - 0.6) / 0.34));
  };
  const floorY = A.wallFoot[1];

  // ---- The room: its long edges, as ruled by eye.
  const norm = (L) => {
    const sorted = Float32Array.from(L).sort();
    const lo = sorted[Math.floor(sorted.length * 0.02)];
    const hi = sorted[Math.floor(sorted.length * 0.985)];
    return L.map((v) => Math.pow(Math.min(1, Math.max(0, (v - lo) / (hi - lo))), 0.65));
  };
  const RL = norm(room.grey);
  const RT = norm(roomSoft.grey);
  for (const { pts, strength } of edgeChains(RL, { keepHigh: 0.84, minLength: 14 })) {
    // Broken where it passes behind her or into the margin; each piece made into the
    // few straight strokes a draughtsman would use, run on a little past its ends.
    let piece = [];
    const flush = () => {
      if (piece.length < 10) return void (piece = []);
      const simple = simplify(piece, 5.5);
      const length = simple.reduce(
        (t, p, i) => (i ? t + Math.hypot(p[0] - simple[i - 1][0], p[1] - simple[i - 1][1]) : 0),
        0,
      );
      const floor = simple.every(([, y]) => y > floorY + 20);
      const need = floor ? 120 : 55;
      if (length >= need) {
        const [a, b] = [simple[0], simple[1]];
        const [c, d] = [simple.at(-2), simple.at(-1)];
        const ext = (p, q, k) => {
          const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
          return [p[0] + ((p[0] - q[0]) / l) * k, p[1] + ((p[1] - q[1]) / l) * k];
        };
        const pts2 = [ext(a, b, r(3, 12)), ...simple.slice(1, -1), ext(d, c, r(3, 14))];
        const o =
          Math.min(0.58, (floor ? 0.12 : 0.18) + strength * 0.32) * (0.6 + 0.4 * fade(...pts2[0]));
        line(r, pts2, { o, w: 1.3 + strength * 0.9, smooth: pts2.length > 3, tremor: 1.0 });
        if (r.chance(0.55))
          line(
            r,
            pts2.map(([x, y]) => [x + r.normal(1.6), y + r.normal(1.6)]),
            { o: o * 0.45, w: 1.1, smooth: false, tremor: 1.4 },
          );
      }
      piece = [];
    };
    for (const [x, y] of pts) {
      if (nearFigure(x, y) || r() > fade(x, y) * 1.15) flush();
      else piece.push([x, y]);
    }
    flush();
  }
  // The telephone over her head, drawn with more care than the rest of the wall.
  const phoneBox = (x, y) => x > W * 0.37 && x < W * 0.6 && y > H * 0.015 && y < H * 0.25;
  for (const { pts, strength } of edgeChains(RL, {
    keepHigh: 0.68,
    lowRatio: 0.45,
    minLength: 10,
    where: phoneBox,
  })) {
    const piece = pts.filter(([x, y]) => phoneBox(x, y) && !nearFigure(x, y));
    // Its outline, bells, crank and shelf: not the grain of its walnut.
    if (piece.length < 12 || strength < 0.85) continue;
    const simple = simplify(piece, 3);
    line(r, simple, {
      o: Math.min(0.62, 0.3 + strength * 0.3),
      w: 1.5 + strength * 0.6,
      tremor: 0.5,
    });
  }
  // Its darks: one direction of light hatching, crossed only in the deepest shadow.
  const dark = (x, y) => 1 - RT[Math.floor(y / S) * RW + Math.floor(x / S)];
  // Hatching is kept close round her: the further out, the more is left as bare paper.
  const near = (x, y) => {
    const d = Math.hypot((x - W * 0.47) / (W * 0.4), (y - H * 0.46) / (H * 0.44));
    const wob = Math.sin(x * 0.013 + y * 0.006) * 0.1 + Math.sin(y * 0.021 - x * 0.008) * 0.07;
    return 1 - Math.min(1, Math.max(0, (d + wob - 0.45) / 0.4));
  };
  const roomWant = (min) => (x, y) =>
    !nearFigure(x, y) && dark(x, y) > min + (y > floorY ? 0.14 : 0) && r() < near(x, y);
  hatch(r, roomWant(0.6), { angle: -1.12, gap: 10, o: 0.18, run: [30, 90] });
  hatch(r, roomWant(0.8), { angle: 0.42, gap: 11, o: 0.14, run: [25, 70] });

  // ---- Her shadow, thrown up the partition ahead of her by the walkway's bulb behind.
  hatch(
    r,
    (x, y) =>
      y < floorY - 6 &&
      inFigure((x - 22 - W * 0.46) / 1.16 + W * 0.46, (y - 64 - H * 0.1) / 1.05 + H * 0.1) &&
      !inFigure(x, y),
    { angle: 1.18, gap: 7.5, o: 0.17, run: [60, 160] },
  );

  // ---- Sora, traced from the figure: firmer, closer, her outline doubled where it turns.
  const FL = norm(fig.grey);
  const interior = (x, y) =>
    inFigure(x - 14, y) && inFigure(x + 14, y) && inFigure(x, y - 14) && inFigure(x, y + 14);
  for (const { pts, strength } of edgeChains(FL, {
    keepHigh: 0.7,
    lowRatio: 0.35,
    minLength: 6,
    where: (x, y) => nearFigure(x, y),
  })) {
    // Inside her, only the strong folds; the capture's torn cloth and stains are not hers.
    if (strength < 1.05 && pts.filter(([x, y]) => interior(x, y)).length > pts.length * 0.5)
      continue;
    let piece = [];
    const flush = () => {
      if (piece.length >= 6) {
        const simple = simplify(piece, 3.6);
        const o = Math.min(0.72, 0.3 + strength * 0.35);
        line(r, simple, { o, w: 1.5 + strength * 0.9, tremor: 0.6 });
        if (r.chance(0.5))
          line(
            r,
            simple.map(([x, y]) => [x + r.normal(1.4), y + r.normal(1.4)]),
            { o: o * 0.4, w: 1.1, tremor: 1 },
          );
      }
      piece = [];
    };
    for (const [x, y] of pts) {
      // Not inside the hair (hatched as a mass), not below the hem.
      if (y > hemY || (hairZone(x, y) && interior(x, y))) flush();
      else piece.push([x, y]);
    }
    flush();
  }
  // Her hair: long strokes falling the way it falls, each drawn down from the crown,
  // following the mass, closer and darker in its shadowed parts, paper left on the sheen.
  {
    let top = Infinity;
    let bottom = -Infinity;
    for (let y = 0; y < H; y += 4)
      for (let x = W * 0.3; x < W * 0.65; x += 4)
        if (inHair(x, y)) ((top = Math.min(top, y)), (bottom = Math.max(bottom, y)));
    const crown = [0, 0];
    let n = 0;
    for (let x = W * 0.3; x < W * 0.65; x += 3)
      for (let y = top; y < top + 40; y += 3)
        if (inHair(x, y)) ((crown[0] += x), (crown[1] += y), n++);
    crown[0] /= Math.max(1, n);
    crown[1] /= Math.max(1, n);
    for (let k = 0; k < 420; k++) {
      // A strand: start near the crown, fall, drifting outward with the mass's own edge.
      let x = crown[0] + r.normal(30);
      let y = top + r(0, 25);
      const pts = [];
      let drift = r.normal(0.25);
      const sheen = r.chance(0.18);
      for (let step = 0; step < 120 && y < bottom + 4; step++) {
        if (inHair(x, y) || (pts.length && hairZone(x, y))) pts.push([x, y]);
        else if (pts.length > 4 && !inFigure(x, y)) break;
        y += 4;
        // Outward over the shoulders and back, with a slight wave.
        x += drift + (x - crown[0]) * 0.012 + Math.sin(y * 0.04 + k) * 0.5;
        drift *= 0.985;
      }
      if (pts.length < 6) continue;
      const dark = figL(...pts[Math.floor(pts.length / 2)]) < 0.22;
      line(
        r,
        pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1),
        {
          o: sheen ? 0.16 : dark ? r(0.45, 0.62) : r(0.3, 0.45),
          w: r(1.0, 1.6),
          tremor: 0.4,
        },
      );
    }
  }
  // The shadows in her clothes: hatched along the form, crossed in the deepest folds.
  const clothWant = (min) => (x, y) => inFigure(x, y) && !inHair(x, y) && figL(x, y) < min;
  hatch(r, clothWant(0.55), { angle: -1.2, gap: 6.5, o: 0.24, run: [30, 80], step: 3 });
  hatch(r, clothWant(0.4), { angle: 1.35, gap: 6.5, o: 0.2, run: [25, 70], step: 3 });

  // ---- What the capture cannot give: the sampot's hem, her calves, ankles and heels.
  const sideAt = (y) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = 0; x < W; x += 3)
      if (inFigure(x, y)) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
    return [lo, hi];
  };
  const [hl, hr] = sideAt(hemY - 4);
  const cx = (hl + hr) / 2;
  const hemPts = [
    [hl + 2, hemY - 6],
    [cx - (hr - hl) * 0.2, hemY + 4],
    [cx + (hr - hl) * 0.15, hemY + 3],
    [hr - 2, hemY - 7],
  ];
  line(r, hemPts, { o: 0.62, w: 2 });
  line(
    r,
    hemPts.map(([x, y]) => [x + r.normal(1.5), y + r.normal(1.5)]),
    { o: 0.25, w: 1.2 },
  );
  // The last of the sampot's long folds, ending at the hem.
  for (let k = 1; k < 6; k++) {
    const x = hl + ((hr - hl) * k) / 6 + r(-6, 6);
    line(
      r,
      [
        [x + r(-4, 4), hemY - 0.18 * M],
        [x, hemY + 2],
      ],
      { o: 0.3, w: 1.3 },
    );
  }
  const feet = A.feet[1];
  for (const side of [-1, 1]) {
    const x0 = cx + side * 0.055 * M;
    const L = (x, y) => [x0 + x * M, y];
    const calfTop = hemY + 3;
    line(
      r,
      [
        L(-0.034, calfTop),
        L(-0.038, calfTop + 0.08 * M),
        L(-0.022, feet - 0.06 * M),
        L(-0.024, feet - 0.01 * M),
      ],
      { o: 0.55, w: 1.7 },
    );
    line(
      r,
      [
        L(0.034, calfTop),
        L(0.037, calfTop + 0.07 * M),
        L(0.018, feet - 0.06 * M),
        L(0.021, feet - 0.01 * M),
      ],
      { o: 0.55, w: 1.7 },
    );
    // Heel and the edge of the sole, flat on the boards.
    line(
      r,
      [
        L(-0.026, feet - 0.012 * M),
        L(-0.02, feet + 0.004 * M),
        L(0.016, feet + 0.004 * M),
        L(0.022, feet - 0.012 * M),
      ],
      { o: 0.6, w: 1.8 },
    );
    hatch(
      r,
      (x, y) =>
        y > calfTop &&
        y < feet - 0.02 * M &&
        x > x0 + 0.004 * M &&
        x < x0 + 0.032 * M - (y - calfTop) * 0.012,
      { angle: 1.52, gap: 5.5, o: 0.22, run: [30, 70], step: 3 },
    );
  }
  // Her own shadow close round her feet.
  hatch(
    r,
    (x, y) =>
      y > feet - 0.012 * M && y < feet + 0.03 * M && Math.abs(x - cx) < 0.2 * M - (y - feet) * 1.5,
    { angle: 0.1, gap: 5, o: 0.32, run: [60, 160] },
  );

  // ---- The receiver in her right hand at her ear, and its cord back to the empty hook.
  const [wx, wy] = A.wrist;
  const [ex, ey] = A.ear;
  // The earpiece: a black bell-mouthed cylinder held upright at her ear, the hand round it.
  const rec = [
    [ex + 0.0 * M, ey - 0.045 * M],
    [ex + 0.028 * M, ey - 0.05 * M],
    [ex + 0.034 * M, ey - 0.02 * M],
    [ex + 0.03 * M, ey + 0.07 * M],
    [ex + 0.024 * M, ey + 0.11 * M],
    [ex + 0.002 * M, ey + 0.112 * M],
    [ex - 0.006 * M, ey + 0.07 * M],
    [ex - 0.008 * M, ey - 0.02 * M],
  ];
  line(r, [...rec, rec[0]], { o: 0.75, w: 2.1, tremor: 0.4 });
  hatch(r, (x, y) => inPoly(rec, x, y), { angle: 1.35, gap: 2.6, o: 0.62, run: [20, 60], step: 2 });
  // Her fingers round it.
  for (let k = 0; k < 3; k++)
    line(
      r,
      [
        [ex + 0.036 * M, ey + (0.0 + k * 0.022) * M],
        [ex + 0.05 * M, ey + (0.008 + k * 0.022) * M],
        [ex + 0.046 * M, ey + (0.02 + k * 0.022) * M],
      ],
      { o: 0.55, w: 1.6 },
    );
  const cordFrom = [ex + 0.022 * M, ey + 0.115 * M];
  const cord = [
    cordFrom,
    [wx + 0.03 * M, wy + 0.16 * M],
    [wx + 0.07 * M, wy + 0.24 * M],
    [A.hook[0] + 0.04 * M, A.hook[1] + 0.3 * M],
    [A.hook[0] + 0.01 * M, A.hook[1] + 0.1 * M],
    A.hook,
  ];
  line(r, cord, { o: 0.52, w: 1.5, tremor: 0.35 });
  // The hook itself, empty.
  line(
    r,
    [
      [A.hook[0] - 0.02 * M, A.hook[1]],
      [A.hook[0] + 0.01 * M, A.hook[1] - 0.012 * M],
      [A.hook[0] + 0.02 * M, A.hook[1] + 0.004 * M],
    ],
    { o: 0.6, w: 1.8 },
  );

  // ---- The sheet: cartridge paper, the graphite loose on it, smudged at the lower right
  // where the side of a hand dragged through it.
  const sx = cx + 0.4 * M;
  const sy = feet - 0.3 * M;
  const smudge = `<ellipse cx="${sx.toFixed(0)}" cy="${sy.toFixed(0)}" rx="150" ry="44" transform="rotate(-16 ${sx.toFixed(0)} ${sy.toFixed(0)})" fill="${GRAPHITE}" fill-opacity="0.075" filter="url(#smudge)"/><ellipse cx="${(sx + 40).toFixed(0)}" cy="${(sy + 12).toFixed(0)}" rx="70" ry="16" transform="rotate(-16 ${sx.toFixed(0)} ${sy.toFixed(0)})" fill="${GRAPHITE}" fill-opacity="0.06" filter="url(#smudge)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="1536" height="2048" preserveAspectRatio="none">
<defs>
<filter id="tooth" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 0.35 0 0 0 0 0.31 0 0 0 0 0.25 0.2 0 0 0 -0.04"/></filter>
<filter id="fibre" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="3" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0.5 0 0 0 0 0.44 0 0 0 0 0.33 0.16 0 0 0 -0.05"/></filter>
<filter id="pencil" x="0" y="0" width="${W}" height="${H}" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.4 0 0 0 -0.55" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>
<filter id="smudge" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="20"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="#ece4d1"/>
<rect width="${W}" height="${H}" filter="url(#fibre)"/>
<g filter="url(#pencil)" fill="none" stroke="${GRAPHITE}" stroke-linecap="round" stroke-linejoin="round">${out.join("")}</g>
${smudge}
<rect width="${W}" height="${H}" filter="url(#tooth)"/>
</svg>`;
  const scratch = mkdtempSync(join(tmpdir(), "sora-call-"));
  const page = join(scratch, "sheet.html");
  const png = join(scratch, "sheet.png");
  writeFileSync(
    page,
    `<!doctype html><style>html,body{margin:0;width:1536px;height:2048px;overflow:hidden}svg{display:block}</style>${svg}`,
  );
  execFileSync(
    process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--window-size=1536,2048",
      "--virtual-time-budget=30000",
      `--screenshot=${png}`,
      pathToFileURL(page).href,
    ],
    { stdio: "ignore", timeout: 240_000 },
  );
  await sharp(png).jpeg({ quality: 88, mozjpeg: true }).toFile(OUT);
  rmSync(scratch, { recursive: true, force: true });
  console.log(`${OUT}  (${out.length} strokes)`);
}

await main();
