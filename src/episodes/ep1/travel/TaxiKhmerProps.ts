import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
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
import { RealisticPropLibrary, buildRealisticBottle } from "@/shared/RealisticKhmerProps";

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
  const realisticLib = new RealisticPropLibrary(scene, "taxi_real", maxLightsCabin);
  const swappedTextures: Texture[] = [];
  const customMaterials: PBRMaterial[] = [];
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

  // Give taxi_rear_folded_krama an authentic crimson-and-cream checkered Khmer krama fabric
  // (dedicated material so taxi_rear_privacy_shade keeps its plain M_cab_silk_shade!)
  const kramaMesh = scene.getMeshByName("taxi_rear_folded_krama");
  if (kramaMesh) {
    const kramaMat = new PBRMaterial("M_taxi_krama_check_real", scene);
    const kramaTex = new Texture(
      villageBrandTextureUrl("krama_check_red"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    kramaTex.wrapU = Texture.WRAP_ADDRESSMODE;
    kramaTex.wrapV = Texture.WRAP_ADDRESSMODE;
    kramaTex.uScale = 2.6;
    kramaTex.vScale = 2.6;
    kramaTex.anisotropicFilteringLevel = 4;
    kramaMat.albedoTexture = kramaTex;
    kramaMat.albedoColor = new Color3(0.9, 0.88, 0.85);
    kramaMat.roughness = 0.88;
    kramaMat.metallic = 0;
    kramaMat.maxSimultaneousLights = maxLightsCabin;
    kramaMesh.material = kramaMat;
    swappedTextures.push(kramaTex);
    customMaterials.push(kramaMat);
  }

  // Measure live reference anchors in the cabin GLB when present (fallbacks verified from ep1_taxi_cabin.glb)
  const boxOf = (name: string) => {
    const m = scene.getMeshByName(name);
    if (!m || m.getTotalVertices() === 0) return null;
    m.computeWorldMatrix(true);
    return m.getBoundingInfo().boundingBox;
  };
  const dashBox = boxOf("taxi_dash_top_rail");
  const shelfBox = boxOf("taxi_rear_newspaper");
  const trayBox = boxOf("taxi_rear_offering_tray");

  // Top of walnut cowl rail (Babylon y = 0.871, cabin-side z = 0.468 clear of sloping windscreen glass)
  const dashTopY = dashBox ? dashBox.maximumWorld.y : 0.871;
  const dashEdgeZ = dashBox ? dashBox.minimumWorld.z + 0.011 : 0.47;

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

  // Elephant Safety Matches seated cleanly on the walnut dashboard cowl rail beside the Tiger Balm jar
  addFlatPrintedProp(frontCtx, {
    name: "taxi_prop_matches",
    brand: "matchbox_label",
    edgeHex: "#8d6230",
    width: 0.052,
    thickness: 0.015,
    depth: 0.036,
    x: 0.375,
    y: dashTopY,
    z: dashEdgeZ + 0.002,
    rotY: -0.22,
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

  // Eagle Brand Medicated Oil (realistic emerald-green glass bottle with brass cap)
  buildRealisticBottle(scene, realisticLib, root, frontMeshes, {
    name: "taxi_prop_eagle_oil",
    brand: "eagle_oil_label",
    silhouette: "apothecary",
    glassHex: "#1c622b",
    glassAlpha: 0.72,
    glassRoughness: 0.12,
    liquidHex: "#2d7c38",
    liquidFill: 0.78,
    capHex: "#c9a44c",
    capMetallic: 0.72,
    height: 0.068,
    radius: 0.013,
    pos: new Vector3(0.245, dashTopY, dashEdgeZ - 0.002),
    rotY: Math.PI - 0.2,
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
  buildRealisticBottle(scene, realisticLib, root, frontMeshes, {
    name: "taxi_prop_vital_water",
    brand: "vital_water_label",
    silhouette: "waterPet",
    glassHex: "#a8d4ea",
    glassAlpha: 0.22,
    glassRoughness: 0.06,
    liquidHex: "#6cb8da",
    liquidAlpha: 0.14,
    liquidFill: 0.82,
    capHex: "#186cb2",
    capMetallic: 0.08,
    height: 0.192,
    radius: 0.028,
    pos: new Vector3(0.538, 0.155, 0.085),
    rotY: -Math.PI / 2,
    rotZ: 0.06,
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
  //    Strictly clear of:
  //    - Center fold-down armrest: x ∈ [-0.08, +0.08], y ∈ [0.538, 0.643], z ∈ [-1.37, -1.03]
  //    - Folded krama:             x ∈ [-0.497, -0.236], y ∈ [0.516, 0.564], z ∈ [-1.188, -0.96]
  // -------------------------------------------------------------------------

  // Remove the entire rear offering tray assembly (tray, leaf, lotus, incense, thread skein)
  const removedRearOffering =
    /^taxi_rear_(offering_tray|banana_leaf|lotus_bud|lotus_calyx|lotus_stem|incense|blessing_skein)/;
  for (const m of scene.meshes) {
    if (removedRearOffering.test(m.name)) {
      m.isVisible = false;
      m.isPickable = false;
      m.setEnabled(false);
    }
  }

  // Crème Nivéa round blue French tin + Panadol box neatly seated on clear left bench cushion
  // (away from backrest crest so zero floating slivers appear above the seatback!)
  addBrandedBottleProp(rearCtx, {
    name: "taxi_prop_nivea_tin",
    brand: "nivea_tin_lid",
    lidBrand: "nivea_tin_lid",
    bodyHex: "#162d68",
    capHex: "#183374",
    radius: 0.035,
    bodyHeight: 0.014,
    capHeight: 0.008,
    capRadius: 0.0355,
    bodyMetallic: 0.55,
    capMetallic: 0.6,
    labelFrac: 0.78,
    x: 0.34,
    y: benchY,
    z: benchZ - 0.025,
    rotY: 0.4,
    bodyRoughness: 0.34,
  });

  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_panadol_box",
    brand: "panadol_box",
    edgeHex: "#d6d4cc",
    width: 0.06,
    thickness: 0.02,
    depth: 0.098,
    x: 0.365,
    y: benchY,
    z: benchZ + 0.075,
    rotY: -0.14,
    roughness: 0.48,
  });

  // Koh Santepheap folded paper tucked flat on rear parcel shelf beside Rasmei Kampuchea
  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_koh_paper",
    brand: "koh_newspaper",
    edgeHex: "#cfc4ac",
    width: 0.24,
    thickness: 0.006,
    depth: 0.14,
    x: 0.22,
    y: parcelY,
    z: parcelZ - 0.025,
    rotY: 0.12,
    roughness: 0.86,
  });

  // Angkor Beer Cambodian brown glass bottle standing cleanly in the open space between
  // the center leather armrest (-0.08) and the checkered folded krama (-0.236) — ZERO clipping!
  buildRealisticBottle(scene, realisticLib, root, rearMeshes, {
    name: "taxi_prop_angkor_beer",
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#422108",
    glassAlpha: 0.76,
    glassRoughness: 0.1,
    liquidHex: "#6e380a",
    liquidAlpha: 0.78,
    liquidFill: 0.76,
    capHex: "#c9a038",
    capMetallic: 0.84,
    height: 0.238,
    radius: 0.033,
    pos: new Vector3(-0.158, benchY, benchZ - 0.02),
    rotY: 0.18,
  });

  // Axe Brand Universal Oil tiny glass bottle seated cleanly beside the Nivea tin & Panadol box
  buildRealisticBottle(scene, realisticLib, root, rearMeshes, {
    name: "taxi_prop_axe_oil",
    brand: "axe_oil_label",
    silhouette: "apothecary",
    glassHex: "#b8d4c0",
    glassAlpha: 0.28,
    glassRoughness: 0.09,
    liquidHex: "#cce0b8",
    liquidAlpha: 0.22,
    liquidFill: 0.74,
    capHex: "#e6e2d6",
    capMetallic: 0.1,
    height: 0.072,
    radius: 0.013,
    pos: new Vector3(0.265, benchY, benchZ + 0.03),
    rotY: 0.12,
  });

  // Cambodia Post stamped envelope resting cleanly flat ON TOP of the center leather armrest
  // (armrest top y = 0.643, width 0.16m × depth 0.34m — zero clipping inside the armrest!)
  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_cambodia_envelope",
    brand: "cambodia_stamp",
    edgeHex: "#d8ccb0",
    width: 0.128,
    thickness: 0.004,
    depth: 0.088,
    x: 0.0,
    y: 0.6435,
    z: -1.16,
    rotY: -0.09,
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
      for (const m of customMaterials) m.dispose(false, false);
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
      realisticLib.dispose();
    },
  };
}
