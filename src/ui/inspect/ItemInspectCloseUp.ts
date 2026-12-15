import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { CLOSE_UP_FOV as FOV, CloseUpStage } from "@/episodes/ep1/village/CloseUpStage";
import { buildInspectItem, type BuiltInspectItem } from "./itemModels";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const INSPECT_PITCH_LIMIT = 1.35;
export const INSPECT_ZOOM_MIN = 0.65;
export const INSPECT_ZOOM_MAX = 2.25;

/** Pure framing helper: camera distance for a given viewport aspect and zoom factor. */
export function inspectCameraDistance(aspect: number, zoom: number): number {
  const safeAspect = Math.max(0.45, aspect);
  const reach = 2 * Math.tan(FOV / 2);
  const fitHeight = 4.1 / reach;
  const fitWidth = 3.9 / (reach * safeAspect);
  const base = Math.max(fitHeight, fitWidth);
  return base / clamp(zoom, INSPECT_ZOOM_MIN, INSPECT_ZOOM_MAX);
}

/**
 * Isolated 3D examination stage for Satchel items (drawn in place of the world via Game.showCloseUp):
 * free 360° drag rotation with gentle momentum, smooth zoom, flickering warm hurricane lamplight,
 * and subtle back-rim separation so dark iron, lacquer, bronze, and paper details gleam.
 */
export class ItemInspectCloseUp {
  readonly scene: Scene;
  readonly ready: Promise<void>;
  private readonly stage: CloseUpStage;
  private readonly built: BuiltInspectItem;
  private time = 0;
  private yaw: number;
  private pitch: number;
  private yawVel = 0;
  private pitchVel = 0;
  private dragging = false;
  private zoom = 1;
  private zoomTarget = 1;
  private aspect = 16 / 9;

  constructor(
    engine: AbstractEngine,
    itemId: string,
    private readonly still: boolean,
  ) {
    const stage = (this.stage = new CloseUpStage(engine, "item", 0));
    const scene = (this.scene = stage.scene);

    // Subtle cool-amber back rim light separates dark silhouettes cleanly from the void.
    const rimPos = new Vector3(4.2, 2.8, 5.2);
    const rim = new SpotLight(
      "item_rim_light",
      rimPos,
      Vector3.Zero().subtract(rimPos).normalize(),
      1.15,
      4,
      scene,
    );
    rim.diffuse = new Color3(0.76, 0.84, 1.0);
    rim.intensity = 280;

    this.built = buildInspectItem(scene, itemId, stage.reflection);
    this.yaw = this.built.initialYaw;
    this.pitch = this.built.initialPitch;

    this.frame(this.aspect);
    this.pose();
    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1000));
    this.ready = stage.whenReady();
  }

  get angles(): { yaw: number; pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  get currentZoom(): number {
    return this.zoomTarget;
  }

  beginDrag(): void {
    this.dragging = true;
    this.yawVel = 0;
    this.pitchVel = 0;
  }

  dragTo(yaw: number, pitch: number, yawSpeed = 0, pitchSpeed = 0): void {
    this.dragging = true;
    this.yaw = yaw;
    this.pitch = clamp(pitch, -INSPECT_PITCH_LIMIT, INSPECT_PITCH_LIMIT);
    this.yawVel = clamp(yawSpeed, -8, 8);
    this.pitchVel = clamp(pitchSpeed, -6, 6);
  }

  endDrag(allowCoast = true): void {
    this.dragging = false;
    if (!allowCoast || this.still) {
      this.yawVel = 0;
      this.pitchVel = 0;
    }
  }

  nudgeRotate(dYaw: number, dPitch: number): void {
    this.dragging = false;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.yaw += dYaw;
    this.pitch = clamp(this.pitch + dPitch, -INSPECT_PITCH_LIMIT, INSPECT_PITCH_LIMIT);
  }

  setZoom(next: number): void {
    this.zoomTarget = clamp(next, INSPECT_ZOOM_MIN, INSPECT_ZOOM_MAX);
  }

  nudgeZoom(delta: number): void {
    this.setZoom(this.zoomTarget + delta);
  }

  resetView(): void {
    this.dragging = false;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.yaw = this.built.initialYaw;
    this.pitch = this.built.initialPitch;
    this.zoomTarget = 1;
  }

  frame(aspect: number): void {
    this.aspect = Math.max(0.45, aspect);
    const dist = inspectCameraDistance(this.aspect, this.zoom);
    this.stage.camera.position.set(0, 0.14, -dist);
    this.stage.camera.setTarget(new Vector3(0, -0.02, 0));
  }

  dispose(): void {
    this.stage.dispose();
  }

  private update(seconds: number): void {
    const dt = Math.min(seconds, 0.05);
    this.time += dt;

    if (!this.dragging && !this.still) {
      this.yaw += this.yawVel * dt;
      this.pitch = clamp(
        this.pitch + this.pitchVel * dt,
        -INSPECT_PITCH_LIMIT,
        INSPECT_PITCH_LIMIT,
      );
      const decay = Math.exp(-5.4 * dt);
      this.yawVel *= decay;
      this.pitchVel *= decay;
      if (Math.abs(this.yawVel) < 0.005) this.yawVel = 0;
      if (Math.abs(this.pitchVel) < 0.005) this.pitchVel = 0;
    }

    const zDiff = this.zoomTarget - this.zoom;
    if (Math.abs(zDiff) > 0.0005) {
      this.zoom += zDiff * (this.still ? 1 : 1 - Math.exp(-12 * dt));
      this.frame(this.aspect);
    }

    this.pose();
  }

  private pose(): void {
    const sway = this.still ? 0 : 1;
    const t = this.time;
    this.built.root.rotation.set(
      this.pitch + sway * Math.sin(t * 0.85) * 0.012,
      this.yaw + sway * Math.sin(t * 0.52) * 0.018,
      sway * Math.sin(t * 0.66) * 0.006,
    );
    this.built.root.position.y = sway * Math.sin(t * 1.15) * 0.018;
    this.stage.flicker(t, sway, 1.05);
  }
}
