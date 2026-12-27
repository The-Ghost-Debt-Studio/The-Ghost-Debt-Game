import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Episode 1's village haunting, rebuilt as one long night that slowly goes wrong (the user,
 * Nov 29, 2026: the old ten rush-and-blackout scares felt "like a cartoon" and never
 * surprised; they chose "Build all six"). Everything here is pure: where each beat happens,
 * when it is due, and how long it takes. The rules, as in the studio:
 * - the ordinary first, then what is wrong; one ghost, the Preay, seen rarely, far, and
 *   doing what a woman of the house would do; never spawned at Sora, never rushing her;
 * - nothing resets: a shop that closed stays closed, a sound that stopped stays stopped;
 * - long quiet between events, and at most one true jump scare in the episode (Act III).
 *
 * Babylon space, metres (x = -Blender x, y = Blender z, z = -Blender y).
 */

export type VillageHauntId =
  | "road"
  | "shopSteps"
  | "barberShadow"
  | "tailorShadow"
  | "shopLamps"
  | "well"
  | "hut"
  | "walkway"
  | "housePass"
  | "houseDoorway"
  | "houseFlash"
  | "doorKnock"
  | "wardrobeKnock"
  | "photoDrop"
  | "bowlClatter"
  | "overheadSteps"
  | "thread"
  | "monks"
  | "cloth"
  | "speakers"
  | "lateCall"
  | "portraitSkew"
  | "shedDoor";

/** Saved with the other flags: a beat that has happened stays had. */
export const hauntFlag = (id: VillageHauntId): string => `ep1.haunt.${id}`;

/**
 * Pacing (seconds). A sighting waits `sighting` after the last one; small environmental
 * details wait `detail`; indoor main-house scares use a responsive cadence so exploring
 * upstairs delivers real haunted tension without long dead stretches.
 */
export const PACE = {
  opening: 25,
  sighting: 75,
  detail: 38,
  indoorScare: 22,
  indoorDetail: 18,
  /** Nothing at all for this long after anything has ended: each is over before the next. */
  breath: 8,
  /** Sora has had her eyes on the world, not on a book or a clue, for this long. */
  free: 1.2,
} as const;

export interface MistakeEscalation {
  /** Clamped ritual mistake tier (0..3). */
  readonly level: number;
  /** Cooldown multiplier tightening haunt intervals as the night angers (1.0 -> 0.62). */
  readonly paceScale: number;
  /** Subtle baseline kerosene flame cold flutter inside the compound/house (0..0.24). */
  readonly ambientChill: number;
  /** Seconds between distant restless timber creaks in empty rooms (Infinity at 0 mistakes). */
  readonly creakInterval: number;
}

/**
 * Pure ritual-mistake escalation curve (`ep1.haunt.mistakes`): wrong ward offerings, a snapped
 * red cord, or a cursed hour on the hall clock genuinely darken the rest of Episode 1's night.
 */
export function mistakeEscalation(mistakes: number): MistakeEscalation {
  const level = Math.max(0, Math.min(3, Math.floor(Number.isFinite(mistakes) ? mistakes : 0)));
  const paceScale = ([1, 0.85, 0.72, 0.62] as const)[level];
  const ambientChill = ([0, 0.08, 0.16, 0.24] as const)[level];
  const creakInterval = ([Infinity, 48, 34, 24] as const)[level];
  return { level, paceScale, ambientChill, creakInterval };
}

export interface IndoorPacingInput {
  readonly houseTime: number;
  readonly callComplete: boolean;
  readonly vigilStarted: boolean;
  readonly act2Started: boolean;
  readonly mistakes: number;
}

/**
 * Paces Episode 1's three direct indoor Preay scares across Act I -> Act II -> Act III so Act I
 * leans on unseen poltergeist dread instead of front-loading every jump scare on the first visit:
 * - `housePass`: peripheral fast streak after Sora has spent a moment upstairs (faster if mistakes >= 1).
 * - `houseDoorway`: corridor-end bowed figure once the night's vigil/call has begun or mistakes >= 1.
 * - `houseFlash`: face-to-face close-up lunge reserved for Act II, deep vigil upstairs, or mistakes >= 2.
 */
export function indoorScareAllowed(
  kind: "housePass" | "houseDoorway" | "houseFlash",
  input: IndoorPacingInput,
): boolean {
  const { houseTime, callComplete, vigilStarted, act2Started, mistakes } = input;
  if (kind === "housePass") {
    return houseTime >= (mistakes >= 1 ? 5 : 12);
  }
  if (kind === "houseDoorway") {
    return houseTime >= 10 && (act2Started || callComplete || vigilStarted || mistakes >= 1);
  }
  return act2Started || mistakes >= 2 || (vigilStarted && houseTime >= 35);
}

/** The house's floor; the funeral's ground under its front block. */
export const HOUSE_FLOOR = 2.5;

/** Off-angle house timber spots for rare spatial creaks when `ep1.haunt.mistakes > 0`. */
export const RESTLESS_HOUSE_CREAKS: readonly Vector3[] = [
  new Vector3(-1.8, HOUSE_FLOOR + 0.1, -15.4),
  new Vector3(0.2, HOUSE_FLOOR + 0.1, -28.6),
  new Vector3(3.8, HOUSE_FLOOR + 0.1, -18.2),
  new Vector3(-1.2, HOUSE_FLOOR + 2.6, -17.4),
];

interface Flat {
  x: number;
  z: number;
}

/** How squarely `forward` points from `from` to `to`, on the ground (-1..1). */
export function facing(forward: Flat, from: Flat, to: Flat): number {
  const dx = to.x - from.x,
    dz = to.z - from.z;
  const d = Math.hypot(dx, dz),
    f = Math.hypot(forward.x, forward.z);
  if (d < 1e-4 || f < 1e-4) return 1;
  return (dx * forward.x + dz * forward.z) / (d * f);
}

export const flatDistance = (a: Flat, b: Flat): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Sora is on the ground (not the house's floor or a ladder). */
export const onGround = (feet: { y: number }): boolean => feet.y < 1.3;

// ------------------------------------------------------------------ 1. the road
/**
 * The roadside shops (tools/areas/village_road.py; openShopInteriors.ts): every shop stands
 * open and lit to the rain with nobody inside, everything left mid-task — a steaming noodle
 * pot, a cigarette burning down in its tin ashtray, and a cooling motorbike engine ticking.
 */
/** The noodle stall left mid-meal: the pot on its stove, the ashtray at the far corner beside the bottles. */
export const NOODLE = {
  pot: new Vector3(1.196, 1.204, 58.576),
  ashtray: new Vector3(-2.62, 1.456, 57.38),
} as const;
/** The moto shop's bench: an engine on it, just run and stopped, ticking as it cools. */
export const MOTO_ENGINE = new Vector3(12.6, 1.0, 61.0);
/** The funeral's loudspeakers, four horns up their pole in the yard (funeral_under.SPEAKER_POLE). */
export const SPEAKERS = new Vector3(-4.24, 8.3, -3.62);

// ------------------------------------------------------------------ 4. her chores
/** The brick well inside the south gate (village_well.py), its stool and bowl. */
export const WELL = new Vector3(-9.5, 0, 33.0);
export const WELL_STOOL = new Vector3(-8.6, 0.3, 33.9);
/** Where the bath water runs off: on the apron, by the stool, downhill of the curb. */
export const WELL_WET = new Vector3(-8.55, 0, 34.25);

/** Heard first: Sora within 11-26 m of the well, the farmstead's gate behind her or open. */
export function wellHeardDue(feet: { x: number; y: number; z: number }): boolean {
  const d = flatDistance(feet, WELL);
  return onGround(feet) && d > 11 && d < 26;
}

/** The servants' hut's ladder (farmstead.servants_hut): she stands at its foot, facing it. */
export const HUT_SPOT = new Vector3(39.55, 0, -34.45);

/** Coming up the path to the hut, 7-18 m off, the hut ahead of her. */
export function hutDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  if (!onGround(feet) || feet.x < 28 || feet.z > -18 || feet.z < -34) return false;
  const d = flatDistance(feet, HUT_SPOT);
  return d > 7 && d < 18 && facing(forward, feet, HUT_SPOT) > 0.72;
}

/** The oil lamp on the hut's floor, just inside the doorway over the ladder: its foot, its flame. */
export const HUT_LAMP = new Vector3(40.19, 1.2, -35.72);
export const HUT_LAMP_FLAME = "hut_lamp_flame";
/** Its light's name among the village's flames (VillageLights). */
export const HUT_LAMP_LIGHT = "hut_lamp";
/** Where the comb goes up and down in the lamplight, with nobody holding it. */
export const HUT_COMB = { x: 39.93, z: -35.82, top: 2.08, bottom: 1.66 } as const;
/**
 * The combing goes on until Sora, within `watch` m, has looked at it for `seen` s, or is nearer
 * than `near`: the comb drops, and the lamp goes out. Gone off past `left` m, it has not happened. With her back to it, it ends at `giveUp` s.
 */
export const HUT = { watch: 5.2, seen: 1.3, near: 2.2, left: 22, giveUp: 45 } as const;

/** The covered walkway from the kitchen house to the house's west gallery (farmstead.WALKWAY). */
export const WALKWAY = {
  from: new Vector3(19.4, HOUSE_FLOOR, -19.15),
  to: new Vector3(8.4, HOUSE_FLOOR, -19.15),
  /** In at the gallery and through the house's west door, out of sight. */
  inside: new Vector3(5.2, HOUSE_FLOOR, -19.15),
} as const;

/**
 * She stands squarely on the walkway boards until Sora has looked at her for `seen` s (given up
 * after `waits`), stays `stays` s more, then glides swiftly along it (`floats: 0` keeps her bare
 * feet firmly grounded on the wooden deck so her head never clips the roof eaves).
 */
export const WALKWAY_TIMES = { seen: 0.5, waits: 7, stays: 0.9, speed: 5.4, floats: 0 } as const;

/** Sora on the ground west of the house, the walkway 6-22 m off and in front of her. */
export function walkwayDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  if (!onGround(feet) || feet.x < 8 || feet.x > 32 || feet.z < -34 || feet.z > -4) return false;
  const mid = { x: 13.9, z: -19.15 };
  const d = flatDistance(feet, mid);
  return d > 6 && d < 17 && facing(forward, feet, mid) > 0.6;
}

/** Where along it she may be standing, those nearest the middle of Sora's view first. */
export function walkwayStands(feet: Flat, forward: Flat): Vector3[] {
  return [19.4, 17.6, 15.8, 14]
    .map((x) => new Vector3(x, HOUSE_FLOOR, WALKWAY.from.z))
    .filter((at) => facing(forward, feet, at) > 0.72)
    .sort((a, b) => facing(forward, feet, b) - facing(forward, feet, a));
}

// ------------------------------------------------------------------ 5. inside the house
/**
 * Fast supernatural float-by inside the stilt house (upstairs, y = 2.5, respecting `houseWalls.ts`):
 * - In the long north corridor (`x ∈ [-0.7, 0.7]`, `z ∈ [-33.6, -23.4]`): materializes down the
 *   corridor and streaks straight past Sora's shoulder (~10.5 m/s) inside the corridor width.
 * - In the wide front hall (`x ∈ [-2.9, 2.9]`, `z ∈ [-17.2, -11.8]`): streaks laterally right
 *   across the hall ~2.2 m ahead of Sora (Driving crossing style) before vanishing on a dark cut.
 */
export const HOUSE_PASS = {
  /** Speed (m/s) of the indoor fast float-by (matches Driving's 10 m/s supernatural crossing). */
  speed: 10.5,
  /** Long corridor clear interior z-bounds (north of `wall_corr` at -23.4). */
  corridorMinZ: -33.2,
  corridorMaxZ: -23.6,
  corridorHalfW: 0.42,
  /** Main front hall clear interior bounds (between `wall_altar` -17.5 and `wall_front` -11.47). */
  hallMinZ: -17.0,
  hallMaxZ: -12.1,
  hallHalfW: 2.35,
} as const;

/** Past her shoulder: her flame sinks first, and is back this long after (s). */
export const PASS_TIMES = { sinks: 0.45, returns: 1.3 } as const;
/**
 * At the corridor's end (s): her flame down by `sinks`, up again by `shows` on a bowed woman, who
 * raises her head at `lifts` and comes at `strikes` (sooner, if Sora walks up to her).
 */
export const DOORWAY_TIMES = { sinks: 0.55, shows: 1.15, lifts: 1.75, strikes: 2.5 } as const;
/** Face to face (s): the flame down, the longest she waits in the dark for a clear place to stand. */
export const FLASH_TIMES = { sinks: 0.55, waits: 1.8, strikes: 0.3 } as const;
/** Her face before Sora's, before the dark (s). */
export const STRIKE_HOLD = 0.16;

export interface HousePassRoute {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly side: -1 | 1;
}

/** Sora is upstairs on the house's floor (`y ≈ 2.5`). */
export const onHouseFloor = (feet: { y: number }): boolean => Math.abs(feet.y - HOUSE_FLOOR) < 0.7;

/**
 * Computes a clean, wall-free indoor fast float-by lane whenever Sora is upstairs in either
 * the long north corridor (streaking past her shoulder) or the wide front hall (streaking
 * laterally across her sightline). Never crosses any house partition wall.
 */
export function housePassRoute(
  feet: { x: number; y: number; z: number },
  forward: Flat,
): HousePassRoute | null {
  if (!onHouseFloor(feet)) return null;
  const fl = Math.hypot(forward.x, forward.z);
  if (fl < 1e-4) return null;
  const fx = forward.x / fl;
  const fz = forward.z / fl;

  // Lane A: Long north corridor (`wall_lc_e` at -0.7, `wall_lc_w` at +0.7, north of `wall_corr` -23.4)
  if (
    Math.abs(feet.x) <= 0.65 &&
    feet.z >= HOUSE_PASS.corridorMinZ + 0.5 &&
    feet.z <= HOUSE_PASS.corridorMaxZ + 0.6 &&
    Math.abs(fz) >= 0.68
  ) {
    const dirZ = fz < 0 ? -1 : 1;
    const aheadSpace =
      dirZ < 0 ? feet.z - HOUSE_PASS.corridorMinZ : HOUSE_PASS.corridorMaxZ - feet.z;
    if (aheadSpace >= 5.2) {
      const startDist = Math.min(8.2, aheadSpace - 0.3);
      const behindSpace =
        dirZ < 0 ? HOUSE_PASS.corridorMaxZ + 0.8 - feet.z : feet.z - HOUSE_PASS.corridorMinZ;
      const endDist = Math.min(2.6, Math.max(1.2, behindSpace - 0.2));
      const side: -1 | 1 = feet.x >= 0 ? -1 : 1;
      const laneX = Math.max(
        -HOUSE_PASS.corridorHalfW,
        Math.min(HOUSE_PASS.corridorHalfW, feet.x + side * 0.44),
      );
      return {
        from: new Vector3(laneX, HOUSE_FLOOR, feet.z + dirZ * startDist),
        to: new Vector3(laneX, HOUSE_FLOOR, feet.z - dirZ * endDist),
        side,
      };
    }
  }

  // Lane B: Wide main hall (between `wall_altar` -17.5 and `wall_front` -11.47)
  if (
    Math.abs(feet.x) <= 2.2 &&
    feet.z >= HOUSE_PASS.hallMinZ &&
    feet.z <= HOUSE_PASS.hallMaxZ &&
    Math.abs(fz) >= 0.55
  ) {
    const dirZ = fz < 0 ? -1 : 1;
    const passZ = feet.z + dirZ * 2.2;
    if (passZ >= HOUSE_PASS.hallMinZ + 0.2 && passZ <= HOUSE_PASS.hallMaxZ - 0.2) {
      const side: -1 | 1 = fx >= 0 ? 1 : -1;
      return {
        from: new Vector3(-side * HOUSE_PASS.hallHalfW, HOUSE_FLOOR, passZ),
        to: new Vector3(side * HOUSE_PASS.hallHalfW, HOUSE_FLOOR, passZ),
        side,
      };
    }
  }

  return null;
}

/** True when Sora is upstairs in a clear wall-free sightline for the fast indoor float-by. */
export function housePassDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  return housePassRoute(feet, forward) !== null;
}

/**
 * Studio-style motionless doorway apparition at the far north end of the upstairs corridor
 * (`(0, 2.5, -31.8)`) when Sora is already inside the long corridor looking north.
 */
export const HOUSE_DOORWAY_SPOT = new Vector3(0, HOUSE_FLOOR, -31.8);

export function houseDoorwayDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  if (!onHouseFloor(feet) || Math.abs(feet.x) > 0.65) return false;
  if (feet.z < -27.5 || feet.z > -23.5) return false;
  const d = flatDistance(feet, HOUSE_DOORWAY_SPOT);
  return d > 4.2 && d < 9.5 && facing(forward, feet, HOUSE_DOORWAY_SPOT) > 0.85;
}

/**
 * Computes a clean wall-free close-up jumpscare spawn spot directly ahead of Sora inside
 * the upstairs main house (front hall, kitchen doorway, or north corridor) ~2.3 m in front
 * of her gaze so Preay can abruptly lunge out of the flickering darkness.
 */
export function houseFlashSpot(
  feet: { x: number; y: number; z: number },
  forward: Flat,
): Vector3 | null {
  if (!onHouseFloor(feet)) return null;
  const fl = Math.hypot(forward.x, forward.z);
  if (fl < 1e-4) return null;
  const fx = forward.x / fl;
  const fz = forward.z / fl;
  const dist = 2.15;
  const sx = feet.x + fx * dist;
  const sz = feet.z + fz * dist;

  // Front hall interior bounds (clear of outer walls & ancestral altar at z = -17.5)
  const inFrontHall =
    Math.abs(feet.x) <= 2.45 &&
    feet.z >= -16.9 &&
    feet.z <= -11.9 &&
    Math.abs(sx) <= 2.45 &&
    sz >= -16.9 &&
    sz <= -11.9;
  if (inFrontHall) return new Vector3(sx, HOUSE_FLOOR, sz);

  // North corridor interior bounds
  const inCorridor =
    Math.abs(feet.x) <= 0.55 &&
    feet.z >= -32.2 &&
    feet.z <= -23.8 &&
    Math.abs(sx) <= 0.55 &&
    sz >= -32.2 &&
    sz <= -23.8;
  if (inCorridor) return new Vector3(sx, HOUSE_FLOOR, sz);

  // Upstairs kitchen threshold looking west/east across the kitchen floor (`x in [3.1, 5.8], z in [-14.2, -11.8]`)
  const inKitchen =
    feet.x >= 3.2 &&
    feet.x <= 5.7 &&
    feet.z >= -14.1 &&
    feet.z <= -11.8 &&
    sx >= 3.1 &&
    sx <= 5.8 &&
    sz >= -14.1 &&
    sz <= -11.8;
  if (inKitchen) return new Vector3(sx, HOUSE_FLOOR, sz);

  return null;
}

// ------------------------------------------------------------------ 5b. unseen physical house haunts
/** Yay Mey's shut door on the west side of the front hall: 3-knock cadence + shuddering door leaf. */
export const DOOR_KNOCK_SPOT = new Vector3(2.94, HOUSE_FLOOR + 1.28, -15.05);

export function doorKnockDue(feet: { x: number; y: number; z: number }): boolean {
  if (!onHouseFloor(feet)) return false;
  const d = flatDistance(feet, DOOR_KNOCK_SPOT);
  return d > 1.4 && d < 5.6 && feet.z >= -17.4 && feet.z <= -11.8;
}

/** Framed family photo on the west wall of the north corridor (`wall_lc_w` at x = 0.7): slips on its nail as Sora comes up to it, and falls when she looks. */
export const PHOTO_DROP_SPOT = new Vector3(0.675, HOUSE_FLOOR + 1.54, -26.8);

export function photoDropDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  if (!onHouseFloor(feet) || Math.abs(feet.x) > 0.65) return false;
  // Ahead of her, from either end of the corridor, near enough to see what it is.
  const d = flatDistance(feet, PHOTO_DROP_SPOT);
  return d > 1.3 && d < 3.3 && facing(forward, feet, PHOTO_DROP_SPOT) > 0.8;
}

/** Brass offering bowl on the east front-hall wall shelf (`wall_parlour_hall` at x = -2.97): slides off and rolls across the planks. */
export const BOWL_CLATTER_SPOT = new Vector3(-2.82, HOUSE_FLOOR + 0.82, -13.3);

export function bowlClatterDue(feet: { x: number; y: number; z: number }): boolean {
  if (!onHouseFloor(feet)) return false;
  const d = flatDistance(feet, BOWL_CLATTER_SPOT);
  return d > 1.6 && d < 5.2 && feet.z >= -16.8 && feet.z <= -11.7;
}

/** A knock heard from the dark north corridor: two dry raps inside the wardrobe beside Sok's desk. */
export const WARDROBE_KNOCK_SPOT = new Vector3(2.9, HOUSE_FLOOR + 1.15, -24.2);

export function wardrobeKnockDue(feet: { x: number; y: number; z: number }): boolean {
  if (!onHouseFloor(feet)) return false;
  const d = flatDistance(feet, WARDROBE_KNOCK_SPOT);
  return d > 0.6 && d < 5.6 && feet.z <= -25.2 && feet.z >= -32.0;
}

/** Slow wet bare footsteps pacing across the upstairs hall floor directly above the funeral vigil. */
export const OVERHEAD_STEPS_ROUTE = {
  from: new Vector3(-0.6, HOUSE_FLOOR + 0.06, -13.2),
  to: new Vector3(-1.35, HOUSE_FLOOR + 0.06, -17.8),
  steps: 7,
} as const;

export function overheadStepsDue(feet: { x: number; y: number; z: number }): boolean {
  return onGround(feet) && feet.x > -4.8 && feet.x < 4.8 && feet.z > -19.5 && feet.z < -12.0;
}

// ------------------------------------------------------------------ 3. the vigil
/** The funeral's ground (data/funeral.ts HALL), and the coffin on its stand. */
export const COFFIN = new Vector3(-1.5, 0, -17.7);
/**
 * The protective thread round the coffin: its side nearest the wreath (south), the one
 * Sora can see (the coffin hides the far side). It is drawn in towards the coffin, away
 * from her, as by a hand on the other side of it.
 */
export const THREAD_NEAR_Z = -16.8;

/** Sora at the funeral, on the wreath's side of the coffin, looking at the thread. */
export function threadDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  return (
    onGround(feet) &&
    feet.x > -5.4 &&
    feet.x < 3.4 &&
    feet.z > -16.3 &&
    feet.z < -12.2 &&
    flatDistance(feet, { x: COFFIN.x, z: THREAD_NEAR_Z }) < 3.8 &&
    facing(forward, feet, { x: COFFIN.x, z: THREAD_NEAR_Z }) > 0.85
  );
}

/** How the thread is pulled (0..1) `t` s after it starts: leaned on, held, let go. */
export function threadPull(t: number): number {
  if (t < 0) return 0;
  if (t < 0.6) return (t / 0.6) ** 2;
  if (t < 2.2) return 1;
  if (t < 3.0) return 1 - ((t - 2.2) / 0.8) ** 0.5;
  return 0;
}

/** The monks' table (funeral_under.MONKS), the cup left on it, a cushion at its end. */
export const MONKS = {
  cup: new Vector3(1.8, 0.62, -15.72),
  /** How far it slides: past the candles, to the very edge on Sora's side. */
  cupSlide: new Vector3(-0.2, 0, 0.055),
  cushion: new Vector3(2.25, 0.02, -15.02),
} as const;

/** Sora within 4.5 m of the monks' place, looking at it. */
export function monksDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  const d = flatDistance(feet, MONKS.cushion);
  return onGround(feet) && d < 4.5 && d > 1.2 && facing(forward, feet, MONKS.cushion) > 0.8;
}

/** The cushion's dent rising out (0 sat in .. 1 full), `t` s after she first sees it. */
export const cushionRise = (t: number): number =>
  t <= 0 ? 0 : Math.min(1, 1 - Math.exp(-t / 1.5));

/**
 * The white cloth hung between the funeral's west stilts (x 6, z -14.15..-16.3), a hurricane
 * lamp left burning on a pole in the yard beyond it: anyone between the lamp and the cloth
 * throws their shadow on it, seen from the funeral.
 */
export const CLOTH = {
  x: 5.92,
  z0: -14.18,
  z1: -16.28,
  top: 2.3,
  bottom: 0.06,
  lamp: new Vector3(7.45, 1.62, -15.15),
  /** Where she stands: between the lamp and the cloth, her face 0.12 m from it. */
  stand: new Vector3(6.22, 0, -15.32),
} as const;

/** Sora at the funeral, 2.2-8 m from the cloth, facing it. */
export function clothDue(feet: { x: number; y: number; z: number }, forward: Flat): boolean {
  const mid = { x: CLOTH.x, z: (CLOTH.z0 + CLOTH.z1) / 2 };
  const d = flatDistance(feet, mid);
  return (
    onGround(feet) &&
    feet.x < CLOTH.x - 0.3 &&
    feet.z > -21 &&
    feet.z < -12 &&
    d > 2.2 &&
    d < 8 &&
    facing(forward, feet, mid) > 0.86
  );
}

/** Her shadow on the cloth: comes in, stands, leans close, breathes; goes. */
export const SHADOW = { comeIn: 1.6, lean: 3.4, stay: 9, goOut: 1.8, withdraw: 1.9 } as const;

/**
 * The loudspeakers lose their power with the bulbs under the house (an old line from the
 * road, a generator worn out by three nights): the horns hiss
 * and go quiet, and the bulb stays weak for the rest of the night. Due once the vigil has
 * gone on `after` s.
 */
export const POWER = { after: 420, sag: 1.4, hum: 7, level: 0.42 } as const;

/** The bulb under the house through the sag (0..1 of its power) `t` s after it starts. */
export function bulbSag(t: number): number {
  if (t <= 0) return 1;
  const settle = POWER.level;
  if (t < POWER.sag) {
    const k = t / POWER.sag;
    // A falling sag with the flutter of a failing supply.
    const flutter = 0.12 * Math.sin(t * 37) * (1 - k);
    return Math.max(0.05, 1 - (1 - settle) * k * k + flutter - 0.25 * Math.sin(k * Math.PI));
  }
  return settle;
}
