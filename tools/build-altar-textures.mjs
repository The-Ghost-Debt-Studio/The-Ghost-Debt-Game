#!/usr/bin/env node
/**
 * The family altar upstairs in Sok's house, piece by piece (src/episodes/ep1/village/HallAltar.ts).
 * Every set is a colour (`_bc`) and a normal map (`_n`), most with a roughness map (`_r`).
 *
 * - al_teak, al_rosewood: the cabinet's boards and its dark panels, grain along u: open pores, dark
 *   wax in the hollows, scratches, the polish of hands.
 * - al_brass:     old turned brass: lathe lines along u, tarnish, specks of verdigris.
 * - al_chased:    a band of it chased with lotus petals between two rows of beads, 8 petals round.
 * - al_porcelain: a rice bowl, foot (bottom) to rim (middle) to the well (top): a cobalt lotus
 *                 scroll under a crazed glaze.
 * - al_rice:      cooked grains lying every way, 0.06 m.
 * - al_ash:       years of incense in a pot: grey powder, crumbs, flakes, burnt ends; 0.09 m.
 * - al_tray:      the betel tray from above, 0.42 m: vermilion lacquer over black, rubbed gilding.
 * - al_clay:      a thrown cup: finger lines, lime bloom, soot.
 * - al_orange:    an orange's peel, flower end (bottom) to stalk (top).
 * - al_banana:    the bananas' own scan (CC0, art-source/library/models/bananas), four days riper.
 * - al_leaf:      a cut piece of banana leaf: midrib along u, veins across, its edges dried.
 * - al_petal:     a lotus petal, base (bottom) to tip (top). al_stalk: its prickly stalk.
 * - al_photo:     Sok's portrait as a print on a card mount, faded and foxed. al_glass: its glass.
 * - al_lacquer:   the frame's black lacquer, rubbed through at the knocks.
 * - al_satin:     the mourning ribbon.
 * - al_marks:     what things leave on wood: a soft shadow, a water ring, fallen ash, spilt wax.
 *
 * The altar as Sora finds it, years of smoke and nobody to clean it (the al_ sets above are shared
 * with the house's other things and stay as they are):
 * - oa_teak, oa_rose: the same boards gone dry and grey, split along the grain, worm-eaten, sooty.
 * - oa_brass, oa_chased: the same brass, brown and black, only its ridges still catching light.
 * - oa_petal, oa_stalk: the lotus, dead.  oa_orange, oa_banana: the fruit, gone over.
 * - oa_photo, oa_glass: the same portrait, a bit older: yellowed and foxed, dust round its edges.
 *                 Whole, and his face clear (the user wanted no crack in it, December 2026).
 * - oa_soot:      the smoke on the wall over the altar, 1.4 by 1.15 m, and the two hands that
 *                 have come down through it. Fingers downwards; nobody could reach so high.
 *
 * Run: node tools/build-altar-textures.mjs [set…]
 */
import sharp from "sharp";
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
  smooth,
  specks,
  strokes,
  swatch,
  wanted,
  weave,
} from "./texture-loom.mjs";

/* ------------------------------------------------------------------------------ the wood */

/** How far gone the altar is (0: as new, 1: a ruin). Neglected, not derelict, as the user asked. */
const AGE = 0.45;

function wood(name, file, { deep, warm, sheen, seed, low, gain, age = 0 }) {
  return weave(name, 1024, 1024, 1.5, async () => {
    const grain = await swatch(`${MAT}/${file}/${file}_BC.jpg`, 1024, 1024);
    const pores = noise(seed, 60, 512);
    const figure = fbm(seed + 8, 3, 26, 3);
    const fine = noise(seed + 1, 12, 900);
    const wax = fbm(seed + 2, 3, 5);
    const hands = fbm(seed + 3, 4, 4, 3);
    const dust = fbm(seed + 4, 30, 30, 3);
    const marks = strokes(seed + 5, 1024, 1024, 70, { length: 0.16, width: 0.55, bend: 1.4 });
    const along = strokes(seed + 6, 1024, 1024, 60, { length: 0.22, width: 0.45, turn: 0.3 });
    const dents = strokes(seed + 7, 1024, 1024, 26, { length: 0.012, width: 2.6 });
    // Old age: splits along the grain, worm holes, bare grey wood where the wax has gone, smoke.
    const splits = strokes(seed + 11, 1024, 1024, 54 * age, {
      length: 0.42,
      width: 1.15,
      turn: 0.05,
      bend: 0.12,
    });
    const checks = strokes(seed + 12, 1024, 1024, 420 * age, {
      length: 0.05,
      width: 0.6,
      turn: 0.06,
    });
    const worm = specks(seed + 13, 40, 40, 0.13 * age, 0.24);
    const bare = fbm(seed + 14, 3, 9, 5);
    const smoke = fbm(seed + 15, 3, 4, 5);
    return (u, v, i) => {
      const k = [grain[i * 3], grain[i * 3 + 1], grain[i * 3 + 2]];
      const light = lum(k) / 255;
      const pore = smooth(0.74, 0.97, pores(u, v)) * smooth(0.35, 0.8, figure(u, v));
      const held = smooth(0.35, 0.75, hands(u, v));
      const dirt = smooth(0.48, 0.82, wax(u, v));
      const cut = Math.max(marks[i], along[i] * 0.8);
      let c = blend(deep, warm, clamp((light - low) * gain + 0.5)).map((n, j) =>
        mix(n, k[j], 0.12),
      );
      c = c.map((n) => n * (0.74 + figure(u, v) * 0.5));
      c = c.map((n) => n * (0.93 + fine(u, v) * 0.14) * (1 - pore * 0.42));
      c = blend(c, [26, 16, 10], dirt * 0.5);
      c = blend(c, warm, cut * 0.42);
      c = blend(c, [22, 13, 8], dents[i] * 0.55);
      c = blend(c, [138, 122, 100], smooth(0.6, 0.9, dust(u, v)) * 0.09);
      if (!age)
        return {
          c,
          z: light * 1.3 - pore * 0.35 - cut * 0.6 - dents[i] * 2 + fine(u, v) * 0.35,
          rough: sheen + 0.3 * dirt + pore * 0.06 + cut * 0.08 - held * 0.13 + dust(u, v) * 0.1,
        };
      const dry = smooth(0.46, 0.7, bare(u, v) + (light - low) * 0.3) * age;
      const black = smooth(0.44, 0.74, smoke(u, v)) * age;
      const split = Math.max(splits[i], checks[i] * 0.62);
      const hole = worm(u, v);
      c = blend(c, [112 - pore * 30, 98 - pore * 28, 80 - pore * 24], dry * 0.56);
      c = blend(c, [13, 10, 8], black * 0.72);
      c = blend(c, [5, 3, 2], Math.max(split * 0.92, hole));
      return {
        c,
        z: light * 1.5 - pore * 0.6 - cut * 0.5 - dents[i] * 2 - split * 4.2 - hole * 4 + dry * 0.6,
        rough: mix(sheen, 0.66, age) + dry * 0.24 + pore * 0.08 + split * 0.2 - held * black * 0.24,
      };
    };
  });
}
await wood("al_teak", "teak_veneer", {
  seed: 301,
  deep: [44, 22, 11],
  warm: [128, 76, 38],
  sheen: 0.5,
  low: 0.57,
  gain: 3.4,
});
await wood("al_rosewood", "dark_wood", {
  seed: 331,
  deep: [24, 10, 7],
  warm: [112, 48, 26],
  sheen: 0.46,
  low: 0.3,
  gain: 2.4,
});

await wood("oa_teak", "teak_veneer", {
  seed: 1301,
  deep: [26, 15, 9],
  warm: [94, 62, 38],
  sheen: 0.6,
  low: 0.57,
  gain: 3.4,
  age: AGE,
});
await wood("oa_rose", "dark_wood", {
  seed: 1331,
  deep: [15, 8, 6],
  warm: [70, 36, 24],
  sheen: 0.6,
  low: 0.3,
  gain: 2.4,
  age: AGE,
});

/* ------------------------------------------------------------------------------ the brass */

/** Old brass at a point: how far it has gone, with its colour and roughness. */
function brass(seed, w, h, age = 0) {
  const lathe = noise(seed, 3, 300);
  const lathe2 = noise(seed + 1, 7, 620);
  const tarnish = fbm(seed + 2, 5, 5, 5);
  const bloom = fbm(seed + 3, 22, 22, 3);
  const rub = fbm(seed + 4, 3, 4, 3);
  const hair = strokes(seed + 5, w, h, 150, { length: 0.1, width: 0.4, bend: 1 });
  const pits = specks(seed + 6, 40, 40, 0.3, 0.3);
  return (u, v, i, hollow = 0) => {
    const line = lathe(u, v) * 0.6 + lathe2(u, v) * 0.4;
    const gone = clamp(
      smooth(0.46 - age * 0.24, 0.74 - age * 0.12, tarnish(u, v)) * (0.75 + age * 0.25) + hollow,
    );
    const green = smooth(0.66, 0.84, bloom(u, v)) * smooth(0.35, 0.9, gone);
    const pit = pits(u, v) * (0.4 + gone * 0.6);
    let c = blend([196, 150, 72], [214, 172, 96], smooth(0.4, 0.75, rub(u, v)));
    c = blend(c, [112, 80, 42], age * 0.62);
    c = c.map((n) => n * (0.86 + line * 0.24));
    c = blend(c, [98 - age * 34, 64 - age * 22, 28 - age * 6], gone * 0.8);
    c = blend(c, [44, 28, 16], smooth(0.6, 1, gone) * 0.65);
    c = blend(c, [84, 108, 84], green * 0.7);
    c = blend(c, [36, 24, 14], pit * 0.7);
    c = blend(c, [226, 190, 118], hair[i] * 0.35 * (1 - age * 0.7));
    // Smoke and the grease of hands, never wiped off.
    if (age) c = blend(c, [20, 14, 10], smooth(0.4, 0.8, rub(u + 0.4, v)) * 0.5 * age);
    return {
      c,
      z: line * 0.5 - hair[i] * 0.5 - pit * 1.3 + green * 0.7,
      rough: 0.26 + gone * 0.34 + green * 0.3 + line * 0.08 + pit * 0.2 + hair[i] * 0.08,
    };
  };
}
await weave("al_brass", 1024, 1024, 1.4, async () => {
  const metal = brass(401, 1024, 1024);
  return (u, v, i) => metal(u, v, i);
});
await weave("oa_brass", 1024, 1024, 1.7, async () => {
  const metal = brass(1401, 1024, 1024, AGE);
  return (u, v, i) => metal(u, v, i);
});
const chasing = (seed, age) => async () => {
  const metal = brass(seed, 1024, 512, age);
  const hand = noise(437, 24, 12);
  // One lotus petal standing in its cell: x -1..1, y 0 at the foot to 1 at the tip.
  const petal = (x, y) => {
    const wide = 0.94 * clamp(1 - y ** 3.2) ** 0.62 * (0.78 + 0.22 * Math.sin(y * Math.PI));
    const inside = wide - Math.abs(x);
    if (y < 0 || y > 1 || inside < 0) return null;
    const rim = bump(inside - 0.07, 0.07);
    const vein = bump(x, 0.05) * smooth(0.95, 0.5, y) + bump(inside - 0.3, 0.035) * 0.6;
    return { rise: 0.55 + rim * 0.6 + vein * 0.35 + (1 - Math.abs(x)) * 0.3, edge: inside };
  };
  return (u, v, i) => {
    const y = 1 - v;
    const wob = (hand(u, v) - 0.5) * 0.03;
    let z = 0.5;
    let hollow = 0;
    const bead = (from, to, n) => {
      if (y < from || y > to) return false;
      const t = ((y - from) / (to - from)) * 2 - 1;
      const x = (frac(u * n) * 2 - 1) * 1.05;
      const round = Math.sqrt(Math.max(0, 1 - x * x - t * t));
      z = round * 1.5;
      hollow = (1 - smooth(0, 0.6, round)) * 0.9;
      return true;
    };
    if (!bead(0.02, 0.12, 40) && !bead(0.88, 0.98, 40)) {
      const t = (y - 0.17) / 0.66;
      if (t < 0 || t > 1) {
        // The turned fillets that shut the band in.
        const groove = Math.max(bump(y - 0.145, 0.012), bump(y - 0.855, 0.012));
        z = 0.95 - groove * 0.9;
        hollow = groove * 0.8;
      } else {
        const front = petal((frac(u * 8) * 2 - 1 + wob) * 1.02, t * 1.16);
        const back = petal((frac(u * 8 + 0.5) * 2 - 1 + wob) * 1.02, t);
        if (front) {
          z = front.rise + 0.35;
          hollow = (1 - smooth(0, 0.13, front.edge)) * 0.7;
        } else if (back) {
          z = back.rise * 0.8;
          hollow = 0.25 + (1 - smooth(0, 0.13, back.edge)) * 0.6;
        } else {
          z = 0.1;
          hollow = 0.95;
        }
      }
    }
    const m = metal(u, v, i, hollow);
    return { c: m.c, z: z * 2.6 + m.z * 0.35, rough: m.rough };
  };
};
await weave("al_chased", 1024, 512, 2.6, chasing(431, 0));
await weave("oa_chased", 1024, 512, 2.6, chasing(1431, AGE));

/* ------------------------------------------------------------------- the bowl and the cups */

await weave("al_porcelain", 1024, 512, 1.1, async () => {
  const craze = cells(501, 34, 17);
  const craze2 = cells(502, 80, 40);
  const cloud = fbm(503, 4, 3);
  const brush = fbm(504, 30, 14, 3);
  const wander = noise(505, 8, 6);
  const iron = specks(506, 22, 11, 0.16, 0.16);
  return (u, v) => {
    const y = 1 - v;
    const uu = u + (wander(u, v) - 0.5) * 0.006;
    const yy = y + (wander(u + 0.3, v) - 0.5) * 0.006;
    // Cobalt: how much lies here.
    let blue = 0;
    const ink = (d, w, strength = 1) => {
      blue = Math.max(blue, strength * smooth(w + 0.0035, w - 0.0035, Math.abs(d)));
    };
    ink(yy - 0.452, 0.004);
    ink(yy - 0.47, 0.0075);
    ink(yy - 0.17, 0.0035);
    ink(yy - 0.155, 0.006);
    ink(yy - 0.545, 0.005, 0.8);
    if (y > 0.18 && y < 0.445) {
      // A vine winding between six lotus flowers, a curled leaf on every bend.
      const n = 6;
      const t = frac(uu * n);
      const side = Math.floor(uu * n * 2) % 2 ? -1 : 1;
      const mid = 0.312;
      const vine = mid + Math.sin(uu * n * Math.PI * 2) * 0.072;
      ink(yy - vine, 0.0045);
      const aspect = 2.6;
      const fx = ((t - 0.5) / n) * aspect;
      const fy = yy - mid;
      const reach = Math.hypot(fx, fy);
      const turn = Math.atan2(fy, fx);
      const petals = 0.05 + 0.026 * Math.abs(Math.cos(turn * 4));
      if (reach < petals + 0.004) {
        const rim = bump(reach - petals, 0.006);
        const rib = bump(Math.sin(turn * 8) * reach, 0.004) * smooth(0.015, 0.03, reach);
        blue = Math.max(rim, 0.28 + 0.3 * smooth(0.02, petals, reach), rib * 0.8);
        if (reach < 0.018) blue = 0.95;
      }
      for (const at of [0.2, 0.8]) {
        const s = at < 0.5 ? 1 : -1;
        const lx = ((t - at) / n) * aspect;
        const ly = yy - (mid - s * 0.062);
        const along = lx * 0.8 + ly * 0.6 * s;
        const across = -lx * 0.6 * s + ly * 0.8;
        const width = 0.018 * Math.sqrt(clamp(1 - (along / 0.05) ** 2));
        if (Math.abs(across) < width) {
          const vein = bump(across, 0.0025);
          blue = Math.max(blue, 0.62 + 0.25 * side * across * 20 - vein * 0.4);
        }
      }
    }
    const wash = brush(u, v);
    blue = clamp(blue) * (0.62 + wash * 0.55);
    const [a, b] = craze(u, v);
    const [c1, d1] = craze2(u, v);
    const crack = Math.max(1 - smooth(0, 0.045, b - a), (1 - smooth(0, 0.07, d1 - c1)) * 0.45);
    const aged = smooth(0.3, 0.75, cloud(u, v));
    let c = blend([182, 184, 176], [170, 164, 146], aged);
    c = blend(c, [34, 52, 112], blue * 0.92);
    c = blend(c, [92, 74, 50], crack * (0.12 + aged * 0.34));
    c = blend(c, [64, 44, 28], iron(u, v) * 0.75);
    // The foot it stood on in the kiln is bare clay; the rim has worn to its body.
    const bare = smooth(0.045, 0.025, y);
    c = blend(c, [150, 126, 92], bare);
    const rim = bump(y - 0.5, 0.012) * smooth(0.35, 0.65, wash);
    c = blend(c, [134, 108, 76], rim * 0.75);
    return {
      c,
      z: cloud(u, v) * 0.6 - crack * 0.35 - blue * 0.12 - bare * 0.6,
      rough: 0.14 + crack * 0.12 + bare * 0.7 + rim * 0.4 + aged * 0.08,
    };
  };
});

await weave("al_rice", 512, 512, 2.6, async () => {
  const S = 512;
  const r = rng(521);
  const high = new Float32Array(S * S);
  const tone = Array.from({ length: S * S }, () => null);
  // Grain laid over grain: 6 mm long and 2 mm through, on 60 mm.
  for (let k = 0; k < 900; k++) {
    const x = r() * S;
    const y = r() * S;
    const a = r() * Math.PI;
    const long = 24 + r() * 8;
    const half = 8 + r() * 2.5;
    const lift = r() * 0.7 + k / 1300;
    const own = [r(), r()];
    const R = Math.ceil(long);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const s = (i * Math.cos(a) + j * Math.sin(a)) / long;
        const t = (-i * Math.sin(a) + j * Math.cos(a)) / (half * (1 - 0.25 * s * s));
        const d = s * s + t * t;
        if (d > 1) continue;
        const at = (((Math.round(y) + j + S) % S) + 0) * S + ((Math.round(x) + i + S) % S);
        const z = lift + Math.sqrt(1 - d) * 0.55;
        if (z <= high[at]) continue;
        high[at] = z;
        tone[at] = [own[0], own[1], d, t];
      }
  }
  const dry = fbm(522, 5, 5);
  return (u, v, i) => {
    const g = tone[i];
    if (!g) return { c: [128, 114, 84], z: 0.5, rough: 0.9 };
    let c = blend([190, 182, 160], [168, 154, 122], g[0]);
    if (g[1] > 0.93) c = [146, 112, 68];
    c = c.map((n) => n * (0.8 + 0.2 * clamp(high[i] / 1.1)) * (1 - 0.22 * g[2] ** 2));
    c = blend(c, [150, 130, 92], smooth(0.5, 0.8, dry(u, v)) * 0.3);
    return { c, z: high[i] * 3.2, rough: 0.46 + g[2] * 0.2 + dry(u, v) * 0.2 };
  };
});

await weave("al_ash", 1024, 1024, 2.4, async () => {
  const drift = fbm(561, 5, 5, 4);
  const lump = fbm(562, 22, 22, 4);
  const dust = fbm(563, 180, 180, 2);
  const crumbs = specks(564, 70, 70, 0.5, 0.5);
  const fines = specks(565, 190, 190, 0.45, 0.5);
  const burnt = specks(566, 46, 46, 0.14, 0.34);
  // Ash that fell whole: short curled rolls, and the odd sliver of red bamboo.
  const rolls = strokes(567, 1024, 1024, 90, { length: 0.045, width: 3.4, bend: 5 });
  const slivers = strokes(568, 1024, 1024, 16, { length: 0.05, width: 1.5, bend: 0.4 });
  return (u, v, i) => {
    const crumb = crumbs(u, v);
    const fine = fines(u, v);
    const char = burnt(u, v);
    let c = blend([104, 97, 87], [150, 143, 131], smooth(0.3, 0.72, drift(u, v)));
    c = blend(c, [84, 76, 66], smooth(0.5, 0.78, lump(u, v)) * 0.55);
    c = c.map((k) => k * (0.84 + dust(u, v) * 0.3));
    c = blend(c, [172, 166, 154], crumb * 0.5);
    c = blend(c, [72, 64, 56], fine * 0.3);
    c = blend(c, [178, 172, 160], rolls[i] * (0.55 + dust(u, v) * 0.4));
    c = blend(c, [26, 22, 20], char * 0.85);
    c = blend(c, [96, 34, 30], slivers[i] * 0.8);
    return {
      c,
      z: lump(u, v) * 5 + dust(u, v) * 1.6 + crumb * 1.6 + fine * 0.7 + rolls[i] * 3 + char * 1.2,
    };
  };
});
await weave("al_tray", 1024, 1024, 1.6, async () => {
  const SIZE = 0.42;
  const pool = fbm(571, 5, 5, 4);
  const worn = fbm(572, 11, 11, 5);
  const turning = noise(573, 260, 3);
  const dust = fbm(574, 60, 60, 3);
  const gilt = fbm(575, 34, 34, 4);
  const chip = specks(576, 22, 22, 0.35, 0.34);
  const hair = strokes(577, 1024, 1024, 130, { length: 0.11, width: 0.45, bend: 1.2 });
  return (u, v, i) => {
    const x = (u - 0.5) * SIZE;
    const y = (v - 0.5) * SIZE;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
    const line = (at, half) => smooth(half, half * 0.55, Math.abs(r - at));
    /** A petal standing outwards: `n` of them round, from radius r0 to r1; 1 on its outline. */
    const petals = (n, r0, r1, shift) => {
      const s = Math.abs(frac(a * n + shift) * 2 - 1);
      const t = (r - r0) / (r1 - r0);
      if (t < 0 || t > 1) return 0;
      const edge = 0.96 * (1 - t ** 2.6) ** 0.6 * (0.82 + 0.18 * Math.sin(t * Math.PI));
      const rim = smooth(0.13, 0.05, Math.abs(s - edge));
      const vein = smooth(0.09, 0.03, s) * smooth(0.72, 0.6, t) * smooth(0.05, 0.14, t);
      const inner = smooth(0.1, 0.03, Math.abs(s - edge * 0.55)) * smooth(0.68, 0.58, t);
      return Math.max(rim, vein, inner * 0.8);
    };
    let gold = Math.max(
      petals(12, 0.004, 0.03, 0),
      petals(36, 0.112, 0.135, 0.5),
      line(0.0335, 0.0009),
      line(0.0365, 0.0005),
      line(0.1095, 0.0009),
      line(0.138, 0.0007),
      line(0.1755, 0.0006),
    );
    // A string of beads and lozenges up the slope.
    const n = frac(a * 60) * 2 - 1;
    const b = (r - 0.1635) / 0.0075;
    const odd = Math.floor(a * 60) % 2;
    const bead = odd ? Math.abs(n) * 0.9 + Math.abs(b) : Math.hypot(n * 1.6, b * 1.6);
    gold = Math.max(gold, smooth(1, 0.82, bead) * smooth(0.3, 0.5, odd ? bead : 1));
    // Years of cups, cloths and hands: red wears to black, gold wears to red.
    const use =
      worn(u, v) * 0.75 + 0.2 * smooth(0.1, 0.03, r) + 0.28 * smooth(0.012, 0, Math.abs(r - 0.196));
    const black = smooth(0.6, 0.74, use);
    const left = gold * smooth(0.66, 0.42, gilt(u, v) * 0.6 + use * 0.4) * (1 - black * 0.8);
    const gone = chip(u, v) * smooth(0.175, 0.195, r);
    const rings = turning(r * 2.4, 0.5);
    let c = blend([112, 24, 14], [82, 14, 10], smooth(0.35, 0.75, pool(u, v)));
    c = c.map((k) => k * (0.88 + rings * 0.22));
    c = blend(c, [24, 14, 12], black * 0.85);
    c = blend(c, [176, 128, 56], left * 0.88);
    c = blend(c, [112, 76, 46], gone * 0.9);
    c = blend(c, [136, 92, 72], clamp(hair[i] * 0.3 + dust(u, v) * 0.07));
    return {
      c,
      z: rings * 0.7 + pool(u, v) * 1.5 + left * 1.1 - black * 0.5 - gone * 1.6 - hair[i] * 0.35,
    };
  };
});
await weave("al_clay", 512, 512, 2, async () => {
  const thrown = noise(541, 3, 34);
  const thrown2 = noise(542, 5, 120);
  const grit = fbm(543, 90, 90, 2);
  const fire = fbm(544, 4, 3);
  const lime = fbm(545, 9, 7, 5);
  const stones = specks(546, 30, 30, 0.4, 0.34);
  const chalk = specks(547, 26, 26, 0.2, 0.26);
  return (u, v) => {
    const line = thrown(u, v) * 0.7 + thrown2(u, v) * 0.3;
    const stone = stones(u, v);
    let c = blend([128, 70, 42], [96, 48, 30], smooth(0.35, 0.75, fire(u, v)));
    c = c.map((n) => n * (0.8 + line * 0.26 + grit(u, v) * 0.16));
    c = blend(c, [40, 26, 20], smooth(0.66, 0.9, fire(u + 0.4, v + 0.2)) * 0.7);
    const bloom = smooth(0.56, 0.78, lime(u, v));
    c = blend(c, [172, 150, 124], bloom * 0.5);
    c = blend(c, [62, 36, 24], stone * 0.6);
    c = blend(c, [168, 138, 104], chalk(u, v) * 0.6);
    return {
      c,
      z: line * 2.4 + grit(u, v) * 0.9 - stone * 0.8 + bloom * 0.3,
      rough: 0.78 + grit(u, v) * 0.14 + bloom * 0.08,
    };
  };
});

/* ------------------------------------------------------------------------------ the fruit */

/** Value noise in space, for things that are round. */
function lump(seed) {
  const at = (x, y, z) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ seed);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y, z) => {
    const X = Math.floor(x);
    const Y = Math.floor(y);
    const Z = Math.floor(z);
    const a = smooth(0, 1, x - X);
    const b = smooth(0, 1, y - Y);
    const c = smooth(0, 1, z - Z);
    const face = (k) =>
      mix(
        mix(at(X, Y, Z + k), at(X + 1, Y, Z + k), a),
        mix(at(X, Y + 1, Z + k), at(X + 1, Y + 1, Z + k), a),
        b,
      );
    return mix(face(0), face(1), c);
  };
}
const orange = (rot) => async () => {
  const n = lump(601);
  const r = rng(602);
  // Oil glands, sprinkled evenly over the ball, sorted into a grid to be found again.
  const GRID = 26;
  const glands = new Map();
  const N = 2600;
  for (let k = 0; k < N; k++) {
    const y = 1 - ((k + 0.5) / N) * 2;
    const a = k * 2.39996 + (r() - 0.5) * 0.06;
    const s = Math.sqrt(1 - y * y);
    const p = [s * Math.cos(a), y + (r() - 0.5) * 0.012, s * Math.sin(a), 0.7 + r() * 0.5];
    const key = p.slice(0, 3).map((q) => Math.floor(((q + 1) / 2) * GRID));
    const id = key.join();
    glands.set(id, [...(glands.get(id) ?? []), p]);
  }
  return (u, v) => {
    const polar = v * Math.PI;
    const y = Math.cos(polar);
    const s = Math.sin(polar);
    const x = s * Math.cos(u * Math.PI * 2);
    const z = s * Math.sin(u * Math.PI * 2);
    let near = 9;
    const cell = [x, y, z].map((q) => Math.floor(((q + 1) / 2) * GRID));
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const p of glands.get([cell[0] + i, cell[1] + j, cell[2] + k].join()) ?? [])
            near = Math.min(near, Math.hypot(p[0] - x, p[1] - y, p[2] - z) / p[3]);
    const pore = 1 - smooth(0.006, 0.026, near);
    const big = n(x * 2 + 9, y * 2 + 9, z * 2 + 9);
    const mid = n(x * 6 + 30, y * 6 + 30, z * 6 + 30);
    const small = n(x * 24 + 60, y * 24 + 60, z * 24 + 60);
    // Khmer oranges stay green at the shoulders.
    const green = clamp(smooth(0.42, 1.05, y + (big - 0.5) * 1.3) * 0.75);
    let c = blend([196, 104, 22], [206, 126, 34], mid);
    c = blend(c, [112, 112, 34], green);
    const scar = smooth(0.72, 0.8, mid * 0.6 + small * 0.4) * smooth(0.5, 0.7, big);
    c = blend(c, [112, 78, 42], scar * 0.8);
    c = c.map((k) => k * (0.92 + small * 0.12) * (1 - pore * 0.13));
    // The stalk: a little dry star in a puckered hollow. The flower end: a brown dimple.
    const top = Math.acos(clamp(y, -1, 1));
    const spin = Math.atan2(z, x);
    const star = 0.1 * (0.72 + 0.28 * Math.cos(spin * 5));
    const pucker = bump(top - 0.2, 0.12) * (0.5 + 0.5 * Math.cos(spin * 11 + mid * 4));
    let high = (1 - pore) * 0.8 + mid * 0.9 + small * 0.3 - scar * 0.4 + pucker * 0.8;
    let rough = 0.4 + scar * 0.35 + (1 - mid) * 0.1;
    if (top < star) {
      c = blend([96, 98, 52], [84, 62, 36], smooth(0.03, 0.09, top));
      high += 1.4;
      rough = 0.85;
    }
    const end = Math.PI - top;
    c = blend(c, [74, 50, 24], 1 - smooth(0.03, 0.07, end));
    high -= bump(end, 0.08) * 1.4;
    if (rot) {
      // Dried to leather, brown where it has sunk; mould from one cheek, green inside its white.
      // Bent out of true, or the noise's own grid shows as square patches.
      const bent = n(
        x * 3.3 + 50 + (small - 0.5) * 0.7,
        y * 3.3 + 50 + (mid - 0.5) * 2.2,
        z * 3.3 + 50 + (big - 0.5) * 2.2,
      );
      const sunk = smooth(0.42, 0.66, bent * 0.66 + mid * 0.2 + small * 0.14);
      c = blend(c, [110, 64, 28], 0.6 * rot);
      c = blend(c, [48, 28, 16], sunk * rot);
      c = c.map((k) => k * (0.8 + small * 0.3));
      high += mid * 1.2 - sunk * 2.4;
      const fuzz = n(x * 60 + 90, y * 60 + 90, z * 60 + 90);
      const bloom = x * 0.55 + y * 0.2 + z * 0.62 + (mid - 0.5) * 0.9 + (small - 0.5) * 0.35;
      const white = smooth(0.36, 0.5, bloom);
      const green = smooth(0.56, 0.74, bloom);
      c = blend(c, [150 + fuzz * 34, 150 + fuzz * 34, 136 + fuzz * 34], white * 0.88);
      c = blend(c, [62 + fuzz * 34, 74 + fuzz * 36, 56 + fuzz * 30], green * 0.92);
      high += white * (1.2 + fuzz * 2.2);
      rough = mix(0.62 + sunk * 0.12, 0.98, white);
    }
    return { c, z: high, rough };
  };
};
await weave("al_orange", 1024, 512, 1.9, orange(0));
await weave("oa_orange", 1024, 512, 1.9, orange(AGE));

const banana =
  (gone = 0) =>
  async () => {
    const skin = await swatch(
      "art-source/library/models/bananas/textures/bananas_diff_1k.jpg",
      1024,
      1024,
    );
    const ripe = fbm(621, 4, 4);
    const spots = specks(622, 38, 38, 0.22, 0.42);
    const freckles = specks(623, 110, 110, 0.34, 0.3);
    const bruise = fbm(624, 14, 14, 4);
    const rubs = strokes(625, 1024, 1024, 70, { length: 0.04, width: 0.9, bend: 1 });
    return (u, v, i) => {
      let c = [skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]];
      const yellow = smooth(20, 90, Math.min(c[0], c[1]) - c[2]);
      const old = smooth(0.35, 0.7, ripe(u, v));
      c = [c[0] * 0.78, c[1] * 0.73, c[2] * 0.66];
      c = blend(c, [c[0] * 0.95, c[1] * 0.84, c[2] * 0.7], old);
      const spot = spots(u, v) * (0.3 + old * 0.7);
      const freckle = freckles(u, v) * (0.35 + old * 0.5);
      const bad = smooth(0.68, 0.84, bruise(u, v)) * old;
      const dark = clamp(Math.max(spot * 0.85, freckle * 0.7, bad * 0.6, rubs[i] * 0.7)) * yellow;
      c = blend(c, [58, 36, 18], dark * 0.85);
      if (gone) {
        // Nearly all black; what yellow is left is brown, in streaks between the bruises.
        const left = smooth(0.4, 0.66, bruise(u + 0.3, v) * 0.6 + ripe(u, v + 0.4) * 0.4);
        c = blend(c, blend([30, 19, 12], [104, 70, 30], left * 0.8), gone * 0.9);
      }
      return { c, z: dark * -0.3, rough: 0.5 + dark * 0.25 };
    };
  };
await weave("al_banana", 1024, 1024, 0.5, banana(), true);
await weave("oa_banana", 1024, 1024, 0.5, banana(AGE), true);

/* ------------------------------------------------------------------- the leaf and the lotus */

await weave("al_leaf", 1024, 640, 1.8, async () => {
  const bend = fbm(641, 5, 4);
  const tone = fbm(642, 6, 4);
  const spots = specks(643, 34, 20, 0.2, 0.4);
  const edge = fbm(644, 26, 16, 4);
  const thread = noise(645, 420, 6);
  const r = rng(646);
  // Tears run in from the long edges along the veins.
  const tears = Array.from({ length: 9 }, (_, k) => [
    (k + 0.2 + r() * 0.6) / 9,
    r() > 0.5,
    0.05 + r() * 0.2,
  ]);
  return (u, v) => {
    const off = v - 0.5 + Math.sin(u * 5) * 0.012;
    const across = Math.abs(off) * 2;
    // The veins leave the midrib square and turn toward the tip.
    const along = u - 0.07 * across * across + (bend(u, v) - 0.5) * 0.012;
    const vein = (Math.cos(along * Math.PI * 2 * 74) + 1) / 2;
    const major = bump(frac(along * 18) - 0.5, 0.06);
    const rib = bump(off, 0.02);
    const rim = Math.min(u, 1 - u, (v * 640) / 1024, ((1 - v) * 640) / 1024);
    const dry = 1 - smooth(0.004, 0.055, rim + (edge(u, v) - 0.5) * 0.07);
    let a = smooth(0.002, 0.006, rim + (edge(u * 2, v) - 0.62) * 0.016) > 0.5 ? 1 : 0;
    let torn = 0;
    for (const [at, low, deep] of tears) {
      const from = low ? 1 - v : v;
      if (from > deep) continue;
      const gap = Math.abs(along - at - (bend(u * 3, v) - 0.5) * 0.004);
      if (gap < 0.0035 * (1 - from / deep)) a = 0;
      torn = Math.max(torn, (1 - smooth(0.002, 0.012, gap)) * (1 - from / deep));
    }
    const t = tone(u, v);
    let c = blend([50, 76, 30], [76, 102, 42], t);
    c = blend(c, [112, 126, 62], major * 0.4 + vein * 0.12);
    c = c.map((k) => k * (0.86 + vein * 0.16 + thread(u, v) * 0.08));
    c = blend(c, [140, 148, 82], rib * 0.85);
    c = blend(c, [142, 130, 52], smooth(0.58, 0.8, tone(u + 0.4, v + 0.3)) * 0.5);
    c = blend(c, [72, 50, 24], spots(u, v) * 0.8);
    c = blend(c, [104, 76, 40], clamp(dry + torn * 0.8) * 0.9);
    return {
      c,
      a,
      z: vein * 0.75 + major * 0.9 + rib * 2.4 + dry * edge(u, v) * 1.6,
      rough: 0.46 + dry * 0.4 - rib * 0.08 + t * 0.12,
    };
  };
});

await weave("al_petal", 512, 512, 1.7, async () => {
  const fan = noise(661, 54, 2);
  const fan2 = noise(662, 150, 5);
  const flush = fbm(663, 5, 5);
  const cell = fbm(664, 120, 120, 2);
  const bruise = fbm(665, 8, 8);
  return (u, v) => {
    const y = 1 - v;
    const x = u * 2 - 1;
    // Veins gather at the base and the tip, and fork on the way.
    const vein =
      smooth(0.58, 0.86, fan(u, v)) * 0.65 +
      smooth(0.62, 0.9, fan2(u, v)) * 0.5 * smooth(0.12, 0.5, y) +
      bump(x, 0.035) * 0.5;
    const pink = clamp(smooth(0.2, 0.98, y + (flush(u, v) - 0.5) * 0.34) + Math.abs(x) ** 5 * 0.35);
    let c = blend([206, 196, 148], [226, 188, 184], smooth(0.02, 0.4, y));
    c = blend(c, [206, 84, 124], pink * 0.92);
    c = blend(c, [158, 34, 82], smooth(0.84, 1, y) * 0.65 + vein * pink * 0.5);
    c = blend(c, [184, 152, 138], vein * (1 - pink) * 0.35);
    c = c.map((k) => k * (0.96 + cell(u, v) * 0.07));
    const worn = smooth(0.94, 1, Math.max(Math.abs(x), y)) * smooth(0.45, 0.7, bruise(u, v));
    const mark = smooth(0.76, 0.9, bruise(u + 0.5, v + 0.2));
    c = blend(c, [120, 78, 56], clamp(worn * 0.8 + mark * 0.35));
    return {
      c,
      z: vein * 1.3 + cell(u, v) * 0.35 - worn * 0.4,
      rough: 0.5 + cell(u, v) * 0.14 + worn * 0.25,
    };
  };
});
await weave("al_stalk", 256, 256, 2.2, async () => {
  const streak = noise(681, 22, 3);
  const tone = fbm(682, 4, 4);
  const thorns = specks(683, 10, 10, 0.75, 0.3);
  return (u, v) => {
    const thorn = thorns(u, v);
    let c = blend([62, 84, 36], [92, 108, 52], streak(u, v) * 0.6 + tone(u, v) * 0.4);
    c = blend(c, [112, 78, 48], smooth(0.55, 0.8, tone(u + 0.3, v)) * 0.4);
    c = blend(c, [58, 38, 24], thorn * 0.75);
    return { c, z: thorn * 2.4 + streak(u, v) * 0.9, rough: 0.62 + thorn * 0.1 };
  };
});

await weave("oa_petal", 512, 512, 2.6, async () => {
  const fan = noise(1661, 48, 2);
  const fan2 = noise(1662, 150, 4);
  const blush = fbm(1663, 4, 4);
  const cell = fbm(1664, 90, 90, 2);
  const rot = fbm(1665, 6, 6, 5);
  const crease = strokes(1666, 512, 512, 44, { length: 0.34, width: 0.8, about: 1.57, turn: 0.5 });
  return (u, v, i) => {
    const y = 1 - v;
    const x = u * 2 - 1;
    const vein = smooth(0.55, 0.85, fan(u, v)) * 0.8 + smooth(0.6, 0.9, fan2(u, v)) * 0.5;
    const tip = clamp(smooth(0.42, 1, y + (rot(u, v) - 0.5) * 0.7) + Math.abs(x) ** 3 * 0.5);
    let c = blend([134, 110, 72], [112, 74, 50], smooth(0, 0.6, y));
    // A little of the pink it had.
    c = blend(c, [122, 62, 66], smooth(0.5, 0.75, blush(u, v)) * (1 - tip * 0.6) * 0.8);
    c = blend(c, [40, 23, 16], tip * 0.6);
    c = blend(c, [62, 38, 25], vein * 0.5);
    c = blend(c, [15, 10, 8], smooth(0.6, 0.78, rot(u + 0.4, v)) * 0.5);
    c = blend(c, [150, 122, 84], crease[i] * 0.28);
    c = c.map((k) => k * (0.82 + cell(u, v) * 0.34));
    return { c, z: vein * 2 + cell(u, v) * 0.6 + crease[i] * 1.4, rough: 0.84 + tip * 0.1 };
  };
});
await weave("oa_stalk", 256, 256, 2.8, async () => {
  const streak = noise(1681, 26, 2);
  const tone = fbm(1682, 3, 4);
  const thorns = specks(1683, 10, 10, 0.75, 0.3);
  return (u, v) => {
    const thorn = thorns(u, v);
    let c = blend([48, 38, 22], [92, 74, 44], streak(u, v) * 0.6 + tone(u, v) * 0.4);
    c = blend(c, [18, 13, 9], smooth(0.5, 0.75, tone(u + 0.4, v)) * 0.8 + thorn * 0.6);
    return { c, z: thorn * 2 + streak(u, v) * 2.2, rough: 0.74 + streak(u, v) * 0.2 - thorn * 0.1 };
  };
});

/* --------------------------------------------------------------------------- the portrait */

const photo = (old) => async () => {
  const W = 768;
  const H = 1024;
  const M = 58;
  // Authentic 1920s monochrome Khmer portrait of Uncle Sok mounted inside the aged studio card.
  const print = await sharp("art-source/textures/ep1/T_ep1_photo_sok_BC.png")
    .removeAlpha()
    .resize(W - M * 2, H - M * 2, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer();
  const grain = noise(701, 400, 520);
  const fade = fbm(702, 2, 3);
  const fox = fbm(703, 26, 34, 4);
  const foxes = specks(704, 14, 18, 0.26, 0.3);
  const tide = fbm(705, 5, 7);
  const card = fbm(706, 120, 160, 3);
  const silver = fbm(707, 5, 6);
  const creases = strokes(708, W, H, 5, { length: 0.4, width: 0.5, bend: 0.6 });
  const nicks = strokes(709, W, H, 26, { length: 0.02, width: 0.8 });
  return (u, v, i) => {
    const x = Math.floor(u * W) - M;
    const y = Math.floor(v * H) - M;
    const inside = x >= 0 && y >= 0 && x < W - M * 2 && y < H - M * 2;
    const rim = Math.min(x, y, W - M * 2 - 1 - x, H - M * 2 - 1 - y);
    let c;
    let z = card(u, v) * 0.5;
    // Damp came up from the bottom corner once and left its line.
    const damp = Math.hypot(u * 0.75, 1 - v) + (tide(u, v) - 0.5) * 0.16;
    const line = bump(damp - 0.3, 0.008) * 0.7 + bump(damp - 0.27, 0.02) * 0.25;
    const wet = 1 - smooth(0.24, 0.31, damp);
    if (inside) {
      const at = (y * (W - M * 2) + x) * 3;
      c = [print[at], print[at + 1], print[at + 2]];
      c = c.map((k) => k + (grain(u, v) - 0.5) * 8);
      c = blend(c, [150, 140, 112], smooth(0.4, 0.8, fade(u, v)) * 0.14);
      // Old prints silver and pale at the edge.
      const pale = 1 - smooth(0, 40, rim + (silver(u, v) - 0.5) * 34);
      c = blend(c, [162, 154, 134], pale * 0.42);
      z += 0.9 - creases[i] * 0.9;
    } else {
      c = blend([158, 140, 104], [136, 114, 78], smooth(0.35, 0.8, tide(u + 0.3, v)));
      c = c.map((k) => k * (0.93 + card(u, v) * 0.14));
      // A pressed line round the print.
      const press = bump(-rim - 14, 2);
      c = c.map((k) => k * (1 - press * 0.28 - bump(-rim - 1, 2.5) * 0.4));
      z -= press * 1.3;
    }
    const far = 1 - smooth(0.02, 0.3, Math.min(u, 1 - u, v, 1 - v));
    // On the old print no spot lies on his face, where it would look like a mark on his skin.
    const spot = foxes(u, v) * smooth(0.3, 0.6, fox(u, v)) * (old ? smooth(0.25, 0.7, far) : 1);
    c = blend(c, [98, 62, 30], clamp(spot * 0.7 + line * 0.5 + wet * 0.12));
    c = blend(c, [188, 178, 150], clamp(creases[i] * 0.5 + nicks[i] * (inside ? 0.75 : 0.2)));
    if (old) {
      // The whites have gone to tea and the blacks to brown, most of all toward the edges.
      const light = lum(c) / 255;
      const tea = blend([38, 29, 21], [196, 174, 132], smooth(0, 0.92, light));
      c = blend(c, tea, 0.2 + far * 0.14);
      const mould =
        foxes(u + 0.37, v + 0.21) * smooth(0.34, 0.62, fox(u + 0.2, v)) * smooth(0.25, 0.8, far);
      const line2 = bump(Math.hypot((1 - u) * 0.8, v) + (tide(v, u) - 0.5) * 0.2 - 0.26, 0.01);
      c = blend(c, [86, 54, 28], clamp(mould * 0.25 + line2 * 0.16));
      c = blend(c, [58, 42, 27], far * smooth(0.4, 0.7, silver(u, v)) * 0.1);
    }
    return { c, z };
  };
};
await weave("al_photo", 768, 1024, 0.9, photo(false));
await weave("oa_photo", 768, 1024, 0.9, photo(true));
await weave(
  "al_glass",
  512,
  688,
  0.4,
  async () => {
    const dust = fbm(721, 60, 80, 3);
    const cloud = fbm(722, 4, 5);
    const wipe = strokes(723, 512, 688, 26, { length: 0.5, width: 2.4, turn: 0.9, bend: 1.6 });
    const flecks = specks(724, 40, 54, 0.3, 0.2);
    const runs = noise(725, 46, 2);
    return (u, v) => {
      const edge = Math.min(u, 1 - u, 1 - v, v * 1.6);
      const gather = 1 - smooth(0, 0.09, edge + (cloud(u, v) - 0.5) * 0.06);
      const i = Math.min(687, Math.floor(v * 688)) * 512 + Math.min(511, Math.floor(u * 512));
      const fleck = flecks(u, v);
      const run = smooth(0.7, 0.95, runs(u, v)) * smooth(0.5, 1, v) * 0.1;
      const a =
        0.035 +
        gather * 0.3 * (0.5 + dust(u, v)) +
        wipe[i] * 0.05 +
        fleck * 0.28 +
        run * cloud(u, v);
      return {
        c: blend([140, 132, 116], [96, 84, 66], gather),
        a: clamp(a, 0, 0.6),
        z: fleck + gather * dust(u, v),
        rough: 0.06 + wipe[i] * 0.16 + gather * 0.5 + fleck * 0.4,
      };
    };
  },
  true,
);
await weave(
  "oa_glass",
  768,
  1024,
  0.4,
  async () => {
    const dust = fbm(1743, 60, 80, 3);
    const cloud = fbm(1744, 3, 4);
    const flecks = specks(1745, 40, 54, 0.34, 0.2);
    const wiped = strokes(1747, 768, 1024, 20, { length: 0.5, width: 2.4, turn: 0.9, bend: 1.6 });
    return (u, v, i) => {
      // Years of dust in the corners and along the top. His face stays clear.
      const edge = Math.min(u, 1 - u, 1 - v, v * 1.3);
      const gather = 1 - smooth(0, 0.11, edge + (cloud(u, v) - 0.5) * 0.1);
      const a = 0.04 + gather * 0.24 * (0.6 + dust(u, v) * 0.6) + wiped[i] * 0.04;
      const c = blend([34, 28, 21], [86, 78, 64], flecks(u, v) * 0.8 + dust(u, v) * 0.16);
      return { c, a: clamp(Math.max(a, flecks(u, v) * 0.34 * gather)), z: 0 };
    };
  },
  true,
);

/* -------------------------------------------------------------------- the smoke on the wall */

/**
 * A hand pressed flat, fingers down, a third longer than a person's: the pads that touch, each
 * [x, y, half width, half length, lean, how hard]. Nothing touches at the joints or in the hollow.
 */
function handPads(cx, cy, lean, side, r) {
  const pads = [];
  const put = (x, y, w, l, turn, hard) => {
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    pads.push([
      cx + x * side * c - y * s,
      cy + x * side * s + y * c,
      w,
      l,
      turn * side + lean,
      hard * (0.8 + r() * 0.3),
    ]);
  };
  // The ball of the thumb, the heel of the hand, the ridge under the fingers.
  put(-0.025, 0.016, 0.0185, 0.029, 0.42, 1.05);
  put(0.025, 0.012, 0.0155, 0.034, -0.1, 1);
  put(0.004, 0.044, 0.026, 0.011, 0, 0.5);
  const tips = [];
  for (const [x, y, way, long, wide, hard] of [
    [-0.033, -0.034, -0.15, 0.104, 0.0084, 1],
    [-0.011, -0.038, -0.03, 0.122, 0.0087, 1.1],
    [0.011, -0.036, 0.07, 0.112, 0.0083, 0.95],
    [0.031, -0.029, 0.21, 0.086, 0.0072, 0.85],
  ]) {
    put(x, y + 0.006, 0.0125, 0.0125, 0, 0.95);
    const along = (t) => [x + Math.sin(way) * long * t, y - Math.cos(way) * long * t];
    put(...along(0.26), wide * 1.04, long * 0.15, way, hard * 0.8);
    put(...along(0.58), wide * 0.96, long * 0.125, way, hard * 0.85);
    put(...along(0.89), wide, long * 0.125, way, hard * 1.15);
    tips.push([...pads[pads.length - 1].slice(0, 2), wide, long * 0.12]);
  }
  put(-0.05, -0.008, 0.0105, 0.018, -0.75, 0.8);
  put(-0.071, -0.033, 0.0108, 0.0165, -0.6, 1.05);
  tips.push([...pads[pads.length - 1].slice(0, 2), 0.0108, 0.016]);
  return { pads, tips, cx, cy };
}
await weave(
  "oa_soot",
  1400,
  1150,
  0.6,
  async () => {
    const WIDE = 1.4;
    const HIGH = 1.15;
    const warp = fbm(1801, 4, 4, 5);
    const warp2 = fbm(1802, 5, 4, 5);
    const billow = fbm(1803, 7, 5, 6);
    const wisp = fbm(1813, 26, 5, 5);
    const grain = fbm(1804, 180, 150, 3);
    const boards = noise(1805, 11, 2);
    const ridge = noise(1806, 520, 12);
    const patch = fbm(1808, 46, 38, 4);
    const speck = noise(1809, 620, 510);
    const r = rng(1807);
    const hands = [handPads(-0.15, 0.785, 0.09, 1, r), handPads(0.162, 0.835, -0.14, -1, r)];
    const drips = hands.flatMap(({ tips }) =>
      tips
        .filter(() => r() < 0.7)
        .map(([x, y, , l]) => ({
          x,
          y: y - l * 1.5,
          long: 0.05 + r() ** 1.6 * 0.24,
          own: r() * 9,
        })),
    );
    return (u, v) => {
      const x = (u - 0.5) * WIDE;
      const y = (1 - v) * HIGH;
      const wx = x + (warp(u, v) - 0.5) * 0.34 * (0.15 + y);
      const wy = y + (warp2(u, v) - 0.5) * 0.3;
      // Thin over the pot, spreading as it climbs, thickest under the ceiling; a wisp from
      // each candle.
      const spread = 0.07 + Math.max(0, wy) ** 1.4 * 0.44;
      let k = Math.exp(-((wx / spread) ** 2)) * smooth(-0.05, 0.62, wy) * 0.95;
      for (const side of [-1, 1]) {
        const s = 0.022 + Math.max(0, wy - 0.3) * 0.16;
        const at = wx - side * (0.25 + (wy - 0.35) * 0.05);
        k += Math.exp(-((at / s) ** 2)) * smooth(0.3, 0.62, wy) * 0.34;
      }
      k += smooth(0.74, 1.14, wy) * 0.4 * smooth(0.72, 0.3, Math.abs(wx));
      k *= 0.46 + billow(u, v) * 0.72 + (wisp(u, v) - 0.5) * 0.5;
      // It settles in the joints between the boards.
      k *= 0.92 + boards(u, 0.2) * 0.16;
      k = 1 - Math.exp(-Math.max(0, k) * 2.9);

      let touch = 0;
      let drag = 0;
      let pushed = 0;
      for (const { pads, tips, cx, cy } of hands) {
        if (Math.abs(x - cx) > 0.16 || y < cy - 0.24) continue;
        const sway = (up) => Math.sin(up * 8 + cx * 20) * 0.012 * smooth(0, 0.2, up);
        for (const [px, py, w, l, turn, hard] of pads) {
          const [dx, dy] = [x - px, y - py];
          const [c, n] = [Math.cos(turn), Math.sin(turn)];
          const across = (dx * c + dy * n) / w;
          const along = (-dx * n + dy * c) / l;
          const q = across * across + along * along;
          if (q < 9) touch += Math.exp(-(q ** 1.5) * 0.55) * hard;
          // Dragged down from above: each pad pulls its own track after it.
          if (dy > 0) {
            const side = (dx - sway(dy)) / (w * (1 + dy * 0.5));
            if (Math.abs(side) < 2.2)
              drag += Math.exp(-((side * side) ** 1.4)) * hard * smooth(0.52, 0.02, dy) * 0.5;
          }
        }
        // What the fingers pushed before them lies banked under the tips.
        for (const [px, py, w, l] of tips) {
          const q = Math.hypot((x - px) / (w * 1.3), (y - py + l * 0.6) / (l * 1.25));
          pushed = Math.max(pushed, bump(q - 1.05, 0.34) * smooth(0, -l, y - py) * 0.8);
        }
      }
      // Skin takes the soot off unevenly: where it pressed lightly only the high spots went.
      const uneven = patch(u, v) * 0.75 + speck(u, v) * 0.25;
      const print = smooth(0.2, 0.62, touch * (0.46 + uneven * 1.05) - 0.06);
      const lines = smooth(0.3, 0.75, ridge(u, 0.31 + y * 0.1) * 0.7 + uneven * 0.42);
      const track = smooth(0.12, 0.75, drag * (0.5 + uneven)) * lines;
      const wiped = Math.max(print * (0.8 + uneven * 0.26), track * 0.62);

      let wet = 0;
      for (const d of drips) {
        const fall = d.y - y;
        if (fall < 0 || fall > d.long) continue;
        const way = Math.abs(x - d.x - Math.sin(y * 50 + d.own) * 0.0014);
        const w = 0.0019 - (fall / d.long) * 0.0008 + bump(fall - d.long + 0.005, 0.005) * 0.0013;
        wet = Math.max(wet, smooth(w + 0.0012, w - 0.0006, way) * smooth(0, 0.012, fall));
      }
      const tone = 0.7 + grain(u, v) * 0.7;
      const c = blend([13 * tone, 11 * tone, 9 * tone], [8, 5, 4], wet);
      const a = clamp(k * (1 - clamp(wiped) * 0.95) + pushed * 0.3 * (1 - clamp(wiped)) * k);
      // Nothing may stop short at the picture's own edge.
      const hem = smooth(0, 0.08, Math.min(u, 1 - u)) * smooth(0, 0.03, 1 - v);
      return { c, a: clamp(Math.max(a * 0.93, wet * 0.8)) * hem, z: 0 };
    };
  },
  true,
);

await weave("al_lacquer", 512, 512, 1.5, async () => {
  const brush = noise(741, 3, 70);
  const pool = fbm(742, 5, 5);
  const net = cells(743, 12, 12);
  const chip = fbm(744, 16, 16, 4);
  const dust = fbm(745, 50, 50, 3);
  const hair = strokes(746, 512, 512, 80, { length: 0.14, width: 0.4 });
  return (u, v, i) => {
    const [a, b, who] = net(u, v);
    const crack = who > 0.45 ? 1 - smooth(0, 0.035, b - a) : 0;
    const gone = smooth(0.79, 0.83, chip(u, v));
    let c = blend([20, 17, 16], [34, 25, 21], smooth(0.4, 0.8, pool(u, v)));
    c = blend(c, [78, 24, 14], smooth(0.74, 0.8, chip(u, v)) * 0.85);
    c = blend(c, [118, 80, 46], gone * 0.9);
    c = blend(c, [86, 78, 66], clamp(hair[i] * 0.4 + dust(u, v) * 0.1 + crack * 0.25));
    return {
      c,
      z: brush(u, v) * 0.5 + pool(u, v) * 0.6 - crack * 0.8 - gone * 1.8 - hair[i] * 0.4,
      rough: 0.2 + gone * 0.5 + hair[i] * 0.2 + dust(u, v) * 0.16 + crack * 0.2,
    };
  };
});
await weave("al_satin", 512, 512, 1.2, async () => {
  const fold = fbm(761, 3, 9);
  const slub = noise(762, 180, 5);
  const lint = strokes(763, 512, 512, 22, { length: 0.04, width: 0.5, bend: 3 });
  return (u, v, i) => {
    // Satin: long floats that tie down one thread in five, a step along each row.
    const row = Math.floor(v * 128);
    const t = frac(u * 26 + row * 0.4);
    const tie = bump(t - 0.5, 0.07);
    const thread = Math.sin(v * 128 * Math.PI * 2) * 0.5 + 0.5;
    let c = blend([26, 25, 30], [48, 46, 52], fold(u, v)).map(
      (k) => k * (0.8 + thread * 0.3 + slub(u, v) * 0.15 - tie * 0.3),
    );
    c = blend(c, [150, 142, 128], lint[i] * 0.45);
    return { c, z: thread * 0.6 - tie * 0.8 + fold(u, v) * 5, rough: 0.34 + tie * 0.2 };
  };
});

/* ------------------------------------------------------------------- what the wood remembers */

await weave(
  "al_marks",
  1024,
  1024,
  0.8,
  async () => {
    const wob = fbm(781, 6, 6);
    const ash = specks(782, 150, 150, 0.6, 0.5);
    const ash2 = specks(783, 60, 60, 0.4, 0.42);
    const r = rng(784);
    // Most fell where the candle stands; each splash is ragged, the big ones have run.
    const drops = Array.from({ length: 34 }, () => {
      const a = r() * Math.PI * 2;
      const far = r() ** 0.7 * 0.82;
      const size = 0.02 + r() ** 3 * 0.1;
      return [Math.cos(a) * far, Math.sin(a) * far, size, r() * 6.3, 1 + r() * 0.7];
    });
    return (u, v) => {
      const right = u > 0.5;
      const low = v > 0.5;
      const x = frac(u * 2) * 2 - 1;
      const y = frac(v * 2) * 2 - 1;
      const d = Math.hypot(x, y);
      const soft = smooth(0.98, 0.7, d);
      if (!right && !low)
        // What stands there keeps the light off the wood round its foot.
        return { c: [8, 5, 3], a: smooth(1, 0.2, d) ** 1.7 * 0.8, z: 0 };
      if (right && !low) {
        // A wet cup's rings, twice, not quite in the same place.
        const ring = (cx, cy, r) =>
          bump(Math.hypot(x - cx, y - cy) - r, 0.028) +
          0.18 * smooth(r, r - 0.08, Math.hypot(x - cx, y - cy));
        const k = ring(0, 0, 0.7) * smooth(0.3, 0.62, wob(u, v)) + ring(0.14, 0.1, 0.66) * 0.45;
        return { c: [34, 20, 12], a: clamp(k * 0.72 * soft), z: 0 };
      }
      if (!right) {
        // Ash shaken off the incense: dust, flakes, and a curl or two.
        const thick = smooth(1, 0.15, d + (wob(u, v) - 0.5) * 0.7);
        const fleck = ash(u, v) * smooth(0, 0.4, thick);
        const flake = ash2(u, v) * smooth(0.05, 0.5, thick);
        const k = Math.max(fleck * 0.5, flake * 0.7, thick ** 2 * 0.34);
        return { c: blend([92, 86, 78], [122, 116, 106], flake), a: clamp(k * soft), z: flake };
      }
      // Wax that ran down and dripped: flat pale coins, a few run together.
      let gap = 1;
      for (const [cx, cy, size, way, long] of drops) {
        const [dx, dy] = [x - cx, y - cy];
        const at = Math.atan2(dy, dx);
        const lobes = 1 + 0.12 * Math.sin(at * 3 + way * 5) + 0.07 * Math.sin(at * 7 + way * 9);
        const run = dx * Math.cos(way) + dy * Math.sin(way);
        const side = -dx * Math.sin(way) + dy * Math.cos(way);
        gap = Math.min(gap, Math.hypot(run / long, side) / (size * lobes));
      }
      const here = smooth(1.02, 0.9, gap);
      // Thin and clear at the rim, cloudy where it lay deep.
      const c = blend([148, 112, 62], [182, 154, 106], smooth(1, 0.45, gap));
      return { c, a: here * soft * (0.7 + 0.25 * smooth(1, 0.5, gap)), z: here * 4 };
    };
  },
  true,
);

if (wanted.length) console.log("only", wanted.join(" "), "in", OUT);
