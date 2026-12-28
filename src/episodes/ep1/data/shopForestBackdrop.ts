import { seededRandom } from "@/audio/synth";
import { ROOFS } from "./farmLayout";
import type { Card, Layer, Rect, Species } from "./forestBorder";
import type { ForestPlant } from "./oldForest";

/**
 * Axis-aligned roofs/footprints of all 8 village roadside shops (Babylon space, metres),
 * extracted directly from `farmLayout.ts` (`ROOFS` entries south of `z = 38`).
 */
export const SHOP_FOOTPRINTS: readonly Rect[] = ROOFS.filter((r) => r.minZ > 38);

export interface ShopForestBackdropOptions {
  /** Fraction of midstory/understory kept (`0.55` on Low, `0.85` on Medium, `1.0` on High/Ultra). */
  readonly density?: number;
  readonly seed?: number;
}

export interface ShopForestBackdropLayout {
  readonly plants: ForestPlant[];
  readonly cards: Card[];
}

const WELL_SPOT = { x: -9.5, z: 33.0 };

function insideExpanded(r: Rect, x: number, z: number, pad: number): boolean {
  return x >= r.minX - pad && x <= r.maxX + pad && z >= r.minZ - pad && z <= r.maxZ + pad;
}

/**
 * Returns true if `(x, z)` is clear of every shop interior/veranda, the road carriageway,
 * the south farmstead gate causeway/track, the farmstead south fence line (`z = 40`), and
 * the brick village well apron.
 */
export function isShopForestSpotClear(x: number, z: number, shopPad: number): boolean {
  // Never spawn inside the road carriageway & ditches (`z ≈ 51.8 ± 5.1`)
  if (Math.abs(x) < 33 && z > 46.6 && z < 56.9) return false;
  // Keep the farmstead south gate causeway & cart track completely unobstructed
  if (Math.abs(x) < 4.6 && z < 56.8) return false;
  // Never straddle the farmstead south outer fence line (`z = 40.0`) so fronds don't clip through it
  if (Math.abs(x) < 46.5 && z > 39.2 && z < 40.85) return false;
  // Keep a wide clear breathing room around the brick village well & offering stone
  if (Math.hypot(x - WELL_SPOT.x, z - WELL_SPOT.z) < 5.6) return false;
  // Never intrude into any roadside shop (nor lean fronds through its roof/walls)
  for (const shop of SHOP_FOOTPRINTS) {
    if (insideExpanded(shop, x, z, shopPad)) return false;
  }
  return true;
}

function pickWeighted(mix: readonly (readonly [Species, number])[], roll: number): Species {
  let acc = 0;
  for (const [species, w] of mix) {
    acc += w;
    if (roll <= acc) return species;
  }
  return mix[mix.length - 1][0];
}

function scaleFor(species: Species, r: number): number {
  switch (species) {
    case "broadleaf":
      return 0.88 + r * 0.42;
    case "fig":
      return 0.92 + r * 0.34;
    case "sugarPalm":
      return 0.88 + r * 0.28;
    case "banana":
      return 0.86 + r * 0.38;
    case "pachira":
      return 0.82 + r * 0.32;
    case "shrub":
      return 0.9 + r * 0.55;
    case "fern":
      return 0.9 + r * 0.5;
    default:
      return 0.9 + r * 0.25;
  }
}

/**
 * Generates a dense, endless multi-layered Cambodian rainforest backdrop directly behind ALL
 * roadside shops (south side, north side gaps & backs, and both road ends) plus overlapping
 * horizon far-tree cards extending out to `z = 128 m` so looking between or behind ANY shop
 * never reveals empty fog or flat bare ground.
 */
export function layoutShopForestBackdrop(
  options: ShopForestBackdropOptions = {},
): ShopForestBackdropLayout {
  const density = Math.max(0.45, Math.min(1, options.density ?? 1));
  const rng = seededRandom(options.seed ?? 251109);
  const plants: ForestPlant[] = [];
  const cards: Card[] = [];

  const takenCanopy: [number, number, number][] = [];
  const takenMid: [number, number, number][] = [];

  const tryPlace = (
    species: Species,
    layer: Layer,
    x: number,
    z: number,
    minDist: number,
    shopPad: number,
    near: boolean,
  ): boolean => {
    if (!isShopForestSpotClear(x, z, shopPad)) return false;
    const pool = layer === "canopy" ? takenCanopy : layer === "mid" ? takenMid : null;
    if (pool) {
      for (const [tx, tz, tr] of pool) {
        if (Math.hypot(x - tx, z - tz) < minDist + tr) return false;
      }
      pool.push([x, z, minDist * 0.5]);
    }
    plants.push({
      species,
      layer,
      x,
      z,
      yaw: rng() * Math.PI * 2,
      scale: scaleFor(species, rng()),
      pick: rng(),
      near,
      solid: false,
    });
    return true;
  };

  const CANOPY_MIX: readonly (readonly [Species, number])[] = [
    ["broadleaf", 0.56],
    ["fig", 0.2],
    ["sugarPalm", 0.24],
  ];
  const MID_MIX: readonly (readonly [Species, number])[] = [
    ["banana", 0.62],
    ["pachira", 0.22],
    ["sugarPalm", 0.16],
  ];
  const UNDER_MIX: readonly (readonly [Species, number])[] = [
    ["shrub", 0.55],
    ["fern", 0.45],
  ];

  // --------------------------------------------------------- 1. South-side thick endless forest
  // Right behind the south shops (z = 60..94, x = -64..64): tight overlapping canopy wall
  for (let z = 62.6; z <= 94.0; z += 4.6) {
    const xStep = z < 74 ? 4.4 : 5.4;
    const rowShift = (Math.round(z) % 2) * xStep * 0.5;
    for (let x = -64 + rowShift; x <= 64; x += xStep) {
      const px = x + (rng() - 0.5) * 2.2;
      const pz = z + (rng() - 0.5) * 1.9;
      if (pz > 78 && rng() > Math.max(0.68, density)) continue;
      const species = pickWeighted(CANOPY_MIX, rng());
      tryPlace(species, "canopy", px, pz, 2.2, 2.35, pz < 71);
    }
  }

  // Dense mid-story (bananas, young palms, pachira) immediately visible through every gap between south shops
  for (let z = 59.8; z <= 82.0; z += 3.1) {
    const xStep = z < 69 ? 2.9 : 3.9;
    for (let x = -54; x <= 54; x += xStep) {
      if (rng() > 0.72 * density + 0.18) continue;
      const px = x + (rng() - 0.5) * 1.6;
      const pz = z + (rng() - 0.5) * 1.4;
      const species = pickWeighted(MID_MIX, rng());
      tryPlace(species, "mid", px, pz, 1.35, 1.55, pz < 69);
    }
  }

  // Thick forest-floor understory right behind & between south shops so zero bare mud shows in the gaps
  for (let z = 59.2; z <= 73.0; z += 2.2) {
    for (let x = -44; x <= 44; x += 2.1) {
      if (rng() > 0.7 * density + 0.12) continue;
      const px = x + (rng() - 0.5) * 1.3;
      const pz = z + (rng() - 0.5) * 1.2;
      const species = pickWeighted(UNDER_MIX, rng());
      tryPlace(species, "under", px, pz, 0.8, 0.95, pz < 67);
    }
  }

  // --------------------------------------------------------- 2. North-side thick greenery behind & between shops
  // Between the north-side shops (Barber, Dentist/Salon, Tailor) & along z = 41..46.5 outside gate causeway
  for (let z = 41.3; z <= 45.8; z += 2.2) {
    for (let x = -56; x <= 56; x += 2.6) {
      if (Math.abs(x) < 5.0) continue;
      const px = x + (rng() - 0.5) * 1.2;
      const pz = z + (rng() - 0.5) * 0.9;
      if (rng() < 0.42) {
        const species = pickWeighted(CANOPY_MIX, rng());
        if (tryPlace(species, "canopy", px, pz, 2.3, 2.2, true)) continue;
      }
      if (rng() < 0.78 * density + 0.12) {
        const species = pickWeighted(MID_MIX, rng());
        tryPlace(species, "mid", px, pz, 1.25, 1.45, true);
      }
      if (rng() < 0.72 * density) {
        const under = pickWeighted(UNDER_MIX, rng());
        tryPlace(
          under,
          "under",
          px + (rng() - 0.5) * 0.9,
          pz + (rng() - 0.5) * 0.8,
          0.7,
          0.85,
          true,
        );
      }
    }
  }

  // Directly behind the north shops & farmstead outer wall corners (|x| > 29, z = 34..42, plus z = 36..38.8 outside well/gate)
  for (let z = 35.8; z <= 38.7; z += 2.6) {
    for (let x = -54; x <= 54; x += 3.8) {
      if (Math.abs(x) < 5.8) continue;
      const px = x + (rng() - 0.5) * 1.4;
      const pz = z + (rng() - 0.5) * 1.1;
      // Keep north-side interior well/path areas clear; reinforce directly behind the shop zones & flanks
      const behindNorthShop =
        (px >= 7 && px <= 34) || (px <= -14 && px >= -38) || Math.abs(px) >= 34;
      if (!behindNorthShop) continue;
      if (rng() < 0.52) {
        const species = pickWeighted(CANOPY_MIX, rng());
        tryPlace(species, "canopy", px, pz, 2.4, 2.2, true);
      } else if (rng() < 0.75 * density + 0.15) {
        const species = pickWeighted(MID_MIX, rng());
        tryPlace(species, "mid", px, pz, 1.4, 1.5, true);
      }
    }
  }

  // --------------------------------------------------------- 3. Dense jungle closing both east & west road ends
  for (const side of [-1, 1] as const) {
    for (let x = 33.5; x <= 62.0; x += 4.2) {
      for (let z = 41.5; z <= 66.0; z += 4.0) {
        const px = side * (x + (rng() - 0.5) * 1.8);
        const pz = z + (rng() - 0.5) * 1.8;
        // Leave road track clear right up to the fallen-tree roadblock (~32 m)
        if (Math.abs(px) < 34.5 && pz > 48.0 && pz < 55.6) continue;
        const species = pickWeighted(CANOPY_MIX, rng());
        tryPlace(species, "canopy", px, pz, 2.3, 2.2, Math.abs(px) < 46);
        if (rng() < 0.65 * density) {
          const mid = pickWeighted(MID_MIX, rng());
          tryPlace(
            mid,
            "mid",
            px + (rng() - 0.5) * 1.8,
            pz + (rng() - 0.5) * 1.8,
            1.3,
            1.4,
            Math.abs(px) < 44,
          );
        }
      }
    }
  }

  // --------------------------------------------------------- 4. Endless horizon far-tree impostor cards
  // Overlapping tall silhouettes behind the south forest out to z = 128 m so the jungle truly looks endless
  for (let z = 75; z <= 128; z += 6.5) {
    const xStep = z < 98 ? 5.8 : 7.2;
    const offset = (Math.round(z) % 2) * xStep * 0.5;
    for (let x = -96 + offset; x <= 96; x += xStep) {
      const cx = x + (rng() - 0.5) * 3.4;
      const cz = z + (rng() - 0.5) * 3.0;
      const variant = Math.floor(rng() * 8);
      const isPalm = variant === 4 || variant === 7;
      const isBanana = variant === 5;
      const height = isBanana
        ? 6.5 + rng() * 2.5
        : isPalm
          ? 15.5 + rng() * 5.0
          : 16.5 + rng() * 8.5;
      const width = isBanana ? 6.5 + rng() * 2.0 : isPalm ? 8.5 + rng() * 2.5 : 13.0 + rng() * 7.5;
      cards.push({ x: cx, z: cz, yaw: rng() * Math.PI, height, width, variant });
    }
  }
  // Flank horizon cards closing the east/west far sightlines past both ends of the village road
  for (const side of [-1, 1] as const) {
    for (let x = 50; x <= 94; x += 7.5) {
      for (let z = 34; z <= 78; z += 7.0) {
        const cx = side * (x + (rng() - 0.5) * 3.2);
        const cz = z + (rng() - 0.5) * 3.0;
        const variant = Math.floor(rng() * 8);
        const height = 15.5 + rng() * 8.0;
        const width = 12.5 + rng() * 6.5;
        cards.push({ x: cx, z: cz, yaw: rng() * Math.PI, height, width, variant });
      }
    }
  }

  return { plants, cards };
}
