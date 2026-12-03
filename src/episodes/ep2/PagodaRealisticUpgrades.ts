import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import {
  RealisticPropLibrary,
  buildRealisticBottle,
  buildRealisticLotus,
  buildRealisticPeangJar,
  type BottleSilhouette,
} from "@/shared/RealisticKhmerProps";
import {
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type Ep1BrandKey,
} from "@/episodes/ep1/village/VillageBrandLibrary";

export interface PagodaRealisticUpgradesResult {
  root: TransformNode;
  bottlesReplaced: number;
  jarsReplaced: number;
  lotusesCreated: number;
  dispose: () => void;
}

const SHRINE_BOTTLES: readonly {
  brand: Ep1BrandKey;
  silhouette: BottleSilhouette;
  glassHex: string;
  glassAlpha: number;
  liquidHex: string;
  capHex: string;
  capMetallic?: number;
}[] = [
  {
    brand: "vital_water_label",
    silhouette: "waterPet",
    glassHex: "#c9e2f0",
    glassAlpha: 0.4,
    liquidHex: "#9ac2d6",
    capHex: "#186cb2",
  },
  {
    brand: "fanta_orange_label",
    silhouette: "longneck",
    glassHex: "#d8c4a4",
    glassAlpha: 0.48,
    liquidHex: "#dc7614",
    capHex: "#d85a12",
    capMetallic: 0.72,
  },
  {
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#422108",
    glassAlpha: 0.78,
    liquidHex: "#6f390a",
    capHex: "#c9a038",
    capMetallic: 0.84,
  },
  {
    brand: "coca_cola_label",
    silhouette: "longneck",
    glassHex: "#2e4634",
    glassAlpha: 0.56,
    liquidHex: "#1c0e08",
    capHex: "#c8241c",
    capMetallic: 0.75,
  },
  {
    brand: "erguotou_rice_wine",
    silhouette: "oilFlask",
    glassHex: "#cad8ce",
    glassAlpha: 0.46,
    liquidHex: "#dde6dc",
    capHex: "#c62420",
  },
];

function hideMesh(mesh: Mesh): void {
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.setEnabled(false);
}

/**
 * Upgrades Episode 2 (Whispering Pagoda) props inside `beforeBatch`:
 * - All 19 plain dark-green bottles (`oil_bottle_*`, `retired_spirit_house_*_bottle`,
 *   `grove_shrine_*_bottle`, `lore_monk_inkpot`) -> real-branded Cambodian bottles & Hero inkwell
 * - Organic lotus bloom (`tank_lotus_bud`, `tank_lotus_stem`) -> 3-tier sculpted pink Khmer lotus
 *   (architectural stone finials `*_lotus_bud_*` stay untouched!)
 * - Low-poly `kuti_water_jar` -> clean glazed Cambodian Martaban stoneware `peang` water jar
 */
export function applyPagodaRealisticUpgrades(
  scene: Scene,
  container: AssetContainer,
  maxLights = 8,
): PagodaRealisticUpgradesResult {
  const root = new TransformNode("pagoda_realistic_upgrades_root", scene);
  const lib = new RealisticPropLibrary(scene, "ep2real", maxLights);
  const createdMeshes: Mesh[] = [];
  const swappedTextures: Texture[] = [];
  let bottlesReplaced = 0;
  let jarsReplaced = 0;
  let lotusesCreated = 0;

  // 1. Upgrade any organic lotus petal material (`M_ep2_lotus_petal*`) with botanical veining texture
  for (const mat of container.materials) {
    if (mat instanceof PBRMaterial && /^M_ep2_lotus_petal/i.test(mat.name)) {
      const t = swapMaterialAlbedoTexture(
        scene,
        mat.name,
        villageBrandTextureUrl("lotus_petal_bc"),
        {
          albedoColor: new Color3(0.96, 0.94, 0.96),
          roughness: 0.44,
          clearCoat: 0.22,
          defaultInvertY: false,
        },
      );
      if (t) swappedTextures.push(t);
    }
  }

  // 2. Replace organic lotus tank bloom (`tank_lotus_bud` + `tank_lotus_stem`) with realistic 3-tier pink lotus
  const tankBud = container.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.name === "tank_lotus_bud",
  );
  const tankStem = container.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.name === "tank_lotus_stem",
  );
  if (tankBud) {
    tankBud.computeWorldMatrix(true);
    const bBox = tankBud.getBoundingInfo().boundingBox;
    let stemBase = new Vector3(bBox.centerWorld.x, bBox.minimumWorld.y - 0.42, bBox.centerWorld.z);
    if (tankStem) {
      tankStem.computeWorldMatrix(true);
      const sBox = tankStem.getBoundingInfo().boundingBox;
      stemBase = new Vector3(sBox.centerWorld.x, sBox.minimumWorld.y, sBox.centerWorld.z);
      hideMesh(tankStem);
    }
    buildRealisticLotus(scene, lib, root, createdMeshes, {
      name: "ep2_real_tank_lotus",
      budPos: new Vector3(bBox.centerWorld.x, bBox.minimumWorld.y, bBox.centerWorld.z),
      stemStart: stemBase,
      scale: 1.45,
      rot: new Vector3(0.06, 0.4, -0.05),
      style: "halfOpen",
      stemRadius: 0.006,
    });
    hideMesh(tankBud);
    lotusesCreated++;
  }

  // 3. Upgrade `kuti_water_jar` into a clean glazed Cambodian Martaban stoneware `peang` jar
  const kutiJar = container.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.name === "kuti_water_jar",
  );
  if (kutiJar) {
    kutiJar.computeWorldMatrix(true);
    const jBox = kutiJar.getBoundingInfo().boundingBox;
    buildRealisticPeangJar(scene, lib, root, createdMeshes, {
      name: "ep2_real_kuti_peang",
      x: jBox.centerWorld.x,
      z: jBox.centerWorld.z,
      minY: jBox.minimumWorld.y,
      maxY: jBox.maximumWorld.y,
      maxRadius: Math.max(jBox.extendSizeWorld.x, jBox.extendSizeWorld.z),
      rotY: 0.7,
      withWater: true,
    });
    hideMesh(kutiJar);
    jarsReplaced++;
  }

  // 4. Replace all 19 plain dark-green bottles (`M_ep2_bottle`) with realistic real-branded bottles
  const bottleMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      (m.material?.name === "M_ep2_bottle" ||
        /_bottle$|^oil_bottle_\d+$|^lore_monk_inkpot$/.test(m.name)),
  );
  bottleMeshes.forEach((bm, idx) => {
    bm.computeWorldMatrix(true);
    const box = bm.getBoundingInfo().boundingBox;
    const dx = box.maximumWorld.x - box.minimumWorld.x;
    const dy = box.maximumWorld.y - box.minimumWorld.y;
    const dz = box.maximumWorld.z - box.minimumWorld.z;

    if (bm.name === "lore_monk_inkpot") {
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: "ep2_real_monk_inkpot",
        brand: "hero_ink_label",
        silhouette: "apothecary",
        glassHex: "#151822",
        glassAlpha: 0.88,
        glassRoughness: 0.14,
        capHex: "#1c1c20",
        height: Math.max(0.068, dy),
        radius: Math.max(0.025, Math.min(dx, dz) * 0.48),
        pos: new Vector3(box.centerWorld.x, box.minimumWorld.y, box.centerWorld.z),
        rotY: 0.6,
      });
    } else if (bm.name.startsWith("oil_bottle_")) {
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: `ep2_real_${bm.name}`,
        brand: idx % 2 === 0 ? "caltex_kerosene" : "knife_oil_label",
        silhouette: "oilFlask",
        glassHex: "#cfd4b8",
        glassAlpha: 0.44,
        glassRoughness: 0.1,
        liquidHex: "#c99628",
        liquidFill: 0.78,
        capHex: idx % 2 === 0 ? "#b82218" : "#e6b822",
        height: Math.max(0.145, dy),
        radius: Math.max(0.028, Math.min(dx, dz) * 0.48),
        pos: new Vector3(box.centerWorld.x, box.minimumWorld.y, box.centerWorld.z),
        rotY: idx * 0.85,
      });
    } else {
      const knockedOver = dy < Math.max(dx, dz) * 0.72;
      const preset = SHRINE_BOTTLES[idx % SHRINE_BOTTLES.length];
      const h = knockedOver ? Math.max(0.18, Math.max(dx, dz)) : Math.max(0.19, dy);
      const r = knockedOver ? Math.max(0.028, dy * 0.46) : Math.max(0.03, Math.min(dx, dz) * 0.48);
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: `ep2_real_${bm.name}_${idx}`,
        ...preset,
        glassRoughness: 0.1,
        liquidFill: 0.72,
        height: h,
        radius: r,
        pos: new Vector3(
          box.centerWorld.x,
          knockedOver ? box.minimumWorld.y + r : box.minimumWorld.y,
          box.centerWorld.z,
        ),
        rotX: knockedOver ? Math.PI * 0.5 : 0,
        rotY: idx * 1.13,
      });
    }
    hideMesh(bm);
    bottlesReplaced++;
  });

  for (const m of createdMeshes) {
    m.computeWorldMatrix(true);
    m.setParent(null);
    container.meshes.push(m);
  }

  console.info(
    `[PagodaRealisticUpgrades] ${jarsReplaced} peang jar, ${bottlesReplaced} real bottles, ${lotusesCreated} botanical lotus upgraded`,
  );

  return {
    root,
    bottlesReplaced,
    jarsReplaced,
    lotusesCreated,
    dispose: () => {
      root.dispose();
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
    },
  };
}
