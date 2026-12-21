/**
 * What a cord pulled tight round a trunk lies on. It touches the bark where that stands out and
 * goes straight across every hollow between, so its line is the trunk's outline with the hollows
 * left out, at the very height it is tied.
 */
type Spot = readonly [number, number];

/** The trunk cut level at one height, as the tight cord goes round it. */
export interface GirthRing {
  readonly y: number;
  readonly hull: readonly Spot[];
}

export interface TrunkGirth {
  readonly x: number;
  readonly z: number;
  /** From the lowest to the highest. */
  readonly rings: readonly GirthRing[];
}

/** Triangles of bark, in the world: nine numbers each. */
export type BarkTriangles = ArrayLike<number>;

/** Where the plane at `y` cuts the triangles, no further than `reach` from the foot. */
export function sliceBark(
  triangles: BarkTriangles,
  y: number,
  foot: { x: number; z: number },
  reach: number,
): Spot[] {
  const cut: Spot[] = [];
  for (let i = 0; i + 8 < triangles.length; i += 9)
    for (let e = 0; e < 3; e++) {
      const a = i + e * 3;
      const b = i + ((e + 1) % 3) * 3;
      const [ay, by] = [triangles[a + 1], triangles[b + 1]];
      if (ay < y === by < y) continue;
      const t = (y - ay) / (by - ay);
      const x = triangles[a] + (triangles[b] - triangles[a]) * t;
      const z = triangles[a + 2] + (triangles[b + 2] - triangles[a + 2]) * t;
      if (Math.hypot(x - foot.x, z - foot.z) < reach) cut.push([x, z]);
    }
  return cut;
}

/** The points' convex outline, turning one way round. */
export function hullOf(points: readonly Spot[]): Spot[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const turn = (o: Spot, a: Spot, b: Spot) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (from: readonly Spot[]) => {
    const out: Spot[] = [];
    for (const p of from) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The girth between two heights, or null where the bark is not closed all the way round. */
export function trunkGirth(
  triangles: BarkTriangles,
  band: { from: number; to: number; rings: number },
  foot: { x: number; z: number },
  reach: number,
): TrunkGirth | null {
  const rings: GirthRing[] = [];
  for (let k = 0; k < band.rings; k++) {
    const y = band.from + ((band.to - band.from) * k) / Math.max(1, band.rings - 1);
    const hull = hullOf(sliceBark(triangles, y, foot, reach));
    if (hull.length < 5) return null;
    rings.push({ y, hull });
  }
  // The middle of the outline halfway up, by its sides' own lengths.
  const { hull } = rings[rings.length >> 1];
  let [x, z, round] = [0, 0, 0];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    const side = Math.hypot(b[0] - a[0], b[1] - a[1]);
    x += ((a[0] + b[0]) / 2) * side;
    z += ((a[1] + b[1]) / 2) * side;
    round += side;
  });
  const girth = { x: x / round, z: z / round, rings };
  // Every ring has to go round that middle.
  return rings.every((ring) => around(ring, girth, 0) && around(ring, girth, Math.PI))
    ? girth
    : null;
}

/** How far out the ring lies from the middle toward `angle` (radians from +x). */
function around(ring: GirthRing, middle: { x: number; z: number }, angle: number): number {
  const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
  const { hull } = ring;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = [hull[i][0] - middle.x, hull[i][1] - middle.z];
    const next = hull[(i + 1) % hull.length];
    const [ex, ez] = [next[0] - middle.x - ax, next[1] - middle.z - az];
    const across = dx * ez - dz * ex;
    if (Math.abs(across) < 1e-9) continue;
    const far = (ax * ez - az * ex) / across;
    const t = (ax * dz - az * dx) / across;
    if (far > 0 && t >= -1e-6 && t <= 1 + 1e-6) return far;
  }
  return 0;
}

/** How far from its middle a cord tied at `y` lies, toward `angle`. */
export function girthRadius(girth: TrunkGirth, angle: number, y: number): number {
  const { rings } = girth;
  const [low, high] = [rings[0].y, rings[rings.length - 1].y];
  const at = high > low ? ((y - low) / (high - low)) * (rings.length - 1) : 0;
  const k = Math.max(0, Math.min(rings.length - 1, at));
  const i = Math.min(rings.length - 1, Math.floor(k));
  const j = Math.min(rings.length - 1, i + 1);
  const a = around(rings[i], girth, angle);
  return a + (around(rings[j], girth, angle) - a) * (k - i);
}
