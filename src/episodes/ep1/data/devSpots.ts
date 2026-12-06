/**
 * Development only: places to start Act I for testing, chosen by the URL
 * (`?start=act1&at=hall`). Game coordinates (Blender x, y → -x, -y), on the house's floor
 * (2.5 m); `yaw` faces Sora the way given.
 */
export const DEV_SPOTS: Readonly<
  Record<string, { feet: [number, number, number]; yaw: number; pitch?: number }>
> = {
  /** The front doors, looking into the hall. */
  front: { feet: [0, 2.5, -11.0], yaw: Math.PI },
  /** The hall, facing the altar and its two narrow doors. */
  hall: { feet: [0, 2.5, -13.0], yaw: Math.PI },
  /** The washing room behind the altar, facing its cord of cloths. */
  washing: { feet: [-1.4, 2.5, -18.6], yaw: 2.39 },
  /** Yay Mey's room, facing the Krasue's west window. */
  yaymey: { feet: [4.4, 2.5, -13.0], yaw: Math.PI / 2 },
  /** Yay Mey's room wide view facing the dowry cabinet, shrine shelf, tea table & silk basket. */
  yaymeyView: { feet: [3.65, 2.5, -14.7], yaw: 0.95, pitch: 0.14 },
  /** The loom room, facing the silk on its pole. */
  loom: { feet: [4.6, 2.5, -18.9], yaw: 0.62 },
  /** The loom room facing directly up the attic stairwell and steps. */
  atticStair: { feet: [3.95, 2.5, -18.8], yaw: 2.86, pitch: 0.08 },
  /** The long corridor, looking north past Sok's study to the nailed back door. */
  corridor: { feet: [0, 2.5, -24.0], yaw: Math.PI },
  /** Sok's study, facing the photograph over his cabinet. */
  study: { feet: [4.2, 2.5, -25.6], yaw: 0.47 },
  /** South compound gate, directly facing the chained 3-dial brass padlock. */
  gate: { feet: [0, 0, 41.3], yaw: Math.PI },
  /** Roadside laterite street facing the Noodle, Barber, and Moto shops. */
  shops: { feet: [0, 0.1, 52.0], yaw: 0 },
  /** Detailed brick village well inside the south gate. */
  well: { feet: [-7.9, 0, 33.4], yaw: -Math.PI / 2 },
  /** Track overlook facing west across the flooded rice paddies (Krasue flight path). */
  paddies: { feet: [4.0, 0, 30.0], yaw: 1.2 },
  /** Upstairs hall directly facing the stopped 20:12 wall pendulum clock. */
  clock: { feet: [-2.4, 2.5, -13.5], yaw: -Math.PI / 2 },
  /** North garden ancestral stupas facing the grounded stone offering station. */
  stupas: { feet: [23.3, 0, -45.1], yaw: 2.37, pitch: 0.28 },
  /** Servants' hut interior facing the draped krama towel and timber tableware shelf. */
  servants: { feet: [38.3, 1.2, -37.1], yaw: 1.53, pitch: 0.15 },
  /** South of the kitchen stilt house looking under its timber bracing and stored farm tools. */
  underKitchen: { feet: [24.0, 0, -12.6], yaw: Math.PI, pitch: 0.06 },
  /** Kitchen house interior facing the ash hearth, granite stones, stove, Caltex tin & drying rack. */
  kitchen: { feet: [23.7, 2.5, -18.6], yaw: 2.33, pitch: 0.18 },
  /** Kitchen house interior looking down at the butcher stump, cleaver, granite mortar & rolled mat. */
  kitchenChop: { feet: [24.0, 2.5, -17.9], yaw: 0.84, pitch: 0.62 },
  /** Neak Ta wayside ward altar facing the mossy stone pedestal & brass censer. */
  neakta: { feet: [1.3, 0, 33.7], yaw: 0.78, pitch: 0.34 },
  /** Ruined house hearth ward altar facing the mossy stone pedestal & brass censer. */
  ruin: { feet: [5.4, 0, -44.4], yaw: 2.38, pitch: 0.34 },
  /** Servants' hut exterior looking under its stilt bracing and stored baskets/crate. */
  underServants: { feet: [38.2, 0, -42.1], yaw: 0.12, pitch: 0.08 },
  /** Rice barn exterior looking under its stilt bracing, rainwater jars, barrel & baskets. */
  underBarn: { feet: [-25.2, 0, -28.4], yaw: 0.14, pitch: 0.08 },
};
