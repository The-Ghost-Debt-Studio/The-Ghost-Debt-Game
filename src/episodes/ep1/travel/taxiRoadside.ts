import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Matrix } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { realiseInstances } from "@/core/areaLoader";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import { bakePlantHeights } from "@/render/plantHeights";
import { keepFaces } from "../village/LevelParts";
import { swapMaterialAlbedoTexture, villageBrandTextureUrl } from "@/shared/brandTextures";
import type { TaxiObstacle } from "./taxiForest";

/**
 * The old shops' decks, all that the file keeps of them: they say where the village's shops go
 * (tools/travel/strip-taxi-roadside.mjs takes out the rest, with the old trees).
 */
const DECK = /^taxi_road_shop_(\d)_deck$/;
const STANDING: readonly [RegExp, number][] = [
  [/^taxi_road_(stupa_[pfhg]\d+)_\d+/, 0.4],
  [/^taxi_road_(poster_board_\d)$/, 1],
  [/^taxi_road_(shop_\d)_deck$/, 0.6],
];

/**
 * What the plants must leave room for, and where the old shops' decks lie; the decks then go.
 * Call before `buildTaxiRoadside` merges it all.
 */
export function surveyTaxiRoadside(roadside: AssetContainer): {
  obstacles: TaxiObstacle[];
  decks: Matrix[];
} {
  const spans = new Map<string, { lo: [number, number]; hi: [number, number]; room: number }>();
  const decks: Matrix[] = [];
  const boards: { x: number; z: number }[] = [];
  for (const mesh of roadside.meshes) {
    if (mesh.getTotalVertices() === 0) continue;
    const world = mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    const deck = DECK.exec(mesh.name);
    if (deck) decks[Number(deck[1])] = world.clone();
    for (const [pattern, room] of STANDING) {
      const id = pattern.exec(mesh.name)?.[1];
      if (!id) continue;
      if (id.startsWith("poster")) boards.push({ x: box.centerWorld.x, z: box.centerWorld.z });
      const { minimumWorld: lo, maximumWorld: hi } = box;
      const seen = spans.get(id);
      spans.set(id, {
        lo: [Math.min(lo.x, seen?.lo[0] ?? lo.x), Math.min(lo.z, seen?.lo[1] ?? lo.z)],
        hi: [Math.max(hi.x, seen?.hi[0] ?? hi.x), Math.max(hi.z, seen?.hi[1] ?? hi.z)],
        room,
      });
    }
  }
  // One mesh holds every poster on the road: only the boards' own stay, the shops bring theirs.
  for (const mesh of roadside.meshes)
    if (mesh instanceof Mesh && mesh.name.startsWith("taxi_road_khmer_posters"))
      keepFaces(mesh, (at) => boards.some((b) => Math.hypot(b.x - at.x, b.z - at.z) < 1.3));
  for (const mesh of roadside.meshes.filter((m) => DECK.test(m.name))) mesh.dispose(true, false);
  roadside.meshes = roadside.meshes.filter((m) => !m.isDisposed());
  return {
    obstacles: [...spans.values()].map(({ lo, hi, room }) => ({
      x: (lo[0] + hi[0]) / 2,
      z: (lo[1] + hi[1]) / 2,
      r: Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2 + room,
    })),
    decks,
  };
}

/** One continuous authored route. Plants never recycle through the camera's view. */
export function buildTaxiRoadside(roadside: AssetContainer, scene: Scene) {
  realiseInstances(roadside);
  roadside.addAllToScene();
  const posterTex = swapMaterialAlbedoTexture(
    scene,
    "M_taxi_khmer_posters",
    villageBrandTextureUrl("taxi_khmer_posters_clean"),
    {
      anisotropy: 8,
      defaultInvertY: false,
    },
  );
  if (posterTex) scene.onDisposeObservable.addOnce(() => posterTex.dispose());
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
        matName.startsWith("M_flora_") ||
        matName.startsWith("M_palm_") ||
        matName.startsWith("M_taxi_paddy") ||
        matName.startsWith("M_taxi_rice")
          ? 52
          : 44;
      return String(Math.floor(z / span));
    },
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
