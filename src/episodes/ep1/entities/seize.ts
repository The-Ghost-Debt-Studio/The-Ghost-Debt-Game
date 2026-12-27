import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { approach, easeBetween } from "@/shared/motion/spring";
import { PREAY_EYE_HEIGHT, type Preay } from "./Preay";

/** How far off she comes out of the dark (m), how long she takes (s), and what she closes to. */
const SEIZE = { from: 1.5, seconds: 0.26, rise: 0.16 } as const;

/** A ghost `form` standing at `root`, with a cold `light` of her own. */
export interface Seizer {
  readonly root: TransformNode;
  readonly form: Preay;
  readonly light: PointLight;
}

/**
 * She has Sora: she comes up out of the dark to `distance` before her eyes, and stays there, her
 * head slowly going over to one side, until the returned function lets her go. The scene's own
 * brains have stopped by now, so this runs by itself each frame.
 */
export function seize(
  scene: Scene,
  { root, form, light }: Seizer,
  eye: Vector3,
  forward: Vector3,
  distance: number,
): () => void {
  const flat = new Vector3(forward.x, 0, forward.z).normalize();
  const at = eye.clone();
  const peak = 4.2;
  let t = 0;
  root.setEnabled(true);
  root.rotation.y = 0;
  form.place(Vector3.Zero(), Math.atan2(-flat.x, -flat.z));
  form.setHorror({ neckTilt: 0.04, hunch: 0.16, twitch: 0.5 });
  form.setPresence(0.16);
  const pose = (dt: number) => {
    t += dt;
    Vector3.LerpToRef(at, eye, approach(12, dt), at);
    const near = easeBetween(0, SEIZE.seconds, t);
    const emerge = 0.16 + 0.84 * easeBetween(0, SEIZE.seconds * 0.72, t);
    // Once there she still leans in, very slowly.
    const off = SEIZE.from + (distance - SEIZE.from) * near - 0.03 * easeBetween(0.3, 1.6, t);
    root.position.copyFrom(at).addInPlaceFromFloats(flat.x * off, 0, flat.z * off);
    // Bent forward as she is, her face would come in low.
    root.position.y = at.y + 0.06 - PREAY_EYE_HEIGHT - SEIZE.rise * (1 - near);
    light.position.set(at.x - flat.x * 0.22, at.y + 0.1, at.z - flat.z * 0.22);
    light.intensity = peak * (0.12 + 0.88 * easeBetween(0.04, SEIZE.seconds + 0.06, t));
    if (t > 0.3) form.setHorror({ neckTilt: 0.28, hunch: 0.1 });
    form.watch(eye);
    form.standStill(dt);
    form.setPresence(emerge);
  };
  pose(0);
  const beat = scene.onBeforeRenderObservable.add(() =>
    pose(Math.min(0.05, scene.getEngine().getDeltaTime() / 1000)),
  );
  return () => scene.onBeforeRenderObservable.remove(beat);
}
