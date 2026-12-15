#!/usr/bin/env node
/**
 * The road shops' detail maps (src/episodes/ep1/village/ShopDetailPass.ts): one small tile per
 * kind of stuff, laid over every shop prop's own texture at a few tens of centimetres so the
 * close look has the grain, scratches, weave and dust a 1K scan loses. Each is one RGB image:
 * red the colour about mid grey (below it darkens), green the height, blue the roughness about
 * mid grey, lossless so the three never bleed into one another. ShopDetailPass turns the height into the normal and packs Babylon's detail map.
 *
 * - sd_wood:    weathered, handled wood: fibres along v, open pores, dents, scratches, grime.
 * - sd_metal:   old sheet and cast metal: fine scratches every way, pitting, rust blooms.
 * - sd_weave:   bamboo strips, rattan and straw: the fibres of each strip, hairs, splits.
 * - sd_cloth:   plain-woven cotton: the threads, slubs, pilling, old stains.
 * - sd_stone:   plaster, brick, fired clay and concrete: pores, sand, hairline cracks, grime.
 * - sd_glaze:   glazed, enamelled, lacquered or moulded surfaces: scuffs, dust, smudges.
 * - sd_paper:   card, print and newsprint: fibres, creases, foxing.
 * - sd_skin:    fruit, roots, leather and food: pores, blemishes, a soft lumpy surface.
 *
 * Run: node tools/build-shop-detail-textures.mjs [set…]
 */
import sharp from "sharp";
import {
  OUT,
  bump,
  cells,
  clamp,
  fbm,
  frac,
  noise,
  smooth,
  specks,
  strokes,
  wanted,
} from "./texture-loom.mjs";

const S = 512;

/** Paints one set: `paint(u, v, i)` gives `{ a, z, r }`, colour and roughness about 0.5. */
async function detail(name, paint) {
  if (wanted.length && !wanted.includes(name)) return;
  const draw = await paint();
  const out = Buffer.alloc(S * S * 3);
  const height = new Float32Array(S * S);
  let lo = Infinity;
  let hi = -Infinity;
  const cache = [];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const p = draw((x + 0.5) / S, (y + 0.5) / S, i);
      cache.push(p);
      height[i] = p.z;
      lo = Math.min(lo, p.z);
      hi = Math.max(hi, p.z);
    }
  for (let i = 0; i < S * S; i++) {
    const p = cache[i];
    out[i * 3] = clamp(p.a) * 255;
    out[i * 3 + 1] = ((height[i] - lo) / (hi - lo || 1)) * 255;
    out[i * 3 + 2] = clamp(p.r) * 255;
  }
  await sharp(out, { raw: { width: S, height: S, channels: 3 } })
    .webp({ lossless: true })
    .toFile(`${OUT}/${name}.webp`);
  console.log("wrote", name);
}

/* -------------------------------------------------------------------------------- wood */

await detail("sd_wood", async () => {
  const grain = fbm(5101, 70, 3, 4);
  const ring = fbm(5102, 9, 2, 3);
  const tone = fbm(5103, 3, 3, 4);
  const pores = specks(5104, 90, 14, 0.55, 0.32);
  const dents = cells(5105, 5, 5);
  const scratches = strokes(5106, S, S, 70, { length: 0.22, width: 0.6, turn: Math.PI * 2 });
  const checks = strokes(5107, S, S, 9, {
    length: 0.5,
    width: 0.9,
    about: Math.PI / 2,
    turn: 0.08,
    bend: 0.2,
  });
  return (u, v, i) => {
    const g = grain(u + ring(u, v) * 0.08, v);
    const [d, , who] = dents(u, v);
    const dent = who < 0.3 ? smooth(0.3, 0, d) * 0.6 : 0;
    const t = tone(u, v);
    const z = g * 0.55 - pores(u, v) * 0.35 - dent * 0.5 - checks[i] * 0.9 - scratches[i] * 0.2;
    const a =
      0.5 +
      (g - 0.5) * 0.28 -
      pores(u, v) * 0.12 -
      checks[i] * 0.18 +
      scratches[i] * 0.1 -
      smooth(0.55, 0.8, t) * 0.12;
    const r = 0.5 + (g - 0.5) * 0.12 - smooth(0.5, 0.85, t) * 0.14 + scratches[i] * 0.12;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- metal */

await detail("sd_metal", async () => {
  const fine = strokes(5201, S, S, 420, { length: 0.08, width: 0.35, turn: Math.PI * 2 });
  const deep = strokes(5202, S, S, 30, { length: 0.3, width: 0.55, turn: Math.PI * 2, bend: 0.6 });
  const pits = specks(5203, 70, 70, 0.4, 0.4);
  const rust = fbm(5204, 4, 4, 5);
  const bloom = specks(5205, 9, 9, 0.35, 0.9);
  const brush = fbm(5206, 140, 6, 2);
  return (u, v, i) => {
    const pit = pits(u, v);
    const rs = smooth(0.58, 0.78, rust(u, v)) * 0.7 + bloom(u, v) * 0.6;
    const z = (brush(u, v) - 0.5) * 0.12 - pit * 0.6 - deep[i] * 0.5 - fine[i] * 0.15 + rs * 0.18;
    const a = 0.5 - pit * 0.1 - rs * 0.18 + fine[i] * 0.1 + deep[i] * 0.14;
    const r =
      0.5 + rs * 0.3 + pit * 0.2 - fine[i] * 0.08 - deep[i] * 0.12 + (brush(u, v) - 0.5) * 0.1;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- weave */

await detail("sd_weave", async () => {
  const fibre = fbm(5301, 160, 4, 3);
  const strip = fbm(5302, 12, 2, 3);
  const hairs = strokes(5303, S, S, 120, {
    length: 0.06,
    width: 0.35,
    turn: Math.PI * 2,
    bend: 1.2,
  });
  const splits = strokes(5304, S, S, 14, {
    length: 0.4,
    width: 0.6,
    about: Math.PI / 2,
    turn: 0.05,
  });
  const dust = fbm(5305, 5, 5, 4);
  return (u, v, i) => {
    const across = Math.abs(Math.sin(frac(u * 8) * Math.PI));
    const f = fibre(u, v);
    const z = f * 0.4 + across * 0.25 - splits[i] * 0.8 + hairs[i] * 0.2 + strip(u, v) * 0.15;
    const a =
      0.5 +
      (f - 0.5) * 0.3 +
      (strip(u, v) - 0.5) * 0.12 -
      splits[i] * 0.2 +
      hairs[i] * 0.08 -
      (1 - across) * 0.06;
    const r = 0.5 + (f - 0.5) * 0.1 + smooth(0.55, 0.8, dust(u, v)) * 0.12;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- cloth */

await detail("sd_cloth", async () => {
  const slub = fbm(5401, 3, 40, 3);
  const slubV = fbm(5402, 40, 3, 3);
  const pill = specks(5403, 60, 60, 0.3, 0.35);
  const stain = fbm(5404, 3, 3, 5);
  const hairs = strokes(5405, S, S, 60, { length: 0.05, width: 0.3, turn: Math.PI * 2, bend: 1.5 });
  const T = 64;
  return (u, v, i) => {
    const cu = Math.sin(frac(u * T) * Math.PI);
    const cv = Math.sin(frac(v * T) * Math.PI);
    const over = (Math.floor(u * T) + Math.floor(v * T)) % 2 === 0;
    const warp = cu * (0.6 + slub(u, v) * 0.6);
    const weft = cv * (0.6 + slubV(u, v) * 0.6);
    const z =
      (over ? warp : weft) * 0.6 + Math.max(warp, weft) * 0.2 + pill(u, v) * 0.3 + hairs[i] * 0.15;
    const st = smooth(0.6, 0.8, stain(u, v));
    const a = 0.5 + (z - 0.4) * 0.18 - st * 0.12 + pill(u, v) * 0.05;
    const r = 0.5 + (0.5 - z) * 0.1 + st * 0.06;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- stone */

await detail("sd_stone", async () => {
  const sand = noise(5501, 256, 256);
  const lumps = fbm(5502, 12, 12, 4);
  const pores = specks(5503, 110, 110, 0.3, 0.3);
  const cracks = strokes(5504, S, S, 10, {
    length: 0.45,
    width: 0.5,
    turn: Math.PI * 2,
    bend: 1.4,
  });
  const grime = fbm(5505, 3, 3, 5);
  return (u, v, i) => {
    const s = sand(u, v);
    const p = pores(u, v);
    const g = smooth(0.52, 0.8, grime(u, v));
    const z = lumps(u, v) * 0.5 + s * 0.2 - p * 0.6 - cracks[i] * 0.7;
    const a =
      0.5 + (s - 0.5) * 0.12 + (lumps(u, v) - 0.5) * 0.12 - p * 0.05 - cracks[i] * 0.14 - g * 0.1;
    const r = 0.5 + (s - 0.5) * 0.1 + p * 0.1 - g * 0.06;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- glaze */

await detail("sd_glaze", async () => {
  const scuffs = strokes(5601, S, S, 160, {
    length: 0.07,
    width: 0.4,
    turn: Math.PI * 2,
    bend: 0.4,
  });
  const dust = specks(5602, 90, 90, 0.35, 0.3);
  const smudge = fbm(5603, 4, 4, 5);
  const peel = fbm(5604, 40, 40, 2);
  const chips = specks(5605, 16, 16, 0.08, 0.3);
  return (u, v, i) => {
    const sm = smudge(u, v);
    const chip = chips(u, v);
    const z = (peel(u, v) - 0.5) * 0.1 - scuffs[i] * 0.12 - chip * 0.5 + dust(u, v) * 0.05;
    const a =
      0.5 + scuffs[i] * 0.06 + dust(u, v) * 0.08 - chip * 0.18 - smooth(0.6, 0.85, sm) * 0.06;
    const r = 0.5 + scuffs[i] * 0.18 + dust(u, v) * 0.22 + chip * 0.25 + (sm - 0.5) * 0.4;
    return { a, z, r };
  };
});

/* ------------------------------------------------------------------------------- paper */

await detail("sd_paper", async () => {
  const fibres = strokes(5701, S, S, 700, {
    length: 0.04,
    width: 0.3,
    turn: Math.PI * 2,
    bend: 0.8,
  });
  const pulp = fbm(5702, 60, 60, 3);
  const creases = strokes(5703, S, S, 5, {
    length: 0.9,
    width: 0.9,
    turn: Math.PI * 2,
    bend: 0.02,
  });
  const fox = specks(5704, 18, 18, 0.2, 0.4);
  const damp = fbm(5705, 3, 3, 5);
  return (u, v, i) => {
    const f = fox(u, v);
    const dm = smooth(0.62, 0.82, damp(u, v));
    const z = pulp(u, v) * 0.3 + fibres[i] * 0.15 + creases[i] * 0.8;
    const a =
      0.5 + (pulp(u, v) - 0.5) * 0.08 - f * 0.18 - dm * 0.1 + creases[i] * 0.06 - fibres[i] * 0.03;
    const r = 0.5 + (pulp(u, v) - 0.5) * 0.06 + creases[i] * 0.05 - dm * 0.08;
    return { a, z, r };
  };
});

/* -------------------------------------------------------------------------------- skin */

await detail("sd_skin", async () => {
  const pores = specks(5801, 110, 110, 0.6, 0.35);
  const lumps = fbm(5802, 16, 16, 4);
  const blemish = specks(5803, 14, 14, 0.25, 0.5);
  const wrinkle = strokes(5804, S, S, 40, {
    length: 0.15,
    width: 0.45,
    turn: Math.PI * 2,
    bend: 1,
  });
  return (u, v, i) => {
    const p = pores(u, v);
    const b = blemish(u, v);
    const z = lumps(u, v) * 0.5 - p * 0.4 - wrinkle[i] * 0.4 - b * 0.1;
    const a = 0.5 + (lumps(u, v) - 0.5) * 0.1 - p * 0.08 - b * 0.16 - wrinkle[i] * 0.06;
    const r = 0.5 + p * 0.12 + b * 0.14 - bump(lumps(u, v) - 0.7, 0.1) * 0.1;
    return { a, z, r };
  };
});
