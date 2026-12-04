import { beforeAll, describe, expect, it } from "vitest";
import { NodeIO, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { getBounds } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import { fileURLToPath } from "node:url";
import { isLfsPointer } from "./lfsAsset";

const PATH = fileURLToPath(
  new URL("../../public/assets/ep1/ep1_area_village.glb", import.meta.url),
);

/**
 * The shipped village after the farmstead rebuild (tools/areas/rebuild-farmstead.py,
 * Nov 22, 2026). glTF space: y up, Blender y is -z.
 */
describe.skipIf(isLfsPointer(PATH))("farmsteadAsset (needs the real Git LFS asset)", () => {
  let asset: Document;
  let nodes: Map<string, Node>;
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    asset = await new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
      .read(PATH);
    nodes = new Map(
      asset
        .getRoot()
        .listNodes()
        .map((node) => [node.getName(), node]),
    );
  }, 60000);

  it("climbs: both stairs reach from the ground to the floor, and every ladder faces its climber", () => {
    for (const name of ["col_rear_stairs", "col_front_stairs"]) {
      const node = nodes.get(name)!;
      expect(node, name).toBeTruthy();
      const box = getBounds(node);
      expect(box.min[1], name).toBeLessThan(0.3);
      expect(box.max[1], name).toBeCloseTo(2.5, 1);
    }
    for (const name of [
      "ladder_fs_kitchen",
      "ladder_fs_servants",
      "ladder_fs_barn_loft",
      "ladder_trapdoor",
      "ladder_attic",
    ]) {
      const node = nodes.get(name)!;
      expect(node, name).toBeTruthy();
      expect(["+x", "-x", "+y", "-y"], name).toContain(node.getExtras().facing);
    }
  });

  it("floors the house round its trapdoor and stair well, its galleries and the walkway", () => {
    for (const name of [
      ...[0, 1, 2, 3].map((k) => `col_house_floor_floor_${k}`),
      ...[0, 1, 2, 3].map((k) => `col_back_floor_floor_${k}`),
      "col_trapdoor_lid",
      "col_gallery_w_floor",
      "col_gallery_e_floor",
      "col_walkway_floor",
      "col_fs_kitchen_floor",
      "col_fs_barn_floor",
    ]) {
      const node = nodes.get(name)!;
      expect(node, name).toBeTruthy();
    }
    // The stair well is open: no floor collider covers its middle (Blender (2.75, 32.3)).
    for (const [name, node] of nodes) {
      if (!name.startsWith("col_back_floor_floor")) continue;
      const box = getBounds(node);
      const over =
        box.min[0] < 2.75 && box.max[0] > 2.75 && box.min[2] < -32.3 && box.max[2] > -32.3;
      expect(over, name).toBe(false);
    }
  });

  it("keeps what the acts find by name: doors, jars, the coffin's parts, the portrait", () => {
    for (const name of [
      "interact_door_sok",
      "col_door_sok",
      "door_sok_padlock",
      "interact_door_yaymey",
      "interact_shed_door",
      "interact_portrait",
      "portrait_sok",
      "interact_thread",
      "marker_main_burner",
      ...[1, 2, 3, 4, 5, 6].map((k) => `interact_jar_J${k}`),
      "col_fs_barn_gate",
    ])
      expect(nodes.has(name), name).toBe(true);
    const coffin = [...nodes.keys()].filter((name) => name.startsWith("coffin_"));
    expect(coffin.some((name) => name.startsWith("coffin_body"))).toBe(true);
    expect(coffin.some((name) => name.startsWith("coffin_lid"))).toBe(true);
    // Jars J5 and J6 stand on the rice barn's floor, 1.2 m up.
    for (const id of ["J5", "J6"])
      expect(getBounds(nodes.get(`jar_${id}_mesh`)!).min[1]).toBeGreaterThan(1);
  });

  it("has no water, no tent and no smoke threads left in it", () => {
    for (const name of nodes.keys()) {
      expect(name).not.toMatch(/^(paddy_water|pond|puddle|flood|tent_|fu_smoke)/);
    }
  });

  it("keeps Round-4 realism & bugfix invariants (no well red cloth, no floating rope mats, walkable attic, clear loom/bedroom/store)", () => {
    // Image 9 & Image 1: red string removed from well; floating-rope straw mats & cartoon cotton slabs removed
    for (const removed of [
      "well_cloth",
      "straw_mat.002",
      "straw_mat.003",
      "attic_form_nr_linen",
      "dress_yaymey_hp_cotton",
      "dress_bedroom_hp_cotton",
      "dress_vuthy_hp_cotton",
    ]) {
      expect(nodes.has(removed), removed).toBe(false);
    }

    // Image 2: full walkable attic floor colliders & boundary colliders around the hatch cutout
    for (const col of [
      "col_attic_floor_0",
      "col_attic_floor_1",
      "col_attic_floor_2",
      "col_attic_floor_3",
      "col_attic_bound_w",
      "col_attic_bound_e",
      "col_attic_bound_s",
      "col_attic_bound_n",
      "col_khmer_loom",
      "col_yaymey_bedside_table",
      "col_fs_servants_bed",
    ]) {
      expect(nodes.has(col), col).toBe(true);
    }

    // Image 8: Kanha's rocking chair is cleanly clear of wardrobe H2 (glTF x=7.12..8.02)
    const chair = getBounds(nodes.get("Rockingchair_01")!);
    expect(chair.max[0]).toBeLessThan(6.2);

    // Image 7: Store room rice sacks are grounded on y=2.50 and clear of the rice bin (z=-30.52..-29.46)
    const bin = getBounds(nodes.get("store_rice_bin_hr_dark_teak")!);
    for (const sackName of ["rice_sack.001", "rice_sack.002", "rice_sack.003"]) {
      const sack = getBounds(nodes.get(sackName)!);
      expect(sack.min[1], `${sackName} grounded`).toBeCloseTo(2.5, 1);
      expect(sack.min[2], `${sackName} clear of rice bin`).toBeGreaterThan(bin.max[2] + 0.1);
    }
  });
});
