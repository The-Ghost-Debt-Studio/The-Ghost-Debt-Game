import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import {
  capturePlant,
  plantCopies,
  type PlantCopy,
  type PlantTemplate,
} from "@/render/plantCopies";
import { roadCurveYaw, roadOffset, roadPoint } from "./road/roadCurve";

/**
 * The forest floor grown thicker round what the area scripts planted (the user, Dec 15, 2026:
 * "deeply focus on environment, props, items, forest"). Ferns, aroids, nettles and shrubs
 * seldom stand alone on a tropical floor: each authored plant (`undergrowth_<kind>_<n>`,
 * tools/areas/ep2_area_road.py and ep2_area_vault.py understory()) gets a few smaller
 * companions of its own kind or its neighbours', a step or so off, where the ground is free.
 * The same scanned plants as Episode 1's forest, merged per material in cells and dropped
 * past a short distance, so the floor fills where the lamp reaches without the far forest
 * costing more.
 */

/** The authored plants: their kind is the clump's. */
const AUTHORED = /^undergrowth_(fern|shrub|anthurium|calathea|nettle|weed)_\d+$/;

/** The authored litter: seedlings come up by fallen bark, branches, roots and stumps too. */
const LITTER =
  /^(bark_debris_01|dry_branches_medium_01|single_root|tree_stump_0\d|dead_tree_trunk)/;

/** What may not have a plant inside it: anything solid that is not itself a plant or the ground. */
const PLANT_OR_SOFT =
  /flora_|leaf|leaves|grass|fern|bark|moss|litter|root|branch|banyan|bamboo|banana|palm|vine|liana|fog|mist|water|puddle|sky|glow|flame|_fx|smoke/i;

export interface UndergrowthPlan {
  /** False where nothing new may grow: paths, the road, swept yards. */
  keepClear: (x: number, z: number) => boolean;
  /** Companions per authored plant, on average. */
  perPlant: number;
  /** Seedlings per piece of authored litter, on average. */
  perLitter: number;
  seed: number;
}

/** A solid's footprint and height span (world metres). */
interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

const CELL = 4;

/** The area's solid things (buildings, props, colliders, interactables) hashed by 4 m cells. */
function solids(container: AssetContainer): Map<string, Box[]> {
  const grid = new Map<string, Box[]>();
  const add = (box: Box) => {
    for (let cx = Math.floor(box.x0 / CELL); cx <= Math.floor(box.x1 / CELL); cx++)
      for (let cz = Math.floor(box.z0 / CELL); cz <= Math.floor(box.z1 / CELL); cz++) {
        const key = `${cx},${cz}`;
        const list = grid.get(key);
        if (list) list.push(box);
        else grid.set(key, [box]);
      }
  };
  for (const mesh of container.meshes) {
    if (!mesh.getTotalVertices() || authoredPlant(mesh)) continue;
    // Fallen trunks and stumps are wood, but nothing grows out of the middle of one.
    const solid =
      /^col_|^interact_/.test(mesh.name) ||
      /dead_tree_trunk|tree_stump/.test(mesh.material?.name ?? "");
    if (!solid && (!mesh.material || PLANT_OR_SOFT.test(mesh.material.name))) continue;
    mesh.computeWorldMatrix(true);
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    // The ground and the far forest's sheets are too broad to be a thing standing on it;
    // a pebble too low to show through a fern.
    if (hi.x - lo.x > 14 || hi.z - lo.z > 14 || hi.y - lo.y < 0.12) continue;
    add({ x0: lo.x - 0.3, x1: hi.x + 0.3, z0: lo.z - 0.3, z1: hi.z + 0.3, y0: lo.y, y1: hi.y });
  }
  for (const node of container.transformNodes)
    if (/^interact_/.test(node.name)) {
      const p = node.getAbsolutePosition();
      add({ x0: p.x - 1.2, x1: p.x + 1.2, z0: p.z - 1.2, z1: p.z + 1.2, y0: p.y - 1, y1: p.y + 2 });
    }
  return grid;
}

function blocked(grid: Map<string, Box[]>, x: number, y: number, z: number): boolean {
  const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  if (!list) return false;
  for (const b of list)
    if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > y + 0.05 && b.y0 < y + 1.2)
      return true;
  return false;
}

/** The authored plant a mesh belongs to (the files group them under an axes node), or null. */
function authoredPlant(node: Node): Node | null {
  for (let n: Node | null = node; n; n = n.parent) if (AUTHORED.test(n.name)) return n;
  return null;
}

/** The thing a mesh belongs to as the area script placed it: the node just inside the axes. */
function placedThing(node: Node): Node {
  let n = node;
  while (n.parent && !/axes$|^__root__$/.test(n.parent.name)) n = n.parent;
  return n;
}

/**
 * Grows companions round the area's authored undergrowth (call in loadArea's beforeBatch,
 * while the plants are still apart). Returns the merged meshes it adds.
 */
export function thickenUndergrowth(
  scene: Scene,
  container: AssetContainer,
  plan: UndergrowthPlan,
): Mesh[] {
  if (plan.perPlant <= 0 && plan.perLitter <= 0) return [];
  const random = seededRandom(plan.seed);
  // A plant's kind, or null for litter (whose seedlings are any kind).
  const parents: { kind: string | null; x: number; y: number; z: number }[] = [];
  const templates = new Map<string, PlantTemplate[]>();
  const seen = new Set<Node>();
  for (const mesh of container.meshes) {
    const node = authoredPlant(mesh) ?? placedThing(mesh);
    if (seen.has(node)) continue;
    seen.add(node);
    if (!(node instanceof TransformNode)) continue;
    const kind = AUTHORED.exec(node.name)?.[1];
    if (!kind) {
      if (LITTER.test(node.name)) {
        const p = node.getAbsolutePosition();
        parents.push({ kind: null, x: p.x, y: p.y, z: p.z });
      }
      continue;
    }
    const p = node.getAbsolutePosition();
    parents.push({ kind, x: p.x, y: p.y, z: p.z });
    // A few of each kind, spread over the list, as the shapes to copy.
    const list = templates.get(kind) ?? [];
    if (list.length < 3 && random() < 0.35) {
      const template = capturePlant(node);
      if (template) list.push(template);
      templates.set(kind, list);
    }
  }
  const kinds = [...templates.keys()].filter((k) => templates.get(k)?.length);
  if (!kinds.length) return [];
  const grid = solids(container);
  const copies: PlantCopy[] = [];
  for (const parent of parents) {
    const per = parent.kind ? plan.perPlant : plan.perLitter;
    const count = Math.floor(per * (0.4 + random() * 1.2) + random());
    for (let i = 0; i < count; i++) {
      const a = random() * Math.PI * 2;
      const r = 0.55 + random() * 0.85;
      const x = parent.x + Math.cos(a) * r;
      const z = parent.z + Math.sin(a) * r;
      if (!plan.keepClear(x, z) || blocked(grid, x, parent.y, z)) continue;
      // Mostly its own kind (a fern's spores land by the fern), sometimes another's.
      const kind =
        parent.kind && random() < 0.65 && templates.get(parent.kind)?.length
          ? parent.kind
          : kinds[Math.floor(random() * kinds.length)];
      const from = templates.get(kind)!;
      copies.push({
        template: from[Math.floor(random() * from.length)],
        x,
        // Sunk a little: the ground a step off is never quite level with the parent's foot.
        y: parent.y - 0.04,
        z,
        yaw: random() * Math.PI * 2,
        scale: 0.5 + random() * 0.4,
        flex: 1.3,
      });
    }
  }
  if (import.meta.env.DEV)
    console.info(
      `[Ep2Undergrowth] ${copies.length} plants round ${parents.length} plants and litter`,
    );
  // 16 m cells keep every merged vertex buffer well under WebGPU's mapped staging limit,
  // and 26 m drops companions cleanly in the dark night mist.
  return plantCopies(scene, "ep2_undergrowth", copies, 16, 26);
}

/** Metres from (x, z) to the segment a–b. */
export function segmentDistance(
  x: number,
  z: number,
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

/** Metres from (x, z) to the nearest leg of a path. */
export function pathDistance(
  x: number,
  z: number,
  path: readonly (readonly [number, number])[],
): number {
  let best = Infinity;
  for (let i = 0; i + 1 < path.length; i++)
    best = Math.min(best, segmentDistance(x, z, path[i], path[i + 1]));
  return best;
}

/** Metres from (x, z) to a rectangle (x0, x1, z0, z1), 0 inside it. */
function rectDistance(x: number, z: number, r: readonly [number, number, number, number]): number {
  return Math.hypot(Math.max(r[0] - x, 0, x - r[1]), Math.max(r[2] - z, 0, z - r[3]));
}

type Path = readonly (readonly [number, number])[];
export type Obb = readonly [number, number, number, number, number];

/** Metres from (x, z) to an oriented box (cx, cz, yaw, hx, hz), 0 inside it. */
export function obbDistance(x: number, z: number, obb: Obb): number {
  const [cx, cz, yaw, hx, hz] = obb;
  const dx = x - cx,
    dz = z - cz;
  const c = Math.cos(-yaw),
    s = Math.sin(-yaw);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.hypot(Math.max(Math.abs(lx) - hx, 0), Math.max(Math.abs(lz) - hz, 0));
}

function shopPad(
  z: number,
  side: -1 | 1,
  eyaw: number,
  hw: number,
  rearD: number,
  annexW: number,
): Obb {
  const p = roadPoint(z, side * 7.12);
  const yaw = roadCurveYaw(z) + (side < 0 ? 0 : Math.PI) + eyaw;
  const x0 = -3.25 - rearD - 0.55,
    x1 = 2.65;
  const y0 = -hw - annexW - 0.55,
    y1 = hw + 0.65;
  const lx = (x0 + x1) * 0.5,
    ly = (y0 + y1) * 0.5;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [p.x + lx * c - ly * s, p.z + lx * s + ly * c, yaw, (x1 - x0) * 0.5, (y1 - y0) * 0.5];
}

function hamletPad(
  z: number,
  lateral: number,
  flipEast: boolean,
  shiftLocalX: number,
  hx: number,
  hz: number,
): Obb {
  const p = roadPoint(z, lateral);
  const yaw = roadCurveYaw(z) + (flipEast ? Math.PI : 0);
  return [p.x + shiftLocalX * Math.cos(yaw), p.z + shiftLocalX * Math.sin(yaw), yaw, hx, hz];
}

/** The forest path west of the road (tools/areas/ep2_area_road.py PATH). */
export const ROAD_PATH: Path = [
  [-19.6, -3.0],
  [-20.6, -6.8],
  [-19.2, -11.4],
  [-18.6, -15.4],
  [-21.0, -18.8],
  [-23.0, -22.8],
  [-22.0, -27.6],
  [-20.6, -31.4],
  [-20.0, -35.3],
];

/** The Neak Ta roadside spirit house along the curved east shoulder (ep2_area_road.py SPIRIT). */
export const ROAD_SPIRIT = roadPoint(11.0, 6.2);

/** Oriented swept earth pads matching `tools/areas/ep2_area_road.py PAD_OBBS`. */
export const ROAD_PAD_OBBS: readonly Obb[] = [
  [-11.8, -0.4, 0, 8.6, 9.2], // Preah Vihear Chas (cruciform ruined wayside temple + N/S chapels)
  shopPad(60.5, -1, -0.015, 3.15, 4.2, 2.6), // Chheang Ly expanded incense & candle shop
  shopPad(76.5, -1, 0.015, 3.25, 4.4, 2.6), // Sok Heng expanded Khmer coffin shop
  shopPad(84.5, 1, -0.015, 3.15, 4.2, 2.6), // Meng Hour expanded offering shop
  hamletPad(92.0, -13.0, false, 1.2, 4.8, 4.4), // West lived-in stilt house
  hamletPad(68.5, 12.6, false, -1.0, 4.6, 4.2), // East abandoned stilt house
];

/** The road: thick jungle floor everywhere outside the curving road, verges, path, swept yards, shrine and wall. */
export const ROAD_FLOOR: UndergrowthPlan = {
  keepClear: (x, z) =>
    Math.abs(roadOffset(x, z)) >= 4.7 &&
    pathDistance(x, z, ROAD_PATH) >= 1.35 &&
    ROAD_PAD_OBBS.every((pad) => obbDistance(x, z, pad) >= 2.4) &&
    !(x > 4.2 && x < 22.0 && z > -17.5 && z < 7.5) && // Keep Stupa Garden clean of jungle undergrowth!
    !(x > -16.5 && x < -4.5 && z > -19.5 && z < -8.5) &&
    Math.hypot(x - ROAD_SPIRIT.x, z - ROAD_SPIRIT.z) >= 2.8 &&
    !(Math.abs(z + 36.2) < 0.8 && x < -4),
  perPlant: 1.25,
  perLitter: 0,
  seed: 6203,
};

/** The scripture house's path and the yard's aisles (tools/areas/ep2_area_vault.py PATH, AISLES). */
const VAULT_PATHS: Path[] = [
  [
    [0.0, -17.6],
    [0.0, -13.5],
    [-1.5, -9.0],
    [-3.0, -4.0],
    [-3.0, 1.0],
  ],
  [
    [-26.0, 1.0],
    [3.0, 1.0],
  ],
  [
    [-26.0, 9.6],
    [5.0, 9.6],
  ],
  [
    [3.0, 1.0],
    [7.0, 8.0],
  ],
];
/** The path to the memory clearing's shrine (ep2_area_vault.py MEM_PATH). */
const MEMORY_PATH: Path = [
  [80.0, 15.0],
  [79.4, 8.0],
  [80.6, 1.0],
  [80.0, -5.6],
];

/** The scripture house: its walls and porch, the swept stupa yard, the sala, the paths, the tower; the shrine's clearing. */
export const VAULT_FLOOR: UndergrowthPlan = {
  keepClear: (x, z) =>
    x < 50
      ? rectDistance(x, z, [-7.1, 7.1, -39.6, -16.5]) >= 0.6 &&
        rectDistance(x, z, [-27.0, 4.0, -13.0, 16.5]) >= 1.0 &&
        rectDistance(x, z, [7.0, 17.0, 3.0, 13.0]) >= 2.0 &&
        VAULT_PATHS.every((path) => pathDistance(x, z, path) >= 2.0) &&
        Math.hypot(x + 22.0, z + 2.0) >= 4.2
      : Math.hypot(x - 80.0, z + 7.0) >= 3.6 &&
        pathDistance(x, z, MEMORY_PATH) >= 2.2 &&
        Math.hypot(x - 80.0, z - 10.0) >= 2.6,
  perPlant: 1.4,
  perLitter: 1.6,
  seed: 6211,
};
