/**
 * Makes canvas text in the handwriting fonts (Patrick Hand, Freehand) look written
 * rather than typeset. Each letter (each syllable in Khmer) is drawn on its own,
 * a little off: the baseline wanders, lines drift uphill, letters lean and vary in
 * size, and the ink thins as the pen runs dry until the next dip. Two of the same
 * letter never come out identical, which is what gives a font away.
 *
 * Layout is unchanged: letters keep the font's advances (kerning included), so text
 * wraps and measures exactly as before. Every variation is seeded from where the line
 * is on the page, so repainting a page (or writing an entry in letter by letter)
 * draws the same hand every time.
 *
 * Speed: the browser rasterises a glyph once per transform and reuses it after. A
 * letter's shape (lean, tilt, width, height) is therefore one of a few fixed SHAPES
 * rather than free-floating; only its position moves freely, and pen pressure is a
 * second fill a hair to the side, not an outline (strokeText is never cached). Free
 * transforms and outlines made a fresh page of the letter cost 30-90 ms to raster.
 */

/** Fonts that get the written treatment; anything else draws as normal. */
const HAND_FONT_RE = /Patrick Hand|Freehand/;
const KHMER_RE = /[ក-៿]/;
const COENG = "្";
/** Khmer dependent vowels, signs and joiners: they belong to the syllable before. */
const KHMER_ATTACHED_RE = /^[឴-៓៝‌‍]/;
const SPACE_RE = /^\s+$/;

export interface HandStyle {
  /** 0 draws the font as is; 1 is a natural hand. */
  jitter: number;
  /** Extra weight where the pen presses (0 = none, 1 = a natural hand). */
  weight: number;
  /** How far the ink thins before the pen is dipped again (0 = a steady pen). */
  dip: number;
}

export const DEFAULT_HAND: HandStyle = { jitter: 1, weight: 1, dip: 0.16 };

/**
 * The shapes a letter can come out in: lean, tilt, width and height, each in [-0.5, 0.5]
 * of its full range. Few enough that every letter's few rasters are soon cached.
 */
const SHAPES: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 0, 0],
  [0.4, -0.3, -0.2, 0.3],
  [-0.3, 0.4, 0.3, -0.2],
  [0.2, 0.2, -0.4, -0.4],
  [-0.45, -0.2, 0.15, 0.45],
  [0.3, 0.45, 0.45, 0.1],
];
/** Every letter leans forward a little, the way a wrist writes. */
const LEAN = 0.022;

const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

/**
 * Splits text into the pieces a hand writes as one: a Latin letter, or a whole Khmer
 * syllable. Grapheme clusters alone are not enough for Khmer: a consonant written
 * beneath another (after the coeng sign) shapes with the one above, so the two must
 * stay together or the subscript would draw on its own, detached.
 */
export function inkClusters(text: string): string[] {
  const parts = segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : [...text];
  const out: string[] = [];
  for (const part of parts) {
    const last = out.length - 1;
    if (last >= 0 && (out[last].endsWith(COENG) || KHMER_ATTACHED_RE.test(part))) out[last] += part;
    else out.push(part);
  }
  return out;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A stable random number in [0, 1) for (seed, index, channel). */
function noise(seed: number, index: number, channel: number): number {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(channel + 7, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 1D value noise in [-1, 1]: the slow wander of a baseline. */
function wander(seed: number, t: number, channel: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const s = f * f * (3 - 2 * f);
  const a = noise(seed, i, channel) * 2 - 1;
  const b = noise(seed, i + 1, channel) * 2 - 1;
  return a + (b - a) * s;
}

// Advances, measured once per font and cached: a pair's width minus the second
// letter's gives the first letter's advance with the kerning between them.
const widths = new Map<string, Map<string, number>>();
/** The context's own fillText, for contexts whose fillText writes by hand. */
const plainFill = new WeakMap<CanvasRenderingContext2D, CanvasRenderingContext2D["fillText"]>();

function widthOf(ctx: CanvasRenderingContext2D, text: string): number {
  let cache = widths.get(ctx.font);
  if (!cache) {
    if (widths.size > 48) widths.clear();
    cache = new Map();
    widths.set(ctx.font, cache);
  }
  let w = cache.get(text);
  if (w === undefined) {
    if (cache.size > 6000) cache.clear();
    w = ctx.measureText(text).width;
    cache.set(text, w);
  }
  return w;
}

/** Where each cluster starts along the line, in the font's own layout. */
export function clusterOffsets(
  clusters: readonly string[],
  measure: (text: string) => number,
): number[] {
  const offsets: number[] = [];
  let x = 0;
  for (let i = 0; i < clusters.length; i++) {
    offsets.push(x);
    const next = clusters[i + 1];
    x += next === undefined ? measure(clusters[i]) : measure(clusters[i] + next) - measure(next);
  }
  return offsets;
}

function fontPx(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match ? Number(match[1]) : 16;
}

/**
 * Draws one line of text as handwriting with the context's current font, fill,
 * alignment and baseline (like `fillText`, which it stands in for).
 */
export function writeHand(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth?: number,
  style: HandStyle = DEFAULT_HAND,
): void {
  if (!text) return;
  const fill = plainFill.get(ctx) ?? ctx.fillText.bind(ctx);
  const em = fontPx(ctx.font);
  const clusters = inkClusters(text);
  const offsets = clusterOffsets(clusters, (s) => widthOf(ctx, s));
  const total = widthOf(ctx, text);
  const align = ctx.textAlign;
  const start = align === "center" ? -total / 2 : align === "right" || align === "end" ? -total : 0;
  const squeeze = maxWidth !== undefined && maxWidth > 0 && total > maxWidth ? maxWidth / total : 1;

  const base = ctx.getTransform();
  // Seeded by where the line sits on the page (not its words), so a line being written
  // in letter by letter keeps the letters it already has.
  const seed = hash(
    `${Math.round(base.a * x + base.c * y + base.e)}:${Math.round(base.b * x + base.d * y + base.f)}:${ctx.font}`,
  );
  const khmer = KHMER_RE.test(text);
  const j = style.jitter * (khmer ? 0.7 : 1);
  // Lines drift a little uphill, some more than others.
  const slope = (noise(seed, 0, 1) - 0.62) * 0.014 * j;
  // Where in the pen's ink this line starts, and how many letters a dip lasts.
  const dipLength = 46 + noise(seed, 0, 2) * 40;
  const dipPhase = noise(seed, 0, 3) * dipLength;
  const baseAlpha = ctx.globalAlpha;

  ctx.save();
  ctx.textAlign = "left";
  for (let i = 0; i < clusters.length; i++) {
    const glyph = clusters[i];
    if (SPACE_RE.test(glyph)) continue;
    const gx = start + offsets[i] * squeeze;
    const along = gx / em;
    const dy =
      wander(seed, along / 2.4, 4) * 0.05 * em * j +
      gx * slope +
      (noise(seed, i, 5) - 0.5) * 0.035 * em * j;
    const dx = (noise(seed, i, 6) - 0.5) * 0.03 * em * j;
    const [lean, tilt, wide, tall] = SHAPES[Math.floor(noise(seed, i, 8) * SHAPES.length)];
    const sy = 1 + tall * 0.08 * j;
    const sx = (1 + wide * 0.06 * j) * squeeze;
    // Fresh from the dip the ink is dark; it thins letter by letter until the next.
    const used = ((dipPhase + i) % dipLength) / dipLength;
    const ink = 1 - style.dip * used * used - (noise(seed, i, 11) - 0.5) * 0.08 * j;
    const pressure = 0.55 + 0.45 * (wander(seed, along / 1.7, 12) * 0.5 + 0.5);

    ctx.setTransform(base);
    ctx.translate(x + gx + dx, y + dy);
    ctx.transform(1, 0, -(LEAN + lean * 0.06) * j, 1, 0, 0);
    ctx.rotate(tilt * 0.05 * j);
    ctx.scale(sx, sy);
    ctx.globalAlpha = baseAlpha * Math.max(0.55, Math.min(1, ink));
    fill(glyph, 0, 0);
    // Pressing harder spreads the nib: the letter again, a hair to the side.
    if (style.weight > 0) fill(glyph, em * 0.022 * style.weight * pressure, 0);
  }
  ctx.restore();
}

/**
 * Has `fillText` on this one context write in the handwriting fonts (see writeHand);
 * other fonts draw as normal. For the canvases the letter and sketchbook ink on.
 */
export function handwritingContext(
  ctx: CanvasRenderingContext2D,
  style: HandStyle = DEFAULT_HAND,
): CanvasRenderingContext2D {
  const fill = ctx.fillText.bind(ctx);
  plainFill.set(ctx, fill);
  ctx.fillText = (text: string, x: number, y: number, maxWidth?: number) => {
    if (HAND_FONT_RE.test(ctx.font)) writeHand(ctx, text, x, y, maxWidth, style);
    else if (maxWidth === undefined) fill(text, x, y);
    else fill(text, x, y, maxWidth);
  };
  return ctx;
}
