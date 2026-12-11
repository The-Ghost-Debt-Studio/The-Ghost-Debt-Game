import type { GroundObstacle } from "../data/hunt";

/** A hunt jar's lid: 0.445 m across, 0.87 m up, on a jar 0.35 m to its widest point. */
export const LID_RADIUS = 0.2225;
export const LID_HALF_THICKNESS = 0.0125;
export const LID_SEATED = 0.8735;
/** How far it leans when it rests against the jar, its edge on the ground (radians). */
export const LID_LEAN = 1.2;
/** From the jar's axis to the middle of the resting lid. */
export const LID_REST_OUT = 0.465;
/** Seconds from lifting the lid to setting it down. */
export const LID_SECONDS = 1.15;

const ease = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Where the lid is while it comes off: up and clear of the lip, out to the side, then down
 * until its edge is on the ground and it leans on the jar. It used to stop in the air.
 *
 * @param ground height of the ground at the resting place, over the jar's own foot
 */
export function lidPose(opening: number, ground = 0): { out: number; up: number; lean: number } {
  const lift = ease(0, 0.26, opening);
  const over = ease(0.16, 0.66, opening);
  const down = ease(0.5, 1, opening);
  const rest =
    ground + Math.sin(LID_LEAN) * LID_RADIUS + Math.cos(LID_LEAN) * LID_HALF_THICKNESS + 0.002;
  // Out past the resting place while it is high, so that it clears the belly on the way down.
  const clear = Math.sin(Math.PI * ease(0.4, 1, opening)) * 0.14;
  return {
    out: over * LID_REST_OUT + clear,
    up: LID_SEATED + lift * 0.14 + (rest - LID_SEATED - 0.14) * down,
    lean: ease(0.3, 0.92, opening) * LID_LEAN,
  };
}

/**
 * The way the lid goes: as near as it can to straight away from whoever opens it, turned aside
 * where a post, a wall or another jar stands.
 */
export function lidDirection(
  at: { x: number; z: number },
  from: { x: number; z: number } | null,
  obstacles: readonly GroundObstacle[],
  area: { minX: number; maxX: number; minZ: number; maxZ: number },
): { x: number; z: number } {
  const first = from ? Math.atan2(at.z - from.z, at.x - from.x) : 0;
  const free = (a: number) => {
    const x = at.x + Math.cos(a) * LID_REST_OUT;
    const z = at.z + Math.sin(a) * LID_REST_OUT;
    const r = LID_RADIUS - 0.02;
    if (x - r < area.minX || x + r > area.maxX || z - r < area.minZ || z + r > area.maxZ)
      return false;
    return obstacles.every(
      (o) =>
        // The jar itself is among the obstacles.
        (at.x > o.minX && at.x < o.maxX && at.z > o.minZ && at.z < o.maxZ) ||
        x + r < o.minX ||
        x - r > o.maxX ||
        z + r < o.minZ ||
        z - r > o.maxZ,
    );
  };
  // Never toward the opener: at most a quarter turn and a bit either way.
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6])
    if (free(first + turn)) return { x: Math.cos(first + turn), z: Math.sin(first + turn) };
  return { x: Math.cos(first), z: Math.sin(first) };
}
