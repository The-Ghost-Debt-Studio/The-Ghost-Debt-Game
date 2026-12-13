import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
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

export interface StudioGhostPose {
  /** World camera eye position for direct eye-lock head tracking. */
  eye: Vector3;
  /** Elapsed time (s) for breathing, subtle idle sway, and shudder cadence. */
  time: number;
  /** Broken-neck lateral head roll in radians (+ right, - left). */
  neckRoll: number;
  /** 0–1 predatory forward spine/shoulder hunch. */
  hunch: number;
  /** 0–1 shudder intensity through neck, shoulders, and wrists. */
  twitch: number;
  /** 0–1 lunge sweep trailing hair, arms, and dress hem backward while floating forward. */
  lungeTrail?: number;
}

/**
 * The white-dress apparition of Sora's studio (`white_ghost.glb`, the same
 * woman Sora meets in the taxi and the village).
 *
 * Preloaded once, toggled cleanly via `show()` / `hide()` with zero runtime shader
 * recompiles, and animated procedurally via `MocapFigure` (eye-lock gaze tracking,
 * broken-neck roll, shudder convulsions, and trailing cloth/hair during her lunge).
 */
export class StudioGhost {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[] = [];
  private readonly figure: MocapFigure;
  private readonly asset: AssetContainer;
  private readonly paleMaterials: PBRMaterial[] = [];
  private readonly footOffsetY: number;

  private constructor(_scene: Scene, asset: AssetContainer) {
    this.asset = asset;
    this.figure = new MocapFigure(asset, "studio_ghost");
    this.root = this.figure.root;
    this.figure.pose("stand", 0);

    for (const mesh of this.figure.meshes) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.layerMask = GHOST_HIDDEN_LAYER;
      this.tuneMaterial(mesh);
      this.meshes.push(mesh);
    }

    // Normalise scale to STUDIO_GHOST_HEIGHT directly on figure.root so MocapFigure's
    // world-yaw horror distortions (neckRoll, hunch, trail) align with her exact facing.
    this.root.computeWorldMatrix(true);
    for (const mesh of this.meshes) mesh.computeWorldMatrix(true);
    const { min, max } = this.root.getHierarchyBoundingVectors(true);
    const rawHeight = Math.max(0.01, max.y - min.y);
    const scale = STUDIO_GHOST_HEIGHT / rawHeight;
    this.root.scaling.setAll(scale);
    this.footOffsetY = -min.y * scale;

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
    wearWhiteGhostLook(tuned, 0.24);
    if (!tuned.name.includes("hair")) {
      // Subtle cold moonlight lift so her white dress and face stay unmistakably readable in the lamp flare.
      tuned.emissiveColor = new Color3(0.055, 0.055, 0.068);
      this.paleMaterials.push(tuned);
    }
    mesh.material = tuned;
  }

  /** Modulates the pale moonlight emissive lift (0 = eerie baseline, 1 = searing peak strobe). */
  setEmissiveBoost(amount: number): void {
    const k = Math.max(0, Math.min(1, amount));
    const r = 0.055 + 0.085 * k;
    const g = 0.055 + 0.088 * k;
    const b = 0.068 + 0.105 * k;
    for (const mat of this.paleMaterials) mat.emissiveColor.set(r, g, b);
  }

  /** Places the figure at `at` (feet flush on floor) facing `yaw` (radians; 0 = +Z). */
  place(at: Vector3, yaw: number): void {
    this.root.position.set(at.x, at.y + this.footOffsetY, at.z);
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

  /** Drives live horror posture: breathing, eye-lock onto Sora, neck snap, hunch, shudder & lunge trail. */
  animate(pose: StudioGhostPose): void {
    this.figure.pose("stand", pose.time);
    const trail = Math.max(0, Math.min(1, pose.lungeTrail ?? 0));
    if (trail > 0.01) {
      this.figure.trail({
        dressBack: trail * 0.42,
        dressRight: 0,
        armsBack: trail * 0.34,
        armsRight: 0,
        hairBack: trail * 0.52,
        hairRight: 0,
        aloft: trail * 0.7,
        ripple: trail * 0.15,
        time: pose.time,
      });
    }
    this.figure.lookAt(pose.eye, 1.0, 1.85);
    this.figure.distortHorror({
      neckRoll: pose.neckRoll,
      hunch: pose.hunch,
      twitch: pose.twitch,
      time: pose.time,
    });
  }

  /** Instantaneously reveals the figure. */
  show(): void {
    for (const mesh of this.meshes) mesh.layerMask = GHOST_SEEN_LAYER;
    this.root.setEnabled(true);
  }

  /** Instantaneously vanishes the figure. */
  hide(): void {
    this.setEmissiveBoost(0);
    this.root.setEnabled(false);
    for (const mesh of this.meshes) mesh.layerMask = GHOST_HIDDEN_LAYER;
  }

  get isVisible(): boolean {
    return this.root.isEnabled();
  }

  dispose(): void {
    this.figure.dispose();
    this.asset.dispose();
  }
}
