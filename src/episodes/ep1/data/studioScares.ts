import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Action-synced studio haunting definitions (Episode 1 prologue).
 *
 * Two focused haunts in Sora's studio (never idle timers):
 * - `lampFlare`: lighting the hurricane lamp (F) -> very fast white-dress ghost directly
 *   ahead in the sudden flare, snapping gone instantaneously.
 * - `bathKnock`: haunted hollow wooden knocking on the closed bathroom door as Sora
 *   approaches it from the back bedroom, before she opens the door and steps inside.
 *
 * Positions are Blender's (tools/areas/ep1_area_studio.py: x east, y north, z up);
 * `runtime` turns them into the game's (x = -x, y = z, z = -y).
 */
export type StudioScareId = "lampFlare" | "bathKnock";

export type StudioDoorId =
  "haunt_partition_door" | "haunt_bedroom_door" | "haunt_bath_door" | "haunt_balcony_door";

export interface StudioDoorConfig {
  openDeg: number;
  closedDeg: number;
  ajarDeg: number;
  initialDeg: number;
}

export const STUDIO_DOORS: Record<StudioDoorId, StudioDoorConfig> = {
  haunt_partition_door: { openDeg: 88, closedDeg: 0, ajarDeg: 16, initialDeg: 88 },
  // Bedroom starts closed & solid so Sora must press E to open it before entering the back room.
  haunt_bedroom_door: { openDeg: 88, closedDeg: 0, ajarDeg: 14, initialDeg: 0 },
  // Bathroom starts closed: opening it triggers the bathroom apparition.
  haunt_bath_door: { openDeg: 132, closedDeg: 0, ajarDeg: 18, initialDeg: 0 },
  // West balcony French casement swings inward (+42° around east stile hinge = -42° in Blender Z)
  haunt_balcony_door: { openDeg: -42, closedDeg: 0, ajarDeg: -16, initialDeg: 0 },
};

/** True when a hinged door is swung wide enough to count as walkably open. */
export function isDoorWalkablyOpen(angleRad: number, openRad: number, closedRad: number): boolean {
  const span = Math.abs(openRad - closedRad);
  if (span < 1e-4) return false;
  return Math.abs(angleRad - closedRad) > span * 0.55;
}

export type StudioSpaceName = "studio" | "studioBack" | "bathroom";

export const studioScareFlag = (id: StudioScareId): string => `ep1.scare.studio.${id}`;

export const runtime = (x: number, y: number, z: number): Vector3 => new Vector3(-x, z, -y);

/** Blender (x, y) of a runtime point. */
const plan = (p: Vector3): [number, number] => [-p.x, -p.z];

/** The ceiling of every room on Sora's floor (Blender z). */
export const CEILING = 3.4;
/** The front studio, between the facade (y 0) and the partition (y 6). */
export const FRONT = { y0: 0, y1: 6.0 };
/** The back room begins past the airwell's back wall. */
export const BACK_ROOM_Y = 9.27;
/** The rear bathroom annex behind the back bedroom (doorway at y 14.0..14.15). */
export const BATHROOM = {
  y0: 14.08,
  y1: 16.75,
  x0: 0,
  x1: 3.35,
  doorOpenDeg: 132,
  doorAjarDeg: 40,
} as const;

/** Degrees between where Sora looks (along the floor) and the direction to `target`. */
export function angleTo(eye: Vector3, forward: Vector3, target: Vector3): number {
  const look = new Vector3(forward.x, 0, forward.z);
  const to = new Vector3(target.x - eye.x, 0, target.z - eye.z);
  if (look.lengthSquared() < 1e-8 || to.lengthSquared() < 1e-8) return 0;
  const cos = Vector3.Dot(look.normalize(), to.normalize());
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** Metres between two points along the floor. */
export function along(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Is Sora in the front studio? */
export function inFrontStudio(eye: Vector3): boolean {
  const [, y] = plan(eye);
  return y > FRONT.y0 && y < FRONT.y1;
}

/** Is Sora in the back room (or the bathroom behind it)? */
export function inBackRoom(eye: Vector3): boolean {
  return plan(eye)[1] > BACK_ROOM_Y;
}

/** Is Sora inside the rear tiled bathroom annex? */
export function inBathroom(eye: Vector3): boolean {
  const [x, y] = plan(eye);
  return y >= BATHROOM.y0 && x >= BATHROOM.x0 - 0.1 && x <= BATHROOM.x1 + 0.1;
}

/** Acoustic zone for Sora's current position in the shophouse studio. */
export function studioSpaceAt(eye: Vector3): StudioSpaceName {
  if (inBathroom(eye)) return "bathroom";
  if (plan(eye)[1] >= 9.0) return "studioBack";
  return "studio";
}

// ------------------------------------------------------------------ haunt anchors & rules

/** How long the `lampFlare` apparition is there (s): razor-sharp flash, gone before you can study her. */
export const HAUNT_TIMING = {
  /** Reveal + broken-neck lunge window before the blackout cut (s). */
  apparitionHold: 0.48,
  /** Pitch-dark blackout cut that takes her away (s). */
  apparitionCut: 0.16,
  /** Floor distance (m) from the closed bathroom door at which knocking begins before entry. */
  bathKnockRadius: 2.75,
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Clamps a Blender (x, y) point inside the open floor area of Sora's current studio room. */
function clampToCurrentRoom(bx: number, by: number, ref: Vector3): [number, number] {
  if (inBathroom(ref)) return [clamp(bx, 0.95, 2.75), clamp(by, 14.45, 16.05)];
  if (inBackRoom(ref)) return [clamp(bx, 0.9, 3.05), clamp(by, 9.75, 13.55)];
  if (inFrontStudio(ref)) return [clamp(bx, 0.65, 3.9), clamp(by, 1.05, 5.55)];
  // Airwell walkway between front studio and back room.
  return [clamp(bx, 0.65, 2.45), clamp(by, 6.25, 8.95)];
}

/**
 * Computes a clear, wall-safe floor spot `distance` metres in front of Sora along her
 * horizontal gaze, clamped inside her current room so the white-dress ghost never clips.
 */
export function apparitionInFront(eye: Vector3, forward: Vector3, distance: number): Vector3 {
  const flat = new Vector3(forward.x, 0, forward.z);
  if (flat.lengthSquared() < 1e-6) flat.set(0, 0, -1);
  else flat.normalize();
  const target = new Vector3(eye.x + flat.x * distance, 0, eye.z + flat.z * distance);
  const [bx, by] = plan(target);
  const [cx, cy] = clampToCurrentRoom(bx, by, eye);
  return runtime(cx, cy, 0);
}

// ------------------------------------------------------------------ mains & tungsten curves

/**
 * The house's electric light during the brownout, `t` s in (1 full, 0 out): the bulbs
 * sag and redden, catch, sag again and die, flickering as a failing supply does. The oil
 * lamps and candles are not on the mains and burn on.
 */
export const BROWNOUT = {
  /** [s, level] corners; a flutter rides on the slopes between them. */
  curve: [
    [0, 1],
    [0.12, 0.4],
    [0.25, 0.56],
    [0.85, 0.39],
    [1.08, 0.32],
    [1.18, 0.11],
    [1.3, 0],
  ] as const satisfies readonly (readonly [number, number])[],
  /** Seconds until it is over. */
  length: 1.3,
};

export function brownoutAt(t: number): number {
  const curve = BROWNOUT.curve;
  if (t <= 0) return 1;
  if (t >= BROWNOUT.length) return 0;
  for (let i = 1; i < curve.length; i++) {
    const [t1, v1] = curve[i];
    if (t > t1) continue;
    const [t0, v0] = curve[i - 1];
    const k = (t - t0) / (t1 - t0);
    const base = v0 + (v1 - v0) * k;
    const flutter = 0.06 * (1 - base) * Math.sin(t * 47) * Math.sin(t * 13 + 1.1);
    return Math.max(0, Math.min(1, base + flutter));
  }
  return 0;
}

/**
 * After the call the supply comes back weak: ramping up over `rise` s with two catches,
 * to `level`, from then on wavering.
 */
export const MAINS_RETURN = { rise: 1.6, level: 0.52 };

export function mainsReturnAt(t: number): number {
  if (t <= 0) return 0;
  if (t < 0.35) return 0.3 * (t / 0.35);
  if (t < 0.48) return 0.04;
  if (t < 0.9) return 0.2 + 0.25 * ((t - 0.48) / 0.42);
  if (t < 1.02) return 0.1;
  if (t < MAINS_RETURN.rise) return 0.3 + (MAINS_RETURN.level - 0.3) * ((t - 1.02) / 0.58);
  return MAINS_RETURN.level;
}

/** How red a tungsten bulb burns at `level` of its voltage: its colour [r, g, b]. */
export function tungstenAt(level: number): [number, number, number] {
  const l = Math.max(0, Math.min(1, level));
  return [1, 0.5 + 0.5 * Math.sqrt(l), 0.22 + 0.78 * l];
}
