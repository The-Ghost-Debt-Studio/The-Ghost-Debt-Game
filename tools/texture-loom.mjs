/**
 * What the texture painters share (build-funeral-textures.mjs, build-altar-textures.mjs,
 * build-shrine-textures.mjs): noise
 * that tiles, readings of the CC0 scans in art-source/library, and `weave`, which paints a set of
 * maps pixel by pixel.
 */
import path from "node:path";
import sharp from "sharp";

export const OUT = "public/assets/ep1/village-brands";
export const MAT = "art-source/library/materials";
export const wanted = process.argv.slice(2);

export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const blend = (a, b, t) => a.map((k, n) => mix(k, b[n], t));
export const frac = (v) => v - Math.floor(v);

/** Value noise that repeats both ways (`fx` by `fy` cells). */
export function noise(seed, fx, fy) {
  const r = rng(seed);
  const g = Float32Array.from({ length: fx * fy }, () => r());
  return (u, v) => {
    const x = frac(u) * fx;
    const y = frac(v) * fy;
    const x0 = Math.floor(x) % fx;
    const y0 = Math.floor(y) % fy;
    const x1 = (x0 + 1) % fx;
    const y1 = (y0 + 1) % fy;
    const sx = smooth(0, 1, x - Math.floor(x));
    const sy = smooth(0, 1, y - Math.floor(y));
    return mix(
      mix(g[y0 * fx + x0], g[y0 * fx + x1], sx),
      mix(g[y1 * fx + x0], g[y1 * fx + x1], sx),
      sy,
    );
  };
}
export const fbm = (seed, fx, fy, octaves = 4) => {
  const layers = Array.from({ length: octaves }, (_, i) => noise(seed + i * 17, fx << i, fy << i));
  return (u, v) => {
    let s = 0;
    let a = 0.5;
    let n = 0;
    for (const l of layers) {
      s += l(u, v) * a;
      n += a;
      a *= 0.5;
    }
    return s / n;
  };
};

/** A tiling scan's brightness about its own mean. */
export async function scan(id, w, h) {
  const { data } = await sharp(path.join(MAT, id, `${id}_BC.jpg`))
    .resize(w, h, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let mean = 0;
  for (const v of data) mean += v;
  mean /= data.length;
  return Float32Array.from(data, (v) => (v - mean) / 128);
}

/** A tiling scan's own colours, `w` by `h`, 0–255. */
export async function swatch(file, w, h) {
  return sharp(file).resize(w, h, { fit: "fill" }).removeAlpha().raw().toBuffer();
}

/** Scratches and hairs: `n` wandering strokes that tile, as a layer of 0–1. */
export function strokes(
  seed,
  w,
  h,
  n,
  { length, width, turn = Math.PI * 2, about = 0, bend = 0.3 },
) {
  const r = rng(seed);
  const layer = new Float32Array(w * h);
  for (let k = 0; k < n; k++) {
    let x = r() * w;
    let y = r() * h;
    let a = about + (r() - 0.5) * turn;
    const steps = length * w * (0.35 + r() * 0.65);
    const deep = 0.35 + r() * 0.65;
    const wide = width * (0.5 + r() * 0.8);
    const curl = ((r() - 0.5) * bend) / steps;
    const reach = Math.ceil(wide + 1);
    for (let s = 0; s < steps; s += 0.7) {
      a += curl;
      x += Math.cos(a) * 0.7;
      y += Math.sin(a) * 0.7;
      const fade = Math.sin((s / steps) * Math.PI) ** 0.5 * deep;
      for (let j = -reach; j <= reach; j++)
        for (let i = -reach; i <= reach; i++) {
          const px = Math.round(x) + i;
          const py = Math.round(y) + j;
          const ink = fade * clamp(wide + 0.5 - Math.hypot(px - x, py - y));
          const at = (((py % h) + h) % h) * w + (((px % w) + w) % w);
          if (ink > layer[at]) layer[at] = ink;
        }
    }
  }
  return layer;
}

/** The cells of a net that tiles: distance to the nearest point, to the next one, and whose. */
export function cells(seed, nx, ny) {
  const r = rng(seed);
  const points = Array.from({ length: nx * ny }, () => [r(), r(), r()]);
  return (u, v) => {
    const x = frac(u) * nx;
    const y = frac(v) * ny;
    let a = 9;
    let b = 9;
    let who = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const cx = Math.floor(x) + i;
        const cy = Math.floor(y) + j;
        const p = points[((cy + ny) % ny) * nx + ((cx + nx) % nx)];
        const d = Math.hypot(cx + p[0] - x, cy + p[1] - y);
        if (d < a) {
          b = a;
          a = d;
          who = p[2];
        } else if (d < b) b = d;
      }
    return [a, b, who];
  };
}

/**
 * Specks no two alike: `share` of the cells hold one, most of them tiny, `size` at most (in
 * cells), their outlines ragged. Gives 0–1.
 */
export function specks(seed, nx, ny, share, size) {
  const net = cells(seed, nx, ny);
  const rag = fbm(seed + 900, nx * 2, ny * 2, 2);
  return (u, v) => {
    const [d, , who] = net(u, v);
    if (who > share) return 0;
    const big = size * (0.18 + 0.82 * (1 - who / share) ** 3);
    return smooth(big * 1.15, big * 0.55, d + (rag(u, v) - 0.5) * big * 1.5);
  };
}

export const bump = (x, w) => Math.exp(-(x * x) / (w * w));
export const lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

/**
 * Paints a set: `paint(u, v, i)` gives the colour (0–255) and the height (about 0–1), and may give
 * a cut-out alpha and the roughness (0–1), which makes a third map, `<name>_r`. `flat`: only
 * the colour is wanted.
 */
export async function weave(name, w, h, strength, paint, flat = false) {
  if (wanted.length && !wanted.includes(name)) return;
  const draw = await paint();
  const colour = Buffer.alloc(w * h * 4);
  const normal = Buffer.alloc(w * h * 3);
  const height = new Float32Array(w * h);
  const rough = new Uint8Array(w * h);
  let cut = false;
  let polished = false;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const { c, z, a = 1, rough: worn } = draw((x + 0.5) / w, (y + 0.5) / h, i);
      height[i] = z;
      for (let n = 0; n < 3; n++) colour[i * 4 + n] = clamp(c[n], 4, 244);
      colour[i * 4 + 3] = a * 255;
      if (a < 1) cut = true;
      if (worn !== undefined) {
        polished = true;
        rough[i] = clamp(worn) * 255;
      }
    }
  const raw = { raw: { width: w, height: h, channels: 3 } };
  const painted = sharp(colour, { raw: { width: w, height: h, channels: 4 } });
  // `exact` keeps the cloth's colour under the holes, so their edges never go dark.
  await (
    cut ? painted.webp({ quality: 88, exact: true }) : painted.removeAlpha().webp({ quality: 88 })
  ).toFile(`${OUT}/${name}_bc.webp`);
  console.log("wrote", name);
  if (flat) return;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const at = (dx, dy) => height[((y + dy + h) % h) * w + ((x + dx + w) % w)];
      const nx = (at(-1, 0) - at(1, 0)) * strength;
      const ny = (at(0, 1) - at(0, -1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      normal[i * 3] = (nx / l / 2 + 0.5) * 255;
      normal[i * 3 + 1] = (ny / l / 2 + 0.5) * 255;
      normal[i * 3 + 2] = (1 / l / 2 + 0.5) * 255;
    }
  await sharp(normal, raw).webp({ quality: 90 }).toFile(`${OUT}/${name}_n.webp`);
  if (polished)
    await sharp(rough, { raw: { width: w, height: h, channels: 1 } })
      .webp({ quality: 88 })
      .toFile(`${OUT}/${name}_r.webp`);
}
