#!/usr/bin/env node
/**
 * Studio interior detail PBR texture pass (`src/episodes/ep1/prologue/StudioDetailPass.ts`
 * and `StudioKhmerProps.ts` / `StudioDetails.ts`).
 *
 * Generates realistic weathered 1932–1990s Phnom Penh interior PBR sets (`_bc`, `_n`, `_r`)
 * into `public/assets/ep1/village-brands/` using `tools/texture-loom.mjs`.
 *
 * Run: node tools/build-studio-detail-textures.mjs [set…]
 */
import {
  blend,
  bump,
  cells,
  clamp,
  fbm,
  frac,
  lum,
  MAT,
  smooth,
  specks,
  strokes,
  swatch,
  weave,
} from "./texture-loom.mjs";

/* 1. Aged dark forest-olive pebbled calfskin leather writing desk blotter with ink blots & wear */
await weave("st_blotter", 512, 512, 1.9, async () => {
  const leather = await swatch(`${MAT}/brown_leather/brown_leather_BC.jpg`, 512, 512);
  const grain = cells(4101, 76, 76);
  const wear = fbm(4102, 4, 4, 4);
  const damp = fbm(4103, 9, 9, 4);
  const nibScratches = strokes(4104, 512, 512, 140, {
    length: 0.14,
    width: 0.8,
    turn: Math.PI,
    bend: 0.35,
  });
  const blot1 = fbm(4105, 8, 8, 3);
  return (u, v, i) => {
    const [d1, d2] = grain(u, v);
    const pore = smooth(0.02, 0.2, d2 - d1);
    const scanL = (lum([leather[i * 3], leather[i * 3 + 1], leather[i * 3 + 2]]) - 96) / 128;
    const w = wear(u, v);
    const centerWear = Math.exp(-(((u - 0.5) * 2.1) ** 2 + ((v - 0.52) * 2.2) ** 2));
    // Deep forest-olive writing baize/leather, subtly lighter/warmer where Sora's wrists rest.
    let c = blend([26, 40, 29], [44, 58, 41], w * 0.65 + centerWear * 0.35);
    c = c.map((n) => n * (0.86 + pore * 0.22 + scanL * 0.18));
    // Faint dark indigo-black fountain-pen ink rings & accidental smudges near the right side.
    const r1 = Math.hypot(u - 0.68, v - 0.36) + (blot1(u, v) - 0.5) * 0.045;
    const inkRing = smooth(0.055, 0.015, r1) * 0.52;
    const r2 = Math.hypot(u - 0.31, v - 0.64) + (damp(u, v) - 0.5) * 0.035;
    const inkSmudge = smooth(0.042, 0.01, r2) * 0.44;
    c = blend(c, [14, 16, 24], clamp(inkRing + inkSmudge));
    // Pen-nib scratches catching warm lamp light.
    c = blend(c, [66, 74, 56], nibScratches[i] * 0.35);
    return {
      c,
      z: pore * 0.85 + scanL * 0.5 - nibScratches[i] * 0.75,
      rough: clamp(0.84 - centerWear * 0.22 + (1 - pore) * 0.1 - inkRing * 0.1, 0.48, 0.96),
    };
  };
});

/* 2. Authentic 1930s Phnom Penh woven crimson/ochre Indochine-Khmer hallway runner rug */
await weave("st_runner_rug", 512, 1024, 2.3, async () => {
  const yarn = fbm(4201, 48, 96, 4);
  const fade = fbm(4202, 4, 8, 4);
  const dirt = fbm(4203, 10, 20, 4);
  return (u, v) => {
    // Knotted wool warp & weft pile weave
    const warp = Math.sin(u * Math.PI * 2 * 160);
    const weft = Math.sin(v * Math.PI * 2 * 240);
    const knot = 0.5 + 0.5 * warp * weft;
    const slub = yarn(u, v);
    const dEdge = Math.min(u, 1 - u);
    const vEnd = Math.min(v, 1 - v);

    // Traditional Indochine/Khmer border stripes + diamond ikat medallion core
    let col = [108, 34, 26]; // deep madder-crimson ground
    const inOuterBorder = dEdge < 0.08 || vEnd < 0.045;
    const inGuardLine =
      (dEdge >= 0.08 && dEdge < 0.105) ||
      (dEdge >= 0.155 && dEdge < 0.175) ||
      (vEnd >= 0.045 && vEnd < 0.062) ||
      (vEnd >= 0.092 && vEnd < 0.106);
    const inMotifBand = !inOuterBorder && !inGuardLine && (dEdge < 0.155 || vEnd < 0.092);

    if (inOuterBorder) {
      col = [42, 24, 22]; // deep charcoal-aubergine selvedge
    } else if (inGuardLine) {
      col = [166, 128, 72]; // faded gold-ochre guard stripe
    } else if (inMotifBand) {
      // Repeating woven diamond border motif
      const bu = frac(u * 20);
      const bv = frac(v * 40);
      const dia = Math.abs(bu - 0.5) + Math.abs(bv - 0.5);
      col = dia < 0.34 ? [174, 138, 84] : [36, 42, 48];
    } else {
      // Center field: subtle repeating Khmer kbach diamond medallions along the runner
      const cu = (u - 0.5) / 0.32;
      const cv = (frac(v * 4.0) - 0.5) * 2.0;
      const m = Math.abs(cu) * 0.9 + Math.abs(cv) * 0.9;
      if (m < 0.52 && m > 0.42) col = [168, 132, 78];
      else if (m <= 0.42 && m > 0.2) col = [48, 36, 34];
      else if (m <= 0.2) col = [156, 108, 56];
      else if (Math.abs(cu) < 0.85 && Math.abs(frac(v * 16) - 0.5) < 0.08 && Math.abs(cu) > 0.62) {
        col = [142, 92, 52];
      }
    }

    // Foot-traffic wear down the center and rain-damp darkening
    const treadWear = Math.exp(-(((u - 0.5) * 2.8) ** 2)) * (0.45 + 0.55 * fade(u, v));
    col = blend(col, [122, 102, 82], treadWear * 0.28);
    col = blend(col, [46, 36, 28], smooth(0.54, 0.84, dirt(u, v)) * 0.38);
    const texMod = 0.8 + knot * 0.26 + (slub - 0.5) * 0.22;
    col = col.map((n) => clamp(n * texMod, 10, 235));

    return {
      c: col,
      z: knot * 1.15 + slub * 0.75 - treadWear * 0.35,
      rough: clamp(0.92 + (1 - knot) * 0.06 - treadWear * 0.05, 0.82, 0.99),
    };
  };
});

/* 3. Aged tropical colonial sage-green dado wall paint over plaster */
await weave("st_dado_paint", 512, 512, 1.4, async () => {
  const plaster = await swatch(`${MAT}/painted_plaster_wall/painted_plaster_wall_BC.jpg`, 512, 512);
  const brush = fbm(4301, 44, 6, 4);
  const stain = fbm(4302, 5, 5, 4);
  const pits = specks(4303, 72, 72, 0.28, 0.34);
  const scuff = strokes(4304, 512, 512, 48, { length: 0.2, width: 1.4, turn: 0.4, about: 0.1 });
  return (u, v, i) => {
    const pL = (lum([plaster[i * 3], plaster[i * 3 + 1], plaster[i * 3 + 2]]) - 135) / 128;
    const b = brush(u, v);
    const s = stain(u, v);
    const pit = pits(u, v);
    // Warm tropical grey-sage oil dado paint (never flat plastic mint!)
    let c = blend([78, 92, 74], [108, 118, 98], s * 0.7 + b * 0.3);
    c = c.map((n) => n * (0.88 + pL * 0.24 + (b - 0.5) * 0.1));
    // Subtle weathered plaster dimples & chair-rail scuffs (organic, never periodic bright dots)
    c = blend(c, [118, 116, 100], pit * 0.14 + scuff[i] * 0.2);
    // Damp darkening toward floor edge
    const dampFoot = smooth(0.76, 0.98, v + (s - 0.5) * 0.12);
    c = blend(c, [54, 62, 50], dampFoot * 0.38);
    return {
      c,
      z: pL * 1.2 + b * 0.45 - pit * 1.1 - scuff[i] * 0.35,
      rough: clamp(0.78 + pit * 0.14 - scuff[i] * 0.12 + dampFoot * 0.08, 0.62, 0.96),
    };
  };
});

/* 4. Vintage 1932 molded phenolic Bakelite / ebonite (wall phone, switches, pen barrels) */
await weave("st_ebonite", 256, 256, 1.1, async () => {
  const swirl = fbm(4401, 8, 8, 4);
  const micro = fbm(4402, 48, 48, 3);
  const scratches = strokes(4403, 256, 256, 85, { length: 0.18, width: 0.7, turn: Math.PI });
  return (u, v, i) => {
    const sw = swirl(u + micro(u, v) * 0.06, v);
    let c = blend([18, 15, 14], [38, 30, 25], sw * 0.8);
    c = blend(c, [54, 46, 40], scratches[i] * 0.45);
    return {
      c,
      z: (micro(u, v) - 0.5) * 0.45 - scratches[i] * 0.65,
      rough: clamp(0.24 + (1 - sw) * 0.12 + scratches[i] * 0.32, 0.16, 0.62),
    };
  };
});

/* 5. Hand-worn ivory bar soap with subtle wet-dry hairline crazing */
await weave("st_soap_ivory", 256, 256, 1.2, async () => {
  const marble = fbm(4501, 6, 10, 4);
  const fine = fbm(4502, 32, 32, 3);
  const cracks = strokes(4503, 256, 256, 36, { length: 0.24, width: 0.65, turn: 0.5, about: 0.0 });
  return (u, v, i) => {
    const m = marble(u, v);
    let c = blend([196, 184, 158], [222, 214, 194], m);
    c = c.map((n) => n * (0.95 + (fine(u, v) - 0.5) * 0.08));
    c = blend(c, [144, 132, 108], cracks[i] * 0.48);
    return {
      c,
      z: m * 0.35 + (fine(u, v) - 0.5) * 0.25 - cracks[i] * 0.9,
      rough: clamp(0.42 + cracks[i] * 0.36 + (1 - m) * 0.1, 0.32, 0.85),
    };
  };
});

/* 6. Vintage 1960s–80s Cambodian/Chinese lacquered tinplate vacuum thermos flask */
await weave("st_thermos_red", 512, 512, 1.4, async () => {
  const metal = await swatch(`${MAT}/metal_plate/metal_plate_BC.jpg`, 512, 512);
  const wear = fbm(4601, 8, 8, 4);
  const chips = specks(4602, 48, 48, 0.2, 0.32);
  const scratches = strokes(4603, 512, 512, 90, { length: 0.16, width: 0.8, turn: Math.PI });
  return (u, v, i) => {
    const mL = (lum([metal[i * 3], metal[i * 3 + 1], metal[i * 3 + 2]]) - 120) / 128;
    const w = wear(u, v);
    // Rich aged oxblood-crimson baked enamel tinplate (clearly red lacquer even in dim kitchen light)
    let c = blend([132, 36, 28], [174, 52, 38], w * 0.75 + 0.15);
    // Classic vintage horizontal gold pinstripe bands near top & bottom
    const stripe =
      bump(v - 0.12, 0.012) +
      bump(v - 0.155, 0.006) +
      bump(v - 0.845, 0.006) +
      bump(v - 0.88, 0.012);
    // Vintage gold floral/bamboo medallion motif around the middle belt
    const fx = (frac(u * 2.0) - 0.5) * 2.0;
    const fy = (v - 0.5) * 2.8;
    const rad = Math.hypot(fx, fy);
    const ang = Math.atan2(fy, fx);
    const petals = Math.cos(ang * 6) * 0.14 + 0.32;
    const flowerOutline = bump(rad - petals, 0.032) * smooth(0.55, 0.35, rad);
    const flowerCore = smooth(0.11, 0.05, rad);
    const leafStem =
      bump(fx - Math.sin(fy * 4.5) * 0.18, 0.022) * smooth(0.85, 0.25, Math.abs(fy)) * 0.7;
    const goldMask = clamp(stripe * 0.85 + (flowerOutline + flowerCore * 0.7 + leafStem) * 0.65);

    c = blend(c, [184, 146, 72], goldMask * 0.82);
    c = c.map((n) => n * (0.9 + mL * 0.16));
    // Hairline scratches & small tinplate edge chips
    const chip = chips(u, v) * smooth(0.52, 0.74, w);
    c = blend(c, [148, 144, 134], clamp(chip * 0.7 + scratches[i] * 0.35));
    return {
      c,
      z: mL * 0.4 + goldMask * 0.45 - chip * 1.1 - scratches[i] * 0.7,
      rough: clamp(0.28 + (1 - w) * 0.14 + chip * 0.28 + scratches[i] * 0.2, 0.2, 0.75),
    };
  };
});

/* 7. Hand-blown emerald cased banker's lamp glass with subtle optical ripple */
await weave("st_green_glass", 256, 256, 0.9, async () => {
  const ripple = fbm(4701, 5, 9, 3);
  const dust = fbm(4702, 16, 16, 3);
  return (u, v) => {
    const r = ripple(u, v);
    const edgeShade = smooth(0.0, 0.18, v) * smooth(1.0, 0.82, v);
    let c = blend([10, 56, 26], [24, 108, 48], 0.35 + r * 0.45 + edgeShade * 0.2);
    c = blend(c, [58, 72, 54], smooth(0.68, 0.9, dust(u, v)) * 0.22);
    return {
      c,
      z: r * 0.65,
      rough: clamp(0.11 + smooth(0.66, 0.9, dust(u, v)) * 0.24, 0.08, 0.42),
    };
  };
});

/* 8. Tropical bathroom oxidized bronze / copper verdigris patina */
await weave("st_verdigris", 256, 256, 1.8, async () => {
  const rust = await swatch(`${MAT}/rust_coarse_01/rust_coarse_01_BC.jpg`, 256, 256);
  const crust = fbm(4801, 12, 12, 4);
  const specks1 = specks(4802, 52, 52, 0.35, 0.4);
  return (u, v, i) => {
    const rL = (lum([rust[i * 3], rust[i * 3 + 1], rust[i * 3 + 2]]) - 105) / 128;
    const ox = smooth(0.38, 0.72, crust(u, v) + specks1(u, v) * 0.35);
    let c = blend([78, 56, 34], [54, 108, 86], ox);
    c = blend(c, [96, 148, 124], smooth(0.72, 0.92, crust(u, v)) * 0.55);
    c = c.map((n) => clamp(n * (0.86 + rL * 0.28), 12, 220));
    return {
      c,
      z: rL * 0.9 + ox * 1.15,
      rough: clamp(0.42 + ox * 0.46, 0.32, 0.94),
    };
  };
});
