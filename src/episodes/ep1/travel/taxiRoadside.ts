import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { realiseInstances } from "@/core/areaLoader";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import { bakePlantHeights } from "@/render/plantHeights";

/** One continuous authored route. Plants never recycle through the camera's view. */
export function buildTaxiRoadside(roadside: AssetContainer, scene: Scene) {
  realiseInstances(roadside);
  roadside.addAllToScene();
  bakePlantHeights(roadside);
  const meshes = roadside.meshes.filter(
    (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0,
  );
  // Slice strictly along the Z travel corridor instead of a 3D XYZ grid so left/right/canopy
  // parts of the same material merge into one batch per road slice (~3x fewer roadside draw calls).
  const landscape = mergeStaticMeshes(meshes, {
    cellKeyFor: (mesh, _x, _y, z) => {
      const matName = mesh.material?.name ?? "";
      const span =
        matName.startsWith("M_taxi_shop_") ||
        matName.startsWith("M_flora_") ||
        matName.startsWith("M_palm_") ||
        matName.startsWith("M_taxi_paddy") ||
        matName.startsWith("M_taxi_rice") ||
        mesh.name.includes("far_tree_")
          ? 52
          : 44;
      return String(Math.floor(z / span));
    },
    group: (mesh) => (mesh.name.includes("far_tree_") ? "distant" : "near"),
  });
  // Batching leaves the parents of merged glTF primitives behind as empty, still-painted
  // nodes (thousands: every rice row, pebble and tree); each would be culled every frame.
  for (const mesh of scene.meshes.slice())
    if (mesh.material && mesh.getTotalVertices() === 0 && mesh.getChildren().length === 0)
      mesh.dispose();
  const root = new TransformNode("taxi_continuous_route", scene);
  for (const mesh of landscape) {
    mesh.unfreezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = false;
    // A plant alone in its cell is not merged: it still hangs under the glTF
    // root's handedness flip, so keep its world placement when re-parenting.
    mesh.setParent(root);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
  }
  return { root, landscape };
}
