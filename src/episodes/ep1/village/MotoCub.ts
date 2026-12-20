import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { addStaticBox } from "@/core/physics";
import { MOTO } from "./ShopPropsPass";

/** What differs where the bike is only driven past (the taxi ride). */
export interface MotoCubOptions {
  /** No physics body round it, and its transforms left live for a parent that moves. */
  passing?: boolean;
}

/**
 * The moto shop's motorbike: a red step-through underbone, scanned (the user's model of Dec 12,
 * 2026, simplified and packed by tools/build-moto-model.mjs into public/assets/ep1/moto_cub.glb:
 * real size, its wheels on y = 0, its nose along +z). It stands where the shop's old blocky bike
 * stood, its nose toward the road, and Sora cannot walk through it.
 */
export async function placeMotoCub(
  scene: Scene,
  options: MotoCubOptions = {},
): Promise<TransformNode | null> {
  const asset = await LoadAssetContainerAsync(
    `${import.meta.env.BASE_URL}assets/ep1/moto_cub.glb`,
    scene,
  );
  if (scene.isDisposed) {
    asset.dispose();
    return null;
  }
  const root = new TransformNode("moto_cub", scene);
  root.position.set(MOTO.x, floorUnder(scene, MOTO.x, MOTO.z) ?? 0.48, MOTO.z);
  root.rotation.y = Math.atan2(MOTO.heading.x, MOTO.heading.z);
  asset.addAllToScene();
  for (const node of asset.rootNodes) node.parent = root;
  for (const material of asset.materials)
    if (material instanceof PBRMaterial) material.maxSimultaneousLights = 8;
  for (const mesh of asset.meshes) {
    mesh.receiveShadows = true;
    mesh.isPickable = false;
  }
  // One box round its body, wheel to wheel (the mirrors and bars stick out over it).
  if (scene.getPhysicsEngine() && !options.passing) {
    const solid = CreateBox("moto_cub_solid", { width: 0.5, height: 1, depth: 1.8 }, scene);
    solid.position.copyFrom(root.position).addInPlaceFromFloats(0, 0.5, 0);
    solid.rotation.y = root.rotation.y;
    solid.isVisible = false;
    solid.isPickable = false;
    solid.computeWorldMatrix(true);
    addStaticBox(solid, "teak");
  }
  root.computeWorldMatrix(true);
  if (options.passing) return root;
  for (const mesh of root.getChildMeshes(false)) {
    mesh.computeWorldMatrix(true);
    // It never moves: no need to work out where it is every frame.
    mesh.freezeWorldMatrix();
  }
  return root;
}

/** The shop's floor under (x, z). */
function floorUnder(scene: Scene, x: number, z: number): number | null {
  const ray = new Ray(new Vector3(x, 1.6, z), Vector3.Down(), 2.2);
  const hit = scene.pickWithRay(
    ray,
    (m) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0 && !m.name.startsWith("moto"),
  );
  return hit?.hit && hit.pickedPoint ? hit.pickedPoint.y : null;
}
