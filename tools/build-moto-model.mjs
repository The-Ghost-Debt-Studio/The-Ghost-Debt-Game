#!/usr/bin/env node
// Builds public/assets/ep1/moto_cub.glb, the moto shop's motorbike, from the generated scan the
// user supplied (Dec 12, 2026): one 4.9M-triangle mesh, three 4K maps, a metre long.
// - welds and simplifies it to a game's weight (about 120k triangles), keeping its silhouette;
// - scales it to a real step-through's size (1.85 m nose to tail) standing on y = 0, its nose
//   along +z as the scan has it;
// - keeps its colour at 4096 (the scan's atlas is thousands of small islands: halved, it smears)
//   but evens out the blotches in its paint, and makes its roughness/metal map anew from what
//   each texel is: the scan's own has roughness near 0 everywhere, every tyre and seat wet glass.
//   Paint is glossy, chrome bright metal, rubber and vinyl matte, lenses clear.
// Then `node tools/optimize-assets.mjs ep1/moto_cub.glb` packs it (KTX2, meshopt) like the rest.
//
// Usage: node tools/build-moto-model.mjs "<path to the source .glb>"

import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, getBounds, prune, simplify, transformMesh, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const source = process.argv[2];
if (!source) throw new Error("Give the source .glb's path.");
const OUT = "public/assets/ep1/moto_cub.glb";
/** Nose to tail, m. */
const LENGTH = 1.85;
/** About how many triangles to keep. */
const TRIANGLES = 120_000;

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(source);
const root = doc.getRoot();
for (const name of ["FB_ngon_encoding", "KHR_materials_volume"])
  root
    .listExtensionsUsed()
    .find((e) => e.extensionName === name)
    ?.dispose();

const count = () =>
  root
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const before = count();

await doc.transform(
  weld(),
  simplify({ simplifier: MeshoptSimplifier, ratio: TRIANGLES / before, error: 0.002 }),
);
// The simplifier stops at its error bound: push it further if it has kept too much.
if (count() > TRIANGLES * 1.3)
  await doc.transform(
    simplify({ simplifier: MeshoptSimplifier, ratio: TRIANGLES / count(), error: 0.006 }),
  );

// Real size, on the floor, centred on its wheelbase.
const scene = root.listScenes()[0];
const box = getBounds(scene);
const k = LENGTH / (box.max[2] - box.min[2]);
const cx = (box.min[0] + box.max[0]) / 2;
const cz = (box.min[2] + box.max[2]) / 2;
const matrix = [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, -cx * k, -box.min[1] * k, -cz * k, 1];
for (const mesh of root.listMeshes()) transformMesh(mesh, matrix);

await repaint(root.listMaterials()[0]);
await doc.transform(dedup(), prune());
for (const m of root.listMaterials()) m.setName("moto_cub");
for (const m of root.listMeshes()) m.setName("moto_cub");
for (const n of root.listNodes()) n.setName("moto_cub");

await io.write(OUT, doc);
const out = getBounds(scene);
console.log(
  `${Math.round(before)} → ${Math.round(count())} triangles; ` +
    `size ${out.max.map((v, i) => (v - out.min[i]).toFixed(2)).join(" × ")} m → ${OUT}`,
);

/**
 * The material's maps made over: its colour cleaned, its roughness and metal worked out from
 * the colour (and the scan's own metal mask), its normal map at 2048.
 */
async function repaint(material) {
  const baseTex = material.getBaseColorTexture();
  const ormTex = material.getMetallicRoughnessTexture();
  const normalTex = material.getNormalTexture();
  const base = await sharp(Buffer.from(baseTex.getImage()))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = base.info;
  const src = base.data;
  const metalSrc = await sharp(Buffer.from(ormTex.getImage()))
    .resize(w, h)
    .removeAlpha()
    .raw()
    .toBuffer();

  // What each texel is.
  const RED = 1;
  const WHITE = 2;
  const BLACK = 3;
  const BEIGE = 4;
  const LENS = 5;
  const METAL = 6;
  const OTHER = 7;
  const kind = new Uint8Array(w * h);
  const sums = { [RED]: [0, 0, 0, 0, 0], [WHITE]: [0, 0, 0, 0, 0] };
  for (let i = 0; i < w * h; i++) {
    const r = src[i * 3] / 255;
    const g = src[i * 3 + 1] / 255;
    const b = src[i * 3 + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const v = max;
    const sat = max > 0 ? (max - min) / max : 0;
    let hue = 0;
    if (max > min) {
      if (max === r) hue = ((g - b) / (max - min) + 6) % 6;
      else if (max === g) hue = (b - r) / (max - min) + 2;
      else hue = (r - g) / (max - min) + 4;
      hue *= 60;
    }
    const metal = metalSrc[i * 3 + 2] > 128;
    let k = OTHER;
    if (sat > 0.45 && v > 0.22 && (hue < 18 || hue > 335)) k = RED;
    else if (sat > 0.5 && v > 0.45 && hue >= 18 && hue < 50) k = LENS;
    else if (v < 0.2) k = BLACK;
    else if (metal && sat < 0.25) k = METAL;
    else if (sat < 0.16 && v > 0.7) k = WHITE;
    else if (sat >= 0.1 && sat < 0.38 && hue >= 20 && hue < 65 && v > 0.4) k = BEIGE;
    kind[i] = k;
    const sum = sums[k];
    if (sum) {
      sum[0] += r;
      sum[1] += g;
      sum[2] += b;
      sum[3] += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum[4]++;
    }
  }

  // A little fine variation, so nothing is flat.
  const hash = (x, y) => {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (x, y, cell) => {
    const gx = x / cell;
    const gy = y / cell;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
    const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
    return top + (bottom - top) * sy;
  };

  const colour = Buffer.alloc(w * h * 3);
  const orm = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i / w) | 0;
    const r = src[i * 3] / 255;
    const g = src[i * 3 + 1] / 255;
    const b = src[i * 3 + 2] / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const k = kind[i];
    const grain = smooth(x, y, 5) * 0.6 + smooth(x, y, 23) * 0.4 - 0.5;
    let out = [r, g, b];
    // The paint: its own shading kept, its blotches of hue and stray grey evened out.
    const sum = sums[k];
    if (sum && sum[4] > 0) {
      const n = sum[4];
      const shade = Math.min(1.25, Math.max(0.55, lum / (sum[3] / n))) * (1 + grain * 0.03);
      const even = [(sum[0] / n) * shade, (sum[1] / n) * shade, (sum[2] / n) * shade];
      out = out.map((c, j) => c + (even[j] - c) * 0.55);
    }
    let rough;
    let metal = 0;
    switch (k) {
      case RED:
      case WHITE:
        rough = 0.3 + grain * 0.08;
        break;
      case LENS:
        rough = 0.14;
        break;
      case BLACK:
        rough = 0.78 + grain * 0.1;
        break;
      case BEIGE:
        rough = 0.62 + grain * 0.1;
        break;
      case METAL: {
        // Chrome where it is bright, cast alloy and dull steel where it is not.
        const bright = Math.min(1, Math.max(0, (lum - 0.35) / 0.4));
        rough = 0.42 - bright * 0.26 + grain * 0.06;
        metal = 1;
        break;
      }
      default:
        rough = 0.55 + grain * 0.1;
    }
    for (let j = 0; j < 3; j++)
      colour[i * 3 + j] = Math.round(Math.min(1, Math.max(0, out[j])) * 255);
    orm[i * 3] = 255;
    orm[i * 3 + 1] = Math.round(Math.min(1, Math.max(0.04, rough)) * 255);
    orm[i * 3 + 2] = metal * 255;
  }

  const raw = { raw: { width: w, height: h, channels: 3 } };
  baseTex.setImage(await sharp(colour, raw).png().toBuffer()).setMimeType("image/png");
  // Softened a little where one kind meets the next.
  ormTex
    .setImage(await sharp(orm, raw).blur(1.2).resize(2048, 2048).png().toBuffer())
    .setMimeType("image/png");
  if (normalTex)
    normalTex
      .setImage(await sharp(Buffer.from(normalTex.getImage())).resize(2048, 2048).png().toBuffer())
      .setMimeType("image/png");
  material.setRoughnessFactor(1).setMetallicFactor(1);
  const counts = {};
  for (const k of kind) counts[k] = (counts[k] ?? 0) + 1;
  console.log(
    "texels:",
    Object.entries({ RED, WHITE, BLACK, BEIGE, LENS, METAL, OTHER })
      .map(
        ([name, k]) => `${name.toLowerCase()} ${(((counts[k] ?? 0) / (w * h)) * 100).toFixed(1)}%`,
      )
      .join(", "),
  );
}
