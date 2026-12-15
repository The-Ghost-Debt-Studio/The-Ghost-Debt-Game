import { CEILING, type StudioDoorId } from "./studioScares";

export interface StudioPoint {
  x: number;
  y: number;
  z: number;
}

interface StudioWall {
  /** Babylon Z plane of the wall's centreline (`z = -Blender_y`). */
  readonly z: number;
  /** Babylon X extent of the wall (`x = -Blender_x`). */
  readonly minX: number;
  readonly maxX: number;
  /** Doorway opening in this wall (Babylon X interval & top Y). */
  readonly door: {
    readonly id: StudioDoorId;
    readonly minX: number;
    readonly maxX: number;
    readonly topY: number;
  };
}

/**
 * Interior walls of Sora's 1932 Phnom Penh shophouse floor (`tools/areas/ep1_area_studio.py`
 * and `tools/areas/studio_bathroom.py`, converted via `x = -Bx, y = Bz, z = -By`):
 * - P1 (y = 6.00..6.12): timber partition between front studio and airwell/hall
 * - P2 (y = 9.12..9.27): masonry wall between airwell/hall and back bedroom
 * - P3 (y = 14.00..14.15): masonry wall between back bedroom and rear bathroom annex
 */
export const STUDIO_WALLS: readonly StudioWall[] = [
  {
    z: -6.06,
    minX: -4.45,
    maxX: 0.05,
    door: { id: "haunt_partition_door", minX: -1.15, maxX: -0.15, topY: 2.28 },
  },
  {
    z: -9.195,
    minX: -4.45,
    maxX: 0.05,
    door: { id: "haunt_bedroom_door", minX: -1.05, maxX: -0.15, topY: 2.28 },
  },
  {
    z: -14.075,
    minX: -4.45,
    maxX: 0.05,
    door: { id: "haunt_bath_door", minX: -2.86, maxX: -1.98, topY: 2.24 },
  },
];

/**
 * True if a solid interior wall (or closed room door) stands between `a` (Sora's eye) and `b`
 * (an interaction point). Studio walls are merged into unpickable static batches, so without
 * this check Sora could answer the hall telephone or grab the hanging lantern straight through
 * the timber partition from the front studio's bookshelf side.
 */
export function studioBetween(
  a: StudioPoint,
  b: StudioPoint,
  isDoorOpen: (id: StudioDoorId) => boolean = () => false,
): boolean {
  const dz = b.z - a.z;
  if (Math.abs(dz) < 1e-5) return false;
  for (const wall of STUDIO_WALLS) {
    const t = (wall.z - a.z) / dz;
    // Must cross strictly between the two endpoints (endpoints resting on the wall face itself
    // do not self-occlude unless they sit on the opposite side of the centreline).
    if (t <= 0.01 || t >= 0.99) continue;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x < wall.minX || x > wall.maxX || y < -0.1 || y > CEILING + 0.1) continue;
    const inDoorway = x > wall.door.minX && x < wall.door.maxX && y < wall.door.topY;
    if (!inDoorway) return true;
    // Inside a doorway: allow through when the door is open, and always allow targeting the
    // closed door leaf/handle itself (which sits within 11 cm of the wall's centreline).
    if (!isDoorOpen(wall.door.id) && Math.abs(b.z - wall.z) > 0.11) return true;
  }
  return false;
}

/**
 * Room-side guard for fixtures mounted flat against the north/airwell face of partition P1
 * (`interact_telephone` at z = -6.12 and `interact_lamp` at z = -6.24): Sora cannot reach
 * them from the front studio (`eye.z > -6.02`).
 */
export function studioTargetAllowedFrom(id: string, eye: StudioPoint): boolean {
  if (id === "interact_telephone" || id === "interact_lamp") {
    return eye.z <= -6.02;
  }
  return true;
}
