import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { approach, easeBetween } from "@/shared/motion/spring";
import { PREAY_EYE_HEIGHT, type Preay } from "./Preay";

/** How far off she comes out of the dark (m), how long she takes (s), and what she closes to. */
const SEIZE = { from: 1.25, seconds: 0.24, rise: 0.14 } as const;

/** A ghost `form` standing at `root`, with a cold `light` of her own. */
export interface Seizer {
  readonly root: TransformNode;
  readonly form: Preay;
  readonly light: PointLight;
}

/**
 * Computes a unit horizontal facing vector from `forward`, safely falling back if the player was
 * looking straight up or straight down when caught (preventing a zero/NaN offset inside the camera).
 */
export function safeHorizontalForward(forward: Vector3, fallbackYaw = 0): Vector3 {
  const len = Math.hypot(forward.x, forward.z);
  if (len > 1e-3 && Number.isFinite(len)) {
    return new Vector3(forward.x / len, 0, forward.z / len);
  }
  return new Vector3(Math.sin(fallbackYaw), 0, Math.cos(fallbackYaw));
}

/**
 * She has Sora: she comes up out of the dark to `distance` before her eyes, and stays there, her
 * head slowly going over to one side, until the returned function lets her go.
 *
 * Renders her temporarily in foreground `renderingGroupId = 1` (restored on cleanup) with priority
 * key light so walls, wardrobe doors, pillars, and furniture can NEVER occlude her while catching.
 */
export function seize(
  scene: Scene,
  { root, form, light }: Seizer,
  eye: Vector3,
  forward: Vector3,
  distance: number,
): () => void {
  scene.activeCamera?.computeWorldMatrix();
  const liveEye = scene.activeCamera ? scene.activeCamera.globalPosition : eye;
  const liveForward = scene.activeCamera ? scene.activeCamera.getForwardRay().direction : forward;
  const flat = safeHorizontalForward(liveForward);
  const at = liveEye.clone();
  const startOff = Math.max(distance + 0.35, Math.min(SEIZE.from, distance + 0.65));
  const peak = 4.4;
  let t = 0;

  // Guarantee unobstructed visibility during the short catch lunge (restored cleanly when released).
  const prevGroups = form.figure.meshes.map((m) => m.renderingGroupId);
  for (const m of form.figure.meshes) m.renderingGroupId = 1;
  if (light.renderPriority < 10) {
    light.renderPriority = 10;
    for (const m of form.figure.meshes) m._resyncLightSources();
  }

  root.setEnabled(true);
  root.rotation.y = 0;
  form.place(Vector3.Zero(), Math.atan2(-flat.x, -flat.z));
  form.setHorror({ neckTilt: 0.06, hunch: 0.14, twitch: 0.48 });
  form.setPresence(0.65, 0);

  const pose = (dt: number) => {
    t += dt;
    const camEye = scene.activeCamera ? scene.activeCamera.globalPosition : eye;
    Vector3.LerpToRef(at, camEye, approach(14, dt), at);
    const near = easeBetween(0, SEIZE.seconds, t);
    const emerge = 0.65 + 0.35 * easeBetween(0, SEIZE.seconds * 0.6, t);
    // Once there she still leans in, very slowly.
    const off = startOff + (distance - startOff) * near - 0.03 * easeBetween(0.3, 1.6, t);
    root.position.copyFrom(at).addInPlaceFromFloats(flat.x * off, 0, flat.z * off);
    // Bent forward as she is, her face would come in low.
    root.position.y = at.y + 0.06 - PREAY_EYE_HEIGHT - SEIZE.rise * (1 - near);
    light.position.set(at.x - flat.x * 0.18, at.y + 0.12, at.z - flat.z * 0.18);
    light.intensity = peak * (0.45 + 0.55 * easeBetween(0.02, SEIZE.seconds, t));
    if (t > 0.28) form.setHorror({ neckTilt: 0.28, hunch: 0.1 });
    form.watch(camEye);
    form.standStill(dt);
    form.setPresence(emerge, 0);
  };
  pose(0);
  const beat = scene.onBeforeRenderObservable.add(() =>
    pose(Math.min(0.05, scene.getEngine().getDeltaTime() / 1000)),
  );
  return () => {
    scene.onBeforeRenderObservable.remove(beat);
    for (let i = 0; i < form.figure.meshes.length; i++) {
      const m = form.figure.meshes[i];
      if (!m.isDisposed()) m.renderingGroupId = prevGroups[i] ?? 0;
    }
  };
}
