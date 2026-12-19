/**
 * What the paper-making tools share: noise, photographed sheets, lettering drawn in Chrome
 * (which shapes Khmer properly), ink that soaks into a sheet, and normal maps.
 * Used by build-ending-papers.mjs and build-letter-papers.mjs.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);
export const ROOT = process.cwd();
export const OUT = path.join(ROOT, "public/assets/ep1/village-brands");
export const PAPERS = path.join(ROOT, "art-source/textures/ep1/chanthou-papers");
export const LINEN = path.join(ROOT, "art-source/library/materials/rough_linen/rough_linen_BC.jpg");
const CHROME = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((c) => c && existsSync(c));
if (!CHROME) throw new Error("Chrome is needed to draw the lettering (set CHROME).");
export const SCRATCH = mkdtempSync(path.join(tmpdir(), "papers-"));

const FONTS = [
  ["Patrick Hand", "public/fonts/PatrickHand-Regular.woff2"],
  ["Chenla", "public/fonts/Chenla-Regular.woff2"],
]
  .map(
    ([family, file]) =>
      `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${readFileSync(
        path.join(ROOT, file),
      ).toString("base64")}) format("woff2")}`,
  )
  .join("");
/** Sok's hand: the same readable faces the held letters use. */
export const HAND = `"Patrick Hand","Chenla"`;
export const PRINT = `Baskerville,Georgia,"Khmer MN","Chenla",serif`;

// ---------------------------------------------------------------- maths

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const byte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const bump = (d, width) => Math.exp(-(d / width) * (d / width));

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise, 0..1, one cell per unit. */
export function noise2(seed) {
  const rand = random(seed);
  const table = Float32Array.from({ length: 65536 }, rand);
  const at = (x, y) => table[((y & 255) << 8) | (x & 255)];
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    return mix(mix(at(x0, y0), at(x0 + 1, y0), u), mix(at(x0, y0 + 1), at(x0 + 1, y0 + 1), u), v);
  };
}

export function fbm(n, x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += n(x + o * 17.3, y + o * 9.1) * amp;
    total += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
  }
  return sum / total;
}

// ---------------------------------------------------------------- images

/** Draws an SVG in Chrome (which shapes Khmer properly) and returns its RGBA pixels. */
export async function draw(name, W, H, viewBox, svg) {
  const html = path.join(SCRATCH, `${name}.html`);
  const png = path.join(SCRATCH, `${name}.png`);
  writeFileSync(
    html,
    `<!doctype html><meta charset="utf-8"><style>${FONTS}html,body{margin:0;overflow:hidden;background:transparent}svg{display:block}</style>
     <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${viewBox}">${svg}</svg>`,
  );
  await run(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--user-data-dir=${path.join(SCRATCH, name)}`,
      "--default-background-color=00000000",
      "--force-device-scale-factor=1",
      `--window-size=${W},${H}`,
      "--virtual-time-budget=8000",
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ],
    { timeout: 60_000 },
  ).catch(async (error) => {
    // On a busy machine Chrome can trip over its own shutdown after saving the picture.
    const saved =
      existsSync(png) &&
      (await sharp(png)
        .stats()
        .catch(() => null));
    if (!saved) throw error;
  });
  return sharp(png).resize(W, H).ensureAlpha().raw().toBuffer();
}

export async function rgb(image) {
  return image.removeAlpha().toColourspace("srgb").raw().toBuffer();
}

/** One channel of an image, blurred. */
export async function blurred(plane, W, H, sigma) {
  const { data, info } = await sharp(plane, { raw: { width: W, height: H, channels: 1 } })
    .blur(sigma)
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels === 1) return data;
  const out = Buffer.alloc(W * H);
  for (let p = 0; p < out.length; p++) out[p] = data[p * info.channels];
  return out;
}

export function alphaOf(rgba) {
  const out = Buffer.alloc(rgba.length / 4);
  for (let p = 0; p < out.length; p++) out[p] = rgba[p * 4 + 3];
  return out;
}

export function luminance(pixels) {
  const out = Buffer.alloc(pixels.length / 3);
  for (let p = 0; p < out.length; p++)
    out[p] = pixels[p * 3] * 0.299 + pixels[p * 3 + 1] * 0.587 + pixels[p * 3 + 2] * 0.114;
  return out;
}

/** Stray pulp fibres, as fine as the photographed ones, at the output's own sharpness. */
export function fibres(W, H, count, seed, dark = "#6a4b2a", light = "#fff6de") {
  const rand = random(seed);
  let out = "";
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const a = rand() * Math.PI * 2;
    const len = 4 + rand() * rand() * 34;
    const bend = (rand() - 0.5) * len * 0.7;
    const ex = Math.cos(a) * len;
    const ey = Math.sin(a) * len;
    const qx = ex / 2 - Math.sin(a) * bend;
    const qy = ey / 2 + Math.cos(a) * bend;
    out += `<path d="M${x.toFixed(1)} ${y.toFixed(1)}q${qx.toFixed(1)} ${qy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${rand() < 0.5 ? dark : light}" stroke-opacity="${(0.1 + rand() * 0.28).toFixed(2)}" stroke-width="${(0.6 + rand() * 0.9).toFixed(2)}"/>`;
  }
  return `<g fill="none" stroke-linecap="round">${out}</g>`;
}

/** Lays `layer` over the sheet as it is (fibres, stains): no soaking. */
export function over(bc, layer) {
  for (let p = 0, i = 0; p < layer.length; p += 4, i += 3) {
    const a = layer[p + 3] / 255;
    if (a === 0) continue;
    for (let c = 0; c < 3; c++) bc[i + c] = mix(bc[i + c], layer[p + c], a);
  }
}

/**
 * Soaks an ink layer into the sheet: it multiplies with the paper, skips the high
 * fibres, pools a little darker at its edges and feathers just past them. `wear`
 * (0..1 per pixel) is where the surface, and the ink with it, has rubbed away.
 */
export async function soak(bc, layer, W, H, { tooth, wear, gap = 0.3, feather = 2, bleed = 0.3 }) {
  const alpha = alphaOf(layer);
  const soft = await blurred(alpha, W, H, feather);
  // The feathered rim has no colour of its own: borrow the ink's, spread outwards.
  const spread = await sharp(layer, { raw: { width: W, height: H, channels: 4 } })
    .blur(feather)
    .raw()
    .toBuffer();
  for (let p = 0; p < alpha.length; p++) {
    const s = soft[p] / 255;
    if (s < 0.004) continue;
    const a0 = alpha[p] / 255;
    const skip = 1 - gap * smooth(0.42, 0.95, tooth[p]);
    const pool = 1 + 0.16 * a0 * (1 - s);
    let a = Math.max(a0 * skip * pool, s * bleed * (0.5 + tooth[p] * 0.5));
    if (wear) a *= 1 - wear[p];
    a = Math.min(a, 0.97);
    const src = a0 > 0.5 ? layer : spread;
    for (let c = 0; c < 3; c++) {
      const i = p * 3 + c;
      const ink = src[p * 4 + c];
      bc[i] = mix(bc[i], mix((bc[i] * ink) / 255, ink, 0.2), a);
    }
  }
}

/** How brightly the light from the upper left falls on a height field (1 = flat). */
export function lit(height, W, H, strength) {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const dx = height[y * W + Math.min(W - 1, x + 1)] - height[y * W + Math.max(0, x - 1)];
      const dy = height[Math.min(H - 1, y + 1) * W + x] - height[Math.max(0, y - 1) * W + x];
      out[p] = 1 + Math.max(-0.5, Math.min(0.4, (dx * 0.7 + dy * 0.8) * strength));
    }
  return out;
}

export function normalMap(height, W, H, strength) {
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const dx = height[y * W + Math.min(W - 1, x + 1)] - height[y * W + Math.max(0, x - 1)];
      const dy = height[Math.min(H - 1, y + 1) * W + x] - height[Math.max(0, y - 1) * W + x];
      const nx = -dx * strength;
      const ny = -dy * strength;
      const len = Math.hypot(nx, ny, 1);
      out[p * 3] = byte((nx / len) * 127.5 + 127.5);
      out[p * 3 + 1] = byte((ny / len) * 127.5 + 127.5);
      out[p * 3 + 2] = byte((1 / len) * 127.5 + 127.5);
    }
  return out;
}

export async function save(name, pixels, W, H, channels, quality) {
  const file = path.join(OUT, `${name}.webp`);
  const info = await sharp(Buffer.from(pixels), { raw: { width: W, height: H, channels } })
    .webp({ quality, alphaQuality: 90, effort: 5, smartSubsample: true })
    .toFile(file);
  console.log(`  ${name}.webp ${W}x${H} ${Math.round(info.size / 1024)} KB`);
}
