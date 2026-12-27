import { swell } from "@/shared/motion/flicker";
import { easeBetween } from "@/shared/motion/spring";
import { TAXI_GROUND_DROP, taxiDistance, taxiRoadHeading, taxiRoadPoint } from "./taxiMotion";

export type TaxiPassKind = "crossing";

export interface TaxiPass {
  kind: TaxiPassKind;
  /** Ride seconds when the form is first there. */
  start: number;
  seconds: number;
  /** Progress (0–1) at the scare's beat: closest in the road. */
  beat: number;
}

/**
 * The white-dress woman of Sora's studio (white_ghost.glb, build-white-ghost.py) haunts the
 * storm drive. She never runs: she stands, or she is carried, perfectly still, a hand's
 * breadth off the ground, faster than anything living (December 2026, the user: "just let
 * it stay still and floating across the road very fast"). Nothing shows in the first 20 s,
 * and nothing as the car brakes for the village.
 * - Beat 0 (`stander`): once in the deep jungle (28.4–32.5 s) right beside the verge on Sora's
 *   side as the driver warns Sora that nobody living waits by this road, turning her pale head
 *   to watch the car.
 * - Beat 1 (`crossing`): electrics die into silence, then lightning catches her GLIDING across
 *   the flooded ruts 8 m ahead of the bonnet, upright and motionless, facing the car, as the
 *   driver wrenches the wheel.
 */
export const TAXI_PASSES: readonly TaxiPass[] = [
  { kind: "crossing", start: 37.25, seconds: 0.95, beat: 0.53 / 0.95 },
];

/**
 * Single motionless roadside sighting on Sora's right wet road shoulder (strictly after 20 s):
 * standing squarely ON the road verge while the driver warns "Nobody waits by these trees
 * in this weather. Not anyone living." (29.4–34.4 s), flashed crisply by headlamps & 30.4 s lightning.
 */
export const TAXI_STANDERS = [
  { from: 29.55, level: 30.85, until: 31.35, lateral: 2.58, neckRoll: -0.2 },
] as const;

/** The pass of `kind`. */
export function taxiPass(kind: TaxiPassKind): TaxiPass {
  return TAXI_PASSES.find((pass) => pass.kind === kind)!;
}

/** Ride seconds of a pass's beat. */
export function taxiPassBeat(pass: TaxiPass): number {
  return pass.start + pass.seconds * pass.beat;
}

/** Her clips (tools/characters/build-white-ghost.py, CMU motion capture): she never walks. */
export type SpiritClip = "stand" | "grieve";

/** How fast she is carried across the road, upright and still (m/s): faster than anyone runs. */
export const SPIRIT_GLIDE_SPEED = 10;
/** How far her bare feet hang above the road when she is carried (m). */
export const SPIRIT_FLOAT = 0.14;
/** The frame of `stand` she is held in when still: arms hanging, weight even. */
const HELD = 1.2;

export interface SpiritPose {
  kind: "stander" | "crossing";
  /** Route-frame position (the frame the roadside is authored in) and facing. */
  x: number;
  z: number;
  /** Height of its feet: raised when she floats. */
  y: number;
  heading: number;
  clip: SpiritClip;
  /** Seconds into the clip. */
  clipTime: number;
  /** 0–1: how far its head turns to keep Sora in view. */
  look: number;
  /** False between the flickers that show it: it is there, but the dark hides it. */
  visible: boolean;
  /** 0–1: smooth C2 apparition condensation / dissolve envelope (zero 1-frame road pops). */
  presence: number;
  /** 0–1: how far she is bent forward from the waist and neck. */
  hunch: number;
  /** Her head laid over to one side (radians). */
  neckRoll: number;
  /** Seconds for her breathing and sway, or null: held dead still. */
  alive: number | null;
}

const smootherstep = (v: number): number => {
  const c = Math.max(0, Math.min(1, v));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** Ride seconds of the four lightning strokes that illuminate the long stupa field in the forest. */
export const TAXI_GARDEN_FLASHES = [40.4, 42.6, 45.1, 49.5] as const;

/** Lightning, 0–1, from the ride clock: dramatic storm strokes & haunt flashes. */
export function taxiLightning(t: number): number {
  const pulse = (at: number, peak: number, sharp: number) => peak - Math.abs(t - at) * sharp;
  return Math.max(
    0,
    // Early distant monsoon storm flashes across the flooded paddies
    pulse(9.2, 0.55, 5),
    pulse(13.4, 0.78, 4.2),
    // Distant storm flash as the forest closes in
    pulse(22.3, 0.62, 5.2),
    // Crisp storm lightning revealing her standing right beside the road as the driver warns Sora (~30.4 s)
    pulse(30.4, 0.84, 4.4),
    // Beat 1: blinding strike on her, carried across the road
    pulse(taxiPassBeat(taxiPass("crossing")), 1, 3.6),
    // Four strokes illuminating the long ancient stupa field in the forest
    pulse(TAXI_GARDEN_FLASHES[0], 0.82, 3.4),
    pulse(TAXI_GARDEN_FLASHES[1], 0.88, 3.2),
    pulse(TAXI_GARDEN_FLASHES[2], 0.86, 3.2),
    pulse(TAXI_GARDEN_FLASHES[3], 0.78, 3.6),
    // Distant storm flash as the taxi nears the village drop-off
    pulse(57.8, 0.58, 4.8),
  );
}

/**
 * Exact height (route-frame Y, including `TAXI_GROUND_DROP`) of the wet road surface at
 * `(lateral, along)`, mirroring `tools/travel/build-taxi.py:1270-1278` verbatim.
 */
export function taxiRoadSurfaceY(lateral: number, along: number): number {
  const span = 2.8;
  const meander = 0.08 * Math.sin(along * 0.14) + 0.04 * Math.cos(along * 0.31);
  const a = Math.abs(lateral);
  const lShift = lateral - meander * Math.exp(-((lateral / 2.3) ** 2));
  const ash = Math.abs(lShift);
  const taper = Math.min(1, Math.max(0, (2.65 - a) / 0.35));
  const rut =
    Math.exp(-(((ash - 0.72) / 0.19) ** 2)) * 0.07 * (1 + 0.14 * Math.sin(along * 0.19) * taper);
  const berm =
    Math.exp(-(((ash - 1.0) / 0.12) ** 2)) * 0.022 + Math.exp(-(((ash - 0.44) / 0.1) ** 2)) * 0.018;
  const edge = 0.06 * Math.min(1, Math.max(0, (a - 2.25) / 0.55)) ** 2;
  const grain =
    0.008 * Math.sin(along * 1.8 + lateral * 3) +
    0.005 * Math.sin(along * 4.3 - lateral * 7.1) +
    0.003 * Math.sin(along * 11.7 + lateral * 5.3);
  return -0.13 + 0.055 * (1 - (lateral / span) ** 2) - rut + berm - edge + grain + TAXI_GROUND_DROP;
}

/** Where she is at ride time `t`, and how she holds herself; null when nowhere near. */
export function taxiSpiritAt(t: number): SpiritPose | null {
  // Beat 0: standing dead-still in her white dress right beside the road on Sora's right verge,
  // turning her pale head to follow the car as the driver warns that nobody living waits here.
  for (const stander of TAXI_STANDERS) {
    if (t >= stander.from && t <= stander.until) {
      const along = taxiDistance(stander.level);
      const at = taxiRoadPoint(stander.lateral, along);
      const fadeIn = smootherstep((t - stander.from) / 0.36);
      const fadeOut = smootherstep((stander.until - t) / 0.36);
      return {
        kind: "stander",
        x: at.x,
        z: at.z,
        // Planted firmly on the wet road shoulder (1 cm mud contact so bare soles never hover over chords).
        y: taxiRoadSurfaceY(stander.lateral, along) - 0.01,
        // Faces obliquely toward the road & oncoming headlamps so her white dress & face catch the beam.
        heading: taxiRoadHeading(along) - Math.PI * 0.72,
        clip: "stand",
        clipTime: HELD,
        look: 1,
        visible: true,
        presence: fadeIn * fadeOut,
        hunch: 0.06,
        neckRoll: stander.neckRoll,
        alive: null,
      };
    }
  }

  // Beat 1: carried across the road 8 m off the bonnet, upright and still, facing the car.
  const crossing = taxiPass("crossing");
  if (t >= crossing.start && t <= crossing.start + crossing.seconds) {
    const along = taxiDistance(taxiPassBeat(crossing)) + 8.0;
    // Dead centre of the road when the lightning shows her.
    const at = taxiRoadPoint((t - taxiPassBeat(crossing)) * SPIRIT_GLIDE_SPEED, along);
    const fadeIn = smootherstep((t - crossing.start) / 0.14);
    const fadeOut = smootherstep((crossing.start + crossing.seconds - t) / 0.24);
    return {
      kind: "crossing",
      x: at.x,
      z: at.z,
      y: SPIRIT_FLOAT - 0.06 + TAXI_GROUND_DROP,
      heading: taxiRoadHeading(along) + Math.PI,
      clip: "stand",
      clipTime: HELD,
      look: 1,
      visible: true,
      presence: fadeIn * fadeOut,
      hunch: 0.08,
      neckRoll: 0.32,
      alive: null,
    };
  }

  return null;
}

/** The driver's violent emergency swerve on the crossing. */
export function taxiSwerve(t: number): number {
  const s = t - taxiPassBeat(taxiPass("crossing")) - 0.08;
  return s >= 0 && s <= 2.3 ? -0.115 * Math.sin(s * 4.8) * Math.exp(-s * 1.75) : 0;
}

/** Shock-beat impact times (s) for synchronized post-FX scare kicks, FOV punches & cabin flash bounces. */
export const TAXI_SCARE_BEATS: readonly number[] = [taxiPassBeat(taxiPass("crossing"))];

/** 0–1: visceral shock flinch peaking sharply on every major haunt impact (drives camera jolt & driver flinch). */
export function taxiFlinch(t: number): number {
  let amount = 0;
  for (const beat of TAXI_SCARE_BEATS) {
    const s = t - beat - 0.04;
    if (s >= 0 && s < 2.6) amount = Math.max(amount, Math.min(1, s * 18) * Math.exp(-s * 2.0));
  }
  return amount;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * 0–1: vacuum-silence ducking BEFORE the crossing haunt impact!
 * Sucks rain, engine & wind down into an eerie dead-air vacuum right before she floats past.
 */
export function taxiVacuumDuck(t: number): number {
  const window = (start: number, peak: number, drop: number) => {
    if (t < start || t > drop) return 0;
    if (t < peak) return clamp01((t - start) / Math.max(0.05, peak - start));
    return clamp01(1 - (t - peak) / Math.max(0.02, drop - peak));
  };
  const cross = taxiPassBeat(taxiPass("crossing"));
  return window(cross - 1.25, cross - 0.14, cross - 0.01) * 0.78;
}

/**
 * 0–1: what the car's electrics give the twin headlamps, dash & radio.
 * They sputter and plunge into pitch darkness right before the crossing so only lightning reveals her!
 */
export function taxiElectrics(t: number): number {
  const cross = taxiPassBeat(taxiPass("crossing"));
  // They sag, all but catch, and die: no strobing.
  if (t > cross - 1.05 && t < cross - 0.03) {
    const s = t - cross + 1.05;
    return (1 - 0.85 * swell(s, 0, 0.12, 0.2, 0.32)) * (1 - easeBetween(0.38, 0.53, s));
  }
  // Brief blackout right after swerve; when lamps come back the road is dead empty.
  if (t > cross + 0.34 && t < cross + 0.6) return 0;
  return 1;
}

/** How thick the storm mist lies: swells eerily around the crossing and stupa clearing without turning into a white wall. */
export function taxiMistLevel(t: number): number {
  const hump = (centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));
  return 1 + 0.26 * hump(36.5, 4.2) + 0.12 * hump(45.0, 4.8);
}
