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
 * - Beat 2 (`mirror`): a big static staring face filling the rear-view mirror for 1.25 s right
 *   after the driver's stupa warning, then immediately gone before Sora reacts; turn round and
 *   the seat is empty.
 */
export const TAXI_PASSES: readonly TaxiPass[] = [
  { kind: "crossing", start: 37.25, seconds: 0.95, beat: 0.53 / 0.95 },
];

/**
 * Single motionless roadside sighting on Sora's right verge (strictly after 20 s):
 * standing right beside the road edge while the driver warns "Nobody waits by these trees
 * in this weather. Not anyone living." (29.4–34.4 s), caught clearly by headlamps & 30.4 s lightning.
 */
export const TAXI_STANDERS = [
  { from: 28.4, level: 32.0, until: 32.5, lateral: 3.15, neckRoll: -0.2 },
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
  /** 0–1: how far she is bent forward from the waist and neck. */
  hunch: number;
  /** Her head laid over to one side (radians). */
  neckRoll: number;
  /** Seconds for her breathing and sway, or null: held dead still. */
  alive: number | null;
}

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

/** Where she is at ride time `t`, and how she holds herself; null when nowhere near. */
export function taxiSpiritAt(t: number): SpiritPose | null {
  // Beat 0: standing dead-still in her white dress right beside the road on Sora's right verge,
  // turning her pale head to follow the car as the driver warns that nobody living waits here.
  for (const stander of TAXI_STANDERS) {
    if (t >= stander.from && t <= stander.until) {
      const along = taxiDistance(stander.level);
      const at = taxiRoadPoint(stander.lateral, along);
      return {
        kind: "stander",
        x: at.x,
        z: at.z,
        y: TAXI_GROUND_DROP + 0.04,
        // Faces obliquely toward the road & oncoming headlamps so her white dress & face catch the beam.
        heading: taxiRoadHeading(along) - Math.PI * 0.72,
        clip: "stand",
        clipTime: HELD,
        look: 1,
        visible: true,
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

/**
 * Beat 2: the rear-view mirror — our 3D ghost model's pale staring face fills the mirror glass
 * for exactly 1.0 s in pure silence right after the Driver's stupa warning clears (47.75 s) and
 * snaps gone 50 ms before Sora's startled reaction & audio at 48.85 s ("Someone was in the
 * mirror… wait, there's nobody behind us."). Turn round and the seat is empty.
 */
export const TAXI_MIRROR = { seated: { from: 47.8, to: 48.8 } } as const;

/** Shock-beat impact times (s) for synchronized post-FX scare kicks, FOV punches & cabin flash bounces. */
export const TAXI_SCARE_BEATS: readonly number[] = [
  taxiPassBeat(taxiPass("crossing")),
  TAXI_MIRROR.seated.from,
];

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
 * 0–1: vacuum-silence ducking BEFORE major haunt impacts!
 * Sucks rain, engine & wind down into an eerie dead-air vacuum before the crossing
 * and briefly as her face snaps into the rear-view mirror.
 */
export function taxiVacuumDuck(t: number): number {
  const window = (start: number, peak: number, drop: number) => {
    if (t < start || t > drop) return 0;
    if (t < peak) return clamp01((t - start) / Math.max(0.05, peak - start));
    return clamp01(1 - (t - peak) / Math.max(0.02, drop - peak));
  };
  const cross = taxiPassBeat(taxiPass("crossing"));
  return Math.max(
    window(cross - 1.25, cross - 0.14, cross - 0.01) * 0.78,
    window(
      TAXI_MIRROR.seated.from - 0.55,
      TAXI_MIRROR.seated.from + 0.12,
      TAXI_MIRROR.seated.to + 0.25,
    ) * 0.52,
  );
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

export interface MirrorRiderPose {
  /** Cabin-frame position (the cabin does not move with the route) and frozen posture. */
  x: number;
  y: number;
  z: number;
  lean: number;
  /** 0–1 visibility coverage (instant 1 while shown, null otherwise). */
  presence: number;
  /** -1 to 1: head turned towards the rear-view mirror. */
  attention: number;
  /** 0–1: forward bend; 0 for a straight staring face. */
  hunch: number;
  /** Static head tilt (radians). */
  neckRoll: number;
}

/**
 * The big static ghost face in the rear-view mirror at ride time `t`, or null.
 * Snaps in at full presence with zero motion for 1.0 s, then vanishes immediately.
 */
export function taxiMirrorRiderAt(t: number): MirrorRiderPose | null {
  const { seated } = TAXI_MIRROR;
  if (t < seated.from || t > seated.to) return null;
  // Placed dead-center along the rear-view mirror camera's sightline (mirrorEye at (0, 1.102, 0.378)
  // looking toward (0.05, 0.89, -1.15) -> y ≈ 1.02 at z = -0.24) so our 3D ghost model's full face
  // fills the mirror cleanly for 1.0 s then disappears immediately before Sora's line.
  return {
    x: 0.04,
    y: -0.35,
    z: -0.24,
    lean: 0,
    presence: 1,
    attention: 1,
    hunch: 0,
    neckRoll: 0.04,
  };
}
