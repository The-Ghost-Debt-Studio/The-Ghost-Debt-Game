/**
 * Tuning values for Sora's first-person movement (Spike S1).
 * Distances in metres, speeds in metres per second, angles in radians.
 */
export interface PlayerConfig {
  /** Capsule while standing. Sora is about 1.62 m tall. */
  standHeight: number;
  standEyeHeight: number;
  /** Capsule while crouched; fits under 1.25 m clearance. */
  crouchHeight: number;
  crouchEyeHeight: number;
  radius: number;

  walkSpeed: number;
  hurrySpeed: number;
  crouchSpeed: number;
  climbSpeed: number;
  /** Ground acceleration towards the wished speed, m/s² (the character controller's maxAcceleration). */
  acceleration: number;
  /** How much steering is possible while airborne (0–1). */
  airControl: number;
  /** Largest hover gap (m) closed by snapping down while grounded. */
  groundSnap: number;

  /**
   * Havok step-up height. 0 relies on the rounded capsule riding over small edges
   * (up to about radius × (1 − cos maxSlope) ≈ 10 cm: thresholds, warped boards).
   * Stairs use a hidden ramp collider instead (Spike S1 finding): Babylon's step-up
   * moves only a few centimetres per frame, so at walking pace it wedges on stair edges.
   */
  maxStepHeight: number;
  /** Steepest walkable slope; the steep back stair is 48.6°. */
  maxSlopeDeg: number;

  /** Seconds the camera takes to follow a step-up, hiding the snap. */
  eyeSmoothing: number;
  /** Seconds to lower or raise the eye when crouching. */
  crouchTransition: number;

  /**
   * Metres per stride, which is two footsteps (headBob.ts). At 1.6 m/s a 1.5 m
   * stride gives about two steps a second, an unhurried walk.
   */
  strideWalk: number;
  strideHurry: number;
  strideCrouch: number;
  bobWalk: number;
  bobHurry: number;
  bobCrouch: number;

  /** Noise loudness per footstep (0–1), heard by spirits (TDD section 10.1). */
  noiseWalk: number;
  noiseHurry: number;
  noiseCrouch: number;

  mouseSensitivity: number;
  maxPitch: number;
}

export const DEFAULT_PLAYER_CONFIG: PlayerConfig = {
  standHeight: 1.7,
  standEyeHeight: 1.58,
  crouchHeight: 1.1,
  crouchEyeHeight: 0.98,
  radius: 0.25,

  walkSpeed: 2.45,
  hurrySpeed: 4.25,
  crouchSpeed: 1.35,
  climbSpeed: 1.35,
  acceleration: 18,
  airControl: 0.15,
  groundSnap: 0.2,

  maxStepHeight: 0,
  maxSlopeDeg: 55,

  eyeSmoothing: 0.1,
  crouchTransition: 0.18,

  strideWalk: 2.05,
  strideHurry: 2.85,
  strideCrouch: 1.35,
  bobWalk: 0.012,
  bobHurry: 0.022,
  bobCrouch: 0.007,

  noiseWalk: 0.35,
  noiseHurry: 1,
  noiseCrouch: 0.12,

  mouseSensitivity: 0.0022,
  maxPitch: (85 * Math.PI) / 180,
};
