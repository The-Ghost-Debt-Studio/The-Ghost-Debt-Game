import type { Scene } from "@babylonjs/core/scene";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import {
  VILLAGE_SHOP_GOODS_ATLAS_URL,
  addBrandedBottleProp,
  addBrandedBoxProp,
  addFlatPrintedProp,
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type PropBuilderContext,
  type VillageBrandId,
} from "./VillageBrandLibrary";

/*
 * The road shops' share of the village's real 1990s–2000s brands (VillageKhmerProps.ts), on its
 * own so that the taxi ride's shops, which are these same shops, get it too.
 */

const SHOP_ENAMEL_SIGN_SWAPS: readonly (readonly [string, VillageBrandId])[] = [
  ["M_r7_sign_angkor_beer", "sign_angkor_beer"],
  ["M_r7_sign_coca_cola", "sign_coca_cola"],
  ["M_r7_sign_castrol_2t", "sign_castrol_2t"],
  ["M_r7_sign_shell_ngk", "sign_shell_ngk"],
  ["M_r7_sign_indomie_haohao", "sign_indomie_haohao"],
  ["M_r7_sign_colgate_panadol", "sign_colgate_panadol"],
  ["M_r7_sign_tiger_eagle", "sign_tiger_eagle"],
  ["M_r7_sign_milo_nescafe", "sign_milo_nescafe"],
];

const SHOP_NOODLE_PACK_SWAPS: readonly (readonly [string, VillageBrandId])[] = [
  ["M_r7_noodle_indomie", "noodle_pack_indomie_bc"],
  ["M_r7_noodle_haohao", "noodle_pack_haohao_bc"],
];

const SHOP_NOODLE_CARTON_SWAPS: readonly (readonly [string, VillageBrandId])[] = [
  ["M_r7_indomie_carton", "indomie_carton_box"],
  ["M_r7_haohao_carton", "haohao_carton_box"],
];

/**
 * Prints authentic 1990s–2000s Cambodian packaging, weathered Khmer enamel shop signs,
 * Mee Chiet noodle packs/cartons, newspaper, and cleaned Phnom Penh posters on the shops'
 * GLB materials (reused by both the Village road and Taxi ride). Returns created textures.
 */
export function swapShopLabels(scene: Scene): Texture[] {
  const swaps: (Texture | null)[] = [
    swapMaterialAlbedoTexture(scene, "M_vroad_goods_labels", VILLAGE_SHOP_GOODS_ATLAS_URL, {
      albedoColor: new Color3(0.95, 0.94, 0.91),
      roughness: 0.54,
      anisotropy: 8,
      defaultInvertY: false,
    }),
    swapMaterialAlbedoTexture(
      scene,
      "M_vroad_shop_news",
      studioBrandTextureUrl("rasmei_newspaper"),
      {
        albedoColor: new Color3(0.86, 0.82, 0.74),
        roughness: 0.9,
        defaultInvertY: false,
      },
    ),
    swapMaterialAlbedoTexture(
      scene,
      "M_vroad_khmer_posters",
      villageBrandTextureUrl("taxi_khmer_posters_clean"),
      {
        anisotropy: 8,
        defaultInvertY: false,
      },
    ),
    ...SHOP_ENAMEL_SIGN_SWAPS.map(([matName, brandId]) =>
      swapMaterialAlbedoTexture(scene, matName, villageBrandTextureUrl(brandId), {
        anisotropy: 8,
        clearCoat: 0.18,
        defaultInvertY: false,
      }),
    ),
    ...SHOP_NOODLE_PACK_SWAPS.map(([matName, brandId]) =>
      swapMaterialAlbedoTexture(scene, matName, villageBrandTextureUrl(brandId), {
        roughness: 0.4,
        clearCoat: 0.38,
        anisotropy: 4,
        defaultInvertY: false,
      }),
    ),
    ...SHOP_NOODLE_CARTON_SWAPS.map(([matName, brandId]) =>
      swapMaterialAlbedoTexture(scene, matName, villageBrandTextureUrl(brandId), {
        roughness: 0.86,
        anisotropy: 4,
        defaultInvertY: false,
      }),
    ),
  ];
  return swaps.filter((texture) => texture !== null);
}

/** The branded bottles, tins and papers on the verandas of shops 0, 3 and 4 (world places). */
export function addShopTableProps(ctx: PropBuilderContext): number {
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

  addBrandedBoxProp(ctx, {
    name: "vh_shop3_555_cigs",
    brand: "state_express_555",
    bodyHex: "#1c3368",
    width: 0.056,
    height: 0.024,
    depth: 0.086,
    x: -22.95,
    y: 1.205,
    z: 57.61,
    rotY: 0.5,
    sides: "top",
    roughness: 0.52,
  });

  addFlatPrintedProp(ctx, {
    name: "vh_shop3_rasmei_paper",
    brand: "rasmei_newspaper",
    edgeHex: "#d4c8ae",
    width: 0.21,
    thickness: 0.008,
    depth: 0.15,
    x: -22.8,
    y: 1.205,
    z: 57.385,
    rotY: 0.14,
    roughness: 0.9,
  });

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

  return 13;
}
