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
    ]) {
      const node = nodes.get(name)!;
      expect(node, name).toBeTruthy();
      expect(["+x", "-x", "+y", "-y"], name).toContain(node.getExtras().facing);
    }
    // The loft is reached by a walkable stair now, not a ladder.
    expect(nodes.has("ladder_attic")).toBe(false);
  });

  it("walks up the loft stair: steps to a landing, then a flight to the attic floor", () => {
    const steps = getBounds(nodes.get("col_attic_stair_steps")!);
    const landing = getBounds(nodes.get("col_attic_stair_landing")!);
    const flight = getBounds(nodes.get("col_attic_stair")!);
    const attic = getBounds(nodes.get("col_attic_floor_0")!);
    // Steps rise from the loom room floor to the landing.
    expect(steps.min[1]).toBeCloseTo(2.5, 2);
    expect(steps.max[1]).toBeCloseTo(landing.max[1], 2);
    // The flight starts at the landing and ends level with the attic floor, at its edge.
    expect(flight.min[1]).toBeCloseTo(landing.max[1], 2);
    expect(flight.max[1]).toBeCloseTo(attic.max[1], 1);
    // glTF z = -Blender y: the flight's top edge meets the attic floor's north edge.
    expect(flight.max[2]).toBeCloseTo(attic.min[2], 2);
    // Gentle enough to walk (the player walks up to 55°) and a full stair's width.
    const rise = flight.max[1] - flight.min[1];
    const run = flight.max[2] - flight.min[2];
    expect((Math.atan2(rise, run) * 180) / Math.PI).toBeLessThan(45);
    expect(flight.max[0] - flight.min[0]).toBeGreaterThan(0.7);
    // Headroom from the landing up the flight: no attic floor over the stairwell.
    for (const [name, node] of nodes) {
      if (!/^col_attic_floor_/.test(name)) continue;
      const b = getBounds(node);
      const overLanding =
        b.min[0] < flight.max[0] - 0.01 &&
        b.max[0] > flight.min[0] + 0.01 &&
        b.min[2] < landing.max[2] - 0.01 &&
        b.max[2] > landing.min[2] + 0.01;
      expect(overLanding, name).toBe(false);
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

    // Walkable attic floor round the stairwell, and its bounds.
    for (const col of [
      "col_attic_floor_0",
      "col_attic_floor_1",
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

  it("keeps Round-6 realism & stair walkthrough invariants (attic headroom, kitchen/servants/Yay Mey/ward rebuilds)", () => {
    // Removed flat/cartoon/clipping legacy meshes
    for (const removed of [
      "fs_kitchen_inside_rk_ash",
      "fs_kitchen_inside_neakta_laterite",
      "brass_vase_01.001",
      "dress_yaymey_pegs_hang_0_hp_pillow_triangle",
      "dress_loom_silk_1_hp_pillow_triangle",
      "dress_bedroom_pegs_hang_2_hp_pillow_triangle",
      "dress_corr_pegs_hang_2_hp_pillow_triangle",
    ]) {
      expect(nodes.has(removed), removed).toBe(false);
    }
    for (const name of nodes.keys()) {
      expect(name.startsWith("yaymey_chest"), name).toBe(false);
    }

    // Rebuilt photorealistic prop sets, ward altars & cabinet collider are present
    for (const required of [
      "r6_servants_krama",
      "r6_servants_bowl_a",
      "r6_servants_torn_crate",
      "r6_kitchen_caltex_tin",
      "r6_kitchen_butcher_stump",
      "r6_kitchen_cleaver_M_r7_forged_iron",
      "r6_kitchen_mortar_M_r7_dark_granite",
      "r6_yaymey_cabinet",
      "r6_yaymey_vase",
      "r6_yaymey_tea_table",
      "r6_yaymey_shawl",
      "ward_altar_stupas_censer",
      "ward_altar_neakta_censer",
      "ward_altar_ruin_censer",
      "col_yaymey_cabinet",
    ]) {
      expect(nodes.has(required), required).toBe(true);
    }

    // Verify zero kitchen hearth stones clip into `clay_stove.002` (glTF x = -26.32..-25.98)
    for (const idx of [0, 1, 2]) {
      const stone = nodes.get(`r6_kitchen_hearth_stone_${idx}`);
      expect(stone, `r6_kitchen_hearth_stone_${idx}`).toBeTruthy();
      expect(getBounds(stone!).max[0]).toBeLessThan(-26.4);
    }

    // Loft stair landing has comfortable >= 1.95 m headroom under attic floor,
    // >= 1.0 m clear floor east of the bottom steps, and >= 2.0 m clear north of the loom.
    const steps = getBounds(nodes.get("col_attic_stair_steps")!);
    const landing = getBounds(nodes.get("col_attic_stair_landing")!);
    const attic1 = getBounds(nodes.get("col_attic_floor_1")!);
    const loom = getBounds(nodes.get("col_khmer_loom")!);
    expect(attic1.min[1] - landing.max[1]).toBeGreaterThanOrEqual(1.95);
    expect(steps.max[0]).toBeLessThanOrEqual(-4.0);
    expect(loom.min[2] - steps.max[2]).toBeGreaterThanOrEqual(2.0);
  });

  it("keeps Round-8 material integrity, grounding, and roadside shop realism invariants", () => {
    // 1. ZERO unbound `__stub__*` materials anywhere in ep1_area_village.glb
    const survivingStubs = asset
      .getRoot()
      .listMaterials()
      .map((m) => m.getName())
      .filter((nm) => nm.startsWith("__stub__"));
    expect(survivingStubs).toEqual([]);

    // 2. Stub-rebound hero meshes MUST keep their exact textured materials (never collapsed to white M_hp_cotton!)
    const expectedMats: readonly [string, string][] = [
      ["r5_attic_stair_M_house_teak", "M_house_teak"],
      ["r5_attic_stair_M_hr_dark_teak", "M_hr_dark_teak"],
      ["r4_khmer_loom_M_hr_dark_teak", "M_hr_dark_teak"],
      ["r4_khmer_loom_M_nr_silk", "M_nr_silk"],
      ["r4_khmer_loom_M_nr_warp", "M_nr_warp"],
      ["r4_servants_M_rk_bamboo", "M_rk_bamboo"],
      ["r4_servants_M_hp_pillow_gingham", "M_hp_pillow_gingham"],
      ["r4_kitchen_M_rk_boards", "M_rk_boards"],
    ];
    for (const [nodeName, expectedMat] of expectedMats) {
      const node = nodes.get(nodeName);
      expect(node, nodeName).toBeTruthy();
      const prims = node!.getMesh()?.listPrimitives() ?? [];
      expect(prims.length, `${nodeName} primitives`).toBeGreaterThan(0);
      const mat = prims[0].getMaterial();
      expect(mat?.getName(), `${nodeName} material`).toBe(expectedMat);
      expect(mat?.getBaseColorTexture(), `${nodeName} baseColorTexture`).toBeTruthy();
    }

    // 3. Image 8: Kanha's broken cartoony doll is completely removed from her bed
    for (const dollPart of ["kanha_nr_doll_cloth", "kanha_nr_doll_dress", "kanha_nr_doll_hair"]) {
      expect(nodes.has(dollPart), `${dollPart} should be removed`).toBe(false);
    }

    // 4. Kanha's altar rebuilt (no crude clay lamp / dead marigold stems)
    expect(nodes.has("kanha_nr_clay_lamp")).toBe(false);
    expect(nodes.has("kanha_offering_marigold_dead")).toBe(false);
    expect(nodes.has("r6_kanha_altar_M_r7_dark_teak")).toBe(true);
    expect(nodes.has("r6_kanha_vase")).toBe(true);
    expect(nodes.has("r6_kanha_censer")).toBe(true);

    // 5. Sok's desk has zero broken exploded `manuscript_*` nodes and clean bound palm-leaf scriptures clear of lamps
    for (const name of nodes.keys()) {
      expect(name.startsWith("manuscript_"), name).toBe(false);
    }
    const sokMs = getBounds(nodes.get("r6_sok_manuscript_M_r7_dark_teak")!);
    expect(sokMs.max[0]).toBeLessThan(-1.95); // >= 16 cm clear west of vintage_oil_lamp.001/.007 (minX=-1.82)

    // 6. Courtyard rainwater jar dipper rests solidly ON middle jar rim (top Y=1.120, zero mid-air float)
    const dipCup = getBounds(nodes.get("back_shower_dipper_cup_M_r7_dark_teak")!);
    const dipHdl = getBounds(nodes.get("back_shower_dipper_handle_M_r7_bamboo")!);
    expect(dipCup.min[1]).toBeGreaterThanOrEqual(1.1);
    expect(dipCup.min[1]).toBeLessThanOrEqual(1.124);
    expect(dipHdl.min[1]).toBeGreaterThanOrEqual(1.11);
    expect(dipHdl.min[1]).toBeLessThanOrEqual(1.128);

    // 7. Covered ox cart has continuous woven rattan hood & real scanned/Poly Haven cargo
    for (const oxPart of [
      "fs_ox_cart_real_rattan_M_r7_rattan",
      "fs_ox_cart_real_bamboo_M_r7_bamboo",
      "r6_ox_cart_crate",
      "r6_ox_cart_sack_0",
      "r6_ox_cart_basket",
    ]) {
      expect(nodes.has(oxPart), oxPart).toBe(true);
    }

    // 8. Round 9 roadside shop realism, UV integrity, grounding & zero-cartoon anti-regression checks:
    // 8a. ZERO textured meshes anywhere in `ep1_area_village.glb` may lose `TEXCOORD_0`!
    const missingUvs: string[] = [];
    for (const n of nodes.values()) {
      const mesh = n.getMesh();
      if (!mesh || n.getName() === "vroad_culvert_bore") continue;
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMaterial()?.getBaseColorTexture() && !prim.getAttribute("TEXCOORD_0")) {
          missingUvs.push(`${n.getName()}(${prim.getMaterial()?.getName()})`);
        }
      }
    }
    expect(missingUvs, `Textured meshes missing TEXCOORD_0: ${missingUvs.join(", ")}`).toEqual([]);

    // 8b. ALL 7 furnished shops retain crisp branded `M_vroad_goods_labels` + `TEXCOORD_0` (plus Shop 1 CRT static)
    for (const idx of [0, 1, 2, 3, 5, 6, 7]) {
      const lbl = nodes.get(`vroad_goods_${idx}_label`);
      expect(lbl, `Shop ${idx} label mesh`).toBeTruthy();
      const prim = lbl!.getMesh()!.listPrimitives()[0];
      expect(prim.getMaterial()?.getName()).toBe("M_vroad_goods_labels");
      expect(prim.getAttribute("TEXCOORD_0")?.getCount() ?? 0).toBeGreaterThan(100);
    }
    const crtPrim = nodes.get("vroad_goods_1_crt_static")?.getMesh()?.listPrimitives()[0];
    expect(crtPrim?.getMaterial()?.getName()).toBe("M_vroad_goods_crt_static");
    expect(crtPrim?.getAttribute("TEXCOORD_0")?.getCount() ?? 0).toBeGreaterThan(0);

    // 8c. Awkward spread-out European tea sets, floral jugs & Victorian floral oil lamps removed from roadside shops
    for (const removed of [
      "vroad_shop_0_ph_tea_set_01",
      "vroad_shop_0_ph_vintage_oil_lamp",
      "vroad_shop_1_ph_tea_set_01",
      "vroad_shop_1_ph_jug_01",
      "vroad_shop_3_ph_tea_set_01",
      "vroad_shop_3_ph_jug_01",
      "vroad_shop_4_ph_vintage_oil_lamp",
      "vroad_shop_5_ph_vintage_oil_lamp",
    ]) {
      expect(nodes.has(removed), `${removed} should be removed`).toBe(false);
    }

    // 8d. Compact authentic Khmer stoneware tea trays rest flush & squarely inside Shop 3 & Shop 4 veranda tables
    for (const [trayNode, tblNode] of [
      ["r6_shop3_porch_tray_M_r7_rattan", "vroad_shop_3_ph_wooden_table_02"],
      ["r6_shop4_porch_tray_M_r7_dark_teak", "vroad_shop_4_ph_wooden_table_02"],
    ]) {
      const tb = getBounds(nodes.get(trayNode)!);
      const wb = getBounds(nodes.get(tblNode)!);
      expect(Math.abs(tb.min[1] - wb.max[1]), `${trayNode} grounded`).toBeLessThanOrEqual(0.006);
      expect(tb.min[0]).toBeGreaterThan(wb.min[0] + 0.05);
      expect(tb.max[0]).toBeLessThan(wb.max[0] - 0.05);
      expect(tb.min[2]).toBeGreaterThan(wb.min[2] + 0.05);
      expect(tb.max[2]).toBeLessThan(wb.max[2] - 0.05);
    }
    expect(nodes.has("r6_shop1_coffee_tray_M_r7_dark_teak")).toBe(true);
    expect(nodes.has("r6_shop1_coffee_tray_M_r7_stoneware_bowl")).toBe(true);

    // 8e. ALL 8 shops have real photogrammetry `jar_plain.glb` rain jars + rim-grounded lids (no procedural glaze jars)
    for (let idx = 0; idx < 8; idx++) {
      expect(nodes.has(`vroad_goods_${idx}_shop_glaze`), `old shop ${idx} rain jar`).toBe(false);
      const jarB = getBounds(nodes.get(`r6_shop_${idx}_rain_jar`)!);
      const lidB = getBounds(nodes.get(`r6_shop_${idx}_rain_lid_M_r7_aged_planks`)!);
      expect(Math.abs(lidB.min[1] - jarB.max[1]), `Shop ${idx} rain lid flush`).toBeLessThanOrEqual(
        0.008,
      );
    }

    // 8f. Hero Noodle Cart, Barber/Salon oxblood leather chairs & Draped Bench Krama present
    for (const heroNode of [
      "r6_noodle_cart_M_r7_aged_planks",
      "r6_noodle_cart_M_r7_honed_steel",
      "r6_noodle_cart_M_r7_roast_meat",
      "r6_noodle_cart_M_r7_stoneware_bowl",
      "r6_barber_chair_0_M_r7_oxblood_leather",
      "r6_barber_chair_1_M_r7_oxblood_leather",
      "r6_salon_chair_M_r7_oxblood_leather",
      "r6_salon_chair_M_r7_forged_iron",
      "r6_salon_bench_krama_M_r7_krama_real",
    ]) {
      expect(nodes.has(heroNode), heroNode).toBe(true);
    }
    // Tailor's krama fabric bolts remain inside Shop 7 (Z < 44.5) with intact UVs; veranda bench uses draped `r6_salon_bench_krama`
    const salonKrama = getBounds(nodes.get("vroad_goods_7_shop_krama")!);
    expect(salonKrama.max[2]).toBeLessThan(44.5);

    // 9. Round 10 visual polish, organization & zero-bug anti-regression checks (Images 1–9 + extra branding):
    // 9a. Image 6: ZERO deformed horizontal `broom.glb` scans remain anywhere in the Village Scene!
    for (const badBroom of [
      "broom.002",
      "house_broom_5",
      "broom.004",
      "fs_kitchen_broom_13",
      "vroad_shop_2_broom",
      "vroad_shop_5_broom",
      "vroad_shop_6_broom",
      "vroad_shop_7_broom",
    ]) {
      expect(nodes.has(badBroom), `${badBroom} should be removed`).toBe(false);
    }

    // 9b. Image 5: Kitchen horizontal firewood branches removed & whole-kitchen realism upgrades present
    expect(nodes.has("r6_kitchen_stack_branch_a")).toBe(false);
    expect(nodes.has("r6_kitchen_stack_branch_b")).toBe(false);
    for (const kitNode of [
      "r6_kitchen_enamel_pot",
      "r6_kitchen_pantry_crate",
      "r6_kitchen_krama",
      "r6_kitchen_noodles_M_r7_indomie_carton",
      "r6_kitchen_noodles_M_r7_noodle_indomie",
    ]) {
      expect(nodes.has(kitNode), kitNode).toBe(true);
    }

    // 9c. Image 7: Yay Mey & Stair/Loom room clipping floor mess & flat legacy peg silks removed
    for (const removedClutter of [
      "r6_yaymey_silk_basket",
      "r6_yaymey_silk_basket_lid",
      "dress_loom_silk_0_nr_silk",
      "dress_loom_silk_2_nr_silk",
    ]) {
      expect(nodes.has(removedClutter), `${removedClutter} should be removed`).toBe(false);
    }
    expect(nodes.has("r6_yaymey_closed_basket")).toBe(true);

    // 9d. Image 1: Shop 3 Grocery organized produce rack, aligned baskets & cartons (old crooked baskets removed!)
    expect(nodes.has("vroad_goods_3_basket")).toBe(false);
    for (const grocNode of [
      "r6_grocery_produce_rack_M_r7_dark_teak",
      "r6_grocery_produce_rack_M_r7_indomie_carton",
      "r6_grocery_basket_limes",
      "r6_grocery_basket_onions",
      "r6_grocery_basket_ginger",
    ]) {
      expect(nodes.has(grocNode), grocNode).toBe(true);
    }

    // 9e. Image 3: Shop 0 Noodle Shop real 3D instant noodle packs, photo broth bowl & interior stock cartons
    for (const noodleNode of [
      "r6_noodle_cart_M_r7_noodle_indomie",
      "r6_noodle_cart_M_r7_noodle_haohao",
      "r6_noodle_table_props_M_r7_kuyteav_broth",
      "r6_noodle_table_props_M_r7_noodle_indomie",
      "r6_noodle_interior_stock_M_r7_indomie_carton",
    ]) {
      expect(nodes.has(noodleNode), noodleNode).toBe(true);
    }

    // 9f. Image 4: Shop 2 Motor Shop hero weathered PBR compressor & zero-bug oil crate + draped cloth
    for (const motoNode of [
      "r6_moto_compressor_M_r7_moto_red_metal",
      "r6_moto_compressor_M_r7_moto_blue_metal",
      "r6_moto_oil_crate",
      "r6_moto_oil_can",
      "r6_moto_rag_M_r7_oily_cloth",
    ]) {
      expect(nodes.has(motoNode), motoNode).toBe(true);
    }

    // 9g. Bonus real vintage Cambodian enamel advertising signs mounted across shops
    for (const signNode of [
      "r6_shop_0_brand_signs_M_r7_sign_indomie_haohao",
      "r6_shop_2_brand_signs_M_r7_sign_castrol_2t",
      "r6_shop_3_brand_signs_M_r7_sign_coca_cola",
      "r6_shop_6_brand_signs_M_r7_sign_colgate_panadol",
    ]) {
      expect(nodes.has(signNode), signNode).toBe(true);
    }

    // 10. Round 11–12 photorealistic shop hero upgrades, removals, kitchen roof/floor fixes & attic fixes:
    for (const removedNode of [
      "r6_salon_dress_form_M_r7_cotton_real",
      "r6_salon_dress_form_M_r7_hol_silk_real",
      "r6_salon_tailor_shears_M_r7_brushed_steel",
      "r6_salon_tailor_shears_M_r7_sewing_japanned",
      "r6_yaymey_water_jar",
      "standing_picture_frame_01.001",
      "r6_attic_gables_M_ep1_colonial_weatherboard_001",
      "fs_kitchen_inside_rk_soot",
      "kitchen_drawer",
      "interact_kitchen_drawer",
      "r6_kitchen_brass_pan",
    ]) {
      expect(nodes.has(removedNode), `${removedNode} should be removed`).toBe(false);
    }
    for (const r11Node of [
      "r6_barber_scissors_0_M_r7_brushed_steel",
      "r6_barber_scissors_1_M_r7_brushed_steel",
      "r6_salon_scissors_0_M_r7_brushed_steel",
      "r6_grocery_balance_scale_M_r7_antique_brass",
      "r6_grocery_balance_scale_M_r7_dark_teak",
      "r6_salon_sewing_machine_M_r7_sewing_japanned",
      "r6_salon_sewing_machine_M_r7_brushed_steel",
      "r6_salon_sewing_machine_M_r7_forged_iron",
      "r6_salon_sewing_machine_M_r7_krama_real",
      "r6_shop_5_towels_M_r7_barber_towel",
      "r6_shop_6_towels_M_r7_barber_towel",
      "r6_shop_7_towels_M_r7_barber_towel",
      "r6_kitchen_roof_M_r7_dark_teak",
      "r6_kitchen_roof_M_r7_bamboo",
      "r6_kitchen_roof_M_r7_kitchen_thatch_under",
      "gable_-6",
      "gable_6",
      "r5_attic_props_M_hr_dark_teak",
      "r5_attic_props_M_hp_pillow_gingham",
    ]) {
      expect(nodes.has(r11Node), r11Node).toBe(true);
    }
  });
});
