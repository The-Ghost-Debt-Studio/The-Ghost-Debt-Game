import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import { RealisticPropLibrary, buildRealisticBottle } from "@/shared/RealisticKhmerProps";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import {
  Ep1BrandLibrary,
  VILLAGE_SHOP_GOODS_ATLAS_URL,
  addBrandedBottleProp,
  addBrandedBoxProp,
  addFlatPrintedProp,
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type PropBuilderContext,
} from "./VillageBrandLibrary";

export interface VillageKhmerPropsResult {
  root: TransformNode;
  meshes: Mesh[];
  swappedMaterials: number;
  propCount: number;
  dispose: () => void;
}

/**
 * Upgrades the entire Episode 1 Village scene with authentic 1990s–2000s
 * Cambodian and non-Thai regional product branding:
 *
 * 1. **All 8 Roadside Shops & Well Goods (`M_vroad_goods_labels`)**:
 *    Replaces the procedural Canvas2D label sheet with the 2048×2048
 *    `T_village_shop_goods_real.webp` atlas (all 32 WRAP + 32 FACE cells:
 *    Angkor Beer, Ngov Heng Kampot Fish Sauce, Maggi, Chin-Su, Knife Oil,
 *    Fanta, Coca-Cola, Longevity Milk, Nescafé, Brylcreem, Eagle Brand Oil,
 *    Agnesia, Sunsilk, Pearl River Vinegar, Ayam Sardines, Castrol 2T, Caltex,
 *    Nin Jiom Pei Pa Koa, Florida Water, Coats Thread, White Rabbit, Milo,
 *    Lee Kum Kee, Three Crabs, Sunflower Jasmine Tea, Danisa, Eveready, Shell,
 *    Kara Coconut, Crème Nivéa, Dettol, Marlboro, State Express 555, Elephant
 *    Matches, Hảo Hảo, Indomie, Imperial Leather, OMO, Yeo's, Colgate,
 *    Panadol, Gillette, TDK/Sony Cassettes, Khong Guan, LyLy, Oishi, Bigen,
 *    NGK Spark Plugs, Casio F-91W, plus authentic Khmer shop signs).
 *
 * 2. **Shop Newspapers & Village Water Bottles**:
 *    - `M_vroad_shop_news` → Rasmei Kampuchea newspaper
 *    - `M_rv_bottle_label` → Vital Premium Water (Cambodia)
 *
 * 3. **Village House Interior Rooms, Kitchen Wing & Courtyard Well**:
 *    Adds realistic multi-part 3D real-branded household items across every
 *    room while keeping every `interact_*` pickup & collider completely clear:
 *    - Bathroom shelf & floor
 *    - Separate stilt Kitchen wing (back edge of prep table, both wall shelves, stove floor)
 *    - Main Hall (Chinese tea table & hall wall shelf)
 *    - Yay Mey's bedroom shelf
 *    - Vuthy's bedroom desk
 *    - Uncle Sok's study desk (parented directly to `deskNode` at local y = 0.765)
 *    - Washing / store room crates & shelves
 *    - Courtyard brick well stool
 *
 * STRICT ZERO-THAILAND POLICY: zero Thai brands, zero Thai script anywhere.
 */
export function buildVillageKhmerProps(
  scene: Scene,
  sokDeskNode?: TransformNode | null,
  maxLights = 8,
): VillageKhmerPropsResult {
  const root = new TransformNode("village_khmer_props_root", scene);
  const lib = new Ep1BrandLibrary(scene, "village_khmer", maxLights);
  const realLib = new RealisticPropLibrary(scene, "vkhmer_real", maxLights);
  const swappedTextures: Texture[] = [];
  let swappedMaterials = 0;

  const swap = (
    matName: string,
    url: string,
    opts?: Parameters<typeof swapMaterialAlbedoTexture>[3],
  ) => {
    const tex = swapMaterialAlbedoTexture(scene, matName, url, opts);
    if (tex) {
      swappedTextures.push(tex);
      swappedMaterials++;
    }
  };

  // 1. Replace the village roadside shop goods atlas, shop newspapers, and bottle labels
  swap("M_vroad_goods_labels", VILLAGE_SHOP_GOODS_ATLAS_URL, {
    albedoColor: new Color3(0.95, 0.94, 0.91),
    roughness: 0.54,
    anisotropy: 8,
    defaultInvertY: false,
  });
  swap("M_vroad_shop_news", studioBrandTextureUrl("rasmei_newspaper"), {
    albedoColor: new Color3(0.86, 0.82, 0.74),
    roughness: 0.9,
    defaultInvertY: false,
  });
  swap("M_rv_bottle_label", villageBrandTextureUrl("vital_water_label"), {
    albedoColor: new Color3(0.92, 0.94, 0.96),
    roughness: 0.42,
    defaultInvertY: false,
  });

  const worldMeshes: Mesh[] = [];
  const deskMeshes: Mesh[] = [];
  const ctx: PropBuilderContext = { scene, lib, parent: root, meshes: worldMeshes };
  let propCount = 0;

  // =========================================================================
  // A. VILLAGE HOUSE BATHROOM (shelf at x = -7.83, y = 3.746, z = -31.70..-30.73)
  //    Existing shelf props: clay lamp (-31.635..-31.525), Florida Water bottle
  //    (-31.386..-31.314), soap dish (-31.083..-30.998).
  // =========================================================================
  addBrandedBottleProp(ctx, {
    name: "vh_bath_dettol",
    brand: "dettol_label",
    bodyHex: "#6a4218",
    capHex: "#1b6b3a",
    radius: 0.028,
    bodyHeight: 0.125,
    neckHeight: 0.026,
    neckRadius: 0.012,
    capHeight: 0.018,
    capRadius: 0.014,
    labelFrac: 0.64,
    x: -7.83,
    y: 3.746,
    z: -31.455,
    rotY: Math.PI / 2 + 0.14,
    bodyRoughness: 0.18,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_bath_agnesia",
    brand: "agnesia_powder",
    bodyHex: "#b82026",
    capHex: "#e6e0d4",
    radius: 0.027,
    bodyHeight: 0.128,
    capHeight: 0.018,
    capRadius: 0.023,
    labelFrac: 0.72,
    x: -7.83,
    y: 3.746,
    z: -31.235,
    rotY: Math.PI / 2 - 0.12,
    bodyRoughness: 0.42,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_bath_sunsilk",
    brand: "sunsilk_shampoo",
    bodyHex: "#151518",
    capHex: "#d63b7a",
    radius: 0.03,
    bodyHeight: 0.148,
    neckHeight: 0.022,
    neckRadius: 0.014,
    capHeight: 0.024,
    capRadius: 0.017,
    labelFrac: 0.68,
    x: -7.83,
    y: 3.746,
    z: -31.145,
    rotY: Math.PI / 2,
    bodyRoughness: 0.28,
  });
  propCount++;

  // OMO laundry detergent carton seated cleanly ON TOP of the wooden bathroom duckboard (y = 2.574)
  addBrandedBoxProp(ctx, {
    name: "vh_bath_omo_box",
    brand: "omo_detergent",
    bodyHex: "#1c4894",
    width: 0.17,
    height: 0.22,
    depth: 0.075,
    x: -7.52,
    y: 2.574,
    z: -31.6,
    rotY: 0.42,
    roughness: 0.56,
  });
  propCount++;

  // =========================================================================
  // B. VILLAGE KITCHEN WING (prep table back edge & wall shelves)
  //    Interactables stay completely clear:
  //    betel (24.87, -16.35), areca (24.35, -16.35), oil (23.90, -16.35)
  // =========================================================================
  addBrandedBottleProp(ctx, {
    name: "vh_kit_kampot_fish_sauce",
    brand: "kampot_fish_sauce",
    bodyHex: "#2e1206",
    capHex: "#c8241c",
    radius: 0.034,
    bodyHeight: 0.165,
    neckHeight: 0.068,
    neckRadius: 0.013,
    capHeight: 0.016,
    capRadius: 0.015,
    labelFrac: 0.56,
    x: 24.12,
    y: 2.92,
    z: -16.54,
    rotY: 0.12,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_maggi",
    brand: "maggi_seasoning",
    bodyHex: "#1c120a",
    capHex: "#e8bc28",
    radius: 0.028,
    bodyHeight: 0.12,
    neckHeight: 0.056,
    neckRadius: 0.011,
    capHeight: 0.016,
    capRadius: 0.013,
    labelFrac: 0.62,
    x: 24.54,
    y: 2.92,
    z: -16.54,
    rotY: -0.15,
    bodyRoughness: 0.18,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_chinsu_chili",
    brand: "chinsu_chili_label",
    bodyHex: "#a81812",
    capHex: "#c42018",
    radius: 0.028,
    bodyHeight: 0.135,
    neckHeight: 0.044,
    neckRadius: 0.012,
    capHeight: 0.018,
    capRadius: 0.013,
    labelFrac: 0.6,
    x: 24.66,
    y: 2.92,
    z: -16.52,
    rotY: 0.25,
    bodyRoughness: 0.24,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_kit_matches",
    brand: "matchbox_label",
    edgeHex: "#8d6230",
    width: 0.056,
    thickness: 0.016,
    depth: 0.038,
    x: 23.78,
    y: 2.92,
    z: -16.52,
    rotY: 0.35,
    roughness: 0.64,
  });
  propCount++;

  // Lower kitchen wall shelf (y = 3.405, z = -22.42; clear of jars at x = 23.1 & 23.8)
  addBrandedBottleProp(ctx, {
    name: "vh_kit_knife_oil",
    brand: "knife_oil_label",
    bodyHex: "#d4981c",
    capHex: "#c8241c",
    radius: 0.046,
    bodyHeight: 0.19,
    neckHeight: 0.05,
    neckRadius: 0.018,
    capHeight: 0.018,
    capRadius: 0.02,
    labelFrac: 0.54,
    x: 22.1,
    y: 3.405,
    z: -22.42,
    rotY: 0.08,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_longevity_milk",
    brand: "longevity_milk",
    bodyHex: "#d2cec4",
    capHex: "#c6c2b8",
    radius: 0.037,
    bodyHeight: 0.082,
    capHeight: 0.004,
    capRadius: 0.0375,
    bodyMetallic: 0.72,
    capMetallic: 0.8,
    labelFrac: 0.88,
    x: 22.64,
    y: 3.405,
    z: -22.42,
    rotY: -0.1,
    bodyRoughness: 0.34,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_ayam_sardines",
    brand: "ayam_sardines",
    bodyHex: "#c8241c",
    capHex: "#c8c4b8",
    radius: 0.036,
    bodyHeight: 0.105,
    capHeight: 0.004,
    capRadius: 0.0365,
    bodyMetallic: 0.65,
    capMetallic: 0.8,
    labelFrac: 0.86,
    x: 22.84,
    y: 3.405,
    z: -22.42,
    rotY: 0.16,
    bodyRoughness: 0.36,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kit_ajinomoto",
    brand: "ajinomoto_msg",
    bodyHex: "#d8221e",
    width: 0.115,
    height: 0.155,
    depth: 0.036,
    x: 23.44,
    y: 3.405,
    z: -22.43,
    rotY: 0.04,
    roughness: 0.36,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_three_crabs",
    brand: "three_crabs_sauce",
    bodyHex: "#3a1608",
    capHex: "#1c5828",
    radius: 0.034,
    bodyHeight: 0.165,
    neckHeight: 0.064,
    neckRadius: 0.013,
    capHeight: 0.016,
    capRadius: 0.015,
    labelFrac: 0.56,
    x: 24.16,
    y: 3.405,
    z: -22.42,
    rotY: -0.12,
    bodyRoughness: 0.18,
  });
  propCount++;

  // Upper kitchen wall shelf (y = 3.955, z = -22.42; clear of pots/jars at x = 22.4 & 23.5)
  addBrandedBottleProp(ctx, {
    name: "vh_kit_milo_tin",
    brand: "milo_tin_label",
    bodyHex: "#1b7838",
    capHex: "#1b7838",
    radius: 0.052,
    bodyHeight: 0.142,
    capHeight: 0.012,
    capRadius: 0.053,
    bodyMetallic: 0.55,
    capMetallic: 0.45,
    labelFrac: 0.84,
    x: 22.06,
    y: 3.955,
    z: -22.42,
    rotY: 0.1,
    bodyRoughness: 0.34,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kit_haohao_noodles",
    brand: "haohao_noodles",
    bodyHex: "#c6201c",
    width: 0.135,
    height: 0.102,
    depth: 0.032,
    x: 22.84,
    y: 3.955,
    z: -22.42,
    rotY: -0.08,
    roughness: 0.38,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kit_indomie_noodles",
    brand: "indomie_pack",
    bodyHex: "#e6b824",
    width: 0.135,
    height: 0.102,
    depth: 0.032,
    x: 23.08,
    y: 3.955,
    z: -22.42,
    rotY: 0.1,
    roughness: 0.38,
  });
  propCount++;

  // Note: Kitchen house's vintage Caltex Home Kerosine tin (`r6_kitchen_caltex_tin`) is now
  // authored directly in `ep1_area_village.glb` on Poly Haven's dented `oil_tin` 3D model
  // with photographic Caltex patina + normal + ORM maps (replacing the old boxy primitive!).

  // =========================================================================
  // C. MAIN HALL — CHINESE TEA TABLE & HALL WALL SHELF
  //    Tea table: x = -4.921..-4.079, y = 3.003, z = -13.768..-12.932
  //    Red lacquer tea tray centered at (-4.50, -13.35), radius 0.254 m.
  //    All 4 items placed cleanly in the 4 outer corners with >= 7 cm clearance
  //    from the red tray rim, teapot, saucers, and table edges!
  //    Hall shelf: x = -2.95..-2.75, y = 3.74, z = -14.407..-12.807
  //    (clear of calendar -13.34..-13.04, lime -13.46..-13.35, satra -13.81..-13.50, oil -14.05..-13.96)
  // =========================================================================
  addBrandedBottleProp(ctx, {
    name: "vh_hall_jasmine_tea",
    brand: "jasmine_tea_tin",
    bodyHex: "#d69a24",
    capHex: "#b87a1c",
    radius: 0.038,
    bodyHeight: 0.118,
    capHeight: 0.015,
    capRadius: 0.039,
    bodyMetallic: 0.62,
    capMetallic: 0.72,
    labelFrac: 0.82,
    x: -4.165,
    y: 3.003,
    z: -13.025,
    rotY: -0.45,
    bodyRoughness: 0.34,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_hall_danisa_tin",
    brand: "danisa_tin_lid",
    lidBrand: "danisa_tin_lid",
    bodyHex: "#1c3670",
    capHex: "#203e80",
    radius: 0.072,
    bodyHeight: 0.046,
    capHeight: 0.01,
    capRadius: 0.074,
    bodyMetallic: 0.58,
    capMetallic: 0.65,
    labelFrac: 0.78,
    x: -4.81,
    y: 3.003,
    z: -13.66,
    rotY: 0.35,
    bodyRoughness: 0.34,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_hall_khong_guan",
    brand: "khong_guan_tin",
    bodyHex: "#a81d1a",
    width: 0.118,
    height: 0.128,
    depth: 0.118,
    x: -4.185,
    y: 3.003,
    z: -13.66,
    rotY: 0.14,
    roughness: 0.38,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_hall_rasmei_paper",
    brand: "rasmei_newspaper",
    edgeHex: "#d4c8ae",
    width: 0.2,
    thickness: 0.007,
    depth: 0.14,
    x: -4.77,
    y: 3.003,
    z: -13.06,
    rotY: -Math.PI / 4,
    roughness: 0.88,
  });
  propCount++;

  // Hall wall shelf (clear of calendar, tax receipt, lime pot, satra manuscripts & oil bottle)
  addBrandedBottleProp(ctx, {
    name: "vh_hall_nescafe",
    brand: "nescafe_label",
    bodyHex: "#28140a",
    capHex: "#c21e1a",
    radius: 0.036,
    bodyHeight: 0.132,
    neckHeight: 0.016,
    neckRadius: 0.028,
    capHeight: 0.022,
    capRadius: 0.031,
    labelFrac: 0.68,
    x: -2.84,
    y: 3.74,
    z: -12.92,
    rotY: Math.PI / 2,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_hall_nin_jiom",
    brand: "nin_jiom_box",
    bodyHex: "#9e1c1a",
    width: 0.062,
    height: 0.148,
    depth: 0.062,
    x: -2.84,
    y: 3.74,
    z: -14.18,
    rotY: Math.PI / 2 - 0.12,
    roughness: 0.48,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_hall_tiger_balm",
    brand: "tiger_balm_label",
    lidBrand: "tiger_balm_label",
    bodyHex: "#d8cdb4",
    capHex: "#b8281c",
    radius: 0.02,
    bodyHeight: 0.026,
    capHeight: 0.01,
    capRadius: 0.02,
    capMetallic: 0.55,
    labelFrac: 0.72,
    x: -2.84,
    y: 3.74,
    z: -13.89,
    rotY: Math.PI / 2,
    bodyRoughness: 0.22,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_hall_eveready_a",
    brand: "eveready_battery",
    bodyHex: "#1c2d68",
    capHex: "#c4c4c4",
    radius: 0.016,
    bodyHeight: 0.058,
    capHeight: 0.005,
    capRadius: 0.007,
    capMetallic: 0.85,
    labelFrac: 0.88,
    x: -2.84,
    y: 3.74,
    z: -14.31,
    rotY: Math.PI / 2,
    bodyRoughness: 0.36,
  });
  addBrandedBottleProp(ctx, {
    name: "vh_hall_eveready_b",
    brand: "eveready_battery",
    bodyHex: "#1c2d68",
    capHex: "#c4c4c4",
    radius: 0.016,
    bodyHeight: 0.058,
    capHeight: 0.005,
    capRadius: 0.007,
    capMetallic: 0.85,
    labelFrac: 0.88,
    x: -2.84,
    y: 3.74,
    z: -14.355,
    rotY: Math.PI / 2 + 0.4,
    bodyRoughness: 0.36,
  });
  propCount++;

  // =========================================================================
  // D. YAY MEY'S REBUILT CARVED WALL SHRINE & MEDICINE SHELF
  //    Shelf surface: x = 5.69..5.94, y = 4.072, z = -14.62..-13.76
  //    Rebuilt shrine items: `r6_yaymey_vase` (z=-14.42), prayer beads (z=-14.18),
  //    `r6_yaymey_censer` (z=-14.00), folded palm-leaf mantra (z=-13.85).
  //    Dark smoky antique apothecary glass so bottles blend naturally in lantern light!
  // =========================================================================
  buildRealisticBottle(scene, realLib, root, worldMeshes, {
    name: "vh_ym_florida_water",
    brand: "florida_water_label",
    silhouette: "tonic",
    glassHex: "#123820",
    glassAlpha: 0.72,
    glassRoughness: 0.18,
    liquidHex: "#1c4a2b",
    liquidFill: 0.72,
    capHex: "#876c34",
    capMetallic: 0.72,
    height: 0.138,
    radius: 0.021,
    pos: new Vector3(5.82, 4.072, -14.545),
    rotY: -Math.PI / 2 + 0.15,
  });
  propCount++;

  buildRealisticBottle(scene, realLib, root, worldMeshes, {
    name: "vh_ym_eagle_oil",
    brand: "eagle_oil_label",
    silhouette: "apothecary",
    glassHex: "#143a1d",
    glassAlpha: 0.74,
    glassRoughness: 0.18,
    liquidHex: "#184723",
    liquidFill: 0.68,
    capHex: "#856a32",
    capMetallic: 0.7,
    height: 0.09,
    radius: 0.016,
    pos: new Vector3(5.81, 4.072, -14.305),
    rotY: -Math.PI / 2 - 0.18,
  });
  propCount++;

  buildRealisticBottle(scene, realLib, root, worldMeshes, {
    name: "vh_ym_nin_jiom",
    brand: "nin_jiom_bottle",
    silhouette: "apothecary",
    glassHex: "#261408",
    glassAlpha: 0.82,
    glassRoughness: 0.18,
    liquidHex: "#140803",
    liquidFill: 0.76,
    capHex: "#6a1b14",
    capMetallic: 0.3,
    height: 0.122,
    radius: 0.02,
    pos: new Vector3(5.82, 4.072, -14.245),
    rotY: -Math.PI / 2 + 0.12,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_ym_nivea",
    brand: "nivea_tin_lid",
    lidBrand: "nivea_tin_lid",
    bodyHex: "#142240",
    capHex: "#162648",
    radius: 0.03,
    bodyHeight: 0.013,
    capHeight: 0.006,
    capRadius: 0.031,
    bodyMetallic: 0.48,
    capMetallic: 0.55,
    labelFrac: 0.78,
    x: 5.79,
    y: 4.072,
    z: -14.098,
    rotY: -Math.PI / 2 + 0.24,
    bodyRoughness: 0.44,
  });
  propCount++;

  // =========================================================================
  // E. VUTHY'S BEDROOM TABLE (x = -4.45..-3.35, y = 2.85, z = -21.80..-21.20)
  //    Keeping oil lamp (-4.34..-4.16, -21.74..-21.56), books (-4.12..-3.40, -21.63..-21.47),
  //    ledger, letter, ink pot, coins, and purse (-3.51..-3.39, -21.75..-21.65) clear!
  // =========================================================================
  addBrandedBottleProp(ctx, {
    name: "vh_vuthy_hero_ink",
    brand: "hero_ink_label",
    bodyHex: "#1a202c",
    capHex: "#181a1e",
    radius: 0.022,
    bodyHeight: 0.048,
    neckHeight: 0.012,
    neckRadius: 0.013,
    capHeight: 0.014,
    capRadius: 0.015,
    labelFrac: 0.76,
    x: -4.32,
    y: 2.85,
    z: -21.46,
    rotY: 0.3,
    bodyRoughness: 0.16,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_vuthy_555_pack",
    brand: "state_express_555",
    edgeHex: "#142a66",
    width: 0.056,
    thickness: 0.022,
    depth: 0.088,
    x: -4.24,
    y: 2.85,
    z: -21.26,
    rotY: -0.35,
    roughness: 0.44,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_vuthy_rooster_mug",
    brand: "rooster_mug",
    bodyHex: "#ece8dc",
    capHex: "#dcd6c8",
    radius: 0.04,
    bodyHeight: 0.092,
    capHeight: 0.002,
    capRadius: 0.036,
    labelFrac: 0.78,
    x: -4.33,
    y: 2.85,
    z: -21.34,
    rotY: 0.8,
    bodyRoughness: 0.22,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_vuthy_koh_paper",
    brand: "koh_newspaper",
    edgeHex: "#cfc4ac",
    width: 0.22,
    thickness: 0.007,
    depth: 0.12,
    x: -3.82,
    y: 2.85,
    z: -21.72,
    rotY: -0.06,
    roughness: 0.88,
  });
  propCount++;

  // =========================================================================
  // F. UNCLE SOK'S STUDY DESK (parented to deskModels.desk at local y = 0.765)
  // =========================================================================
  if (sokDeskNode) {
    const deskCtx: PropBuilderContext = {
      scene,
      lib,
      parent: sokDeskNode,
      meshes: deskMeshes,
    };
    const deskTopY = 0.765;

    addBrandedBottleProp(deskCtx, {
      name: "vh_sok_hero_ink",
      brand: "hero_ink_label",
      bodyHex: "#141a24",
      capHex: "#121418",
      radius: 0.023,
      bodyHeight: 0.05,
      neckHeight: 0.012,
      neckRadius: 0.014,
      capHeight: 0.015,
      capRadius: 0.016,
      labelFrac: 0.76,
      x: -0.44,
      y: deskTopY,
      z: -0.32,
      rotY: 0.22,
      bodyRoughness: 0.16,
    });
    propCount++;

    addFlatPrintedProp(deskCtx, {
      name: "vh_sok_pelikan_eraser",
      brand: "pelikan_eraser",
      edgeHex: "#d45848",
      width: 0.054,
      thickness: 0.011,
      depth: 0.022,
      x: -0.34,
      y: deskTopY,
      z: -0.28,
      rotY: -0.4,
      roughness: 0.78,
    });
    propCount++;

    addFlatPrintedProp(deskCtx, {
      name: "vh_sok_airmail_envelope",
      brand: "cambodia_stamp",
      edgeHex: "#d8ccb0",
      width: 0.18,
      thickness: 0.004,
      depth: 0.115,
      x: 0.36,
      y: deskTopY,
      z: -0.3,
      rotY: 0.18,
      roughness: 0.84,
    });
    propCount++;

    addBrandedBottleProp(deskCtx, {
      name: "vh_sok_brylcreem",
      brand: "brylcreem_label",
      bodyHex: "#b81e24",
      capHex: "#b81e24",
      radius: 0.032,
      bodyHeight: 0.052,
      capHeight: 0.016,
      capRadius: 0.033,
      labelFrac: 0.78,
      x: 0.44,
      y: deskTopY,
      z: 0.3,
      rotY: -0.5,
      bodyRoughness: 0.3,
    });
    propCount++;
  }

  // =========================================================================
  // G. WASHING / STORE ROOM (solid lidded wooden crate `wash_room_crate_1_lid` behind altar)
  //    Lid bounds: x = -2.819..-1.997, y = 3.144, z = -21.904..-21.452
  //    Beeswax candle bundle & lit saucer occupy x = -2.37..-2.10, z = -21.67..-21.54;
  //    place oil can & bottles neatly on the open left half well inset from edges!
  // =========================================================================
  addBrandedBottleProp(ctx, {
    name: "vh_store_castrol_2t",
    brand: "castrol_2t_tin",
    bodyHex: "#1c4a28",
    capHex: "#c8241c",
    radius: 0.05,
    bodyHeight: 0.172,
    neckHeight: 0.012,
    neckRadius: 0.016,
    capHeight: 0.014,
    capRadius: 0.018,
    bodyMetallic: 0.6,
    labelFrac: 0.84,
    x: -2.66,
    y: 3.144,
    z: -21.67,
    rotY: 0.35,
    bodyRoughness: 0.38,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_store_angkor_beer_a",
    brand: "angkor_beer_label",
    bodyHex: "#3a1f0b",
    capHex: "#c9a038",
    radius: 0.034,
    bodyHeight: 0.16,
    neckHeight: 0.075,
    neckRadius: 0.013,
    capHeight: 0.008,
    capRadius: 0.014,
    capMetallic: 0.82,
    labelFrac: 0.52,
    x: -2.49,
    y: 3.144,
    z: -21.73,
    rotY: -0.25,
    bodyRoughness: 0.14,
  });
  addBrandedBottleProp(ctx, {
    name: "vh_store_angkor_beer_b",
    brand: "angkor_beer_label",
    bodyHex: "#3a1f0b",
    capHex: "#c9a038",
    radius: 0.034,
    bodyHeight: 0.16,
    neckHeight: 0.075,
    neckRadius: 0.013,
    capHeight: 0.008,
    capRadius: 0.014,
    capMetallic: 0.82,
    labelFrac: 0.52,
    x: -2.52,
    y: 3.144,
    z: -21.6,
    rotY: 0.45,
    bodyRoughness: 0.14,
  });
  propCount++;

  // =========================================================================
  // H. VILLAGE COURTYARD BRICK WELL (widened 0.78m x 0.38m washing bench `well_stool`
  //    centered at (-8.46, 0.432, 33.98), tangent to the brick well at yaw = -0.72 rad)
  // =========================================================================
  addBrandedBoxProp(ctx, {
    name: "vh_well_omo",
    brand: "omo_detergent",
    bodyHex: "#1c4894",
    width: 0.145,
    height: 0.185,
    depth: 0.068,
    x: -8.308,
    y: 0.432,
    z: 34.14,
    rotY: -0.6,
    roughness: 0.56,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_well_sunsilk",
    brand: "sunsilk_shampoo",
    bodyHex: "#151518",
    capHex: "#d63b7a",
    radius: 0.03,
    bodyHeight: 0.14,
    neckHeight: 0.02,
    neckRadius: 0.013,
    capHeight: 0.022,
    capRadius: 0.016,
    labelFrac: 0.68,
    x: -8.51,
    y: 0.432,
    z: 33.976,
    rotY: -1.07,
    bodyRoughness: 0.28,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_well_soap",
    brand: "imperial_leather",
    bodyHex: "#a81d1a",
    width: 0.056,
    height: 0.03,
    depth: 0.088,
    x: -8.62,
    y: 0.432,
    z: 33.813,
    rotY: -0.47,
    sides: "top",
    roughness: 0.5,
  });
  propCount++;

  // =========================================================================
  // I. OUTDOOR BAMBOO BED (`yard_kre`) — Authentic Cambodian evening yard goods
  //    Bamboo slat top y = 0.464 (x = 5.52..7.68, z = 0.255..1.745);
  //    woven `kantel` mat top y = 0.470 (x = 6.09..7.47, z = 0.48..1.48).
  //    (Glass Angkor Beer & Vital Water bottles are added in VillageRealisticUpgrades.)
  // =========================================================================
  addBrandedBoxProp(ctx, {
    name: "vh_kre_yeos_tea",
    brand: "yeos_chrysanthemum",
    bodyHex: "#d8a822",
    width: 0.058,
    height: 0.106,
    depth: 0.038,
    x: 5.94,
    y: 0.464,
    z: 0.88,
    rotY: 0.24,
    roughness: 0.56,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_danisa",
    brand: "danisa_tin_lid",
    lidBrand: "danisa_tin_lid",
    bodyHex: "#153674",
    capHex: "#1c438a",
    radius: 0.088,
    bodyHeight: 0.056,
    capHeight: 0.012,
    capRadius: 0.09,
    capMetallic: 0.55,
    labelFrac: 0.82,
    x: 6.48,
    y: 0.47,
    z: 1.18,
    rotY: -0.35,
    bodyRoughness: 0.34,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kre_khong_guan",
    brand: "khong_guan_tin",
    bodyHex: "#a81d1a",
    width: 0.118,
    height: 0.128,
    depth: 0.118,
    x: 6.82,
    y: 0.47,
    z: 1.24,
    rotY: 0.18,
    roughness: 0.38,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_sunflower_tea",
    brand: "jasmine_tea_tin",
    lidBrand: "jasmine_tea_tin",
    bodyHex: "#d49a1e",
    capHex: "#c62820",
    radius: 0.044,
    bodyHeight: 0.128,
    capHeight: 0.016,
    capRadius: 0.045,
    capMetallic: 0.45,
    labelFrac: 0.85,
    x: 7.14,
    y: 0.47,
    z: 1.14,
    rotY: -0.5,
    bodyRoughness: 0.36,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_rooster_mug_a",
    brand: "rooster_mug",
    bodyHex: "#ece6d8",
    capHex: "#d8d0be",
    radius: 0.038,
    bodyHeight: 0.088,
    capHeight: 0.004,
    capRadius: 0.036,
    labelFrac: 0.84,
    x: 7.04,
    y: 0.47,
    z: 0.96,
    rotY: 0.35,
    bodyRoughness: 0.24,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_rooster_mug_b",
    brand: "rooster_mug",
    bodyHex: "#ece6d8",
    capHex: "#d8d0be",
    radius: 0.038,
    bodyHeight: 0.088,
    capHeight: 0.004,
    capRadius: 0.036,
    labelFrac: 0.84,
    x: 7.22,
    y: 0.47,
    z: 0.92,
    rotY: -0.82,
    bodyRoughness: 0.24,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_kre_rasmei_paper",
    brand: "rasmei_newspaper",
    edgeHex: "#d4c8ae",
    width: 0.22,
    thickness: 0.008,
    depth: 0.16,
    x: 6.46,
    y: 0.47,
    z: 0.76,
    rotY: 0.22,
    roughness: 0.9,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kre_555_cigs",
    brand: "state_express_555",
    bodyHex: "#1c3368",
    width: 0.056,
    height: 0.024,
    depth: 0.086,
    x: 6.74,
    y: 0.47,
    z: 0.72,
    rotY: -0.32,
    sides: "top",
    roughness: 0.52,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kre_matches",
    brand: "matchbox_label",
    bodyHex: "#a8241c",
    width: 0.052,
    height: 0.017,
    depth: 0.036,
    x: 6.86,
    y: 0.47,
    z: 0.68,
    rotY: 0.42,
    sides: "top",
    roughness: 0.68,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_eagle_oil",
    brand: "eagle_oil_label",
    bodyHex: "#1c5828",
    capHex: "#c9a44c",
    radius: 0.018,
    bodyHeight: 0.068,
    neckHeight: 0.02,
    neckRadius: 0.008,
    capHeight: 0.012,
    capRadius: 0.009,
    capMetallic: 0.7,
    labelFrac: 0.72,
    x: 7.14,
    y: 0.47,
    z: 0.68,
    rotY: 0.15,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kre_tiger_balm",
    brand: "tiger_balm_label",
    lidBrand: "tiger_balm_label",
    bodyHex: "#d8cdb4",
    capHex: "#b8281c",
    radius: 0.02,
    bodyHeight: 0.026,
    capHeight: 0.01,
    capRadius: 0.02,
    capMetallic: 0.55,
    labelFrac: 0.72,
    x: 7.24,
    y: 0.47,
    z: 0.72,
    rotY: -0.45,
    bodyRoughness: 0.24,
  });
  propCount++;

  // =========================================================================
  // J. EXTRA 1990s–2000s REAL BRANDED PROPS ACROSS KITCHEN, SERVANTS' HUT
  //    & ROADSIDE SHOP VERANDA TABLES (STRICT ZERO-THAILAND POLICY!)
  // =========================================================================

  // J1. Kitchen House additional shelf & table pantry staples (exact clear gaps)
  addBrandedBottleProp(ctx, {
    name: "vh_kit_pearl_river_vinegar",
    brand: "pearl_river_vinegar",
    bodyHex: "#241108",
    capHex: "#c8241c",
    radius: 0.032,
    bodyHeight: 0.155,
    neckHeight: 0.062,
    neckRadius: 0.012,
    capHeight: 0.016,
    capRadius: 0.014,
    labelFrac: 0.58,
    x: 22.36,
    y: 3.405,
    z: -22.42,
    rotY: -0.06,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_kit_vital_water",
    brand: "vital_water_label",
    bodyHex: "#c8dce8",
    capHex: "#1c56a8",
    radius: 0.033,
    bodyHeight: 0.165,
    neckHeight: 0.032,
    neckRadius: 0.014,
    capHeight: 0.016,
    capRadius: 0.015,
    labelFrac: 0.42,
    x: 24.08,
    y: 3.955,
    z: -22.42,
    rotY: 0.12,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_kit_imperial_soap",
    brand: "imperial_leather",
    bodyHex: "#a81d1a",
    width: 0.056,
    height: 0.028,
    depth: 0.086,
    x: 24.3,
    y: 2.92,
    z: -16.53,
    rotY: 0.22,
    sides: "top",
    roughness: 0.52,
  });
  propCount++;

  // J2. Servants' Hut shelf gap (y = 2.393) & bamboo bed corner (y = 1.568)
  addBrandedBottleProp(ctx, {
    name: "vh_servants_eagle_oil",
    brand: "eagle_oil_label",
    bodyHex: "#1c5828",
    capHex: "#c9a44c",
    radius: 0.018,
    bodyHeight: 0.068,
    neckHeight: 0.02,
    neckRadius: 0.008,
    capHeight: 0.012,
    capRadius: 0.009,
    capMetallic: 0.7,
    labelFrac: 0.72,
    x: 40.79,
    y: 2.393,
    z: -37.61,
    rotY: -Math.PI / 2 + 0.12,
    bodyRoughness: 0.18,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_servants_matches",
    brand: "matchbox_label",
    edgeHex: "#8d6230",
    width: 0.054,
    thickness: 0.016,
    depth: 0.036,
    x: 40.79,
    y: 2.393,
    z: -37.675,
    rotY: 0.25,
    roughness: 0.66,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_servants_vital_water",
    brand: "vital_water_label",
    bodyHex: "#c8dce8",
    capHex: "#1c56a8",
    radius: 0.032,
    bodyHeight: 0.16,
    neckHeight: 0.03,
    neckRadius: 0.014,
    capHeight: 0.016,
    capRadius: 0.015,
    labelFrac: 0.42,
    x: 39.06,
    y: 1.568,
    z: -38.64,
    rotY: -0.45,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_servants_tiger_balm",
    brand: "tiger_balm_label",
    lidBrand: "tiger_balm_label",
    bodyHex: "#d8cdb4",
    capHex: "#b8281c",
    radius: 0.02,
    bodyHeight: 0.026,
    capHeight: 0.01,
    capRadius: 0.02,
    capMetallic: 0.55,
    labelFrac: 0.72,
    x: 39.14,
    y: 1.568,
    z: -38.58,
    rotY: 0.3,
    bodyRoughness: 0.24,
  });
  propCount++;

  // J3. Shop 0 (Noodle Shop) veranda table far-left clear end (`BabX ∈ [-2.82,-1.69], Y = 1.454`)
  addBrandedBottleProp(ctx, {
    name: "vh_shop0_angkor_beer",
    brand: "angkor_beer_label",
    bodyHex: "#3a1f0b",
    capHex: "#c9a038",
    radius: 0.033,
    bodyHeight: 0.158,
    neckHeight: 0.072,
    neckRadius: 0.013,
    capHeight: 0.008,
    capRadius: 0.014,
    capMetallic: 0.82,
    labelFrac: 0.52,
    x: -2.65,
    y: 1.454,
    z: 57.64,
    rotY: 2.85,
    bodyRoughness: 0.14,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_shop0_coca_cola",
    brand: "coca_cola_label",
    bodyHex: "#200c08",
    capHex: "#b81d18",
    radius: 0.029,
    bodyHeight: 0.132,
    neckHeight: 0.064,
    neckRadius: 0.012,
    capHeight: 0.008,
    capRadius: 0.013,
    capMetallic: 0.74,
    labelFrac: 0.48,
    x: -2.57,
    y: 1.454,
    z: 57.54,
    rotY: 2.6,
    bodyRoughness: 0.14,
  });
  propCount++;

  // J4. Shop 3 (Grocery) veranda table outer ends (`BabX ∈ [-23.71,-22.66], Y = 1.205`)
  addBrandedBottleProp(ctx, {
    name: "vh_shop3_angkor_beer",
    brand: "angkor_beer_label",
    bodyHex: "#3a1f0b",
    capHex: "#c9a038",
    radius: 0.033,
    bodyHeight: 0.158,
    neckHeight: 0.072,
    neckRadius: 0.013,
    capHeight: 0.008,
    capRadius: 0.014,
    capMetallic: 0.82,
    labelFrac: 0.52,
    x: -23.56,
    y: 1.205,
    z: 57.72,
    rotY: 2.9,
    bodyRoughness: 0.14,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_shop3_fanta_orange",
    brand: "fanta_orange_label",
    bodyHex: "#d65810",
    capHex: "#e67c18",
    radius: 0.029,
    bodyHeight: 0.132,
    neckHeight: 0.064,
    neckRadius: 0.012,
    capHeight: 0.008,
    capRadius: 0.013,
    capMetallic: 0.7,
    labelFrac: 0.48,
    x: -23.47,
    y: 1.205,
    z: 57.76,
    rotY: 3.1,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_shop3_khong_guan",
    brand: "khong_guan_tin",
    bodyHex: "#a81d1a",
    width: 0.114,
    height: 0.122,
    depth: 0.114,
    x: -23.52,
    y: 1.205,
    z: 57.48,
    rotY: 0.18,
    roughness: 0.38,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_shop3_vital_water",
    brand: "vital_water_label",
    bodyHex: "#c8dce8",
    capHex: "#1c56a8",
    radius: 0.032,
    bodyHeight: 0.16,
    neckHeight: 0.03,
    neckRadius: 0.014,
    capHeight: 0.016,
    capRadius: 0.015,
    labelFrac: 0.42,
    x: -22.84,
    y: 1.205,
    z: 57.74,
    rotY: 2.8,
    bodyRoughness: 0.16,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_shop3_555_cigs",
    brand: "state_express_555",
    bodyHex: "#1c3368",
    width: 0.056,
    height: 0.024,
    depth: 0.086,
    x: -22.88,
    y: 1.205,
    z: 57.54,
    rotY: -0.25,
    sides: "top",
    roughness: 0.52,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_shop3_rasmei_paper",
    brand: "rasmei_newspaper",
    edgeHex: "#d4c8ae",
    width: 0.21,
    thickness: 0.008,
    depth: 0.15,
    x: -22.84,
    y: 1.205,
    z: 57.42,
    rotY: 0.14,
    roughness: 0.9,
  });
  propCount++;

  // J5. Shop 4 (Outpost) veranda table outer ends (`BabX ∈ [26.22,27.26], Y = 1.207`)
  addBrandedBottleProp(ctx, {
    name: "vh_shop4_coca_cola",
    brand: "coca_cola_label",
    bodyHex: "#200c08",
    capHex: "#b81d18",
    radius: 0.029,
    bodyHeight: 0.132,
    neckHeight: 0.064,
    neckRadius: 0.012,
    capHeight: 0.008,
    capRadius: 0.013,
    capMetallic: 0.74,
    labelFrac: 0.48,
    x: 26.38,
    y: 1.207,
    z: 58.3,
    rotY: 3.05,
    bodyRoughness: 0.14,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_shop4_yeos_tea",
    brand: "yeos_chrysanthemum",
    bodyHex: "#d8a822",
    width: 0.058,
    height: 0.106,
    depth: 0.038,
    x: 26.47,
    y: 1.207,
    z: 58.24,
    rotY: -0.22,
    roughness: 0.56,
  });
  propCount++;

  addBrandedBoxProp(ctx, {
    name: "vh_shop4_marlboro",
    brand: "marlboro_red",
    bodyHex: "#b82018",
    width: 0.056,
    height: 0.024,
    depth: 0.086,
    x: 26.42,
    y: 1.207,
    z: 58.04,
    rotY: 0.35,
    sides: "top",
    roughness: 0.52,
  });
  propCount++;

  addBrandedBottleProp(ctx, {
    name: "vh_shop4_eagle_oil",
    brand: "eagle_oil_label",
    bodyHex: "#1c5828",
    capHex: "#c9a44c",
    radius: 0.018,
    bodyHeight: 0.068,
    neckHeight: 0.02,
    neckRadius: 0.008,
    capHeight: 0.012,
    capRadius: 0.009,
    capMetallic: 0.7,
    labelFrac: 0.72,
    x: 27.04,
    y: 1.207,
    z: 58.26,
    rotY: 2.8,
    bodyRoughness: 0.16,
  });
  propCount++;

  addFlatPrintedProp(ctx, {
    name: "vh_shop4_rasmei_paper",
    brand: "rasmei_newspaper",
    edgeHex: "#d4c8ae",
    width: 0.21,
    thickness: 0.008,
    depth: 0.15,
    x: 27.04,
    y: 1.207,
    z: 58.02,
    rotY: -0.18,
    roughness: 0.9,
  });
  propCount++;

  // Detach hierarchical parts into world space before batching so disposing a
  // merged parent never disposes sibling/child parts still awaiting merge.
  for (const m of worldMeshes) {
    m.computeWorldMatrix(true);
    m.setParent(null);
  }
  const beforeCount = worldMeshes.length;
  const batchedWorld = mergeStaticMeshes(worldMeshes, { cellSize: 16, planar: true });
  const liveMeshes: Mesh[] = [...batchedWorld.filter((m) => !m.isDisposed()), ...deskMeshes];
  for (const m of batchedWorld) {
    if (!m.isDisposed()) {
      m.setParent(root);
      m.computeWorldMatrix(true);
      m.freezeWorldMatrix();
      m.doNotSyncBoundingInfo = true;
    }
  }
  for (const m of liveMeshes) {
    m.isPickable = false;
    m.receiveShadows = true;
  }
  console.info(
    `[VillageKhmerProps] ${swappedMaterials} materials upgraded, ${propCount} real-branded props built (${beforeCount} → ${batchedWorld.length} world meshes)`,
  );

  return {
    root,
    meshes: liveMeshes,
    swappedMaterials,
    propCount,
    dispose: () => {
      for (const m of liveMeshes) if (!m.isDisposed()) m.dispose();
      root.dispose();
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
      realLib.dispose();
    },
  };
}
