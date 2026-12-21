import { seededRandom } from "@/audio/synth";
import { PLAY, outside, type Layer, type Species } from "./forestBorder";
import {
  CLEARING,
  FENCE_GAP,
  TRAIL_LENGTH,
  forestDistance,
  trailAt,
  trailDistance,
} from "./oldForestPath";
import { GATE_ALONG } from "./shrineRite";

/**
 * What stands in the old forest behind the farm (data/oldForestPath): the giants, the
 * saplings and wild bananas between them, the undergrowth that closes the trail's sides,
 * the great fig behind the shrine, and the red thread somebody once led from tree to
 * tree, from the fence all the way to the shrine's doors.
 */

/** Where the shrine stands, at the far side of the clearing, and the way it looks. */
export const OLD_SHRINE = (() => {
  const x = -84.9,
    z = -85.3;
  const from = trailAt(TRAIL_LENGTH);
  return { x, z, yaw: Math.atan2(from.x - x, from.z - z) } as const;
})();

export interface ForestPlant {
  species: Species | "grass";
  layer: Layer;
  x: number;
  z: number;
  yaw: number;
  scale: number;
  /** 0–1, picks a template variant. */
  pick: number;
  /** Near enough to the trail to be drawn at full detail. */
  near: boolean;
  /** Blocks Sora. */
  solid: boolean;
  /** Order along the trail, for the trees the thread is led round. */
  thread?: number;
}

/** The fence corner's own trees and bananas, by their names in the area. */
export const CLEARED_TREES: readonly string[] = [
  // Two banana clumps that grew right in the way through.
  "treewall_banana_clump.112",
  "treewall_banana_clump.125",
];

/** The farm's tree whose roots lay over the shrine gate's right post, and hid its knots. */
export const GATE_TREE = "treewall_forest_tree_gn.223";

/** Trees of the farm's tree wall the thread is led round first, from the fence on. */
export const THREAD_WALL_TREES: readonly string[] = [
  "treewall_forest_tree_gn.166",
  "treewall_sugar_palm.034",
  "treewall_sugar_palm.035",
];

/** The thread runs on the trail's left as Sora walks in, so it never crosses her way. */
const THREAD_SIDE = 2.4;
const THREAD_FROM = 19.5;
const THREAD_STEP = 5.6;
/** Where it goes on round the clearing's rim, behind the shrine (radians from +x). */
const THREAD_RIM = [0.12, -0.82];

/** Trees, saplings and undergrowth of the forest; the same every time. */
export function layoutOldForest(options: {
  /** 0–1: how much of the undergrowth and the far trees is kept. */
  density: number;
  /** The farm's own trunks beyond the fence, left standing. */
  standing?: readonly { x: number; z: number }[];
  seed?: number;
}): ForestPlant[] {
  const random = seededRandom(options.seed ?? 20261220);
  const plants: ForestPlant[] = [];
  const trunks: { x: number; z: number; r: number }[] = (options.standing ?? []).map((t) => ({
    x: t.x,
    z: t.z,
    r: 1.1,
  }));
  const free = (x: number, z: number, r: number) =>
    trunks.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);
  const beyondFence = (x: number, z: number, margin: number) => outside(PLAY, x, z) > margin;

  // The trees the thread is tied round, set by hand: along the trail's left, then round
  // the clearing's rim to the shrine's back.
  const tied: { x: number; z: number }[] = [];
  for (let d = THREAD_FROM; d < TRAIL_LENGTH - 1; d += THREAD_STEP) {
    const at = trailAt(d);
    const x = at.x - at.dz * THREAD_SIDE,
      z = at.z + at.dx * THREAD_SIDE;
    if (forestDistance(x, z) > 0.42) tied.push({ x, z });
  }
  for (const a of THREAD_RIM)
    tied.push({
      x: CLEARING.x + Math.cos(a) * (CLEARING.r + 0.55),
      z: CLEARING.z + Math.sin(a) * (CLEARING.r + 0.55),
    });
  tied.forEach(({ x, z }, k) => {
    const tall = k % 2 === 0;
    plants.push({
      species: tall ? "broadleaf" : "young",
      layer: "canopy",
      x,
      z,
      yaw: random() * Math.PI * 2,
      scale: tall ? 0.7 + 0.14 * random() : 0.5 + 0.1 * random(),
      pick: random(),
      near: true,
      solid: true,
      thread: k,
    });
    trunks.push({ x, z, r: 0.9 });
  });

  // The old fig whose roots have closed in behind the shrine.
  const back = { x: -Math.sin(OLD_SHRINE.yaw), z: -Math.cos(OLD_SHRINE.yaw) };
  const fig = { x: OLD_SHRINE.x + back.x * 5.1, z: OLD_SHRINE.z + back.z * 5.1 };
  plants.push({
    species: "fig",
    layer: "canopy",
    ...fig,
    yaw: 0.6,
    scale: 0.82,
    pick: 0,
    near: true,
    solid: true,
  });
  trunks.push({ ...fig, r: 3 });

  const b = {
    minX: CLEARING.x - 24,
    maxX: FENCE_GAP.x,
    minZ: CLEARING.z - 22,
    maxZ: -36,
  };
  const grid = (
    spacing: number,
    place: (x: number, z: number, d: number, u: number) => void,
    reach: number,
  ) => {
    for (let gx = b.minX; gx <= b.maxX; gx += spacing)
      for (let gz = b.minZ; gz <= b.maxZ; gz += spacing) {
        const x = gx + (random() - 0.5) * spacing * 0.75,
          z = gz + (random() - 0.5) * spacing * 0.75,
          u = random();
        const d = forestDistance(x, z);
        if (d > reach) continue;
        place(x, z, d, u);
      }
  };

  // Giants: close along the trail, closer still round the clearing, so nothing is seen
  // between them but more trunks.
  grid(
    3.1,
    (x, z, d, u) => {
      if (d < 0.75 || !beyondFence(x, z, 2)) return;
      if (d > 7 && u > 0.45 + 0.5 * options.density) return;
      if (!free(x, z, 1.1)) return;
      const tall = random();
      plants.push({
        species: tall < 0.72 ? "broadleaf" : "young",
        layer: "canopy",
        x,
        z,
        yaw: random() * Math.PI * 2,
        scale: tall < 0.72 ? 0.68 + 0.42 * random() : 0.38 + 0.2 * random(),
        pick: random(),
        near: d < 3.4,
        solid: d < 2.4,
      });
      trunks.push({ x, z, r: 0.9 });
    },
    14.5,
  );

  // Saplings and, near the farm, wild bananas: they close the gaps between the trunks.
  grid(
    2.5,
    (x, z, d, u) => {
      if (d < 0.9 || !beyondFence(x, z, 1.6) || u > 0.35 + 0.55 * options.density) return;
      if (!free(x, z, 0.35)) return;
      const farm = outside(PLAY, x, z);
      const banana = farm < 26 && random() < 0.55 - farm * 0.018;
      if (banana && d < 1.6) return;
      plants.push({
        species: banana ? "banana" : "young",
        layer: "mid",
        x,
        z,
        yaw: random() * Math.PI * 2,
        scale: banana ? 0.55 + 0.35 * random() : 0.13 + 0.13 * random(),
        pick: random(),
        near: false,
        solid: false,
      });
      trunks.push({ x, z, r: banana ? 0.8 : 0.35 });
    },
    9,
  );

  // Undergrowth: thick along the trail's sides, thinning into the trodden line and left
  // off the bare earth before the shrine.
  grid(
    1.15,
    (x, z, d, u) => {
      if (!beyondFence(x, z, 0.4)) return;
      const clear = Math.hypot(x - CLEARING.x, z - CLEARING.z) - CLEARING.r;
      const off = Math.min(trailDistance(x, z), clear < 0 ? clear + CLEARING.r : Infinity);
      if (clear < -1.1 || off < 1.05) return;
      const thick = d < 0 ? 0.42 : d < 3 ? 0.92 : 0.5;
      if (u > thick * (0.3 + 0.7 * options.density)) return;
      const kind = random();
      const fern = kind < 0.46;
      plants.push({
        species: fern ? "fern" : kind < 0.6 ? "shrub" : "grass",
        layer: "under",
        x,
        z,
        yaw: random() * Math.PI * 2,
        scale: (fern ? 1.0 : 0.75) + (d < 0 ? 0.35 : 0.95) * random(),
        pick: random(),
        near: false,
        solid: false,
      });
    },
    5.5,
  );
  return plants.filter((plant) => plant.thread !== undefined || !beforeGate(plant));
}

/** How far round the place to stand before the gate each layer is kept back (m). */
const GATE_ROOM = { canopy: 3.7, mid: 3.4, under: 2.1 } as const;

/**
 * Whether a plant would hang over the gate or hide its knots. Taken out of the finished layout, so
 * that nothing else in the forest moves for it.
 */
function beforeGate({ x, z, layer }: ForestPlant): boolean {
  const room = GATE_ROOM[layer];
  return [GATE_ALONG - 1.4, GATE_ALONG].some((along) => {
    const at = trailAt(along);
    return Math.hypot(at.x - x, at.z - z) < room;
  });
}

/**
 * The line Sora cannot walk past in the forest: short straight runs that follow the
 * trail's width and the clearing's rim, closed but for the way in through the fence.
 */
export function forestWalls(step = 1): { ax: number; az: number; bx: number; bz: number }[] {
  const walls: { ax: number; az: number; bx: number; bz: number }[] = [];
  const maxX = FENCE_GAP.x - 0.6;
  const minX = CLEARING.x - CLEARING.r - 2,
    minZ = CLEARING.z - CLEARING.r - 2,
    maxZ = -46;
  const nx = Math.ceil((maxX - minX) / step),
    nz = Math.ceil((maxZ - minZ) / step);
  const at = (i: number, j: number) => ({ x: maxX - i * step, z: minZ + j * step });
  const value: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const p = at(i, j);
      value.push(forestDistance(p.x, p.z));
    }
  const v = (i: number, j: number) => value[i + j * (nx + 1)];
  // Marching squares: where the walkable edge crosses each square's sides.
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const corners = [
        [i, j],
        [i + 1, j],
        [i + 1, j + 1],
        [i, j + 1],
      ] as const;
      const cuts: { x: number; z: number }[] = [];
      for (let k = 0; k < 4; k++) {
        const [a, c] = [corners[k], corners[(k + 1) % 4]];
        const va = v(a[0], a[1]),
          vc = v(c[0], c[1]);
        if (va < 0 === vc < 0) continue;
        const t = va / (va - vc);
        const [pa, pc] = [at(a[0], a[1]), at(c[0], c[1])];
        cuts.push({ x: pa.x + (pc.x - pa.x) * t, z: pa.z + (pc.z - pa.z) * t });
      }
      for (let k = 0; k + 1 < cuts.length; k += 2)
        walls.push({ ax: cuts[k].x, az: cuts[k].z, bx: cuts[k + 1].x, bz: cuts[k + 1].z });
    }
  return walls;
}
