import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PagodaSpace } from "@/audio/acoustics";
import { roadPoint } from "../road/roadCurve";
import { PLACED_BEDS } from "./recordings";
import { pagodaSpace } from "./pagodaMix";

/** A looping bed set down at one place in a scene. */
export interface PlacedBed {
  /** An Episode 2 recording's name, or a path to another episode's (as soundUrls takes). */
  name: string;
  at: Vector3;
  /** Level at full night, before the night's own fade. */
  level: number;
  /** Metres within which it plays at full level. */
  near: number;
  /** Whether it falls silent with the rest of the night life when hushed. */
  ducks: boolean;
}

/**
 * Where a scene's night lives (runtime X east, Z south): the frogs in its wet ground, its
 * still water and what drips into it, the eaves the geckos call from, and how its rooms
 * sound. The same recordings serve all three scenes; each puts them where its own water,
 * ditches and roofs are, so nothing croaks from dry ground or a wall.
 */
export interface NightPlan {
  beds: readonly PlacedBed[];
  /** Still water: a drop now and then within 28 m of the nearest. */
  water: readonly Vector3[];
  /** Where a tokay calls from. */
  eaves: readonly Vector3[];
  /** The room the listener is in, for its reverb. */
  space: (x: number, z: number, where: { safe: boolean; inHall: boolean }) => PagodaSpace;
}

const FROGS = 0.5;
const POND = 0.3;
/** Episode 1's drip under a stilt house after rain (Soundscape.ts's village floor drips). */
const UNDER_DRIPS = "assets/ep1/audio/amb_ep1_village_under_drips";

/** The pagoda: the lotus pond, the wet ground west of the kuti, the hall's and the kuti's eaves. */
export const PAGODA_NIGHT: NightPlan = {
  beds: [
    {
      name: PLACED_BEDS.frogsPond,
      at: new Vector3(6, 0.2, -23),
      level: FROGS,
      near: 7,
      ducks: true,
    },
    {
      name: PLACED_BEDS.frogsWest,
      at: new Vector3(-26, 0.5, 2),
      level: FROGS * 0.8,
      near: 8,
      ducks: true,
    },
    { name: PLACED_BEDS.pond, at: new Vector3(5, 0.3, -23), level: POND, near: 4, ducks: false },
  ],
  water: [new Vector3(5, 0.3, -23)],
  eaves: [
    new Vector3(-18, 3, 8.4),
    new Vector3(-14.4, 3, 12),
    new Vector3(22, 4, -8.8),
    new Vector3(17.4, 4, 0),
  ],
  space: pagodaSpace,
};

const ptVec = (z: number, lateral: number, y: number) => {
  const p = roadPoint(z, lateral);
  return new Vector3(p.x, y, p.z);
};

/**
 * The temple road (tools/areas/ep2_area_road.py): the stream under the bridge (z 40), frogs
 * in its gully either side and in the hamlet's curved roadside ditches, the rain's last drips
 * under the two stilt houses, geckos on all five shops' and houses' eaves.
 */
export const ROAD_NIGHT: NightPlan = {
  beds: [
    {
      name: PLACED_BEDS.frogsPond,
      at: new Vector3(-13, 0, 40.6),
      level: FROGS,
      near: 7,
      ducks: true,
    },
    {
      name: PLACED_BEDS.frogsWest,
      at: ptVec(64, 5.2, 0.15),
      level: FROGS * 0.72,
      near: 6,
      ducks: true,
    },
    {
      name: PLACED_BEDS.pond,
      at: new Vector3(0, -0.6, 40.2),
      level: POND * 1.1,
      near: 5,
      ducks: false,
    },
    { name: UNDER_DRIPS, at: ptVec(91.5, -12.6, 0.6), level: 0.2, near: 3.5, ducks: false },
    { name: UNDER_DRIPS, at: ptVec(68.5, 12.2, 0.6), level: 0.18, near: 3.5, ducks: false },
  ],
  water: [
    new Vector3(-4, -0.6, 40.2),
    new Vector3(6, -0.6, 40.4),
    ptVec(72, -4.4, -0.1),
    ptVec(20, 4.4, -0.1),
  ],
  eaves: [
    new Vector3(-7.4, 3.2, -0.9), // Ta Saing's shophouse
    ptVec(51.5, -7.2, 3.0), // Ming Nary noodle shop
    ptVec(63.5, -7.2, 3.0), // Chheang Ly incense & candle shop
    ptVec(76.5, -7.2, 3.1), // Sok Heng Khmer coffin shop
    ptVec(81.0, 7.2, 3.0), // Meng Hour offering shop
    ptVec(93.0, 7.2, 3.0), // Srey Mom grocery
    ptVec(91.5, -10.4, 3.6), // West stilt house
    ptVec(68.5, 10.2, 3.6), // East abandoned stilt house
  ],
  space: (_x, _z, where) => (where.safe || where.inHall ? "kuti" : "jungle"),
};

/**
 * The scripture house (tools/areas/ep2_area_vault.py): no water in the clearing, so the frogs
 * keep to the wet forest edge west of the stupa yard and east past the sala; geckos on the
 * house's and the sala's eaves. Indoors is the house.
 */
export const VAULT_NIGHT: NightPlan = {
  beds: [
    {
      name: PLACED_BEDS.frogsPond,
      at: new Vector3(-30, 0.3, 12),
      level: FROGS * 0.8,
      near: 7,
      ducks: true,
    },
    {
      name: PLACED_BEDS.frogsWest,
      at: new Vector3(21, 0.3, -6),
      level: FROGS * 0.65,
      near: 7,
      ducks: true,
    },
  ],
  water: [],
  eaves: [
    new Vector3(-5.9, 4.4, -24),
    new Vector3(5.9, 4.4, -33),
    new Vector3(7, 3.2, 3.4),
    new Vector3(17, 3.2, 12.6),
  ],
  space: (_x, _z, where) => (where.safe || where.inHall ? "kuti" : "jungle"),
};
