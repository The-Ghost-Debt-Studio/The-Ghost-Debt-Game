/**
 * Paper textures sized to the screen (crisp text in the hands).
 *
 * A canvas texture shown smaller than its pixel size is read from a blend of
 * its mipmaps: a 2048 px page shown 680 px tall came from the 1024 and 512 px
 * copies, and a 1320 px letter shown 790 px tall was three-quarters its 660 px
 * copy. Painting at about the size the page covers on screen keeps sampling
 * on the full-size image, so each glyph is drawn once, by the canvas, at the
 * size it is seen.
 */
export interface TextureFitOptions {
  /** Smallest and largest texture heights, in pixels. */
  min: number;
  max: number;
  /** Heights snap to multiples of this (fewer re-allocations while a window is dragged). */
  step: number;
  /** Ignore changes smaller than this share of the current height. */
  tolerance: number;
}

export const PAPER_FIT: TextureFitOptions = { min: 512, max: 2048, step: 32, tolerance: 0.06 };

/**
 * The texture height for paper that covers `projectedPx` screen pixels of
 * height, or `current` when that is already close enough.
 */
export function fitTextureHeight(
  projectedPx: number,
  current: number,
  options: TextureFitOptions = PAPER_FIT,
): number {
  if (!Number.isFinite(projectedPx) || projectedPx <= 0) return current;
  const wanted = Math.min(
    options.max,
    Math.max(options.min, Math.ceil(projectedPx / options.step) * options.step),
  );
  return Math.abs(wanted - current) <= current * options.tolerance ? current : wanted;
}

/**
 * Screen pixels of height covered by paper `heightM` metres tall, `distanceM`
 * in front of the eye and tipped back by `tilt` radians.
 */
export function projectedHeightPx(
  heightM: number,
  distanceM: number,
  tilt: number,
  tanHalfFovY: number,
  renderHeight: number,
): number {
  if (distanceM <= 0 || tanHalfFovY <= 0) return 0;
  return ((heightM * Math.cos(tilt)) / (2 * distanceM * tanHalfFovY)) * renderHeight;
}
