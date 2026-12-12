#!/usr/bin/env node
/**
 * The village's props pass (src/episodes/ep1/village/VillagePropsPass.ts, SewingBox.ts and
 * Sok's wall board in src/episodes/ep1/act2/SokRoomModels.ts). Every set is a colour (`_bc`), a
 * normal map (`_n`) and a roughness map (`_r`).
 *
 * - vp_board:   one tongue-and-groove wall board, grain up v, painted the house's sage green
 *               and peeling back to grey wood; nail holes, a split, grime in the groove.
 * - vp_towel:   a cotton hand towel, the loops of the pile, a woven band near each end (along
 *               v), faded and water-marked. Near white: tinted per towel.
 * - vp_krama:   a Cambodian krama: red and white checks of plain-woven cotton, the threads
 *               showing, faded where it was folded, frayed.
 * - vp_bowl:    a beaten silver-aluminium water bowl's metal, u around, v from the rim down:
 *               the repoussé bands under the rim, hammer facets, scratches, tarnish and lime.
 * - vp_lacquer: old Khmer red lacquer on wood, grain along u: crazed, worn to black and to
 *               the wood at the edges, a gilt line inlaid in it.
 * - vp_velvet:  crushed cotton velvet, a deep red, its nap bruised and rubbed to the weave.
 * - vp_thread:  thread wound on a spool: the turns across v, a few loose. Near white.
 *
 * The shops (src/episodes/ep1/village/ShopPropsPass.ts):
 * - vp_paint:   painted steel: orange peel, polish swirls, stone chips to the primer, dust.
 *               Near white: tinted per use (the tea in the shops' cups).
 * - vp_chrome:  chromed steel: fine scratches, water spots, rust come up in pinholes.
 * - vp_china:   a glazed porcelain teapot, u round it, v from the lid's seat (0) to the foot
 *               (1): cobalt bands and a painted lotus scroll under a crazed glaze, tea-stained,
 *               the foot ring left bare.
 * - vp_stave:   a bucket's staves, eight across u, grain up v: joints, water-dark at the foot.
 * - vp_drum_red, vp_drum_blue: a 200 litre steel drum's paint, u round it, v down its profile:
 *               the lid (0, its centre, to 0.19), the top chime, the side (0.215 to 0.795, its
 *               rolling hoops at 0.4025 and 0.6075), the bottom chime, the underside (0.82 to 1).
 *               Sun-faded, chipped to primer and rust, the hoops and chimes rubbed to bare
 *               steel, rust run down from them, oil down one side, grime at the foot, a rust
 *               ring where rain stands on the lid, dust.
 *
 * Run: node tools/build-village-props-textures.mjs [set…]
 */
import {
  MAT,
  blend,
  cells,
  bump,
  clamp,
  fbm,
  frac,
  mix,
  noise,
  scan,
  smooth,
  specks,
  strokes,
  swatch,
  weave,
} from "./texture-loom.mjs";

/* -------------------------------------------------------------------------- Sok's board */

await weave("vp_board", 512, 1024, 3.2, async () => {
  const wood = await scan("weathered_planks", 512, 1024);
  const grain = fbm(3101, 6, 90, 4);
  const tone = fbm(3102, 2, 8, 4);
  const peel = fbm(3103, 5, 9, 5);
  const flake = fbm(3104, 22, 40, 3);
  const grime = fbm(3105, 3, 12, 4);
  const scratches = strokes(3106, 512, 1024, 40, {
    length: 0.18,
    width: 0.7,
    about: Math.PI / 2,
    turn: 0.5,
  });
  const split = strokes(3107, 512, 1024, 3, {
    length: 0.9,
    width: 1.3,
    about: Math.PI / 2,
    turn: 0.05,
    bend: 0.2,
  });
  const pits = specks(3108, 14, 28, 0.25, 0.2);
  return (u, v, i) => {
    const g = grain(u + (tone(u, v) - 0.5) * 0.06, v);
    // Grey sun-bleached wood under the paint.
    let c = blend([96, 88, 76], [140, 130, 114], g * 0.7 + wood[i] * 0.25 + 0.15);
    let z = 0.35 + (g - 0.5) * 0.25 + wood[i] * 0.12;
    // The groove down one side and the tongue's shoulder down the other.
    const groove = bump(u - 0.025, 0.018) + bump(u - 0.975, 0.012) * 0.6;
    z -= groove * 0.35;
    // Paint: thick where it held, curling off in islands along the grain.
    const lift = peel(u * 0.8, v) + (flake(u, v) - 0.5) * 0.18 + (g - 0.5) * 0.12;
    const painted = smooth(0.43, 0.47, lift);
    const edge = smooth(0.4, 0.43, lift) - painted;
    const paint = blend([88, 104, 82], [124, 140, 112], tone(u * 3, v * 0.5));
    c = blend(c, paint, painted);
    // The raised, broken rim where the paint lets go of the wood.
    c = blend(c, [168, 172, 150], clamp(edge * 2.2));
    z += painted * 0.12 + edge * 0.08;
    // Grime: in the groove, low on the board, under the nails.
    const dirt = clamp(groove * 0.7 + smooth(0.55, 1.0, v) * 0.35 * grime(u, v));
    c = blend(c, [40, 36, 30], dirt * 0.55);
    // Nail holes near the top and the bottom, rust bled into the paint below them.
    for (const [nu, nv] of [
      [0.32, 0.08],
      [0.32, 0.92],
    ]) {
      const d = Math.hypot((u - nu) * 0.5, (v - nv) * 1.0);
      const hole = smooth(0.012, 0.006, d);
      const rust = smooth(0.05, 0.0, Math.hypot((u - nu) * 0.6, Math.max(0, v - nv) * 0.9)) * 0.6;
      c = blend(c, [92, 52, 30], rust * (1 - hole));
      c = blend(c, [18, 14, 12], hole);
      z -= hole * 0.4;
    }
    c = blend(c, [52, 44, 36], split[i] * 0.9);
    z -= split[i] * 0.3 + scratches[i] * 0.06 + pits(u, v) * 0.1;
    c = blend(c, [70, 64, 56], scratches[i] * 0.3);
    const rough = 0.78 - painted * 0.14 + dirt * 0.1;
    return { c, z, rough };
  };
});

/* ----------------------------------------------------------------------------- the towels */

await weave("vp_towel", 512, 1024, 2.6, async () => {
  const pile = noise(3201, 128, 256);
  const loops = fbm(3202, 64, 128, 2);
  const fade = fbm(3203, 3, 6, 4);
  const marks = fbm(3204, 4, 8, 5);
  return (u, v) => {
    // Each loop of the pile: a soft bump, offset row to row.
    const row = Math.floor(v * 256);
    const lx = frac(u * 128 + (row % 2) * 0.5);
    const ly = frac(v * 256);
    const loop = Math.exp(-((lx - 0.5) ** 2 + (ly - 0.5) ** 2) * 9) * (0.6 + pile(u, v) * 0.4);
    // The flat-woven band near each end, and the hem itself.
    const end = Math.min(v, 1 - v);
    const band = smooth(0.07, 0.075, end) * smooth(0.13, 0.125, end);
    const hem = smooth(0.025, 0.02, end);
    const woven = Math.max(band, hem);
    const weaveRib = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 160) * Math.sin(v * Math.PI * 2 * 300);
    let c = blend([214, 208, 196], [236, 232, 222], loop * 0.6 + loops(u, v) * 0.3);
    c = blend(c, [188, 182, 170], woven * 0.5);
    // A coloured stripe woven through the band (tinted with the towel).
    c = blend(c, [150, 70, 64], band * smooth(0.095, 0.1, end) * smooth(0.108, 0.103, end));
    // Years of washing: greyed in places, a yellow tidemark where it dried.
    c = blend(c, [170, 160, 140], clamp((fade(u, v) - 0.45) * 1.6) * 0.45);
    const tide = smooth(0.02, 0.0, Math.abs(marks(u, v) - 0.55));
    c = blend(c, [176, 150, 104], tide * 0.35);
    const z = woven ? 0.4 + weaveRib * 0.1 * woven + loop * (1 - woven) * 0.5 : 0.3 + loop * 0.6;
    return { c, z, rough: 0.96 };
  };
});

await weave("vp_krama", 512, 512, 2.0, async () => {
  const slub = fbm(3301, 24, 24, 3);
  const fade = fbm(3302, 3, 3, 4);
  const dirt = fbm(3303, 5, 5, 4);
  const fray = specks(3304, 30, 30, 0.08, 0.25);
  return (u, v) => {
    // Plain weave: warp up, weft across, each thread round in section.
    const threads = 220;
    const wx = frac(u * threads);
    const wy = frac(v * threads);
    const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 === 0;
    const warp = Math.sin(wx * Math.PI);
    const weft = Math.sin(wy * Math.PI);
    const thread = over ? warp : weft;
    // The checks: red ground, white bars both ways, a thin white line inside each bar.
    const cu = frac(u * 8);
    const cv = frac(v * 8);
    const barU = smooth(0.0, 0.02, cu) * smooth(0.36, 0.34, cu);
    const barV = smooth(0.0, 0.02, cv) * smooth(0.36, 0.34, cv);
    const lineU = bump(cu - 0.18, 0.02);
    const lineV = bump(cv - 0.18, 0.02);
    const red = [156, 38, 36];
    const white = [226, 214, 196];
    const warpCol = barU > 0.5 && lineU < 0.5 ? white : red;
    const weftCol = barV > 0.5 && lineV < 0.5 ? white : red;
    let c = over ? warpCol : weftCol;
    c = blend(c, [120, 30, 30], lineU * lineV * 0.6);
    c = blend(
      c,
      c.map((k) => k * 0.72),
      1 - thread,
    );
    c = blend(
      c,
      c.map((k) => k * (0.9 + slub(u, v) * 0.2)),
      1,
    );
    // Sun-faded and dirtied with handling.
    c = blend(c, [196, 150, 136], clamp((fade(u, v) - 0.5) * 1.5) * 0.4);
    c = blend(c, [96, 80, 64], clamp((dirt(u, v) - 0.55) * 2) * 0.35);
    c = blend(c, [236, 226, 206], fray(u, v) * 0.6);
    return { c, z: 0.3 + thread * 0.5 + slub(u, v) * 0.1, rough: 0.94 };
  };
});

/* --------------------------------------------------------------------------- the water bowl */

await weave("vp_bowl", 1024, 512, 2.4, async () => {
  const facets = noise(3401, 48, 20);
  const facets2 = noise(3402, 96, 40);
  const tarnish = fbm(3403, 6, 4, 5);
  const lime = fbm(3404, 8, 5, 4);
  const scratches = strokes(3405, 1024, 512, 160, {
    length: 0.06,
    width: 0.5,
    turn: Math.PI * 2,
  });
  const dents = specks(3406, 18, 6, 0.3, 0.35);
  return (u, v, i) => {
    // v: 0 at the rim, 1 at the foot. The repoussé frieze sits just under the rolled rim.
    const rim = smooth(0.04, 0.0, v);
    const frieze = smooth(0.07, 0.09, v) * smooth(0.36, 0.34, v);
    const inFrieze = (v - 0.09) / 0.25;
    // A row of lotus petals over a row of beads, beaten up from inside.
    const petal = Math.sin(u * Math.PI * 2 * 24) * 0.5 + 0.5;
    const petalShape =
      smooth(0.15, 0.85, petal) * smooth(1.0, 0.35, inFrieze) * smooth(0.0, 0.1, inFrieze);
    const bead = bump(inFrieze - 0.82, 0.06) * (0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 72));
    const borders = bump(v - 0.09, 0.006) + bump(v - 0.33, 0.006);
    const relief = frieze * (petalShape * 0.8 + bead * 0.6) + borders * 0.6 + rim * 0.5;
    // Hammer facets below the frieze, softer on the base.
    const facet = (facets(u, v) - 0.5) * 0.12 + (facets2(u, v) - 0.5) * 0.05;
    const z = 0.4 + relief * 0.5 + facet * (1 - frieze) - dents(u, v) * 0.12 - scratches[i] * 0.03;
    // Metal: pale silver where it is rubbed, grey-brown tarnish in the hollows.
    const hollow = clamp(1 - relief * 1.4) * frieze;
    const t = clamp(tarnish(u, v) * 0.8 + hollow * 0.5 + smooth(0.6, 1.0, v) * 0.2);
    let c = blend([214, 214, 208], [118, 112, 100], t);
    c = blend(c, [236, 236, 230], clamp(relief - 0.4) * 0.6);
    // Lime from the jar water, dried white in a band below the frieze.
    const lim = smooth(0.62, 0.75, lime(u, v)) * smooth(0.3, 0.5, v);
    c = blend(c, [206, 204, 194], lim * 0.5);
    c = blend(c, [246, 246, 240], scratches[i] * 0.25);
    return { c, z, rough: clamp(0.26 + t * 0.4 + lim * 0.3) };
  };
});

/* ---------------------------------------------------------------------------- the sewing box */

await weave("vp_lacquer", 1024, 512, 2.2, async () => {
  const wood = await scan("rosewood_veneer1", 1024, 512);
  const grain = fbm(3501, 4, 40, 4);
  const craze = cells(3502, 40, 20);
  const wear = fbm(3503, 6, 3, 5);
  const grime = fbm(3504, 4, 2, 4);
  const scratches = strokes(3505, 1024, 512, 70, { length: 0.1, width: 0.6, turn: 0.9 });
  return (u, v, i) => {
    const [a, b] = craze(u, v);
    const crack = smooth(0.045, 0.0, b - a);
    // The wood: dark teak under everything.
    const g = grain(u, v);
    let c = blend([46, 28, 18], [84, 54, 34], g * 0.7 + wood[i] * 0.3 + 0.1);
    // Black ground coat, then the red, rubbed through at the edges of the piece (u/v borders).
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const rub = wear(u, v) - smooth(0.12, 0.0, edge) * 0.6;
    const red = smooth(0.28, 0.34, rub);
    const black = smooth(0.18, 0.24, rub);
    c = blend(c, [24, 16, 14], black);
    c = blend(c, blend([128, 30, 22], [156, 44, 30], grime(u, v)), red);
    // A gilt line inlaid round the panel, worn to the bole in places.
    const line = bump(edge - 0.06, 0.004);
    c = blend(c, [184, 146, 74], line * smooth(0.35, 0.5, wear(u * 2, v)) * 0.9);
    // Crazing: dark hairlines through the red.
    c = blend(c, [30, 14, 10], crack * red * 0.7);
    c = blend(c, [40, 30, 24], clamp((grime(u, v) - 0.55) * 2) * 0.3);
    c = blend(c, [180, 120, 100], scratches[i] * red * 0.35);
    const z = 0.5 + red * 0.08 + black * 0.04 - crack * 0.12 + line * 0.05 - scratches[i] * 0.05;
    return { c, z, rough: clamp(0.38 + (1 - red) * 0.25 + crack * 0.2 + scratches[i] * 0.2) };
  };
});

await weave("vp_velvet", 512, 512, 1.6, async () => {
  const nap = fbm(3601, 8, 8, 5);
  const crush = fbm(3602, 3, 3, 4);
  const fibres = strokes(3603, 512, 512, 400, { length: 0.03, width: 0.4, turn: Math.PI * 2 });
  return (u, v, i) => {
    const n = nap(u, v);
    const cr = crush(u, v);
    // Velvet reads light where the nap lies over and dark where it stands.
    const lie = clamp((cr - 0.35) * 1.8);
    let c = blend([70, 12, 16], [132, 34, 38], lie * 0.8 + n * 0.25);
    // Rubbed bald to the cotton ground in a few spots.
    const bald = smooth(0.7, 0.82, cr);
    c = blend(c, [108, 74, 66], bald * 0.4);
    c = blend(c, [150, 60, 60], fibres[i] * 0.2);
    return { c, z: 0.5 + n * 0.25 - bald * 0.15 + fibres[i] * 0.05, rough: 0.92 - lie * 0.1 };
  };
});

await weave("vp_thread", 256, 512, 2.8, async () => {
  const slub = noise(3701, 4, 220);
  const loose = strokes(3702, 256, 512, 6, { length: 0.4, width: 0.5, about: 0.05, turn: 0.2 });
  return (u, v, i) => {
    // The turns run round the spool (along u), stacked down v.
    const turn = frac(v * 220 + u * 0.6);
    const round = Math.sin(turn * Math.PI);
    const s = slub(u, v);
    let c = blend([150, 146, 140], [236, 232, 226], round * 0.7 + s * 0.3);
    c = blend(c, [250, 248, 244], loose[i] * 0.5);
    return { c, z: 0.3 + round * 0.5 + loose[i] * 0.2, rough: 0.7 - round * 0.15 };
  };
});

/* ---------------------------------------------------------------------------- the moto shop */

await weave("vp_paint", 512, 512, 1.4, async () => {
  const peel = noise(3801, 90, 90);
  const swirl = strokes(3802, 512, 512, 90, {
    length: 0.25,
    width: 0.5,
    turn: Math.PI * 2,
    bend: 2.5,
  });
  const scratches = strokes(3803, 512, 512, 30, { length: 0.08, width: 0.6, turn: Math.PI * 2 });
  const chips = specks(3804, 22, 22, 0.035, 0.22);
  const dust = fbm(3805, 4, 4, 5);
  const fade = fbm(3806, 3, 3, 4);
  return (u, v, i) => {
    const chip = chips(u, v);
    const d = clamp((dust(u, v) - 0.5) * 1.8);
    // Near-white paint, sun-faded in patches, so a tint gives the panel its colour.
    let c = blend([214, 212, 208], [236, 234, 230], fade(u, v));
    c = blend(c, [246, 246, 244], swirl[i] * 0.18);
    // A chip: the grey primer, then the steel at its heart.
    c = blend(c, [150, 148, 142], smooth(0.0, 0.3, chip) * 0.8);
    c = blend(c, [96, 90, 82], smooth(0.75, 0.95, chip) * 0.8);
    c = blend(c, [150, 146, 140], scratches[i] * 0.5);
    c = blend(c, [178, 168, 150], d * 0.35);
    const z = 0.5 + (peel(u, v) - 0.5) * 0.05 - chip * 0.25 - scratches[i] * 0.08;
    return {
      c,
      z,
      rough: clamp(0.18 + swirl[i] * 0.1 + chip * 0.5 + scratches[i] * 0.3 + d * 0.4),
    };
  };
});

await weave("vp_chrome", 512, 512, 1.2, async () => {
  const brush = strokes(3901, 512, 512, 260, { length: 0.3, width: 0.35, about: 0, turn: 0.08 });
  const scratches = strokes(3902, 512, 512, 40, { length: 0.07, width: 0.5, turn: Math.PI * 2 });
  const spots = specks(3903, 20, 20, 0.35, 0.45);
  const pits = specks(3904, 60, 60, 0.04, 0.22);
  const haze = fbm(3905, 4, 4, 5);
  return (u, v, i) => {
    const pit = pits(u, v);
    const h = clamp((haze(u, v) - 0.45) * 1.6);
    let c = blend([214, 218, 222], [236, 238, 240], brush[i]);
    // Dried water: rings of lime on the plating.
    c = blend(c, [196, 194, 186], spots(u, v) * 0.35);
    c = blend(c, [178, 180, 182], h * 0.3);
    // Pinholes in the plating, rust bled round them.
    c = blend(c, [120, 72, 40], smooth(0.1, 0.5, pit) * 0.9);
    c = blend(c, [250, 250, 250], scratches[i] * 0.3);
    const z = 0.5 - pit * 0.3 - scratches[i] * 0.05 + brush[i] * 0.02;
    return {
      c,
      z,
      rough: clamp(0.08 + h * 0.18 + spots(u, v) * 0.2 + pit * 0.7 + scratches[i] * 0.2),
    };
  };
});

await weave("vp_china", 1024, 512, 1.6, async () => {
  const craze = cells(4301, 60, 30);
  const crazeFine = cells(4302, 140, 70);
  const wobble = fbm(4303, 12, 6, 3);
  const pool = fbm(4304, 6, 3, 4);
  const stain = fbm(4305, 8, 3, 4);
  const iron = specks(4306, 90, 45, 0.12, 0.25);
  const chips = specks(4307, 30, 15, 0.05, 0.3);
  return (u, v) => {
    // The glaze: a cool white, bluish where it pools, ivory where it ran thin.
    const p = pool(u, v);
    let c = blend([228, 226, 216], [214, 222, 226], clamp((p - 0.5) * 1.6));
    // Hand-painted cobalt: a double band under the shoulder, a single above the foot, and a
    // lotus scroll between, every stroke a little different.
    const w = (wobble(u, v) - 0.5) * 0.012;
    const line = (at, width) => smooth(width, width * 0.4, Math.abs(v - at + w));
    const bands = Math.max(
      line(0.1, 0.012),
      line(0.135, 0.006),
      line(0.86, 0.014),
      line(0.89, 0.005),
    );
    const t = u * Math.PI * 2 * 6;
    const vine = 0.48 + Math.sin(t) * 0.12;
    const stem = smooth(0.012, 0.005, Math.abs(v - vine + w));
    // A six-petalled flower at each crest and trough of the vine, a leaf either side of it on
    // the stem. Round the pot u is ~2.7 times as long as v is tall.
    const slot = Math.floor(u * 12 + 0.25);
    const du = ((frac(u * 12 + 0.25) - 0.5) / 12) * 2.7;
    const dv = v - (0.48 + (slot % 2 ? -0.12 : 0.12));
    const r = Math.hypot(du, dv);
    const ang = Math.atan2(dv, du);
    const petal = Math.abs(Math.cos(ang * 3));
    const flower = smooth(0.048, 0.04, r / (0.45 + 0.55 * petal)) * (0.7 + 0.3 * petal);
    const heart = smooth(0.012, 0.008, r);
    const leafAt = (side) => {
      const lu = du - side * 0.075;
      const lv = v - (0.48 + Math.sin((u + (side * 0.075) / 2.7 / 1) * Math.PI * 2 * 6) * 0.12);
      return smooth(1.0, 0.8, Math.hypot(lu / 0.03, lv / 0.012));
    };
    const leaf = Math.max(leafAt(-1), leafAt(1)) * 0.8;
    const ink = clamp(bands + stem + flower * (1 - heart * 0.6) + leaf);
    const cobalt = blend([34, 58, 128], [70, 100, 168], wobble(u * 3, v * 3));
    c = blend(c, cobalt, ink * 0.9);
    // Crazing: hairlines the tea has got into.
    const [a1, b1] = craze(u, v);
    const [a2, b2] = crazeFine(u, v);
    const crack = Math.max(smooth(0.03, 0.0, b1 - a1), smooth(0.04, 0.0, b2 - a2) * 0.6);
    const tea = clamp((stain(u, v) - 0.4) * 1.5) * (smooth(0.35, 0.0, v) * 0.8 + 0.2);
    c = blend(c, [150, 112, 70], crack * (0.25 + tea * 0.6));
    c = blend(c, [188, 160, 118], tea * 0.25 * smooth(0.25, 0.0, v));
    c = blend(c, [96, 82, 70], iron(u, v) * 0.6);
    // The foot ring, wiped clean of glaze: the bare biscuit body.
    const foot = smooth(0.955, 0.97, v);
    c = blend(c, [196, 182, 160], foot);
    const chip = chips(u, v) * smooth(0.06, 0.0, v);
    c = blend(c, [204, 196, 182], chip);
    const z = 0.5 + ink * 0.03 - crack * 0.04 - chip * 0.3 - foot * 0.05;
    return { c, z, rough: clamp(0.08 + crack * 0.2 + foot * 0.7 + chip * 0.6 + tea * 0.1) };
  };
});

/* ------------------------------------------------------------------------------ the bucket */

await weave("vp_stave", 512, 512, 2.6, async () => {
  const wood = await scan("weathered_planks", 512, 512);
  const grain = fbm(4401, 60, 3, 4);
  const tone = noise(4402, 8, 1);
  const wet = fbm(4403, 4, 4, 5);
  const knots = specks(4404, 8, 8, 0.06, 0.2);
  const scratches = strokes(4405, 512, 512, 30, {
    length: 0.1,
    width: 0.6,
    about: Math.PI / 2,
    turn: 0.4,
  });
  return (u, v, i) => {
    const staves = 8;
    const k = Math.floor(u * staves);
    const x = frac(u * staves);
    const joint = smooth(0.04, 0.0, Math.min(x, 1 - x));
    const g = grain(u + k * 0.37, v);
    const shade = 0.85 + tone(k / staves + 0.02, 0.5) * 0.3;
    let c = blend([92, 70, 48], [150, 118, 82], clamp(g * 0.6 + wood[i] * 0.25 + 0.2)).map(
      (q) => q * shade,
    );
    c = blend(c, [64, 44, 28], knots(u, v) * 0.7);
    // Water-dark at the foot and up the joints, grey where it dried in the sun at the top.
    const damp = clamp(smooth(0.5, 1.0, v) * 0.7 + (wet(u, v) - 0.5) * 0.6 + joint * 0.3);
    c = blend(c, [52, 40, 30], damp * 0.55);
    c = blend(c, [140, 132, 120], smooth(0.25, 0.0, v) * 0.3);
    c = blend(c, [30, 22, 16], joint * 0.8);
    c = blend(c, [176, 150, 116], scratches[i] * 0.3);
    const round = Math.sin(x * Math.PI);
    const z = 0.3 + round * 0.25 + (g - 0.5) * 0.15 - joint * 0.4 - scratches[i] * 0.1;
    return { c, z, rough: clamp(0.82 - damp * 0.25) };
  };
});

/* ------------------------------------------------------------------- the moto shop's drums */

/** Where the drum's profile puts each part, in v (ShopPropsPass.ts lays it out the same). */
const DRUM = {
  lid: 0.19,
  side: [0.215, 0.795],
  under: 0.82,
  hoops: [0.4025, 0.6075],
  ribs: [0.261, 0.749],
};

async function drumPaint(paint, seed) {
  const W = 1024;
  const H = 1024;
  const rust = await swatch(`${MAT}/rust_coarse_01/rust_coarse_01_BC.jpg`, W, H);
  const rustHeight = await scan("rust_coarse_01", W, H);
  const peel = fbm(seed, 96, 96, 2);
  const fade = fbm(seed + 1, 5, 5, 4);
  const dents = fbm(seed + 2, 3, 4, 3);
  const chips = specks(seed + 3, 80, 80, 0.045, 0.32);
  const flakes = specks(seed + 4, 22, 22, 0.1, 0.24);
  const mottle = fbm(seed + 11, 14, 14, 5);
  const ragged = fbm(seed + 5, 120, 120, 3);
  const dust = fbm(seed + 6, 24, 24, 4);
  const grime = fbm(seed + 7, 10, 10, 4);
  const runs = strokes(seed + 8, W, H, 260, {
    length: 0.18,
    width: 1.5,
    about: Math.PI / 2,
    turn: 0.1,
    bend: 0.08,
  });
  const oil = strokes(seed + 9, W, H, 40, {
    length: 0.32,
    width: 2.6,
    about: Math.PI / 2,
    turn: 0.06,
    bend: 0.08,
  });
  const scuffs = strokes(seed + 10, W, H, 220, { length: 0.05, width: 0.5, about: 0, turn: 0.3 });
  const steel = [128, 126, 122];
  const primer = [104, 100, 92];
  const faded = paint.map((q) => q * 0.55 + 92);
  return (u, v, i) => {
    const lid = v < DRUM.lid;
    const side = v >= DRUM.side[0] && v < DRUM.side[1];
    const under = v >= DRUM.under;
    const chime = !lid && !side && !under;
    const rusty = [rust[i * 3], rust[i * 3 + 1], rust[i * 3 + 2]];
    // The lid is laid out in rings: its weather is looked up flat across it, or it swirls.
    const out = v / DRUM.lid;
    const [x, y] = lid
      ? [0.5 + out * 0.5 * Math.cos(u * Math.PI * 2), 0.5 + out * 0.5 * Math.sin(u * Math.PI * 2)]
      : [u, v];
    const g = grime(x, y);
    const edge = ragged(x, y) - 0.5;

    // The paint, never one flat colour: weathered in patches, bleached high up and on the lid.
    let c = paint.map((q) => q * (0.86 + (fade(x, y) - 0.5) * 0.4 + (mottle(x, y) - 0.5) * 0.18));
    // Years of handling and exhaust: a film of dirt over all of it.
    c = blend(c, [70, 60, 50], 0.12 + g * 0.12);
    const bleach = lid ? 0.4 : side ? smooth(0.55, DRUM.side[0], v) * 0.3 : 0;
    c = blend(c, faded, bleach * (0.4 + fade(x + 0.37, y) * 0.8));
    let z = 0.5 + (peel(x, y) - 0.5) * 0.06;
    let rough = 0.44 + (peel(x, y) - 0.5) * 0.12;
    // Knocks in the side.
    if (side) z -= smooth(0.6, 0.78, dents(u, v)) * 0.25;

    // Rubbed to bare steel: the chimes all round, the crowns of the hoops and ribs, scuffs by them.
    let wear = 0;
    if (chime) wear = clamp(0.72 + edge * 1.1 + (g - 0.5) * 0.6);
    if (side) {
      const hoop = Math.min(...DRUM.hoops.map((h) => Math.abs(v - h)));
      const rib = Math.min(...DRUM.ribs.map((h) => Math.abs(v - h)));
      wear = Math.max(
        smooth(0.008, 0.001, hoop + edge * 0.007) * (0.35 + scuffs[i] * 0.9),
        smooth(0.006, 0.001, rib + edge * 0.006) * 0.45,
        scuffs[i] * 0.35 * smooth(0.06, 0.0, hoop),
      );
    }
    // Chipped to the primer, and the primer to rust.
    const chip = side || lid ? clamp(chips(x, y) + flakes(x, y) * 0.8) : 0;
    const bare = blend(steel, rusty, clamp(0.3 + (g - 0.5) * 1.4));
    c = blend(c, primer, smooth(0.1, 0.35, chip));
    c = blend(c, rusty, smooth(0.45, 0.8, chip));
    c = blend(c, bare, wear);
    z -= smooth(0.1, 0.4, chip) * 0.1;
    z += rustHeight[i] * 0.08 * Math.max(smooth(0.45, 0.8, chip), wear * 0.5);
    rough = mix(rough, 0.82, smooth(0.45, 0.8, chip));
    rough = mix(rough, 0.36, wear * (1 - clamp(0.3 + (g - 0.5) * 1.4)) * 0.7);

    if (side) {
      // Rust run down from the top chime and each hoop.
      const from = [DRUM.side[0], DRUM.hoops[0] + 0.012, DRUM.hoops[1] + 0.012];
      const below = Math.max(...from.map((s) => (v > s ? smooth(0.2, 0.0, v - s) : 0)));
      const run = runs[i] * below;
      c = blend(c, [104, 46, 20], clamp(run * 1.1));
      rough = mix(rough, 0.72, run * 0.6);
      // Oil spilt down the side it is poured from, glossy and near black.
      const spill = oil[i] * bump(u - 0.62, 0.09) * smooth(0.78, DRUM.side[0], v);
      c = blend(c, [24, 17, 10], spill * 0.85);
      rough = mix(rough, 0.12, spill);
      // Mud and grime splashed up from the floor.
      const foot = smooth(0.6, DRUM.side[1], v) * (0.45 + g * 0.7);
      c = blend(c, [62, 50, 38], foot * 0.55);
      rough = mix(rough, 0.86, foot * 0.5);
      // The welded seam down one side.
      const seam = bump(Math.min(u, 1 - u), 0.0018);
      c = blend(c, [70, 64, 58], seam * 0.35);
      z += seam * 0.3;
    }
    if (lid) {
      // Rain stands in the dish of the lid: a rust ring inside the chime, then dust over all.
      const puddle = smooth(0.74, 0.97, out + edge * 0.08) * (0.5 + g * 0.8);
      c = blend(c, rusty, clamp(puddle) * 0.75);
      rough = mix(rough, 0.8, clamp(puddle));
      const settled = clamp(0.3 + (dust(x, y) - 0.5) * 1.1);
      c = blend(c, [140, 128, 112], settled * 0.4);
      rough = mix(rough, 0.86, settled * 0.6);
    }
    if (under) {
      c = blend(rusty, [42, 36, 30], 0.45);
      rough = 0.86;
    }
    return { c, z, rough: clamp(rough) };
  };
}

await weave("vp_drum_red", 1024, 1024, 2.0, () => drumPaint([140, 34, 26], 4601));
await weave("vp_drum_blue", 1024, 1024, 2.0, () => drumPaint([38, 66, 112], 4701));
