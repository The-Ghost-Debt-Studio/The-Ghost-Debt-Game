import type { PagodaStage } from "../PagodaProgress";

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
export const ROAD = {
  /**
   * Where the moto-dop left her: on the road among the hamlet's last houses, south of the
   * bridge, facing up the road (north, -Z) past the coffin shop.
   */
  spawn: { x: 0.6, y: 0.5, z: 97.5, yaw: Math.PI },
  /** Inside the shop, for resumes. */
  shop: { x: -8.0, y: 0.95, z: -0.9, yaw: -Math.PI / 2 },
  bounds: { minX: -46, maxX: 30, minZ: -44, maxZ: 106 },
  /** The shop and the house behind it, for the notebook map. */
  house: { minX: -15.8, maxX: -7.12, minZ: -3.9, maxZ: 3.1, upper: 2.83 },
  /**
   * The roofed rooms Sora can stand in: the shop floor, the family's room up the stair, the
   * coffin shop behind its half-raised shutter, and the hamlet's noodle shop and grocery with
   * their folding doors open (tools/areas/ep2_road_shops.py).
   */
  rooms: [
    { minX: -10.42, maxX: -7.12, minZ: -3.35, maxZ: 2.55 },
    { minX: -15.8, maxX: -11.2, minZ: -3.9, maxZ: 3.1, minY: 2.3 },
    { minX: -13.2, maxX: -7.0, minZ: 66.6, maxZ: 72.4 },
    { minX: -10.4, maxX: -7.1, minZ: 55.3, maxZ: 60.5 },
    { minX: 7.1, maxX: 10.4, minZ: 88.45, maxZ: 93.95 },
  ],
  gate: { x: -20, z: -36.2 },
  /**
   * Places set up for the later horror pass (no ghosts yet), each a `haunt_*` empty in the
   * area (tools/areas/ep2_road_hamlet.py): x, z on the ground plan, y the height to stage at.
   */
  haunts: {
    open_coffin: { x: -10.5, y: 1.59, z: 69.75 },
    coffin_doorway: { x: -6.4, y: 1.33, z: 69.5 },
    lit_window: { x: -10.0, y: 3.88, z: 87.6 },
    dark_doorway: { x: 10.1, y: 3.43, z: 77.3 },
    under_house: { x: 12.4, y: 1.13, z: 77.4 },
    neakta_banyan: { x: 11.6, y: 1.33, z: 62.4 },
    minefield: { x: 10.8, y: 1.0, z: 47.1 },
    under_bridge: { x: 0, y: -0.4, z: 40.2 },
    road_south: { x: 0, y: 1.2, z: 120 },
    road_north: { x: 0, y: 1.2, z: -40 },
    banyan_behind_coffins: { x: -21.5, y: 2.0, z: 69.8 },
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
