import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { trailAt } from "../data/oldForestPath";
import { ALTAR, CANDLE_SQUARE, GATE_ALONG, KNOTS } from "../data/shrineRite";
import { modelSpace } from "./OldShrineModel";

/** Where the hurdle turns, in the gate's frame (tools/areas/build-shrine-rite.py, HINGE). */
const HINGE = new Vector3(0.635, 0, 0.02);

export interface ShrineRiteModel {
  /** Across the trail; +z looks back to the farm. */
  readonly gate: TransformNode;
  /** The hurdle turns about y on this. */
  readonly hinge: TransformNode;
  readonly knots: readonly { readonly node: TransformNode; readonly meshes: readonly Mesh[] }[];
  /** The cloth with the square on it. */
  readonly strip: readonly Mesh[];
  /** +z is the side it is used from. */
  readonly altar: TransformNode;
  /** The nine candles, row by row from the far side. */
  readonly candles: readonly (readonly Mesh[])[];
  /** Their wicks, in the altar's frame. */
  readonly wicks: readonly Vector3[];
  readonly cloth: TransformNode;
  readonly fallen: TransformNode;
  readonly tin: readonly Mesh[];
  readonly page: readonly Mesh[];
}

/** The bamboo gate across the trail, and the altar with nine candles before the shrine. */
export function buildShrineRite(
  scene: Scene,
  asset: AssetContainer,
  place: {
    /** The shrine's own frame: +z is the way it faces. */
    root: TransformNode;
    groundAt: (x: number, z: number) => number;
    keep: (mesh: Mesh) => Mesh;
  },
): ShrineRiteModel {
  asset.addAllToScene();
  const nodes = asset.getNodes();
  const find = (name: string): TransformNode => {
    const node = nodes.find((n) => n.name === `shrine_rite_${name}`);
    if (!(node instanceof TransformNode)) throw new Error(`The shrine's rite has no ${name}`);
    return node;
  };
  const meshesOf = (node: TransformNode): Mesh[] =>
    node
      .getChildMeshes(false)
      .filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
  /** Moves a part under `parent`, whose children keep the model's own axes. */
  const stand = (name: string, parent: TransformNode): { node: TransformNode; meshes: Mesh[] } => {
    const node = find(name);
    node.parent = parent;
    const meshes = meshesOf(node).map(place.keep);
    return { node, meshes };
  };

  // ------------------------------------------------------------- the gate
  const at = trailAt(GATE_ALONG);
  const gate = new TransformNode("old_shrine_gate", scene);
  gate.position.set(at.x, place.groundAt(at.x, at.z), at.z);
  gate.rotation.y = Math.atan2(-at.dx, -at.dz);
  const still = modelSpace("old_shrine_gate_still", gate, scene);
  const hinge = new TransformNode("old_shrine_gate_hinge", scene);
  hinge.parent = gate;
  hinge.position.copyFrom(HINGE);
  const turning = modelSpace("old_shrine_gate_turning", hinge, scene);
  turning.position.copyFrom(HINGE).scaleInPlace(-1);
  stand("gate", still);
  stand("hurdle", turning);
  const strip = stand("strip", still).meshes;
  const knots = Array.from({ length: KNOTS }, (_, k) => stand(`knot_${k}`, still));

  // ------------------------------------------------------------- the altar
  const altar = new TransformNode("old_shrine_altar", scene);
  const spot = Vector3.TransformCoordinates(
    new Vector3(ALTAR.x, 0, ALTAR.z),
    place.root.getWorldMatrix(),
  );
  altar.position.set(spot.x, place.groundAt(spot.x, spot.z), spot.z);
  altar.rotation.y = place.root.rotation.y + ALTAR.yaw;
  altar.computeWorldMatrix(true);
  const wood = modelSpace("old_shrine_altar_wood", altar, scene);
  wood.computeWorldMatrix(true);
  stand("altar", wood);
  const cloth = stand("cloth", wood).node;
  const fallen = stand("fallen", wood).node;
  const tin = stand("tin", wood).meshes;
  const page = stand("page", wood).meshes;
  const inverse = altar.getWorldMatrix().clone().invert();
  const wicks = CANDLE_SQUARE.map((_, i) => {
    const wick = find(`wick_${i}`);
    wick.parent = wood;
    wick.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(wick.getAbsolutePosition(), inverse);
  });
  const candles = CANDLE_SQUARE.map((_, i) => stand(`candle_${i}`, wood).meshes);
  fallen.setEnabled(false);
  return { gate, hinge, knots, strip, altar, candles, wicks, cloth, fallen, tin, page };
}

/** What a hand may find in `meshes`. */
export function touchable(meshes: readonly AbstractMesh[]): AbstractMesh[] {
  for (const mesh of meshes) mesh.isPickable = true;
  return [...meshes];
}
