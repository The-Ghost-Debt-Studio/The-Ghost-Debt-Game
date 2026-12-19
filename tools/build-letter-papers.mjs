#!/usr/bin/env node
/**
 * The blank sheets every letter, note and journal in Episode 1 is written on, built on the
 * photographed papers in `art-source/textures/ep1/chanthou-papers` and written to
 * `public/assets/ep1/papers/`:
 *
 *   <sheet>_bc.webp   1024x1320, no writing; its alpha is the sheet's worn, torn or burnt outline
 *   <sheet>_n.webp    512x660 normal map (folds, creases, wax, torn lips)
 *   art_<name>.webp   small ink sketches drawn under the writing, transparent
 *
 * The game writes the words on these itself (src/ui/diegetic/HeldLetter.ts), both for the
 * sheet lying in the world and for the one in Sora's hands, so the two always match.
 * The sheets are described in src/shared/letterPapers.ts.
 *
 * Usage: node tools/build-letter-papers.mjs        (ONLY=tailor,diary,art_jars for some)
 */
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  HAND,
  PAPERS,
  ROOT,
  SCRATCH,
  bump,
  byte,
  clamp01,
  draw,
  fbm,
  fibres,
  lit,
  luminance,
  mix,
  noise2,
  normalMap,
  over,
  random,
  rgb,
  smooth,
  soak,
} from "./lib/paper.mjs";

const OUT = path.join(ROOT, "public/assets/ep1/papers");
mkdirSync(OUT, { recursive: true });

const W = 1024;
const H = 1320;
const N = W * H;
const PRINT = `Baskerville,Georgia,"Khmer MN",serif`;

// ---------------------------------------------------------------- the sheets

const LEDGER = "blank_tally_ledger.jpg";
const SLIP = "blank_tailor_slip.jpg";
const MULBERRY = "blank_trunk_note.jpg";
/** The ledger's unruled right page: the cleanest paper there is. */
const PLAIN = { file: LEDGER, crop: [548, 14, 450, 720] };

/**
 * One sheet. `tone` is the paper's mean colour, `even` how far the photo's own light and dark
 * patches are levelled, `crumple` how much of the mulberry sheet's creasing is pressed in.
 * Edges are [roughness px, kind]; folds run across (`y`) or down (`x`) the sheet, 0..1.
 */
const SHEETS = {
  /** Yay Mey's letter to Phnom Penh: thin laid writing paper, folded in three for the post. */
  letter: {
    seed: 11,
    photo: { ...PLAIN, flop: true },
    tone: [235, 222, 192],
    even: 0.75,
    crumple: 0.16,
    laid: 0.5,
    folds: { y: [1 / 3, 2 / 3] },
    edges: { all: [1.6, "clean"] },
    tide: [{ x: 0.93, y: 0.9, r: 0.2, strength: 0.75 }],
    tears: 5,
    thread: true,
  },
  /** Yay Mey's instructions: a page pulled out of a school exercise book, candle wax on it. */
  arrival: {
    seed: 23,
    photo: { ...PLAIN, flip: true },
    tone: [229, 215, 184],
    even: 0.65,
    crumple: 0.2,
    folds: { y: [0.5], x: [0.5] },
    edges: { all: [1.8, "clean"], left: [15, "torn"] },
    stitches: true,
    wax: [
      [0.885, 0.925, 24],
      [0.938, 0.899, 12],
      [0.842, 0.953, 8],
    ],
    soot: [{ x: 0.13, y: 0.955, r: 0.06, strength: 0.4 }],
  },
  /** The monks' note: handmade mulberry paper with a deckle edge and a vermilion lotus. */
  monks: {
    seed: 37,
    photo: { file: MULBERRY, crop: [110, 20, 700, 902] },
    tone: [226, 206, 168],
    even: 0.85,
    relief: 0.66,
    crumple: 0,
    folds: { y: [0.5] },
    edges: { all: [9, "deckle"] },
    embers: [
      [0.945, 0.372, 8],
      [0.962, 0.402, 5],
    ],
    wax: [[0.085, 0.94, 18]],
    layer: lotusStamp,
  },
  /** The tailor's receipt, 1920: the shop's printed bill, pinned, rained on, one name struck out. */
  tailor: {
    seed: 41,
    photo: { file: SLIP, crop: [0, 0, 860, 1024] },
    tone: [229, 211, 173],
    even: 0.2,
    crumple: 0.08,
    folds: {},
    edges: { all: [2.4, "clean"], bottom: [9, "torn"] },
    layer: tailorPrint,
  },
  /** Sok's burial slip for her: black-edged mourning paper, the corner burnt away. */
  funeral: {
    seed: 53,
    photo: { file: SLIP, crop: [150, 0, 860, 1024], flop: true, flip: true },
    tone: [219, 200, 162],
    even: 0.35,
    crumple: 0.34,
    folds: {},
    edges: { all: [4, "deckle"] },
    tide: [{ x: 0.05, y: 0.06, r: 0.34, strength: 1 }],
    burn: { corner: [1.02, 1.03], reach: 0.23, wander: 0.11 },
    layer: mourningBorder,
  },
  /** Yay Mey's plea to the Neak Ta: lit at the shrine from below, then snatched back. */
  plea: {
    seed: 67,
    photo: { file: MULBERRY, crop: [300, 90, 700, 902], flop: true },
    tone: [221, 199, 160],
    even: 0.85,
    relief: 0.7,
    crumple: 0,
    folds: { y: [0.36] },
    edges: { all: [8, "deckle"] },
    burn: { below: 0.905, reach: 0.055, wander: 0.1 },
    soot: [{ x: 0.82, y: 0.82, r: 0.13, strength: 0.5 }],
  },
  /** Yay Mey's diary: a sewn account book, its gutter on the left. */
  diary: {
    seed: 79,
    photo: { file: LEDGER, crop: [512, 0, 490, 1024] },
    tone: [228, 210, 172],
    even: 0.3,
    crumple: 0.05,
    folds: {},
    edges: { all: [1.6, "clean"], left: [0, "bound"] },
    tide: [{ x: 1.02, y: 0.04, r: 0.16, strength: 0.6 }],
    tears: 3,
  },
  /** Sok's journal, years inside a damp wall: mouldered along the foot, nibbled by silverfish. */
  journal_wall: {
    seed: 83,
    photo: { ...PLAIN },
    tone: [213, 194, 154],
    even: 0.55,
    crumple: 0.3,
    folds: {},
    edges: { all: [3.4, "deckle"], left: [0, "bound"] },
    tide: [
      { x: 0.62, y: 1.16, r: 0.36, strength: 1.1 },
      { x: 1.08, y: 0.2, r: 0.15, strength: 0.7 },
    ],
    bites: 9,
    mould: 0.55,
  },
  /** His last notes, written at the desk by lamplight: the same book, oil and soot on it. */
  journal_desk: {
    seed: 97,
    photo: { ...PLAIN, flip: true },
    tone: [224, 204, 163],
    even: 0.55,
    crumple: 0.2,
    folds: {},
    edges: { all: [2.4, "clean"], left: [0, "bound"] },
    oil: [
      { x: 0.93, y: 0.075, r: 0.075 },
      { x: 0.865, y: 0.035, r: 0.03 },
    ],
    soot: [{ x: 0.95, y: 0.96, r: 0.07, strength: 0.45 }],
  },
  /** The last page of it, whose foot someone tore off. */
  journal_torn: {
    seed: 101,
    photo: { ...PLAIN, flop: true, flip: true },
    tone: [222, 202, 160],
    even: 0.55,
    crumple: 0.42,
    folds: {},
    edges: { all: [2.4, "clean"], left: [0, "bound"], bottom: [60, "ripped"] },
    soot: [{ x: 0.93, y: 0.09, r: 0.06, strength: 0.35 }],
  },
  /** A page of Sora's own sketchbook, for what she writes about a thing she found. */
  sketchbook: {
    seed: 113,
    photo: { ...PLAIN, flop: true },
    tone: [235, 227, 207],
    even: 0.9,
    crumple: 0.05,
    folds: {},
    edges: { all: [1.2, "clean"], left: [0, "bound"] },
  },
};

async function photo({ file, crop, flip, flop }) {
  let image = sharp(path.join(PAPERS, file))
    .extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] })
    .resize(W, H, { fit: "fill", kernel: "lanczos3" });
  if (flip) image = image.flip();
  if (flop) image = image.flop();
  return rgb(image);
}

async function buildSheet(name, spec) {
  const seed = spec.seed * 1009;
  const n = noise2(seed);
  const rough = noise2(seed + 1);
  const grain = random(seed + 2);

  // 1. The photographed paper, its lighting levelled and its colour set.
  const source = await photo(spec.photo);
  const soft = await sharp(source, { raw: { width: W, height: H, channels: 3 } })
    .blur(70)
    .raw()
    .toBuffer();
  const mean = [0, 0, 0];
  for (let i = 0; i < source.length; i++) mean[i % 3] += source[i] / N;
  const bc = new Float32Array(N * 3);
  for (let i = 0; i < source.length; i++) {
    const c = i % 3;
    const level = soft[i] + (mean[c] - soft[i]) * spec.even;
    bc[i] = level + (source[i] - soft[i]) * (spec.relief ?? 1);
    bc[i] *= spec.tone[c] / mean[c];
  }

  // 2. Creases pressed in from the mulberry sheet, whose own photo is crumpled.
  const creaseRgb = await rgb(
    sharp(path.join(PAPERS, MULBERRY))
      .rotate(spec.seed % 2 ? 90 : 270)
      .resize(W, H, { fit: "fill" })
      .blur(1.1),
  );
  const crease = luminance(creaseRgb);
  const creaseSoft = await sharp(Buffer.from(crease), { raw: { width: W, height: H, channels: 1 } })
    .blur(46)
    .extractChannel(0)
    .raw()
    .toBuffer();

  // 3. Height: the fine grain, the creases and the folds.
  const tone = luminance(source);
  const toneSoft = await sharp(Buffer.from(tone), { raw: { width: W, height: H, channels: 1 } })
    .blur(9)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const height = new Float32Array(N);
  const folded = new Float32Array(N);
  const tooth = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const fine = (tone[p] - toneSoft[p]) / 255;
      const press = ((crease[p] - creaseSoft[p]) / 255) * spec.crumple;
      tooth[p] = clamp01(0.5 + fine * 5 + (grain() - 0.5) * 0.35);
      let h = fine * 3 + press * 9 + (grain() - 0.5) * 0.1;
      let worn = 0;
      for (const f of spec.folds.y ?? []) {
        const at = f * H + (fbm(n, x / 90, f * 40, 3) - 0.5) * 7;
        const d = y - at;
        h += bump(d, 5) * -1.7 + bump(d, 26) * -1.4;
        worn = Math.max(worn, bump(d, 2.6) * smooth(0.36, 0.7, fbm(n, x / 23, f * 71, 3)));
      }
      for (const f of spec.folds.x ?? []) {
        const at = f * W + (fbm(n, f * 40, y / 90, 3) - 0.5) * 7;
        const d = x - at;
        h += bump(d, 5) * -1.7 + bump(d, 26) * -1.4;
        worn = Math.max(worn, bump(d, 2.6) * smooth(0.36, 0.7, fbm(n, f * 71, y / 23, 3)));
      }
      height[p] = h;
      folded[p] = worn;
    }

  // 4. Age: cloudy pulp, hand-worn margins, tide marks, mould, foxing, laid lines.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const u = x / W;
      const v = y / H;
      const cloud = fbm(n, x / 210, y / 210, 4) - 0.5;
      const rim = Math.min(x, W - x, y, H - y);
      let k = 1 + cloud * 0.11;
      let warm = 0;
      const browned = Math.exp(-rim / 46) * (0.55 + fbm(n, x / 70, y / 70 + 40, 3) * 0.9);
      k -= browned * 0.15;
      warm += browned * 0.09;
      if (spec.laid) k += Math.sin(y * 1.9) * 0.008 * spec.laid + bump((x % 92) - 46, 1.5) * -0.022;
      for (const t of spec.tide ?? []) {
        const wobble = (fbm(n, x / 120 + 7, y / 120 + 3, 4) - 0.5) * 0.16;
        const d = Math.hypot(u - t.x, (v - t.y) * (H / W)) / t.r + wobble;
        // Later, smaller floods come and go along their edge.
        const ebb = smooth(0.42, 0.66, fbm(n, x / 70 + 31, y / 70 + 17, 3));
        for (const [ring, weight] of [
          [1, 0.55 + ebb * 0.45],
          [0.8 + cloud * 0.12, ebb * 0.6],
        ]) {
          const past = ring - d;
          // A tide dries sharp on its outside and fades away inwards.
          const line = past > 0 ? Math.exp(-past * 26) : Math.exp(past * 150);
          k -= line * 0.17 * t.strength * weight;
          warm += line * 0.15 * t.strength * weight;
        }
        if (d < 1) k -= 0.03 * t.strength;
      }
      let oiled = 1e6;
      for (const t of spec.oil ?? [])
        oiled = Math.min(oiled, Math.hypot(u - t.x, (v - t.y) * (H / W)) / t.r);
      if (oiled < 2) {
        // Lamp oil creeps along the fibres and leaves the paper translucent.
        const d = oiled + (fbm(n, x / 46, y / 46 + 20, 4) - 0.5) * 0.7;
        const wet = smooth(1.25, 0.6, d) * (0.75 + fbm(rough, x / 12, y / 12, 3) * 0.5);
        k -= wet * 0.15;
        warm += wet * 0.13;
      }
      if (spec.mould) {
        const low = smooth(0.8, 1.02, v + (fbm(n, x / 90 + 60, y / 90, 4) - 0.5) * 0.34);
        const spots = smooth(0.56, 0.86, fbm(rough, x / 15, y / 15, 5)) * low;
        k -= (low * 0.1 + spots * 0.3) * spec.mould;
      }
      k += folded[p] * 0.1;
      for (let c = 0; c < 3; c++) bc[p * 3 + c] *= k * (1 + warm * [0.25, -0.35, -1.25][c]);
    }
  over(bc, await draw(`${name}-fibres`, W, H, `0 0 ${W} ${H}`, specks(spec, seed)));

  // 5. What was printed, stamped or drawn on the blank sheet, soaked into it.
  if (spec.layer) {
    const ink = await draw(`${name}-ink`, W, H, `0 0 ${W} ${H}`, spec.layer());
    const wear = new Float32Array(N);
    for (let p = 0; p < N; p++)
      wear[p] = clamp01(
        folded[p] * 0.8 + smooth(0.6, 0.8, fbm(rough, (p % W) / 34, p / W / 34, 3)) * 0.35,
      );
    await soak(bc, ink, W, H, { tooth, wear, gap: 0.34, feather: 1.5, bleed: 0.22 });
  }

  // 6. The outline: cut, deckled, torn, bound or burnt.
  const alpha = new Float32Array(N).fill(1);
  outline(spec, bc, height, alpha, n, rough);
  for (const spot of spec.soot ?? []) soot(spot, bc, rough);

  // 7. Light on all of it, then wax, which lies on top and has its own shine.
  const shade = lit(height, W, H, 0.17);
  for (let p = 0; p < N; p++) for (let c = 0; c < 3; c++) bc[p * 3 + c] *= shade[p];
  for (const [x, y, r] of spec.wax ?? []) waxDrop(bc, height, x * W, y * H, r, n);

  const out = Buffer.alloc(N * 4);
  for (let p = 0; p < N; p++) {
    for (let c = 0; c < 3; c++) out[p * 4 + c] = byte(bc[p * 3 + c]);
    out[p * 4 + 3] = byte(alpha[p] * 255);
  }
  await write(`${name}_bc`, out, W, H, 4, 86);

  const half = new Float32Array(N / 4);
  for (let y = 0; y < H / 2; y++)
    for (let x = 0; x < W / 2; x++) {
      const p = y * 2 * W + x * 2;
      half[(y * W) / 2 + x] = (height[p] + height[p + 1] + height[p + W] + height[p + W + 1]) / 4;
    }
  await write(`${name}_n`, normalMap(half, W / 2, H / 2, 0.42), W / 2, H / 2, 3, 72);
}

async function write(name, pixels, w, h, channels, quality) {
  const info = await sharp(Buffer.from(pixels), { raw: { width: w, height: h, channels } })
    .webp({ quality, alphaQuality: 90, effort: 5, smartSubsample: true })
    .toFile(path.join(OUT, `${name}.webp`));
  console.log(`  ${name}.webp ${w}x${h} ${Math.round(info.size / 1024)} KB`);
}

/** Pulp fibres, foxing, dried tears and the red string's dye, at the sheet's own sharpness. */
function specks(spec, seed) {
  const rand = random(seed + 5);
  let out = fibres(W, H, 620, seed + 6);
  for (let i = 0; i < 46; i++) {
    const r = 0.8 + rand() * rand() * 4.6;
    out += `<circle cx="${(rand() * W).toFixed(1)}" cy="${(rand() * H).toFixed(1)}" r="${r.toFixed(1)}" fill="#8a5426" fill-opacity="${(0.08 + rand() * 0.2).toFixed(2)}"/>`;
  }
  for (let i = 0; i < (spec.tears ?? 0); i++) {
    // Where a drop dried: cockled paper, a pale middle and a faint brown ring.
    const x = W * (0.2 + rand() * 0.66);
    const y = H * (0.6 + rand() * 0.32);
    const r = 13 + rand() * 15;
    out += `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${r.toFixed(1)}" ry="${(r * (0.74 + rand() * 0.2)).toFixed(1)}" transform="rotate(${(rand() * 90).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})" fill="#fff8e6" fill-opacity="0.13" stroke="#94683a" stroke-opacity="0.1" stroke-width="3.4"/><path d="M${(x - r).toFixed(1)} ${y.toFixed(1)}q${(r * 0.2).toFixed(1)} ${(r * 0.95).toFixed(1)} ${(r * 1.2).toFixed(1)} ${(r * 0.9).toFixed(1)}" fill="none" stroke="#94683a" stroke-opacity="0.2" stroke-width="1.3"/>`;
  }
  if (spec.thread) {
    // The bundle was tied with red string: its dye came off in the damp, once each way.
    const wander = (across) => {
      let d = "";
      const span = across ? W : H;
      for (let s = 0; s <= 24; s++) {
        const along = (s / 24) * span;
        const off = (rand() - 0.5) * 3.4;
        d += `${s ? "L" : "M"}${(across ? along : W * 0.957 + off).toFixed(1)} ${(across ? H * 0.957 + off : along).toFixed(1)}`;
      }
      return d;
    };
    for (const across of [true, false])
      out += `<path d="${wander(across)}" fill="none" stroke="#a03324" stroke-opacity="0.11" stroke-width="13" stroke-linecap="round"/><path d="${wander(across)}" fill="none" stroke="#8c2419" stroke-opacity="0.2" stroke-width="3" stroke-dasharray="61 37 18 90 143 22 9 64 88 130" stroke-linecap="round"/>`;
  }
  return out;
}

function outline(spec, bc, height, alpha, n, rough) {
  const bites = [];
  const rand = random(spec.seed * 31);
  for (let i = 0; i < (spec.bites ?? 0); i++) {
    const r = 6 + rand() * 15;
    const side = i % 3;
    bites.push(
      side === 0
        ? [W - rand() * 5, H * (0.08 + rand() * 0.86), r]
        : side === 1
          ? [W * (0.12 + rand() * 0.84), H - rand() * 5, r]
          : [W * (0.93 + rand() * 0.05), H * (0.1 + rand() * 0.8), 2 + rand() * 3.4],
    );
  }
  const side = (key) => spec.edges[key] ?? spec.edges.all;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let inside = 1e6; // px from the nearest edge, negative off the sheet
      let kind = "clean";
      const test = (d, along, key) => {
        const [amp, how] = side(key);
        const seedY = { left: 11, right: 29, top: 47, bottom: 83 }[key];
        const wander =
          how === "ripped"
            ? fbm(n, along / 190, seedY, 4) * amp * 1.5 + fbm(rough, along / 14, seedY, 3) * 13
            : how === "bound"
              ? -6
              : fbm(rough, along / (how === "torn" ? 34 : 24), seedY, 4) * amp;
        const gap = d - wander - (how === "clean" ? 1 : 0);
        if (gap < inside) {
          inside = gap;
          kind = how;
        }
      };
      test(x, y, "left");
      test(W - 1 - x, y, "right");
      test(y, x, "top");
      test(H - 1 - y, x, "bottom");
      // Corners worn round (the bound ones are sewn in).
      const cx = Math.max(0, 15 - Math.min(side("left")[1] === "bound" ? 99 : x, W - 1 - x));
      const cy = Math.max(0, 15 - Math.min(y, H - 1 - y));
      if (cx && cy) inside = Math.min(inside, 15 - Math.hypot(cx, cy));
      for (const [bx, by, r] of bites) {
        const d = Math.hypot(x - bx, y - by) - r - (fbm(rough, x / 5, y / 5, 2) - 0.5) * 5;
        if (d < inside) {
          inside = d;
          kind = "bite";
        }
      }
      const i = p * 3;
      if (kind === "torn" || kind === "ripped") {
        // A tear pulls the paper apart in its thickness: a pale, fluffy lip of bare pulp.
        const lip = smooth(15, 3, inside + fbm(rough, x / 6, y / 6, 3) * 12);
        for (let c = 0; c < 3; c++) bc[i + c] = mix(bc[i + c], [243, 234, 212][c], lip * 0.7);
        height[p] -= lip * 1.3;
      } else if (kind !== "bound") {
        const thin = smooth(5, 0, inside);
        for (let c = 0; c < 3; c++) bc[i + c] *= 1 - thin * [0.16, 0.22, 0.3][c];
      }
      if (side("left")[1] === "bound") gutter(bc, height, x, y, p, n);
      if (spec.stitches) stitchHole(bc, height, alpha, x, y, p);
      alpha[p] = Math.min(alpha[p], smooth(-0.8, 0.8, inside));

      if (spec.burn || spec.embers) burn(spec, bc, height, alpha, x, y, p, n, rough);
    }
}

/** The fold of the book: the page turns down into shadow, with the sewing at its root. */
function gutter(bc, height, x, y, p, n) {
  if (x > 130) return;
  const k = 1 - 0.52 * Math.exp(-x / 15) - 0.16 * Math.exp(-x / 52);
  for (let c = 0; c < 3; c++) bc[p * 3 + c] *= k * (c === 2 ? 0.98 : 1);
  height[p] -= Math.exp(-x / 26) * 5;
  // Linen thread, in long stitches through the fold.
  const along = y % 264;
  if (along < 40 || along > 244) return;
  const d = x - 5.5 - Math.sin(y / 60) * 0.9;
  const thread = bump(d, 2.5);
  const twist = 0.78 + 0.22 * Math.sin((y + x * 2) * 0.9) + (n(x, y / 4) - 0.5) * 0.2;
  for (let c = 0; c < 3; c++)
    bc[p * 3 + c] = mix(bc[p * 3 + c], [196, 178, 140][c] * twist, thread * 0.9);
}

/** Where the exercise book's staples and thread pulled through the torn-out page. */
function stitchHole(bc, height, alpha, x, y, p) {
  if (x > 70) return;
  for (const at of [0.17, 0.34, 0.5, 0.66, 0.83]) {
    const d = Math.hypot((x - 31) * 1.5, (y - at * H) * 0.62);
    if (d > 26) continue;
    alpha[p] = Math.min(alpha[p], smooth(3.6, 5.6, d));
    for (let c = 0; c < 3; c++) bc[p * 3 + c] *= 1 - bump(d - 7, 5) * [0.16, 0.24, 0.32][c];
    height[p] += bump(d - 8, 3.5) * 1.5;
  }
}

/** Burnt away past the front; charred, then scorched, then toasted on this side of it. */
function burn(spec, bc, height, alpha, x, y, p, n, rough) {
  let d = 1e6; // px still left before the fire
  if (spec.burn) {
    const b = spec.burn;
    const wander =
      (fbm(n, x / 150, y / 150 + 9, 4) - 0.5) * b.wander * W * 1.7 +
      (fbm(rough, x / 13, y / 13, 3) - 0.5) * 17;
    d = b.corner
      ? Math.hypot(x - b.corner[0] * W, y - b.corner[1] * H) - b.reach * W + wander
      : (b.below + b.reach) * H - y + wander;
  }
  for (const [ex, ey, r] of spec.embers ?? []) {
    const gap = Math.hypot(x - ex * W, y - ey * H) - r + (fbm(rough, x / 6, y / 6, 3) - 0.5) * 6;
    d = Math.min(d, gap * 4.2);
  }
  if (d > 190) return;
  const i = p * 3;
  const toast = Math.exp(-Math.max(0, d) / 62) * (0.75 + fbm(n, x / 40, y / 40, 3) * 0.5);
  const brown = smooth(58, 12, d);
  const char = smooth(20, 5, d + (rough(x / 5, y / 5) - 0.5) * 9);
  for (let c = 0; c < 3; c++) {
    let v = bc[i + c] * (1 - clamp01(toast) * [0.14, 0.27, 0.46][c]);
    v = mix(v, [92, 52, 25][c] * (0.7 + fbm(rough, x / 9, y / 9, 3) * 0.6), brown * 0.82);
    v = mix(v, [25, 20, 17][c] * (0.7 + rough(x / 2.3, y / 2.3) * 0.7), char);
    bc[i + c] = v;
  }
  height[p] += char * (rough(x / 4, y / 4) - 0.5) * 3.4 + brown * (n(x / 11, y / 11) - 0.5) * 2;
  alpha[p] = Math.min(alpha[p], smooth(-0.8, 0.9, d));
}

/** A thumb's smear of lamp soot. */
function soot({ x: cx, y: cy, r, strength }, bc, rough) {
  const x0 = Math.max(0, Math.floor((cx - r * 1.6) * W));
  const x1 = Math.min(W, Math.ceil((cx + r * 1.6) * W));
  const y0 = Math.max(0, Math.floor(cy * H - r * 1.6 * W));
  const y1 = Math.min(H, Math.ceil(cy * H + r * 1.6 * W));
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const dx = (x - cx * W) / (r * W);
      const dy = (y - cy * H) / (r * W);
      const along = dx * 0.8 + dy * 0.6;
      const across = -dx * 0.6 + dy * 0.8;
      const d = Math.hypot(along, across * 1.55);
      // The ridges of the thumb that left it.
      const ridge = 0.88 + 0.12 * Math.sin(Math.hypot(along + 0.9, across) * 38);
      const a =
        smooth(1, 0.2, d + (fbm(rough, x / 22, y / 22, 3) - 0.5) * 0.7) * ridge * strength * 0.8;
      const i = (y * W + x) * 3;
      for (let c = 0; c < 3; c++) bc[i + c] = mix(bc[i + c], [52, 42, 34][c], a);
    }
}

/** A drop of beeswax: a low dome, thin at its rim, that darkens the paper around it. */
function waxDrop(bc, height, cx, cy, r, n) {
  const R = Math.ceil(r * 1.9);
  const top = (x, y) => {
    const a = Math.atan2(y - cy, x - cx);
    const d = Math.hypot(x - cx, y - cy) / (r * (1 + (n(a * 1.3 + 9, r) - 0.5) * 0.36));
    return d >= 1 ? 0 : Math.pow(1 - d * d, 0.42) * 8 * (r / 24) - bump(d, 0.4) * 1.3 * (r / 24);
  };
  for (let y = Math.floor(cy - R); y <= cy + R; y++)
    for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      const i = (y * W + x) * 3;
      const h = top(x, y);
      const ring = smooth(1.75, 0.95, Math.hypot(x - cx, y - cy) / r);
      for (let c = 0; c < 3; c++) bc[i + c] *= 1 - ring * [0.07, 0.11, 0.2][c];
      if (h <= 0) {
        const shadow = top(x - 4, y - 5) > 0 ? 0.28 : 0;
        for (let c = 0; c < 3; c++) bc[i + c] *= 1 - shadow;
        continue;
      }
      height[y * W + x] += h * 0.7;
      const nx = -(top(x + 1, y) - top(x - 1, y)) / 2;
      const ny = -(top(x, y + 1) - top(x, y - 1)) / 2;
      const len = Math.hypot(nx, ny, 1);
      const facing = Math.max(0, (-nx * 0.5 - ny * 0.6 + 0.62) / len);
      const shine = Math.pow(Math.max(0, (-nx * 0.36 - ny * 0.42 + 0.83) / len), 30);
      const body = smooth(0, 2.4, h) * 0.84;
      for (let c = 0; c < 3; c++)
        bc[i + c] = mix(
          bc[i + c],
          [214, 178, 104][c] * (0.5 + facing * 0.72) + shine * 88,
          body + shine * 0.1,
        );
    }
}

// ---------------------------------------------------------------- printed and stamped

/** Vermilion lotus, stamped a little unevenly, at the head of the monks' note. */
function lotusStamp() {
  const petal = (a, len, wide) =>
    `<path transform="rotate(${a})" d="M0 0C${-wide} ${-len * 0.45} ${-wide * 0.7} ${-len * 0.82} 0 ${-len}C${wide * 0.7} ${-len * 0.82} ${wide} ${-len * 0.45} 0 0Z"/>`;
  return `
    <g fill="none" stroke="#a5331f" stroke-linejoin="round" opacity="0.82">
      <g transform="translate(512 96)" stroke-width="3.2">
        ${[-74, -49, 49, 74].map((a) => petal(a, 50, 15)).join("")}
        ${[-25, 25].map((a) => petal(a, 60, 17)).join("")}${petal(0, 66, 18)}
        <path d="M-64 8Q0 30 64 8M-46 18Q0 36 46 18" stroke-width="2.6"/>
      </g>
      <g stroke-width="2.4">
        <path d="M150 92H416M608 92H874M170 100H398M626 100H854"/>
        <path d="M130 96l10-9 10 9-10 9zM874 96l10-9 10 9-10 9z" fill="#a5331f"/>
        <path d="M150 1256H470M554 1256H874M496 1256l16-13 16 13-16 13z"/>
      </g>
    </g>`;
}

/** The shop's printed bill head, its paid stamp, and the customer's name struck out. */
function tailorPrint() {
  return `
    <g fill="#3b2a1c" text-anchor="middle" font-family='${PRINT}'>
      <text x="512" y="92" font-size="35" letter-spacing="2.2" font-weight="600">ATELIER DE COUTURE · KAMPONG SPEU</text>
      <text x="512" y="140" font-size="31">ហាងកាត់ដេរ · កំពង់ស្ពឺ</text>
      <g stroke="#3b2a1c" fill="none"><path d="M112 168H912" stroke-width="3.4"/><path d="M112 175H912" stroke-width="1.2"/></g>
      <text x="112" y="1216" font-size="24" font-style="italic" text-anchor="start" opacity="0.8">Livré pour :</text>
      <path d="M232 1220H590" stroke="#3b2a1c" stroke-width="1.4" stroke-dasharray="2 5" opacity="0.7"/>
    </g>
    <g fill="#15100c">
      <text x="240" y="1208" font-size="56" font-weight="700" font-family="Khmer MN">ច</text>
      <path d="M290 1188C350 1180 420 1196 566 1183L572 1204C470 1212 380 1199 296 1210Z"/>
      <path d="M284 1200C380 1190 470 1204 584 1192" stroke="#15100c" stroke-width="13" fill="none" stroke-linecap="round"/>
      <path d="M566 1196L604 1190" stroke="#15100c" stroke-width="5" stroke-linecap="round" opacity="0.7"/>
    </g>
    <g transform="translate(782 1206) rotate(-9)" fill="none" stroke="#8e2a20" opacity="0.74">
      <ellipse rx="122" ry="58" stroke-width="4.4"/><ellipse rx="111" ry="48" stroke-width="1.7"/>
      <g fill="#8e2a20" stroke="none" text-anchor="middle" font-family='${PRINT}' font-weight="700">
        <text y="-19" font-size="17" letter-spacing="2">KAMPONG SPEU</text>
        <text y="14" font-size="36" letter-spacing="7">PAYÉ</text>
        <text y="36" font-size="17" letter-spacing="2">AOÛT 1920</text>
      </g>
    </g>`;
}

/** The black edge of mourning paper, worn and uneven. */
function mourningBorder() {
  return `
    <g fill="none" stroke="#1b1512">
      <rect x="40" y="40" width="944" height="1240" stroke-width="16" opacity="0.86"/>
      <rect x="58" y="58" width="908" height="1204" stroke-width="2" opacity="0.6"/>
    </g>`;
}

// ---------------------------------------------------------------- ink sketches

const ART_W = 800;
/** Each is [height, drawing]: iron-gall pen work, wobbled by the hand that drew it. */
const ART = {
  shrine: [330, shrineSketch],
  candles: [270, candleSketch],
  river: [290, riverSketch],
  chest: [330, chestSketch],
  jars: [290, jarSketch],
  offerings: [220, offeringSketch],
  incense: [270, incenseSketch],
  hairpin: [210, hairpinSketch],
};

/** A pen line gone over twice, as one sketches. */
function pen(d, width = 3, opacity = 0.9, colour = "#23170e") {
  return `<path d="${d}" stroke="${colour}" stroke-width="${width}" opacity="${opacity}"/><path d="${d}" stroke="${colour}" stroke-width="${width * 0.45}" opacity="${opacity * 0.55}" transform="translate(1.6 -1.3)"/>`;
}

function hatch(x, y, w, h, step, lean, opacity = 0.5) {
  let d = "";
  for (let k = 0; k <= w; k += step) d += `M${x + k} ${y}l${lean} ${h}`;
  return `<path d="${d}" stroke="#23170e" stroke-width="1.5" opacity="${opacity}"/>`;
}

function shrineSketch() {
  const trunk = (x, w, lean) =>
    pen(`M${x} 312C${x + lean} 210 ${x - lean} 110 ${x + lean * 0.6} 8`, 2.8, 0.75) +
    pen(`M${x + w} 312C${x + w + lean} 200 ${x + w - lean * 0.4} 110 ${x + w + lean} 8`, 2.2, 0.6) +
    hatch(x + w * 0.5, 60, w * 0.5, 200, 7, lean * 0.2, 0.3);
  return `
    ${trunk(60, 44, 12)}${trunk(176, 24, -9)}${trunk(618, 30, 10)}${trunk(704, 50, -12)}
    ${pen("M-4 302C120 290 250 312 400 304S690 292 804 306", 2.6, 0.8)}
    ${pen("M318 148L400 66L482 148", 4)}${pen("M300 152C330 140 350 146 400 146S476 140 500 152", 3.2)}
    ${pen("M296 154q-14-4-20-18M504 154q14-4 20-18M400 66V40", 2.6)}
    ${hatch(336, 112, 128, 32, 9, 8, 0.42)}
    ${pen("M330 154V232H470V154", 3.4)}${pen("M368 232V176Q400 152 432 176V232", 2.8)}
    <path d="M372 230V180Q400 158 428 180V230Z" fill="#23170e" opacity="0.72"/>
    ${pen("M316 234H484M326 246H474", 3.4)}${pen("M344 248V304M456 248V304M400 248V300", 3.2)}
    ${hatch(330, 236, 142, 9, 8, -3, 0.5)}
    ${pen("M530 268h66v34h-66zM526 268q37-26 74 0M556 284h14", 3)}${hatch(532, 272, 60, 28, 8, 5, 0.4)}
    ${pen("M512 262q-10-12 0-24M520 250q-6-8 2-18", 1.8, 0.45)}
    ${pen("M22 306q10-24 4-40M36 306q-2-18 12-30M646 306q8-18 2-34M658 306q2-14 12-24", 1.9, 0.6)}`;
}

function candleSketch() {
  const years = ["១៩១០", "១៩១១", "១៩២០", "?"];
  let out = pen("M60 232C220 226 520 238 742 230", 2.6, 0.75);
  years.forEach((year, k) => {
    const x = 130 + k * 180;
    const top = [128, 112, 96, 62][k];
    out += pen(`M${x - 21} 228V${top}Q${x} ${top - 10} ${x + 21} ${top}V228`, 3.2);
    out += hatch(x + 4, top + 8, 14, 216 - top, 5, 3, 0.42);
    out += pen(`M${x - 13} ${top + 2}q3 26 8 2M${x + 6} ${top + 1}q4 34 9 4`, 1.9, 0.7);
    out += pen(`M${x} ${top - 6}V${top - 18}`, 3.2);
    if (k < 3)
      out += pen(
        `M${x} ${top - 22}C${x + 15} ${top - 40} ${x - 14} ${top - 52} ${x + 5} ${top - 78}`,
        1.9,
        0.42,
      );
    else
      out += `<path d="M${x} ${top - 56}C${x + 19} ${top - 32} ${x + 15} ${top - 16} ${x} ${top - 13}C${x - 15} ${top - 16} ${x - 19} ${top - 32} ${x} ${top - 56}Z" fill="#a43a1c" opacity="0.5"/>${pen(`M${x} ${top - 56}C${x + 19} ${top - 32} ${x + 15} ${top - 16} ${x} ${top - 13}C${x - 15} ${top - 16} ${x - 19} ${top - 32} ${x} ${top - 56}Z`, 2.6, 0.9, "#7d2513")}`;
    out += `<text x="${x}" y="264" font-size="27" text-anchor="middle" fill="#23170e" stroke="none" opacity="0.86" font-family='${HAND}'>${year}</text>`;
  });
  return out;
}

function riverSketch() {
  const seals = [
    [86, 206, "I"],
    [242, 108, "II"],
    [402, 168, "III"],
    [560, 92, "IV"],
    [712, 158, "V"],
  ];
  const bank = (off) =>
    `M-4 ${232 + off}C40 ${236 + off} 120 ${206 + off} 168 ${150 + off}S300 ${76 + off} 340 ${130 + off}S470 ${200 + off} 500 ${128 + off}S640 ${56 + off} 668 ${128 + off}S750 ${178 + off} 804 ${150 + off}`;
  return `
    ${pen(bank(-13), 3.2, 0.85)}${pen(bank(15), 2.8, 0.75)}
    <path d="${bank(1)}" stroke="#38506a" stroke-width="13" opacity="0.2"/>
    ${pen("M196 128q14-8 22-2M330 118q10 8 20 2M470 186q14 2 20-8M636 78q12-6 20 2M60 232q14 2 24-4", 1.8, 0.5)}
    ${seals
      .map(
        ([x, y, mark], k) => `
      <circle cx="${x}" cy="${y}" r="35" fill="#e8d9b4" opacity="0.72"/>
      ${pen(`M${x + 35} ${y}A35 35 0 1 1 ${x + 34} ${y - 5}`, 3.6, 0.9, "#8a2a1b")}
      ${pen(`M${x + 27} ${y}A27 27 0 1 1 ${x + 26} ${y - 4}`, 1.6, 0.6, "#8a2a1b")}
      <text x="${x}" y="${y + 12}" font-size="34" text-anchor="middle" fill="#7d2516" stroke="none" font-family='${PRINT}'>${mark}</text>
      ${k === 0 ? pen(`M${x - 50} ${y + 8}C${x - 46} ${y - 62} ${x + 62} ${y - 56} ${x + 50} ${y + 10}C${x + 38} ${y + 62} ${x - 52} ${y + 52} ${x - 50} ${y + 2}`, 2.4, 0.75) : ""}`,
      )
      .join("")}
    ${pen("M24 120l26-34 26 34M30 118v36h40v-36M44 154v-20h12v20", 2.4, 0.8)}
    ${pen("M286 250q10-32 2-54M300 252q-2-28 16-44M288 198q-14-6-24 4M290 198q10-14 24-10M620 226q8-28 0-48M620 178q-14-4-22 6M622 178q10-12 22-6", 2, 0.6)}`;
}

function chestSketch() {
  return `
    ${pen("M96 292H452M96 292V168L136 128H492L452 168H96M452 292V168M452 292L492 246V128", 3.8)}
    ${pen("M96 196H452L492 156M96 178H452", 2.2, 0.7)}
    ${pen("M150 292V168L188 128M176 292V168L214 128M378 292V168L416 128M404 292V168L442 128", 2.8, 0.85)}
    ${hatch(102, 206, 44, 82, 9, 0, 0.3)}${hatch(182, 206, 190, 82, 10, 3, 0.24)}${hatch(410, 206, 38, 82, 8, 0, 0.36)}
    ${pen("M254 190h44v54h-44zM276 210a6 6 0 1 1-.1 0M276 220v14", 3)}
    <path d="M273 218h6v18h-6z" fill="#23170e" opacity="0.8"/>
    ${[160, 388].map((x) => [214, 246, 278].map((y) => `<circle cx="${x + 3}" cy="${y}" r="3.4" fill="#23170e" stroke="none" opacity="0.75"/>`).join("")).join("")}
    ${pen("M30 310H530M14 324H548", 2, 0.5)}
    ${pen("M712 190A88 88 0 1 1 711 180", 4.2, 0.9, "#6d3a1a")}${pen("M698 190A74 74 0 1 1 697 182", 1.9, 0.65, "#6d3a1a")}
    ${Array.from({ length: 8 }, (_, k) => `<path transform="translate(624 190) rotate(${k * 45})" d="M0-26C-15-40-12-58 0-68C12-58 15-40 0-26Z" stroke="#6d3a1a" stroke-width="2.4" opacity="0.85"/>`).join("")}
    ${pen("M648 190A24 24 0 1 1 647.5 186", 2.8, 0.9, "#6d3a1a")}
    ${hatch(640, 226, 50, 26, 8, -10, 0.3)}`;
}

function jarSketch() {
  const jar = (x) => `
    ${pen(`M${x - 34} 48H${x + 34}M${x - 30} 48C${x - 30} 66 ${x - 26} 70 ${x - 30} 76C${x - 92} 104 ${x - 84} 190 ${x - 42} 226H${x + 42}C${x + 84} 190 ${x + 92} 104 ${x + 30} 76C${x + 26} 70 ${x + 30} 66 ${x + 30} 48`, 3.6)}
    ${pen(`M${x - 34} 48Q${x} 34 ${x + 34} 48Q${x} 60 ${x - 34} 48`, 2.4, 0.8)}
    ${pen(`M${x - 70} 116Q${x} 134 ${x + 70} 116M${x - 72} 126Q${x} 144 ${x + 72} 126`, 1.7, 0.5)}
    ${hatch(x + 30, 96, 36, 106, 7, -7, 0.36)}`;
  const label = (x, text) =>
    `<text x="${x}" y="272" font-size="27" text-anchor="middle" fill="#23170e" stroke="none" opacity="0.88" font-family='${HAND}'>${text}</text>`;
  return `
    ${jar(132)}${jar(368)}${jar(664)}
    ${pen("M20 232C160 226 340 238 486 230M556 232C640 228 720 236 788 230", 2.4, 0.65)}
    ${pen("M20 8H486M44 8V30M462 8V30M20 16H486", 2.6, 0.6)}
    ${pen("M560 36L664 2L772 36", 2.8, 0.7)}${hatch(590, 18, 150, 12, 9, 4, 0.35)}
    ${pen("M112 170a15 15 0 1 1 .1 4M142 171h28", 4, 0.95, "#8a2a1b")}
    ${pen("M332 170h74M344 160v20M394 160v20", 4, 0.95, "#8a2a1b")}
    ${pen("M630 168h56M686 168v24M670 168v18M654 168v12", 4, 0.95, "#8a2a1b")}
    ${label(132, "១")}${label(368, "២")}${label(664, "៣")}`;
}

function offeringSketch() {
  const flower = (x, y, s) =>
    Array.from(
      { length: 9 },
      (_, k) =>
        `<path transform="translate(${x} ${y}) rotate(${k * 40}) scale(${s})" d="M0-8C-9-16-9-28 0-34C9-28 9-16 0-8Z" fill="#c98a1c" fill-opacity="0.34" stroke="#23170e" stroke-width="2.2"/>`,
    ).join("") +
    `<circle cx="${x}" cy="${y}" r="${9 * s}" fill="#23170e" opacity="0.5" stroke="none"/>`;
  return `
    ${pen("M40 96Q130 124 220 96C216 160 184 186 130 186S44 160 40 96Q130 70 220 96", 3.6)}
    ${pen("M66 98Q96 88 126 98T190 96M84 108Q112 100 140 108", 1.9, 0.6, "#38506a")}${hatch(160, 122, 40, 50, 8, -12, 0.36)}
    ${pen("M130 22q-13 22 0 30q13-8 0-30", 2.6, 0.8, "#38506a")}
    ${pen("M320 92H480M320 170H480M332 92V170M468 92V170", 3.4)}
    ${Array.from({ length: 9 }, (_, k) => pen(`M334 ${100 + k * 8}Q400 ${106 + k * 8} 466 ${99 + k * 8}`, 1.8, 0.62)).join("")}
    ${pen("M466 160C520 172 512 204 556 196", 2, 0.75)}
    ${flower(628, 118, 1.25)}${flower(706, 142, 1.05)}${flower(672, 74, 0.95)}
    ${pen("M640 160q10 30 34 34M700 172q-8 18-24 24", 2.4, 0.7)}
    ${pen("M30 204C240 198 560 210 770 202", 1.8, 0.4)}`;
}

function incenseSketch() {
  const stick = (x) =>
    `${pen(`M${x} 70V166`, 6.5, 0.85, "#4a2c1a")}${pen(`M${x} 166V204`, 3.4, 0.9, "#8a2a1b")}<circle cx="${x}" cy="66" r="4.6" fill="#b1431f" opacity="0.9"/>${pen(`M${x} 56C${x + 11} 42 ${x - 10} 32 ${x + 3} 12`, 1.7, 0.4)}`;
  const pot = (x) =>
    `${pen(`M${x - 58} 190Q${x} 206 ${x + 58} 190C${x + 54} 232 ${x + 30} 244 ${x} 244S${x - 54} 232 ${x - 58} 190Q${x} 176 ${x + 58} 190`, 3.4)}${hatch(x + 14, 204, 30, 32, 7, -7, 0.4)}`;
  return `
    ${[104, 132, 160].map(stick).join("")}${pot(132)}
    ${[386, 414].map(stick).join("")}${pot(400)}
    ${stick(668)}${pot(668)}
    ${pen("M318 48L482 232M480 44L322 236", 6, 0.82, "#97291b")}`;
}

function hairpinSketch() {
  return `
    ${pen("M70 120C180 108 300 116 452 106", 4.2)}${pen("M70 128C180 118 300 126 452 114L470 109L452 106", 2.2, 0.75)}
    <g transform="translate(70 124) rotate(-94)" stroke="#23170e" stroke-width="2.8">
      <path d="M0 0C-26-12-30-38 0-62C30-38 26-12 0 0Z"/><path d="M0 0C-40-4-50-22-40-44C-18-40-6-22 0 0ZM0 0C40-4 50-22 40-44C18-40 6-22 0 0Z"/><path d="M0-8V-46" stroke-width="1.6"/>
    </g>
    ${pen("M540 62C600 40 690 40 752 62C762 80 762 92 752 104H540C530 92 530 80 540 62", 3.4)}
    ${pen("M548 94H744", 1.8, 0.6)}
    ${Array.from({ length: 20 }, (_, k) => pen(`M${546 + k * 10.6} 104V${k === 7 || k === 8 ? 124 : 166 + Math.sin(k) * 2}`, 2.4, 0.82)).join("")}
    ${pen("M600 76q14-12 28 0t28 0t28 0", 1.9, 0.6)}`;
}

async function buildArt(name, [height, sketch]) {
  const svg = `
    <defs><filter id="hand" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.015" numOctaves="2" seed="${name.length * 7}" result="w"/>
      <feDisplacementMap in="SourceGraphic" in2="w" scale="7" xChannelSelector="R" yChannelSelector="G"/>
    </filter></defs>
    <g filter="url(#hand)" fill="none" stroke-linecap="round" stroke-linejoin="round">${sketch()}</g>`;
  const pixels = await draw(`art-${name}`, ART_W, height, `0 0 ${ART_W} ${height}`, svg);
  await write(`art_${name}`, pixels, ART_W, height, 4, 84);
}

const only = process.env.ONLY?.split(",");
const wanted = (name) => !only || only.includes(name);
try {
  const jobs = [
    ...Object.entries(ART)
      .filter(([name]) => wanted(`art_${name}`))
      .map(
        ([name, art]) =>
          () =>
            buildArt(name, art),
      ),
    ...Object.entries(SHEETS)
      .filter(([name]) => wanted(name))
      .map(
        ([name, spec]) =>
          () =>
            buildSheet(name, spec),
      ),
  ];
  // A few at a time: each starts its own Chrome.
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) await job();
    }),
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  // Chrome may still be letting go of its profile folder.
  rmSync(SCRATCH, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
