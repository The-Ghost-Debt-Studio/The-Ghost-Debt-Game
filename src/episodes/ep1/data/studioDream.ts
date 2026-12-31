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

/**
 * Fleeting wake-up doorway echo inside the Studio bedroom (Blender x = 1.32, y = 10.12):
 * directly inside the slatted `haunt_bedroom_door` threshold, clear of the wardrobe,
 * suitcase, and folding screen, on the exact sightline from Sora's pillow to the doorway.
 */
export const DREAM_WAKE_DOORWAY_ECHO_AT = runtime(1.32, 10.12, 0);

/** Crisp duration (s) for Mom's fleeting doorway shadow echo to dissolve on wake-up. */
export const DREAM_WAKE_ECHO_SECONDS = 0.45;

/**
 * Isolated pocket (`y = 0`, 180 m east of the Phnom Penh Studio) where the opening
 * nightmare's dark hidden forest shrine is staged, then disposed on wake-up.
 */
export const DREAM_SHRINE_ORIGIN = new Vector3(180, 0, 0);

/** Starting vantage down the wet dark mud path framing the looming hidden shrine & canopy (+Z faces camera). */
export const DREAM_SHRINE_CAMERA_START: DreamCameraPose = {
  x: DREAM_SHRINE_ORIGIN.x + 0.24,
  y: 1.38,
  z: DREAM_SHRINE_ORIGIN.z + 5.95,
  yaw: Math.PI + 0.042,
  pitch: -0.055,
  roll: -0.01,
};

/** Closer hypnotic dream vantage before the thunderclap shatters the nightmare into the bedroom. */
export const DREAM_SHRINE_CAMERA_END: DreamCameraPose = {
  x: DREAM_SHRINE_ORIGIN.x + 0.06,
  y: 1.34,
  z: DREAM_SHRINE_ORIGIN.z + 4.15,
  yaw: Math.PI + 0.012,
  pitch: -0.082,
  roll: 0.008,
};

/** Mom's protective backlit presence standing beside the shrine steps (right third of frame) so the bound doors & carved gable remain unobstructed. */
export const DREAM_SHRINE_MOTHER_START = new Vector3(
  DREAM_SHRINE_ORIGIN.x - 0.84,
  0.02,
  DREAM_SHRINE_ORIGIN.z + 2.45,
);

/** Subtle drift slightly nearer during Mom's urgent warning (`E1-P00-2`). */
export const DREAM_SHRINE_MOTHER_END = new Vector3(
  DREAM_SHRINE_ORIGIN.x - 0.68,
  0.02,
  DREAM_SHRINE_ORIGIN.z + 2.75,
);

export interface DreamForestTreeSpec {
  /** Offset from `DREAM_SHRINE_ORIGIN` in metres (`+z` is before the shrine doors). */
  readonly x: number;
  readonly z: number;
  /** Base trunk radius in metres. */
  readonly radius: number;
  /** Visible trunk height up into the dark canopy. */
  readonly height: number;
  /** Subtle organic lean in radians `[rotX, rotZ]`. */
  readonly lean: readonly [number, number];
  /** Whether overhead red ritual cords can tie off to this trunk. */
  readonly tiePost?: boolean;
}

/**
 * Claustrophobic dark jungle ring surrounding the hidden shrine clearing (`r = 3.8..12.5 m`),
 * leaving a narrow dark path open along `+z` (`|x| < 2.2 m`) so nothing obstructs the lens.
 */
export const DREAM_FOREST_TREES: readonly DreamForestTreeSpec[] = [
  // Inner flanking banyan/hardwood trunks (also anchor the swaying red ritual cords & yantra strips)
  { x: -3.25, z: 3.15, radius: 0.28, height: 8.6, lean: [0.04, -0.06], tiePost: true },
  { x: 3.35, z: 2.95, radius: 0.31, height: 9.0, lean: [-0.03, 0.05], tiePost: true },
  { x: -4.15, z: 0.35, radius: 0.34, height: 9.2, lean: [0.02, -0.05], tiePost: true },
  { x: 4.2, z: 0.15, radius: 0.29, height: 8.8, lean: [0.03, 0.06], tiePost: true },
  { x: -3.45, z: -2.65, radius: 0.36, height: 9.5, lean: [-0.04, -0.03], tiePost: true },
  { x: 3.55, z: -2.8, radius: 0.33, height: 9.2, lean: [-0.02, 0.04], tiePost: true },
  // Looming dark backdrop trunks immediately behind the shrine roof & roots
  { x: -1.6, z: -4.3, radius: 0.42, height: 10.2, lean: [0.05, 0.02] },
  { x: 1.75, z: -4.6, radius: 0.38, height: 9.8, lean: [0.04, -0.03] },
  { x: 0.08, z: -6.2, radius: 0.52, height: 11.0, lean: [0.03, 0.01] },
  // Outer forest depth ring fading into volumetric dark mist
  { x: -5.8, z: 5.2, radius: 0.34, height: 9.0, lean: [0.02, -0.04] },
  { x: 5.7, z: 5.1, radius: 0.32, height: 8.8, lean: [-0.02, 0.05] },
  { x: -6.8, z: -1.4, radius: 0.44, height: 10.0, lean: [0.03, -0.02] },
  { x: 6.7, z: -1.6, radius: 0.4, height: 9.8, lean: [-0.03, 0.03] },
  { x: -4.9, z: -6.4, radius: 0.46, height: 10.4, lean: [0.02, 0.03] },
  { x: 5.0, z: -6.5, radius: 0.45, height: 10.2, lean: [-0.02, -0.02] },
  { x: -2.75, z: 6.4, radius: 0.27, height: 8.4, lean: [-0.04, -0.03] },
  { x: 2.85, z: 6.3, radius: 0.29, height: 8.5, lean: [-0.03, 0.04] },
];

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
  // Head resting on the kapok pillow, framed cleanly across the bedroom toward the slatted doorway.
  lying: {
    x: -3.85,
    y: 0.92,
    z: -13.48,
    yaw: 0.56,
    pitch: -0.06,
    roll: -0.04,
  },
  // Thunderclap startle: head lifts slightly off the pillow, eyes locked onto the bedroom doorway.
  joltAwake: {
    x: -3.8,
    y: 1.04,
    z: -13.4,
    yaw: 0.58,
    pitch: -0.04,
    roll: -0.012,
  },
  // Sitting upright on the west edge of the mattress, turning toward the bedroom doorway.
  sittingEdge: {
    x: -3.36,
    y: 1.24,
    z: -12.95,
    yaw: 0.58,
    pitch: 0.02,
    roll: 0.02,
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

/**
 * Hypnotic slow forward camera float down the dark rain-slicked forest path toward the
 * candlelit hidden shrine (`progress` in `[0, 1]`, `clock` in seconds).
 */
export function sampleDreamShrineCamera(
  progress: number,
  clock: number,
  reducedMotion: boolean,
): DreamCameraPose {
  const k = smootherstep(progress);
  const base = lerpPose(DREAM_SHRINE_CAMERA_START, DREAM_SHRINE_CAMERA_END, k);
  if (reducedMotion) return base;
  const breath = Math.sin(clock * 0.92);
  const sway = Math.sin(clock * 0.44 + 0.5);
  return {
    x: base.x + sway * 0.035,
    y: base.y + breath * 0.012,
    z: base.z,
    yaw: base.yaw + sway * 0.014,
    pitch: base.pitch + breath * 0.008,
    roll: base.roll + sway * 0.009,
  };
}

/** Smoothly drifts Mom's backlit silhouette forward in front of the candlelit shrine steps. */
export function sampleDreamShrineMotherPos(progress: number): Vector3 {
  const k = smoothstep(progress);
  return Vector3.Lerp(DREAM_SHRINE_MOTHER_START, DREAM_SHRINE_MOTHER_END, k);
}
