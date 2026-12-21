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

/**
 * Only traditional small food offering dishes (`funeral_food.glb`) are lightly shared;
 * all major Episode 2 hero props (carved rosewood & ivory-gold Khmer coffins, 2K botanical
 * funeral wreath, multi-tiered Khmer Baisey cones, carved `ទៀនវស្សា` candles, woven rattan
 * merit baskets, lacquered monk alms bowls, spiral incense coils, and 26 Poly Haven props)
 * are 100% original Episode 2 assets authored directly inside `ep2_shop_dressers.py`.
 */
const HERO_FILES = ["funeral_food"] as const;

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
 * Mounts only 3 small traditional Khmer offering food dishes onto Meng Hour's veranda display
 * table (`ep2_hero_offering_food`), keeping all coffins, wreaths, Baisey cones, candles, robes,
 * alms bowls, furniture, and workshop tools 100% original Episode 2 bespoke assets.
 */
export async function loadRoadShopHeroes(scene: Scene, area: Area): Promise<number> {
  const anchors = new Map<string, TransformNode>();
  for (const node of [...area.container.transformNodes, ...scene.transformNodes]) {
    if (node.name.startsWith("ep2_hero_")) anchors.set(node.name, node);
  }
  const foodNode = anchors.get("ep2_hero_offering_food");
  if (!foodNode) return 0;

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
  ): Mesh | null => {
    const src = sources.get(prop);
    if (!src) return null;
    const pivot = new Vector3(src.center.x, src.min.y, src.center.z);
    const mat = Matrix.Translation(-pivot.x, -pivot.y, -pivot.z).multiply(
      Matrix.Compose(new Vector3(scale, scale, scale), rot, worldPos),
    );
    const mesh = new Mesh(name, scene);
    src.data.clone().transform(mat).applyToMesh(mesh);
    mesh.material = src.material;
    mesh.sideOrientation = src.side;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    mesh.addLODLevel(30, null);
    area.container.meshes.push(mesh);
    placed++;
    return mesh;
  };

  const { pos, along, out, yaw } = anchorFrame(foodNode);
  spawn(
    "ep2_hero_offering_fruit_tray",
    "fo_fruit_tray",
    pos,
    Quaternion.RotationAxis(Vector3.Up(), yaw + 0.2),
    0.82,
  );
  spawn(
    "ep2_hero_offering_betel",
    "fo_betel_set",
    pos.add(along.scale(0.22)).add(out.scale(-0.04)),
    Quaternion.RotationAxis(Vector3.Up(), yaw + 0.8),
    0.84,
  );
  spawn(
    "ep2_hero_offering_cakes",
    "fo_rice_cakes",
    pos.add(along.scale(-0.22)).add(out.scale(-0.04)),
    Quaternion.RotationAxis(Vector3.Up(), yaw - 0.3),
    0.78,
  );

  if (import.meta.env.DEV)
    console.info(`[RoadShops] placed ${placed} complementary offering food plates`);
  return placed;
}
