import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { realiseInstances } from "@/core/areaLoader";

/** Visible to the main camera. */
export const GHOST_SEEN_LAYER = 0x0fffffff;
/** Hidden from the camera (used when dormant). */
export const GHOST_HIDDEN_LAYER = 0x10000000;

/** Standing height in the studio (metres): slightly taller than Sora's 1.58 m eye line. */
const STUDIO_GHOST_HEIGHT = 1.72;

/**
 * The motionless white-dress apparition of Sora's studio (`white_dress_ghost.glb`).
 *
 * Preloaded once, tuned to match the damp 1932 monsoon studio lighting (matte weathered
 * cloth, low IBL so she blends into darkness until struck by light), and toggled purely
 * via `show()` / `hide()` with zero runtime animation or shader recompiles.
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

    const copy = asset.instantiateModelsToScene((source) => `studio_ghost_${source}`, false, {
      doNotInstantiate: true,
    });
    for (const node of copy.rootNodes) node.parent = holder;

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
    const url = `${import.meta.env.BASE_URL}assets/ep1/white_dress_ghost.glb`;
    const asset = await LoadAssetContainerAsync(url, scene);
    realiseInstances(asset);
    asset.removeAllFromScene();
    scene.onDisposeObservable.addOnce(() => asset.dispose());
    return new StudioGhost(scene, asset);
  }

  private tuneMaterial(mesh: AbstractMesh): void {
    const mat = mesh.material;
    if (!(mat instanceof PBRMaterial)) return;
    const tuned = mat.clone(`studio_ghost_${mat.name}_env`);
    // Deeply shadowed, damp weathered ivory so she blends eerily into the dark studio and never glows.
    tuned.albedoColor = new Color3(0.42, 0.44, 0.43);
    tuned.emissiveColor = Color3.Black();
    tuned.metallic = 0.02;
    tuned.roughness = 0.96;
    tuned.environmentIntensity = 0.14;
    tuned.enableSpecularAntiAliasing = true;
    tuned.maxSimultaneousLights = 8;
    tuned.backFaceCulling = true;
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
