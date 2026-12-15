#!/usr/bin/env node
/**
 * The village's second detail pass (src/episodes/ep1/village/VillageDetailPass.ts and friends):
 * the road's poles and culvert, the farm gate, the warded side fence, the well's stone, the
 * funeral table's fruit and everything on the shop shelves. Every set is a colour (`_bc`) and a
 * normal map (`_n`), most with a roughness map (`_r`).
 *
 * The road:
 * - vd_pole:      a creosoted hardwood power pole, grain up v: checks, nail scars, a muddy foot.
 * - vd_hardware:  pole iron gone dark brown, scale and drips, galvanising showing in the wear.
 * - vd_tank:      a pole transformer's grey-green paint, rust running down from every seam.
 * - vd_glaze:     the brown glaze of a porcelain insulator: crazed, dusty, chipped to biscuit.
 * - vd_enamel:    green vitreous enamel, the lamp shade's: chips to black iron, fly specks.
 * - vd_whitewash: limewash on cast concrete: brush marks, flaking, red dust splashed up.
 *                 Painted white; tinted red, it is the marker posts' band.
 * - vd_concrete:  cast concrete, the culvert's: shutter-board lines, blowholes, damp, laterite.
 * The farm gate:
 * - vd_gatesteel: a welded steel gate's paint, a faded blue-green, chipped and rusting through.
 * - vd_render:    cement render over brick, once whitewashed: hairline cracks, damp foot, soot.
 * The ward on the side fence:
 * - vd_plank:     a sawn board left out for years, grain along u: grey, split, rain-streaked.
 * - vd_cord:      three-ply red cotton cord, twisted, along v: faded, frayed, dirty.
 * The well's stone:
 * - vd_rope:      three-strand hemp rope, along v: hairy, darkened by hands and water.
 * The funeral table:
 * - vd_peel:      an orange's peel: oil-gland pits, a green blush, small scars.
 * The shop shelves (all near white: the goods keep their own colours, these multiply them):
 * - vd_card:      printed card and paper: fibres, scuffs, crushed corners, shelf dust.
 * - vd_plastic:   moulded plastic: scuffs, a parting line, greasy thumb marks.
 * - vd_tin:       tinplate: scratches, dents, rust coming through at specks.
 *
 * The Preah Phum (src/episodes/ep1/village/PhraPhumDress.ts):
 * - vd_lacquer:   red lacquer on teak, grain along u: sun-faded, finely crazed, chipped at
 *                 small spots to the dark wood, grime settled in the grain.
 * - vd_gilt:      gold leaf on a red bole: the leaf squares just showing, tarnished, rubbed
 *                 through to the red on the high spots, soot from the incense.
 *
 * Run: node tools/build-village-detail-textures.mjs [set…]
 */
import {
  blend,
  cells,
  fbm,
  frac,
  lum,
  MAT,
  noise,
  rng,
  smooth,
  specks,
  strokes,
  swatch,
  weave,
} from "./texture-loom.mjs";

const grey = (n) => [n, n, n];

/* ------------------------------------------------------------------------------- the road */

await weave("vd_pole", 512, 1024, 2.4, async () => {
  const bark = await swatch(`${MAT}/weathered_planks/weathered_planks_BC.jpg`, 512, 1024);
  const grain = fbm(1201, 48, 3, 4);
  const tone = fbm(1202, 3, 6, 4);
  const checks = strokes(1203, 512, 1024, 26, {
    length: 0.5,
    width: 1.1,
    about: Math.PI / 2,
    turn: 0.12,
    bend: 0.4,
  });
  const scars = specks(1204, 10, 24, 0.22, 0.32);
  const grit = fbm(1205, 90, 160, 3);
  const tar = fbm(1206, 4, 9, 4);
  return (u, v, i) => {
    const g = grain(u + (tone(u, v) - 0.5) * 0.04, v);
    const crack = checks[i];
    const scar = scars(u, v);
    const scan = (lum([bark[i * 3], bark[i * 3 + 1], bark[i * 3 + 2]]) - 120) / 128;
    // Creosote that never dried evenly, gone to grey-brown where the rain hits.
    let c = blend([74, 60, 46], [104, 88, 70], tone(u, v));
    c = blend(c, [44, 34, 26], smooth(0.5, 0.7, tar(u, v)) * 0.6);
    c = c.map((n) => n * (0.78 + g * 0.42 + scan * 0.12 + (grit(u, v) - 0.5) * 0.2));
    c = blend(c, [120, 112, 98], smooth(0.6, 0.85, 1 - tar(u, v)) * 0.25);
    c = blend(c, [30, 22, 16], crack * 0.85);
    c = blend(c, [58, 40, 30], scar * 0.6);
    // Red mud thrown up by a decade of wet seasons: up to a fifth of the way.
    const foot = smooth(0.84, 0.97, v + (grit(u, v) - 0.5) * 0.06);
    c = blend(c, [96, 52, 34], foot * 0.7);
    return {
      c,
      z: g * 1.4 + grit(u, v) * 0.5 - crack * 2.4 - scar * 0.8,
      rough: 0.82 + g * 0.1 - smooth(0.55, 0.75, tar(u, v)) * 0.18,
    };
  };
});

await weave("vd_hardware", 512, 512, 2.2, async () => {
  const rust = await swatch(`${MAT}/rust_coarse_01/rust_coarse_01_BC.jpg`, 512, 512);
  const scale = fbm(1211, 24, 24, 5);
  const wear = fbm(1212, 16, 16, 4);
  const pits = specks(1213, 110, 110, 0.4, 0.35);
  const runs = strokes(1214, 512, 512, 40, {
    length: 0.35,
    width: 1.6,
    about: Math.PI / 2,
    turn: 0.1,
    bend: 0.2,
  });
  return (u, v, i) => {
    const s = smooth(0.4, 0.7, scale(u, v));
    const zinc = smooth(0.7, 0.8, wear(u, v)) * 0.6;
    let c = [rust[i * 3], rust[i * 3 + 1], rust[i * 3 + 2]].map((n) => n * 0.62);
    c = blend(c, [58, 34, 22], s * 0.5);
    c = blend(c, [132, 132, 124], zinc * 0.55);
    c = blend(c, [36, 22, 16], pits(u, v) * 0.7);
    c = blend(c, [112, 58, 30], runs[i] * 0.45);
    return {
      c,
      z: s * 1.4 - pits(u, v) * 1.2 + zinc * 0.3,
      rough: 0.78 - zinc * 0.3 + s * 0.12,
    };
  };
});

await weave("vd_tank", 512, 512, 1.6, async () => {
  const film = fbm(1221, 6, 6, 5);
  const blot = fbm(1222, 14, 14, 4);
  const chips = specks(1223, 60, 60, 0.3, 0.45);
  const pits = specks(1224, 140, 140, 0.25, 0.3);
  const runs = strokes(1225, 512, 512, 60, {
    length: 0.45,
    width: 1.8,
    about: Math.PI / 2,
    turn: 0.06,
    bend: 0.15,
  });
  return (u, v, i) => {
    const chip = chips(u, v) * smooth(0.55, 0.75, blot(u, v));
    let c = blend([86, 96, 88], [112, 120, 110], film(u, v));
    c = blend(c, [70, 76, 68], smooth(0.5, 0.75, blot(u, v)) * 0.5);
    c = blend(c, [104, 56, 30], runs[i] * 0.62);
    c = blend(c, [78, 40, 22], chip * 0.9);
    c = blend(c, [44, 28, 20], pits(u, v) * 0.6);
    return {
      c,
      z: (1 - chip) * 1.2 + film(u, v) * 0.4 - pits(u, v) * 0.8 - runs[i] * 0.2,
      rough: 0.52 + chip * 0.36 + runs[i] * 0.16 + blot(u, v) * 0.08,
    };
  };
});

await weave("vd_glaze", 256, 256, 1.4, async () => {
  const net = cells(1231, 18, 18);
  const dust = fbm(1232, 5, 5, 4);
  const chips = specks(1233, 40, 40, 0.08, 0.4);
  return (u, v) => {
    const [a, b] = net(u, v);
    const craze = smooth(0.05, 0.0, b - a);
    const chip = chips(u, v);
    let c = blend([92, 56, 34], [118, 74, 44], dust(u, v));
    c = blend(c, [52, 32, 22], craze * 0.55);
    c = blend(c, [150, 138, 120], smooth(0.55, 0.8, dust(u, v)) * 0.35);
    c = blend(c, [190, 176, 150], chip * 0.85);
    return {
      c,
      z: -craze * 0.6 - chip * 1.6,
      rough: 0.2 + smooth(0.5, 0.8, dust(u, v)) * 0.45 + chip * 0.5,
    };
  };
});

await weave("vd_enamel", 512, 512, 1.8, async () => {
  const film = fbm(1241, 5, 5, 4);
  const chips = specks(1242, 22, 22, 0.28, 0.55);
  const specksOf = specks(1243, 120, 120, 0.12, 0.4);
  const rust = fbm(1244, 30, 30, 3);
  return (u, v) => {
    const chip = chips(u, v);
    const edge = smooth(0.15, 0.6, chip) - smooth(0.6, 1, chip);
    let c = blend([30, 70, 46], [44, 92, 60], film(u, v));
    c = blend(c, [112, 118, 104], smooth(0.62, 0.9, film(u, v)) * 0.3);
    c = blend(c, [34, 30, 28], smooth(0.55, 0.9, chip));
    c = blend(c, [96, 50, 26], edge * smooth(0.45, 0.6, rust(u, v)) * 0.8);
    c = blend(c, [18, 16, 12], specksOf(u, v) * 0.7);
    return {
      c,
      z: (1 - smooth(0.4, 0.9, chip)) * 1.3,
      rough: 0.24 + smooth(0.4, 0.9, chip) * 0.6 + smooth(0.6, 0.9, film(u, v)) * 0.2,
    };
  };
});

await weave("vd_whitewash", 512, 512, 2, async () => {
  const conc = await swatch(
    `${MAT}/concrete_floor_worn_001/concrete_floor_worn_001_BC.jpg`,
    512,
    512,
  );
  const brush = fbm(1251, 4, 60, 3);
  const flake = fbm(1252, 26, 26, 5);
  const grime = fbm(1253, 3, 3, 4);
  const holes = specks(1254, 70, 70, 0.35, 0.38);
  const splash = specks(1255, 40, 40, 0.5, 0.45);
  return (u, v, i) => {
    const bare = smooth(0.64, 0.68, flake(u, v)) * smooth(0.45, 0.65, grime(u, v));
    const base = [conc[i * 3], conc[i * 3 + 1], conc[i * 3 + 2]].map((n) => n * 0.95);
    let wash = grey(226 - brush(u, v) * 26);
    wash = blend(wash, [196, 188, 172], smooth(0.4, 0.8, grime(u, v)) * 0.5);
    let c = blend(wash, base, bare);
    c = blend(c, [112, 108, 100], holes(u, v) * 0.5);
    // Laterite dust splashed up from the road, thickest near the foot (v = 1).
    const low = smooth(0.55, 1, v);
    c = blend(c, [150, 84, 56], splash(u, v) * low * 0.65);
    c = blend(c, [140, 98, 74], low * smooth(0.4, 0.7, grime(u, v)) * 0.35);
    return {
      c,
      z: (1 - bare) * 0.9 + brush(u, v) * 0.3 - holes(u, v) * 0.9,
      rough: 0.9 - (1 - bare) * 0.06,
    };
  };
});

await weave("vd_concrete", 1024, 1024, 2, async () => {
  const conc = await swatch(
    `${MAT}/concrete_floor_worn_001/concrete_floor_worn_001_BC.jpg`,
    1024,
    1024,
  );
  const tone = fbm(1261, 4, 4, 5);
  const damp = fbm(1262, 3, 2, 4);
  const holes = specks(1263, 80, 80, 0.4, 0.4);
  const boards = fbm(1264, 1, 40, 2);
  const cracks = strokes(1265, 1024, 1024, 8, { length: 0.4, width: 0.8, bend: 2 });
  const runs = strokes(1266, 1024, 1024, 70, {
    length: 0.3,
    width: 2.2,
    about: Math.PI / 2,
    turn: 0.08,
    bend: 0.1,
  });
  const splash = fbm(1267, 20, 20, 3);
  return (u, v, i) => {
    // Shutter-board joints every eighth of a repeat, and the board grain between.
    const joint = smooth(0.012, 0.0, Math.abs(frac(v * 8) - 0.5) - 0.488);
    const scan = (lum([conc[i * 3], conc[i * 3 + 1], conc[i * 3 + 2]]) - 128) / 128;
    let c = blend([128, 124, 114], [156, 150, 138], tone(u, v));
    c = c.map((n) => n * (0.92 + scan * 0.3 + (boards(u, v) - 0.5) * 0.12));
    c = blend(c, [92, 88, 80], joint * 0.5);
    c = blend(c, [52, 50, 46], holes(u, v) * 0.75);
    c = blend(c, [80, 78, 70], runs[i] * 0.4);
    const wet = smooth(0.5, 0.75, damp(u, v)) * smooth(0.3, 1, v);
    c = blend(c, [78, 74, 66], wet * 0.55);
    c = blend(c, [128, 74, 50], smooth(0.75, 1, v) * smooth(0.45, 0.65, splash(u, v)) * 0.6);
    c = blend(c, [40, 38, 34], cracks[i] * 0.8);
    return {
      c,
      z: scan * 0.6 - holes(u, v) * 1.1 - cracks[i] * 1.6 - joint * 0.5 + boards(u, v) * 0.3,
      rough: 0.92 - wet * 0.2,
    };
  };
});

/* ---------------------------------------------------------------------------- the farm gate */

await weave("vd_gatesteel", 1024, 1024, 1.8, async () => {
  const film = fbm(1301, 4, 4, 5);
  const chips = specks(1302, 70, 70, 0.35, 0.5);
  const blisters = specks(1303, 120, 120, 0.2, 0.35);
  const worn = fbm(1307, 5, 5, 5);
  const rust = await swatch(`${MAT}/rust_coarse_01/rust_coarse_01_BC.jpg`, 1024, 1024);
  const runs = strokes(1304, 1024, 1024, 90, {
    length: 0.3,
    width: 2,
    about: Math.PI / 2,
    turn: 0.07,
    bend: 0.12,
  });
  const chalk = fbm(1305, 12, 12, 4);
  const scratches = strokes(1306, 1024, 1024, 60, { length: 0.08, width: 0.6, bend: 0.6 });
  return (u, v, i) => {
    const area = smooth(0.46, 0.64, worn(u, v));
    const chip = Math.max(chips(u, v) * area, smooth(0.62, 0.7, worn(u, v)));
    const blister = blisters(u, v) * smooth(0.4, 0.6, worn(u, v));
    const iron = [rust[i * 3], rust[i * 3 + 1], rust[i * 3 + 2]].map((n) => n * 0.7);
    // The blue-green every gate was painted in the nineties, chalked and sun-faded.
    let c = blend([58, 92, 92], [78, 112, 106], film(u, v));
    c = blend(c, [128, 140, 128], smooth(0.5, 0.85, chalk(u, v)) * 0.35);
    c = blend(c, [96, 54, 30], blister * 0.6);
    c = blend(c, [116, 62, 32], runs[i] * 0.5);
    c = blend(c, [150, 150, 138], scratches[i] * 0.35);
    c = blend(c, iron, chip);
    return {
      c,
      z: (1 - chip) * 1.2 + blister * 0.6 - scratches[i] * 0.4,
      rough: 0.6 + chip * 0.3 + smooth(0.5, 0.85, chalk(u, v)) * 0.12,
    };
  };
});

await weave("vd_render", 1024, 1024, 2, async () => {
  const plaster = await swatch(
    `${MAT}/rough_plaster_broken/rough_plaster_broken_BC.jpg`,
    1024,
    1024,
  );
  const wash = fbm(1311, 5, 5, 5);
  const damp = fbm(1312, 3, 2, 4);
  const cracks = strokes(1313, 1024, 1024, 16, { length: 0.35, width: 0.7, bend: 2.4 });
  const spall = specks(1314, 22, 22, 0.1, 0.5);
  const streaks = strokes(1315, 1024, 1024, 50, {
    length: 0.5,
    width: 3,
    about: Math.PI / 2,
    turn: 0.05,
    bend: 0.1,
  });
  const grit = fbm(1316, 120, 120, 3);
  return (u, v, i) => {
    const scan = (lum([plaster[i * 3], plaster[i * 3 + 1], plaster[i * 3 + 2]]) - 128) / 128;
    const bare = smooth(0.66, 0.72, wash(u, v));
    const brick = spall(u, v);
    // Lime-washed render, the limewash nearly gone; under it grey cement.
    let c = blend([196, 186, 164], [212, 204, 186], wash(u, v));
    c = blend(c, [150, 144, 132], bare);
    c = c.map((n) => n * (0.9 + scan * 0.22 + (grit(u, v) - 0.5) * 0.12));
    c = blend(c, [110, 104, 92], streaks[i] * 0.4);
    const wet = smooth(0.55, 1, v) * smooth(0.35, 0.7, damp(u, v));
    c = blend(c, [96, 88, 74], wet * 0.6);
    c = blend(c, [140, 98, 80], brick * 0.6);
    c = blend(c, [56, 52, 46], cracks[i] * 0.85);
    return {
      c,
      z: scan * 0.8 + (1 - bare) * 0.3 - brick * 1.4 - cracks[i] * 1.5,
      rough: 0.94 - wet * 0.14,
    };
  };
});

/* ------------------------------------------------------------------------- the side fence */

await weave("vd_plank", 1024, 1024, 2.2, async () => {
  const wood = await swatch(`${MAT}/weathered_planks/weathered_planks_BC.jpg`, 1024, 1024);
  const grain = fbm(1401, 3, 70, 4);
  const knots = specks(1402, 8, 14, 0.12, 0.35);
  const tone = fbm(1403, 2, 6, 4);
  const splits = strokes(1404, 1024, 1024, 30, { length: 0.4, width: 1.2, turn: 0.1, bend: 0.3 });
  const streak = fbm(1405, 24, 2, 3);
  const saw = fbm(1406, 180, 6, 2);
  return (u, v, i) => {
    const g = grain(u, v + (tone(u, v) - 0.5) * 0.08);
    const scan = (lum([wood[i * 3], wood[i * 3 + 1], wood[i * 3 + 2]]) - 120) / 128;
    const knot = knots(u, v);
    // Silvered on the face, brown still in the grain's valleys.
    let c = blend([120, 110, 96], [150, 142, 128], tone(u, v));
    c = blend(c, [92, 74, 56], smooth(0.45, 0.25, g) * 0.6);
    c = c.map((n) => n * (0.84 + scan * 0.2 + (saw(u, v) - 0.5) * 0.1));
    c = blend(c, [88, 80, 70], smooth(0.5, 0.8, streak(u, v)) * 0.3);
    c = blend(c, [76, 62, 48], knot * 0.6);
    c = blend(c, [32, 26, 20], splits[i] * 0.9);
    return {
      c,
      z: g * 1.6 + saw(u, v) * 0.2 - splits[i] * 2.6 - knot * 0.4,
      rough: 0.86 + g * 0.08,
    };
  };
});

await weave("vd_cord", 256, 256, 3.2, async () => {
  const fuzz = fbm(1411, 40, 40, 3);
  const dirt = fbm(1412, 3, 6, 4);
  const hairs = strokes(1413, 256, 256, 120, { length: 0.08, width: 0.5, bend: 1.4 });
  return (u, v, i) => {
    // Three plies wound round the cord (u) as it runs (v): the plies, then each ply's fibres.
    const ply = frac(u * 3 + v * 4);
    const roundness = Math.sin(ply * Math.PI);
    const fibre = 0.5 + 0.5 * Math.sin((u * 3 - v * 30) * Math.PI * 2 * 3);
    let c = blend([86, 18, 16], [134, 34, 26], roundness * 0.7 + fibre * 0.3);
    c = blend(c, [62, 16, 14], smooth(0.22, 0.0, roundness) * 0.7);
    c = c.map((n) => n * (0.86 + fuzz(u, v) * 0.28));
    c = blend(c, [70, 40, 30], smooth(0.55, 0.8, dirt(u, v)) * 0.45);
    c = blend(c, [170, 82, 66], hairs[i] * 0.35);
    return {
      c,
      z: roundness * 2 + fibre * 0.4 + hairs[i] * 0.3,
      rough: 0.84 + (1 - roundness) * 0.1 + fuzz(u, v) * 0.08 - hairs[i] * 0.06,
    };
  };
});

/* ----------------------------------------------------------------------------- the well */

await weave("vd_rope", 256, 512, 3, async () => {
  const fuzz = fbm(1421, 30, 60, 3);
  const handled = fbm(1422, 2, 8, 4);
  const hairs = strokes(1423, 256, 512, 220, { length: 0.07, width: 0.5, bend: 1.6 });
  return (u, v, i) => {
    const strand = frac(u * 3 + v * 6);
    const round = Math.sin(strand * Math.PI);
    const yarn = 0.5 + 0.5 * Math.sin((u * 3 - v * 6 * 7) * Math.PI * 2 * 2);
    let c = blend([118, 96, 64], [168, 142, 100], round * 0.65 + yarn * 0.35);
    c = blend(c, [78, 62, 42], smooth(0.25, 0.0, round) * 0.7);
    c = c.map((n) => n * (0.85 + fuzz(u, v) * 0.3));
    c = blend(c, [82, 66, 46], smooth(0.5, 0.8, handled(u, v)) * 0.5);
    c = blend(c, [196, 174, 132], hairs[i] * 0.4);
    return {
      c,
      z: round * 2.2 + yarn * 0.5 + hairs[i] * 0.3,
      rough:
        0.86 + (1 - round) * 0.08 + fuzz(u, v) * 0.06 - smooth(0.5, 0.85, handled(u, v)) * 0.08,
    };
  };
});

/* --------------------------------------------------------------------- the funeral table */

await weave("vd_peel", 512, 512, 2.6, async () => {
  const net = cells(1501, 70, 70);
  const blush = fbm(1502, 3, 3, 4);
  const scars = specks(1503, 14, 14, 0.12, 0.5);
  return (u, v) => {
    const [a] = net(u, v);
    const pit = smooth(0.32, 0.0, a);
    let c = blend([228, 128, 30], [240, 150, 46], blush(u, v));
    c = blend(c, [170, 150, 52], smooth(0.62, 0.8, blush(u, v)) * 0.5);
    c = blend(c, [190, 96, 22], pit * 0.45);
    c = blend(c, [150, 110, 60], scars(u, v) * 0.7);
    return {
      c,
      z: -pit * 1.2 - scars(u, v) * 0.6,
      rough: 0.42 + pit * 0.25 + scars(u, v) * 0.3,
    };
  };
});

/* ------------------------------------------------------------------------ the shop shelves */

await weave("vd_card", 512, 512, 1.6, async () => {
  const fibre = strokes(1601, 512, 512, 900, { length: 0.03, width: 0.4, bend: 1.2 });
  const tone = fbm(1602, 4, 4, 4);
  const dust = fbm(1603, 6, 6, 4);
  const scuffs = strokes(1604, 512, 512, 40, { length: 0.12, width: 1.4, bend: 0.8 });
  const creases = strokes(1605, 512, 512, 10, { length: 0.3, width: 0.6, turn: 0.3, bend: 0.2 });
  const grit = fbm(1606, 140, 140, 2);
  return (u, v, i) => {
    let c = grey(236 - tone(u, v) * 18);
    c = blend(c, [214, 206, 190], smooth(0.5, 0.8, dust(u, v)) * 0.55);
    c = c.map((n) => n * (0.96 + (grit(u, v) - 0.5) * 0.08));
    c = blend(c, [190, 184, 172], fibre[i] * 0.2);
    c = blend(c, [170, 162, 148], scuffs[i] * 0.4);
    c = blend(c, [150, 144, 132], creases[i] * 0.5);
    return {
      c,
      z: fibre[i] * 0.4 + grit(u, v) * 0.3 - creases[i] * 1.4 - scuffs[i] * 0.3,
      rough: 0.78 + smooth(0.5, 0.8, dust(u, v)) * 0.15 + scuffs[i] * 0.05,
    };
  };
});

await weave("vd_plastic", 512, 512, 1.2, async () => {
  const scratches = strokes(1611, 512, 512, 140, { length: 0.06, width: 0.5, bend: 0.5 });
  const smudge = fbm(1612, 5, 5, 4);
  const dust = fbm(1613, 8, 8, 3);
  return (u, v, i) => {
    let c = grey(240);
    c = blend(c, [216, 210, 198], smooth(0.55, 0.85, dust(u, v)) * 0.5);
    c = blend(c, [206, 202, 194], scratches[i] * 0.35);
    const thumb = smooth(0.6, 0.8, smudge(u, v));
    return {
      c,
      z: -scratches[i] * 0.5,
      rough: 0.3 + scratches[i] * 0.35 + smooth(0.55, 0.85, dust(u, v)) * 0.3 - thumb * 0.12,
    };
  };
});

await weave("vd_tin", 512, 512, 1.6, async () => {
  const scratches = strokes(1621, 512, 512, 200, { length: 0.08, width: 0.45, bend: 0.4 });
  const dents = fbm(1622, 6, 6, 3);
  const rust = specks(1623, 60, 60, 0.18, 0.45);
  const bloom = fbm(1624, 10, 10, 4);
  const rng0 = rng(1625);
  const dentTone = noise(Math.floor(rng0() * 1000), 5, 5);
  return (u, v, i) => {
    const r = rust(u, v) * smooth(0.45, 0.7, bloom(u, v));
    let c = grey(232 - dentTone(u, v) * 16);
    c = blend(c, [250, 250, 246], scratches[i] * 0.4);
    c = blend(c, [150, 92, 54], r * 0.8);
    c = blend(c, [204, 196, 180], smooth(0.6, 0.85, bloom(u, v)) * 0.3);
    return {
      c,
      z: dents(u, v) * 1.2 - scratches[i] * 0.35 - r * 0.5,
      rough: 0.34 + scratches[i] * 0.1 + r * 0.5 + smooth(0.6, 0.85, bloom(u, v)) * 0.2,
    };
  };
});

/* ------------------------------------------------------------------------- the Preah Phum */

await weave("vd_lacquer", 1024, 1024, 1.6, async () => {
  const teak = await swatch(`${MAT}/teak_veneer/teak_veneer_BC.jpg`, 1024, 1024);
  const fade = fbm(1701, 3, 3, 5);
  const craze = cells(1702, 34, 22);
  const warp = fbm(1707, 18, 18, 3);
  const chips = specks(1703, 64, 40, 0.16, 0.4);
  const worn = fbm(1704, 4, 6, 5);
  const grime = fbm(1705, 3, 40, 4);
  const scuffs = strokes(1706, 1024, 1024, 50, { length: 0.1, width: 0.6, turn: 0.15, bend: 0.3 });
  return (u, v, i) => {
    const wood = [teak[i * 3], teak[i * 3 + 1], teak[i * 3 + 2]];
    const grain = (lum(wood) - 120) / 120;
    const w = (warp(u, v) - 0.5) * 0.03;
    const [a, b] = craze(u + w, v - w);
    // Crazing shows only where the lacquer has dried out most.
    const crack = smooth(0.04, 0.0, b - a) * smooth(0.45, 0.75, fade(u, v)) * 0.6;
    const chip = Math.max(
      chips(u, v) * smooth(0.45, 0.65, worn(u, v)),
      smooth(0.78, 0.83, worn(u, v)),
    );
    // Cinnabar lacquer, faded toward brick where the sun sits, the grain telegraphing through.
    let c = blend([138, 28, 22], [168, 60, 42], smooth(0.3, 0.85, fade(u, v)));
    c = c.map((n) => n * (0.9 + grain * 0.14));
    c = blend(c, [80, 24, 18], crack * 0.5);
    c = blend(c, [92, 36, 26], smooth(0.55, 0.9, grime(u, v)) * 0.3);
    c = blend(c, [190, 130, 110], scuffs[i] * 0.2);
    c = blend(
      c,
      [64, 40, 28].map((n) => n * (0.85 + grain * 0.3)),
      chip,
    );
    return {
      c,
      z: (1 - chip) * 0.7 - crack * 0.5 + grain * 0.35 - scuffs[i] * 0.2,
      rough: 0.42 + smooth(0.3, 0.85, fade(u, v)) * 0.22 + chip * 0.35 + crack * 0.1,
    };
  };
});

await weave("vd_gilt", 1024, 1024, 1.4, async () => {
  const tarnish = fbm(1712, 4, 4, 5);
  const high = fbm(1714, 5, 5, 5);
  const fine = fbm(1713, 60, 60, 3);
  const soot = fbm(1715, 2, 3, 4);
  const grit = fbm(1716, 140, 140, 3);
  const r = rng(1711);
  const tones = Array.from({ length: 64 }, () => r());
  return (u, v) => {
    // Gold leaf laid in squares, eight to the repeat, each a shade apart, the overlaps faint.
    const x = frac(u) * 8;
    const y = frac(v) * 8;
    const who = tones[(Math.floor(y) % 8) * 8 + (Math.floor(x) % 8)];
    const seam = Math.max(smooth(0.03, 0, frac(x)), smooth(0.03, 0, frac(y)));
    const through = smooth(0.6, 0.72, high(u, v) * 0.65 + fine(u, v) * 0.35);
    let c = blend([194, 150, 74], [212, 172, 94], who);
    c = c.map((n) => n * (0.94 + (grit(u, v) - 0.5) * 0.14));
    c = blend(c, [172, 128, 60], seam * 0.5);
    c = blend(c, [118, 86, 44], smooth(0.45, 0.85, tarnish(u, v)) * 0.55);
    // Rubbed thin to the red-brown bole on the high spots, softly, never in clean holes.
    c = blend(c, [120, 62, 38], through * 0.75);
    c = blend(c, [46, 36, 28], smooth(0.55, 0.9, soot(u, v)) * 0.45);
    return {
      c,
      z: (1 - through) * 0.5 + seam * 0.25 + grit(u, v) * 0.25,
      rough: 0.3 + smooth(0.45, 0.85, tarnish(u, v)) * 0.3 + through * 0.35,
    };
  };
});

/* ------------------------------------------- the rice pounder's shed (RicePounderShed.ts) */

// A debarked round hardwood post, grain up v: silvered, long checks, scraps of bark left on,
// pale lichen, a foot dark with mud (v near 1: the picture's foot is the post's).
await weave("vd_post", 512, 1024, 2.4, async () => {
  const wood = await swatch(`${MAT}/weathered_planks/weathered_planks_BC.jpg`, 512, 1024);
  const bark = await swatch(`${MAT}/bark_brown_02/bark_brown_02_BC.jpg`, 512, 1024);
  const grain = fbm(1801, 44, 3, 4);
  const tone = fbm(1802, 3, 5, 4);
  const checks = strokes(1803, 512, 1024, 22, {
    length: 0.6,
    width: 1.3,
    about: Math.PI / 2,
    turn: 0.1,
    bend: 0.3,
  });
  const patches = fbm(1804, 4, 6, 4);
  const grit = fbm(1805, 90, 160, 3);
  const lichen = specks(1806, 16, 30, 0.22, 0.4);
  return (u, v, i) => {
    const g = grain(u + (tone(u, v) - 0.5) * 0.05, v);
    const scan = (lum([wood[i * 3], wood[i * 3 + 1], wood[i * 3 + 2]]) - 120) / 128;
    const keep = smooth(0.66, 0.74, patches(u, v));
    const b = [bark[i * 3] * 0.8, bark[i * 3 + 1] * 0.74, bark[i * 3 + 2] * 0.68];
    let c = blend([116, 106, 92], [146, 136, 120], tone(u, v));
    c = blend(c, [94, 76, 56], smooth(0.5, 0.3, g) * 0.55);
    c = c.map((n) => n * (0.8 + g * 0.3 + scan * 0.15 + (grit(u, v) - 0.5) * 0.18));
    c = blend(c, b, keep * 0.9);
    c = blend(c, [26, 20, 15], checks[i] * 0.9 * (1 - keep));
    c = blend(c, [140, 142, 120], lichen(u, v) * 0.35 * (1 - keep));
    const foot = smooth(0.84, 0.97, v + (grit(u, v) - 0.5) * 0.05);
    c = blend(c, [84, 54, 38], foot * 0.75);
    return {
      c,
      z:
        g * 1.3 +
        grit(u, v) * 0.4 -
        checks[i] * 2.4 * (1 - keep) +
        keep * (0.6 + ((lum(b) - 90) / 90) * 1.2),
      rough: 0.82 + g * 0.08 - foot * 0.06 + keep * 0.06,
    };
  };
});

// Hewn hardwood, grain along u: the adze's shallow scallops across it, checks, weathering grey
// on the tops; the pounder's beam wears it darker and polished by feet and hands.
await weave("vd_beam", 1024, 512, 2.2, async () => {
  const wood = await swatch(`${MAT}/wood_table_worn/wood_table_worn_BC.jpg`, 1024, 512);
  const grain = fbm(1811, 3, 60, 4);
  const tone = fbm(1812, 4, 2, 4);
  const adze = fbm(1813, 2, 3, 3);
  const checks = strokes(1814, 1024, 512, 26, { length: 0.35, width: 1.1, turn: 0.08, bend: 0.25 });
  const grit = fbm(1815, 160, 90, 3);
  const knots = specks(1816, 10, 5, 0.12, 0.2);
  return (u, v, i) => {
    const g = grain(u, v + (tone(u, v) - 0.5) * 0.06);
    const scan = (lum([wood[i * 3], wood[i * 3 + 1], wood[i * 3 + 2]]) - 110) / 128;
    // A scallop every ~11 cm of a 1 m repeat, each cut a little different.
    const cut = frac(u * 9 + (adze(u, v) - 0.5) * 0.8);
    const scallop = Math.sin(cut * Math.PI) ** 0.6;
    const ridge = smooth(0.06, 0.0, Math.min(cut, 1 - cut));
    const knot = knots(u, v);
    let c = blend([96, 70, 52], [128, 100, 76], tone(u, v));
    c = blend(c, [70, 48, 34], smooth(0.45, 0.25, g) * 0.6);
    c = c.map((n) => n * (0.86 + scan * 0.08 + scallop * 0.08 + (grit(u, v) - 0.5) * 0.12));
    c = blend(c, [134, 126, 114], smooth(0.55, 0.85, tone(u, v)) * 0.35);
    c = blend(c, [140, 118, 92], ridge * 0.08);
    c = blend(c, [52, 36, 26], knot * 0.7);
    c = blend(c, [24, 18, 13], checks[i] * 0.9);
    return {
      c,
      z: g * 1.1 + scallop * 0.35 + grit(u, v) * 0.2 - checks[i] * 2.2 - knot * 0.5,
      rough: 0.78 + g * 0.1 - ridge * 0.1,
    };
  };
});

// A shingle of dried nipa palm leaf, its leaflets folded over a lath and stitched with rattan
// (the top band), hanging down v to ragged tips cut out of the picture. Repeats along u.
await weave("vd_thatch", 1024, 512, 2.2, async () => {
  const straw = await swatch(`${MAT}/thatch_roof_angled/thatch_roof_angled_BC.jpg`, 1024, 512);
  const N = 40;
  const r = rng(1821);
  const leaflets = Array.from({ length: N * 2 }, () => ({
    end: 0.7 + r() * 0.27,
    tone: r(),
    wide: 0.95 + r() * 0.5,
    rot: r(),
  }));
  const fibre = fbm(1822, 300, 5, 3);
  const mould = fbm(1823, 6, 4, 4);
  const grey = fbm(1824, 4, 3, 4);
  const tears = strokes(1825, 1024, 512, 70, {
    length: 0.2,
    width: 0.6,
    about: Math.PI / 2,
    turn: 0.05,
    bend: 0.15,
  });
  const stitch = fbm(1826, 30, 4, 2);
  return (u, v, i) => {
    const scan = (lum([straw[i * 3], straw[i * 3 + 1], straw[i * 3 + 2]]) - 120) / 128;
    let hit = null;
    for (const layer of [0, 1]) {
      const x = u * N + layer * 0.5;
      const k = ((Math.floor(x) % N) + N) % N;
      const leaf = leaflets[k + layer * N];
      const across = frac(x) - 0.5;
      const taper = Math.min(1, Math.max(0, (leaf.end - v) / 0.09)) ** 0.6;
      const half = Math.min(0.5, leaf.wide / 2) * taper;
      if (Math.abs(across) < half) {
        hit = { layer, leaf, at: across / Math.max(half, 1e-3) };
        break;
      }
    }
    const fold = v < 0.1;
    if (!hit && !fold) return { c: [96, 84, 66], z: 0, a: 0, rough: 0.95 };
    const leaf = hit?.leaf ?? leaflets[Math.floor(u * N) % N];
    const at = hit?.at ?? 0;
    // Each leaflet a shade of its own: straw, grey-brown, a few still greenish-olive.
    let c = blend([98, 82, 60], [146, 124, 92], leaf.tone);
    if (leaf.rot > 0.86) c = blend(c, [112, 108, 70], 0.5);
    c = blend(c, [132, 128, 118], smooth(0.5, 0.8, grey(u, v)) * 0.45);
    c = c.map((n) => n * (0.82 + fibre(u, v) * 0.3 + scan * 0.1));
    // The midrib a pale line, the folded halves shading off it.
    const rib = smooth(0.14, 0.0, Math.abs(at));
    c = blend(c, [176, 158, 120], rib * 0.35);
    c = c.map((n) => n * (1 - Math.abs(at) * 0.18));
    // Darker and mouldier toward the tips, where the rain runs off.
    c = blend(c, [62, 54, 42], smooth(0.5, 0.85, mould(u, v)) * smooth(0.35, 0.9, v) * 0.6);
    c = blend(c, [40, 34, 26], tears[i] * 0.7);
    if (hit?.layer === 1) c = c.map((n) => n * 0.72);
    // The fold over the lath: bunched leaf bases, with a rattan stitch every few centimetres.
    let z = (1 - Math.abs(at)) * 0.6 + rib * 0.4 + fibre(u, v) * 0.3 - tears[i] * 0.6;
    if (fold) {
      const bunch = 0.5 + 0.5 * Math.sin(u * N * 2 * Math.PI * 2 + stitch(u, v) * 3);
      c = blend([96, 80, 58], [138, 118, 86], bunch).map((n) => n * (0.85 + fibre(u, v) * 0.2));
      const line = smooth(0.012, 0.0, Math.abs(v - 0.065));
      const dash = smooth(0.25, 0.4, frac(u * 26)) * smooth(0.75, 0.6, frac(u * 26));
      c = blend(c, [70, 48, 30], line * dash * 0.9);
      z = bunch * 0.8 + line * dash * 0.6 + 0.4;
    }
    return { c, z, rough: 0.86 + fibre(u, v) * 0.08 + (hit?.layer === 1 ? 0.04 : 0) };
  };
});

// An old bamboo culm, along v: weathered grey-straw, fine fibres, black mould specks and
// splits; a node at the middle of each repeat (v 0.5): a raised ring, a pale scar under it.
await weave("vd_bamboo", 256, 512, 2.4, async () => {
  const fibre = fbm(1831, 120, 3, 3);
  const tone = fbm(1832, 2, 4, 4);
  const specked = specks(1833, 18, 36, 0.3, 0.3);
  const splits = strokes(1834, 256, 512, 10, {
    length: 1.2,
    width: 0.7,
    about: Math.PI / 2,
    turn: 0.04,
    bend: 0.1,
  });
  const grime = fbm(1835, 4, 2, 4);
  return (u, v, i) => {
    const d = v - 0.5;
    const ring = Math.exp(-(d * d) / 0.00012);
    const scar = smooth(0.0, 0.012, d) * smooth(0.05, 0.02, d);
    let c = blend([148, 134, 98], [176, 162, 122], tone(u, v));
    c = blend(c, [126, 122, 108], smooth(0.5, 0.8, grime(u, v)) * 0.5);
    c = c.map((n) => n * (0.86 + fibre(u, v) * 0.24));
    c = blend(c, [96, 82, 58], ring * 0.7);
    c = blend(c, [192, 180, 146], scar * 0.4);
    c = blend(c, [64, 58, 46], specked(u, v) * 0.4);
    c = blend(c, [36, 30, 24], splits[i] * 0.9);
    return {
      c,
      z: fibre(u, v) * 0.5 + ring * 1.6 - splits[i] * 1.8,
      rough: 0.62 + smooth(0.5, 0.8, grime(u, v)) * 0.2 + ring * 0.1 + specked(u, v) * 0.1,
    };
  };
});

// Jute sacking, a loose plain weave: slubbed threads, hairs, a damp stain or two.
await weave("vd_hessian", 512, 512, 2.6, async () => {
  const slub = fbm(1841, 24, 24, 3);
  const stain = fbm(1842, 3, 3, 4);
  const hairs = strokes(1843, 512, 512, 260, { length: 0.04, width: 0.5, bend: 1.6 });
  return (u, v, i) => {
    const n = 48;
    const x = frac(u * n);
    const y = frac(v * n);
    const over = (Math.floor(u * n) + Math.floor(v * n)) % 2;
    const warp = Math.sin(x * Math.PI) * (0.8 + slub(u, v) * 0.4);
    const weft = Math.sin(y * Math.PI) * (0.8 + slub(v, u) * 0.4);
    const top = over ? warp : weft;
    const gap = smooth(0.25, 0.05, Math.max(warp, weft));
    let c = blend([118, 92, 58], [164, 132, 86], top * 0.7 + slub(u, v) * 0.3);
    c = blend(c, [48, 36, 24], gap * 0.8);
    c = blend(c, [96, 76, 52], smooth(0.55, 0.85, stain(u, v)) * 0.45);
    c = blend(c, [190, 160, 112], hairs[i] * 0.4);
    return { c, z: top * 1.4 - gap * 0.8 + hairs[i] * 0.3, rough: 0.9 + gap * 0.06 - top * 0.04 };
  };
});

// Rice husks and chaff blown about the mortar: thick at the middle, thinning out to nothing.
// Laid once over the floor (cut out), not tiled.
await weave("vd_husk", 1024, 1024, 1.8, async () => {
  const r = rng(1851);
  const layer = new Float32Array(1024 * 1024);
  const shade = new Float32Array(1024 * 1024);
  const drift = fbm(1852, 5, 5, 4);
  for (let k = 0; k < 9000; k++) {
    const a = r() * Math.PI * 2;
    const far = Math.sqrt(r()) * 0.48;
    const x = 512 + Math.cos(a) * far * 1024;
    const y = 512 + Math.sin(a) * far * 1024;
    if (r() > (1 - far / 0.48) * 0.8 + drift(x / 1024, y / 1024) * 0.4) continue;
    const turn = r() * Math.PI;
    const long = 3 + r() * 4;
    const wide = 1.2 + r() * 1.2;
    const tone = r();
    for (let j = -8; j <= 8; j++)
      for (let i = -8; i <= 8; i++) {
        const px = Math.round(x) + i;
        const py = Math.round(y) + j;
        if (px < 0 || py < 0 || px >= 1024 || py >= 1024) continue;
        const dx = px - x;
        const dy = py - y;
        const along = dx * Math.cos(turn) + dy * Math.sin(turn);
        const side = -dx * Math.sin(turn) + dy * Math.cos(turn);
        const e = (along / long) ** 2 + (side / wide) ** 2;
        if (e < 1) {
          const at = py * 1024 + px;
          layer[at] = Math.max(layer[at], 1 - e);
          shade[at] = tone;
        }
      }
  }
  return (u, v, i) => {
    const h = layer[i];
    const c = blend([150, 112, 60], [206, 170, 104], shade[i]).map((n) => n * (0.8 + h * 0.3));
    return { c, z: h * 1.5, a: h > 0.12 ? 1 : 0, rough: 0.8 + shade[i] * 0.1 };
  };
});

// Split bamboo woven two over two in a twill, for baskets: strips gone honey-brown with smoke
// and handling, darker in the gaps, the odd strip broken and sticking up.
await weave("vd_weave", 512, 512, 2.4, async () => {
  const r = rng(1861);
  const strips = Array.from({ length: 64 }, () => r());
  const fibre = fbm(1862, 120, 120, 3);
  const smoke = fbm(1863, 3, 3, 4);
  const broken = specks(1864, 24, 24, 0.05, 0.5);
  return (u, v) => {
    const n = 24;
    const x = u * n;
    const y = v * n;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const across = (i + j) % 4 < 2;
    const along = across ? frac(y) : frac(x);
    const run = across ? frac(x) : frac(y);
    const who = strips[((across ? j : i) % n) + (across ? 0 : 32)];
    const edge = smooth(0.0, 0.14, along) * smooth(1.0, 0.86, along);
    const dip = Math.sin(run * Math.PI) ** 0.5;
    let c = blend([136, 102, 58], [184, 148, 92], who);
    c = c.map((k) => k * (0.8 + fibre(u, v) * 0.3) * (0.72 + 0.28 * dip));
    c = blend(c, [96, 70, 42], smooth(0.5, 0.85, smoke(u, v)) * 0.5);
    c = blend(c, [34, 24, 14], (1 - edge) * 0.85);
    c = blend(c, [210, 182, 128], broken(u, v) * 0.5);
    return {
      c,
      z: edge * (0.6 + dip * 0.8) + fibre(u, v) * 0.2,
      rough: 0.7 + (1 - edge) * 0.2 + fibre(u, v) * 0.08,
    };
  };
});

// Paddy heaped loose, about 16 cm to the repeat: golden husked grains lying every way, each
// ribbed along its length with a dark point, some milled white, some broken hulls; deep dark
// gaps between them. Grains drawn over one another, the higher wins. Tiles both ways.
await weave("vd_paddy", 1024, 1024, 3, async () => {
  const W = 1024;
  const r = rng(1871);
  const top = new Float32Array(W * W).fill(-1);
  const kind = new Uint8Array(W * W);
  const tone = new Float32Array(W * W);
  const along = new Float32Array(W * W);
  const across = new Float32Array(W * W);
  for (let k = 0; k < 4300; k++) {
    const x = r() * W;
    const y = r() * W;
    const pick = r();
    // 0: paddy in its husk, 1: milled rice, 2: an empty broken hull.
    const sort = pick < 0.82 ? 0 : pick < 0.91 ? 1 : 2;
    const long = sort === 1 ? 17 + r() * 4 : 23 + r() * 5;
    const wide = sort === 1 ? 6.5 + r() * 1.5 : sort === 2 ? 5 + r() * 2 : 8 + r() * 1.6;
    const turn = r() * Math.PI;
    const lift = r() * 0.6;
    const shade = r();
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const reach = Math.ceil(long + 2);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const dx = Math.round(x) + i - x;
        const dy = Math.round(y) + j - y;
        const a = (dx * c + dy * s) / long;
        const b = (-dx * s + dy * c) / wide;
        // A grain's outline: fuller at one end, pointed at the other.
        const fat = 1 - 0.18 * a;
        const e = a * a + (b * b) / (fat * fat);
        if (e >= 1) continue;
        const h = lift + Math.sqrt(1 - e) * (sort === 2 ? 0.35 : 1);
        const px = (((Math.round(x) + i) % W) + W) % W;
        const py = (((Math.round(y) + j) % W) + W) % W;
        const at = py * W + px;
        if (h <= top[at]) continue;
        top[at] = h;
        kind[at] = sort;
        tone[at] = shade;
        along[at] = a;
        across[at] = b / fat;
      }
  }
  const dust = fbm(1872, 30, 30, 3);
  return (u, v, i) => {
    const h = top[i];
    if (h < 0) return { c: [30, 22, 14], z: -0.6, rough: 0.95 };
    const a = along[i];
    const b = across[i];
    const t = tone[i];
    const round = Math.sqrt(Math.max(0, 1 - b * b));
    let c;
    let rough;
    if (kind[i] === 1) {
      c = blend([190, 182, 162], [214, 208, 190], t).map((n) => n * (0.82 + round * 0.22));
      rough = 0.5;
    } else {
      // The husk's ribs run its length; the point (a > 0.8) darkens to brown.
      const rib = 0.5 + 0.5 * Math.cos(b * Math.PI * 4);
      c = blend([170, 128, 62], [212, 172, 98], t);
      if (t > 0.9) c = blend(c, [140, 108, 70], 0.5);
      c = c.map((n) => n * (0.7 + round * 0.3) * (0.9 + rib * 0.12));
      c = blend(c, [96, 62, 30], smooth(0.7, 0.95, a) * 0.7);
      if (kind[i] === 2) c = blend(c, [118, 88, 50], 0.45);
      rough = 0.72 + (1 - rib) * 0.08;
    }
    // Shadowed where a grain dips under its neighbours.
    c = c.map((n) => n * (0.55 + Math.min(1, h) * 0.45));
    c = blend(c, [150, 130, 100], smooth(0.6, 0.9, dust(u, v)) * 0.2);
    return { c, z: h * 1.6, rough };
  };
});
