import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { Preay } from "../entities/Preay";
import { wearWhiteGhostLook } from "../entities/whiteGhostLook";

/** Visible to the main camera. */
export const GHOST_SEEN_LAYER = 0x0fffffff;
/** Hidden from the camera (used when dormant). */
export const GHOST_HIDDEN_LAYER = 0x10000000;

/** Standing height in the studio (metres): slightly taller than Sora's 1.58 m eye line. */
const STUDIO_GHOST_HEIGHT = 1.72;

/**
 * The motionless white-dress apparition of Sora's studio (`white_ghost.glb`, the same
 * woman Sora meets in the taxi and the village).
 *
 * Preloaded once, held on one frame of her standing clip, and toggled purely via `show()` /
 * `hide()` with zero runtime animation or shader recompiles.
 */
export class StudioGhost {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[] = [];
  private readonly asset: AssetContainer;

  private constructor(scene: Scene, asset: AssetContainer) {
    this.asset = asset;
    this.root = new TransformNode("studio_white_dress_ghost", scene);
    const holder = new TransformNode("studio_white_dress_ghost_model", scene);
    holder.parent = this.root;

    const figure = new MocapFigure(asset, "studio_ghost");
    figure.root.parent = holder;
    figure.pose("stand", 0);

    for (const mesh of holder.getChildMeshes(false)) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.layerMask = GHOST_HIDDEN_LAYER;
      this.tuneMaterial(mesh);
      this.meshes.push(mesh);
    }

    // Normalise scale to STUDIO_GHOST_HEIGHT and plant the dress hem flush on y = 0.
    this.root.computeWorldMatrix(true);
    for (const mesh of this.meshes) mesh.computeWorldMatrix(true);
    const { min, max } = holder.getHierarchyBoundingVectors(true);
    const rawHeight = Math.max(0.01, max.y - min.y);
    const scale = STUDIO_GHOST_HEIGHT / rawHeight;
    holder.scaling.setAll(scale);
    holder.position.set(
      -((min.x + max.x) * 0.5) * scale,
      -min.y * scale,
      -((min.z + max.z) * 0.5) * scale,
    );

    this.hide();
  }

  static async load(scene: Scene): Promise<StudioGhost> {
    const asset = await Preay.load(scene);
    return new StudioGhost(scene, asset);
  }

  private tuneMaterial(mesh: AbstractMesh): void {
    const mat = mesh.material;
    if (!(mat instanceof PBRMaterial)) return;
    const tuned = mat.clone(`studio_ghost_${mat.name}_env`);
    wearWhiteGhostLook(tuned, 0.18);
    mesh.material = tuned;
  }

  /** Places the motionless figure at `at` (feet on floor) facing `yaw` (radians; 0 = +Z). */
  place(at: Vector3, yaw: number): void {
    this.root.position.copyFrom(at);
    this.root.rotationQuaternion = null;
    this.root.rotation.set(0, yaw, 0);
    this.root.computeWorldMatrix(true);
    for (const mesh of this.meshes) mesh.computeWorldMatrix(true);
  }

  /** Places the figure at `at` turned squarely toward `target` along the floor plane. */
  placeFacing(at: Vector3, target: Vector3): void {
    const yaw = Math.atan2(target.x - at.x, target.z - at.z);
    this.place(at, yaw);
  }

  /** Instantaneously reveals the figure. */
  show(): void {
    for (const mesh of this.meshes) mesh.layerMask = GHOST_SEEN_LAYER;
    this.root.setEnabled(true);
  }

  /** Instantaneously vanishes the figure. */
  hide(): void {
    this.root.setEnabled(false);
    for (const mesh of this.meshes) mesh.layerMask = GHOST_HIDDEN_LAYER;
  }

  get isVisible(): boolean {
    return this.root.isEnabled();
  }

  dispose(): void {
    this.root.dispose();
    this.asset.dispose();
  }
}
