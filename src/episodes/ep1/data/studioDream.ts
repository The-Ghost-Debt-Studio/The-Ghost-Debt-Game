import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { runtime } from "./studioScares";

/** Flag recorded once Sora has woken from the opening bedroom dream. */
export const STUDIO_DREAM_FLAG = "ep1.studio.dreamSeen";

/**
 * Open bedroom floor beside the west edge of Sora's bed (Blender x = 2.85, y = 12.65):
 * 0.57 m west of the mattress edge, > 2 m from the folding screen, wardrobe, and washstand.
 */
export const BEDROOM_WAKE_FEET = runtime(2.85, 12.65, 0);

/** Horizontal yaw facing cleanly from `BEDROOM_WAKE_FEET` toward `haunt_bedroom_door`. */
export const BEDROOM_WAKE_YAW = 0.59;

/** Gentle level eye pitch once Sora finishes standing up beside the bed. */
export const BEDROOM_WAKE_PITCH = 0.04;

/** Ethereal dream position for Mom's shadow, ~2 m across the dim bedroom near the lit doorway. */
export const DREAM_MOTHER_AT = runtime(2.68, 11.75, 0);

/** Subtle closer float during Mom's second warning line (~18 cm toward the bed). */
export const DREAM_MOTHER_DRIFT_AT = runtime(2.8, 11.9, 0);

export interface DreamCameraPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
}

export const DREAM_CAMERA_POSES: Record<
  "lying" | "joltAwake" | "sittingEdge" | "standing",
  DreamCameraPose
> = {
  // Head resting on the kapok pillow, looking softly toward the bedroom interior & gathered net.
  lying: {
    x: -3.85,
    y: 0.88,
    z: -13.52,
    yaw: 0.5,
    pitch: -0.28,
    roll: -0.08,
  },
  // Thunderclap startle: head lifts slightly off the pillow into the empty, quiet room.
  joltAwake: {
    x: -3.82,
    y: 0.94,
    z: -13.48,
    yaw: 0.48,
    pitch: -0.4,
    roll: -0.025,
  },
  // Sitting upright on the west edge of the mattress, turning toward the bedroom doorway.
  sittingEdge: {
    x: -3.36,
    y: 1.24,
    z: -12.95,
    yaw: 0.56,
    pitch: 0.02,
    roll: 0.025,
  },
  // Standing cleanly on the floor tiles at `BEDROOM_WAKE_FEET` (eye height 1.58 m).
  standing: {
    x: BEDROOM_WAKE_FEET.x,
    y: 1.58,
    z: BEDROOM_WAKE_FEET.z,
    yaw: BEDROOM_WAKE_YAW,
    pitch: BEDROOM_WAKE_PITCH,
    roll: 0,
  },
};

export interface DreamPlayEligibility {
  resumedSave: boolean;
  dreamSeen: boolean;
  phoneAnswered: boolean;
  hasDevSpot: boolean;
}

/** True only on a fresh Episode 1 start (skipped on checkpoints, post-call saves, and dev spots). */
export function shouldPlayOpeningDream(state: DreamPlayEligibility): boolean {
  return !state.resumedSave && !state.dreamSeen && !state.phoneAnswered && !state.hasDevSpot;
}

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function smoothstep(t: number): number {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
}

export function smootherstep(t: number): number {
  const k = clamp01(t);
  return k * k * k * (k * (k * 6 - 15) + 10);
}

function lerpPose(a: DreamCameraPose, b: DreamCameraPose, t: number): DreamCameraPose {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    yaw: a.yaw + (b.yaw - a.yaw) * t,
    pitch: a.pitch + (b.pitch - a.pitch) * t,
    roll: a.roll + (b.roll - a.roll) * t,
  };
}

/**
 * Computes Sora's first-person camera pose during the bedroom dream and wake-up arc:
 * - `"dream"`: lying on the pillow with slow breathing motion (`t` in seconds).
 * - `"wakeHold"`: startled lift off the pillow after the thunderclap (`t` in `[0, 1]`).
 * - `"rise"`: two-beat natural rise from the pillow to sitting on the mattress edge,
 *   then standing cleanly on the bedroom floor (`t` in `[0, 1]`).
 */
export function sampleDreamCamera(
  phase: "dream" | "wakeHold" | "rise",
  t: number,
  reducedMotion: boolean,
): DreamCameraPose {
  if (phase === "dream") {
    const base = DREAM_CAMERA_POSES.lying;
    if (reducedMotion) return { ...base };
    const breath = Math.sin(t * 1.15);
    const drift = Math.sin(t * 0.45 + 0.6);
    return {
      x: base.x,
      y: base.y + breath * 0.007,
      z: base.z,
      yaw: base.yaw + drift * 0.025,
      pitch: base.pitch + breath * 0.014,
      roll: base.roll + drift * 0.01,
    };
  }

  if (phase === "wakeHold") {
    const k = smootherstep(t);
    return lerpPose(DREAM_CAMERA_POSES.lying, DREAM_CAMERA_POSES.joltAwake, k);
  }

  // "rise": swing torso up onto the mattress edge (0..0.48), then stand on the bedroom floor (0.48..1).
  const u = clamp01(t);
  if (u <= 0.48) {
    const k = smootherstep(u / 0.48);
    const pose = lerpPose(DREAM_CAMERA_POSES.joltAwake, DREAM_CAMERA_POSES.sittingEdge, k);
    return reducedMotion ? pose : { ...pose, y: pose.y + Math.sin(k * Math.PI) * 0.028 };
  }
  const k = smootherstep((u - 0.48) / 0.52);
  const pose = lerpPose(DREAM_CAMERA_POSES.sittingEdge, DREAM_CAMERA_POSES.standing, k);
  return reducedMotion ? pose : { ...pose, y: pose.y + Math.sin(k * Math.PI) * 0.022 };
}

/** Smoothly interpolates Mom's serene dream position across the dim bedroom (`progress` in `[0, 1]`). */
export function sampleDreamMotherPos(progress: number): Vector3 {
  const k = smoothstep(progress);
  return Vector3.Lerp(DREAM_MOTHER_AT, DREAM_MOTHER_DRIFT_AT, k);
}
