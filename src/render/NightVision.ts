import { lerpGrade, type GradeParams, type Rgb } from "./grade";
import type { Atmosphere } from "./Atmosphere";

/** Where Sora stands, as night vision reads it. */
export type SightSpace = "open" | "canopy" | "indoor";

/** A box (runtime X east, Z south, metres) whose space overrides the scene default. */
export interface SightZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional height band, for upper floors and cellars. */
  minY?: number;
  maxY?: number;
  space: SightSpace;
}

/** How one kind of space looks at night with the lamp lit and at full dark adaptation. */
export interface SightSpaceLook {
  /** Night sight light (Atmosphere.nightSight) reach and strength, lamp lit, eyes unadjusted. */
  range: number;
  intensity: number;
  /** Exposure with the lamp at arm's length, and the most the adapted eye reaches. */
  baseExposure: number;
  maxExposure: number;
  /** Linear tint of the night sight light, lamp lit (cones). */
  tint: Rgb;
}

export interface NightVisionProfile {
  open: SightSpaceLook;
  canopy: SightSpaceLook;
  indoor: SightSpaceLook;
  /** The scene's own grade, and the colourless, blue-shifted grade of fully adapted rods. */
  grade: GradeParams;
  scotopic: GradeParams;
  /** Seconds in the dark to reach the cone plateau, and to full rod adaptation. */
  coneSeconds: number;
  rodSeconds: number;
  /** Seconds a lit lamp takes to bleach the adaptation away. */
  bleachSeconds: number;
  /** Range and strength multipliers at full adaptation (lamp out). */
  adaptedRange: number;
  adaptedIntensity: number;
}

/** The cool tint the adapted eye sees in (Purkinje shift towards blue-green). */
const ROD_TINT: Rgb = [0.5, 0.66, 0.86];
/** Share of the adaptation the cones reach on their own, quickly. */
const CONE_PLATEAU = 0.34;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Which space a point is in: the last matching zone wins, else `fallback`. */
export function spaceAt(
  zones: readonly SightZone[],
  x: number,
  y: number,
  z: number,
  fallback: SightSpace,
): SightSpace {
  let space = fallback;
  for (const zone of zones)
    if (
      x >= zone.minX &&
      x <= zone.maxX &&
      z >= zone.minZ &&
      z <= zone.maxZ &&
      y >= (zone.minY ?? -Infinity) &&
      y <= (zone.maxY ?? Infinity)
    )
      space = zone.space;
  return space;
}

/**
 * Two-stage dark adaptation (0 = lamp-lit eyes, 1 = fully adapted rods). In the dark the
 * cones adapt within a few seconds to a plateau, then the rods take over slowly; light
 * bleaches it back fast. A dim lamp (shutter half closed, guttering) holds it part way.
 */
export function adaptStep(
  current: number,
  dt: number,
  lampFlame: number,
  p: Pick<NightVisionProfile, "coneSeconds" | "rodSeconds" | "bleachSeconds">,
): number {
  const target = clamp01(1 - lampFlame * 1.35);
  if (current > target) return Math.max(target, current - dt / Math.max(0.05, p.bleachSeconds));
  if (current < CONE_PLATEAU)
    return Math.min(target, current + (CONE_PLATEAU * dt) / Math.max(0.05, p.coneSeconds));
  return Math.min(
    target,
    current + ((1 - CONE_PLATEAU) * dt) / Math.max(0.05, p.rodSeconds - p.coneSeconds),
  );
}

/**
 * Night vision for a whole scene: where Sora stands (open sky, under the canopy or
 * indoors) sets how far shapes show by starlight; her eyes adapt over tens of seconds once
 * the lamp is shut, widening sight and draining colour towards cold blue-grey; lighting the
 * lamp again bleaches it in a breath. Drives the shared Atmosphere's night sight light,
 * exposure range and grade every frame, before the scene's lights call `atmosphere.update`.
 */
export class NightVision {
  /** 0–1 dark adaptation. */
  adaptation = 0;
  /** Smoothed weights of each space. */
  private readonly weight: Record<SightSpace, number> = { open: 1, canopy: 0, indoor: 0 };
  /** Off for dawn and cinematics that own the look. */
  enabled = true;

  constructor(
    private readonly atmosphere: () => Atmosphere,
    private readonly profile: NightVisionProfile,
    private readonly zones: readonly SightZone[],
    private readonly fallback: SightSpace = "canopy",
  ) {}

  /** Snap to where Sora is, without easing (on spawn and after a teleport). */
  reset(x: number, y: number, z: number, lampFlame = 1): void {
    const space = spaceAt(this.zones, x, y, z, this.fallback);
    for (const key of ["open", "canopy", "indoor"] as const)
      this.weight[key] = key === space ? 1 : 0;
    this.adaptation = clamp01(1 - lampFlame * 1.35) * CONE_PLATEAU;
  }

  /** The space Sora is most in now. */
  get space(): SightSpace {
    const w = this.weight;
    return w.indoor >= w.canopy && w.indoor >= w.open
      ? "indoor"
      : w.canopy >= w.open
        ? "canopy"
        : "open";
  }

  update(dt: number, x: number, y: number, z: number, lampFlame: number): void {
    if (!this.enabled) return;
    const p = this.profile;
    const space = spaceAt(this.zones, x, y, z, this.fallback);
    const ease = Math.min(1, dt * 1.6);
    let total = 0;
    for (const key of ["open", "canopy", "indoor"] as const) {
      this.weight[key] += ((key === space ? 1 : 0) - this.weight[key]) * ease;
      total += this.weight[key];
    }
    const w = (key: SightSpace) => this.weight[key] / (total || 1);
    const blend = (pick: (l: SightSpaceLook) => number) =>
      pick(p.open) * w("open") + pick(p.canopy) * w("canopy") + pick(p.indoor) * w("indoor");
    const tint = [0, 1, 2].map((i) => blend((l) => l.tint[i])) as unknown as Rgb;

    this.adaptation = adaptStep(this.adaptation, dt, lampFlame, p);
    const a = this.adaptation;
    // Rods see little colour and peak in blue-green; the shift only shows well adapted.
    const purkinje = a * a;

    const atmosphere = this.atmosphere();
    const sight = atmosphere.nightSight;
    const t = mixRgb(tint, ROD_TINT, purkinje);
    sight.diffuse.set(t[0], t[1], t[2]);
    sight.range = blend((l) => l.range) * (1 + (p.adaptedRange - 1) * a);
    atmosphere.nightSightIntensity = blend((l) => l.intensity) * (1 + (p.adaptedIntensity - 1) * a);
    // Peripheral sight never quite goes out while the eyes are adjusted.
    atmosphere.nightSightFloor = 0.28 + 0.6 * a;
    const base = blend((l) => l.baseExposure);
    const max = blend((l) => l.maxExposure);
    atmosphere.baseExposure = base + 0.2 * a;
    atmosphere.maxExposure = max * (1 + 0.32 * a);
    atmosphere.blendGrade(p.grade, p.scotopic, purkinje * 0.85);
  }
}

/** A scotopic grade from a scene grade: colour drained, shadows cold, a lifted floor. */
export function scotopicGrade(grade: GradeParams): GradeParams {
  return {
    ...lerpGrade(grade, grade, 0),
    saturation: Math.max(-0.82, grade.saturation - 0.55),
    shadows: { tint: [0.82, 0.95, 1.18], strength: Math.max(grade.shadows.strength, 0.42) },
    midtones: { tint: [0.9, 1, 1.1], strength: 0.24 },
    highlights: { tint: [0.95, 1, 1.05], strength: 0.1 },
    blackPoint: Math.min(grade.blackPoint, 0.004),
  };
}
