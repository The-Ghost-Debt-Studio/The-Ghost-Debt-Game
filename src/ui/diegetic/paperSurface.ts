/**
 * What makes a painted sheet read as paper, shared by the letter and the sketchbook:
 *
 * - Formation: paper is pulp, and its fibres clump into soft clouds a few millimetres
 *   across, with larger, fainter mottling over them. Held to a lamp, this uneven
 *   cloudiness is what real paper looks like and printed paper does not.
 * - Tooth: the fine grain of the surface, laid over the ink too.
 * - Ink that soaks in: ink thins where fibres drink it up unevenly, and feathers a
 *   hair past its edges, so letters sit in the sheet rather than on top of it.
 *
 * All of it is drawn in canvas pixels; `pxPerMm` keeps features at their real size
 * whatever size the texture is painted at.
 */

import { DEFAULT_HAND, handwritingContext, type HandStyle } from "./handwriting";

const tiles = new Map<string, HTMLCanvasElement>();

function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** A grey value-noise image, `w` x `h` cells (blown up smooth when drawn larger). */
function noiseCells(w: number, h: number, seed: string, alpha = false): HTMLCanvasElement {
  const c = canvas(w, h);
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  const img = ctx.createImageData(c.width, c.height);
  const rand = seededRandom(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(rand() * 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = alpha ? 0 : v;
    img.data[i + 3] = alpha ? v : 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * A seamless tile of fine noise: random cells softened by drawing them, wrapped,
 * at a few small offsets. `cell` is the feature size in tile pixels.
 */
function tile(key: string, size: number, cell: number, alpha: boolean): HTMLCanvasElement {
  const id = `${key}:${size}:${cell}:${alpha}`;
  const cached = tiles.get(id);
  if (cached) return cached;
  const cells = Math.max(2, Math.round(size / cell));
  const src = noiseCells(cells, cells, id, alpha);
  const out = canvas(size, size);
  const ctx = out.getContext("2d") as CanvasRenderingContext2D;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Draw it 3 x 3 so the smoothing wraps across the tile's edges.
  for (let ty = -1; ty <= 1; ty++)
    for (let tx = -1; tx <= 1; tx++) ctx.drawImage(src, tx * size, ty * size, size, size);
  tiles.set(id, out);
  return out;
}

function pattern(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  scale: number,
  angle: number,
): CanvasPattern | null {
  const p = ctx.createPattern(image, "repeat");
  p?.setTransform(new DOMMatrix().rotate(angle).scale(scale));
  return p;
}

/**
 * Lays the pulp's cloudy formation over a sheet: soft light and dark clouds of a few
 * sizes (in millimetres), seeded per sheet. `strength` 1 suits a cotton-rag sheet.
 */
export function paperFormation(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxPerMm: number,
  seed: string,
  strength = 1,
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalCompositeOperation = "soft-light";
  for (const [mm, alpha] of [
    [16, 0.26],
    [5.5, 0.3],
    [1.8, 0.22],
  ] as const) {
    const cells = noiseCells(
      Math.ceil(w / (mm * pxPerMm)) + 2,
      Math.ceil(h / (mm * pxPerMm)) + 2,
      `${seed}:${mm}`,
    );
    ctx.globalAlpha = alpha * strength;
    const step = mm * pxPerMm;
    ctx.drawImage(cells, -step, -step, cells.width * step, cells.height * step);
  }
  ctx.restore();
}

/** The surface's fine grain, over paper and ink alike. */
export function paperTooth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxPerMm: number,
  strength = 1,
): void {
  const fine = pattern(ctx, tile("tooth", 192, 1.4, false), Math.max(0.5, pxPerMm / 5), 17);
  const coarse = pattern(ctx, tile("tooth2", 256, 4, false), Math.max(0.5, pxPerMm / 4), -31);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "soft-light";
  if (coarse) {
    ctx.globalAlpha = 0.2 * strength;
    ctx.fillStyle = coarse;
    ctx.fillRect(0, 0, w, h);
  }
  if (fine) {
    ctx.globalAlpha = 0.26 * strength;
    ctx.fillStyle = fine;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

export interface InkSoak {
  /** How much the fibres thin the ink (0..1). */
  mottle: number;
  /** Feathering past the stroke's edge, in mm. */
  feather: number;
  /** Colour of the feathered halo. */
  haloColor: string;
}

export const PEN_INK: InkSoak = { mottle: 0.2, feather: 0.12, haloColor: "rgba(48, 30, 16, 0.42)" };

/**
 * Lays the ink layer (`ink`, the same size as the target canvas, with the writing on
 * a transparent background) into the paper: thinned by the fibres, feathered at the
 * edges. The ink canvas is changed in the process.
 */
export function soakInk(
  target: CanvasRenderingContext2D,
  ink: HTMLCanvasElement,
  pxPerMm: number,
  soak: InkSoak = PEN_INK,
): void {
  const inkCtx = ink.getContext("2d") as CanvasRenderingContext2D;
  const fibres = pattern(inkCtx, tile("fibres", 224, 2.2, true), Math.max(0.6, pxPerMm / 4.5), 9);
  if (fibres && soak.mottle > 0) {
    inkCtx.save();
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.globalCompositeOperation = "destination-out";
    inkCtx.globalAlpha = soak.mottle;
    inkCtx.fillStyle = fibres;
    inkCtx.fillRect(0, 0, ink.width, ink.height);
    inkCtx.restore();
  }
  target.save();
  target.setTransform(1, 0, 0, 1, 0, 0);
  // The shadow, drawn under the writing itself, is the ink bleeding into the fibres.
  target.shadowColor = soak.haloColor;
  target.shadowBlur = Math.max(0.8, soak.feather * pxPerMm * 2);
  target.drawImage(ink, 0, 0);
  target.restore();
}

/**
 * A cleared, transparent canvas of the given size for writing on, reused between
 * paints (kept on `holder`). Text in the handwriting fonts on it is written by hand.
 */
export function inkLayer(
  holder: { ink?: HTMLCanvasElement },
  width: number,
  height: number,
  hand: HandStyle = DEFAULT_HAND,
): HTMLCanvasElement {
  let ink = holder.ink;
  if (!ink || ink.width !== width || ink.height !== height) {
    ink = canvas(width, height);
    handwritingContext(ink.getContext("2d") as CanvasRenderingContext2D, hand);
    holder.ink = ink;
  }
  const ctx = ink.getContext("2d") as CanvasRenderingContext2D;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, width, height);
  return ink;
}
