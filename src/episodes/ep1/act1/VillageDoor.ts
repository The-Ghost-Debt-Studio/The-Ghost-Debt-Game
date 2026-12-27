import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import type { Scene } from "@babylonjs/core/scene";
import { orientedBox, type LevelMarker } from "@/core/levelBuilder";
import type { Surface } from "@/core/physics";
import { meshesOf } from "@/systems/interaction/Interaction";

interface DoorColliderSpec {
  center: Vector3;
  rotation: Quaternion;
  extents: Vector3;
  surface: Surface;
}

/**
 * A door leaf that swings into its room. A leaf in a north-south wall turns about its
 * south jamb, one in an east-west wall about its west jamb (Blender's west: Babylon's
 * larger x). `swing` is the way it turns: -1 for a room west of a north-south wall or
 * north of an east-west one (Sok's study, the tool shed), 1 for the other side.
 * `otherJamb` hangs the leaf off its north or east jamb instead.
 */
const FULL_OPEN = Math.PI * 0.47;

export class VillageDoor {
  private readonly hinge: TransformNode;
  private readonly colliderSpec: DoorColliderSpec | null;
  private opened = false;
  private targetAngle = FULL_OPEN;
  private swingSpeed = 0.7;

  constructor(
    private readonly scene: Scene,
    readonly marker: LevelMarker,
    private readonly collider: string,
    private readonly padlock: string,
    private readonly swing: 1 | -1 = 1,
    otherJamb = false,
  ) {
    marker.node.computeWorldMatrix(true);
    const meshes = meshesOf(marker.node);
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const mesh of meshes) {
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      min.minimizeInPlace(box.minimumWorld);
      max.maximizeInPlace(box.maximumWorld);
    }
    this.hinge = new TransformNode(`${marker.name}_hinge`, scene);
    const alongX = max.x - min.x > max.z - min.z;
    if (alongX) this.hinge.position.set(otherJamb ? min.x : max.x, min.y, (min.z + max.z) / 2);
    else this.hinge.position.set((min.x + max.x) / 2, min.y, otherJamb ? min.z : max.z);
    // Imported glTF nodes inherit a mirror: preserve their world pose on reparenting.
    marker.node.setParent(this.hinge, true);

    // Snapshot the static door collider box so checkpoint rollbacks can close & relock cleanly.
    const anchor = scene.getTransformNodeByName(`${collider}_body`);
    const surface = (anchor?.metadata as { surface?: Surface } | null)?.surface ?? "teak";
    const colMesh = scene.getMeshByName(collider);
    if (colMesh) {
      colMesh.computeWorldMatrix(true);
      const { minimum, maximum } = colMesh.getBoundingInfo().boundingBox;
      const [center, rotation, extents] = orientedBox(minimum, maximum, colMesh.getWorldMatrix());
      this.colliderSpec = { center, rotation, extents, surface };
    } else if (Number.isFinite(min.x) && Number.isFinite(max.x)) {
      this.colliderSpec = {
        center: Vector3.Center(min, max),
        rotation: Quaternion.Identity(),
        extents: new Vector3(
          Math.max(0.14, max.x - min.x),
          Math.max(0.2, max.y - min.y),
          Math.max(0.14, max.z - min.z),
        ),
        surface,
      };
    } else {
      this.colliderSpec = null;
    }
  }

  /** True while the leaf has been eased partly shut (still non-colliding, never traps Sora). */
  get isAjar(): boolean {
    return this.opened && this.targetAngle < FULL_OPEN * 0.9;
  }

  open(immediate = false): void {
    if (this.opened) return;
    this.opened = true;
    this.targetAngle = FULL_OPEN;
    this.swingSpeed = 0.7;
    const anchor = this.scene.getTransformNodeByName(`${this.collider}_body`);
    const shape = anchor?.physicsBody?.shape;
    anchor?.physicsBody?.dispose();
    shape?.dispose();
    anchor?.dispose();
    this.scene.getMeshByName(this.padlock)?.setEnabled(false);
    if (immediate) this.hinge.rotation.y = this.swing * FULL_OPEN;
  }

  /**
   * Slowly groans an already-opened leaf part-way shut (e.g. behind Sora in the tool shed).
   * Never restores the static collider or padlock, so it can never trap the player.
   */
  creakAjar(fraction = 0.44, speed = 0.28): void {
    if (!this.opened) return;
    const f = Math.max(0.25, Math.min(0.85, fraction));
    this.targetAngle = FULL_OPEN * f;
    this.swingSpeed = Math.max(0.1, speed);
  }

  /** Gently swings an ajar leaf back to wide open as Sora walks through the doorway. */
  nudgeOpen(speed = 0.95): void {
    if (!this.opened) return;
    this.targetAngle = FULL_OPEN;
    this.swingSpeed = Math.max(0.2, speed);
  }

  /** Closes the leaf, restores its padlock, and rebuilds its static collider on rollback. */
  close(): void {
    this.opened = false;
    this.targetAngle = FULL_OPEN;
    this.swingSpeed = 0.7;
    this.hinge.rotation.y = 0;
    this.scene.getMeshByName(this.padlock)?.setEnabled(true);
    const bodyName = `${this.collider}_body`;
    if (
      !this.scene.getTransformNodeByName(bodyName) &&
      this.scene.getPhysicsEngine() &&
      this.colliderSpec
    ) {
      const { center, rotation, extents, surface } = this.colliderSpec;
      const anchor = new TransformNode(bodyName, this.scene);
      anchor.metadata = { surface };
      const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, this.scene);
      const shape = new PhysicsShapeBox(center, rotation, extents, this.scene);
      shape.material = { friction: 0.8 };
      body.shape = shape;
    }
  }

  update(dt: number): void {
    if (!this.opened) return;
    const cur = Math.abs(this.hinge.rotation.y);
    const diff = this.targetAngle - cur;
    if (Math.abs(diff) < 1e-4) {
      this.hinge.rotation.y = this.swing * this.targetAngle;
      return;
    }
    // Realistic heavy-plank hinge drag: eases gently to a stop instead of snapping linearly.
    const ease = Math.min(1, Math.max(0.24, Math.abs(diff) * 2.8));
    const step = Math.min(Math.abs(diff), dt * this.swingSpeed * ease);
    const next = cur + Math.sign(diff) * step;
    this.hinge.rotation.y = this.swing * next;
  }
}
