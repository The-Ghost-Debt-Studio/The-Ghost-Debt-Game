import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import {
  boxesOverlap,
  captureVillageColliderBoxes,
  dedupeAndGuardColliders,
  trunkBoxFromBounds,
  VILLAGE_COLLIDER_KEEPOUTS,
  type ColliderBox,
} from "@/episodes/ep1/village/VillageColliders";

describe("VillageColliders", () => {
  it("builds a tight trunk-only collider centred on a wide tree canopy", () => {
    const trunk = trunkBoxFromBounds("village_trunk_tree", -24.6, -13.6, -0.9, 2.4, 14.7, 0.46);
    expect((trunk.minX + trunk.maxX) * 0.5).toBeCloseTo(-19.1, 3);
    expect((trunk.minZ + trunk.maxZ) * 0.5).toBeCloseTo(8.55, 3);
    expect(trunk.maxX - trunk.minX).toBeCloseTo(0.92, 3);
    expect(trunk.maxZ - trunk.minZ).toBeCloseTo(0.92, 3);
    expect(trunk.maxY - trunk.minY).toBeCloseTo(3.2, 3);
  });

  it("accepts Uncle Sok's coffin and funeral tables while keeping keepout corridors clear", () => {
    const candidates: ColliderBox[] = [
      {
        name: "village_solid_coffin",
        minX: -2.63,
        maxX: -0.37,
        minY: -0.05,
        maxY: 1.35,
        minZ: -18.14,
        maxZ: -17.26,
        surface: "teak",
      },
      {
        name: "village_solid_fu_table_top",
        minX: -2.1,
        maxX: -0.9,
        minY: -0.02,
        maxY: 0.88,
        minZ: -15.35,
        maxZ: -14.65,
        surface: "teak",
      },
      {
        name: "village_solid_fu_monks_table",
        minX: 1.05,
        maxX: 1.95,
        minY: -0.02,
        maxY: 0.88,
        minZ: -16.2,
        maxZ: -15.6,
        surface: "teak",
      },
      // Would block the player spawn outside the farm gate — must be rejected
      {
        name: "bad_spawn_blocker",
        minX: -0.5,
        maxX: 0.5,
        minY: 0,
        maxY: 1.5,
        minZ: 42.1,
        maxZ: 43.1,
        surface: "teak",
      },
    ];

    const out = dedupeAndGuardColliders(candidates, [], VILLAGE_COLLIDER_KEEPOUTS);
    expect(out.map((b) => b.name)).toEqual([
      "village_solid_coffin",
      "village_solid_fu_table_top",
      "village_solid_fu_monks_table",
    ]);
  });

  it("skips objects already covered by an existing col_ box or outside playable bounds", () => {
    const existing = [
      { minX: -10.34, maxX: -8.66, minY: 0.04, maxY: 0.79, minZ: 32.16, maxZ: 33.84 },
    ];
    const candidates: ColliderBox[] = [
      // Duplicate inside col_well
      {
        name: "dup_well",
        minX: -9.8,
        maxX: -9.2,
        minY: 0.1,
        maxY: 0.7,
        minZ: 32.6,
        maxZ: 33.2,
        surface: "stone",
      },
      // Far outside PLAY bounds
      {
        name: "far_palm",
        minX: 57.0,
        maxX: 57.6,
        minY: -0.3,
        maxY: 3.0,
        minZ: 10.0,
        maxZ: 10.6,
        surface: "teak",
      },
      // Genuine uncollided sewing machine inside playable shop
      {
        name: "village_solid_salon_sewing_machine",
        minX: 26.06,
        maxX: 26.97,
        minY: 0.51,
        maxY: 1.56,
        minZ: 43.85,
        maxZ: 44.33,
        surface: "teak",
      },
    ];

    const out = dedupeAndGuardColliders(candidates, existing, VILLAGE_COLLIDER_KEEPOUTS);
    expect(out.map((b) => b.name)).toEqual(["village_solid_salon_sewing_machine"]);
  });

  it("detects 3D AABB overlaps accurately", () => {
    const a = { minX: 0, maxX: 2, minY: 0, maxY: 2, minZ: 0, maxZ: 2 };
    const b = { minX: 1.9, maxX: 3, minY: 0.5, maxY: 1.5, minZ: 1.9, maxZ: 3 };
    const c = { minX: 2.1, maxX: 3, minY: 0.5, maxY: 1.5, minZ: 0, maxZ: 2 };
    expect(boxesOverlap(a, b)).toBe(true);
    expect(boxesOverlap(a, c)).toBe(false);
    expect(boxesOverlap(a, c, 0.2)).toBe(true);
  });

  it("extracts a single tight trunk collider from multi-primitive glTF sugar palms", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      // Narrow trunk primitive reaching ground at (26.2, 7.6)
      const trunk = MeshBuilder.CreateBox(
        "fs_grove_sugar_palm.007_primitive0",
        { width: 0.5, height: 14, depth: 0.5 },
        scene,
      );
      trunk.position.set(26.2, 7.0, 7.6);
      // Wide leaning fronds canopy primitive high in the air
      const canopy = MeshBuilder.CreateBox(
        "fs_grove_sugar_palm.007_primitive6",
        { width: 8, height: 4, depth: 8 },
        scene,
      );
      canopy.position.set(27.5, 13.0, 8.8);

      const boxes = captureVillageColliderBoxes({
        meshes: [trunk, canopy],
      } as unknown as AssetContainer);
      const palmBoxes = boxes.filter((b) => b.name === "village_trunk_fs_grove_sugar_palm.007");
      expect(palmBoxes).toHaveLength(1);
      expect((palmBoxes[0].minX + palmBoxes[0].maxX) * 0.5).toBeCloseTo(26.2, 2);
      expect((palmBoxes[0].minZ + palmBoxes[0].maxZ) * 0.5).toBeCloseTo(7.6, 2);
      expect(palmBoxes[0].maxX - palmBoxes[0].minX).toBeCloseTo(0.54, 2);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
