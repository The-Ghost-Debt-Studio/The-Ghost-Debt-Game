/**
 * The old forest behind the farm (Dec 2026): where the paling fence has lost its rails in
 * the north-west corner a trail winds out between the trees to a small clearing, and the
 * abandoned shrine stands there. Babylon x/z, metres. Nothing here imports the village's
 * plan, so its ground, mist and mud can all ask where the trail runs.
 */

/** The way through the farm's west fence: between the two posts whose rails are gone. */
export const FENCE_GAP = { x: -44, minZ: -53.72, maxZ: -51.84 } as const;

/** The trail's bends, from inside the fence to the edge of the clearing. */
export const TRAIL_POINTS: readonly (readonly [number, number])[] = [
  [-41.5, -52.7],
  [-44, -52.78],
  [-47, -52.35],
  [-50.5, -52.3],
  [-54.5, -51.95],
  [-58.5, -51.8],
  [-62.5, -53.6],
  [-66.2, -57.8],
  [-71, -61],
  [-76.5, -61.4],
  [-81.5, -64.2],
  [-83.6, -69.4],
  [-81.6, -74.8],
  [-82.4, -79],
];

/** The clearing at the trail's end. */
export const CLEARING = { x: -84, z: -82.6, r: 6 } as const;

/** Half the width Sora can walk along the trail (m); the trodden line is narrower. */
export const TRAIL_HALF = 1.9;

/** Half the width of the trodden line itself. */
export const TRODDEN_HALF = 0.5;

/** The forest's own ground reaches this far past where she can walk (m). */
export const FOREST_REACH = 17;

/** Everything of the forest lies in here; beyond it the distances below are only a bound. */
export const FOREST_BOUNDS = { minX: -108, maxX: -41, minZ: -106, maxZ: -34 } as const;

/** A trail point every half metre or so, on a curve through the bends. */
function sample(points: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 0.6));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const curve = (j: 0 | 1) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([curve(0), curve(1)]);
    }
  }
  const last = points[points.length - 1];
  out.push([last[0], last[1]]);
  return out;
}

export const TRAIL: readonly (readonly [number, number])[] = sample(TRAIL_POINTS);

/** Metres walked from the trail's start to each point of `TRAIL`. */
const ALONG: readonly number[] = TRAIL.reduce<number[]>((sum, p, i) => {
  const q = TRAIL[i - 1];
  sum.push(q ? sum[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]) : 0);
  return sum;
}, []);

export const TRAIL_LENGTH = ALONG[ALONG.length - 1];

/** The nearest point of the trail's line: how far off it is, and how far along. */
export function trailNear(x: number, z: number): { distance: number; along: number } {
  let distance = Infinity,
    along = 0;
  for (let i = 1; i < TRAIL.length; i++) {
    const [a, b] = [TRAIL[i - 1], TRAIL[i]];
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
    const d = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
    if (d < distance) {
      distance = d;
      along = ALONG[i - 1] + t * (ALONG[i] - ALONG[i - 1]);
    }
  }
  return { distance, along };
}

/** The point `s` metres along the trail, and the way it runs there (unit). */
export function trailAt(s: number): { x: number; z: number; dx: number; dz: number } {
  const at = Math.max(0, Math.min(TRAIL_LENGTH, s));
  let i = 1;
  while (i < TRAIL.length - 1 && ALONG[i] < at) i++;
  const [a, b] = [TRAIL[i - 1], TRAIL[i]];
  const l = ALONG[i] - ALONG[i - 1] || 1;
  const t = (at - ALONG[i - 1]) / l;
  return {
    x: a[0] + (b[0] - a[0]) * t,
    z: a[1] + (b[1] - a[1]) * t,
    dx: (b[0] - a[0]) / l,
    dz: (b[1] - a[1]) / l,
  };
}

/** How far (x, z) lies outside the forest's bounds; 0 inside them. */
function offBounds(x: number, z: number): number {
  const b = FOREST_BOUNDS;
  return Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
}

/** Metres to the trail's centre line (a lower bound well away from the forest). */
export function trailDistance(x: number, z: number): number {
  const off = offBounds(x, z);
  return off > 0 ? off + FOREST_REACH : trailNear(x, z).distance;
}

/**
 * Metres to where Sora can walk in the forest: the trail's width and the clearing.
 * Negative inside it.
 */
export function forestDistance(x: number, z: number): number {
  const off = offBounds(x, z);
  if (off > 0) return off + FOREST_REACH;
  return Math.min(
    trailNear(x, z).distance - TRAIL_HALF,
    Math.hypot(x - CLEARING.x, z - CLEARING.z) - CLEARING.r,
  );
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 0–1: how much of the ground here is the old forest's dry floor, not the open fields. */
export function forestShare(x: number, z: number): number {
  return 1 - smoothstep(FOREST_REACH - 4, FOREST_REACH, forestDistance(x, z));
}

/**
 * 0–1: how deep in the trees Sora is: 0 at the fence, 1 from about halfway along the
 * trail on. The night goes quiet and dark by it.
 */
export function forestDepth(x: number, z: number): number {
  if (x > FENCE_GAP.x || forestDistance(x, z) > 2) return 0;
  return smoothstep(4, 34, trailNear(x, z).along);
}

/**
 * The forest floor past the authored terrain: root-heaved, a little hollow where feet once
 * went, and rising all the way to the clearing, which stands on the highest ground.
 */
export function forestHeight(x: number, z: number): number {
  const { distance, along } = trailNear(x, z);
  const clear = Math.hypot(x - CLEARING.x, z - CLEARING.z);
  const rise = 0.62 * smoothstep(22, TRAIL_LENGTH, along);
  const heave =
    0.1 * Math.sin(x * 0.52 + 0.7) * Math.cos(z * 0.46 - 1.1) +
    0.05 * Math.sin(x * 1.13 - z * 0.81 + 2.2);
  const trodden = 0.07 * (1 - smoothstep(0.2, 1.5, distance));
  // Level where the shrine stands, and banked up under the trees round it.
  const level = 1 - smoothstep(CLEARING.r - 2.5, CLEARING.r + 0.5, clear);
  const bank = 0.35 * smoothstep(0.5, 6, Math.min(distance - TRAIL_HALF, clear - CLEARING.r));
  return 0.06 + rise + heave * (1 - 0.85 * level) - trodden * (1 - level) + bank;
}
