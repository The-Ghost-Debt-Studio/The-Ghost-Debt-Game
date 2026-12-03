import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import {
  Ep1BrandLibrary,
  addBrandedBottleProp,
  addBrandedBoxProp,
  addFlatPrintedProp,
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type PropBuilderContext,
} from "../village/VillageBrandLibrary";

export interface TaxiKhmerPropsResult {
  root: TransformNode;
  allMeshes: Mesh[];
  frontMeshes: Mesh[];
  rearMeshes: Mesh[];
  swappedMaterials: number;
  dispose: () => void;
}

/**
 * Upgrades the Driving (Taxi) scene with authentic 1990s–2000s Cambodian and
 * non-Thai regional product packaging across the Citroën Rosalie cabin and
 * roadside shop newspapers.
 *
 * - Material swaps:
 *   - `M_cab_aged_newspaper` → Rasmei Kampuchea newspaper front page
 *   - `M_cab_aged_map` → 1997 Cambodia road map
 *   - `M_taxi_shop_news` → Koh Santepheap newspaper
 * - Multi-part cabin props (zero clipping with windscreen or Sora's sightline):
 *   - Taximeter top (passenger side, right in Sora's view): State Express 555
 *     cigarette pack + Elephant Safety Matches box
 *   - Dashboard cowl rail (passenger side): Tiger Balm jar, Eagle Brand
 *     Medicated Oil mini bottle, TDK D90 audio cassette tape
 *   - Passenger door pocket: Vital Premium Water Cambodian bottle + Yeo's
 *     Chrysanthemum Tea carton beside the 1997 Cambodia road map
 *   - Rear cabin bench & parcel shelf (visible when turning around & in mirror):
 *     Angkor Beer bottle, Axe Brand Universal Oil, Panadol box, Crème Nivéa
 *     blue tin, Cambodia Post stamped envelope, Koh Santepheap folded paper
 */
export function buildTaxiKhmerProps(scene: Scene, maxLightsCabin = 6): TaxiKhmerPropsResult {
  const root = new TransformNode("taxi_khmer_props_root", scene);
  const lib = new Ep1BrandLibrary(scene, "taxi_khmer", maxLightsCabin);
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

  // 1. Replace flat/generic printed textures on existing taxi cabin & roadside meshes
  swap("M_cab_aged_newspaper", studioBrandTextureUrl("rasmei_newspaper"), {
    albedoColor: new Color3(0.86, 0.82, 0.74),
    roughness: 0.88,
    defaultInvertY: false,
  });
  swap("M_cab_aged_map", villageBrandTextureUrl("cambodia_1997_map"), {
    albedoColor: new Color3(0.88, 0.84, 0.76),
    roughness: 0.86,
    defaultInvertY: false,
  });
  swap("M_taxi_shop_news", studioBrandTextureUrl("koh_newspaper"), {
    albedoColor: new Color3(0.82, 0.78, 0.7),
    roughness: 0.9,
    defaultInvertY: false,
  });

  // Measure live reference anchors in the cabin GLB when present (fallbacks verified from ep1_taxi_cabin.glb)
  const boxOf = (name: string) => {
    const m = scene.getMeshByName(name);
    if (!m || m.getTotalVertices() === 0) return null;
    m.computeWorldMatrix(true);
    return m.getBoundingInfo().boundingBox;
  };
  const dashBox = boxOf("taxi_dash_top_rail");
  const meterBox = boxOf("taxi_meter_case");
  const shelfBox = boxOf("taxi_rear_newspaper");
  const trayBox = boxOf("taxi_rear_offering_tray");

  // Top of walnut cowl rail (Babylon y = 0.871, cabin-side z = 0.468 clear of sloping windscreen glass)
  const dashTopY = dashBox ? dashBox.maximumWorld.y : 0.871;
  const dashEdgeZ = dashBox ? dashBox.minimumWorld.z + 0.011 : 0.47;

  // Top of Phnom Penh taximeter box on Sora's right (Babylon x = 0.495, y = 0.774, z = 0.422)
  const meterTopY = meterBox ? meterBox.maximumWorld.y : 0.774;
  const meterX = meterBox ? meterBox.centerWorld.x : 0.495;
  const meterZ = meterBox ? meterBox.centerWorld.z : 0.422;

  // Rear parcel shelf (Babylon y = 0.931, z = -1.50) & rear bench (y = 0.518, z = -1.08)
  const parcelY = shelfBox ? shelfBox.minimumWorld.y : 0.931;
  const parcelZ = shelfBox ? shelfBox.centerWorld.z : -1.5;
  const benchY = trayBox ? trayBox.minimumWorld.y : 0.518;
  const benchZ = trayBox ? trayBox.centerWorld.z : -1.08;

  const frontMeshes: Mesh[] = [];
  const rearMeshes: Mesh[] = [];
  const frontCtx: PropBuilderContext = { scene, lib, parent: root, meshes: frontMeshes };
  const rearCtx: PropBuilderContext = { scene, lib, parent: root, meshes: rearMeshes };

  // -------------------------------------------------------------------------
  // 2. FRONT CABIN PROPS (visible right in front of Sora during the ride)
  // -------------------------------------------------------------------------

  // On top of the black Phnom Penh taximeter: State Express 555 Gold pack + Elephant Safety Matches
  addFlatPrintedProp(frontCtx, {
    name: "taxi_prop_555_pack",
    brand: "state_express_555",
    edgeHex: "#142a66",
    width: 0.056,
    thickness: 0.022,
    depth: 0.088,
    x: meterX - 0.018,
    y: meterTopY,
    z: meterZ - 0.002,
    rotY: 0.24,
    roughness: 0.44,
  });
  addFlatPrintedProp(frontCtx, {
    name: "taxi_prop_matches",
    brand: "matchbox_label",
    edgeHex: "#8d6230",
    width: 0.052,
    thickness: 0.015,
    depth: 0.036,
    x: meterX + 0.024,
    y: meterTopY,
    z: meterZ + 0.012,
    rotY: -0.35,
    roughness: 0.62,
  });

  // On the passenger-side walnut dashboard cowl rail (low profile so zero windscreen clipping!)
  // Tiger Balm iconic low red/gold ointment jar
  addBrandedBottleProp(frontCtx, {
    name: "taxi_prop_tiger_balm",
    brand: "tiger_balm_label",
    lidBrand: "tiger_balm_label",
    bodyHex: "#d8cdb4",
    capHex: "#b8281c",
    radius: 0.019,
    bodyHeight: 0.024,
    capHeight: 0.01,
    capRadius: 0.019,
    capMetallic: 0.55,
    labelFrac: 0.72,
    x: 0.31,
    y: dashTopY,
    z: dashEdgeZ,
    rotY: Math.PI + 0.15,
    bodyRoughness: 0.2,
  });

  // Eagle Brand Medicated Oil (green glass bottle with brass cap, lying neatly on cowl rail)
  addBrandedBottleProp(frontCtx, {
    name: "taxi_prop_eagle_oil",
    brand: "eagle_oil_label",
    bodyHex: "#1c5828",
    capHex: "#c9a44c",
    radius: 0.013,
    bodyHeight: 0.044,
    neckHeight: 0.014,
    neckRadius: 0.0055,
    capHeight: 0.009,
    capRadius: 0.0065,
    capMetallic: 0.68,
    labelFrac: 0.74,
    x: 0.245,
    y: dashTopY,
    z: dashEdgeZ - 0.002,
    rotY: Math.PI - 0.2,
    bodyRoughness: 0.16,
  });

  // TDK D90 1990s audio cassette tape resting flat near the valve radio side of the dash
  addFlatPrintedProp(frontCtx, {
    name: "taxi_prop_tdk_cassette",
    brand: "tdk_cassette",
    edgeHex: "#222428",
    width: 0.102,
    thickness: 0.012,
    depth: 0.064,
    x: 0.14,
    y: dashTopY,
    z: dashEdgeZ + 0.001,
    rotY: 0.08,
    roughness: 0.32,
  });

  // Passenger-side leather door pocket (Sora's right door, x ≈ +0.545):
  // Vital Premium Water Cambodian PET bottle + Yeo's Chrysanthemum Tea 250ml carton
  // (placed cleanly in front of the folded 1997 Cambodia map at z = -0.08)
  addBrandedBottleProp(frontCtx, {
    name: "taxi_prop_vital_water",
    brand: "vital_water_label",
    bodyHex: "#b8d6e4",
    capHex: "#1b74b8",
    radius: 0.028,
    bodyHeight: 0.14,
    neckHeight: 0.036,
    neckRadius: 0.012,
    capHeight: 0.014,
    capRadius: 0.0135,
    labelFrac: 0.44,
    x: 0.538,
    y: 0.155,
    z: 0.085,
    rotY: -Math.PI / 2,
    rotZ: 0.06,
    bodyRoughness: 0.12,
    bodyAlpha: 0.72,
  });

  addBrandedBoxProp(frontCtx, {
    name: "taxi_prop_yeos_tea",
    brand: "yeos_chrysanthemum",
    bodyHex: "#e6c43a",
    width: 0.04,
    height: 0.108,
    depth: 0.062,
    x: 0.542,
    y: 0.155,
    z: 0.01,
    rotY: 0.04,
    rotZ: 0.05,
    roughness: 0.42,
  });

  // -------------------------------------------------------------------------
  // 3. REAR CABIN PROPS (visible when Sora turns around & in rear-view mirror)
  // -------------------------------------------------------------------------

  // Rear parcel shelf (right side opposite the Rasmei Kampuchea newspaper):
  // Crème Nivéa round blue French tin + Panadol Singapore medicine box + Koh Santepheap paper
  addBrandedBottleProp(rearCtx, {
    name: "taxi_prop_nivea_tin",
    brand: "nivea_tin_lid",
    lidBrand: "nivea_tin_lid",
    bodyHex: "#162d68",
    capHex: "#183374",
    radius: 0.036,
    bodyHeight: 0.014,
    capHeight: 0.008,
    capRadius: 0.0365,
    bodyMetallic: 0.55,
    capMetallic: 0.6,
    labelFrac: 0.78,
    x: 0.16,
    y: parcelY,
    z: parcelZ + 0.01,
    rotY: 0.4,
    bodyRoughness: 0.34,
  });

  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_panadol_box",
    brand: "panadol_box",
    edgeHex: "#d6d4cc",
    width: 0.102,
    thickness: 0.022,
    depth: 0.062,
    x: 0.27,
    y: parcelY,
    z: parcelZ - 0.012,
    rotY: -0.22,
    roughness: 0.48,
  });

  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_koh_paper",
    brand: "koh_newspaper",
    edgeHex: "#cfc4ac",
    width: 0.24,
    thickness: 0.008,
    depth: 0.15,
    x: 0.02,
    y: parcelY,
    z: parcelZ + 0.006,
    rotY: 0.12,
    roughness: 0.86,
  });

  // Rear bench beside the lotus offering tray (center-left of rear bench, clear of mirror rider!)
  // Angkor Beer Cambodian brown glass bottle (lying gently near rear corner)
  addBrandedBottleProp(rearCtx, {
    name: "taxi_prop_angkor_beer",
    brand: "angkor_beer_label",
    bodyHex: "#3a1f0b",
    capHex: "#c9a038",
    radius: 0.033,
    bodyHeight: 0.155,
    neckHeight: 0.075,
    neckRadius: 0.013,
    capHeight: 0.008,
    capRadius: 0.014,
    capMetallic: 0.82,
    labelFrac: 0.52,
    x: -0.44,
    y: benchY,
    z: benchZ - 0.05,
    rotY: 0.45,
    bodyRoughness: 0.14,
  });

  // Axe Brand Universal Oil tiny glass bottle + Cambodia Post stamped envelope beside offering tray
  addBrandedBottleProp(rearCtx, {
    name: "taxi_prop_axe_oil",
    brand: "axe_oil_label",
    bodyHex: "#c4d2c4",
    capHex: "#e6e2d6",
    radius: 0.013,
    bodyHeight: 0.048,
    neckHeight: 0.014,
    neckRadius: 0.0055,
    capHeight: 0.01,
    capRadius: 0.0065,
    labelFrac: 0.72,
    x: 0.08,
    y: benchY,
    z: benchZ + 0.03,
    rotY: 0.18,
    bodyRoughness: 0.18,
  });

  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_cambodia_envelope",
    brand: "cambodia_stamp",
    edgeHex: "#d8ccb0",
    width: 0.16,
    thickness: 0.004,
    depth: 0.105,
    x: -0.02,
    y: benchY,
    z: benchZ - 0.02,
    rotY: -0.32,
    roughness: 0.84,
  });

  const allMeshes = [...frontMeshes, ...rearMeshes];

  return {
    root,
    allMeshes,
    frontMeshes,
    rearMeshes,
    swappedMaterials,
    dispose: () => {
      for (const m of allMeshes) m.dispose();
      root.dispose();
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
    },
  };
}
