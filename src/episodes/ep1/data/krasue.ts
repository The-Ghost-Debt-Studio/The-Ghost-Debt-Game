import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export interface PaddyFlightPath {
  readonly id: string;
  /** Default organ glow bias while peacefully drifting (always 0 = emerald-green; shifts to 1 = blood-red only on alert/attack). */
  readonly baseRedness: number;
  /** Waypoints forming a smooth Catmull-Rom flight curve over the flooded rice paddies (Babylon metres). */
  readonly waypoints: readonly Vector3[];
}

/**
 * Flight routes of the Krasue (អាប) over Episode 1's flooded rice paddies (`farmLayout.FIELDS`)
 * and outer palms. Every route begins calmly in emerald-green (`baseRedness: 0`), drifting low
 * over the dark water and rising gracefully into the palms — shifting to blood-red only when
 * Sora provokes or disturbs it with an exposed lantern.
 */
export const KRASUE_PADDY_PATHS: readonly PaddyFlightPath[] = [
  {
    id: "west_paddies_green",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(38, 3.6, 36),
      new Vector3(28, 2.5, 30),
      new Vector3(19, 1.95, 25),
      new Vector3(13, 2.65, 17),
      new Vector3(22, 2.15, 12),
      new Vector3(34, 3.2, 16),
      new Vector3(41, 4.4, 28),
    ],
  },
  {
    id: "east_paddies_green",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(-39, 3.8, 34),
      new Vector3(-28, 2.4, 27),
      new Vector3(-19, 1.95, 21),
      new Vector3(-13, 2.8, 13),
      new Vector3(-24, 2.1, 14),
      new Vector3(-35, 3.4, 22),
      new Vector3(-42, 4.6, 32),
    ],
  },
  {
    id: "approach_crossing",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(30, 3.4, 29),
      new Vector3(16, 2.45, 26),
      new Vector3(6, 3.15, 23),
      new Vector3(-8, 3.0, 21),
      new Vector3(-21, 2.15, 19),
      new Vector3(-34, 3.5, 25),
    ],
  },
  {
    id: "yard_edge_flyby",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(24, 4.1, 14),
      new Vector3(15, 3.8, 4),
      new Vector3(11.5, 3.9, -9),
      new Vector3(14.5, 3.7, -19),
      new Vector3(26, 4.5, -12),
      new Vector3(35, 5.2, 8),
    ],
  },
];

export type RooftopSide = "south" | "north";
export type KrasueObstacleMode = "none" | "pathBlockade" | "barnAmbush" | "stupaFeast";

/**
 * Exact height (Babylon Y) of the main house's sloped attic roof ridge & tile planes at `z`.
 * Ridge runs east-west at `z = -16.0, y = 10.65`, sloping down at `0.90 m/m` toward north & south eaves.
 */
export function atticRoofSurfaceY(z: number): number {
  return Math.max(5.3, 10.65 - 0.9 * Math.abs(z + 16.0));
}

/**
 * Visible standoff point right OUTSIDE the sloped wooden roof rafters (`south` or `north` face)
 * ~3.4–4.2 m in front of Sora (at a natural 30°–42° upward elevation — never 90° straight above
 * her head where the 42° vertical FOV would hide it!), keeping the Krasue strictly outside the roof.
 */
export function rooftopOverheadAnchor(
  target: { x: number; z: number },
  side: RooftopSide = "south",
  clearance = 1.05,
): Vector3 {
  const cx = Math.max(-4.2, Math.min(4.2, target.x));
  const cz =
    side === "south"
      ? Math.max(-14.4, Math.min(-12.8, target.z + 3.6))
      : Math.max(-19.2, Math.min(-17.6, target.z - 3.6));
  return new Vector3(cx, atticRoofSurfaceY(cz) + clearance, cz);
}

/**
 * Sloped-roof flyby routes gliding right OUTSIDE the open wooden roof rafters & battens
 * (`roof_s_rafters` / `roof_n_rafters`, `x ∈ [-4.4, +4.4]`) — starting ALREADY visible through
 * the rafters (never hidden behind the solid end gables at `x = ±6`) at a natural 30°–42° upward
 * angle so Sora unmistakably spots the glowing Krasue and must close her lamp (`F`) and crouch (`C`).
 */
export const KRASUE_ROOFTOP_PATHS: Readonly<Record<RooftopSide, PaddyFlightPath>> = {
  south: {
    id: "rooftop_south_rafters",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(-1.4, 9.35, -13.4),
      new Vector3(1.2, 9.55, -13.6),
      new Vector3(3.6, 9.25, -13.2),
      new Vector3(1.6, 9.85, -14.1),
      new Vector3(-1.8, 9.3, -13.3),
      new Vector3(-4.4, 9.8, -13.8),
      new Vector3(-14.0, 12.8, -10.5),
    ],
  },
  north: {
    id: "rooftop_north_rafters",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(1.4, 9.35, -18.6),
      new Vector3(-1.2, 9.55, -18.4),
      new Vector3(-3.6, 9.25, -18.8),
      new Vector3(-1.6, 9.85, -17.9),
      new Vector3(1.8, 9.3, -18.7),
      new Vector3(4.4, 9.8, -18.2),
      new Vector3(14.0, 12.8, -21.5),
    ],
  },
};

/** Still exported for window sight/framing checks inside Yay Mey's room. */
export const KRASUE_WINDOWS = [
  {
    id: "west",
    center: new Vector3(6, 3.86, -13),
    normal: new Vector3(1, 0, 0),
    tangent: new Vector3(0, 0, 1),
  },
  {
    id: "south",
    center: new Vector3(4.5, 3.86, -11.44),
    normal: new Vector3(0, 0, 1),
    tangent: new Vector3(1, 0, 0),
  },
] as const;

/** True when Sora is standing up inside the main house's attic / rooftop room (`y >= 4.65 m`). */
export function inAtticRoom(feet: { x: number; y: number; z: number }): boolean {
  return Math.abs(feet.x) < 6.2 && feet.z > -22.4 && feet.z < -11.2 && feet.y >= 4.65;
}

/**
 * Chooses the sloped roof face (`south` or `north` rafters) clearly visible in front of Sora:
 * avoids picking the cramped eave directly behind/against her when near a wall, and otherwise
 * picks whichever roof slope she is currently facing (`forwardZ >= 0` -> south rafters).
 */
export function rooftopSideFor(
  feet: { x: number; y: number; z: number },
  forwardZ?: number,
): RooftopSide {
  if (feet.z < -17.8) return "south";
  if (feet.z > -14.2) return "north";
  if (forwardZ !== undefined && Math.abs(forwardZ) > 0.2) {
    return forwardZ >= 0 ? "south" : "north";
  }
  return feet.z <= -16.0 ? "south" : "north";
}

/** True when Sora has stepped past the broken outer fence into the dense old forest canopy. */
export function inOldForest(feet: { x: number; y: number; z: number }): boolean {
  return feet.x < -44.2 && feet.z < -34;
}

/** True when Sora is outdoors near the fields, track, or yard (exposed to paddy sky). */
export function exposedToPaddies(feet: { x: number; y: number; z: number }): boolean {
  // Indoors inside main house rooms (including attic), outbuildings, or deep forest canopy protects Sora
  if (inOldForest(feet)) return false;
  const insideMainHouse = Math.abs(feet.x) < 8.4 && feet.z > -34.5 && feet.z < -9.5 && feet.y < 8.5;
  const insideKitchen = feet.x > 19.6 && feet.x < 28.4 && feet.z > -23 && feet.z < -15.2;
  const insideBarn = feet.x > -29.2 && feet.x < -20.8 && feet.z > -25.8 && feet.z < -19.2;
  const insideServants = feet.x > 35.6 && feet.x < 41.4 && feet.z > -39.8 && feet.z < -35.2;
  return !insideMainHouse && !insideKitchen && !insideBarn && !insideServants;
}

/**
 * True when Sora has passed through the village gate onto the flooded paddy track or yard
 * (right-time horror gating: never spawns randomly while Sora is still exploring the roadside shops).
 */
export function inKrasueTerritory(
  feet: { x: number; y: number; z: number },
  gateOpen: boolean,
): boolean {
  return gateOpen && feet.z < 39.5 && exposedToPaddies(feet);
}

/**
 * Obstacle #1 — Path-Blocking Krasue (`បន្លាឫស្សី` folklore counter):
 * Low-hovering Krasue blocking the narrow muddy crossing between the stilt house yard fence
 * (`x = -12.5`) and the West Barn fence (`x = -16.5`, along `FARM_PATHS[2]`).
 * Sora can slip past by dousing her lamp (`F`) and crouching (`C`), OR pick up a bundle of
 * thorny bamboo branches (`បន្លាឫស្សី`) and lash them onto the roadside ward stake to permanently
 * repel the Krasue from the crossing.
 */
export const KRASUE_PATH_BLOCKADE = {
  path: {
    id: "west_crossing_blockade",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(-13.8, 2.15, -13.6),
      new Vector3(-14.6, 2.0, -15.4),
      new Vector3(-15.3, 2.08, -17.4),
      new Vector3(-14.2, 2.2, -16.2),
      new Vector3(-13.5, 2.12, -14.2),
      new Vector3(-14.9, 2.05, -15.8),
      new Vector3(-14.2, 2.15, -13.8),
    ],
  } as PaddyFlightPath,
  pickupSpot: new Vector3(-10.8, 0, -9.8),
  wardPostSpot: new Vector3(-13.25, 0, -13.15),
  retreatExit: new Vector3(-22.0, 9.5, -6.0),
} as const;

/** True when Sora is approaching or crossing the narrow west muddy track toward the rice barn. */
export function inPathBlockadeZone(feet: { x: number; y: number; z: number }): boolean {
  return feet.y < 1.3 && feet.x >= -19.5 && feet.x <= -9.5 && feet.z >= -21.5 && feet.z <= -8.5;
}

/**
 * Obstacle #2 — West Barn Doorway Ambush (Act III):
 * When Sora opens a jar (`J5`/`J6`) inside the elevated West Rice Barn (`BARN_FLOOR = 1.2 m`),
 * the Krasue drops directly outside the sole east-facing doorway (`x = -20.8, z = -22.5`),
 * bleeding pulsing green/crimson light through the doorway and timber gaps until Sora either
 * douses her lamp (`F`) & crouches (`C`) in the barn shadows or lashes thorny bamboo to the
 * doorway stake.
 */
export const KRASUE_BARN_AMBUSH = {
  doorAnchor: new Vector3(-19.55, 2.55, -22.5),
  lungeAnchor: new Vector3(-20.25, 2.55, -22.5),
  path: {
    id: "west_barn_doorway_ambush",
    baseRedness: 0.0,
    waypoints: [
      new Vector3(-19.4, 2.6, -21.75),
      new Vector3(-19.65, 2.48, -22.5),
      new Vector3(-19.45, 2.62, -23.25),
      new Vector3(-19.7, 2.52, -22.45),
      new Vector3(-19.4, 2.58, -21.85),
    ],
  } as PaddyFlightPath,
  pickupSpot: new Vector3(-18.25, 0, -24.7),
  // Grounded firmly in the muddy yard right beside the foot of the rice barn ramp (never floating at the door).
  wardPostSpot: new Vector3(-19.25, 0, -21.05),
  retreatExit: new Vector3(-14.5, 10.2, -28.0),
} as const;

/** True when Sora is inside the elevated West Rice Barn or stepping out onto its threshold. */
export function inBarnAmbushZone(feet: { x: number; y: number; z: number }): boolean {
  return feet.x >= -29.4 && feet.x <= -17.5 && feet.z >= -26.0 && feet.z <= -19.0;
}

/** The barn and the yard around it, as far as the doorway ambush can still reach Sora. */
export function nearBarn(feet: { x: number; y: number; z: number }): boolean {
  return feet.x >= -33 && feet.x <= -13.5 && feet.z >= -30 && feet.z <= -15;
}
