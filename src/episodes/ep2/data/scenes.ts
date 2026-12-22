import type { PagodaStage } from "../PagodaProgress";
import { roadCurveYaw, roadNorthYaw, roadPoint } from "../road/roadCurve";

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
  road: { title: "Scene I · The Road to Wat Prey Sre", place: "Road · Collapsed gateway" },
  pagoda: { title: "Scene II · The Whispering Pagoda", place: "Pagoda · Naga gate" },
  vault: { title: "Scene III · The Scripture House", place: "Scripture house · Reading hall" },
};

/**
 * Scene 1, runtime X east / Z south (Blender x = X, y = -Z). tools/areas/ep2_area_road.py
 * builds to these: the laterite road runs north along x 0; the ruined wayside temple
 * (Preah Vihear Chas) stands on its west side (x -18.4..-5.0, z -5.6..4.8); through its broken
 * rear sanctuary doorway a footpath winds north-west through the forest to the pagoda's back
 * gate in its rear wall (z -36.2).
 */
function shopRoomBox(
  z: number,
  side: -1 | 1,
  eyaw: number,
  hw: number,
  rearD: number,
  annexW: number,
) {
  const origin = roadPoint(z, side * 7.12);
  const yaw = roadCurveYaw(z) + (side < 0 ? 0 : Math.PI) + eyaw;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const xs: number[] = [];
  const zs: number[] = [];
  for (const lx of [-3.25 - rearD, 0.15]) {
    for (const ly of [-hw - annexW, hw]) {
      xs.push(origin.x + lx * c - ly * s);
      zs.push(origin.z + lx * s + ly * c);
    }
  }
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

const ROAD_SPAWN_PT = roadPoint(97.5, 0.5);

export const ROAD = {
  /**
   * Where the moto-dop left her: on the curving road among the hamlet's last houses, south of the
   * bridge, facing up the bend (north, -Z) past the expanded offering shop, coffin shop and incense shop.
   */
  spawn: { x: ROAD_SPAWN_PT.x, y: 0.5, z: ROAD_SPAWN_PT.z, yaw: roadNorthYaw(97.5) },
  /** Inside the ruined wayside temple nave, for resumes. */
  shop: { x: -8.8, y: 1.15, z: -0.4, yaw: -Math.PI / 2 },
  bounds: { minX: -52, maxX: 42, minZ: -44, maxZ: 106 },
  /** The ruined wayside temple footprint (main nave + north/south chapels), for the notebook map. */
  house: { minX: -18.4, maxX: -5.0, minZ: -8.6, maxZ: 7.8, upper: 1.41 },
  /**
   * The roofed rooms Sora can stand in: the ruined wayside temple (nave, raised sanctum, north
   * reliquary chapel, south scripture cloister) and the three expanded ritual shops.
   */
  rooms: [
    { minX: -18.0, maxX: -7.0, minZ: -4.8, maxZ: 4.0 },
    { minX: -13.5, maxX: -8.2, minZ: -8.5, maxZ: -4.6 }, // North reliquary chapel
    { minX: -13.5, maxX: -8.2, minZ: 3.8, maxZ: 7.7 }, // South scripture cloister
    shopRoomBox(60.5, -1, -0.015, 3.15, 4.2, 2.6), // Chheang Ly's expanded incense & candle shop
    shopRoomBox(76.5, -1, 0.015, 3.25, 4.4, 2.6), // Sok Heng's expanded Khmer coffin shop
    shopRoomBox(84.5, 1, -0.015, 3.15, 4.2, 2.6), // Meng Hour's expanded offering shop
  ],
  gate: { x: -20, z: -36.2 },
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
