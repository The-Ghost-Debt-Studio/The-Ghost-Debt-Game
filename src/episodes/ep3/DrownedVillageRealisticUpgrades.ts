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
  buildRealisticBook,
  buildRealisticBottle,
  buildRealisticPeangJar,
  type BookAtlasKind,
  type BottleSilhouette,
} from "@/shared/RealisticKhmerProps";
import {
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type Ep1BrandKey,
} from "@/episodes/ep1/village/VillageBrandLibrary";

export interface DrownedVillageUpgradesResult {
  root: TransformNode;
  jarsReplaced: number;
  bottlesReplaced: number;
  booksCreated: number;
  dispose: () => void;
}

interface BottleSpec {
  brand: Ep1BrandKey;
  silhouette: BottleSilhouette;
  glassHex: string;
  glassAlpha: number;
  liquidHex: string;
  liquidAlpha?: number;
  capHex: string;
  capMetallic?: number;
}

const CLINIC_BOTTLES: readonly BottleSpec[] = [
  {
    brand: "clinic_apothecary_a",
    silhouette: "apothecary",
    glassHex: "#482610",
    glassAlpha: 0.76,
    liquidHex: "#6e3814",
    capHex: "#201e1c",
  },
  {
    brand: "clinic_apothecary_b",
    silhouette: "apothecary",
    glassHex: "#1c5636",
    glassAlpha: 0.68,
    liquidHex: "#2d7448",
    capHex: "#c4a052",
    capMetallic: 0.65,
  },
  {
    brand: "dettol_label",
    silhouette: "apothecary",
    glassHex: "#5c3614",
    glassAlpha: 0.74,
    liquidHex: "#8c5618",
    capHex: "#1c6b3a",
  },
  {
    brand: "nin_jiom_bottle",
    silhouette: "apothecary",
    glassHex: "#3a2210",
    glassAlpha: 0.78,
    liquidHex: "#1e0e06",
    capHex: "#b8241a",
  },
  {
    brand: "eagle_oil_label",
    silhouette: "tonic",
    glassHex: "#1c622b",
    glassAlpha: 0.66,
    liquidHex: "#2e7c3a",
    capHex: "#c9a44c",
    capMetallic: 0.72,
  },
  {
    brand: "axe_oil_label",
    silhouette: "apothecary",
    glassHex: "#b8d4c0",
    glassAlpha: 0.26,
    liquidHex: "#cce0b8",
    liquidAlpha: 0.2,
    capHex: "#e6e2d6",
  },
];

const MARKET_BOTTLES: readonly BottleSpec[] = [
  {
    brand: "kampot_fish_sauce",
    silhouette: "longneck",
    glassHex: "#361808",
    glassAlpha: 0.68,
    liquidHex: "#240d04",
    liquidAlpha: 0.82,
    capHex: "#c8241c",
  },
  {
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#422108",
    glassAlpha: 0.74,
    liquidHex: "#6f390a",
    liquidAlpha: 0.78,
    capHex: "#c9a038",
    capMetallic: 0.84,
  },
  {
    brand: "vital_water_label",
    silhouette: "waterPet",
    glassHex: "#a8d6ec",
    glassAlpha: 0.2,
    liquidHex: "#5ea8cc",
    liquidAlpha: 0.14,
    capHex: "#186cb2",
  },
  {
    brand: "erguotou_rice_wine",
    silhouette: "oilFlask",
    glassHex: "#1c5e32",
    glassAlpha: 0.48,
    liquidHex: "#c0dac8",
    liquidAlpha: 0.16,
    capHex: "#c62420",
  },
  {
    brand: "florida_water_label",
    silhouette: "tonic",
    glassHex: "#1c5e32",
    glassAlpha: 0.64,
    liquidHex: "#2e7c44",
    capHex: "#c9a44c",
    capMetallic: 0.72,
  },
  {
    brand: "knife_oil_label",
    silhouette: "oilFlask",
    glassHex: "#d6d4c4",
    glassAlpha: 0.42,
    liquidHex: "#d4981c",
    capHex: "#e6b822",
  },
];

function hideMesh(mesh: Mesh): void {
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.setEnabled(false);
}

/**
 * Upgrades Episode 3 (Drowned Village & Clinic) props inside `beforeBatch`:
 * 1. Replaces ALL 13 broken crusty `MAHS-IDN-COL-028-O-0002` water jars (~390K wasted tris!)
 *    with clean, sculptural glazed Cambodian Martaban stoneware `peang` jars.
 * 2. Replaces Poly Haven `pot_enamel_01`'s spiky red-flame texture on all 22 enamel pots
 *    with clean vintage speckled enamelware (`enamel_pot_clean.webp`).
 * 3. Upgrades `torn_calendar_key` (safe clue calendar in clinic) from blank ivory onto the
 *    real weathered May 1998 Cambodian calendar (`cambodia_calendar_ep3_torn.webp`).
 * 4. Replaces ALL blank/unbranded market & clinic bottles (`herbal_jars_bottle*`,
 *    `tea_jars_bottle*`, `vault_shelf_w_bottle*`, `dispensary_shelf_*_bottle*`,
 *    `sterile_shelves_bottle*`) with realistic translucent glass real-branded bottles.
 * 5. Replaces ALL flat `clinic_ledger_row*` & `clinic_fallen_ledger*` boxes with real
 *    multi-part 3D Khmer medical registers & classic hardcover books!
 */
export function applyDrownedVillageRealisticUpgrades(
  scene: Scene,
  container: AssetContainer,
  maxLights = 8,
): DrownedVillageUpgradesResult {
  const root = new TransformNode("ep3_realistic_upgrades_root", scene);
  const lib = new RealisticPropLibrary(scene, "ep3real", maxLights);
  const createdMeshes: Mesh[] = [];
  const swappedTextures: Texture[] = [];
  const customMats: PBRMaterial[] = [];

  let jarsReplaced = 0;
  let bottlesReplaced = 0;
  let booksCreated = 0;

  // 1. Clean vintage enamelware texture on all 22 `pot_enamel_01` pots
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

  // 2. Real weathered May 1998 Cambodian calendar on `torn_calendar_key`
  const tornCal = container.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.name === "torn_calendar_key",
  );
  if (tornCal) {
    const calMat = new PBRMaterial("M_ep3_real_cambodia_calendar", scene);
    const calTex = new Texture(
      villageBrandTextureUrl("cambodia_calendar_ep3_torn"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    calTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    calTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    calTex.anisotropicFilteringLevel = 4;
    calMat.albedoTexture = calTex;
    calMat.albedoColor = new Color3(0.92, 0.9, 0.85);
    calMat.roughness = 0.88;
    calMat.metallic = 0;
    calMat.maxSimultaneousLights = maxLights;
    tornCal.material = calMat;
    swappedTextures.push(calTex);
    customMats.push(calMat);
  }

  // 3. Replace ALL 13 broken crusty `MAHS-IDN-COL-028-O-0002` water jars with clean glazed `peang` jars
  const jarMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      /MAHS-IDN-COL-028-O-0002/i.test(m.material?.name ?? ""),
  );
  jarMeshes.forEach((jar, idx) => {
    jar.computeWorldMatrix(true);
    const box = jar.getBoundingInfo().boundingBox;
    const maxR = Math.max(box.extendSizeWorld.x, box.extendSizeWorld.z);
    buildRealisticPeangJar(scene, lib, root, createdMeshes, {
      name: `ep3_real_peang_${idx}`,
      x: box.centerWorld.x,
      z: box.centerWorld.z,
      minY: box.minimumWorld.y,
      maxY: box.maximumWorld.y,
      maxRadius: maxR * 0.94,
      rotY: idx * 1.07,
      withWater: true,
    });
    hideMesh(jar);
    jarsReplaced++;
  });

  // 4. Replace ALL Ep3 clinic & market bottles with realistic real-branded translucent bottles
  const bottleMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      /^(herbal_jars|tea_jars|vault_shelf_w|dispensary_shelf_[nw]|sterile_shelves)_bottle(\.\d+)?$/.test(
        m.name,
      ),
  );
  bottleMeshes.forEach((bm, idx) => {
    bm.computeWorldMatrix(true);
    const box = bm.getBoundingInfo().boundingBox;
    const dx = box.maximumWorld.x - box.minimumWorld.x;
    const dy = box.maximumWorld.y - box.minimumWorld.y;
    const dz = box.maximumWorld.z - box.minimumWorld.z;
    const isMarket = bm.name.startsWith("herbal_jars") || bm.name.startsWith("tea_jars");
    const pool = isMarket ? MARKET_BOTTLES : CLINIC_BOTTLES;
    const spec = pool[idx % pool.length];
    const lying = dy < Math.max(dx, dz) * 0.72;
    const h = lying ? Math.max(0.12, Math.max(dx, dz)) : Math.max(0.11, dy);
    const r = lying
      ? Math.max(0.018, dy * 0.45)
      : Math.max(0.02, Math.min(0.042, Math.min(dx, dz) * 0.46));

    buildRealisticBottle(scene, lib, root, createdMeshes, {
      name: `ep3_real_btl_${idx}`,
      ...spec,
      glassRoughness: 0.11,
      liquidFill: 0.65 + ((idx * 19) % 25) * 0.01,
      height: h,
      radius: r,
      pos: new Vector3(
        box.centerWorld.x,
        lying ? box.minimumWorld.y + r : box.minimumWorld.y,
        box.centerWorld.z,
      ),
      rotX: lying ? Math.PI * 0.5 : 0,
      rotY: idx * 0.92,
    });
    hideMesh(bm);
    bottlesReplaced++;
  });

  // 5. Replace flat clinic ledger slabs (`clinic_ledger_row*` & `clinic_fallen_ledger*`) with real multi-part books!
  const rand = seededRandom(198903);
  const atlases: readonly BookAtlasKind[] = ["khmer", "khmer", "classicA", "classicB"];

  const ledgerRows = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && m.isVisible && /^clinic_ledger_row(\.\d+)?$/.test(m.name),
  );
  ledgerRows.forEach((rowMesh, rIdx) => {
    rowMesh.computeWorldMatrix(true);
    const box = rowMesh.getBoundingInfo().boundingBox;
    const dx = box.maximumWorld.x - box.minimumWorld.x;
    const dy = box.maximumWorld.y - box.minimumWorld.y;
    const dz = box.maximumWorld.z - box.minimumWorld.z;
    const alongX = dx >= dz;
    const span = alongX ? dx : dz;
    const depth = Math.min(0.22, Math.max(0.14, alongX ? dz : dx));
    const maxH = Math.min(0.29, Math.max(0.18, dy));
    const start = alongX ? box.minimumWorld.x : box.minimumWorld.z;
    const end = alongX ? box.maximumWorld.x : box.maximumWorld.z;
    let cursor = start + 0.01;
    let bi = 0;

    while (cursor < end - 0.03) {
      const bt = 0.028 + rand() * 0.024;
      if (cursor + bt > end) break;
      const bh = maxH * (0.78 + rand() * 0.2);
      const pos = alongX
        ? new Vector3(cursor + bt * 0.5, box.minimumWorld.y, box.centerWorld.z)
        : new Vector3(box.centerWorld.x, box.minimumWorld.y, cursor + bt * 0.5);
      // Spine faces out toward clinic room interior
      const rotY = alongX
        ? box.centerWorld.z > 0
          ? Math.PI
          : 0
        : box.centerWorld.x > 0
          ? -Math.PI * 0.5
          : Math.PI * 0.5;
      buildRealisticBook(scene, lib, root, createdMeshes, {
        name: `ep3_real_row_${rIdx}_${bi}`,
        thickness: bt,
        height: bh,
        depth,
        atlas: atlases[(rIdx + bi) % atlases.length],
        cellIndex: (rIdx * 5 + bi * 3) % 16,
        pos,
        rot: new Vector3(0, rotY, (rand() - 0.5) * 0.035),
      });
      cursor += bt + 0.004;
      bi++;
      booksCreated++;
    }
    if (span > 0.05) hideMesh(rowMesh);
  });

  const fallenLedgers = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && m.isVisible && /^clinic_fallen_ledger(\.\d+)?$/.test(m.name),
  );
  fallenLedgers.forEach((fm, idx) => {
    fm.computeWorldMatrix(true);
    const box = fm.getBoundingInfo().boundingBox;
    const bt = 0.034 + (idx % 3) * 0.008;
    const bh = 0.23 + (idx % 4) * 0.015;
    const bd = 0.175 + (idx % 3) * 0.012;
    buildRealisticBook(scene, lib, root, createdMeshes, {
      name: `ep3_real_fallen_${idx}`,
      thickness: bt,
      height: bh,
      depth: bd,
      atlas: atlases[idx % atlases.length],
      cellIndex: (idx * 7 + 12) % 16,
      pos: new Vector3(
        box.centerWorld.x,
        box.minimumWorld.y + bt * 0.5,
        box.centerWorld.z + bh * 0.5,
      ),
      rot: new Vector3(0, (idx * 1.17) % (Math.PI * 2), Math.PI * 0.5),
    });
    hideMesh(fm);
    booksCreated++;
  });

  for (const m of createdMeshes) {
    m.computeWorldMatrix(true);
    m.setParent(null);
    container.meshes.push(m);
  }

  console.info(
    `[DrownedVillageRealisticUpgrades] ${jarsReplaced} peang jars, ${bottlesReplaced} real bottles, ${booksCreated} real books upgraded`,
  );

  return {
    root,
    jarsReplaced,
    bottlesReplaced,
    booksCreated,
    dispose: () => {
      root.dispose();
      for (const m of customMats) m.dispose(false, false);
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
    },
  };
}
