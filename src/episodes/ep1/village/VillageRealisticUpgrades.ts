import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import {
  RealisticPropLibrary,
  buildRealisticBottle,
  buildRealisticBook,
  buildRealisticLotus,
  buildRealisticPeangJar,
  type BookAtlasKind,
  type BottleSilhouette,
} from "@/shared/RealisticKhmerProps";
import {
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type Ep1BrandKey,
} from "./VillageBrandLibrary";

export interface VillageRealisticUpgradesResult {
  root: TransformNode;
  jarsReplaced: number;
  bottlesReplaced: number;
  booksCreated: number;
  lotusesCreated: number;
  dispose: () => void;
}

interface BottlePreset {
  brand: Ep1BrandKey;
  silhouette: BottleSilhouette;
  glassHex: string;
  glassAlpha: number;
  liquidHex: string;
  liquidAlpha?: number;
  liquidFill: number;
  capHex: string;
  capMetallic?: number;
}

const HOUSEHOLD_BOTTLES: readonly BottlePreset[] = [
  {
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#422108",
    glassAlpha: 0.74,
    liquidHex: "#6f390a",
    liquidAlpha: 0.78,
    liquidFill: 0.76,
    capHex: "#c9a038",
    capMetallic: 0.84,
  },
  {
    brand: "kampot_fish_sauce",
    silhouette: "longneck",
    glassHex: "#361808",
    glassAlpha: 0.68,
    liquidHex: "#240d04",
    liquidAlpha: 0.82,
    liquidFill: 0.8,
    capHex: "#c8241c",
  },
  {
    brand: "knife_oil_label",
    silhouette: "oilFlask",
    glassHex: "#d6d8c8",
    glassAlpha: 0.22,
    liquidHex: "#c98512",
    liquidAlpha: 0.62,
    liquidFill: 0.76,
    capHex: "#e6b822",
  },
  {
    brand: "pearl_river_vinegar",
    silhouette: "oilFlask",
    glassHex: "#c8d6ce",
    glassAlpha: 0.24,
    liquidHex: "#d4dfd4",
    liquidAlpha: 0.16,
    liquidFill: 0.78,
    capHex: "#e4e2da",
  },
  {
    brand: "erguotou_rice_wine",
    silhouette: "oilFlask",
    glassHex: "#1c5e32",
    glassAlpha: 0.48,
    liquidHex: "#c0dac8",
    liquidAlpha: 0.16,
    liquidFill: 0.74,
    capHex: "#c62420",
  },
  {
    brand: "three_crabs_sauce",
    silhouette: "longneck",
    glassHex: "#3b1b0a",
    glassAlpha: 0.72,
    liquidHex: "#2a1106",
    liquidFill: 0.82,
    capHex: "#1d7a3a",
  },
  {
    brand: "chinsu_chili_label",
    silhouette: "longneck",
    glassHex: "#8c1a12",
    glassAlpha: 0.82,
    liquidHex: "#a81810",
    liquidFill: 0.84,
    capHex: "#c82018",
  },
  {
    brand: "coca_cola_label",
    silhouette: "longneck",
    glassHex: "#2c4632",
    glassAlpha: 0.56,
    liquidHex: "#1c0e08",
    liquidFill: 0.78,
    capHex: "#c8241c",
    capMetallic: 0.75,
  },
  {
    brand: "maggi_seasoning",
    silhouette: "longneck",
    glassHex: "#28180a",
    glassAlpha: 0.8,
    liquidHex: "#1a0c04",
    liquidFill: 0.78,
    capHex: "#e8bc28",
  },
  {
    brand: "nin_jiom_bottle",
    silhouette: "apothecary",
    glassHex: "#3a2210",
    glassAlpha: 0.78,
    liquidHex: "#1e0e06",
    liquidFill: 0.75,
    capHex: "#b8241a",
  },
  {
    brand: "dettol_label",
    silhouette: "apothecary",
    glassHex: "#5c3614",
    glassAlpha: 0.72,
    liquidHex: "#8c5618",
    liquidFill: 0.7,
    capHex: "#1c6b3a",
  },
  {
    brand: "florida_water_label",
    silhouette: "tonic",
    glassHex: "#1c5e32",
    glassAlpha: 0.64,
    liquidHex: "#2e7c44",
    liquidFill: 0.76,
    capHex: "#c9a44c",
    capMetallic: 0.72,
  },
];

function hideMesh(mesh: Mesh): void {
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.setEnabled(false);
}

function worldBox(mesh: Mesh) {
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

/**
 * Runs inside `ActOne.ts` `beforeBatch` BEFORE `loadArea` merges static meshes:
 *
 * 1. **Water Jars (`MAHS-IDN-COL-028-O-0002*`)**: Replaces all 11 broken crusty photogrammetry
 *    water jars (`bath_jar_0/1`, `front_water_jar_0..2`, `water_jar.002..008`) with clean,
 *    sculptural glazed Cambodian Martaban stoneware `peang` jars whose rims align flush with
 *    existing wooden lids & dippers (saving ~200K triangles!).
 * 2. **Enamelware Pots (`pot_enamel_01*`)**: Replaces the garish spiky red-flame texture on
 *    all village enamel pots (`store_shelving` pot, `bath_basin`, etc.) with clean vintage
 *    speckled dark-cobalt enamelware (`enamel_pot_clean.webp`).
 * 3. **Real Wall Calendar (`hall_calendar`)**: Upgrades the village house hall wall calendar
 *    to our crisp May 1998 Cambodian wall calendar (`cambodia_real_calendar.webp`).
 * 4. **All Lotuses (`hall_altar_review`, `hall_table_offerings`, `kanha_offering_lotus_stem`)**:
 *    Replaces crude bulbous altar/table lotuses & fixes the missing lotus buds on Kanha's shrine
 *    with 3-tier sculpted botanical pink Khmer lotuses (`ផ្កាឈូក`) seated properly inside vases.
 * 5. **All Blank & Generic Bottles**:
 *    - Replaces all 4 blank white store shelf bottles (`store_shelf_things_hp_bottle_glass`)
 *      plus `bath_things`, `dress_locked`, `dress_store` blank glass bottles, funeral table
 *      water bottles (`fu_table_water_rv_*`), Neak Ta shrine bottles, and oil pickup bottle meshes
 *      with photorealistic translucent real-branded Cambodian & non-Thai regional bottles.
 *    - Upgrades shop glass bottle materials (`M_vroad_goods_glass*`) to realistic glossy glass.
 * 6. **All Books (`wash_room_shelf`, `dress_vuthy`, `study_books`, `dress_attic`)**:
 *    - Replaces the ugly grey flat slabs (`wash_room_rv_folded_linen`) and protruding red joss
 *      sticks (`wash_room_offering_joss_stick`) on `wash_room_shelf` with ~76 real multi-part
 *      Cambodian & classic hardcover books across all 6 wooden shelf tiers!
 *    - Replaces plain untextured book/ledger blocks in Vuthy's room, Uncle Sok's study, and
 *      the attic with detailed multi-part real Cambodian books & ledgers.
 */
export function applyVillageRealisticUpgrades(
  scene: Scene,
  container: AssetContainer,
  maxLights = 8,
): VillageRealisticUpgradesResult {
  const root = new TransformNode("village_realistic_upgrades_root", scene);
  const lib = new RealisticPropLibrary(scene, "vreal", maxLights);
  const createdMeshes: Mesh[] = [];
  const swappedTextures: Texture[] = [];
  const customMats: PBRMaterial[] = [];

  let jarsReplaced = 0;
  let bottlesReplaced = 0;
  let booksCreated = 0;
  let lotusesCreated = 0;

  const findMesh = (name: string): Mesh | undefined =>
    container.meshes.find((m): m is Mesh => m instanceof Mesh && m.name === name);

  // =========================================================================
  // 1. CLEAN VINTAGE ENAMELWARE POT TEXTURE (fixes garish red-flame pot_enamel_01)
  // =========================================================================
  for (const mat of container.materials) {
    if (mat instanceof PBRMaterial && /^pot_enamel_01/i.test(mat.name)) {
      const t = swapMaterialAlbedoTexture(
        scene,
        mat.name,
        villageBrandTextureUrl("enamel_pot_clean"),
        {
          albedoColor: new Color3(0.88, 0.9, 0.94),
          roughness: 0.28,
          clearCoat: 0.52,
          defaultInvertY: false,
        },
      );
      if (t) swappedTextures.push(t);
    }
  }

  // Polish shop glass bottle materials so Barber & Grocery bottles look like glossy real glass
  const polishGlass = (matName: string, hex: string, alpha: number, roughness: number) => {
    const mat = scene.getMaterialByName(matName);
    if (!(mat instanceof PBRMaterial)) return;
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = 0.04;
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = 0.9;
    mat.clearCoat.roughness = 0.08;
  };
  // Polish shop glass materials: crystal-clear dark-tinted glass for display cases & petrol bottles
  // (bright white albedo with alpha > 0.35 turns glass cases & bottles milky under warm shop lamps!)
  polishGlass("M_vroad_goods_glass", "#1e282c", 0.16, 0.05);
  polishGlass("M_vroad_goods_glass_green", "#195e30", 0.52, 0.08);
  polishGlass("M_vroad_goods_glass_amber", "#52280a", 0.64, 0.08);

  // =========================================================================
  // 2. REAL CAMBODIAN WALL CALENDAR ON VILLAGE HOUSE `hall_calendar`
  // =========================================================================
  const hallCal = findMesh("hall_calendar");
  if (hallCal) {
    const calMat = new PBRMaterial("M_hall_calendar_real_khmer", scene);
    const calTex = new Texture(
      villageBrandTextureUrl("cambodia_real_calendar"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    calTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    calTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    calTex.anisotropicFilteringLevel = 4;
    calMat.albedoTexture = calTex;
    calMat.albedoColor = new Color3(0.92, 0.9, 0.86);
    calMat.roughness = 0.84;
    calMat.metallic = 0;
    calMat.maxSimultaneousLights = maxLights;
    hallCal.material = calMat;
    swappedTextures.push(calTex);
    customMats.push(calMat);
  }

  // =========================================================================
  // 3. REPLACE ALL 11 BROKEN CRUSTY WATER JARS (`MAHS-IDN-COL-028-O-0002*`)
  // =========================================================================
  const jarMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      /MAHS-IDN-COL-028-O-0002/i.test(m.material?.name ?? ""),
  );
  jarMeshes.forEach((jar, idx) => {
    const box = worldBox(jar);
    const maxR = Math.max(box.extendSizeWorld.x, box.extendSizeWorld.z);
    // Slightly refine radius to 94% of noisy shard bbox so smooth stoneware sits cleanly inside colliders
    buildRealisticPeangJar(scene, lib, root, createdMeshes, {
      name: `vreal_peang_${jar.name}_${idx}`,
      x: box.centerWorld.x,
      z: box.centerWorld.z,
      minY: box.minimumWorld.y,
      maxY: box.maximumWorld.y,
      maxRadius: maxR * 0.94,
      rotY: idx * 1.15,
      withWater: true,
    });
    hideMesh(jar);
    jarsReplaced++;
  });

  // =========================================================================
  // 4. PHOTOREALISTIC BOTANICAL PINK LOTUSES (`hall_altar`, `hall_table`, `kanha`)
  // =========================================================================
  // A. Upstairs hall altar brass vases (left & right of Uncle Sok's portrait)
  const altarStem = findMesh("hall_altar_review_offering_lotus_stem");
  const altarBud = findMesh("hall_altar_review_offering_lotus_bud");
  if (altarStem) {
    const box = worldBox(altarStem);
    const mouthY = box.minimumWorld.y + 0.03; // vase mouth rim ~4.146
    const zMid = box.centerWorld.z;
    const halfSpan = Math.max(0.45, box.extendSizeWorld.x - 0.025);
    const cx = box.centerWorld.x;

    // Each brass vase holds a balanced, graceful 3-stem Cambodian temple lotus arrangement
    for (const side of [-1, 1]) {
      const vx = cx + side * halfSpan;
      const vaseSpecs: readonly {
        dx: number;
        dz: number;
        h: number;
        scale: number;
        rotX: number;
        rotZ: number;
        style: "bud" | "halfOpen";
      }[] = [
        {
          dx: 0.0,
          dz: -0.004,
          h: 0.165,
          scale: 1.08,
          rotX: 0.05,
          rotZ: -side * 0.04,
          style: "halfOpen",
        },
        {
          dx: -side * 0.038,
          dz: 0.014,
          h: 0.125,
          scale: 0.94,
          rotX: 0.16,
          rotZ: side * 0.19,
          style: "bud",
        },
        {
          dx: side * 0.036,
          dz: -0.018,
          h: 0.138,
          scale: 0.9,
          rotX: -0.14,
          rotZ: -side * 0.18,
          style: "bud",
        },
      ];
      vaseSpecs.forEach((sp, k) => {
        buildRealisticLotus(scene, lib, root, createdMeshes, {
          name: `vreal_altar_lotus_${side > 0 ? "r" : "l"}_${k}`,
          budPos: new Vector3(vx + sp.dx, mouthY + sp.h, zMid + sp.dz),
          stemStart: new Vector3(vx, mouthY - 0.045, zMid),
          scale: sp.scale,
          rot: new Vector3(sp.rotX, k * 1.4, sp.rotZ),
          style: sp.style,
        });
        lotusesCreated++;
      });
    }
    hideMesh(altarStem);
    if (altarBud) hideMesh(altarBud);
  }

  // B. Hall side table brass vase (Image 9 bottom-left poking lotus bug — properly seated!)
  const tableVase = findMesh("hall_table_vase");
  const tableStem = findMesh("hall_table_offerings_offering_lotus_stem");
  const tableBud = findMesh("hall_table_offerings_offering_lotus_bud");
  if (tableVase || tableStem) {
    const vbox = tableVase ? worldBox(tableVase) : worldBox(tableStem!);
    const mouthY = tableVase ? vbox.maximumWorld.y : vbox.minimumWorld.y + 0.045;
    const vx = vbox.centerWorld.x;
    const vz = vbox.centerWorld.z;
    const specs = [
      { dx: -0.012, dz: -0.008, h: 0.105, scale: 0.86, rot: new Vector3(0.08, 0.3, 0.12) },
      { dx: 0.018, dz: 0.01, h: 0.082, scale: 0.78, rot: new Vector3(-0.1, 2.1, -0.16) },
    ];
    specs.forEach((sp, k) => {
      buildRealisticLotus(scene, lib, root, createdMeshes, {
        name: `vreal_hall_table_lotus_${k}`,
        budPos: new Vector3(vx + sp.dx, mouthY + sp.h, vz + sp.dz),
        stemStart: new Vector3(vx, mouthY - 0.035, vz),
        scale: sp.scale,
        rot: sp.rot,
        style: k === 0 ? "halfOpen" : "bud",
      });
      lotusesCreated++;
    });
    if (tableStem) hideMesh(tableStem);
    if (tableBud) hideMesh(tableBud);
  }

  // C. Kanha's shrine (fix missing lotus buds on bare stems `kanha_offering_lotus_stem`!)
  const kanhaStem = findMesh("kanha_offering_lotus_stem");
  if (kanhaStem) {
    const kbox = worldBox(kanhaStem);
    const kx = kbox.centerWorld.x;
    const kz = kbox.centerWorld.z;
    const baseY = kbox.minimumWorld.y;
    const specs = [
      { dx: -0.014, dz: -0.006, h: 0.135, scale: 0.88, rot: new Vector3(0.06, 0.4, 0.14) },
      { dx: 0.016, dz: 0.01, h: 0.112, scale: 0.8, rot: new Vector3(-0.12, 2.4, -0.15) },
    ];
    specs.forEach((sp, k) => {
      buildRealisticLotus(scene, lib, root, createdMeshes, {
        name: `vreal_kanha_lotus_${k}`,
        budPos: new Vector3(kx + sp.dx, baseY + sp.h, kz + sp.dz),
        stemStart: new Vector3(kx, baseY, kz),
        scale: sp.scale,
        rot: sp.rot,
        style: "bud",
      });
      lotusesCreated++;
    });
    hideMesh(kanhaStem);
  }

  // =========================================================================
  // 5. REPLACE ALL BLANK / UNBRANDED BOTTLES WITH REAL-BRANDED MULTI-PART BOTTLES
  // =========================================================================
  const replaceBottleRow = (
    meshName: string,
    count: number,
    brandIndices: readonly number[],
    heights: readonly number[],
    radius = 0.033,
    yawBase = Math.PI,
  ) => {
    const m = findMesh(meshName);
    if (!m) return;
    const box = worldBox(m);
    const minY = box.minimumWorld.y;
    const zMid = box.centerWorld.z;
    const xStart = count === 1 ? box.centerWorld.x : box.minimumWorld.x + radius * 1.15;
    const xEnd = count === 1 ? box.centerWorld.x : box.maximumWorld.x - radius * 1.15;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const bx = xStart + (xEnd - xStart) * t;
      const bz = zMid + (i % 2 === 0 ? -0.008 : 0.009);
      const preset =
        HOUSEHOLD_BOTTLES[brandIndices[i % brandIndices.length] % HOUSEHOLD_BOTTLES.length];
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: `vreal_btl_${meshName}_${i}`,
        ...preset,
        height: heights[i % heights.length],
        radius,
        pos: new Vector3(bx, minY, bz),
        rotY: yawBase + (((i * 37) % 10) - 5) * 0.06,
      });
      bottlesReplaced++;
    }
    hideMesh(m);
  };

  // A. Image 11: 4 blank white frosted bottles on store_shelving -> Angkor Beer, Kampot Fish Sauce, Knife Oil, Pearl River Vinegar
  replaceBottleRow(
    "store_shelf_things_hp_bottle_glass",
    4,
    [0, 1, 2, 3],
    [0.245, 0.272, 0.238, 0.268],
    0.033,
    0,
  );
  // B. Bathroom shelf single blank bottle -> Florida Water green cologne
  replaceBottleRow("bath_things_hp_bottle_glass", 1, [11], [0.185], 0.028, Math.PI * 0.5);
  // C. Locked room table 5 blank bottles
  replaceBottleRow(
    "dress_locked_hp_bottle_glass",
    5,
    [0, 4, 9, 10, 7],
    [0.235, 0.215, 0.195, 0.22, 0.23],
    0.031,
    0,
  );
  // D. Store room floor 6 blank bottles
  replaceBottleRow(
    "dress_store_hp_bottle_glass",
    6,
    [0, 1, 5, 2, 6, 8],
    [0.265, 0.285, 0.25, 0.275, 0.24, 0.258],
    0.034,
    0,
  );

  // E. Image 8 bottom-left: 3 milky opaque funeral table water bottles -> crystal-clear Vital Premium Water PET bottles!
  const fuPet = findMesh("fu_table_water_rv_pet_bottle");
  if (fuPet) {
    const fuBox = worldBox(fuPet);
    const fuY = fuBox.minimumWorld.y;
    // Exact relative offsets of the 3 water bottles measured inside fu_table_water_rv_pet_bottle
    const leftX = fuBox.minimumWorld.x + 0.032;
    const rightX = fuBox.maximumWorld.x - 0.032;
    const zMin = fuBox.minimumWorld.z;
    const zMax = fuBox.maximumWorld.z;
    const positions = [
      new Vector3(leftX, fuY, zMax - 0.032),
      new Vector3(rightX - 0.08, fuY, (zMin + zMax) * 0.5),
      new Vector3(rightX, fuY, zMin + 0.032),
    ];
    positions.forEach((pos, k) => {
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: `vreal_fu_vital_water_${k}`,
        brand: "vital_water_label",
        silhouette: "waterPet",
        glassHex: "#a8d6ec",
        glassAlpha: 0.2,
        glassRoughness: 0.05,
        liquidHex: "#5ea8cc",
        liquidAlpha: 0.14,
        liquidFill: 0.84,
        capHex: "#186cb2",
        capMetallic: 0.06,
        height: 0.218,
        radius: 0.031,
        pos,
        rotY: -0.18 + k * 0.24,
      });
      bottlesReplaced++;
    });
    for (const part of [
      "fu_table_water_rv_pet_bottle",
      "fu_table_water_rv_bottle_water",
      "fu_table_water_rv_bottle_label",
      "fu_table_water_rv_bottle_cap",
    ]) {
      const pm = findMesh(part);
      if (pm) hideMesh(pm);
    }
  }

  // F. Neak Ta roadside shrine bottles -> Erguotou Rice Spirit + Angkor Beer
  replaceBottleRow("neakta_review_rv_rice_wine_bottle", 1, [4], [0.255], 0.032, Math.PI * 0.5);
  replaceBottleRow("neakta_shrine_neakta_bottle_glass", 1, [0], [0.248], 0.033, -Math.PI * 0.4);

  // G. Oil pickup bottles (`oil_*_mesh` inside dynamic `interact_oil_*` anchors — preserve pickability!)
  for (const oilName of [
    "oil_hall_mesh",
    "oil_kitchen_mesh",
    "oil_shed_1_mesh",
    "oil_shed_2_mesh",
    "oil_tent_mesh",
  ]) {
    const oilMesh = findMesh(oilName);
    if (!oilMesh || !oilMesh.parent) continue;
    const obox = worldBox(oilMesh);
    const parentNode = oilMesh.parent as TransformNode;
    const pickupParts: Mesh[] = [];
    const oilModel = buildRealisticBottle(scene, lib, parentNode, pickupParts, {
      name: `vreal_${oilName}`,
      brand: "caltex_kerosene",
      silhouette: "oilFlask",
      glassHex: "#cfd4b8",
      glassAlpha: 0.44,
      glassRoughness: 0.1,
      liquidHex: "#c99628",
      liquidFill: 0.82,
      capHex: "#b82218",
      capMetallic: 0.2,
      height: Math.max(0.2, obox.maximumWorld.y - obox.minimumWorld.y),
      radius: 0.036,
      pos: Vector3.Zero(),
      rotY: 0.4,
    });
    // Seat base flush at original mesh bottom in world space while staying parented to interact_oil_*
    oilModel.setAbsolutePosition(
      new Vector3(obox.centerWorld.x, obox.minimumWorld.y, obox.centerWorld.z),
    );
    for (const pm of pickupParts) {
      pm.isPickable = true; // Keep interactable pickup raycast working!
      container.meshes.push(pm);
    }
    container.transformNodes.push(oilModel);
    hideMesh(oilMesh);
    bottlesReplaced++;
  }

  // =========================================================================
  // 6. REAL DETAILED CAMBODIAN & CLASSIC BOOKS ACROSS VILLAGE HOUSE
  // =========================================================================
  const rand = seededRandom(199805);
  const atlases: readonly BookAtlasKind[] = ["khmer", "khmer", "classicA", "classicB"];

  // A. Image 13: `wash_room_shelf` — replace ugly grey flat slabs & protruding red joss sticks
  //    with a rich 6-tier library of real multi-part Cambodian & classic hardcover books!
  const washShelf = findMesh("wash_room_shelf");
  if (washShelf) {
    for (const ugly of [
      "wash_room_rv_folded_linen",
      "wash_room_rv_brown_paper",
      "wash_room_offering_joss_stick",
      "wash_room_rv_red_thread",
    ]) {
      const m = findMesh(ugly);
      if (m) hideMesh(m);
    }

    const sb = worldBox(washShelf);
    // Exact 6 shelf surface offsets above wash_room_shelf base (verified against GLB vertices)
    const shelfTiers: readonly { dy: number; maxH: number; mode: "standing" | "mixed" }[] = [
      { dy: 0.108, maxH: 0.215, mode: "mixed" },
      { dy: 0.392, maxH: 0.212, mode: "standing" },
      { dy: 0.672, maxH: 0.216, mode: "mixed" },
      { dy: 0.96, maxH: 0.24, mode: "standing" },
      { dy: 1.276, maxH: 0.285, mode: "mixed" },
      { dy: 1.666, maxH: 0.29, mode: "standing" },
    ];

    // Shelf back is at maxX (+2.92), open front faces -X (+2.339).
    // Align book spines facing -X (rotY = -Math.PI/2) neatly recessed inside the front edge!
    const spineFaceX = sb.minimumWorld.x + 0.125;
    const zMin = sb.minimumWorld.z + 0.085;
    const zMax = sb.maximumWorld.z - 0.085;
    let bookId = 0;

    for (let ti = 0; ti < shelfTiers.length; ti++) {
      const tier = shelfTiers[ti];
      const shelfY = sb.minimumWorld.y + tier.dy;
      let cursorZ = zMin;

      // On mixed shelves, place a neat horizontal stack of 3–4 classic books on one end
      if (tier.mode === "mixed" && ti % 2 === 0) {
        let stackY = shelfY;
        const stackCount = 3 + (ti === 4 ? 1 : 0);
        const stackCenterZ = cursorZ + 0.125;
        for (let s = 0; s < stackCount; s++) {
          const bt = 0.026 + rand() * 0.014;
          const bh = 0.195 + rand() * 0.035;
          const bd = 0.145 + rand() * 0.025;
          const atlas = atlases[bookId % atlases.length];
          const cell = (bookId * 5 + ti * 3 + s) % 16;
          // Lying book: rotate -PI/2 around Z so local +X (front cover) faces +Y (up!),
          // and rotY = -PI/2 so spine faces -X (outward from shelf!).
          // When rotated around Z by +PI/2, local X in [-bt/2..bt/2] becomes Y in [-bt/2..bt/2],
          // local Y in [0..bh] becomes -X! So place pos.x at spineFaceX + bd/2 + 0.02 and center properly:
          const bNode = buildRealisticBook(scene, lib, root, createdMeshes, {
            name: `vreal_ws_stack_${bookId++}`,
            thickness: bt,
            height: bh,
            depth: bd,
            atlas,
            cellIndex: cell,
            pos: new Vector3(
              spineFaceX + bd * 0.5 + 0.02,
              stackY + bt * 0.5,
              stackCenterZ + (rand() - 0.5) * 0.016,
            ),
            rot: new Vector3(Math.PI * 0.5, -Math.PI * 0.5 + (rand() - 0.5) * 0.12, Math.PI * 0.5),
          });
          // Re-center the lying book along local Y (height) since origin was at bottom edge of standing book
          bNode.position.z -= bh * 0.5;
          // Shift back onto stackCenterZ cleanly
          bNode.position.z = stackCenterZ - bh * 0.5 + (rand() - 0.5) * 0.014;
          // Actually simplest zero-ambiguity horizontal book: place pos at (x, stackY + bt/2, z) with rot = (0, -PI/2, PI/2)
          // Wait: in Babylon Euler YXZ order: rotZ=PI/2 turns local Y->-X, local X->+Y!
          // Then rotY=-PI/2 turns local +Z->-X (spine outward!) and local -X->-Z (height along -Z)!
          // Let's keep horizontal book orientation super clean using rotZ = Math.PI/2, rotY = -Math.PI/2:
          // Local Y (0..bh) goes along -Z! So setting pos.z = stackCenterZ + bh*0.5 centers the book at stackCenterZ!
          bNode.rotation.set(0, -Math.PI * 0.5 + (rand() - 0.5) * 0.1, Math.PI * 0.5);
          bNode.position.set(
            spineFaceX + bd * 0.5 + 0.03,
            stackY + bt * 0.5,
            stackCenterZ + bh * 0.5,
          );
          stackY += bt + 0.001;
          booksCreated++;
        }
        cursorZ += 0.285;
      }

      // Standing row of varied real books filling the shelf cleanly with organic height/thickness rhythm
      while (cursorZ < zMax - 0.05) {
        // Occasional tiny realistic gap between book clusters
        if (rand() < 0.08 && cursorZ > zMin + 0.18 && cursorZ < zMax - 0.22) {
          cursorZ += 0.045;
        }
        const bt = 0.024 + rand() * 0.024;
        if (cursorZ + bt > zMax) break;
        const bh = Math.min(tier.maxH, Math.max(0.165, tier.maxH * (0.76 + rand() * 0.22)));
        const bd = 0.155 + rand() * 0.042;
        const atlas = atlases[bookId % atlases.length];
        const cell = (bookId * 7 + ti * 5) % 16;

        // Slight natural lean on the very last book of a cluster if space remains
        const isLast = cursorZ + bt + 0.06 > zMax;
        const tilt = isLast && rand() < 0.55 ? 0.14 : (rand() - 0.5) * 0.03;

        // Standing book: rotY = -Math.PI/2 points spine (+Z) directly outward (-X),
        // thickness (local X) runs along +Z!
        buildRealisticBook(scene, lib, root, createdMeshes, {
          name: `vreal_ws_book_${bookId++}`,
          thickness: bt,
          height: bh,
          depth: bd,
          atlas,
          cellIndex: cell,
          pos: new Vector3(
            spineFaceX + bd * 0.5 + (rand() - 0.5) * 0.014,
            shelfY + bt * 0.5 * Math.abs(Math.sin(tilt)),
            cursorZ + bt * 0.5 + (tilt > 0.05 ? 0.015 : 0),
          ),
          rot: new Vector3(0, -Math.PI * 0.5, tilt),
        });
        cursorZ += bt + 0.003;
        booksCreated++;
      }
    }
  }

  // B. Replace flat untextured book rows in Vuthy's bedroom & Uncle Sok's study
  const replaceBookRow = (
    meshNames: readonly string[],
    spineFacesPosZ: boolean,
    atlasBias: BookAtlasKind,
  ) => {
    const found = meshNames.map(findMesh).filter((m): m is Mesh => !!m);
    if (!found.length) return;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of found) {
      const b = worldBox(m);
      min.minimizeInPlace(b.minimumWorld);
      max.maximizeInPlace(b.maximumWorld);
      hideMesh(m);
    }
    const spanX = max.x - min.x;
    const shelfY = min.y;
    const midZ = (min.z + max.z) * 0.5;
    const maxH = Math.min(0.26, Math.max(0.18, max.y - min.y));
    const depth = Math.min(0.19, Math.max(0.14, max.z - min.z));
    let x = min.x + 0.01;
    let i = 0;
    while (x < max.x - 0.035) {
      const bt = 0.025 + rand() * 0.02;
      if (x + bt > max.x) break;
      const bh = maxH * (0.8 + rand() * 0.18);
      buildRealisticBook(scene, lib, root, createdMeshes, {
        name: `vreal_row_${meshNames[0]}_${i}`,
        thickness: bt,
        height: bh,
        depth,
        atlas: i % 3 === 0 ? "classicA" : atlasBias,
        cellIndex: (i * 5 + 2) % 16,
        pos: new Vector3(x + bt * 0.5, shelfY, midZ),
        rot: new Vector3(0, spineFacesPosZ ? 0 : Math.PI, 0),
      });
      x += bt + 0.003;
      i++;
      booksCreated++;
    }
    if (spanX < 0.05) return;
  };

  replaceBookRow(
    [
      "dress_vuthy_hp_book_brown",
      "dress_vuthy_hp_book_red",
      "dress_vuthy_hp_book_pages",
      "dress_vuthy_nr_ledger",
    ],
    true,
    "khmer",
  );
  replaceBookRow(["study_books_nr_ledger", "study_books_hp_ledger_page"], true, "khmer");

  // C. Attic ledger stack (`dress_attic_nr_ledger`) -> 3 detailed antique Khmer ledgers stacked neatly
  const atticLedgers = findMesh("dress_attic_nr_ledger");
  if (atticLedgers) {
    const ab = worldBox(atticLedgers);
    let sy = ab.minimumWorld.y;
    for (let k = 0; k < 3; k++) {
      const bt = 0.048;
      buildRealisticBook(scene, lib, root, createdMeshes, {
        name: `vreal_attic_ledger_${k}`,
        thickness: bt,
        height: 0.28,
        depth: 0.22,
        atlas: "khmer",
        cellIndex: 7 + k,
        pos: new Vector3(ab.centerWorld.x + (k - 1) * 0.03, sy + bt * 0.5, ab.centerWorld.z + 0.14),
        rot: new Vector3(0, -Math.PI * 0.5 + (k - 1) * 0.14, Math.PI * 0.5),
      });
      sy += bt + 0.002;
      booksCreated++;
    }
    hideMesh(atticLedgers);
  }

  // Push all newly created static meshes into `container.meshes` so `loadArea`'s `batchStatics`
  // automatically merges them into optimal spatial batches by material!
  for (const m of createdMeshes) {
    m.computeWorldMatrix(true);
    m.setParent(null);
    container.meshes.push(m);
  }

  console.info(
    `[VillageRealisticUpgrades] ${jarsReplaced} peang jars, ${bottlesReplaced} real bottles, ${booksCreated} real books, ${lotusesCreated} botanical lotuses upgraded`,
  );

  return {
    root,
    jarsReplaced,
    bottlesReplaced,
    booksCreated,
    lotusesCreated,
    dispose: () => {
      root.dispose();
      for (const m of customMats) m.dispose(false, false);
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
    },
  };
}
