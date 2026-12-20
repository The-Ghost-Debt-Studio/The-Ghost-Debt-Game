import type { PagodaStage } from "../PagodaProgress";
import { roadNorthYaw, roadPoint } from "../road/roadCurve";

/**
 * Episode 2 plays as three scenes, each its own area file and page load, the way Episode 1
 * runs studio → taxi → village. Each is half outdoors and half under a roof:
 *
 * 1. "road"    · The Road to Wat Prey Sre: the flooded forest road at night (outdoors) and the
 *               caretaker's abandoned roadside shophouse (indoors). ep2_area_road.
 * 2. "pagoda"  · The Whispering Pagoda: the stupa garden and the lost garden (outdoors), the
 *               kuti, prayer hall and cloister (indoors). ep2_area_pagoda.
 * 3. "vault"   · The Scripture House: the library and its archive room (indoors), the old
 *               cremation ground and the forest of Chea's memory (outdoors). ep2_area_vault.
 */
export type Ep2Scene = "road" | "pagoda" | "vault";

export function sceneForStage(stage: PagodaStage): Ep2Scene {
  switch (stage) {
    case "road":
      return "road";
    case "arrival":
    case "garden":
      return "pagoda";
    default:
      return "vault";
  }
}

/** Where each scene's title card and checkpoint names come from. */
export const SCENE_TITLES: Record<Ep2Scene, { title: string; place: string }> = {
  road: { title: "Scene I · The Road to Wat Prey Sre", place: "Road · Fallen tamarind" },
  pagoda: { title: "Scene II · The Whispering Pagoda", place: "Pagoda · Naga gate" },
  vault: { title: "Scene III · The Scripture House", place: "Scripture house · Reading hall" },
};

/**
 * Scene 1, runtime X east / Z south (Blender x = X, y = -Z). tools/areas/ep2_area_road.py
 * builds to these: the laterite road runs north along x 0; Ta Saing's shophouse stands on its
 * west side with the family's stilt house behind it (x -15.8..-11.2); the footpath behind the
 * house winds north-west through the forest to the pagoda's back gate in its rear wall (z -36.2).
 */
function shopRoomBox(z: number, side: -1 | 1, hw: number) {
  const c = roadPoint(z, side * 8.75);
  return {
    minX: c.x - 2.4,
    maxX: c.x + 2.4,
    minZ: c.z - (hw + 0.5),
    maxZ: c.z + (hw + 0.5),
  };
}

const ROAD_SPAWN_PT = roadPoint(97.5, 0.5);

export const ROAD = {
  /**
   * Where the moto-dop left her: on the curving road among the hamlet's last houses, south of the
   * bridge, facing up the bend (north, -Z) past the grocery, offering shop, coffin shop and incense shop.
   */
  spawn: { x: ROAD_SPAWN_PT.x, y: 0.5, z: ROAD_SPAWN_PT.z, yaw: roadNorthYaw(97.5) },
  /** Inside Ta Saing's shop, for resumes. */
  shop: { x: -8.0, y: 0.95, z: -0.9, yaw: -Math.PI / 2 },
  bounds: { minX: -52, maxX: 42, minZ: -44, maxZ: 106 },
  /** Ta Saing's shop and the house behind it, for the notebook map. */
  house: { minX: -15.8, maxX: -7.12, minZ: -3.9, maxZ: 3.1, upper: 2.83 },
  /**
   * The roofed rooms Sora can stand in: Ta Saing's shop & upstairs bedroom, Sok Heng's Khmer
   * coffin shop, Chheang Ly's incense & candle shop, Ming Nary's noodle shop, Meng Hour's
   * offering shop, and Srey Mom's grocery (aligned to each curved road station).
   */
  rooms: [
    { minX: -10.42, maxX: -7.12, minZ: -3.35, maxZ: 2.55 },
    { minX: -15.8, maxX: -11.2, minZ: -3.9, maxZ: 3.1, minY: 2.3 },
    shopRoomBox(51.5, -1, 2.75), // Ming Nary's noodle shop
    shopRoomBox(63.5, -1, 2.95), // Chheang Ly's incense & candle shop
    shopRoomBox(76.5, -1, 3.15), // Sok Heng's Khmer coffin shop
    shopRoomBox(81.0, 1, 3.05), // Meng Hour's offering shop
    shopRoomBox(93.0, 1, 2.95), // Srey Mom's grocery
  ],
  gate: { x: -20, z: -36.2 },
  /**
   * Fallback haunt spots (runtime prefers the exact `haunt_*` transform nodes exported from
   * ep2_area_road.glb so every haunt locks to the curved geometry).
   */
  haunts: {
    open_coffin: { ...roadPoint(76.5, -10.5), y: 1.59 },
    coffin_doorway: { ...roadPoint(76.5, -6.4), y: 1.33 },
    incense_shop: { ...roadPoint(63.5, -8.8), y: 1.4 },
    offering_shop: { ...roadPoint(81.0, 8.8), y: 1.4 },
    lit_window: { ...roadPoint(91.5, -10.2), y: 3.88 },
    dark_doorway: { ...roadPoint(68.5, 10.1), y: 3.43 },
    under_house: { ...roadPoint(68.5, 12.6), y: 1.13 },
    neakta_banyan: { ...roadPoint(57.5, 10.2), y: 1.33 },
    minefield: { ...roadPoint(47.5, 10.6), y: 1.0 },
    under_bridge: { x: 0, y: -0.4, z: 40.2 },
    road_south: { ...roadPoint(116.0, 0.0), y: 1.2 },
    road_north: { ...roadPoint(-24.0, 0.0), y: 1.2 },
  },
};

/** Scene 3. The library keeps the pagoda's coordinates so Sophal's moonbeam lines still fit. */
export const VAULT = {
  /** The reading hall, facing the mirrors (north, -Z). */
  spawn: { x: 0, y: 1.4, z: -25.5, yaw: Math.PI },
  bounds: { minX: -34, maxX: 92, minZ: -44, maxZ: 22 },
};

/** Development only: story flags for starting straight into a later scene (`?start=ep2&scene=`). */
export function seedEp2Scene(
  flags: { set(key: string, value: unknown): void },
  inventory: { add(item: string, n?: number): void },
  scene: string | null,
): void {
  if (scene !== "pagoda" && scene !== "vault") return;
  flags.set("ep2.road.done", true);
  if (scene === "pagoda") return;
  flags.set("ep2.monk.met", true);
  flags.set("ep2.bridge.open", true);
  for (const id of ["chea", "wife", "chhun", "kanha"]) flags.set("ep2.offering." + id, true);
  inventory.add("blessed_thread");
}
