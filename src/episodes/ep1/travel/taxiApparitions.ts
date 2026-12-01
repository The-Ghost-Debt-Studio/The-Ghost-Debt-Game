import { TAXI_GROUND_DROP, taxiDistance, taxiRoadHeading, taxiRoadPoint } from "./taxiMotion";

export type TaxiPassKind = "crossing" | "overtake";

export interface TaxiPass {
  kind: TaxiPassKind;
  /** Ride seconds when the form is first there. */
  start: number;
  seconds: number;
  /** Progress (0–1) at the scare's beat: closest in the road, or its hands on Sora's glass. */
  beat: number;
}

/**
 * The white-dress woman of Sora's studio (white_ghost.glb, build-white-ghost.py) haunts the
 * storm drive. She never runs: she stands, or she is carried, perfectly still, a hand's
 * breadth off the ground, faster than anything living (December 2026, the user: "just let
 * it stay still and floating across the road very fast"). Nothing shows in the first 20 s,
 * and nothing as the car brakes for the village.
 * - Beat 1 (`crossing`): electrics die into silence, then lightning catches her GLIDING across
 *   the flooded ruts 8 m ahead of the bonnet, upright and motionless, facing the car, as the
 *   driver wrenches the wheel.
 * - Beat 2 (`mirror`): only her pale face in the rear-view mirror, behind Sora, while the
 *   driver warns her and after she says nobody is there; turn round and the seat is empty.
 * - Beat 3 (`overtake` + `window`): Sora is turned to her window (TAXI_SORA_TURN) as four
 *   strobes catch the woman carried out of the dark jungle straight at the glass, then after a
 *   pitch-black lull her face bent to the pane.
 */
export const TAXI_PASSES: readonly TaxiPass[] = [
  { kind: "crossing", start: 37.25, seconds: 0.95, beat: 0.53 / 0.95 },
  { kind: "overtake", start: 57.3, seconds: 0.66, beat: 0.58 / 0.66 },
];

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
  kind: "crossing" | "overtake" | "window";
  /** Route-frame position (the frame the roadside is authored in) and facing. */
  x: number;
  z: number;
  /** Height of its feet: raised when she floats, lowered when she stoops to the glass. */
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

/**
 * Beat 3b: after the side-window slap, electrics die into pitch darkness — then the next
 * lightning stroke shows her face bent to Sora's glass.
 */
export const TAXI_WINDOW = { start: 60.16, beat: 60.56, end: 60.96, lateral: 1.18 } as const;

/**
 * Sora is turned to her window for Beat 3 (December 2026, the user: "automatically turn
 * around Sora to see the ghost"): her head comes round just before the first strobe, stays
 * on the woman through the slap and the face at the glass, then goes back to the road.
 */
export const TAXI_SORA_TURN = { from: 56.75, to: 61.35, back: 62.4 } as const;

/** Beat 3a: a 0.58 s four-flicker strobe, her carried out of the dark jungle onto Sora's glass. */
const GLIMPSES = [
  { at: 57.3, lateral: 7.4, ahead: 8.6 },
  { at: 57.49, lateral: 4.7, ahead: 4.1 },
  { at: 57.68, lateral: 2.5, ahead: 1.4 },
  { at: 57.88, lateral: 1.18, ahead: 0.12 },
] as const;

/** Half the width of one lightning flicker strobe, in seconds (tighter & faster!). */
const FLICKER = 0.062;

/** Lightning, 0–1, from the ride clock: dramatic storm strokes & rapid haunt strobes. */
export function taxiLightning(t: number): number {
  const pulse = (at: number, peak: number, sharp: number) => peak - Math.abs(t - at) * sharp;
  return Math.max(
    0,
    // Early distant monsoon storm flashes across the flooded paddies
    pulse(9.2, 0.55, 5),
    pulse(13.4, 0.78, 4.2),
    // A nearer stroke over the first of the forest
    pulse(22.3, 0.62, 6),
    // Subtle distant jungle sheet-lightning during micro-dread radio surge (~30.4 s)
    pulse(30.4, 0.36, 5.2),
    // Beat 1: blinding strike on her, carried across the road
    pulse(taxiPassBeat(taxiPass("crossing")), 1, 3.6),
    // Two strokes over the old wat's stupa garden in the forest on Sora's side
    pulse(TAXI_GARDEN_FLASHES[0], 0.78, 4.2),
    pulse(TAXI_GARDEN_FLASHES[1], 0.6, 5.0),
    // Storm precursor before the jungle ambush
    pulse(55.6, 0.9, 4.4),
    // Beat 3a: rapid four-flicker strobe chase out of the jungle
    ...GLIMPSES.map((g, i) => {
      const peak = i === GLIMPSES.length - 1 ? 1 : 0.76;
      return pulse(g.at, peak, peak / FLICKER);
    }),
    // Beat 3b: blinding eye-level glass press, then a second flicker showing an empty window
    pulse(TAXI_WINDOW.beat, 1, 5.0),
    pulse(TAXI_WINDOW.beat + 0.52, 0.82, 7.2),
  );
}

/** Ride seconds of the two lightning strokes that show the stupa garden in the forest. */
export const TAXI_GARDEN_FLASHES = [42.35, 44.05] as const;

/** Where she is at ride time `t`, and how she holds herself; null when nowhere near. */
export function taxiSpiritAt(t: number): SpiritPose | null {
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

  // Beat 3a: four strobes, each nearer, carried out of the trees straight at Sora's glass.
  const overtake = taxiPass("overtake");
  if (t >= overtake.start - FLICKER && t <= overtake.start + overtake.seconds) {
    let i = GLIMPSES.findIndex((g) => g.at + FLICKER >= t);
    if (i < 0) i = GLIMPSES.length - 1;
    const g = GLIMPSES[i];
    const along = taxiDistance(g.at) + g.ahead;
    const at = taxiRoadPoint(g.lateral, along);
    const last = i === GLIMPSES.length - 1;
    return {
      kind: "overtake",
      x: at.x,
      z: at.z,
      y: (last ? -0.1 : SPIRIT_FLOAT - 0.08) + TAXI_GROUND_DROP,
      heading: taxiRoadHeading(along) - Math.PI / 2 + (last ? 0 : 0.25),
      clip: "stand",
      clipTime: HELD,
      look: 1,
      visible: Math.abs(t - g.at) < FLICKER * 0.85,
      // At the glass she bends to it.
      hunch: last ? 0.42 : 0.06,
      neckRoll: last ? -0.36 : 0.2 * (i % 2 ? -1 : 1),
      alive: null,
    };
  }

  // Beat 3b: bent to Sora's rain-streaked glass, her face at the pane.
  if (t >= TAXI_WINDOW.start && t <= TAXI_WINDOW.end) {
    const along = taxiDistance(t) - 0.04;
    const at = taxiRoadPoint(TAXI_WINDOW.lateral, along);
    return {
      kind: "window",
      x: at.x,
      z: at.z,
      y: -0.3,
      heading: taxiRoadHeading(along) - Math.PI / 2,
      clip: "stand",
      clipTime: HELD,
      look: 1,
      visible: true,
      hunch: 0.62,
      neckRoll: -0.5,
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

/** 0–1: visceral shock flinch peaking sharply on every major haunt impact (drives camera jolt & driver flinch). */
export function taxiFlinch(t: number): number {
  let amount = 0;
  const beats = [
    taxiPassBeat(taxiPass("crossing")),
    taxiPassBeat(taxiPass("overtake")),
    TAXI_WINDOW.beat,
  ];
  for (const beat of beats) {
    const s = t - beat - 0.04;
    if (s >= 0 && s < 2.6) amount = Math.max(amount, Math.min(1, s * 18) * Math.exp(-s * 2.0));
  }
  return amount;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * 0–1: vacuum-silence ducking BEFORE major haunt impacts!
 * Sucks rain, engine & wind down into an eerie dead-air vacuum before the crossing and the
 * face at the glass, and a little as her face first comes into the mirror.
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
      TAXI_MIRROR.seated.from - 0.6,
      TAXI_MIRROR.seated.from + 0.3,
      TAXI_MIRROR.seated.from + 1.4,
    ) * 0.45,
    window(TAXI_WINDOW.beat - 1.15, TAXI_WINDOW.beat - 0.1, TAXI_WINDOW.beat - 0.01) * 0.86,
  );
}

/**
 * 0–1: what the car's electrics give the twin headlamps, dash & radio.
 * They sputter and plunge into pitch darkness right before key scares so only lightning reveals her!
 */
export function taxiElectrics(t: number): number {
  const stutter = (s: number) => (Math.sin(s * 67) * Math.sin(s * 27.3 + 1) > -0.15 ? 1 : 0.08);
  const cross = taxiPassBeat(taxiPass("crossing"));
  if (t > cross - 1.05 && t < cross - 0.03) return t < cross - 0.52 ? stutter(t) : 0;
  // Brief blackout right after swerve; when lamps come back the road is dead empty.
  if (t > cross + 0.34 && t < cross + 0.6) return 0;
  // Total blackout before the eye-level glass press.
  const face = TAXI_WINDOW.beat;
  if (t > face - 0.88 && t < face + 0.95) {
    if (t < face - 0.45) return stutter(t);
    if (t < face + 0.48) return 0;
    return stutter(t) * clamp01((t - face - 0.48) / 0.45 + 0.4);
  }
  return 1;
}

/** How thick the storm mist lies: swells eerily around every haunt without turning into a white wall. */
export function taxiMistLevel(t: number): number {
  const hump = (centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));
  return 1 + 0.26 * hump(36.5, 4.2) + 0.08 * hump(43.2, 2.2) + 0.22 * hump(59.4, 3.2);
}

/**
 * Beat 2: the back seat — only her pale face, in the rear-view mirror, behind Sora, while the
 * driver warns her and on after she says nobody is there. She is never in the cabin: turn
 * round and the seat is empty (December 2026, the user: "show only ghost white face in the
 * rear mirror", no leaning in).
 */
export const TAXI_MIRROR = { seated: { from: 46.0, to: 53.8 } } as const;

/** Shock-beat impact times (s) for synchronized post-FX scare kicks, FOV punches & cabin flash bounces. */
export const TAXI_SCARE_BEATS: readonly number[] = [
  taxiPassBeat(taxiPass("crossing")),
  taxiPassBeat(taxiPass("overtake")),
  TAXI_WINDOW.beat,
];

export interface MirrorRiderPose {
  /** Cabin-frame position (the cabin does not move with the route) and posture. */
  x: number;
  y: number;
  z: number;
  lean: number;
  /** 0–1 visibility coverage. */
  presence: number;
  /** -1 to 1: head turned towards Sora. */
  attention: number;
  /** 0–1: how far she bends forward over the seat back; her head laid over (radians). */
  hunch: number;
  neckRoll: number;
}

/** The face in the rear-view mirror at ride time `t`, or null. */
export function taxiMirrorRiderAt(t: number): MirrorRiderPose | null {
  const { seated } = TAXI_MIRROR;
  if (t < seated.from || t > seated.to) return null;
  // She comes slowly out of the dark of the back seat, and goes back into it.
  const presence = clamp01(Math.min((t - seated.from) / 0.9, (seated.to - t) / 0.6));
  return {
    x: 0.14,
    y: -0.49,
    z: -1.14,
    lean: 0.03,
    presence,
    attention: 0.75,
    hunch: 0.12,
    // Her head slowly lays over as she watches Sora in the glass.
    neckRoll: 0.12 + 0.3 * clamp01((t - seated.from - 2) / 4),
  };
}
