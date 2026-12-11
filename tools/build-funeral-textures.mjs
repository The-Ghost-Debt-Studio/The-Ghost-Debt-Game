#!/usr/bin/env node
/**
 * The cloths, mats and candles of Uncle Sok's funeral, woven thread by thread. Each set is a
 * colour and a normal map that tile both ways, except the reed mat, which is one whole mat.
 *
 * - fu_kantel:  a dyed sedge mat (កន្ទេល), 0.9 x 1.8 m: reeds across, strings along, striped ends
 *               and rows of lozenges, the dye worn back to straw where people have sat.
 * - fu_cotton:  white funeral cotton, 0.8 m: slubbed plain weave, fold lines, old water marks.
 * - fu_brocade: the red cloth round the bier, 0.24 m: satin with a small four-petal flower.
 * - fu_wax:     hand-rolled beeswax, 0.12 m: runs, finger dents and specks of soot.
 * - fu_marigold: the heads on the coffin's garland, 0.03 m: rows of small notched petals.
 * - fu_ash:     the sand in the incense pots, 0.2 m: burnt grains and curls of fallen ash.
 * - fu_lace:    the cutwork edge of the canopy, a 0.32 x 0.06 m strip: scallops, each with a
 *               small cut flower, every edge overstitched.
 * - fu_pennant: one white pennant: rolled hems, two rows of stitches, a faded red stencil.
 * - fu_joss:    one incense stick, foot (bottom) to ash (top): dyed bamboo, rolled sandalwood
 *               paste, scorch, the ember's crackle, the standing ash (JossSticks.ts). fu_joss_e
 *               is the ember's own glow.
 * - fu_smoke:   incense smoke (IncenseSmoke.ts): left half the drawn-out filaments of a sheet of
 *               it, right half one soft thread. The alpha is the smoke.
 * - fu_puff:    a torn, curdled puff of smoke for the particle systems. The alpha is the smoke.
 * - fu_fringe:  yellow silk fringe, 0.06 m: twisted strands hanging side by side.
 *
 * The thread of the cotton and the straw of the reeds come from Poly Haven scans (CC0) in
 * art-source/library.
 *
 * Run: node tools/build-funeral-textures.mjs [set…]
 */
import sharp from "sharp";
import { rng, clamp, smooth, mix, blend, frac, noise, fbm, scan, weave } from "./texture-loom.mjs";

const OUT = "public/assets/ep1/village-brands";
const only = process.argv.slice(2);

await weave("fu_kantel", 1024, 2048, 1.5, async () => {
  const STRAW = [186, 158, 102];
  const DYE = {
    red: [122, 30, 24],
    green: [44, 74, 44],
    yellow: [190, 138, 44],
    dark: [58, 26, 24],
    straw: STRAW,
  };
  const REEDS = 440;
  const STRINGS = 92;
  const straw = await scan("tatami_mat_borderless", 1024, 2048);
  const r = rng(71);
  // Every reed is its own: shade, thickness, and how much dye it took.
  const reeds = Array.from({ length: REEDS }, () => ({
    tone: 0.86 + r() * 0.28,
    took: 0.78 + r() * 0.22,
    bow: (r() - 0.5) * 0.35,
    phase: r(),
  }));
  const worn = fbm(72, 3, 5);
  const dirt = fbm(73, 5, 9);
  const along = noise(74, 36, REEDS);
  const sway = noise(75, 4, 6);
  // The stripes at each end, from the edge in (in reeds), then the lozenge field.
  const ENDS = [
    [5, "dark"],
    [10, "yellow"],
    [22, "green"],
    [26, "straw"],
    [44, "red"],
    [47, "yellow"],
    [50, "dark"],
    [53, "yellow"],
  ];
  const dye = (reed, u) => {
    const end = Math.min(reed, REEDS - 1 - reed);
    for (const [to, colour] of ENDS) if (end < to) return DYE[colour];
    // Down each long side a straw border between two dark lines.
    const side = Math.min(u, 1 - u) * STRINGS;
    if (side < 3) return DYE.dark;
    if (side < 7) return DYE.straw;
    if (side < 8) return DYE.dark;
    // Rows of lozenges, stepped by reed and string as the weaver has to make them.
    const row = (reed - 53) % 56;
    if (row < 2 || row > 53) return DYE.yellow;
    const x = Math.abs(((((Math.floor(u * STRINGS) - 46) % 19) + 19) % 19) - 9);
    const y = Math.abs(row - 28) / 2.6;
    const d = x + y;
    if (d < 1.6) return DYE.yellow;
    if (d < 4) return DYE.dark;
    if (d < 5.2) return DYE.straw;
    if (d > 9.2 && d < 10.3) return DYE.green;
    return DYE.red;
  };
  return (u, v, i) => {
    const bent = v + (sway(u, v) - 0.5) * 0.0022;
    const at = clamp(bent, 0, 0.99999) * REEDS;
    const reed = Math.floor(at);
    const own = reeds[reed];
    const across = (at - reed) * 2 - 1;
    const s = u * STRINGS;
    const string = Math.floor(s);
    const off = (s - string) * 2 - 1;
    // Round reeds, pressed down where a string ties over them, every other one.
    const round = Math.sqrt(Math.max(0, 1 - (across - own.bow * 0.3) ** 2));
    const tied = Math.exp(-((off / 0.3) ** 2)) * ((reed + string) % 2 ? 1 : 0.2);
    const fibre = along(u + own.phase, v) - 0.5;
    const z = round * (1 - tied * 0.6) + tied * 0.28 + fibre * 0.14 + straw[i] * 0.3;
    const rub = smooth(0.46, 0.74, worn(u, v)) * 0.55 + (1 - own.took);
    let c = blend(dye(reed, u), STRAW, clamp(rub + fibre * 0.3) * 0.62);
    c = blend(c, [96, 74, 46], tied * 0.45);
    const soil = smooth(0.5, 0.85, dirt(u, v));
    c = blend(c, [66, 50, 34], soil * 0.45);
    const shade = (0.52 + round * 0.5) * own.tone * (1 + fibre * 0.35 + straw[i] * 0.5);
    return { c: c.map((k) => k * shade), z };
  };
});

await weave("fu_cotton", 2048, 2048, 1.25, async () => {
  const thread = await scan("rough_linen", 2048, 2048);
  const slubX = noise(81, 14, 620);
  const slubY = noise(82, 620, 14);
  const broad = fbm(83, 3, 3);
  const water = fbm(84, 4, 4, 5);
  const crumple = fbm(85, 7, 7, 4);
  const soot = fbm(86, 9, 5);
  const bend = noise(87, 5, 5);
  // Kept folded in a chest: one sharp line each way and a softer one between.
  const crease = (u, v) => {
    const a = u + (bend(u, v) - 0.5) * 0.008;
    const b = v + (bend(v, u) - 0.5) * 0.008;
    const line = (t, w) => Math.exp(-((t / w) ** 2));
    return line(frac(a + 0.25) - 0.5, 0.0035) + line(frac(b + 0.2) - 0.5, 0.0035) * 0.8;
  };
  return (u, v, i) => {
    const slub = smooth(0.72, 1, slubX(u, v)) * 0.5 + smooth(0.76, 1, slubY(u, v)) * 0.4;
    const fold = crease(u, v);
    const z = thread[i] * 1.5 + slub * 0.5 + fold * 1.5 + crumple(u, v) * 5;
    const w = water(u, v);
    // A dried water mark is palest inside and brown along its edge.
    const tide = Math.exp(-(((w - 0.585) / 0.009) ** 2)) * smooth(0.4, 0.6, broad(u, v));
    const inside = smooth(0.585, 0.64, w);
    let c = [214, 203, 180];
    c = blend(c, [196, 180, 146], smooth(0.35, 0.7, broad(v, u)) * 0.5);
    c = blend(c, [176, 154, 116], inside * 0.25);
    c = blend(c, [138, 108, 70], tide * 0.5);
    c = blend(c, [120, 110, 96], smooth(0.6, 0.85, soot(u, v)) * 0.24);
    const shade = 1 + thread[i] * 0.75 + slub * 0.07 - fold * 0.07;
    return { c: c.map((k) => k * shade), z };
  };
});

await weave("fu_brocade", 1024, 1024, 1.1, async () => {
  const fade = fbm(91, 3, 3);
  const slub = noise(92, 260, 24);
  const pull = noise(93, 512, 512);
  const CELLS = 4;
  return (u, v) => {
    // Half-drop repeat: a flower in every cell, a small diamond between.
    const gx = u * CELLS;
    const gy = v * CELLS;
    const x = frac(gx + (Math.floor(gy) % 2 ? 0.5 : 0)) - 0.5;
    const y = frac(gy) - 0.5;
    const d = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const petal = 0.13 + 0.15 * Math.abs(Math.cos(a * 2)) ** 0.8;
    const flower = smooth(0, 0.014, petal - d);
    const vein = flower * smooth(0.02, 0.0, Math.abs(d - petal * 0.72)) * 0.7;
    const eye = smooth(0, 0.012, 0.045 - d);
    const diamond = smooth(0, 0.012, 0.055 - (0.5 - Math.abs(x)) - Math.abs(y));
    const figure = Math.max(flower - eye * 0.8 - vein, diamond);
    // Satin floats run down the cloth, the figure's gold thread across it.
    const warp = Math.sin(u * 1024 * Math.PI * 0.4) * 0.5 + 0.5;
    const twill = smooth(0.35, 0.65, frac(u * 205 + v * 51));
    const weft = Math.sin(v * 1024 * Math.PI * 0.32) * 0.5 + 0.5;
    const tick = frac(u * 102 + Math.floor(v * 164) * 0.5) < 0.16 ? 0.55 : 1;
    const ground = warp * 0.5 + twill * 0.35;
    const gold = weft * tick;
    const s = slub(u, v) - 0.5;
    const rub = smooth(0.42, 0.75, fade(u, v));
    const red = blend([104, 18, 17], [124, 42, 32], rub * 0.6);
    const thread = blend([158, 106, 46], [116, 52, 32], rub * 0.7);
    const c = blend(
      red.map((k) => k * (0.72 + ground * 0.4 + s * 0.14)),
      thread.map((k) => k * (0.6 + gold * 0.5)),
      figure * 0.86,
    );
    const z = mix(ground * 0.7, 0.55 + gold * 0.8, figure) + (pull(u, v) - 0.5) * 0.15;
    return { c, z };
  };
});

await weave("fu_wax", 512, 512, 2.2, async () => {
  const run = fbm(101, 22, 2, 3);
  const dent = fbm(102, 5, 4);
  const pore = fbm(103, 60, 60, 2);
  const dust = fbm(104, 7, 9);
  const r = rng(105);
  const specks = Array.from({ length: 34 }, () => [r(), r(), 0.0015 + r() * 0.0035]);
  return (u, v) => {
    const tears = smooth(0.5, 0.74, run(u, v));
    let soot = 0;
    for (const [x, y, s] of specks)
      soot = Math.max(soot, 1 - smooth(s * 0.5, s, Math.hypot(u - x, v - y)));
    let c = blend([206, 164, 92], [178, 128, 62], smooth(0.3, 0.7, dent(u, v)));
    c = blend(c, [224, 192, 128], tears * 0.55);
    c = blend(c, [96, 70, 42], smooth(0.58, 0.86, dust(u, v)) * 0.5);
    c = blend(c, [40, 30, 22], soot * 0.8);
    const z = tears * 1.6 + dent(u, v) * 2.2 + pore(u, v) * 0.5;
    return { c: c.map((k) => k * (0.92 + pore(u, v) * 0.16)), z };
  };
});

await weave("fu_fringe", 512, 512, 1.6, async () => {
  const STRANDS = 22;
  const r = rng(111);
  const own = Array.from({ length: STRANDS }, () => [0.72 + r() * 0.34, r(), (r() - 0.5) * 0.3]);
  const sway = noise(112, 3, 3);
  return (u, v) => {
    const s = frac(u + (sway(u, v) - 0.5) * 0.012) * STRANDS;
    const k = Math.floor(s) % STRANDS;
    const x = (s - Math.floor(s)) * 2 - 1;
    const [tone, phase, lean] = own[k];
    const round = Math.sqrt(Math.max(0, 1 - (x - lean * 0.4) ** 2));
    const twist = Math.sin((v * 14 + x * 0.5 + phase) * Math.PI * 2) * 0.5 + 0.5;
    const c = blend([176, 126, 40], [124, 78, 26], 1 - tone).map(
      (n) => n * tone * (0.25 + round * 0.62 + twist * round * 0.24),
    );
    return { c, z: round * 1.6 + twist * round * 0.6 };
  };
});

await weave("fu_marigold", 512, 512, 2, async () => {
  const ROWS = 10;
  const ACROSS = 7;
  const r = rng(121);
  const own = Array.from({ length: ROWS * ACROSS }, () => [r(), r(), r()]);
  const ruffle = noise(122, 60, 60);
  const brown = fbm(123, 6, 6);
  return (u, v) => {
    // Rows of notched petals, each lying over the one before: the topmost here wins.
    let top = { z: 0, c: [120, 46, 8] };
    for (let k = 0; k < 3; k++) {
      const row = (((Math.floor(v * ROWS) + k) % ROWS) + ROWS) % ROWS;
      const down = frac(v * ROWS) - k;
      const x = u * ACROSS + (row % 2) * 0.5;
      const petal = (((Math.floor(x) % ACROSS) + ACROSS) % ACROSS) + row * ACROSS;
      const [tone, turn, notch] = own[petal];
      const across = (frac(x) - 0.5) * 2 + (turn - 0.5) * 0.25;
      const edge =
        1.15 * Math.sqrt(Math.max(0, 1 - across * across * 0.92)) -
        (0.16 + notch * 0.14) * Math.exp(-((across / 0.16) ** 2)) +
        (ruffle(u, v) - 0.5) * 0.2;
      // `down` runs from -2 (its root, under the others) to 1.
      const out = (1 - down) / edge - 0.35;
      if (out > 1 || out < 0) continue;
      const tip = smooth(0.15, 0.95, out);
      const rib = Math.sin(across * 9 + turn * 6) * 0.5 + 0.5;
      const z = 0.5 + tip * 0.9 - across * across * 0.35 + rib * 0.12 - k * 0.12;
      if (z < top.z) continue;
      const gold = blend([206, 88, 12], [246, 168, 38], tip * (0.6 + tone * 0.4));
      const c = gold.map((n) => n * (0.62 + tip * 0.4) * (0.88 + rib * 0.14));
      top = { z, c };
    }
    const old = smooth(0.55, 0.85, brown(u, v)) * 0.55;
    return { c: blend(top.c, [112, 62, 24], old), z: top.z * 2 };
  };
});

await weave("fu_ash", 512, 512, 2.6, async () => {
  const grain = noise(131, 256, 256);
  const coarse = noise(132, 110, 110);
  const heap = fbm(133, 6, 6);
  const burnt = fbm(134, 9, 9);
  const r = rng(135);
  // Curls of fallen ash: short, pale, lying every way.
  const curls = Array.from({ length: 46 }, () => ({
    x: r(),
    y: r(),
    a: r() * Math.PI,
    l: 0.012 + r() * 0.035,
    grey: 120 + r() * 70,
  }));
  return (u, v) => {
    const g = grain(u, v);
    const k = coarse(u, v);
    let c = blend([150, 134, 108], [108, 94, 74], g * 0.7 + smooth(0.4, 0.7, heap(u, v)) * 0.4);
    c = blend(c, [206, 198, 180], smooth(0.86, 1, k) * 0.7);
    c = blend(c, [44, 38, 33], smooth(0.56, 0.8, burnt(u, v)) * 0.75);
    let z = g * 0.5 + k * 0.5 + heap(u, v) * 3;
    for (const { x, y, a, l, grey } of curls) {
      const dx = frac(u - x + 0.5) - 0.5;
      const dy = frac(v - y + 0.5) - 0.5;
      const along = dx * Math.cos(a) + dy * Math.sin(a);
      if (Math.abs(along) > l) continue;
      const across = dy * Math.cos(a) - dx * Math.sin(a) + (along * along) / l / 3;
      const on = 1 - smooth(0.0025, 0.0055, Math.abs(across));
      c = blend(c, [grey, grey * 0.97, grey * 0.92], on * 0.85);
      z += on * 1.1;
    }
    return { c, z };
  };
});

await weave("fu_lace", 2048, 384, 1.5, async () => {
  const thread = await scan("rough_linen", 2048, 384);
  const worn = fbm(141, 12, 2);
  const fray = noise(142, 400, 70);
  const SCALLOPS = 8;
  const ASPECT = 0.32 / SCALLOPS / 0.06;
  return (u, v, i) => {
    const k = Math.floor(u * SCALLOPS);
    const x = (frac(u * SCALLOPS) - 0.5) * ASPECT;
    const half = ASPECT / 2;
    const own = fray(u, v) - 0.5;
    // The scallop: a half circle hanging from a straight band.
    const round = half * 1.02 - Math.hypot(x, Math.max(0, v - 0.58));
    let inside = Math.min(round, 0.97 - v) + own * 0.008;
    // A cut flower in the belly of each, a row of eyelets along the band.
    let hole = 9;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 - Math.PI / 2 + (k % 3) * 0.06;
      const dx = x - Math.cos(a) * 0.125;
      const dy = v - 0.62 - Math.sin(a) * 0.125;
      const along = dx * Math.cos(a) + dy * Math.sin(a);
      const across = dy * Math.cos(a) - dx * Math.sin(a);
      hole = Math.min(hole, Math.hypot(along * 0.72, across * 1.35) - 0.052);
    }
    hole = Math.min(hole, Math.hypot(x, v - 0.62) - 0.026);
    for (const at of [-half * 0.66, 0, half * 0.66])
      hole = Math.min(hole, Math.hypot(x - at, v - 0.26) - 0.034);
    const gap = Math.min(inside, hole + own * 0.006);
    const stitch = Math.exp(-(((gap - 0.02) / 0.016) ** 2));
    const bars = Math.sin(Math.atan2(v - 0.62, x) * 46 + v * 60) * 0.5 + 0.5;
    let c = [214, 203, 180];
    c = blend(c, [168, 146, 108], smooth(0.45, 0.8, worn(u, v)) * 0.5);
    c = blend(c, [232, 222, 200], stitch * 0.7 * (0.5 + bars * 0.5));
    const shade = 1 + thread[i] * 0.7 - (1 - smooth(0, 0.012, gap)) * 0.25;
    return {
      c: c.map((n) => n * shade),
      z: thread[i] * 1.2 + stitch * (1.6 + bars * 0.7),
      a: smooth(-0.004, 0.004, gap),
    };
  };
});

await weave("fu_pennant", 768, 1152, 1.5, async () => {
  const thread = await scan("rough_linen", 1536, 1536);
  const stain = fbm(151, 3, 4, 5);
  const soil = fbm(152, 5, 4);
  const fray = noise(153, 180, 260);
  const print = fbm(154, 50, 70, 3);
  const W = 0.16;
  const H = 0.24;
  return (u, v) => {
    const x = (u - 0.5) * W;
    const y = v * H;
    const own = (fray(u, v) - 0.5) * 0.0012;
    // Metres in from each slanted edge; the tip is cut blunt.
    const wide = 0.074 * (1 - (v * 0.95) ** 1.12);
    const inside = Math.min((wide - Math.abs(x)) * 0.95, H * 0.975 - y) + own;
    const hem = smooth(0.0098, 0.0086, inside);
    const ridge = Math.exp(-(((inside - 0.0092) / 0.0007) ** 2));
    const run = y * 1 + Math.abs(x) * 0.3;
    const stitch = [0.0036, 0.0078]
      .map((d) => Math.exp(-(((inside - d) / 0.00042) ** 2)) * smooth(0.3, 0.5, frac(run / 0.0042)))
      .reduce((a, b) => Math.max(a, b));
    const t = thread[(Math.floor(v * 1151.9) % 1536) * 1536 + Math.floor(u * 767.9)];
    // Stencilled once, long ago: the four-petal flower of the red cloth, over a small diamond.
    const fx = x;
    const fy = y - 0.062;
    const d = Math.hypot(fx, fy);
    const petal = 0.009 + 0.013 * Math.abs(Math.cos(Math.atan2(fy, fx) * 2)) ** 0.8;
    const flower = smooth(0, 0.0012, petal - d) * smooth(0.0036, 0.0046, d);
    const diamond = smooth(0, 0.001, 0.0075 - Math.abs(fx) * 1.4 - Math.abs(y - 0.104));
    const ink = Math.max(flower, diamond) * smooth(0.28, 0.62, print(u, v));
    const w = stain(u, v);
    const tide = Math.exp(-(((w - 0.57) / 0.01) ** 2));
    let c = [214, 203, 180];
    c = blend(c, [184, 164, 124], smooth(0.57, 0.63, w) * 0.4 + smooth(0.55, 1, v) * 0.3);
    c = blend(c, [138, 108, 70], tide * 0.45);
    c = blend(c, [116, 106, 92], smooth(0.6, 0.85, soil(u, v)) * 0.35);
    c = blend(c, [122, 36, 28], ink * 0.72);
    c = blend(c, [116, 94, 66], stitch * 0.75);
    const shade = 1 + t * 0.7 + hem * 0.03 - ridge * 0.2;
    return {
      c: c.map((n) => n * shade),
      z: t * 1.3 + hem * 1.8 - stitch * 1.2 + Math.max(flower, diamond) * 0.1,
      a: smooth(-0.0002, 0.0002, inside),
    };
  };
});

/** The stretches of fu_joss up the stick; JossSticks.ts lays its rings by the same numbers. */
const JOSS = { stem: 0.3, coat: 0.33, scorch: 0.8, ember: 0.86, ash: 0.91 };
{
  const glow = new Map();
  const W = 512;
  const H = 2048;
  await weave("fu_joss", W, H, 2.4, async () => {
    const fibre = noise(161, 90, 10);
    const thin = noise(162, 170, 26);
    const dye = fbm(163, 12, 8, 4);
    const grain = noise(164, 64, 1000);
    const meal = noise(165, 34, 520);
    const lump = fbm(166, 4, 60, 4);
    const crack = noise(167, 9, 150);
    const wander = fbm(168, 4, 46, 3);
    const flake = fbm(169, 10, 150, 4);
    const r = rng(170);
    // Splinters and flecks of bark rolled into the paste.
    const flecks = Array.from({ length: 420 }, () => ({
      x: r(),
      y: JOSS.coat + r() * (JOSS.ember - JOSS.coat),
      l: 0.0006 + r() * 0.0022,
      w: 0.006 + r() * 0.02,
      dark: r() < 0.62,
    }));
    const rows = Array.from({ length: 256 }, () => []);
    for (const f of flecks)
      for (let k = Math.floor((f.y - f.l) * 256); k <= Math.floor((f.y + f.l) * 256); k++)
        rows[k]?.push(f);
    return (u, v, i) => {
      const t = 1 - v;
      const edge = (wander(u, v) - 0.5) * 0.022;
      const split = fibre(u, v) * 0.6 + thin(u, v) * 0.4;
      // Bamboo: split straw-pale wood, dipped in magenta-red dye that took unevenly.
      const took = smooth(0.2, 0.62, dye(u, v)) * smooth(0.0, 0.035, t + edge * 0.6);
      let stem = blend([196, 164, 108], [150, 24, 34], 0.68 + took * 0.3);
      stem = blend(stem, [92, 12, 20], smooth(0.55, 0.9, split) * 0.6);
      stem = blend(stem, [126, 112, 92], smooth(0.07, 0.0, t + edge) * 0.75);
      const stemZ = split * 1.5;
      // Paste: sandalwood meal and resin, rolled on by hand.
      const g = grain(u, v);
      const m = meal(u, v);
      const l = lump(u, v);
      let coat = blend([128, 84, 48], [84, 52, 30], g * 0.55 + smooth(0.35, 0.7, l) * 0.45);
      coat = blend(coat, [178, 134, 84], smooth(0.72, 1, m) * 0.6);
      let coatZ = g * 0.7 + m * 0.8 + l * 3.2;
      for (const f of rows[Math.min(255, Math.floor(t * 256))]) {
        const dx = (frac(u - f.x + 0.5) - 0.5) / f.w;
        const dy = (t - f.y) / f.l;
        const on = 1 - smooth(0.5, 1, Math.hypot(dx, dy));
        coat = blend(coat, f.dark ? [42, 26, 18] : [206, 168, 112], on * 0.8);
        coatZ += on * 0.8;
      }
      // Hairline cracks round it, where it dried.
      const ring = smooth(0.05, 0.0, Math.abs(crack(u, v) - 0.5)) * smooth(0.55, 0.75, l);
      coat = blend(coat, [40, 24, 16], ring * 0.7);
      coatZ -= ring * 1.6;
      // Ash: pale flakes holding the stick's shape, cracked across.
      const f = flake(u, v);
      const gap = smooth(0.07, 0, Math.abs(crack(frac(u + 0.3), frac(v * 1.7)) - 0.5));
      let ash = blend([176, 170, 160], [112, 106, 98], smooth(0.35, 0.7, f));
      ash = blend(ash, [222, 217, 206], smooth(0.72, 1, m) * 0.7);
      ash = blend(ash, [52, 46, 42], gap * 0.65);
      const ashZ = f * 4 + m * 0.8 - gap * 2.2;
      const s = t + edge;
      const toCoat = smooth(JOSS.stem + 0.004, JOSS.stem + 0.012, s);
      const toChar = smooth(JOSS.scorch - 0.02, JOSS.ember - 0.015, s);
      const toAsh = smooth(JOSS.ember + 0.006, JOSS.ash + 0.004, t + edge * 1.5);
      let c = blend(stem, coat, toCoat);
      c = blend(c, [20, 15, 13], smooth(0, 1, toChar));
      c = blend(c, ash, toAsh);
      let z = mix(stemZ, coatZ + 2, toCoat);
      z = mix(z, f * 4 + g, toChar);
      z = mix(z, ashZ, toAsh);
      // The ember: hottest low down, where the paste is still whole, dying up into the ash.
      const heat =
        smooth(JOSS.ember - 0.03, JOSS.ember + 0.002, s) *
        (1 - smooth(JOSS.ember + 0.012, JOSS.ash + 0.02, t + edge * 1.5));
      const vein = smooth(0.62, 0.3, f) * 0.75 + gap * 0.5;
      glow.set(i, clamp(heat * (0.22 + vein)));
      return { c, z };
    };
  });
  if (glow.size) {
    const e = Buffer.alloc(W * H * 3);
    for (const [i, k] of glow) {
      e[i * 3] = clamp(k * 1.7) * 255;
      e[i * 3 + 1] = clamp(k * k * 1.05) * 150;
      e[i * 3 + 2] = k * k * k * 46;
    }
    await sharp(e, { raw: { width: W, height: H, channels: 3 } })
      .webp({ quality: 90 })
      .toFile(`${OUT}/fu_joss_e.webp`);
  }
}

/** Smoke: white, and all in its alpha. */
async function smoke(name, w, h, draw) {
  if (only.length && !only.includes(name)) return;
  const px = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      px[(y * w + x) * 4 + 3] = clamp(draw((x + 0.5) / w, (y + 0.5) / h)) * 255;
  await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .webp({ quality: 90, alphaQuality: 95, exact: true })
    .toFile(`${OUT}/${name}_bc.webp`);
  console.log("wrote", name);
}

{
  // Filaments lie along the flow (v), bent a little, some bright, most barely there.
  const bend = fbm(181, 3, 3, 3);
  const fine = noise(182, 60, 5);
  const broad = noise(183, 18, 4);
  const hair = noise(184, 130, 9);
  const thin = fbm(185, 4, 7, 4);
  const beads = fbm(186, 2, 5, 3);
  await smoke("fu_smoke", 1024, 1024, (u, v) => {
    if (u < 0.5) {
      const s = u * 2;
      const x = s + (bend(s, v) - 0.5) * 0.16;
      const lines =
        smooth(0.5, 0.95, fine(x, v)) * 0.55 +
        smooth(0.35, 0.95, broad(x, v)) * 0.5 +
        smooth(0.6, 1, hair(x, v)) * 0.25;
      return (0.16 + lines) * (0.45 + 0.75 * smooth(0.25, 0.75, thin(s, v)));
    }
    const s = (u - 0.75) * 4;
    const core = Math.exp(-((s / 0.17) ** 2));
    const skirt = Math.exp(-((s / 0.42) ** 2)) * 0.36;
    return (core * 0.6 + skirt) * (0.72 + 0.4 * beads(s * 0.06, v)) * smooth(1, 0.75, Math.abs(s));
  });
}

{
  // Domain-warped noise: smoke that has been folded over on itself.
  const a = fbm(191, 3, 3, 4);
  const b = fbm(192, 3, 3, 4);
  const c = fbm(193, 4, 4, 6);
  const ragged = fbm(194, 4, 4, 4);
  await smoke("fu_puff", 512, 512, (u, v) => {
    const wx = u + (a(u, v) - 0.5) * 0.45;
    const wy = v + (b(u, v) - 0.5) * 0.45;
    const body = c(wx + (b(wx, wy) - 0.5) * 0.5, wy + (a(wx, wy) - 0.5) * 0.5);
    const d = Math.hypot(u - 0.5, v - 0.5) * 2 + (ragged(u, v) - 0.5) * 0.7;
    const veil = smooth(0.95, 0.1, d) * smooth(1, 0.86, Math.hypot(u - 0.5, v - 0.5) * 2);
    // Brightest where a fold turns edge-on.
    const fold = Math.exp(-(((body - 0.52) / 0.05) ** 2));
    return veil * (0.24 + smooth(0.28, 0.72, body) * 0.5 + fold * 0.12);
  });
}
