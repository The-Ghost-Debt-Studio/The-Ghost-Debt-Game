#!/usr/bin/env node
/**
 * The two shrines by the road, the Neak Ta's brick one and the wooden spirit house, and all that
 * people left on them (src/episodes/ep1/village/ShrineOfferings.ts). Every set is a colour
 * (`_bc`) and a normal map (`_n`), most with a roughness map (`_r`).
 *
 * The shrines:
 * - sh_brick:    running bond, 0.75 m, 10 courses: hand-made bricks, lime mortar, soot, moss.
 * - sh_paver:    one fired floor tile's face: wheel-worn, chipped, damp in it.
 * - sh_lime:     limewash over plaster, 1.4 m: coats flaked off, cracks, mildew, rain.
 * - sh_laterite: the footing's cut laterite: rust-red, pitted, black in the pits.
 * - sh_grey:     wood left out for thirty years, grain along u: silver, split, lichen.
 * - sh_red:      the same under red lacquer that is letting go.
 * - sh_moss:     a split shingle with moss and lichen on it.
 * - sh_gilt:     gold leaf over red, rubbed and crazed.
 * - sh_rust:     iron gone to scale.
 * The offerings:
 * - sh_wax:      wax that ran and set in a pool, seen from above: dust, soot, match ends.
 * - sh_stem:     a length of banana trunk, its sheaths up v. sh_stemcut: its cut end.
 * - sh_bamboo:   a split of bamboo, v along it, a node at both ends.
 * - sh_betel:    a betel leaf, cut out, stalk (bottom) to tip (top).
 * - sh_dryleaf:  a cut piece of banana leaf gone brown: midrib along u.
 * - sh_coconut:  a green coconut, its flower end (bottom) to its stalk (top).
 * - sh_marigold: a ray of a marigold, cut out, claw (bottom) to frill (top).
 * - sh_feather:  a black cock's feather, cut out, quill (bottom) to tip (top).
 * - sh_rag:      a strip of faded cotton, cut out, its end (bottom) frayed. Dyed by its tint.
 * - sh_doll:     the effigy's sack body: coarse cotton, hem (bottom) to neck (top), old blood.
 *
 * Run: node tools/build-shrine-textures.mjs [set…]
 */
import {
  blend,
  bump,
  cells,
  clamp,
  fbm,
  frac,
  lum,
  mix,
  MAT,
  noise,
  OUT,
  rng,
  scan,
  smooth,
  specks,
  strokes,
  swatch,
  wanted,
  weave,
} from "./texture-loom.mjs";

/* --------------------------------------------------------------------------- the shrines */

await weave("sh_brick", 1024, 1024, 2.2, async () => {
  const clay = await swatch(`${MAT}/rough_plaster_broken/rough_plaster_broken_BC.jpg`, 1024, 1024);
  const COURSES = 10;
  const ALONG = 4;
  const r = rng(901);
  const own = Array.from({ length: COURSES * ALONG }, () => [r(), r(), r(), r()]);
  const wob = fbm(902, 10, 20, 3);
  const grit = fbm(903, 90, 90, 3);
  const damp = fbm(904, 4, 3);
  const soot = fbm(905, 5, 4);
  const pits = specks(906, 60, 60, 0.35, 0.36);
  const lime = fbm(907, 14, 10, 4);
  const moss = fbm(908, 26, 26, 4);
  return (u, v, i) => {
    const x = u + (wob(u, v) - 0.5) * 0.008;
    const y = v + (wob(u + 0.5, v) - 0.5) * 0.007;
    const row = Math.floor(frac(y) * COURSES);
    const along = frac(x) * ALONG + (row % 2) / 2;
    const which = own[row * ALONG + (Math.floor(along) % ALONG)];
    const fx = frac(along);
    const fy = frac(frac(y) * COURSES);
    // Metres from the brick's nearest edge; its corners are knocked round.
    const ex = Math.min(fx, 1 - fx) * (0.75 / ALONG);
    const ey = Math.min(fy, 1 - fy) * (0.75 / COURSES);
    const edge = Math.min(ex, ey) - 0.004 * smooth(0.014, 0, Math.hypot(ex, ey));
    const face = smooth(0.0035, 0.0075, edge + (grit(u, v) - 0.5) * 0.004);
    const grain = (lum([clay[i * 3], clay[i * 3 + 1], clay[i * 3 + 2]]) - 128) / 128;
    let c = blend([126, 62, 42], [96, 44, 32], which[0]);
    c = blend(c, [148, 88, 58], smooth(0.7, 1, which[1]) * 0.7);
    c = blend(c, [58, 34, 30], smooth(0.72, 1, which[2]) * 0.75);
    c = c.map((n) => n * (0.82 + grit(u, v) * 0.34 + grain * 0.12));
    c = blend(c, [42, 24, 20], pits(u, v) * 0.65);
    c = blend(c, [166, 150, 128], smooth(0.6, 0.8, lime(u, v)) * 0.42);
    const mortar = blend([122, 112, 94], [78, 70, 58], grit(u + 0.3, v)).map((n) => n * 0.9);
    c = blend(mortar, c, face);
    const wet = smooth(0.45, 0.75, damp(u, v));
    const green = smooth(0.52, 0.72, moss(u, v)) * wet * (1 - face * 0.55);
    c = blend(c, [34, 30, 26], smooth(0.5, 0.8, soot(u, v)) * 0.5);
    c = blend(c, [58, 66, 34], green * 0.75);
    return {
      c,
      z: face * (2.6 + which[3] * 0.7) + grit(u, v) * 0.9 - pits(u, v) * 1 + green * 0.8,
      rough: 0.86 + grit(u, v) * 0.12 - wet * 0.1,
    };
  };
});

await weave("sh_paver", 1024, 1024, 1.8, async () => {
  const worn = fbm(911, 4, 4, 5);
  const grit = fbm(912, 110, 110, 3);
  const tone = fbm(913, 3, 5);
  const wax = fbm(914, 9, 9, 4);
  const chips = specks(915, 22, 22, 0.3, 0.42);
  const pits = specks(916, 70, 70, 0.4, 0.34);
  const crack = strokes(917, 1024, 1024, 12, { length: 0.3, width: 0.7, bend: 1.8 });
  const drag = strokes(918, 1024, 1024, 90, { length: 0.1, width: 0.5, bend: 1 });
  const straw = strokes(919, 1024, 1024, 60, { length: 0.02, width: 0.9 });
  return (u, v, i) => {
    const smoothed = smooth(0.42, 0.68, worn(u, v));
    const chip = chips(u, v);
    const pit = pits(u, v) * (1 - smoothed * 0.5);
    let c = blend([98, 50, 36], [134, 78, 54], tone(u, v));
    c = blend(c, [66, 38, 32], (1 - smoothed) * 0.6);
    c = c.map((n) => n * (0.84 + grit(u, v) * 0.32));
    c = blend(c, [142, 92, 66], drag[i] * 0.22);
    c = blend(c, [150, 92, 64], chip * 0.5);
    c = blend(c, [36, 22, 18], pit * 0.6);
    c = blend(c, [44, 28, 22], straw[i] * 0.55);
    c = blend(c, [22, 15, 13], crack[i] * 0.85);
    // Years of dripped wax and oil have soaked in dark and shiny.
    const fat = smooth(0.54, 0.72, wax(u, v));
    c = blend(c, [40, 24, 18], fat * 0.5);
    return {
      c,
      z:
        grit(u, v) * (1.2 - smoothed * 0.7) -
        chip * 2 -
        pit * 1.1 -
        crack[i] * 2.4 -
        straw[i] * 0.9 -
        drag[i] * 0.2,
      rough: 0.9 - smoothed * 0.16 - fat * 0.26 + grit(u, v) * 0.1,
    };
  };
});

await weave("sh_lime", 1024, 1024, 1.6, async () => {
  const trowel = await scan("white_plaster_rough_01", 1024, 1024);
  const coat = fbm(921, 6, 5, 6);
  const tone = fbm(922, 3, 3, 4);
  const rain = fbm(923, 26, 3, 4);
  const mildew = fbm(924, 18, 14, 5);
  const black = specks(925, 70, 70, 0.4, 0.4);
  const net = cells(926, 7, 7);
  const bend = fbm(927, 14, 14, 3);
  const grit = fbm(928, 120, 120, 2);
  const brush = noise(929, 5, 190);
  return (u, v, i) => {
    const [a, b] = net(u + (bend(u, v) - 0.5) * 0.09, v + (bend(u + 0.4, v) - 0.5) * 0.09);
    const crack = smooth(0.03, 0.008, b - a) * smooth(0.46, 0.6, tone(u + 0.2, v));
    // Coat on coat: where the top one has come away the edge is sharp and the plaster is darker.
    const off = smooth(0.565, 0.58, coat(u, v));
    const deep = smooth(0.66, 0.675, coat(u, v));
    const lip = smooth(0.545, 0.565, coat(u, v)) * (1 - off);
    const wet = smooth(0.42, 0.75, rain(u, v));
    const mould = smooth(0.5, 0.74, mildew(u, v)) * (0.45 + wet * 0.55);
    let c = blend([166, 156, 130], [142, 130, 102], tone(u, v));
    c = c.map((n) => n * (0.93 + brush(u, v) * 0.04 + trowel[i] * 0.2));
    c = blend(c, [122, 106, 80], off * 0.75);
    c = blend(c, [104, 76, 56], deep * 0.7);
    c = blend(c, [186, 178, 156], lip * 0.45);
    c = blend(c, [84, 80, 60], wet * 0.36);
    c = blend(c, [46, 48, 36], mould * 0.6);
    c = blend(c, [28, 28, 22], black(u, v) * (0.15 + mould * 0.7));
    c = blend(c, [52, 44, 34], crack * 0.75);
    return {
      c: c.map((n) => n * (0.94 + grit(u, v) * 0.12)),
      z:
        trowel[i] * 1.3 +
        brush(u, v) * 0.15 +
        grit(u, v) * 0.5 -
        off * 2.2 -
        deep * 2 +
        lip * 0.5 -
        crack * 2.2,
      rough: 0.86 + off * 0.08 + grit(u, v) * 0.1 - wet * 0.08,
    };
  };
});

await weave("sh_laterite", 1024, 1024, 2.4, async () => {
  const net = cells(931, 34, 34);
  const bend = fbm(932, 30, 30, 3);
  const tone = fbm(933, 8, 8, 5);
  const big = specks(934, 20, 20, 0.42, 0.46);
  const grit = fbm(935, 120, 120, 2);
  const green = fbm(936, 9, 9, 5);
  return (u, v) => {
    const [a, , who] = net(u + (bend(u, v) - 0.5) * 0.03, v + (bend(u, v + 0.5) - 0.5) * 0.03);
    const hole = Math.max(big(u, v), smooth(0.42, 0.2, a) * (who > 0.55 ? 1 : 0.25));
    const t = tone(u, v);
    let c = blend([120, 56, 34], [84, 38, 28], smooth(0.35, 0.65, t));
    c = blend(c, [150, 96, 50], smooth(0.6, 0.78, tone(u + 0.4, v + 0.1)) * 0.55);
    c = blend(c, [58, 34, 30], smooth(0.62, 0.8, tone(u + 0.1, v + 0.6)) * 0.6);
    c = c.map((n) => n * (0.8 + grit(u, v) * 0.38));
    c = blend(c, [28, 16, 13], hole * 0.82);
    const damp = smooth(0.52, 0.72, green(u, v));
    c = blend(c, [52, 58, 32], damp * 0.5 * (1 - hole * 0.6));
    c = blend(c, [134, 132, 112], smooth(0.66, 0.76, green(u + 0.5, v + 0.3)) * 0.35);
    return { c, z: 2 - hole * 3 + grit(u, v) * 1 + t * 1.2 + damp * 0.3, rough: 0.94 };
  };
});

/** Old outdoor wood at a point: its grain along u, its splits, its silver. */
async function weathered(seed) {
  const grain = await swatch(`${MAT}/teak_veneer/teak_veneer_BC.jpg`, 1024, 1024);
  const figure = fbm(seed, 3, 22, 4);
  const fine = noise(seed + 1, 10, 800);
  const furrow = fbm(seed + 2, 4, 130, 3);
  const tone = fbm(seed + 3, 4, 3, 4);
  const splits = strokes(seed + 4, 1024, 1024, 46, { length: 0.34, width: 1.5, turn: 0.05 });
  const hair = strokes(seed + 5, 1024, 1024, 150, { length: 0.14, width: 0.6, turn: 0.1 });
  const spots = specks(seed + 6, 44, 44, 0.26, 0.4);
  const lichen = fbm(seed + 7, 14, 14, 5);
  const worm = specks(seed + 8, 90, 90, 0.05, 0.3);
  return (u, v, i) => {
    const light = (lum([grain[i * 3], grain[i * 3 + 1], grain[i * 3 + 2]]) - 120) / 128;
    const ridge = furrow(u, v) * 0.6 + figure(u, v) * 0.4;
    const split = Math.max(splits[i], hair[i] * 0.6);
    let c = blend([74, 64, 52], [126, 116, 98], smooth(0.3, 0.72, ridge));
    c = blend(c, [92, 66, 44], smooth(0.45, 0.85, tone(u, v)) * 0.4);
    c = c.map((n) => n * (0.88 + fine(u, v) * 0.2 + light * 0.22));
    c = blend(c, [30, 24, 20], smooth(0.56, 0.8, tone(u + 0.4, v + 0.3)) * 0.45);
    c = blend(c, [20, 16, 13], split * 0.9);
    c = blend(c, [30, 26, 20], spots(u, v) * 0.5);
    c = blend(c, [14, 11, 9], worm(u, v) * 0.9);
    const scab = smooth(0.6, 0.8, lichen(u, v) + (fine(u, v) - 0.5) * 0.1);
    c = blend(c, [112, 114, 94], scab * 0.28);
    return {
      c,
      z: ridge * 2.4 + fine(u, v) * 0.5 + light * 0.6 - split * 3 - worm(u, v) * 1.6 + scab * 0.6,
      rough: 0.9 + fine(u, v) * 0.08,
      lichen: lichen(u, v),
      tone: tone(u, v),
      split,
    };
  };
}

await weave("sh_grey", 1024, 1024, 1.8, () => weathered(941));

await weave("sh_red", 1024, 1024, 1.7, async () => {
  const bare = await weathered(961);
  const coat = fbm(971, 7, 12, 6);
  const tone = fbm(972, 4, 4, 4);
  const net = cells(973, 74, 34);
  const bend = fbm(974, 20, 20, 3);
  const grime = fbm(975, 5, 7, 5);
  return (u, v, i) => {
    const wood = bare(u, v, i);
    const [a, b] = net(u + (bend(u, v) - 0.5) * 0.02, v + (bend(u, v + 0.4) - 0.5) * 0.02);
    const craze = smooth(0.11, 0.02, b - a) * smooth(0.42, 0.62, tone(u + 0.2, v + 0.6));
    // It lets go along the splits first, and curls at its edges.
    const hold = coat(u, v) + wood.split * 0.16 + craze * 0.025;
    const here = smooth(0.615, 0.6, hold);
    const lip = smooth(0.575, 0.598, hold) * here;
    let c = blend([92, 21, 13], [58, 14, 11], smooth(0.35, 0.7, tone(u, v)));
    c = blend(c, [108, 48, 34], smooth(0.58, 0.8, tone(u + 0.5, v + 0.2)) * 0.45);
    c = blend(c, [40, 12, 10], craze * 0.5);
    c = blend(c, [140, 72, 54], lip * 0.4);
    c = blend(wood.c, c, here);
    c = blend(c, [24, 17, 14], smooth(0.52, 0.8, grime(u, v)) * 0.55);
    return {
      c,
      z: wood.z * (1 - here * 0.7) + here * 2.2 + lip * 0.7 - craze * here * 0.5,
      rough: mix(wood.rough, 0.8 + smooth(0.5, 0.8, grime(u, v)) * 0.12, here),
    };
  };
});

await weave("sh_moss", 1024, 1024, 2, async () => {
  const bare = await weathered(981);
  const clump = fbm(991, 10, 10, 5);
  const fur = fbm(992, 130, 130, 2);
  const scabs = specks(993, 13, 13, 0.4, 0.46);
  return (u, v, i) => {
    const wood = bare(u, v, i);
    const moss = smooth(0.5, 0.64, clump(u, v) + (fur(u, v) - 0.5) * 0.1 + wood.split * 0.05);
    const scab = scabs(u, v) * (1 - moss);
    let c = wood.c.map((n) => n * 0.72);
    c = blend(c, blend([126, 134, 112], [92, 102, 80], fur(u, v)), scab * 0.6);
    c = blend(c, blend([30, 38, 15], [74, 84, 32], fur(u, v)), moss * 0.92);
    return {
      c,
      z: wood.z * (1 - moss * 0.6) + moss * (1.6 + fur(u, v) * 2.2) + scab * 0.9,
      rough: 0.97,
    };
  };
});

await weave("sh_gilt", 1024, 512, 1.4, async () => {
  const leaf = fbm(1001, 8, 8, 5);
  const rub = fbm(1002, 4, 6, 5);
  const net = cells(1003, 120, 60);
  const fret = fbm(1007, 7, 5, 3);
  const bend = fbm(1004, 20, 20, 3);
  const tone = fbm(1005, 12, 8, 3);
  const grain = noise(1006, 8, 190);
  return (u, v) => {
    const [a, b, who] = net(u + (bend(u, v) - 0.5) * 0.02, v + (bend(u, v + 0.4) - 0.5) * 0.02);
    const craze = smooth(0.1, 0.015, b - a) * smooth(0.48, 0.66, fret(u, v));
    const gone = smooth(0.5, 0.6, rub(u, v) + (who - 0.5) * 0.07 + craze * 0.03);
    const bare = smooth(0.64, 0.7, rub(u, v));
    let c = blend([148, 104, 42], [186, 142, 70], leaf(u, v));
    c = blend(c, [96, 62, 28], smooth(0.5, 0.75, tone(u, v)) * 0.6);
    // The leaf was laid in small squares, each lapping the last.
    const lap = Math.max(bump(frac(u * 9) - 0.5, 0.02), bump(frac(v * 4.5) - 0.5, 0.02));
    c = blend(c, [206, 168, 92], lap * 0.35);
    c = blend(c, [40, 22, 14], craze * 0.5);
    c = blend(c, [92, 26, 16], gone * 0.9);
    c = blend(c, [72, 58, 46], bare * 0.9);
    c = c.map((n) => n * (0.9 + grain(u, v) * 0.16));
    return {
      c,
      z: (1 - gone) * 1.1 - craze * 0.5 + lap * 0.3 - bare * 1 + grain(u, v) * (0.3 + bare * 1.3),
      rough: mix(0.4 + tone(u, v) * 0.14, 0.82, Math.max(gone, bare)),
    };
  };
});

await weave("sh_rust", 512, 512, 2.4, async () => {
  const scale = fbm(1011, 9, 9, 5);
  const grit = fbm(1012, 70, 70, 3);
  const flakes = specks(1013, 18, 18, 0.45, 0.46);
  return (u, v) => {
    const s = scale(u, v);
    let c = blend([58, 30, 20], [116, 58, 28], smooth(0.35, 0.68, s));
    c = blend(c, [32, 24, 22], smooth(0.58, 0.8, scale(u + 0.5, v + 0.3)) * 0.8);
    c = blend(c, [152, 86, 40], smooth(0.66, 0.9, grit(u, v)) * 0.55);
    c = blend(c, [40, 20, 15], flakes(u, v) * 0.6);
    return {
      c,
      z: s * 2.4 + grit(u, v) * 1.5 - flakes(u, v) * 1.4,
      rough: 0.86 + grit(u, v) * 0.12,
    };
  };
});

/* ------------------------------------------------------------------------- the offerings */

await weave("sh_wax", 512, 512, 1.6, async () => {
  const pool = fbm(1021, 4, 4, 3);
  const cloud = fbm(1022, 9, 9, 4);
  const dust = fbm(1023, 60, 60, 3);
  const soot = specks(1024, 26, 26, 0.12, 0.34);
  const ends = strokes(1025, 512, 512, 6, { length: 0.045, width: 1.1 });
  const hair = strokes(1026, 512, 512, 10, { length: 0.16, width: 0.45, bend: 2.4 });
  return (u, v, i) => {
    // It came a little at a time: terraces, each with a soft round lip.
    const level = pool(u, v) * 7 + cloud(u, v) * 0.9;
    const step = frac(level);
    const lip = smooth(0, 0.12, step) * smooth(0.34, 0.12, step);
    const up = Math.floor(level) + smooth(0, 0.14, step);
    const dirt = smooth(0.46, 0.74, cloud(u + 0.4, v + 0.2));
    let c = blend([204, 178, 128], [176, 144, 94], smooth(0.3, 0.7, cloud(u, v)));
    c = blend(c, [224, 204, 162], lip * 0.45);
    c = blend(c, [134, 104, 68], smooth(0.12, 0, step) * 0.4);
    c = blend(c, [112, 92, 68], dirt * (0.3 + dust(u, v) * 0.5));
    c = blend(c, [26, 20, 16], Math.max(soot(u, v) * 0.5, ends[i] * 0.9, hair[i] * 0.35));
    return {
      c,
      z: up * 0.55 + lip * 0.35 + ends[i] * 1.4 + dust(u, v) * 0.35,
      rough: 0.36 + dirt * 0.34 + soot(u, v) * 0.2,
    };
  };
});

await weave("sh_stem", 1024, 512, 1.5, async () => {
  const fibre = noise(1031, 340, 5);
  const fibre2 = noise(1032, 130, 3);
  const tone = fbm(1033, 7, 3, 4);
  const rot = fbm(1034, 9, 7, 5);
  const sap = fbm(1035, 46, 3, 3);
  const bruise = specks(1036, 30, 12, 0.3, 0.44);
  const nicks = strokes(1037, 1024, 512, 34, { length: 0.03, width: 0.9, about: 1.57, turn: 0.5 });
  const r = rng(1038);
  // Sheaths overlap round the trunk; each one's edge climbs a little as it goes up.
  const edges = Array.from({ length: 5 }, (_, k) => [(k + r() * 0.5) / 5, (r() - 0.5) * 0.12, r()]);
  return (u, v, i) => {
    let lap = 0;
    let shade = 0;
    let who = 0;
    let near = 9;
    for (const [at, lean, own] of edges) {
      const d = frac(u - at - lean * (v - 0.5) + 0.5) - 0.5;
      lap = Math.max(lap, bump(d, 0.0035));
      if (d < 0) shade = Math.max(shade, smooth(-0.03, 0, d));
      if (d > 0 && d < near) [near, who] = [d, own];
    }
    const line = fibre(u, v) * 0.55 + fibre2(u, v) * 0.45;
    const low = smooth(0.55, 1, v);
    let c = blend([146, 156, 98], [176, 178, 130], tone(u, v));
    c = blend(c, [108, 128, 66], smooth(0.5, 0.9, who + tone(u + 0.3, v) * 0.3) * 0.6);
    c = c.map((n) => n * (0.84 + line * 0.26) * (1 - shade * 0.34));
    c = blend(c, [196, 190, 142], lap * 0.5);
    const brown = smooth(0.52, 0.74, rot(u, v) + low * 0.1 + lap * 0.05);
    c = blend(c, [112, 88, 50], brown * 0.5);
    c = blend(c, [58, 40, 24], Math.max(bruise(u, v) * 0.7, nicks[i] * 0.7));
    // The cut weeps: its sap dries brown down the side.
    const weep = smooth(0.56, 0.72, sap(u, v)) * smooth(0.6, 0.0, v);
    c = blend(c, [82, 54, 28], weep * 0.6);
    return {
      c,
      z: line * 1.2 + lap * 2 - shade * 1.4 - nicks[i] * 1.2 - bruise(u, v) * 0.5,
      rough: 0.44 + brown * 0.3 + line * 0.1 - weep * 0.1,
    };
  };
});

await weave("sh_stemcut", 512, 512, 2.4, async () => {
  const net = cells(1041, 34, 34);
  const wob = fbm(1042, 5, 5, 3);
  const brown = fbm(1043, 6, 6, 4);
  return (u, v) => {
    const x = u * 2 - 1;
    const y = v * 2 - 1;
    const d = Math.hypot(x, y) + (wob(u, v) - 0.5) * 0.05;
    const a = Math.atan2(y, x);
    // Crescents of sheath wrapped one round another, full of air cells, about a pale heart.
    const spiral = d * 5.2 + a / (Math.PI * 2);
    const wall = bump(frac(spiral + 0.5) - 0.5, 0.11) * smooth(0.14, 0.22, d);
    const [p, q] = net(u, v);
    const cell = smooth(0.02, 0.3, q - p) * (1 - wall) * smooth(0.16, 0.24, d);
    let c = blend([186, 178, 128], [150, 140, 88], cell);
    c = blend(c, [204, 198, 154], wall * 0.7);
    c = blend(c, [214, 206, 166], smooth(0.2, 0.1, d));
    c = blend(c, [116, 80, 42], smooth(0.4, 0.75, brown(u, v) + d * 0.12) * 0.7);
    c = blend(c, [96, 112, 58], smooth(0.9, 0.98, d) * 0.7);
    return { c, z: wall * 1.8 - cell * 1.6 + smooth(0.2, 0.1, d), rough: 0.5 + cell * 0.25 };
  };
});

await weave("sh_bamboo", 256, 512, 1.6, async () => {
  const fibre = noise(1051, 90, 4);
  const tone = fbm(1052, 4, 5, 4);
  const spot = specks(1053, 14, 24, 0.3, 0.4);
  return (u, v) => {
    const node = Math.min(v, 1 - v);
    const ring = bump(node - 0.012, 0.008);
    const under = bump(node - 0.035, 0.012);
    let c = blend([164, 146, 86], [138, 128, 70], tone(u, v));
    c = blend(c, [112, 118, 58], smooth(0.5, 0.8, tone(u + 0.5, v)) * 0.6);
    c = c.map((n) => n * (0.86 + fibre(u, v) * 0.24));
    c = blend(c, [84, 62, 34], ring * 0.7 + spot(u, v) * 0.55);
    c = blend(c, [186, 174, 130], under * 0.45);
    return { c, z: ring * 2.6 - under * 0.8 + fibre(u, v) * 0.8, rough: 0.46 + spot(u, v) * 0.3 };
  };
});

await weave("sh_betel", 512, 512, 1.8, async () => {
  const net = cells(1061, 30, 30);
  const tone = fbm(1062, 5, 5, 4);
  const spot = specks(1063, 16, 16, 0.22, 0.4);
  const rag = fbm(1064, 20, 20, 3);
  return (u, v) => {
    const x = (u - 0.5) * 2;
    const y = 1 - v;
    // A heart drawn to a point: the widest a third of the way up, two lobes at the stalk.
    const t = clamp((y - 0.1) / 0.87);
    const half = 0.94 * Math.sin(Math.PI * t ** 0.52) ** 0.8 * (1 - 0.32 * t ** 3);
    const lobe = y < 0.2 ? smooth(0.05, 0.17, y + Math.abs(x) ** 1.6 * 0.12 - 0.03) : 1;
    const inside = half * lobe - Math.abs(x);
    const stalk = Math.abs(x) < 0.026 && y < 0.24;
    const a = inside > 0.006 + (rag(u, v) - 0.5) * 0.02 || stalk ? 1 : 0;
    // Five ribs start together at the stalk and bow out toward the tip.
    let rib = bump(x, 0.016);
    for (const bow of [0.42, 0.78])
      for (const side of [-1, 1])
        rib = Math.max(
          rib,
          bump(x - side * bow * Math.sin(Math.PI * clamp((y - 0.17) / 0.8) ** 0.62), 0.013) *
            smooth(0.15, 0.24, y) *
            0.8,
        );
    const [p, q] = net(u, v);
    const lace = smooth(0.12, 0.02, q - p);
    const side = bump(frac((y - Math.abs(x) * 0.5) * 11) - 0.5, 0.07) * 0.6;
    let c = blend([34, 66, 26], [58, 92, 34], tone(u, v));
    c = blend(c, [92, 118, 56], rib * 0.75 + side * 0.25 + lace * 0.16);
    c = blend(c, [124, 112, 44], smooth(0.6, 0.8, tone(u + 0.4, v + 0.3)) * 0.5);
    c = blend(c, [70, 48, 24], Math.max(spot(u, v) * 0.8, smooth(0.07, 0.01, inside) * 0.6));
    return {
      c,
      a,
      z: rib * 2.6 + side * 1 + lace * 0.6 + tone(u, v) * 0.8,
      rough: 0.36 + tone(u, v) * 0.12 + spot(u, v) * 0.3,
    };
  };
});

await weave("sh_dryleaf", 1024, 640, 2, async () => {
  const bend = fbm(1071, 5, 4);
  const tone = fbm(1072, 6, 5, 4);
  const edge = fbm(1073, 26, 16, 4);
  const mould = specks(1074, 50, 30, 0.35, 0.42);
  const crumple = fbm(1075, 14, 6, 4);
  const r = rng(1076);
  const tears = Array.from({ length: 12 }, (_, k) => [
    (k + r()) / 12,
    r() > 0.5,
    0.08 + r() * 0.24,
  ]);
  return (u, v) => {
    const off = v - 0.5 + Math.sin(u * 5) * 0.012;
    const across = Math.abs(off) * 2;
    const along = u - 0.07 * across * across + (bend(u, v) - 0.5) * 0.02;
    const vein = (Math.cos(along * Math.PI * 2 * 78) + 1) / 2;
    const major = bump(frac(along * 18) - 0.5, 0.06);
    const rib = bump(off, 0.022);
    const rim = Math.min(u, 1 - u, (v * 640) / 1024, ((1 - v) * 640) / 1024);
    let a = smooth(0.002, 0.006, rim + (edge(u * 2, v) - 0.58) * 0.03) > 0.5 ? 1 : 0;
    for (const [at, low, deep] of tears) {
      const from = low ? 1 - v : v;
      if (from > deep) continue;
      if (Math.abs(along - at - (bend(u * 3, v) - 0.5) * 0.004) < 0.005 * (1 - from / deep)) a = 0;
    }
    const t = tone(u, v);
    let c = blend([96, 70, 40], [136, 106, 62], t);
    c = blend(c, [92, 92, 46], smooth(0.56, 0.76, tone(u + 0.3, v + 0.6)) * 0.55);
    c = c.map((n) => n * (0.78 + vein * 0.24 + crumple(u, v) * 0.14));
    c = blend(c, [158, 130, 84], rib * 0.7 + major * 0.25);
    c = blend(c, [52, 34, 20], smooth(0.05, 0.005, rim) * 0.7);
    c = blend(c, [36, 26, 18], mould(u, v) * 0.75);
    return { c, a, z: vein * 1 + major + rib * 2.4 + crumple(u, v) * 3, rough: 0.82 + t * 0.12 };
  };
});

await weave("sh_coconut", 1024, 512, 1.5, async () => {
  const fibre = noise(1081, 260, 7);
  const tone = fbm(1082, 6, 5, 5);
  const scars = specks(1083, 24, 12, 0.34, 0.46);
  const fine = specks(1084, 90, 46, 0.4, 0.4);
  const rubs = strokes(1085, 1024, 512, 40, { length: 0.07, width: 1, bend: 1.4 });
  const cork = fbm(1086, 30, 18, 4);
  return (u, v, i) => {
    const y = 1 - v;
    // Three soft keels run from stalk to end; the fibres of the husk show under the skin.
    const keel = (Math.cos(u * Math.PI * 6) + 1) / 2;
    let c = blend([58, 88, 34], [92, 116, 48], tone(u, v));
    c = blend(c, [128, 128, 58], smooth(0.5, 0.75, tone(u + 0.5, v + 0.2)) * 0.6);
    c = blend(c, [108, 130, 62], keel * 0.22);
    c = c.map((n) => n * (0.92 + fibre(u, v) * 0.14));
    const scar = Math.max(scars(u, v) * smooth(0.35, 0.6, cork(u, v)), rubs[i] * 0.8);
    c = blend(c, blend([126, 100, 64], [84, 62, 38], cork(u, v)), scar * 0.85);
    c = blend(c, [62, 56, 26], fine(u, v) * 0.4);
    // Pale and corky round the stalk, brown at the flower's end.
    const top = smooth(0.8, 0.95, y + (cork(u, v) - 0.5) * 0.06);
    c = blend(c, blend([150, 128, 84], [106, 82, 48], cork(u, v)), top * 0.85);
    c = blend(c, [78, 56, 32], smooth(0.1, 0.02, y + (cork(u, v) - 0.5) * 0.05) * 0.85);
    return {
      c,
      z: fibre(u, v) * 0.4 + keel * 0.5 - scar * 0.9 + cork(u, v) * (scar + top) * 1.8,
      rough: 0.34 + scar * 0.45 + top * 0.45 + tone(u, v) * 0.12,
    };
  };
});

await weave("sh_marigold", 256, 256, 1.8, async () => {
  const fibre = noise(1091, 22, 2);
  const tone = fbm(1092, 4, 4, 3);
  const frill = fbm(1093, 9, 2, 3);
  return (u, v) => {
    const x = (u - 0.5) * 2;
    const y = 1 - v;
    const half = 0.2 + 0.76 * smooth(0, 0.62, y);
    const top = 0.95 - 0.12 * x * x - 0.17 * frill(u, 0.5) - 0.1 * bump(x, 0.08);
    const a = Math.abs(x) < half && y < top ? 1 : 0;
    const rim = smooth(0.1, 0, Math.min(half - Math.abs(x), top - y));
    let c = blend([196, 84, 12], [226, 134, 26], clamp(y * 0.8 + tone(u, v) * 0.3));
    c = blend(c, [134, 42, 10], smooth(0.35, 0, y) * 0.7);
    c = c.map((n) => n * (0.82 + fibre(u, v) * 0.26));
    c = blend(c, [112, 56, 20], rim * 0.5);
    return { c, a, z: fibre(u, v) * 1.8 + bump(x, 0.1) * -1 };
  };
});

await weave("sh_feather", 256, 1024, 1.8, async () => {
  const barb = fbm(1101, 8, 60, 2);
  const tone = fbm(1102, 3, 7, 3);
  const r = rng(1103);
  const splits = Array.from({ length: 11 }, () => [0.16 + r() * 0.7, r() > 0.5 ? 1 : -1, r()]);
  return (u, v) => {
    const y = 1 - v;
    const spine = 0.5 + 0.02 * Math.sin(y * 3);
    const x = (u - spine) * 2;
    const side = x < 0 ? 1.04 : 0.8;
    const half = side * Math.sin(Math.PI * clamp((y - 0.1) / 0.9) ** 0.62) ** 0.62 * 0.92;
    const sweep = y - Math.abs(x) * 0.17;
    // Barbs hook together; where they have come unhooked the feather is split.
    const line = (Math.sin(sweep * Math.PI * 2 * 92 + barb(u, v) * 2) + 1) / 2;
    let a = y > 0.1 && Math.abs(x) < half - barb(u, v) * 0.05 ? 1 : 0;
    const down = smooth(0.3, 0.12, y);
    if (down > 0 && line < down * 0.75 && Math.abs(x) > 0.07) a = 0;
    for (const [at, way, deep] of splits)
      if (x * way > half * (0.35 + deep * 0.45) && Math.abs(sweep - at) < 0.007 * Math.abs(x))
        a = 0;
    const quill = Math.abs(x) < 0.035 * (1.25 - y) ? 1 : 0;
    if (quill) a = 1;
    // Black, but a cock's black: green and violet where it turns to the light.
    let c = blend([15, 17, 18], [26, 40, 36], smooth(0.4, 0.7, tone(u, v)) * smooth(0.3, 0.6, y));
    c = blend(c, [34, 26, 44], smooth(0.55, 0.8, tone(u + 0.5, v + 0.3)) * 0.6);
    c = c.map((n) => n * (0.7 + line * 0.55));
    c = blend(c, [64, 60, 56], down * 0.6);
    if (quill) c = blend([44, 38, 32], [150, 138, 116], smooth(0.5, 0, y));
    return { c, a, z: line * 1.1 + quill * 3, rough: 0.36 + down * 0.5 - quill * 0.06 };
  };
});

await weave("sh_rag", 512, 1024, 1.6, async () => {
  const W = 128;
  const H = 256;
  const slubU = noise(1111, 6, H);
  const slubV = noise(1112, W, 8);
  const fade = fbm(1113, 3, 5, 4);
  const stain = fbm(1114, 4, 6, 5);
  const crease = fbm(1115, 9, 3, 4);
  const mould = specks(1116, 40, 80, 0.4, 0.42);
  const r = rng(1117);
  const ends = Array.from({ length: W }, () => r());
  return (u, v) => {
    const y = 1 - v;
    const warp = Math.sin(u * Math.PI * 2 * W);
    const weft = Math.sin(v * Math.PI * 2 * H);
    const over = (Math.floor(u * W * 2) + Math.floor(v * H * 2)) % 2 ? warp : weft;
    const thread = Math.abs(over) * (0.7 + slubU(u, v) * 0.3 + slubV(u, v) * 0.3);
    // The end is torn, not cut: the weft has dropped out and the warp hangs in strings.
    const k = Math.floor(u * W);
    const string = ends[k] * 0.05 + ends[(k * 7) % W] * 0.02;
    const loose = 0.055 + 0.012 * Math.sin(u * 9);
    let a = 1;
    if (y < loose) a = Math.abs(frac(u * W) - 0.5) < 0.3 && y > string ? 1 : 0;
    const edge = Math.min(u, 1 - u);
    if (edge < 0.012 + slubU(u, v * 3) * 0.018) a = 0;
    let c = [206, 200, 186].map((n) => n * (0.76 + thread * 0.26));
    c = blend(c, [232, 226, 212], smooth(0.5, 0.8, fade(u, v)) * 0.55);
    c = blend(c, [112, 94, 68], smooth(0.52, 0.78, stain(u, v)) * 0.6);
    c = blend(c, [96, 80, 58], smooth(0.22, 0.02, y) * 0.5);
    c = blend(c, [44, 40, 34], mould(u, v) * smooth(0.45, 0.65, stain(u + 0.3, v)) * 0.8);
    return { c, a, z: thread * 1.3 + crease(u, v) * 3 };
  };
});

await weave("sh_doll", 1024, 1024, 1.8, async () => {
  const N = 190;
  const slubU = noise(1121, 8, N);
  const slubV = noise(1122, N, 8);
  const tone = fbm(1123, 5, 5, 4);
  const mud = fbm(1124, 9, 7, 5);
  const seep = fbm(1125, 22, 22, 4);
  const crease = fbm(1126, 26, 4, 4);
  const mould = specks(1127, 70, 70, 0.3, 0.42);
  const r = rng(1128);
  const runs = Array.from({ length: 9 }, () => [(r() - 0.5) * 0.11, 0.1 + r() * 0.42, r()]);
  return (u, v) => {
    const warp = Math.sin(u * Math.PI * 2 * N);
    const weft = Math.sin(v * Math.PI * 2 * N);
    const over = (Math.floor(u * N * 2) + Math.floor(v * N * 2)) % 2 ? warp : weft;
    const thread = Math.abs(over) * (0.65 + slubU(u, v) * 0.4 + slubV(u, v) * 0.35);
    let c = blend([168, 150, 118], [140, 122, 92], tone(u, v)).map(
      (n) => n * (0.72 + thread * 0.3),
    );
    // Gathered at the neck: dark in the gathers.
    c = blend(c, [70, 56, 40], smooth(0.22, 0, v) * crease(u, 0.2) * 0.9);
    const wet = smooth(0.5, 0.95, v + (mud(u, v) - 0.5) * 0.55);
    c = blend(c, [74, 54, 34], wet * 0.78);
    c = blend(c, [34, 32, 24], mould(u, v) * (0.3 + wet * 0.5));
    // The nail went in at 3/4 of the way round: it bled there, and ran.
    const [x, y] = [u - 0.75, v - 0.28];
    let blood = smooth(0.105, 0.03, Math.hypot(x, y * 1.15) + (seep(u, v) - 0.5) * 0.07);
    for (const [at, long, own] of runs) {
      const d = x - at - (seep(0.2, v) - 0.5) * 0.02;
      const wide = 0.0045 + own * 0.005;
      blood = Math.max(
        blood,
        bump(d, wide) * smooth(-0.03, 0.02, y) * smooth(long + 0.02, long - 0.05, y) * 0.95,
      );
    }
    // Dried: an even brown red with a darker line where it stopped.
    const dry = smooth(0.22, 0.42, blood);
    const ring = dry * smooth(0.72, 0.4, blood);
    c = blend(c, [96, 70, 46], smooth(0.06, 0.24, blood) * 0.45);
    c = blend(c, blend([66, 15, 10], [42, 10, 8], seep(u + 0.3, v)), dry * (0.8 + thread * 0.12));
    c = blend(c, [30, 10, 8], ring * 0.55);
    // Sewn up the back with big stitches.
    const back = bump(frac(u + 0.25) - 0.5 + Math.sin(v * 30) * 0.002, 0.003);
    const stitch = Math.abs(frac(v * 26) - 0.5) < 0.3 ? bump(frac(u + 0.25) - 0.5, 0.011) : 0;
    c = blend(c, [40, 28, 20], back * 0.7);
    c = blend(c, [54, 18, 16], stitch * 0.7);
    return {
      c,
      z: thread * 1.2 + crease(u, v) * 2 - back * 1.5 + stitch * 1.4 - blood * 0.3,
      rough: 0.94 - blood * 0.3,
    };
  };
});

if (wanted.length) console.log("only", wanted.join(" "), "in", OUT);
