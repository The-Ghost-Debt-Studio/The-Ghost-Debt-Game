import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox, PhysicsShapeContainer } from "@babylonjs/core/Physics/v2/physicsShape";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Surface } from "@/core/physics";
import { PLAY } from "../data/forestBorder";

export interface ColliderBox {
  name: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  surface: Surface;
}

export interface VillageCollidersHandle {
  count: number;
  dispose(): void;
}

/**
 * Critical walk corridors, spawn/landing footprints, and stair/door clearances that
 * auto-extracted furniture & trunk colliders must never encroach upon.
 */
export const VILLAGE_COLLIDER_KEEPOUTS: readonly Omit<ColliderBox, "surface">[] = [
  // Player spawn outside south gate & main road crossing
  { name: "keepout_spawn", minX: -1.4, maxX: 1.4, minY: -1, maxY: 3, minZ: 41.2, maxZ: 44.2 },
  // Farmstead south gate opening
  { name: "keepout_farm_gate", minX: -2.2, maxX: 2.2, minY: -1, maxY: 3, minZ: 38.0, maxZ: 42.0 },
  // Inner yard gate opening
  { name: "keepout_yard_gate", minX: -1.75, maxX: 1.75, minY: -1, maxY: 3, minZ: -4.2, maxZ: -1.8 },
  // Main house front & back stairways
  {
    name: "keepout_front_stair",
    minX: -1.6,
    maxX: 1.6,
    minY: -0.5,
    maxY: 4.5,
    minZ: -12.2,
    maxZ: -7.2,
  },
  {
    name: "keepout_back_stair",
    minX: -1.6,
    maxX: 1.6,
    minY: -0.5,
    maxY: 4.5,
    minZ: -38.0,
    maxZ: -33.2,
  },
  // Servant's hut doorway & ladder landing (Y = 0..2.8)
  {
    name: "keepout_servants_door",
    minX: 39.4,
    maxX: 40.6,
    minY: -0.5,
    maxY: 3.0,
    minZ: -36.1,
    maxZ: -34.0,
  },
  // Kitchen doorway & ramp/stair landing
  {
    name: "keepout_kitchen_door_w",
    minX: 27.4,
    maxX: 29.0,
    minY: 1.8,
    maxY: 4.5,
    minZ: -19.8,
    maxZ: -18.4,
  },
  {
    name: "keepout_kitchen_door_e",
    minX: 19.0,
    maxX: 20.6,
    minY: 1.8,
    maxY: 4.5,
    minZ: -19.8,
    maxZ: -18.4,
  },
  // Barn doorway & ramp
  {
    name: "keepout_barn_door",
    minX: -21.6,
    maxX: -18.0,
    minY: -0.2,
    maxY: 3.2,
    minZ: -23.6,
    maxZ: -21.4,
  },
  // Road centre carriageway (never block the main street itself)
  {
    name: "keepout_road_lane",
    minX: -28.0,
    maxX: 28.0,
    minY: -1,
    maxY: 3.0,
    minZ: 48.2,
    maxZ: 55.6,
  },
];

/** Returns true when two 3D AABBs intersect (optionally inflated by `margin`). */
export function boxesOverlap(
  a: Pick<ColliderBox, "minX" | "maxX" | "minY" | "maxY" | "minZ" | "maxZ">,
  b: Pick<ColliderBox, "minX" | "maxX" | "minY" | "maxY" | "minZ" | "maxZ">,
  margin = 0,
): boolean {
  return (
    a.minX - margin < b.maxX &&
    a.maxX + margin > b.minX &&
    a.minY - margin < b.maxY &&
    a.maxY + margin > b.minY &&
    a.minZ - margin < b.maxZ &&
    a.maxZ + margin > b.minZ
  );
}

/** Builds a solid trunk-only collider centred horizontally on a tree mesh's world bounds. */
export function trunkBoxFromBounds(
  name: string,
  minX: number,
  maxX: number,
  minY: number,
  minZ: number,
  maxZ: number,
  halfWidth: number,
  surface: Surface = "teak",
): ColliderBox {
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const base = Math.max(-1.0, Math.min(0.2, minY));
  return {
    name,
    minX: cx - halfWidth,
    maxX: cx + halfWidth,
    minY: base,
    maxY: base + 3.2,
    minZ: cz - halfWidth,
    maxZ: cz + halfWidth,
    surface,
  };
}

/**
 * Filters candidate colliders against existing `col_*` boxes, playable bounds, degenerate sizes,
 * and doorway/walkway keepout volumes so new colliders plug gaps cleanly without double-boxing
 * or blocking routes.
 */
export function dedupeAndGuardColliders(
  candidates: readonly ColliderBox[],
  existing: readonly Pick<ColliderBox, "minX" | "maxX" | "minY" | "maxY" | "minZ" | "maxZ">[],
  keepouts: readonly Pick<
    ColliderBox,
    "minX" | "maxX" | "minY" | "maxY" | "minZ" | "maxZ"
  >[] = VILLAGE_COLLIDER_KEEPOUTS,
): ColliderBox[] {
  const accepted: ColliderBox[] = [];
  const playMargin = 2.5;

  for (const box of candidates) {
    const sx = box.maxX - box.minX;
    const sy = box.maxY - box.minY;
    const sz = box.maxZ - box.minZ;
    if (sx < 0.14 || sy < 0.14 || sz < 0.14) continue;

    const cx = (box.minX + box.maxX) * 0.5;
    const cy = (box.minY + box.maxY) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;
    if (
      cx < PLAY.minX - playMargin ||
      cx > PLAY.maxX + playMargin ||
      cz < PLAY.minZ - playMargin ||
      cz > PLAY.maxZ + playMargin
    ) {
      continue;
    }

    if (keepouts.some((k) => boxesOverlap(box, k))) continue;

    const coveredByExisting = existing.some(
      (ex) =>
        cx >= ex.minX - 0.18 &&
        cx <= ex.maxX + 0.18 &&
        cz >= ex.minZ - 0.18 &&
        cz <= ex.maxZ + 0.18 &&
        cy >= ex.minY - 0.35 &&
        cy <= ex.maxY + 0.35,
    );
    if (coveredByExisting) continue;

    const coveredByAccepted = accepted.some(
      (ac) =>
        cx >= ac.minX - 0.08 &&
        cx <= ac.maxX + 0.08 &&
        cz >= ac.minZ - 0.08 &&
        cz <= ac.maxZ + 0.08 &&
        cy >= ac.minY - 0.25 &&
        cy <= ac.maxY + 0.25,
    );
    if (coveredByAccepted) continue;

    accepted.push(box);
  }

  return accepted;
}

interface GroupRule {
  key: string;
  pattern: RegExp;
  surface: Surface;
  minHeight?: number;
  floorDrop?: number;
  insetXZ?: number;
  maxYClamp?: number;
}

/** Multi-material GLB props that merge into a single tight solid box per logical object. */
const GROUPED_SOLIDS: readonly GroupRule[] = [
  // Uncle Sok's funeral coffin & gilded stand (keeps perimeter incense burners cleanly reachable)
  {
    key: "village_solid_coffin",
    pattern: /^coffin_(stand|body|lid|skirt)_/,
    surface: "teak",
    minHeight: 1.35,
    floorDrop: 0.05,
    insetXZ: 0.04,
  },
  // Funeral terracotta fire brazier
  {
    key: "village_solid_fu_fire_pot",
    pattern: /^fu_fire_pot_/,
    surface: "stone",
    minHeight: 0.78,
    floorDrop: 0.05,
  },
  // Roadside Noodle Stall cart (Shop 0 veranda)
  {
    key: "village_solid_noodle_cart",
    pattern: /^r6_noodle_cart_/,
    surface: "teak",
    minHeight: 1.4,
    insetXZ: 0.03,
  },
  // Barber Shop chairs (Shop 5 interior)
  {
    key: "village_solid_barber_chair_0",
    pattern: /^r6_barber_chair_0_/,
    surface: "teak",
    minHeight: 1.1,
    insetXZ: 0.06,
  },
  {
    key: "village_solid_barber_chair_1",
    pattern: /^r6_barber_chair_1_/,
    surface: "teak",
    minHeight: 1.1,
    insetXZ: 0.06,
  },
  // Salon / Tailor chair & treadle sewing machine (Shop 7 interior)
  {
    key: "village_solid_salon_chair",
    pattern: /^r6_salon_chair_/,
    surface: "teak",
    minHeight: 1.1,
    insetXZ: 0.07,
  },
  {
    key: "village_solid_salon_sewing_machine",
    pattern: /^r6_salon_sewing_machine_/,
    surface: "teak",
    minHeight: 1.05,
    insetXZ: 0.02,
  },
  // Grocery Shop produce rack (Shop 3 interior)
  {
    key: "village_solid_grocery_rack",
    pattern: /^r6_grocery_produce_rack_/,
    surface: "teak",
    minHeight: 0.9,
  },
  // Moto Shop air compressor (Shop 2 interior)
  {
    key: "village_solid_moto_compressor",
    pattern: /^r6_moto_compressor_/,
    surface: "stone",
    minHeight: 0.85,
  },
  // Noodle Shop interior carton stack (Shop 0 interior)
  {
    key: "village_solid_noodle_stock",
    pattern: /^r6_noodle_interior_stock_/,
    surface: "teak",
    minHeight: 0.72,
  },
  // Kanha's low bedroom altar (main house upstairs)
  {
    key: "village_solid_kanha_altar",
    pattern: /^r6_kanha_altar_/,
    surface: "teak",
    minHeight: 0.65,
  },
  // Kitchen stacked instant-noodle cartons
  {
    key: "village_solid_kitchen_noodles",
    pattern: /^r6_kitchen_noodles_/,
    surface: "teak",
    minHeight: 0.58,
  },
  // Servant's hut cooking hearth (clay stove + square hearth ash box)
  {
    key: "village_solid_servants_hearth",
    pattern: /^(r6_servants_clay_stove|r6_servants_craft_M_r7_hearth_ash)$/,
    surface: "stone",
    minHeight: 0.75,
  },
  // Uncle Sok's study carved wooden cabinet (body mesh is unnamed under `chinese_cabinet`)
  {
    key: "village_solid_study_chinese_cabinet",
    pattern: /^chinese_cabinet(?:_|$)/,
    surface: "teak",
    minHeight: 2.2,
    insetXZ: 0.03,
  },
  // Uncle Sok's study painted wooden bookshelves (repositioned by moveStudyShelves before capture)
  {
    key: "village_solid_study_shelves",
    pattern: /^(study_shelves|painted_wooden_shelves)(?:_|\.|$)/,
    surface: "teak",
    minHeight: 1.85,
    insetXZ: 0.02,
  },
  // Painted wooden cabinets
  {
    key: "village_solid_painted_cabinet",
    pattern: /^painted_wooden_cabinet(?:_|\.|$)/,
    surface: "teak",
    minHeight: 1.5,
    insetXZ: 0.02,
  },
  // Three ward stone offering pedestals
  {
    key: "village_solid_ward_neakta",
    pattern: /^ward_altar_neakta_stone_/,
    surface: "stone",
    minHeight: 0.62,
  },
  {
    key: "village_solid_ward_ruin",
    pattern: /^ward_altar_ruin_stone_/,
    surface: "stone",
    minHeight: 0.62,
  },
  {
    key: "village_solid_ward_stupas",
    pattern: /^ward_altar_stupas_stone_/,
    surface: "stone",
    minHeight: 0.62,
  },
];

interface SingleRule {
  pattern: RegExp;
  surface: Surface;
  minHeight?: number;
  floorDrop?: number;
  insetXZ?: number;
  expandXZ?: number;
}

/** Standalone uncollided tables, chairs, jars, crates, plinths, and hearths. */
const SINGLE_SOLIDS: readonly SingleRule[] = [
  // Funeral offering table & monks' tea table (table tops float at y = 0.53..0.61; drop to floor y = 0!)
  { pattern: /^fu_table_top$/, surface: "teak", minHeight: 0.88, floorDrop: 0.55 },
  { pattern: /^fu_monks_table$/, surface: "teak", minHeight: 0.88, floorDrop: 0.6 },
  // Roadside shop veranda tables, crates, rain jars & earthenware jars
  { pattern: /^vroad_shop_\d+_ph_wooden_table_02$/, surface: "teak", minHeight: 0.88 },
  { pattern: /^vroad_shop_\d+_ph_wooden_crate_01$/, surface: "teak", minHeight: 0.62 },
  { pattern: /^r6_shop_\d+_rain_jar$/, surface: "stone", minHeight: 0.78 },
  { pattern: /^vroad_shop_\d+_jar_handles$/, surface: "stone", minHeight: 0.62 },
  { pattern: /^r6_moto_oil_crate$/, surface: "teak", minHeight: 0.55 },
  // Main house upstairs & attic furniture
  { pattern: /^wooden_table_02$/, surface: "teak", minHeight: 0.88 },
  { pattern: /^chinese_armchair\.\d+$/, surface: "teak", minHeight: 1.15, insetXZ: 0.04 },
  {
    pattern: /^vintage_wooden_drawer_01_body(?:\.\d+)?$/,
    surface: "teak",
    minHeight: 0.95,
    insetXZ: 0.02,
  },
  { pattern: /^wooden_crate_01\.\d+$/, surface: "teak", minHeight: 0.55 },
  {
    pattern: /^(chinese_stool|painted_wooden_stool|folding_wooden_stool|wooden_stool_01\.\d+)$/,
    surface: "teak",
    minHeight: 0.52,
  },
  // Kitchen house table, butcher stump, hearth, pantry crate & water jars
  { pattern: /^fs_kitchen_table_rk_hewn$/, surface: "teak", minHeight: 0.82 },
  { pattern: /^r6_kitchen_butcher_stump$/, surface: "teak", minHeight: 0.55 },
  { pattern: /^r6_kitchen_pantry_crate$/, surface: "teak", minHeight: 0.58 },
  {
    pattern: /^r6_kitchen_craft_M_r7_hearth_ash$/,
    surface: "stone",
    minHeight: 0.75,
    floorDrop: 0.12,
  },
  {
    pattern: /^(water_jar\.007|water_jar\.008|r6_kitchen_water_jar)$/,
    surface: "stone",
    minHeight: 0.78,
  },
  // Servant's hut water jars
  { pattern: /^(r6_servants_water_jar|jar_plain\.008)$/, surface: "stone", minHeight: 0.62 },
  // Outer gallery & back-porch structural column plinths (extend full pillar height so Sora can't walk through columns)
  { pattern: /^pillar_(gallery|porch)_.*_plinth$/, surface: "stone", minHeight: 3.6 },
  // Yard & outbuilding exterior barrels, jars, barn baskets & well stool
  {
    pattern:
      /^(r5_barn_ext_barrel|r5_barn_ext_jars_jar_\d+|r5_kitchen_ext_jars_jar_\d+|jar_handles\.004|jar_plain\.007)$/,
    surface: "stone",
    minHeight: 0.65,
  },
  { pattern: /^fs_barn_basket_(deep|round)_\d+$/, surface: "teak", minHeight: 0.62, insetXZ: 0.04 },
  { pattern: /^well_stool$/, surface: "teak", minHeight: 0.55 },
];

/**
 * Explicit solid boxes for interior merged props whose GLB meshes share one container mesh
 * (e.g., the three wooden grain bins & stacked rice sacks inside the Rice Barn, preventing
 * players from walking/hiding inside solid timber bins during the Act III hunt).
 */
export const EXPLICIT_VILLAGE_SOLIDS: readonly ColliderBox[] = [
  // Rice barn north-wall wooden grain bins (tools/areas/farmstead.py lines 413-418, floor Y = 1.2)
  {
    name: "village_barn_grain_bin_0",
    minX: -23.25,
    maxX: -21.55,
    minY: 1.2,
    maxY: 2.38,
    minZ: -25.38,
    maxZ: -24.2,
    surface: "teak",
  },
  {
    name: "village_barn_grain_bin_1",
    minX: -25.15,
    maxX: -23.45,
    minY: 1.2,
    maxY: 2.38,
    minZ: -25.38,
    maxZ: -24.2,
    surface: "teak",
  },
  {
    name: "village_barn_grain_bin_2",
    minX: -27.05,
    maxX: -25.35,
    minY: 1.2,
    maxY: 2.38,
    minZ: -25.38,
    maxZ: -24.2,
    surface: "teak",
  },
  // Rice barn south-wall stacked burlap rice sacks (fs_barn_sack_0..15)
  {
    name: "village_barn_rice_sacks",
    minX: -26.25,
    maxX: -21.25,
    minY: 1.2,
    maxY: 2.02,
    minZ: -20.82,
    maxZ: -19.65,
    surface: "teak",
  },
];

/**
 * Tree & grove trunk rules: always generate a tight solid trunk cylinder-box at the mesh centre,
 * never the 10–14 m wide leaf canopy.
 */
const TRUNK_SOLIDS: readonly { pattern: RegExp; halfWidth: number }[] = [
  { pattern: /^fs_grove_forest_tree_gn(?:\.\d+)?$/, halfWidth: 0.46 },
  { pattern: /^fs_grove_sugar_palm(?:\.\d+)?$/, halfWidth: 0.27 },
  { pattern: /^vroad_sugar_palm_\d+$/, halfWidth: 0.27 },
  { pattern: /^vroad_jungle_palm_\d+$/, halfWidth: 0.25 },
  { pattern: /^fs_field_palm_\d+$/, halfWidth: 0.26 },
  { pattern: /^fs_grove_banana_clump(?:\.\d+)?$/, halfWidth: 0.34 },
];

/** Opens-front shops whose original solid `col_vroad_shop_{idx}_in` box gets replaced by hollow walls. */
const OPENED_SHOP_IN = /^col_vroad_shop_[023567]_in$/;

/**
 * Inspects the loaded Village GLB container *before* static batching merges or prunes meshes and
 * extracts world-space solid boxes for every physical object missing a collider (coffin, funeral
 * tables, trees, shop carts/chairs/tables/sewing machine, jars, crates, hearths, and plinths).
 */
export function captureVillageColliderBoxes(container: AssetContainer): ColliderBox[] {
  const existing: Pick<ColliderBox, "minX" | "maxX" | "minY" | "maxY" | "minZ" | "maxZ">[] = [];
  const grouped = new Map<
    string,
    {
      rule: GroupRule;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      minZ: number;
      maxZ: number;
    }
  >();
  const trunks = new Map<
    string,
    {
      rule: (typeof TRUNK_SOLIDS)[number];
      minY: number;
      prims: { minX: number; maxX: number; minY: number; minZ: number; maxZ: number }[];
    }
  >();
  const candidates: ColliderBox[] = [];

  for (const mesh of container.meshes) {
    if (!(mesh instanceof AbstractMesh) || mesh.getTotalVertices() === 0) continue;
    mesh.computeWorldMatrix(true);
    const bb = mesh.getBoundingInfo().boundingBox;
    const min = bb.minimumWorld;
    const max = bb.maximumWorld;
    const name = mesh.name;

    if (name.startsWith("col_")) {
      if (name === "col_ground" || OPENED_SHOP_IN.test(name)) continue;
      // Only treat real blocking volumes (not flat floor slabs) as already covering a furniture center
      if (max.y - min.y >= 0.28) {
        existing.push({
          minX: min.x,
          maxX: max.x,
          minY: min.y,
          maxY: max.y,
          minZ: min.z,
          maxZ: max.z,
        });
      }
      continue;
    }

    // 1. Multi-part grouped solids (check mesh name OR parent node name for unnamed glTF child bodies
    // such as Uncle Sok's carved `chinese_cabinet` and `study_shelves`).
    const parentName = mesh.parent?.name ?? "";
    const grandParentName = mesh.parent?.parent?.name ?? "";
    let matchedGroup = false;
    for (const rule of GROUPED_SOLIDS) {
      if (
        !rule.pattern.test(name) &&
        !rule.pattern.test(parentName) &&
        !rule.pattern.test(grandParentName)
      ) {
        continue;
      }
      matchedGroup = true;
      const cur = grouped.get(rule.key);
      if (cur) {
        cur.minX = Math.min(cur.minX, min.x);
        cur.maxX = Math.max(cur.maxX, max.x);
        cur.minY = Math.min(cur.minY, min.y);
        cur.maxY = Math.max(cur.maxY, max.y);
        cur.minZ = Math.min(cur.minZ, min.z);
        cur.maxZ = Math.max(cur.maxZ, max.z);
      } else {
        grouped.set(rule.key, {
          rule,
          minX: min.x,
          maxX: max.x,
          minY: min.y,
          maxY: max.y,
          minZ: min.z,
          maxZ: max.z,
        });
      }
      break;
    }
    if (matchedGroup) continue;

    // 2. Tree & palm trunks (tight trunk core only; handles multi-primitive glTF trees)
    const baseName = name.replace(/_primitive\d+$/, "");
    let matchedTrunk = false;
    for (const rule of TRUNK_SOLIDS) {
      if (!rule.pattern.test(baseName)) continue;
      matchedTrunk = true;
      const entry = trunks.get(baseName);
      const prim = { minX: min.x, maxX: max.x, minY: min.y, minZ: min.z, maxZ: max.z };
      if (entry) {
        entry.minY = Math.min(entry.minY, min.y);
        entry.prims.push(prim);
      } else {
        trunks.set(baseName, { rule, minY: min.y, prims: [prim] });
      }
      break;
    }
    if (matchedTrunk) continue;

    // 3. Standalone furniture, tables, jars, plinths & crates
    for (const rule of SINGLE_SOLIDS) {
      if (!rule.pattern.test(name)) continue;
      const inset = rule.insetXZ ?? 0;
      const expand = rule.expandXZ ?? 0;
      const minY = min.y - (rule.floorDrop ?? 0);
      const maxY = Math.max(max.y, minY + (rule.minHeight ?? 0));
      candidates.push({
        name: `village_solid_${name}`,
        minX: min.x + inset - expand,
        maxX: max.x - inset + expand,
        minY,
        maxY,
        minZ: min.z + inset - expand,
        maxZ: max.z - inset + expand,
        surface: rule.surface,
      });
      break;
    }
  }

  for (const { rule, minX, maxX, minY, maxY, minZ, maxZ } of grouped.values()) {
    const inset = rule.insetXZ ?? 0;
    const baseY = minY - (rule.floorDrop ?? 0);
    const topY = Math.min(
      rule.maxYClamp ?? Infinity,
      Math.max(maxY, baseY + (rule.minHeight ?? 0)),
    );
    candidates.push({
      name: rule.key,
      minX: minX + inset,
      maxX: maxX - inset,
      minY: baseY,
      maxY: topY,
      minZ: minZ + inset,
      maxZ: maxZ - inset,
      surface: rule.surface,
    });
  }

  for (const [baseName, { rule, minY, prims }] of trunks) {
    // Prefer the narrowest primitive that reaches down near the trunk base (the actual trunk
    // cylinder, never the wide upper palm fronds or leafy tree canopy).
    const nearGround = prims.filter((p) => p.minY <= minY + 1.5);
    const pool = nearGround.length > 0 ? nearGround : prims;
    let trunkPrim = pool[0];
    let bestSpan = Math.max(trunkPrim.maxX - trunkPrim.minX, trunkPrim.maxZ - trunkPrim.minZ);
    for (let i = 1; i < pool.length; i++) {
      const p = pool[i];
      const span = Math.max(p.maxX - p.minX, p.maxZ - p.minZ);
      if (span < bestSpan) {
        trunkPrim = p;
        bestSpan = span;
      }
    }
    candidates.push(
      trunkBoxFromBounds(
        `village_trunk_${baseName}`,
        trunkPrim.minX,
        trunkPrim.maxX,
        minY,
        trunkPrim.minZ,
        trunkPrim.maxZ,
        rule.halfWidth,
        "teak",
      ),
    );
  }

  candidates.push(...EXPLICIT_VILLAGE_SOLIDS);

  return dedupeAndGuardColliders(candidates, existing, VILLAGE_COLLIDER_KEEPOUTS);
}

/**
 * Packs all extracted Village solid boxes into a single lightweight static Havok PhysicsBody
 * using a PhysicsShapeContainer so Sora collides solidly with coffins, tables, trees, carts,
 * chairs, sewing machines, jars, hearths, and structural columns at negligible physics cost.
 */
export function buildVillageSolidColliders(
  scene: Scene,
  boxes: readonly ColliderBox[],
): VillageCollidersHandle {
  if (boxes.length === 0) {
    return { count: 0, dispose: () => undefined };
  }
  const anchor = new TransformNode("village_physical_solids_body", scene);
  anchor.metadata = { surface: "teak" as Surface };
  const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, scene);
  const container = new PhysicsShapeContainer(scene);

  for (const b of boxes) {
    const child = new PhysicsShapeBox(
      new Vector3((b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5),
      Quaternion.Identity(),
      new Vector3(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ),
      scene,
    );
    child.material = { friction: 0.8 };
    container.addChild(child);
  }
  body.shape = container;

  return {
    count: boxes.length,
    dispose(): void {
      body.shape?.dispose();
      body.dispose();
      anchor.dispose();
    },
  };
}
