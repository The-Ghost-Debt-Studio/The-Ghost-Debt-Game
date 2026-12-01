import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * The haunting of Sora's studio (Episode 1 prologue), rebuilt on November 28, 2026 after
 * the user found the earlier twenty scares cartoonish: too many, every one behind
 * Sora's back, each with a sting, a gasp and a jolt. Now one night in five beats, real
 * sounds only, and things that are wrong more often than things that happen:
 *
 * 1. Ordinary life. Rain, frogs in the flooded street, a tokay gecko on the wall, dogs,
 *    the evening chanting from a wat. Nothing happens; the house is only a house.
 * 2. Wrongness. The street goes quiet, one sound at a time: the frogs stop together, the
 *    chanting thins out, the gecko breaks off in the middle of its call, a dog whines and
 *    is quiet. The picture by the balcony hangs crooked; later, from the back room, it
 *    is heard to fall. In the pencilled half of the drawing on the table a woman stands
 *    among the trees, a little nearer each time Sora looks.
 * 3. The bathroom. The tap is running. Behind the frosted glass of the closed door a
 *    woman stands quite still, lit by the bathroom's own bulb; under the door the strip
 *    of light is broken by her feet. She is gone when Sora comes near. Inside: the
 *    cistern's water still moving, long black hair on the dipper, and, behind Sora, wet
 *    bare footprints from the bathroom door to the bed.
 * 4. The bed and the altar. Something breathes under the bed and stops, as if it heard
 *    her, when she comes close. Once she has the satchel the altar's three candles bend
 *    and die one after another, as if someone walked past them; the incense burns down
 *    to its stubs; the Buddha print slips crooked on its nail. Then the electric light
 *    sags orange and dies all through the house, the oil flames burning on, and in the
 *    dark the telephone rings (Prologue.ts).
 * 5. After the call: once, in a flash of lightning through the airwell, a woman standing
 *    in the back room's doorway; in the next flash, no one. Then someone on the boards
 *    of the empty floor above walks when Sora walks and stops when she stops, as far as
 *    the stairs.
 *
 * Positions are Blender's (tools/areas/ep1_area_studio.py: x east, y north, z up);
 * `runtime` turns them into the game's (x = -x, y = z, z = -y).
 */
export type StudioScareId =
  | "silence"
  | "pictureTilt"
  | "picture"
  | "bathFaucet"
  | "bathKnock"
  | "hallKnock"
  | "bathFrosted"
  | "bathTank"
  | "footprints"
  | "bedBreath"
  | "bedFigure"
  | "altar"
  | "sighting"
  | "upstairs"
  | "gate"
  | "callSketch";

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
  // Bathroom starts closed: the running tap and the figure behind its glass draw Sora to it.
  haunt_bath_door: { openDeg: 132, closedDeg: 0, ajarDeg: 18, initialDeg: 0 },
  // West balcony French casement swings inward (+42° around east stile hinge = -42° in Blender Z)
  haunt_balcony_door: { openDeg: -42, closedDeg: 0, ajarDeg: -16, initialDeg: 0 },
};

/** True when a hinged door is swung wide enough to count as walkably open (ajar doors stay closed to E). */
export function isDoorWalkablyOpen(angleRad: number, openRad: number, closedRad: number): boolean {
  const span = Math.abs(openRad - closedRad);
  if (span < 1e-4) return false;
  return Math.abs(angleRad - closedRad) > span * 0.55;
}

export type StudioSpaceName = "studio" | "studioBack" | "bathroom";

export const studioScareFlag = (id: StudioScareId): string => `ep1.scare.studio.${id}`;
/** How far the woman in the drawing has come (0–3, StudioSketchFigure.ts). */
export const SKETCH_FLAG = "ep1.studio.sketch";

/** Where what fell came to rest (node name to position and rotation), for checkpoints. */
export const FALLEN_FLAG = "ep1.studio.fallen";

export const runtime = (x: number, y: number, z: number): Vector3 => new Vector3(-x, z, -y);

/** Blender (x, y) of a runtime point. */
const plan = (p: Vector3): [number, number] => [-p.x, -p.z];

/** The ceiling of every room on Sora's floor (Blender z; the boards of the floor above). */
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

// ------------------------------------------------------------------ beat 1–2: the street

/**
 * The street outside and the house around Sora. Seconds are of free time (StudioScares
 * counts only what Sora can move in). `calm` is the least time nothing happens at all;
 * then the street goes quiet once she has packed something or seen the back room, and
 * by `latest` whatever she has done. After that: the frogs stop together at once, the
 * chanting thins away over `chantFade`, the gecko breaks off mid-call at `gecko`, and a
 * dog whines and is quiet at `dogs`.
 */
export const STREET = {
  calm: 0,
  latest: 40,
  chantFade: 3.5,
  gecko: 0.8,
  dogs: 6.6,
  /** The tokay's third call is cut here (s into sfx_ep2_gecko_2): after "tok", before "kay". */
  geckoCut: 5.22,
};

/** Should the street go quiet now? */
export function silenceDue(time: number, packed: number, sawBackRoom: boolean): boolean {
  if (time < STREET.calm) return false;
  return time >= STREET.latest || packed > 0 || sawBackRoom;
}

// ------------------------------------------------------------------ beat 2: the picture

/**
 * The picture by the balcony doors. `after` s into the silence, while Sora is not
 * looking at it, it is found hanging crooked (`tilt`, degrees, about its nail). `fall` s
 * later, if she is far off in the back of the house (at least `heardFrom` m), it comes
 * off the nail. If she stays to watch, it slips and then falls in front of her.
 */
export const PICTURE = {
  after: 0,
  tilt: 9,
  fall: 0.8,
  heardFrom: 6.2,
  visibleSlip: 2.5,
  nearFall: 5,
};

export function pictureTiltDue(
  sinceSilence: number,
  eye: Vector3,
  forward: Vector3,
  picture: Vector3,
): boolean {
  if (sinceSilence < PICTURE.after) return false;
  return (
    sinceSilence >= PICTURE.visibleSlip ||
    !inFrontStudio(eye) ||
    angleTo(eye, forward, picture) >= 100
  );
}

export function pictureFallDue(sinceTilt: number, eye: Vector3, picture: Vector3): boolean {
  return (
    sinceTilt >= PICTURE.nearFall ||
    (sinceTilt >= PICTURE.fall && along(eye, picture) >= PICTURE.heardFrom)
  );
}

// ------------------------------------------------------------------ beat 2: the drawing

/**
 * How far the woman in the drawing may have come: 1 once the street is quiet, 2 once
 * the bathroom has shown her, 3 after the telephone call. She moves only while the
 * drawing is out of Sora's sight (`sketchUnseen`).
 */
export function sketchStage(silence: boolean, bathroom: boolean, called: boolean): number {
  if (called) return 3;
  if (bathroom) return 2;
  return silence ? 1 : 0;
}

export function sketchUnseen(eye: Vector3, forward: Vector3, sheet: Vector3): boolean {
  return inBackRoom(eye) || angleTo(eye, forward, sheet) > 80;
}

// ------------------------------------------------------------------ beat 3: the bathroom

/**
 * The woman behind the frosted glass of the closed bathroom door. She is put there,
 * `after` s into the silence, behind the closed bedroom door, or while Sora is in the back room looking away
 * (`away` degrees or more), so that she is simply there when Sora turns; she has been
 * seen once Sora faces the door (within `facing` degrees) from `near`–`far` m. Seen, she
 * goes (the bulb dips, and when it comes back she is gone, and the tap with her) once
 * Sora is within `leave` m, opens the door, looks away for `unwatched` s, or has
 * watched her for `stay` s. Until seen, she waits behind the glass.
 */
export const SILHOUETTE = {
  after: 0,
  away: 70,
  near: 1.6,
  far: 4.8,
  facing: 30,
  leave: 1.35,
  unwatched: 0.18,
  stay: 1.65,
};

export function silhouettePlaceDue(
  sinceSilence: number,
  eye: Vector3,
  forward: Vector3,
  door: Vector3,
  doorClosed: boolean,
  bedroomClosed: boolean,
): boolean {
  if (sinceSilence < SILHOUETTE.after || !doorClosed) return false;
  if (!inBackRoom(eye)) return bedroomClosed;
  if (inBathroom(eye)) return false;
  if (along(eye, door) < SILHOUETTE.near) return false;
  return angleTo(eye, forward, door) >= SILHOUETTE.away;
}

/** Measure the actual view ray. Looking at the floor below a figure is not seeing her. */
function inGaze(eye: Vector3, forward: Vector3, target: Vector3, degrees: number): boolean {
  const to = target.subtract(eye).normalize();
  return Vector3.Dot(forward, to) >= forward.length() * Math.cos((degrees * Math.PI) / 180);
}

export function silhouetteSeen(eye: Vector3, forward: Vector3, door: Vector3): boolean {
  if (!inBackRoom(eye) || inBathroom(eye)) return false;
  const d = along(eye, door);
  if (d < SILHOUETTE.near * 0.6 || d > SILHOUETTE.far) return false;
  return inGaze(eye, forward, new Vector3(door.x, 1.5, door.z), SILHOUETTE.facing);
}

/** Looking at the cistern from close by in the bathroom: its water is still moving. */
export function bathTankDue(eye: Vector3, forward: Vector3, tank: Vector3): boolean {
  if (!inBathroom(eye)) return false;
  if (along(eye, tank) > 2.35) return false;
  return angleTo(eye, forward, tank) <= 45;
}

/**
 * Wet bare footprints from the bathroom door to the west side of the bed, where they
 * stop: [Blender x, y, which foot (-1 left, 1 right)]. Each points to the next; the last
 * two are a pair side by side, turned to face the bed (east).
 */
export const FOOTPRINTS: readonly (readonly [number, number, -1 | 1])[] = [
  [2.36, 13.9, -1],
  [2.6, 13.64, 1],
  [2.72, 13.36, -1],
  [2.96, 13.12, 1],
  [3.06, 12.86, -1],
  [3.27, 12.72, 1],
  [3.27, 12.9, -1],
];

/** Seconds of heel contact along the trail. The stride quickens, then checks beside the bed. */
export const FOOTFALL_TIMES = [0, 0.37, 0.66, 0.94, 1.19, 1.46, 1.88] as const;

/** Heading of footprint `i` (Blender, radians from +x): towards the next, the pair east. */
export function footprintHeading(i: number): number {
  const n = FOOTPRINTS.length;
  if (i >= n - 2) return 0;
  const [x0, y0] = FOOTPRINTS[i];
  const [x1, y1] = FOOTPRINTS[i + 1];
  return Math.atan2(y1 - y0, x1 - x0);
}

/** Where the footprints lead (the bed's west side), in runtime coordinates. */
export const footprintsEnd = (): Vector3 => runtime(3.2, 12.76, 0);

/**
 * The footprints are there when Sora, inside the bathroom after the silence, has her
 * back to its doorway: they are laid behind her, and she finds them when she turns.
 */
export function footprintsDue(eye: Vector3, forward: Vector3, doorway: Vector3): boolean {
  return inBathroom(eye) && angleTo(eye, forward, doorway) >= 110;
}

/** Seconds after they are laid that the footprints start to dry, and how long it takes. */
export const DRYING = { after: 120, takes: 90 };

/** How wet each footprint still is (0–1), `seconds` after they were laid; older first. */
export function footprintWetness(seconds: number, index: number, count: number): number {
  const start = DRYING.after + (index / Math.max(1, count - 1)) * DRYING.takes * 0.4;
  const t = (seconds - start) / (DRYING.takes * 0.6);
  return Math.max(0, Math.min(1, 1 - t));
}

// ------------------------------------------------------------------ beat 4: the bed and altar

/** Under the bed, at the head end (the mattress is y 12.02..13.88, x 3.42..4.28). */
export const UNDER_BED = { x: 3.85, y: 12.9, z: 0.18 };

/**
 * Breathing under the bed: it starts when Sora comes within `hear` m of it, after the
 * silence (`after` s in) or once the footprints are down, and stops dead, mid-breath,
 * when she comes within `noticed` m, or takes the satchel.
 */
export const BED = { hear: 2.65, noticed: 1.15, after: 0 };

export function bedBreathDue(
  eye: Vector3,
  sinceSilence: number,
  footprints: boolean,
  omen: boolean,
): boolean {
  if (omen || !inBackRoom(eye) || inBathroom(eye)) return false;
  if (sinceSilence < BED.after && !footprints) return false;
  const d = along(eye, runtime(UNDER_BED.x, UNDER_BED.y, 0));
  return d <= BED.hear && d > BED.noticed;
}

/**
 * The bed in the lightning (beat 4, after the omen, the house dark). Sora in the back
 * room, `near`..`far` m from the bed and facing it (within `facing` degrees), at least
 * `after` s after the brownout began: one flash shows the bed as it was; in the dark the
 * frame creaks as if someone lay down; the next flash shows no one, but the sheet pressed
 * in the shape of a body, and damp.
 */
export const BED_FIGURE = { near: 1.3, far: 5.4, facing: 48, after: 0.5 };
/** The mattress (Blender): x 3.42..4.28, y 12.02..13.88, its top 0.56 m up; the pillow 0.66. */
export const MATTRESS = { x0: 3.42, x1: 4.28, y0: 12.02, y1: 13.88, top: 0.56, pillow: 0.66 };

export function bedFigureDue(sinceBrownout: number, eye: Vector3, forward: Vector3): boolean {
  if (sinceBrownout < BED_FIGURE.after || !inBackRoom(eye) || inBathroom(eye)) return false;
  const bed = runtime((MATTRESS.x0 + MATTRESS.x1) / 2, 12.95, MATTRESS.top);
  const d = along(eye, bed);
  if (d < BED_FIGURE.near || d > BED_FIGURE.far) return false;
  return angleTo(eye, forward, bed) <= BED_FIGURE.facing;
}

/**
 * The altar's omen and the brownout. Once Sora has held the satchel `settle` s: in the
 * back room, as soon as the altar is in her view (within `inView` degrees), or after
 * `patience` s; out of it, after `offstage` s, unseen, so the telephone always rings.
 */
export const ALTAR = { settle: 0.2, inView: 55, patience: 1.2, offstage: 2.5 };

export function altarDue(holding: number, inside: boolean, away: number): boolean {
  if (holding < ALTAR.settle) return false;
  if (!inside) return holding >= ALTAR.offstage;
  return away <= ALTAR.inView || holding >= ALTAR.patience;
}

/**
 * The omen, in seconds from its start: a draught runs along the altar shelf from west
 * to east (as if someone walked past it), each candle bending and dying in turn; the
 * incense burns down to stubs over `incense`; the print slips crooked (`printTilt`,
 * degrees); then the brownout (`BROWNOUT`) starts, and once it is over the telephone
 * may ring (`done`).
 */
export const OMEN = {
  candles: [0.05, 0.17, 0.32],
  incense: [0.06, 0.8] as const,
  print: 0.5,
  printTilt: 9,
  brownout: 0.75,
  done: 0.75 + 1.65,
};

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
    // A failing supply flutters, more as it falls.
    const flutter = 0.06 * (1 - base) * Math.sin(t * 47) * Math.sin(t * 13 + 1.1);
    return Math.max(0, Math.min(1, base + flutter));
  }
  return 0;
}

/**
 * After the call the supply comes back weak: ramping up over `rise` s with two catches,
 * to `level`, from then on wavering and now and then dipping.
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

// ------------------------------------------------------------------ beat 5: after the call

/** The back room's doorway from the airwell walkway, where she is seen. */
export const DOORWAY = { x: 0.6, y: 9.5 };

/**
 * The sighting: `after` s after the call, Sora out in the walkway or the front studio
 * (Blender y `from`..`to`), at least `distance` m off, looking down the walkway to the
 * back room's doorway (within `facing` degrees).
 */
export const SIGHTING = { after: 0.4, from: 2.0, to: 8.4, distance: 2.6, facing: 32 };

export function sightingDue(sinceCall: number, eye: Vector3, forward: Vector3): boolean {
  if (sinceCall < SIGHTING.after || inBackRoom(eye)) return false;
  const [, y] = plan(eye);
  if (y < SIGHTING.from || y > SIGHTING.to) return false;
  const door = runtime(DOORWAY.x, DOORWAY.y, 1.5);
  if (along(eye, door) < SIGHTING.distance) return false;
  return inGaze(eye, forward, door, SIGHTING.facing);
}

/**
 * Someone on the floor above, keeping pace with Sora from just behind her: each of her
 * steps answered `delay` s later, `behind` m back; when she stops, one more step, then
 * nothing; standing still `stillCreak` s, a board creaks right over her. From the
 * sighting (or `fallback` s after the call), until she is within `gate` m of the stairs.
 */
export const UPSTAIRS = { delay: 0.23, behind: 1.3, stillCreak: 2.7, fallback: 4, gate: 2.3 };

/** Where the step above lands: over the floor `behind` m back along her heading. */
export function stepAbove(feet: Vector3, forward: Vector3): Vector3 {
  const flat = Math.hypot(forward.x, forward.z) || 1;
  return new Vector3(
    feet.x - (forward.x / flat) * UPSTAIRS.behind,
    CEILING + 0.12,
    feet.z - (forward.z / flat) * UPSTAIRS.behind,
  );
}

// ------------------------------------------------------------------ saves

/** Poses of what fell, as stored in FALLEN_FLAG (millimetres and four decimals). */
export function encodePoses(poses: Record<string, readonly number[]>): string {
  const out: Record<string, number[]> = {};
  for (const [name, values] of Object.entries(poses))
    out[name] = values.map((v, i) =>
      i < 3 ? Math.round(v * 1000) / 1000 : Math.round(v * 1e4) / 1e4,
    );
  return JSON.stringify(out);
}

export function decodePoses(text: unknown): Record<string, number[]> {
  if (typeof text !== "string" || !text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number[]> = {};
    for (const [name, values] of Object.entries(parsed as Record<string, unknown>))
      if (
        Array.isArray(values) &&
        values.length === 7 &&
        values.every((v) => typeof v === "number")
      )
        out[name] = values;
    return out;
  } catch {
    return {};
  }
}
