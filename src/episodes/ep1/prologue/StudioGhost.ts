import { Constants } from "@babylonjs/core/Engines/constants";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { Preay } from "../entities/Preay";
import {
  GHOST_SHADOW_CHARCOAL,
  ghostDissolveCurves,
  ghostShadowMistTexture,
  wearWhiteGhostLook,
} from "../entities/whiteGhostLook";

/** Visible to the main camera. */
export const GHOST_SEEN_LAYER = 0x0fffffff;
/** Hidden from the camera (used when dormant). */
export const GHOST_HIDDEN_LAYER = 0x10000000;

/** Standing height in the studio (metres): slightly taller than Sora's 1.58 m eye line. */
const STUDIO_GHOST_HEIGHT = 1.72;

const STUDIO_MIST_PLANES = [
  { y: 0.42, w: 1.25, h: 1.1, zOff: -0.05, roll: 0.08 },
  { y: 0.94, w: 1.12, h: 1.18, zOff: 0.05, roll: -0.09 },
  { y: 1.32, w: 0.96, h: 0.98, zOff: -0.04, roll: 0.06 },
] as const;

interface TrackedStudioMaterial {
  readonly material: PBRMaterial;
  readonly isHair: boolean;
  readonly baseAlbedo: Color3;
  readonly baseClearCoat: number;
}

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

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
 * Preloaded once, materialized and dissolved smoothly via zero-recompile C2 `setPresence()`
 * curves + dark shadow-mist wisps (matching `Preay` & `ShrineGirlPresence`), and animated
 * procedurally via `MocapFigure` (eye-lock gaze tracking, broken-neck roll, shudder
 * convulsions, and trailing cloth/hair during her lunge).
 */
export class StudioGhost {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[] = [];
  private readonly scene: Scene;
  private readonly figure: MocapFigure;
  private readonly asset: AssetContainer;
  private readonly paleMaterials: PBRMaterial[] = [];
  private readonly trackedMaterials: TrackedStudioMaterial[] = [];
  private readonly mistMat: PBRMaterial;
  private readonly mistPlanes: Mesh[];
  private readonly footOffsetY: number;
  private _presence = 0;
  private bodyExcludedFromPrePass = false;
  private hairExcludedFromPrePass = false;

  private constructor(scene: Scene, asset: AssetContainer) {
    this.scene = scene;
    this.asset = asset;
    this.figure = new MocapFigure(asset, "studio_ghost");
    this.root = this.figure.root;
    this.figure.pose("stand", 0);

    const seen = new Set<PBRMaterial>();
    for (const mesh of this.figure.meshes) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.layerMask = GHOST_HIDDEN_LAYER;
      this.tuneMaterial(mesh, seen);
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

    // Crossed dark shadow-mist veil wisps shrouding her silhouette during fast emerge & dissolve
    const mistTex = ghostShadowMistTexture(scene);
    this.mistMat = new PBRMaterial("M_studio_ghost_shadow_mist", scene);
    this.mistMat.unlit = true;
    this.mistMat.albedoColor = Color3.Black();
    this.mistMat.emissiveTexture = mistTex;
    this.mistMat.opacityTexture = mistTex;
    this.mistMat.emissiveColor = new Color3(0.045, 0.052, 0.064);
    this.mistMat.alpha = 0;
    this.mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.backFaceCulling = false;

    this.mistPlanes = STUDIO_MIST_PLANES.map((s, idx) => {
      const plane = CreatePlane(
        `studio_ghost_shadow_mist_${idx}`,
        { width: s.w, height: s.h },
        scene,
      );
      plane.parent = this.root;
      plane.position.set(0, s.y, s.zOff);
      plane.rotation.z = s.roll;
      plane.material = this.mistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.layerMask = GHOST_HIDDEN_LAYER;
      plane.setEnabled(false);
      return plane;
    });

    scene.onDisposeObservable.addOnce(() => this.clearPrePassExclusions());
    this.hide();
  }

  static async load(scene: Scene): Promise<StudioGhost> {
    const asset = await Preay.load(scene);
    return new StudioGhost(scene, asset);
  }

  private tuneMaterial(mesh: AbstractMesh, seen: Set<PBRMaterial>): void {
    const mat = mesh.material;
    if (!(mat instanceof PBRMaterial)) return;
    const tuned = mat.clone(`studio_ghost_${mat.name}_env`);
    wearWhiteGhostLook(tuned, 0.24);
    const isHair = tuned.name.includes("hair");
    const isFace = tuned.name.includes("face");
    mesh.alphaIndex = isHair ? 16 : isFace ? 12 : 10;
    if (!isHair) {
      // Subtle cold moonlight lift so her white dress and face stay unmistakably readable in the lamp flare.
      tuned.emissiveColor = new Color3(0.055, 0.055, 0.068);
      this.paleMaterials.push(tuned);
    }
    mesh.material = tuned;
    if (!seen.has(tuned)) {
      seen.add(tuned);
      this.trackedMaterials.push({
        material: tuned,
        isHair,
        baseAlbedo: tuned.albedoColor.clone(),
        baseClearCoat: tuned.clearCoat.isEnabled ? tuned.clearCoat.intensity : 0,
      });
    }
  }

  /** Modulates the pale moonlight emissive lift (0 = eerie baseline, 1 = searing peak strobe). */
  setEmissiveBoost(amount: number): void {
    const k = Math.max(0, Math.min(1, amount));
    const scale = ghostDissolveCurves(this._presence).fadeEase;
    const r = (0.055 + 0.085 * k) * scale;
    const g = (0.055 + 0.088 * k) * scale;
    const b = (0.068 + 0.105 * k) * scale;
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

  /** Current materialization presence (`0` hidden .. `1` solid). */
  get presence(): number {
    return this._presence;
  }

  /**
   * Silky zero-recompile C2 dissolve + dark shadow-mist veil for smooth emergence and scary
   * shadow-engulf vanishing without any GPU shader hitches.
   */
  setPresence(value: number, eye?: Vector3, mistOverride?: number): void {
    const curves = ghostDissolveCurves(value);
    this._presence = curves.alpha;
    const mist = mistOverride !== undefined ? Math.max(0, Math.min(1, mistOverride)) : curves.mist;
    const showBody = curves.alpha > 0.002;
    const showMist = mist > 0.002;
    const shouldEnable = showBody || showMist;
    const solid = curves.alpha >= 1 - 1e-4;

    this.syncPrePassExclusions(showBody && !solid);

    for (const mesh of this.meshes) {
      mesh.layerMask = showBody ? GHOST_SEEN_LAYER : GHOST_HIDDEN_LAYER;
      mesh.isVisible = showBody;
      mesh.visibility = solid ? 1 : curves.alpha;
    }

    for (const tracked of this.trackedMaterials) {
      const mat = tracked.material;
      if (tracked.isHair && mat.twoSidedLighting) mat.twoSidedLighting = false;
      Color3.LerpToRef(GHOST_SHADOW_CHARCOAL, tracked.baseAlbedo, curves.tone, mat.albedoColor);
      if (tracked.baseClearCoat > 0) {
        mat.clearCoat.intensity = tracked.baseClearCoat * curves.coatScale;
      }
    }

    this.mistMat.alpha = showMist ? mist * 0.38 : 0;
    const camPos = eye ?? this.scene.activeCamera?.globalPosition ?? null;
    const rootPos = this.root.getAbsolutePosition();
    const billboardYaw = camPos
      ? wrapAngle(Math.atan2(camPos.x - rootPos.x, camPos.z - rootPos.z) - this.root.rotation.y)
      : 0;
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const plane = this.mistPlanes[i];
      plane.layerMask = showMist ? GHOST_SEEN_LAYER : GHOST_HIDDEN_LAYER;
      if (plane.isEnabled() !== showMist) plane.setEnabled(showMist);
      if (!showMist) continue;
      const s = STUDIO_MIST_PLANES[i];
      const grow = 0.94 + 0.34 * (1 - mist * 0.4);
      plane.scaling.set(grow, grow, 1);
      plane.rotation.y = billboardYaw + (i - 1) * 0.18;
      plane.rotation.z = s.roll;
    }

    this.root.setEnabled(shouldEnable);
  }

  /** Deterministic shader/PrePass warmup helper matching `Preay.setWarmMode`. */
  setWarmMode(mode: "hidden" | "solid" | "fading"): void {
    if (mode === "hidden") this.hide();
    else if (mode === "solid") this.setPresence(1, undefined, 0);
    else this.setPresence(0.5, undefined, 0.65);
  }

  /** Reveals the figure at full solidity. */
  show(): void {
    this.setPresence(1, undefined, 0);
  }

  /** Hides the figure and clears shadow mist & PrePass exclusions. */
  hide(): void {
    this._presence = 0;
    this.setEmissiveBoost(0);
    this.setPresence(0, undefined, 0);
  }

  get isVisible(): boolean {
    return this.root.isEnabled();
  }

  private syncPrePassExclusions(fading: boolean): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    if (!this.hairExcludedFromPrePass) {
      for (const tracked of this.trackedMaterials) {
        if (tracked.isHair && !excluded.includes(tracked.material)) excluded.push(tracked.material);
      }
      this.hairExcludedFromPrePass = true;
    }
    if (fading === this.bodyExcludedFromPrePass) return;
    this.bodyExcludedFromPrePass = fading;
    for (const tracked of this.trackedMaterials) {
      if (tracked.isHair) continue;
      const idx = excluded.indexOf(tracked.material);
      if (fading) {
        if (idx === -1) excluded.push(tracked.material);
      } else if (idx !== -1) {
        excluded.splice(idx, 1);
      }
    }
  }

  private clearPrePassExclusions(): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    for (const tracked of this.trackedMaterials) {
      const idx = excluded.indexOf(tracked.material);
      if (idx !== -1) excluded.splice(idx, 1);
    }
    this.bodyExcludedFromPrePass = false;
    this.hairExcludedFromPrePass = false;
  }

  dispose(): void {
    this.clearPrePassExclusions();
    for (const plane of this.mistPlanes) plane.dispose();
    this.mistMat.dispose();
    this.figure.dispose();
    this.asset.dispose();
  }
}
