import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HOUSE_FLOOR, HOUSE_WALLS } from "./houseWalls";
import { crossing } from "./walker";

/** The rooms' ceiling (stilt_house.py): the walls stop here. */
const CEILING = 5.1;
/** The house's floor, its front and back blocks together. */
const FLOOR_PLAN = { minX: -8, maxX: 8, minZ: -34, maxZ: -11.5 } as const;
/** Openings in that floor: the trapdoor, the rear stairs and the recess under Sok's boards. */
const FLOOR_HOLES = [
  { minX: 1.9, maxX: 2.8, minZ: -12.9, maxZ: -11.8 },
  { minX: -3.2, maxX: -2.3, minZ: -33.8, maxZ: -30.1 },
  { minX: 5.8, maxX: 6.8, minZ: -25.8, maxZ: -24.9 },
] as const;

const within = (
  x: number,
  z: number,
  r: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;

/**
 * Does one of the house's walls, or its floor, stand between two points? Both are drawn
 * merged, where the interaction rays cannot pick them: without this Sora could use Sok's
 * journal through the corridor wall, or the altar's offerings from under the house.
 */
export function houseBetween(a: Vector3, b: Vector3): boolean {
  for (const wall of HOUSE_WALLS) {
    const s = crossing(wall, a, b);
    if (s === null) continue;
    const [pa, pb] = wall.along === "x" ? [a.z, b.z] : [a.x, b.x];
    const y = a.y + ((b.y - a.y) * (wall.at - pa)) / (pb - pa);
    if (y < HOUSE_FLOOR || y > CEILING) continue;
    if (!wall.gaps.some(([g0, g1]) => s > Math.min(g0, g1) && s < Math.max(g0, g1))) return true;
  }
  // Well above the floor on one side and below its boards on the other.
  const [low, high] = a.y < b.y ? [a, b] : [b, a];
  if (low.y > HOUSE_FLOOR - 0.1 || high.y < HOUSE_FLOOR + 0.1) return false;
  const t = (HOUSE_FLOOR - low.y) / (high.y - low.y);
  const x = low.x + (high.x - low.x) * t;
  const z = low.z + (high.z - low.z) * t;
  return within(x, z, FLOOR_PLAN) && !FLOOR_HOLES.some((hole) => within(x, z, hole));
}
