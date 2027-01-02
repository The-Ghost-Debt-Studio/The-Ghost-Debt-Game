import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";
import {
  Ep1BrandLibrary,
  addBrandedBottleProp,
  addBrandedBoxProp,
  addFlatPrintedProp,
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type PropBuilderContext,
} from "../village/VillageBrandLibrary";
import { Surfacer, type Surface } from "../village/FuneralTextures";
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
 * Upgrades the Driving (Taxi) scene with authentic, realistically weathered 1990s–2000s
 * Cambodian and non-Thai regional props across the 1933 Citroën Rosalie cabin.
 */
export function buildTaxiKhmerProps(scene: Scene, maxLightsCabin = 6): TaxiKhmerPropsResult {
  const root = new TransformNode("taxi_khmer_props_root", scene);
  const lib = new Ep1BrandLibrary(scene, "taxi_khmer", maxLightsCabin);
  const realisticLib = new RealisticPropLibrary(scene, "taxi_real", maxLightsCabin);
  const surfacer = new Surfacer(scene);
  const swappedTextures: Texture[] = [];
  const customMaterials: PBRMaterial[] = [];
  let swappedMaterials = 0;

  const makeSurfMat = (
    name: string,
    surface: Omit<Surface, "metres"> & { clearCoat?: number; alpha?: number },
  ): PBRMaterial => {
    const mat = new PBRMaterial(`M_taxi_kp_${name}`, scene);
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = maxLightsCabin;
    surfacer.dress(mat, { ...surface, metres: 0 });
    if (surface.clearCoat && surface.clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = surface.clearCoat;
      mat.clearCoat.roughness = Math.max(0.08, surface.roughness * 0.5);
    }
    if (surface.alpha !== undefined && surface.alpha < 1) {
      mat.alpha = surface.alpha;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.forceDepthWrite = false;
    }
    customMaterials.push(mat);
    return mat;
  };

  const makePrintedMat = (
    name: string,
    url: string,
    opts: { roughness?: number; tint?: string; bump?: string; relief?: number } = {},
  ): PBRMaterial => {
    const mat = new PBRMaterial(`M_taxi_kp_${name}`, scene);
    const tex = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    tex.anisotropicFilteringLevel = 4;
    swappedTextures.push(tex);
    mat.albedoTexture = tex;
    mat.albedoColor = Color3.FromHexString(opts.tint ?? "#cbc4b6").toLinearSpace();
    mat.roughness = opts.roughness ?? 0.78;
    mat.metallic = 0;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = maxLightsCabin;
    if (opts.bump) {
      const n = surfacer.texture(opts.bump);
      mat.bumpTexture = n;
      mat.bumpTexture.level = opts.relief ?? 0.36;
      mat.invertNormalMapX = false;
      mat.invertNormalMapY = false;
    }
    customMaterials.push(mat);
    return mat;
  };

  const placeMesh = (
    mesh: Mesh,
    parent: TransformNode,
    pos: [number, number, number],
    mat: PBRMaterial,
    list: Mesh[],
    rot?: [number, number, number],
  ): Mesh => {
    mesh.parent = parent;
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    list.push(mesh);
    return mesh;
  };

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

  // 1. Replace flat/generic printed textures & backlit cabin instruments on existing taxi meshes
  swap("M_cab_aged_newspaper", studioBrandTextureUrl("rasmei_newspaper"), {
    albedoColor: new Color3(0.78, 0.74, 0.66),
    roughness: 0.9,
    defaultInvertY: false,
  });
  swap("M_cab_aged_map", villageBrandTextureUrl("cambodia_1997_map"), {
    albedoColor: new Color3(0.8, 0.76, 0.68),
    roughness: 0.88,
    defaultInvertY: false,
  });
  swap("M_cab_radio_dial", villageBrandTextureUrl("taxi_radio_dial_khmer"), {
    anisotropy: 4,
    defaultInvertY: false,
    updateEmissive: true,
  });
  swap("M_cab_meter_face", villageBrandTextureUrl("taxi_meter_face_khmer"), {
    anisotropy: 4,
    defaultInvertY: false,
    updateEmissive: true,
  });

  // Give taxi_rear_folded_krama an authentic woven crimson-and-cream Khmer krama with weave normal & roughness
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
    const kramaN = new Texture(
      villageBrandTextureUrl("vp_krama_n"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    kramaN.wrapU = Texture.WRAP_ADDRESSMODE;
    kramaN.wrapV = Texture.WRAP_ADDRESSMODE;
    kramaN.uScale = 5.2;
    kramaN.vScale = 5.2;
    kramaN.level = 0.85;
    kramaMat.albedoTexture = kramaTex;
    kramaMat.bumpTexture = kramaN;
    kramaMat.albedoColor = new Color3(0.82, 0.79, 0.74);
    kramaMat.roughness = 0.9;
    kramaMat.metallic = 0;
    kramaMat.sheen.isEnabled = true;
    kramaMat.sheen.intensity = 0.22;
    kramaMat.sheen.roughness = 0.75;
    kramaMat.maxSimultaneousLights = maxLightsCabin;
    kramaMesh.material = kramaMat;
    swappedTextures.push(kramaTex, kramaN);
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

  // Shared weathered PBR materials for detailed multi-part cabin props
  const cardMat = makeSurfMat("card_buff", {
    map: "vd_card",
    worn: true,
    tint: "#98876d",
    roughness: 0.88,
    relief: 0.7,
  });
  const strikerMat = makeSurfMat("match_striker", {
    map: "al_ash",
    tint: "#442c24",
    roughness: 0.96,
    relief: 1.0,
  });
  const trayWoodMat = makeSurfMat("match_tray_wood", {
    map: "prop_teak_aged",
    tint: "#b4986d",
    roughness: 0.86,
    relief: 0.75,
  });
  const amberGlassMat = makeSurfMat("tiger_amber_glass", {
    map: "vd_plastic",
    worn: true,
    tint: "#3e1d08",
    roughness: 0.14,
    relief: 0.18,
    clearCoat: 0.9,
  });
  const tigerLidMat = makeSurfMat("tiger_brass_lid", {
    map: "al_brass",
    worn: true,
    tint: "#9e7834",
    roughness: 0.36,
    metallic: 0.84,
    relief: 0.65,
  });
  const cassetteShellMat = makeSurfMat("cassette_shell", {
    map: "tc_bakelite",
    worn: true,
    tint: "#484a50",
    roughness: 0.42,
    relief: 0.65,
    clearCoat: 0.25,
  });
  const cassetteWindowMat = makeSurfMat("cassette_window", {
    map: "vd_plastic",
    worn: true,
    tint: "#1b1d20",
    roughness: 0.14,
    relief: 0.12,
    clearCoat: 0.78,
    alpha: 0.48,
  });
  const cassetteHubMat = makeSurfMat("cassette_hub", {
    map: "vd_plastic",
    worn: true,
    tint: "#c4beb0",
    roughness: 0.55,
    relief: 0.35,
  });
  const tapeReelMat = makeSurfMat("cassette_tape", {
    map: "tc_wrinkle_enamel",
    worn: true,
    tint: "#281b14",
    roughness: 0.48,
    relief: 0.45,
  });
  const envPaperMat = makeSurfMat("env_paper", {
    map: "vd_card",
    worn: true,
    tint: "#c8bca2",
    roughness: 0.92,
    relief: 0.6,
  });

  // -------------------------------------------------------------------------
  // 2. FRONT CABIN PROPS (detailed, weathered, zero cartoon primitives)
  // -------------------------------------------------------------------------

  // A. Weathered multi-part Elephant Safety Matches box (textured sleeve + phosphor strikers + peeking tray)
  const matchRoot = new TransformNode("taxi_prop_matches", scene);
  matchRoot.parent = root;
  matchRoot.position.set(0.375, dashTopY, dashEdgeZ + 0.002);
  matchRoot.rotation.y = -0.22;
  const matchTopMat = makePrintedMat("matchbox_top", studioBrandTextureUrl("matchbox_label"), {
    roughness: 0.84,
    tint: "#bfb6a4",
    bump: "paper_fiber_n",
    relief: 0.4,
  });
  placeMesh(
    CreateBox("taxi_prop_matches_sleeve", { width: 0.05, height: 0.014, depth: 0.034 }, scene),
    matchRoot,
    [0, 0.007, 0],
    cardMat,
    frontMeshes,
  );
  placeMesh(
    CreatePlane("taxi_prop_matches_label", { width: 0.048, height: 0.032 }, scene),
    matchRoot,
    [0, 0.0143, 0],
    matchTopMat,
    frontMeshes,
    [Math.PI / 2, 0, 0],
  );
  // Rough dark-brown phosphor striker strips on both long sides
  for (const sz of [-0.0172, 0.0172]) {
    placeMesh(
      CreateBox(
        `taxi_prop_matches_striker_${sz}`,
        { width: 0.048, height: 0.011, depth: 0.0008 },
        scene,
      ),
      matchRoot,
      [0, 0.007, sz],
      strikerMat,
      frontMeshes,
    );
  }
  // Slightly ajar wooden inner match tray peeking out one end
  placeMesh(
    CreateBox("taxi_prop_matches_tray", { width: 0.011, height: 0.0118, depth: 0.031 }, scene),
    matchRoot,
    [0.025, 0.0068, 0],
    trayWoodMat,
    frontMeshes,
  );

  // B. Miniature authentic hexagonal amber-glass Tiger Balm ointment jar with brushed antique-brass lid
  const tigerRoot = new TransformNode("taxi_prop_tiger_balm", scene);
  tigerRoot.parent = root;
  tigerRoot.position.set(0.31, dashTopY, dashEdgeZ);
  tigerRoot.rotation.y = Math.PI + 0.15;
  const tigerLabelMat = makePrintedMat(
    "tiger_balm_wrap",
    studioBrandTextureUrl("tiger_balm_label"),
    { roughness: 0.66, tint: "#c4bbb0", bump: "paper_fiber_n", relief: 0.32 },
  );
  placeMesh(
    CreateCylinder(
      "taxi_prop_tiger_balm_hex",
      { diameter: 0.027, height: 0.02, tessellation: 6 },
      scene,
    ),
    tigerRoot,
    [0, 0.01, 0],
    amberGlassMat,
    frontMeshes,
  );
  const tigerSleeve = createLabelSleeve(
    "taxi_prop_tiger_balm_label",
    0.0138,
    0.0138,
    0.0135,
    18,
    scene,
  );
  placeMesh(tigerSleeve, tigerRoot, [0, 0.01, 0], tigerLabelMat, frontMeshes);
  placeMesh(
    CreateCylinder(
      "taxi_prop_tiger_balm_lid",
      { diameter: 0.0272, height: 0.0068, tessellation: 20 },
      scene,
    ),
    tigerRoot,
    [0, 0.023, 0],
    tigerLidMat,
    frontMeshes,
  );
  placeMesh(
    CreateCylinder(
      "taxi_prop_tiger_balm_lid_rim",
      { diameter: 0.024, height: 0.0014, tessellation: 20 },
      scene,
    ),
    tigerRoot,
    [0, 0.0268, 0],
    tigerLidMat,
    frontMeshes,
  );

  // C. Eagle Brand Medicated Oil — authentic deep dark-emerald glass apothecary bottle (never neon!)
  buildRealisticBottle(scene, realisticLib, root, frontMeshes, {
    name: "taxi_prop_eagle_oil",
    brand: "eagle_oil_label",
    silhouette: "apothecary",
    glassHex: "#082913",
    glassAlpha: 0.64,
    glassRoughness: 0.09,
    liquidHex: "#0e3b1b",
    liquidFill: 0.74,
    capHex: "#9a7c3a",
    capMetallic: 0.78,
    height: 0.062,
    radius: 0.0125,
    pos: new Vector3(0.246, dashTopY, dashEdgeZ - 0.002),
    rotY: Math.PI - 0.2,
  });

  // D. Detailed molded TDK D90 audio cassette (beveled shell + head bridge + window + spools)
  const cassRoot = new TransformNode("taxi_prop_tdk_cassette", scene);
  cassRoot.parent = root;
  cassRoot.position.set(0.14, dashTopY, dashEdgeZ + 0.001);
  cassRoot.rotation.y = 0.08;
  const tdkFaceMat = makePrintedMat("tdk_face", villageBrandTextureUrl("tdk_cassette"), {
    roughness: 0.58,
    tint: "#bcb6ac",
    bump: "paper_fiber_n",
    relief: 0.26,
  });
  // Main cassette shell housing
  placeMesh(
    CreateBox("taxi_prop_tdk_body", { width: 0.1, height: 0.0086, depth: 0.063 }, scene),
    cassRoot,
    [0, 0.0043, 0],
    cassetteShellMat,
    frontMeshes,
  );
  // Trapezoid tape-head bump ridge along front edge
  placeMesh(
    CreateBox("taxi_prop_tdk_head_bridge", { width: 0.066, height: 0.0115, depth: 0.013 }, scene),
    cassRoot,
    [0, 0.0058, -0.025],
    cassetteShellMat,
    frontMeshes,
  );
  // Top printed TDK label panel (inset slightly inside molded shell border)
  placeMesh(
    CreatePlane("taxi_prop_tdk_label", { width: 0.09, height: 0.044 }, scene),
    cassRoot,
    [0, 0.0089, 0.005],
    tdkFaceMat,
    frontMeshes,
    [Math.PI / 2, 0, 0],
  );
  // Two wound magnetic tape reels + white toothed drive hubs peeking through central window
  for (const hx of [-0.021, 0.021]) {
    placeMesh(
      CreateCylinder(
        `taxi_prop_tdk_reel_${hx}`,
        { diameter: hx < 0 ? 0.026 : 0.018, height: 0.006, tessellation: 18 },
        scene,
      ),
      cassRoot,
      [hx, 0.0064, 0.004],
      tapeReelMat,
      frontMeshes,
    );
    placeMesh(
      CreateCylinder(
        `taxi_prop_tdk_hub_${hx}`,
        { diameter: 0.011, height: 0.0072, tessellation: 14 },
        scene,
      ),
      cassRoot,
      [hx, 0.0066, 0.004],
      cassetteHubMat,
      frontMeshes,
    );
  }
  placeMesh(
    CreateBox("taxi_prop_tdk_window", { width: 0.048, height: 0.0014, depth: 0.016 }, scene),
    cassRoot,
    [0, 0.0094, 0.004],
    cassetteWindowMat,
    frontMeshes,
  );

  // E. Passenger-side leather door pocket: Vital water PET bottle + Yeo's Chrysanthemum Tea carton
  buildRealisticBottle(scene, realisticLib, root, frontMeshes, {
    name: "taxi_prop_vital_water",
    brand: "vital_water_label",
    silhouette: "waterPet",
    glassHex: "#92b8cc",
    glassAlpha: 0.22,
    glassRoughness: 0.06,
    liquidHex: "#5da2c2",
    liquidAlpha: 0.14,
    liquidFill: 0.82,
    capHex: "#185a94",
    capMetallic: 0.06,
    height: 0.192,
    radius: 0.028,
    pos: new Vector3(0.538, 0.155, 0.085),
    rotY: -Math.PI / 2,
    rotZ: 0.06,
  });

  addBrandedBoxProp(frontCtx, {
    name: "taxi_prop_yeos_tea",
    brand: "yeos_chrysanthemum",
    bodyHex: "#baa034",
    width: 0.04,
    height: 0.108,
    depth: 0.062,
    x: 0.542,
    y: 0.155,
    z: 0.01,
    rotY: 0.04,
    rotZ: 0.05,
    roughness: 0.56,
  });

  // -------------------------------------------------------------------------
  // 3. REAR CABIN PROPS (weathered, grounded, zero stretched-stamp bugs)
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

  // Crème Nivéa round blue metal tin + Panadol box resting naturally on left rear cushion
  addBrandedBottleProp(rearCtx, {
    name: "taxi_prop_nivea_tin",
    brand: "nivea_tin_lid",
    lidBrand: "nivea_tin_lid",
    bodyHex: "#142654",
    capHex: "#172d62",
    radius: 0.034,
    bodyHeight: 0.013,
    capHeight: 0.007,
    capRadius: 0.0346,
    bodyMetallic: 0.62,
    capMetallic: 0.66,
    labelFrac: 0.78,
    x: 0.34,
    y: benchY,
    z: benchZ - 0.025,
    rotY: 0.4,
    bodyRoughness: 0.36,
  });

  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_panadol_box",
    brand: "panadol_box",
    edgeHex: "#b8b4aa",
    width: 0.06,
    thickness: 0.02,
    depth: 0.098,
    x: 0.365,
    y: benchY,
    z: benchZ + 0.075,
    rotY: -0.14,
    roughness: 0.62,
  });

  // Koh Santepheap folded paper tucked flat on rear parcel shelf beside Rasmei Kampuchea
  addFlatPrintedProp(rearCtx, {
    name: "taxi_prop_koh_paper",
    brand: "koh_newspaper",
    edgeHex: "#b8ae98",
    width: 0.24,
    thickness: 0.006,
    depth: 0.14,
    x: 0.22,
    y: parcelY,
    z: parcelZ - 0.025,
    rotY: 0.12,
    roughness: 0.9,
  });

  // Angkor Beer Cambodian dark-brown glass bottle tucked casually leaning near the center armrest
  buildRealisticBottle(scene, realisticLib, root, rearMeshes, {
    name: "taxi_prop_angkor_beer",
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#241004",
    glassAlpha: 0.78,
    glassRoughness: 0.09,
    liquidHex: "#441f05",
    liquidAlpha: 0.82,
    liquidFill: 0.68,
    capHex: "#96782c",
    capMetallic: 0.86,
    height: 0.228,
    radius: 0.032,
    pos: new Vector3(-0.145, benchY, benchZ - 0.025),
    rotY: 0.24,
    rotZ: 0.08,
  });

  // Axe Brand Universal Oil tiny glass bottle seated beside the Nivea tin & Panadol box
  buildRealisticBottle(scene, realisticLib, root, rearMeshes, {
    name: "taxi_prop_axe_oil",
    brand: "axe_oil_label",
    silhouette: "apothecary",
    glassHex: "#98b4a0",
    glassAlpha: 0.26,
    glassRoughness: 0.09,
    liquidHex: "#aac494",
    liquidAlpha: 0.22,
    liquidFill: 0.74,
    capHex: "#c8c4b8",
    capMetallic: 0.08,
    height: 0.068,
    radius: 0.0125,
    pos: new Vector3(0.265, benchY, benchZ + 0.03),
    rotY: 0.12,
  });

  // Aged Cambodia Post buff paper envelope resting flat on center leather armrest
  // with a properly sized postage stamp in its top-right corner (never stretched across the envelope!)
  const envRoot = new TransformNode("taxi_prop_cambodia_envelope", scene);
  envRoot.parent = root;
  envRoot.position.set(0.0, 0.6435, -1.16);
  envRoot.rotation.y = -0.09;
  const stampMat = makePrintedMat("cambodia_post_stamp", studioBrandTextureUrl("cambodia_stamp"), {
    roughness: 0.86,
    tint: "#c6beb0",
    bump: "paper_fiber_n",
    relief: 0.3,
  });
  const envSealMat = makeSurfMat("env_wax_stripe", {
    map: "vd_card",
    worn: true,
    tint: "#7a3028",
    roughness: 0.88,
    relief: 0.5,
  });
  placeMesh(
    CreateBox(
      "taxi_prop_cambodia_envelope_body",
      { width: 0.126, height: 0.0032, depth: 0.086 },
      scene,
    ),
    envRoot,
    [0, 0.0016, 0],
    envPaperMat,
    rearMeshes,
  );
  // Subtle red airmail border line along top edge + corner Cambodia Post stamp
  placeMesh(
    CreateBox(
      "taxi_prop_cambodia_envelope_trim",
      { width: 0.118, height: 0.0005, depth: 0.0025 },
      scene,
    ),
    envRoot,
    [0, 0.0034, -0.039],
    envSealMat,
    rearMeshes,
  );
  placeMesh(
    CreatePlane("taxi_prop_cambodia_envelope_stamp", { width: 0.022, height: 0.017 }, scene),
    envRoot,
    [0.044, 0.0035, -0.028],
    stampMat,
    rearMeshes,
    [Math.PI / 2, 0, 0],
  );

  // Add subtle paper/tin micro-bump to helper-created boxed/tinned prop materials so nothing looks flat
  for (const m of [...frontMeshes, ...rearMeshes]) {
    if (m.material instanceof PBRMaterial && !m.material.bumpTexture && m.material.alpha >= 0.99) {
      const metallic = m.material.metallic ?? 0;
      const n = surfacer.texture(metallic >= 0.4 ? "vd_tin_n" : "paper_fiber_n");
      m.material.bumpTexture = n;
      m.material.bumpTexture.level = metallic >= 0.4 ? 0.3 : 0.34;
      m.material.invertNormalMapX = false;
      m.material.invertNormalMapY = false;
    }
  }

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
