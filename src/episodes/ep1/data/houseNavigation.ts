import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { COFFIN } from "./funeral";
import { HUNT_OBSTACLES, type GroundObstacle } from "./hunt";
import { HOUSE_FLOOR } from "./houseWalls";
import { doorwayPath, throughDoorways } from "./walker";

/**
 * One way round the whole house for whatever follows Sora through it: its rooms by their
 * doorways, its four stairs, and the ground under and round it between the posts. A ghost
 * on this never takes a wall, a floor or a post (December 2026; before, each pursuit knew
 * only the front stairs, and flew through the boards when Sora went back up).
 * Babylon space, metres; the boxes are the level's own colliders (`col_*`).
 */

/** The ground it knows: the farmyard inside its fence, and west to beyond the kitchen house. */
export const GROUND_AREA = { minX: -12.2, maxX: 33.2, minZ: -37.2, maxZ: -3.3 } as const;

const box = (minX: number, maxX: number, minZ: number, maxZ: number): GroundObstacle => ({
  minX,
  maxX,
  minZ,
  maxZ,
});
const post = (x: number, z: number, r = 0.2) => box(x - r, x + r, z - r, z + r);

export const GROUND_OBSTACLES: readonly GroundObstacle[] = [
  ...HUNT_OBSTACLES,
  // The front block's posts, its stairs, and the coffin on its bier.
  ...[-6, -3, 0, 3, 6].flatMap((x) => [-10, -14, -18].map((z) => post(x, z))),
  box(-9.04, -5.96, -11.34, -10.16),
  box(COFFIN.x - 1.3, COFFIN.x + 1.3, COFFIN.z - 0.65, COFFIN.z + 0.65),
  // The yard: bench, cart, rice pounder, straw, firewood, pole, water jars.
  box(-4.19, -3.02, -9, -8.51),
  box(-12.31, -8.33, -22.23, -17.4),
  box(-11.3, -8.7, -6.5, -4.5),
  box(10.08, 11.92, -9.92, -8.08),
  box(11.75, 12.35, -6.6, -4.2),
  box(-4.29, -4.11, -3.69, -3.51),
  box(-6.11, -2.9, -36, -34.96),
  // The west fence, with its two gaps, and the kitchen house's posts.
  box(12.42, 12.58, -6.28, -2.92),
  box(12.42, 12.58, -35.48, -8.32),
  ...[20, 22.67, 25.33, 28].flatMap((x) =>
    [-15.65, -17.98, -20.32, -22.65].map((z) => post(x, z, 0.14)),
  ),
];

/** A stair as a ghost takes it: from its head, through any landing, to its foot. */
export interface StairLink {
  readonly id: "front" | "rear" | "trapdoor" | "kitchen" | "attic";
  /** Head first. */
  readonly points: readonly Vector3[];
  readonly from: Level;
  readonly to: Level;
}
export type Level = "attic" | "house" | "ground";

const F = HOUSE_FLOOR;
const ATTIC_FLOOR = 5.27;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export const STAIRS: readonly StairLink[] = [
  { id: "front", points: [v(-5.5, F, -10.75), v(-9.4, 0, -10.75)], from: "house", to: "ground" },
  { id: "rear", points: [v(-2.75, F, -33.45), v(-2.75, 0, -29.6)], from: "house", to: "ground" },
  {
    id: "trapdoor",
    points: [v(2.35, F, -13.1), v(2.35, F, -12.3), v(2.35, 0, -12.3), v(2.35, 0, -11.2)],
    from: "house",
    to: "ground",
  },
  { id: "kitchen", points: [v(27.2, F, -19.1), v(29.8, 0, -19.1)], from: "house", to: "ground" },
  {
    id: "attic",
    points: [
      v(4.6, ATTIC_FLOOR, -18.2),
      v(5.38, ATTIC_FLOOR, -18.5),
      v(5.38, 3.08, -21.4),
      v(3.7, F, -21.4),
    ],
    from: "attic",
    to: "house",
  },
];

export const levelOf = (at: { y: number }): Level =>
  at.y > 4.2 ? "attic" : at.y > 1.35 ? "house" : "ground";

/** How close to a stair's line counts as being on it. */
const ON_STAIR = 0.95;
const STEP = 0.35;
const RADIUS = 0.3;

const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const length = (points: readonly Vector3[]) => {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += Vector3.Distance(points[i - 1], points[i]);
  return sum;
};

/** Does the segment a-b (on the plan) pass within `r` of the box? */
function hits(b: GroundObstacle, a: Vector3, c: Vector3, r: number): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [p, d, lo, hi] of [
    [a.x, c.x - a.x, b.minX - r, b.maxX + r],
    [a.z, c.z - a.z, b.minZ - r, b.maxZ + r],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const u = (lo - p) / d;
    const w = (hi - p) / d;
    t0 = Math.max(t0, Math.min(u, w));
    t1 = Math.min(t1, Math.max(u, w));
    if (t0 >= t1) return false;
  }
  return true;
}

/** The ground between the posts: a grid search, then pulled straight. */
export class GroundNavigation {
  private readonly width = Math.floor((GROUND_AREA.maxX - GROUND_AREA.minX) / STEP) + 1;
  private readonly depth = Math.floor((GROUND_AREA.maxZ - GROUND_AREA.minZ) / STEP) + 1;
  private readonly open: boolean[] = [];

  constructor(private readonly obstacles: readonly GroundObstacle[] = GROUND_OBSTACLES) {
    for (let i = 0; i < this.width * this.depth; i++) this.open.push(this.walkable(this.cell(i)));
  }

  inside(at: { x: number; z: number }): boolean {
    const a = GROUND_AREA;
    return at.x >= a.minX && at.x <= a.maxX && at.z >= a.minZ && at.z <= a.maxZ;
  }

  walkable(at: Vector3, r = RADIUS): boolean {
    return !this.obstacles.some(
      (b) => at.x > b.minX - r && at.x < b.maxX + r && at.z > b.minZ - r && at.z < b.maxZ + r,
    );
  }

  clear(a: Vector3, b: Vector3, r = RADIUS): boolean {
    return !this.obstacles.some((o) => hits(o, a, b, r));
  }

  private cell(i: number): Vector3 {
    return v(
      GROUND_AREA.minX + (i % this.width) * STEP,
      0,
      GROUND_AREA.minZ + Math.floor(i / this.width) * STEP,
    );
  }

  /** The open cell nearest to `at`. */
  private nearest(at: Vector3): number {
    const cx = Math.round((at.x - GROUND_AREA.minX) / STEP);
    const cz = Math.round((at.z - GROUND_AREA.minZ) / STEP);
    let best = -1;
    let distance = Infinity;
    for (let ring = 0; ring < 14 && best < 0; ring++)
      for (let dz = -ring; dz <= ring; dz++)
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const x = Math.max(0, Math.min(this.width - 1, cx + dx));
          const z = Math.max(0, Math.min(this.depth - 1, cz + dz));
          const i = z * this.width + x;
          if (!this.open[i]) continue;
          const d = flat(this.cell(i), at);
          if (d < distance) {
            distance = d;
            best = i;
          }
        }
    return best;
  }

  /** From `from` to `to`, not counting `from`. Off the known ground she simply comes straight. */
  path(from: Vector3, to: Vector3): Vector3[] {
    const goal = v(to.x, 0, to.z);
    if (!this.inside(from) || !this.inside(to) || this.clear(from, goal)) return [goal];
    const start = this.nearest(from);
    const end = this.nearest(to);
    if (start < 0 || end < 0) return [goal];
    const cost = new Float32Array(this.open.length).fill(Infinity);
    const previous = new Int32Array(this.open.length).fill(-1);
    const endAt = this.cell(end);
    const heap: [number, number][] = [[0, start]];
    cost[start] = 0;
    const push = (item: [number, number]) => {
      let i = heap.push(item) - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= heap[i][0]) break;
        [heap[parent], heap[i]] = [heap[i], heap[parent]];
        i = parent;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const done = new Uint8Array(this.open.length);
    while (heap.length) {
      const [, i] = pop();
      if (done[i]) continue;
      done[i] = 1;
      if (i === end) break;
      const x = i % this.width;
      const z = Math.floor(i / this.width);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = x + dx;
          const nz = z + dz;
          if (nx < 0 || nx >= this.width || nz < 0 || nz >= this.depth) continue;
          const n = nz * this.width + nx;
          if (!this.open[n] || done[n]) continue;
          // Never cut a corner.
          if (dx && dz && (!this.open[i + dx] || !this.open[i + dz * this.width])) continue;
          const c = cost[i] + Math.hypot(dx, dz) * STEP;
          if (c >= cost[n]) continue;
          cost[n] = c;
          previous[n] = i;
          push([c + flat(this.cell(n), endAt), n]);
        }
    }
    if (end !== start && previous[end] < 0) return [goal];
    const cells: Vector3[] = [];
    for (let i = end; i >= 0; i = previous[i]) cells.unshift(this.cell(i));
    cells.push(goal);
    const pulled: Vector3[] = [];
    let at = from;
    for (let i = 0; i < cells.length;) {
      let far = i;
      for (let k = cells.length - 1; k > i; k--)
        if (this.clear(at, cells[k], RADIUS * 0.95)) {
          far = k;
          break;
        }
      pulled.push(cells[far]);
      at = cells[far];
      i = far + 1;
    }
    return pulled;
  }
}

let ground: GroundNavigation | null = null;
const groundNavigation = () => (ground ??= new GroundNavigation());

/** The nearest point of a stair's line, the leg it is on, and how far off it `at` is. */
function onStair(link: StairLink, at: Vector3): { leg: number; off: number } {
  let leg = 0;
  let off = Infinity;
  for (let i = 1; i < link.points.length; i++) {
    const a = link.points[i - 1];
    const d = link.points[i].subtract(a);
    const t = Math.max(0, Math.min(1, Vector3.Dot(at.subtract(a), d) / d.lengthSquared()));
    const distance = Vector3.Distance(at, a.add(d.scale(t)));
    if (distance < off) {
      off = distance;
      leg = i;
    }
  }
  return { leg, off };
}

/** Part way up or down a stair (not merely standing at its head or foot). */
export function stairAt(at: Vector3): StairLink | null {
  for (const link of STAIRS) {
    const ends = [link.points[0].y, link.points.at(-1)!.y];
    if (at.y < Math.min(...ends) + 0.18 || at.y > Math.max(...ends) - 0.18) continue;
    if (onStair(link, at).off < ON_STAIR) return link;
  }
  return null;
}

/** Walks on one level. */
function across(level: Level, a: Vector3, b: Vector3): Vector3[] {
  if (level === "ground") return groundNavigation().path(a, b);
  if (level === "house") return doorwayPath(a, b);
  return [b.clone()];
}

/**
 * The way from `a` to `b`, wherever in the house or yard they are, not counting `a`.
 * `closed` are stairs nothing can use now (the trapdoor with its lid down).
 */
export function housePath(
  a: Vector3,
  b: Vector3,
  closed: readonly StairLink["id"][] = ["trapdoor"],
): Vector3[] {
  type Part = { level: Level; way: Vector3[]; at: Vector3 };
  // Leave a stair by either end; reach one by either end.
  const leaving = (at: Vector3): Part[] => {
    const link = stairAt(at);
    if (!link) return [{ level: levelOf(at), way: [], at }];
    const { leg } = onStair(link, at);
    const up = link.points.slice(0, leg).reverse();
    const down = link.points.slice(leg);
    return [
      { level: link.from, way: up.map((p) => p.clone()), at: up.at(-1)! },
      { level: link.to, way: down.map((p) => p.clone()), at: down.at(-1)! },
    ];
  };
  const linkA = stairAt(a);
  if (linkA && linkA === stairAt(b)) {
    const la = onStair(linkA, a).leg;
    const lb = onStair(linkA, b).leg;
    const between = la <= lb ? linkA.points.slice(la, lb) : linkA.points.slice(lb, la).reverse();
    return [...between.map((p) => p.clone()), b.clone()];
  }
  const arrivals = leaving(b).map((part) => ({
    level: part.level,
    at: part.at,
    way: part.way.length ? [...part.way.slice(0, -1).reverse(), b].map((p) => p.clone()) : [],
  }));
  let best: Vector3[] | null = null;
  let shortest = Infinity;
  const usable = STAIRS.filter((s) => !closed.includes(s.id));
  // At most: attic - house - ground, or down one stair and up another is never shorter.
  const search = (from: Part, used: readonly StairLink[], goal: (typeof arrivals)[number]) => {
    if (from.level === goal.level) {
      const way = [...from.way, ...across(from.level, from.at, goal.at), ...goal.way];
      const total = length([a, ...way]);
      if (total < shortest) {
        shortest = total;
        best = way;
      }
    }
    if (used.length >= 2) return;
    for (const link of usable) {
      if (used.includes(link)) continue;
      const down = link.from === from.level;
      if (!down && link.to !== from.level) continue;
      // Only towards the goal's level: two stairs for attic to ground, else one.
      const next = down ? link.to : link.from;
      const rank = { ground: 0, house: 1, attic: 2 } as const;
      const before = Math.abs(rank[from.level] - rank[goal.level]);
      if (Math.abs(rank[next] - rank[goal.level]) >= before) continue;
      const points = down ? link.points : [...link.points].reverse();
      // A quick lower bound before the ground is searched.
      if (length([a, ...from.way]) + flat(from.at, points[0]) > shortest) continue;
      search(
        {
          level: next,
          at: points.at(-1)!,
          way: [
            ...from.way,
            ...across(from.level, from.at, points[0]),
            ...points.slice(1).map((p) => p.clone()),
          ],
        },
        [...used, link],
        goal,
      );
    }
  };
  for (const start of leaving(a)) for (const goal of arrivals) search(start, [], goal);
  return best ?? [b.clone()];
}

/** The length of the way from `a` to `b` (m). */
export const houseDistance = (a: Vector3, b: Vector3, closed?: readonly StairLink["id"][]) =>
  length([a, ...housePath(a, b, closed)]);

/** Is anything solid between two points on the same level (or the same stair)? */
export function groundClear(a: Vector3, b: Vector3): boolean {
  return groundNavigation().clear(a, b, 0.02);
}

/** Nothing solid between two places: the same room, stair or stretch of ground. */
export function openBetween(a: Vector3, b: Vector3): boolean {
  const level = levelOf(a);
  const stairA = stairAt(a);
  const stairB = stairAt(b);
  if (level !== levelOf(b) || stairA || stairB)
    return (!!stairA || !!stairB) && Math.abs(b.y - a.y) < 2 && Vector3.Distance(a, b) < 5;
  return level === "ground" ? groundClear(a, b) : throughDoorways(a, b);
}
