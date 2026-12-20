import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { applyRainWetness } from "@/render/surfaceDetail";

const HERO_FILES = ["old_coffin", "funeral_flowers", "funeral_things", "funeral_food"] as const;

interface HeroSource {
  data: VertexData;
  material: Material;
  side: Mesh["sideOrientation"];
  min: Vector3;
  max: Vector3;
  center: Vector3;
}

function unitLength(data: { length: number; [i: number]: number }, step: number): void {
  for (let i = 0; i < data.length; i += step) {
    const n = Math.hypot(data[i], data[i + 1], data[i + 2]) || 1;
    for (let k = 0; k < 3; k++) data[i + k] /= n;
  }
}

function measurePositions(positions: { length: number; [i: number]: number }): {
  min: Vector3;
  max: Vector3;
  center: Vector3;
} {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return {
    min: new Vector3(minX, minY, minZ),
    max: new Vector3(maxX, maxY, maxZ),
    center: new Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5),
  };
}

/**
 * Extracts clean world position + horizontal basis from an exported Blender `ep2_hero_*`
 * TransformNode: `out` points from the shop toward the road (Blender local +X), `along` runs
 * horizontally along the shop frontage.
 */
function anchorFrame(node: TransformNode): {
  pos: Vector3;
  out: Vector3;
  along: Vector3;
  yaw: number;
} {
  const world = node.computeWorldMatrix(true);
  const pos = node.getAbsolutePosition().clone();
  const out = Vector3.TransformNormal(Vector3.Right(), world);
  out.y = 0;
  if (out.lengthSquared() < 1e-6) out.set(1, 0, 0);
  else out.normalize();
  const along = Vector3.Cross(Vector3.Up(), out).normalize();
  const yaw = Math.atan2(-out.z, out.x);
  return { pos, out, along, yaw };
}

/**
 * Mounts Episode 1's 2K hero funeral assets (`old_coffin.glb`, `funeral_flowers.glb`,
 * `funeral_things.glb`, `funeral_food.glb`) cleanly onto Scene I's `ep2_hero_*` shop anchors
 * (Sok Heng Khmer Coffin Shop, Chheang Ly Incense & Candle Shop, Meng Hour Offerings Shop).
 */
export async function loadRoadShopHeroes(scene: Scene, area: Area): Promise<number> {
  const anchors = new Map<string, TransformNode>();
  for (const node of [...area.container.transformNodes, ...scene.transformNodes]) {
    if (node.name.startsWith("ep2_hero_")) anchors.set(node.name, node);
  }
  if (!anchors.size) return 0;

  const assets = await Promise.all(
    HERO_FILES.map((file) =>
      LoadAssetContainerAsync(`${import.meta.env.BASE_URL}assets/ep1/${file}.glb`, scene),
    ),
  );

  const sources = new Map<string, HeroSource>();
  for (const asset of assets) {
    asset.addAllToScene();
    for (const mesh of asset.meshes) {
      if (!(mesh instanceof Mesh) || !mesh.getTotalVertices() || !mesh.material) continue;
      const data = VertexData.ExtractFromMesh(mesh, true, true);
      data.transform(mesh.computeWorldMatrix(true));
      if (data.normals) unitLength(data.normals, 3);
      if (data.tangents) unitLength(data.tangents, 4);
      if (!data.positions) continue;
      const { min, max, center } = measurePositions(data.positions);
      sources.set(mesh.name, {
        data,
        material: mesh.material,
        side: mesh.sideOrientation,
        min,
        max,
        center,
      });
    }
    for (const mat of asset.materials) {
      if (mat instanceof PBRMaterial) {
        mat.maxSimultaneousLights = 8;
        applyRainWetness(mat);
      }
    }
    for (const texture of asset.textures) {
      if (texture instanceof Texture) texture.anisotropicFilteringLevel = 8;
    }
    for (const node of asset.rootNodes) node.dispose(false, false);
    area.container.materials.push(...asset.materials);
    area.container.textures.push(...asset.textures);
  }

  let placed = 0;

  const spawn = (
    name: string,
    prop: string,
    worldPos: Vector3,
    rot: Quaternion,
    scale = 1,
    anchorBottom = true,
    customPivot?: Vector3,
  ): Mesh | null => {
    const src = sources.get(prop);
    if (!src) return null;
    const pivot =
      customPivot ??
      new Vector3(src.center.x, anchorBottom ? src.min.y : src.center.y, src.center.z);
    const mat = Matrix.Translation(-pivot.x, -pivot.y, -pivot.z).multiply(
      Matrix.Compose(new Vector3(scale, scale, scale), rot, worldPos),
    );
    const mesh = new Mesh(name, scene);
    src.data.clone().transform(mat).applyToMesh(mesh);
    mesh.material = src.material;
    mesh.sideOrientation = src.side;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    mesh.addLODLevel(36, null);
    area.container.meshes.push(mesh);
    placed++;
    return mesh;
  };

  // 1. Sok Heng Khmer Coffin Shop — 2K rosewood `old_coffin.glb` on heavy mortised teak trestles,
  //    lid slid slightly ajar & draped with the botanical floral garland!
  const coffinNode = anchors.get("ep2_hero_old_coffin");
  const bodySrc = sources.get("old_coffin_body");
  if (coffinNode && bodySrc) {
    const { pos, out, along, yaw } = anchorFrame(coffinNode);
    const baseRot = Quaternion.RotationAxis(Vector3.Up(), yaw + Math.PI * 0.5);
    // Keep body & lid sharing the body's exact bottom-center pivot so they fit together seamlessly
    const sharedPivot = new Vector3(bodySrc.center.x, bodySrc.min.y, bodySrc.center.z);
    spawn("ep2_hero_coffin_body", "old_coffin_body", pos, baseRot, 0.96, false, sharedPivot);
    const lidPos = pos.add(out.scale(0.085)).add(along.scale(0.03));
    const lidRot = Quaternion.RotationAxis(Vector3.Up(), yaw + Math.PI * 0.5 + 0.09);
    spawn("ep2_hero_coffin_lid", "old_coffin_lid", lidPos, lidRot, 0.96, false, sharedPivot);
    spawn(
      "ep2_hero_coffin_garland",
      "coffin_garland_flowers",
      lidPos,
      lidRot,
      0.96,
      false,
      sharedPivot,
    );
  }

  // 2. Sok Heng veranda bamboo A-frame easel — 2K botanical floral funeral wreath + ribbon bow!
  const wreathNode = anchors.get("ep2_hero_coffin_wreath");
  if (wreathNode) {
    const { pos, out, yaw } = anchorFrame(wreathNode);
    // `fu_wreath_flowers` faces ±Z; anchor already carries -pi/2 local yaw so `yaw` aligns +Z -> road
    const wreathRot = Quaternion.RotationAxis(Vector3.Up(), yaw + Math.PI * 0.5).multiply(
      Quaternion.RotationAxis(Vector3.Right(), -0.15),
    );
    spawn("ep2_hero_wreath_flowers", "fu_wreath_flowers", pos, wreathRot, 0.92, false);
    const bowPos = pos.add(out.scale(0.08)).add(new Vector3(0, -0.405, 0));
    spawn("ep2_hero_wreath_bow", "fu_wreath_bow_l", bowPos, wreathRot, 0.92, false);
  }

  // 3. Sok Heng floor incense burner + folded ceremonial robes
  const burnerNode = anchors.get("ep2_hero_coffin_burner");
  if (burnerNode) {
    const { pos, yaw } = anchorFrame(burnerNode);
    spawn(
      "ep2_hero_coffin_burner_pot",
      "fo_incense_pot",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.4),
      1.05,
    );
  }
  const coffinRobesNode = anchors.get("ep2_hero_coffin_robes");
  if (coffinRobesNode) {
    const { pos, along, yaw } = anchorFrame(coffinRobesNode);
    spawn(
      "ep2_hero_coffin_robes_mesh",
      "fo_robes",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw),
      1.05,
    );
    spawn(
      "ep2_hero_coffin_vase",
      "fo_vase",
      pos.add(along.scale(-0.34)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 1.1),
      1.0,
    );
  }

  // 4. Chheang Ly Incense & Candle Shop — 2K joss paper stack, votive candle cups & bronze incense pot
  const jossNode = anchors.get("ep2_hero_incense_joss");
  if (jossNode) {
    const { pos, along, out, yaw } = anchorFrame(jossNode);
    spawn(
      "ep2_hero_incense_joss_mesh",
      "fo_joss_paper",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.25),
      1.0,
    );
    spawn(
      "ep2_hero_incense_candle_0",
      "fo_candle_cup",
      pos.add(along.scale(-0.24)).add(out.scale(0.06)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 1.2),
      1.15,
    );
    spawn(
      "ep2_hero_incense_candle_1",
      "fo_candle_cup",
      pos.add(along.scale(-0.36)).add(out.scale(-0.04)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 2.4),
      1.15,
    );
  }
  const incPotNode = anchors.get("ep2_hero_incense_pot");
  if (incPotNode) {
    const { pos, yaw } = anchorFrame(incPotNode);
    spawn(
      "ep2_hero_incense_pot_mesh",
      "fo_incense_pot",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.9),
      1.15,
    );
  }

  // 5. Meng Hour Offerings & Pagoda Shop — 2K Khmer Baisey/Slathor banana-leaf cones, fruit tray,
  //    betel set, rice cakes, floral vases, leaf offering cups & folded saffron monk robes!
  for (let i = 0; i < 2; i++) {
    const slNode = anchors.get(`ep2_hero_offering_slathor_${i}`);
    if (!slNode) continue;
    const { pos, yaw } = anchorFrame(slNode);
    const r = Quaternion.RotationAxis(Vector3.Up(), yaw + i * 1.4);
    spawn(`ep2_hero_slathor_base_${i}`, "fu_slathor", pos, r, 1.0);
    spawn(
      `ep2_hero_slathor_top_${i}`,
      "fo_slathor_top",
      pos.add(new Vector3(0, 0.288, 0)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.7 + i),
      1.0,
    );
  }

  const foodNode = anchors.get("ep2_hero_offering_food");
  if (foodNode) {
    const { pos, along, out, yaw } = anchorFrame(foodNode);
    spawn(
      "ep2_hero_offering_fruit_tray",
      "fo_fruit_tray",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.2),
      1.0,
    );
    spawn(
      "ep2_hero_offering_betel",
      "fo_betel_set",
      pos.add(along.scale(0.28)).add(out.scale(-0.05)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.8),
      1.0,
    );
    spawn(
      "ep2_hero_offering_cakes",
      "fo_rice_cakes",
      pos.add(along.scale(-0.28)).add(out.scale(-0.04)),
      Quaternion.RotationAxis(Vector3.Up(), yaw - 0.3),
      1.0,
    );
  }

  const flowNode = anchors.get("ep2_hero_offering_flowers");
  if (flowNode) {
    const { pos, along, out, yaw } = anchorFrame(flowNode);
    spawn(
      "ep2_hero_offering_vase",
      "fo_vase",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.6),
      1.0,
    );
    spawn(
      "ep2_hero_offering_bouquet",
      "fu_monks_flowers_0.25",
      pos.add(new Vector3(0, 0.363, 0)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.6),
      1.0,
    );
    spawn(
      "ep2_hero_offering_cup_0",
      "fu_leaf_cup_0",
      pos.add(along.scale(-0.22)).add(out.scale(0.08)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 1.1),
      1.05,
    );
    spawn(
      "ep2_hero_offering_cup_1",
      "fu_leaf_cup_1",
      pos.add(along.scale(0.2)).add(out.scale(0.08)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 2.3),
      1.05,
    );
  }

  const offRobesNode = anchors.get("ep2_hero_offering_robes");
  if (offRobesNode) {
    const { pos, along, yaw } = anchorFrame(offRobesNode);
    spawn(
      "ep2_hero_offering_robes_mesh",
      "fo_robes",
      pos,
      Quaternion.RotationAxis(Vector3.Up(), yaw - 0.2),
      1.1,
    );
    spawn(
      "ep2_hero_offering_tea_set",
      "fo_tea_set",
      pos.add(along.scale(-0.38)),
      Quaternion.RotationAxis(Vector3.Up(), yaw + 0.4),
      1.0,
    );
  }

  if (import.meta.env.DEV)
    console.info(
      `[RoadShops] placed ${placed} Episode 1 2K hero funeral props across hamlet shops`,
    );
  return placed;
}
