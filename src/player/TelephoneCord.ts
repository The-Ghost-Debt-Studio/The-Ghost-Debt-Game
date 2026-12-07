import type { Scene } from "@babylonjs/core/scene";
import type { Material } from "@babylonjs/core/Materials/material";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** A cloth telephone lead that remains connected on the hook and in Sora's hand. */
export class TelephoneCord {
  private mesh: Mesh | null = null;
  private readonly lastStart = new Vector3(Infinity, Infinity, Infinity);
  private readonly lastEnd = new Vector3(Infinity, Infinity, Infinity);
  private readonly tmpStart = new Vector3();
  private readonly tmpEnd = new Vector3();
  private wasHeld = true;

  constructor(
    private readonly scene: Scene,
    private readonly name: string,
    private readonly terminal: TransformNode,
    private readonly rest: TransformNode,
    private readonly material: Material,
    private readonly radius = 0.0026,
  ) {
    this.update();
  }

  update(heldEnd: Vector3 | null = null): void {
    // When on the hook and already seated, both wall anchors are static: skip matrix work & allocations.
    if (heldEnd === null && !this.wasHeld && this.mesh) return;
    this.wasHeld = heldEnd !== null;
    Vector3.TransformCoordinatesToRef(
      Vector3.ZeroReadOnly,
      this.terminal.computeWorldMatrix(true),
      this.tmpStart,
    );
    const start = this.tmpStart;
    const end = heldEnd
      ? this.tmpEnd.copyFrom(heldEnd)
      : Vector3.TransformCoordinatesToRef(
          Vector3.ZeroReadOnly,
          this.rest.computeWorldMatrix(true),
          this.tmpEnd,
        );
    if (
      Vector3.DistanceSquared(start, this.lastStart) < 0.000001 &&
      Vector3.DistanceSquared(end, this.lastEnd) < 0.000001
    )
      return;
    this.lastStart.copyFrom(start);
    this.lastEnd.copyFrom(end);
    const dist = Vector3.Distance(start, end);
    const held = heldEnd !== null;
    // Cubic Bezier catenary: drops straight down from both the wall grommet and the held
    // receiver ferrule under gravity, giving natural braided slack instead of a stiff rod.
    const dropStart = held
      ? Math.min(0.62, Math.max(0.24, dist * 0.34))
      : Math.max(0.22, dist * 0.6);
    const dropEnd = held
      ? Math.min(0.56, Math.max(0.22, dist * 0.32))
      : Math.max(0.18, dist * 0.45);
    const p1x = start.x + (end.x - start.x) * 0.18;
    const p1y = start.y - dropStart;
    const p1z = start.z + (end.z - start.z) * 0.18;
    const p2x = end.x - (end.x - start.x) * 0.14;
    const p2y = end.y - dropEnd;
    const p2z = end.z - (end.z - start.z) * 0.14;
    const path = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      const u = 1 - t;
      const u2 = u * u;
      const t2 = t * t;
      const w0 = u2 * u;
      const w1 = 3 * u2 * t;
      const w2 = 3 * u * t2;
      const w3 = t2 * t;
      return new Vector3(
        w0 * start.x + w1 * p1x + w2 * p2x + w3 * end.x,
        w0 * start.y + w1 * p1y + w2 * p2y + w3 * end.y,
        w0 * start.z + w1 * p1z + w2 * p2z + w3 * end.z,
      );
    });
    this.mesh = CreateTube(
      this.name,
      {
        path,
        radius: this.radius,
        tessellation: 12,
        cap: Mesh.CAP_ALL,
        updatable: true,
        instance: this.mesh ?? undefined,
      },
      this.scene,
    );
    this.mesh.material = this.material;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = held;
  }
}
