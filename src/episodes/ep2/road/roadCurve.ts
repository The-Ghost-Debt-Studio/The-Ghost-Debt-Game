/**
 * Shared curving road centerline for Episode 2 Scene I (The Road to Wat Prey Sre).
 *
 * Mirrors `tools/areas/ep2_road_curve.py` identically so the authored Blender terrain,
 * ground mask, shops, power poles, puddles, undergrowth, far forest, and runtime haunts
 * all follow the exact same winding rural Cambodian road.
 *
 * Runtime coordinates: X east, Z south, metres.
 */

const KNOTS: readonly (readonly [number, number, number])[] = [
  [-156.0, 22.0, -0.1],
  [-122.0, 17.5, -0.15],
  [-72.0, 10.5, -0.15],
  [-36.0, 5.0, -0.15],
  [-11.0, 0.9, -0.13],
  [-3.5, 0.0, 0.0],
  [2.5, 0.0, 0.0],
  [19.0, -3.2, 0.0],
  [37.2, 0.0, 0.0],
  [43.2, 0.0, 0.0],
  [55.0, 2.1, 0.18],
  [68.0, 3.9, 0.04],
  [78.0, 3.0, -0.18],
  [90.0, -0.4, -0.28],
  [104.0, -4.4, -0.26],
  [134.0, -11.5, -0.2],
  [216.0, -24.0, -0.12],
];

function segmentFor(z: number): number {
  let lo = 0;
  let hi = KNOTS.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (KNOTS[mid][0] <= z) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Road centerline X at runtime Z (metres). */
export function roadCenterX(z: number): number {
  const first = KNOTS[0];
  if (z <= first[0]) return first[1] + first[2] * (z - first[0]);
  const last = KNOTS[KNOTS.length - 1];
  if (z >= last[0]) return last[1] + last[2] * (z - last[0]);
  const i = segmentFor(z);
  const [z0, x0, m0] = KNOTS[i];
  const [z1, x1, m1] = KNOTS[i + 1];
  const h = z1 - z0;
  const t = (z - z0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * x0 +
    (t3 - 2 * t2 + t) * h * m0 +
    (-2 * t3 + 3 * t2) * x1 +
    (t3 - t2) * h * m1
  );
}

/** Derivative dx/dz of the road centerline at runtime Z. */
export function roadSlope(z: number): number {
  const first = KNOTS[0];
  if (z <= first[0]) return first[2];
  const last = KNOTS[KNOTS.length - 1];
  if (z >= last[0]) return last[2];
  const i = segmentFor(z);
  const [z0, x0, m0] = KNOTS[i];
  const [z1, x1, m1] = KNOTS[i + 1];
  const h = z1 - z0;
  const t = (z - z0) / h;
  const t2 = t * t;
  return (
    ((6 * t2 - 6 * t) / h) * x0 +
    (3 * t2 - 4 * t + 1) * m0 +
    ((-6 * t2 + 6 * t) / h) * x1 +
    (3 * t2 - 2 * t) * m1
  );
}

/** Signed perpendicular offset from the road centerline (metres; +east, -west). */
export function roadOffset(x: number, z: number): number {
  const dx = x - roadCenterX(z);
  const m = roadSlope(z);
  return dx / Math.hypot(1, m);
}

/** World (x, z) point at centerline station `z` shifted perpendicularly by `lateral` metres (+east, -west). */
export function roadPoint(z: number, lateral: number): { x: number; z: number } {
  const cx = roadCenterX(z);
  const m = roadSlope(z);
  const inv = 1 / Math.hypot(1, m);
  return { x: cx + lateral * inv, z: z - lateral * m * inv };
}

/** Plan rotation about vertical (radians), matching `ep2_road_curve.py:road_yaw`. */
export function roadCurveYaw(z: number): number {
  return -Math.atan(roadSlope(z));
}

/** Player look yaw facing north (-Z) along the road tangent at `z`. */
export function roadNorthYaw(z: number): number {
  const m = roadSlope(z);
  // Facing north is direction (-m, -1). In Babylon player yaw, forward = (sin(yaw), cos(yaw)).
  return Math.atan2(-m, -1);
}
