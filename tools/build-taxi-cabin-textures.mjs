#!/usr/bin/env node
/**
 * 1933 Citroën Rosalie taxi cabin interior PBR texture pass
 * (`src/episodes/ep1/travel/TaxiCabinDetailPass.ts`).
 *
 * Generates authentic period automotive interior PBR maps (`_bc`, `_n`, `_r`)
 * into `public/assets/ep1/village-brands/` using `tools/texture-loom.mjs`.
 *
 * Run: node tools/build-taxi-cabin-textures.mjs [set…]
 */
import {
  blend,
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

/* 1. 1933 Citroën baked black crinkle/wrinkle cast-iron dashboard & radio enamel */
await weave("tc_wrinkle_enamel", 512, 512, 2.2, async () => {
  const metal = await swatch(`${MAT}/metal_plate_02/metal_plate_02_BC.jpg`, 512, 512);
  const crinkle = fbm(5101, 56, 56, 4);
  const ridges = cells(5102, 92, 92);
  const oilWear = fbm(5103, 5, 5, 4);
  const edgeRub = strokes(5104, 512, 512, 70, { length: 0.16, width: 1.0, turn: Math.PI });
  return (u, v, i) => {
    const [d1, d2] = ridges(u, v);
    const wr = smooth(0.02, 0.24, d2 - d1) * 0.65 + crinkle(u, v) * 0.35;
    const mL = (lum([metal[i * 3], metal[i * 3 + 1], metal[i * 3 + 2]]) - 120) / 128;
    const worn = smooth(0.55, 0.85, oilWear(u, v));
    // Rich charcoal-black baked enamel with subtle metallic rub on high spots
    let c = blend([24, 24, 26], [46, 46, 48], wr * 0.72 + mL * 0.18);
    c = blend(c, [84, 82, 76], edgeRub[i] * 0.42);
    return {
      c,
      z: wr * 1.45 + mL * 0.35 - edgeRub[i] * 0.6,
      rough: clamp(0.68 - worn * 0.22 - edgeRub[i] * 0.28 + (1 - wr) * 0.12, 0.28, 0.88),
    };
  };
});

/* 2. Aged dark brown-black molded phenolic Bakelite (steering wheel, knobs, gear lever) */
await weave("tc_bakelite", 512, 512, 1.0, async () => {
  const swirl = fbm(5201, 6, 6, 4);
  const micro = fbm(5202, 36, 36, 3);
  const handPolish = fbm(5203, 3, 3, 3);
  const crazing = strokes(5204, 512, 512, 65, { length: 0.14, width: 1.8, turn: Math.PI });
  return (u, v, i) => {
    const sw = swirl(u + micro(u, v) * 0.04, v);
    const pol = smooth(0.35, 0.75, handPolish(u, v));
    let c = blend([16, 13, 12], [38, 29, 23], sw * 0.75 + pol * 0.2);
    c = blend(c, [46, 38, 32], crazing[i] * 0.16);
    return {
      c,
      z: (micro(u, v) - 0.5) * 0.2 + sw * 0.24 - crazing[i] * 0.18,
      rough: clamp(0.4 - pol * 0.16 + crazing[i] * 0.16, 0.2, 0.64),
    };
  };
});

/* 3. Ribbed monsoon automotive rubber floor mat & pedal pad with red laterite mud dust */
await weave("tc_rubber_mat", 512, 512, 2.8, async () => {
  const mud = await swatch(`${MAT}/red_dirt_mud_01/red_dirt_mud_01_BC.jpg`, 512, 512);
  const grime = fbm(5301, 7, 7, 4);
  const rubberGrain = fbm(5302, 72, 72, 3);
  const scuffs = strokes(5303, 512, 512, 85, { length: 0.18, width: 1.5, turn: 0.6, about: 0.2 });
  return (u, v, i) => {
    // Classic 1930s parallel molded rubber tread ribs
    const ribPhase = frac(u * 26);
    const rib = smooth(0.14, 0.26, ribPhase) * smooth(0.86, 0.74, ribPhase);
    const crossKnurl = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 52) * rib;
    const g = grime(u, v);
    const rg = rubberGrain(u, v);
    const grooveDirt = (1 - rib) * smooth(0.32, 0.74, g);
    let c = blend([20, 20, 21], [38, 38, 39], rib * 0.65 + rg * 0.35);
    const mudCol = [mud[i * 3] * 0.72, mud[i * 3 + 1] * 0.64, mud[i * 3 + 2] * 0.58];
    c = blend(c, mudCol, grooveDirt * 0.78);
    c = blend(c, [58, 54, 48], scuffs[i] * rib * 0.36);
    return {
      c,
      z: rib * 2.1 + crossKnurl * 0.3 + (rg - 0.5) * 0.35 - scuffs[i] * 0.4,
      rough: clamp(0.76 + grooveDirt * 0.18 - scuffs[i] * 0.12, 0.58, 0.96),
    };
  };
});

/* 4. Pebbled dark coachbuilt interior leatherette (pillars, window trim, headliner bows) */
await weave("tc_leatherette", 512, 512, 1.8, async () => {
  const leather = await swatch(`${MAT}/brown_leather/brown_leather_BC.jpg`, 512, 512);
  const pebble = cells(5401, 88, 88);
  const wear = fbm(5402, 5, 5, 4);
  const crease = strokes(5403, 512, 512, 42, { length: 0.28, width: 1.1, turn: Math.PI });
  return (u, v, i) => {
    const [d1, d2] = pebble(u, v);
    const grain = smooth(0.02, 0.22, d2 - d1);
    const lL = (lum([leather[i * 3], leather[i * 3 + 1], leather[i * 3 + 2]]) - 98) / 128;
    const w = wear(u, v);
    let c = blend([26, 25, 24], [46, 44, 41], grain * 0.6 + w * 0.35);
    c = c.map((n) => clamp(n * (0.9 + lL * 0.2), 10, 90));
    c = blend(c, [16, 15, 14], crease[i] * 0.45);
    return {
      c,
      z: grain * 1.15 + lL * 0.45 - crease[i] * 0.85,
      rough: clamp(0.74 - w * 0.16 + (1 - grain) * 0.14, 0.5, 0.92),
    };
  };
});

/* 5. Coarse fibrous grey-brown acoustic firewall felt */
await weave("tc_felt", 512, 512, 2.0, async () => {
  const carpet = await swatch(`${MAT}/dirty_carpet/dirty_carpet_BC.jpg`, 512, 512);
  const fibers = strokes(5501, 512, 512, 320, { length: 0.08, width: 0.9, turn: Math.PI });
  const oil = fbm(5502, 5, 5, 4);
  return (u, v, i) => {
    const cL = (lum([carpet[i * 3], carpet[i * 3 + 1], carpet[i * 3 + 2]]) - 108) / 128;
    let c = blend([44, 39, 34], [68, 60, 52], 0.5 + cL * 0.45);
    c = blend(c, [84, 74, 62], fibers[i] * 0.35);
    c = blend(c, [22, 19, 16], smooth(0.52, 0.82, oil(u, v)) * 0.58);
    return {
      c,
      z: cL * 1.0 + fibers[i] * 0.9,
      rough: clamp(0.92 - smooth(0.6, 0.85, oil(u, v)) * 0.14, 0.76, 0.99),
    };
  };
});

/* 6. Aged 1933 nickel-chrome trim & gauge bezels (soft brushed patina, zero harsh firefly craters) */
await weave("tc_chrome", 512, 512, 0.75, async () => {
  const plate = await swatch(`${MAT}/metal_plate/metal_plate_BC.jpg`, 512, 512);
  const tarnish = fbm(5601, 7, 7, 4);
  const pits = specks(5602, 32, 32, 0.08, 0.45);
  const polish = strokes(5603, 512, 512, 90, { length: 0.24, width: 1.8, turn: 0.3, about: 0.0 });
  return (u, v, i) => {
    const pL = (lum([plate[i * 3], plate[i * 3 + 1], plate[i * 3 + 2]]) - 128) / 128;
    const t = tarnish(u, v);
    const pit = pits(u, v);
    // Warm vintage brushed nickel-silver tone (zero speckled pinholes or specular dots)
    let c = blend([160, 156, 146], [194, 190, 178], 0.55 + pL * 0.18 + (1 - t) * 0.2);
    c = blend(c, [130, 122, 108], smooth(0.56, 0.84, t) * 0.34);
    c = blend(c, [136, 128, 116], pit * 0.12);
    c = blend(c, [206, 202, 192], polish[i] * 0.12);
    return {
      c,
      z: pL * 0.15 + polish[i] * 0.1 - pit * 0.08,
      rough: clamp(0.26 + smooth(0.52, 0.82, t) * 0.22 + pit * 0.1, 0.22, 0.64),
    };
  };
});

/* 7. Finely ribbed & pleated vintage rear privacy shade curtain fabric */
await weave("tc_curtain_silk", 512, 512, 1.5, async () => {
  const linen = await swatch(`${MAT}/rough_linen/rough_linen_BC.jpg`, 512, 512);
  const damp = fbm(5701, 4, 6, 4);
  const weaveF = fbm(5702, 48, 24, 3);
  return (u, v, i) => {
    const lL = (lum([linen[i * 3], linen[i * 3 + 1], linen[i * 3 + 2]]) - 128) / 128;
    const pleat = Math.sin(u * Math.PI * 2 * 18) * 0.5 + 0.5;
    const rib = Math.sin(v * Math.PI * 2 * 120) * 0.5 + 0.5;
    let c = blend([78, 70, 58], [108, 98, 82], pleat * 0.45 + 0.35 + lL * 0.2);
    c = blend(c, [58, 52, 42], smooth(0.55, 0.85, damp(u, v)) * 0.38);
    return {
      c,
      z: pleat * 0.9 + rib * 0.45 + lL * 0.35 + (weaveF(u, v) - 0.5) * 0.2,
      rough: clamp(0.84 + (1 - rib) * 0.08, 0.76, 0.96),
    };
  };
});
