import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

interface Kept {
  readonly node: TransformNode;
  readonly position: Vector3;
  readonly rotation: Vector3;
  readonly turn: Quaternion | null;
  readonly scaling: Vector3;
  readonly local: Matrix;
  readonly parent: Matrix;
  readonly unparent: Matrix;
}

/**
 * Several things standing or hanging together, tipped as one about a line through `pivot` along
 * `axis` (world). At an angle of 0 each is exactly as it was found.
 */
export class Lean {
  private readonly kept: Kept[];
  private readonly frozen: AbstractMesh[] = [];
  private readonly move = new Matrix();

  constructor(
    nodes: readonly TransformNode[],
    private readonly pivot: Vector3,
    private readonly axis: Vector3,
  ) {
    this.kept = nodes.map((node) => {
      for (const mesh of [node as AbstractMesh, ...node.getChildMeshes()])
        if (mesh.isWorldMatrixFrozen) {
          mesh.unfreezeWorldMatrix();
          this.frozen.push(mesh);
        }
      const world = node.computeWorldMatrix(true).clone();
      const parent = node.parent?.computeWorldMatrix(true).clone() ?? Matrix.Identity();
      const unparent = Matrix.Invert(parent);
      return {
        node,
        position: node.position.clone(),
        rotation: node.rotation.clone(),
        turn: node.rotationQuaternion?.clone() ?? null,
        scaling: node.scaling.clone(),
        local: world.multiply(unparent),
        parent,
        unparent,
      };
    });
  }

  turn(angle: number): void {
    const { x, y, z } = this.pivot;
    this.move.copyFrom(
      Matrix.Translation(-x, -y, -z)
        .multiply(Matrix.RotationAxis(this.axis, angle))
        .multiply(Matrix.Translation(x, y, z)),
    );
    for (const k of this.kept) {
      const local = k.local.multiply(k.parent).multiply(this.move).multiply(k.unparent);
      k.node.rotationQuaternion ??= Quaternion.Identity();
      local.decompose(k.node.scaling, k.node.rotationQuaternion, k.node.position);
    }
  }

  /** Back as it was, to the last digit. */
  rest(): void {
    for (const { node, position, rotation, turn, scaling } of this.kept) {
      node.position.copyFrom(position);
      node.rotation.copyFrom(rotation);
      node.rotationQuaternion = turn?.clone() ?? null;
      node.scaling.copyFrom(scaling);
      node.computeWorldMatrix(true);
    }
    for (const mesh of this.frozen) mesh.freezeWorldMatrix();
  }
}
