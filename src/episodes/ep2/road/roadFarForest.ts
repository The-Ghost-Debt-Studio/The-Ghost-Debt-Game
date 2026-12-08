import type { Scene } from "@babylonjs/core/scene";
import type { Material } from "@babylonjs/core/Materials/material";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { seededRandom } from "@/audio/synth";
import { buildFarTreeCards, type FarTreeCard } from "@/render/farTreeCards";
import { CARD_COLUMNS, CARD_ROWS } from "@/render/forestCards";
import type { WindState } from "@/render/wind";
import { GROUND_TILE } from "./roadGround";

/**
 * The road's world past its walls, as Episode 1's village carries its ground and forest on
 * into the fog (ForestBorder): the user, Dec 2026, "still see the blank wall for end of the
 * scene; please follow episode 1 (village scene)". The authored area
 * (tools/areas/ep2_area_road.py) stops at TERRAIN; past it the laterite road runs on north
 * and south between its ditches into the haze, the forest floor carries on either side, and
 * painted far trees (render/forestCards.ts) stand on it out past the fog, thickest along the
 * road's verges, until a stand of them closes over the road where it seems to bend away.
 * Sora is held well inside by the area's walls. Runtime X east, Z south, metres.
 */

/** The authored terrain's extent (ep2_area_road.py terrain(): xs, FAR_N, FAR_S). */
export const TERRAIN = { minX: -46, maxX: 30, minZ: -72, maxZ: 134 } as const;
/**
 * How far the world goes on: past where the camera draws (110 m) from anywhere Sora can
 * stand looking down the road (walls at z -44 and 104), and well out to either side.
 */
export const OUTER = { minX: -96, maxX: 80, minZ: -156, maxZ: 216 } as const;
/** Where the far trees close over the road, as if it bends away behind them. */
const ROAD_BENDS = { north: -122, south: 182 } as const;
/** The road's verges are kept clear of far trees to this distance from its centre line. */
const VERGE = 7.4;
/** The pagoda's back wall (ep2_area_road.py WALL_Z): north of it the road lies at the pagoda's level. */
const WALL_Z = -36.2;

/** The road's cross-section (ep2_area_road.py ROAD_PROFILE): distance from centre, height. */
const ROAD_PROFILE: readonly (readonly [number, number])[] = [
  [0.0, 0.4],
  [0.9, 0.398],
  [1.8, 0.388],
  [2.45, 0.375],
  [2.7, 0.365],
  [2.95, 0.352],
  [3.15, 0.34],
  [3.3, 0.3],
  [3.45, 0.22],
  [3.6, 0.12],
  [3.75, 0.045],
  [3.9, 0.02],
  [4.05, 0.012],
  [4.2, 0.02],
  [4.35, 0.045],
  [4.5, 0.11],
  [4.65, 0.165],
  [4.85, 0.19],
  [5.2, 0.18],
  [5.6, 0.12],
  [6.1, 0.05],
  [6.6, 0.0],
  [7.3, -0.03],
];

/** Texture tile sizes, metres (ep2_area_road.py materials(): road, ditch, floor). */
const TILE = { road: 1.8, ditch: 1.6, floor: 2.2 } as const;
type Kind = keyof typeof TILE;

function smooth(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function roadProfile(d: number): number {
  if (d <= 0) return ROAD_PROFILE[0][1];
  for (let i = 1; i < ROAD_PROFILE.length; i++) {
    const [d1, h1] = ROAD_PROFILE[i];
    if (d <= d1) {
      const [d0, h0] = ROAD_PROFILE[i - 1];
      return h0 + ((h1 - h0) * (d - d0)) / (d1 - d0);
    }
  }
  return ROAD_PROFILE[ROAD_PROFILE.length - 1][1];
}

/** The forest floor's swell (ep2_area_road.py forest_h). */
function forestHeight(x: number, z: number): number {
  return (
    0.16 * Math.sin(x * 0.13 + 1.1) * Math.cos(z * 0.11 - 0.4) +
    0.07 * Math.sin(x * 0.41 + z * 0.29 + 2.0) +
    0.04 * Math.sin(x * 0.97 - z * 0.83) -
    0.05
  );
}

/**
 * The ground's height past the authored terrain: ep2_area_road.py H() without its pads,
 * gully and footpath (none reach past TERRAIN), so the two meet along TERRAIN's edges.
 */
export function farGroundHeight(x: number, z: number): number {
  const d = Math.abs(x);
  const road = roadProfile(d);
  let h = road + (forestHeight(x, z) - road) * smooth(6.6, 9.5, d);
  if (z < WALL_Z) h += (0.06 - h) * smooth(WALL_Z + 0.6, WALL_Z - 1.4, z) * (1 - smooth(3, 5, d));
  return h;
}

function kindAt(x: number): Kind {
  const d = Math.abs(x);
  return d < 2.95 ? "road" : d < 5.4 ? "ditch" : "floor";
}

function insideTerrain(x: number, z: number): boolean {
  return x > TERRAIN.minX && x < TERRAIN.maxX && z > TERRAIN.minZ && z < TERRAIN.maxZ;
}

/** Grid lines: 2 m out in the forest, every point of the road's cross-section near it. */
function columns(): number[] {
  const xs = new Set<number>();
  for (let x = OUTER.minX; x <= OUTER.maxX + 1e-6; x += 2) xs.add(Math.round(x * 100) / 100);
  for (const [d] of ROAD_PROFILE) for (const s of [-1, 1]) xs.add(Math.round(s * d * 100) / 100);
  for (const d of [8, 8.75, 9.5, 10.5, 11.25]) for (const s of [-1, 1]) xs.add(s * d);
  return [...xs].sort((a, b) => a - b);
}

function rows(): number[] {
  const zs: number[] = [];
  for (let z = OUTER.minZ; z <= OUTER.maxZ + 1e-6; z += 2) zs.push(z);
  return zs;
}

/**
 * The ground past TERRAIN, one mesh per surface (road, ditch, forest floor) under the
 * area's own materials, UVs as the area's (x / tile, 1 - z / tile) so the textures run on
 * across the seam. With the blended ground (roadGround.ts) every surface takes its one material
 * and the area's one UV scale (`uvTile`), and the mask decides what lies where.
 */
export function buildFarGround(
  scene: Scene,
  materials: Record<Kind, Material | null>,
  uvTile?: number,
): Mesh[] {
  const xs = columns(),
    zs = rows();
  const parts = new Map<Kind, { positions: number[]; uvs: number[]; indices: number[] }>();
  for (let j = 0; j < zs.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i],
        x1 = xs[i + 1],
        z0 = zs[j],
        z1 = zs[j + 1];
      const cx = (x0 + x1) / 2,
        cz = (z0 + z1) / 2;
      if (insideTerrain(cx, cz)) continue;
      const kind = kindAt(cx);
      let part = parts.get(kind);
      if (!part) parts.set(kind, (part = { positions: [], uvs: [], indices: [] }));
      const v = part.positions.length / 3;
      for (const [x, z] of [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ]) {
        part.positions.push(x, farGroundHeight(x, z), z);
        const tile = uvTile ?? TILE[kind];
        part.uvs.push(x / tile, 1 - z / tile);
      }
      // Wound to face up in Babylon's left-handed space.
      part.indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
  const meshes: Mesh[] = [];
  for (const [kind, part] of parts) {
    const material = materials[kind];
    if (!material) continue;
    const mesh = new Mesh(`ep2_road_far_ground_${kind}`, scene);
    const data = new VertexData();
    data.positions = part.positions;
    data.uvs = part.uvs;
    data.indices = part.indices;
    const normals: number[] = [];
    VertexData.ComputeNormals(part.positions, part.indices, normals);
    data.normals = normals;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    mesh.freezeWorldMatrix();
    meshes.push(mesh);
  }
  return meshes;
}

/**
 * Lays the far trees: a forest all round past TERRAIN, thinning only a little with
 * distance, a close wall of them down either verge where the road runs on, and a stand
 * across the road where it seems to bend out of sight. About one tree per 18 m²
 * (Episode 1's border density), tall emergents standing over the canopy here and there.
 */
export function layoutRoadFarForest(seed = 6242271): FarTreeCard[] {
  const random = seededRandom(seed);
  const trees: FarTreeCard[] = [];
  const variants = CARD_COLUMNS * CARD_ROWS;
  const add = (x: number, z: number, tall: boolean, near = false) => {
    const height = tall ? 27 + random() * 9 : (near ? 17 : 15) + random() * 12;
    trees.push({
      x,
      y: farGroundHeight(x, z) - 0.3,
      z,
      yaw: random() * Math.PI,
      // Crowns about as wide as they are tall, so they overlap into one canopy.
      width: height * (tall ? 0.6 + random() * 0.25 : 0.75 + random() * 0.3),
      height,
      variant: Math.floor(random() * variants),
      cell: `${Math.floor(x / 40)},${Math.floor(z / 40)}`,
    });
  };
  const beyond = (z: number) => z < TERRAIN.minZ || z > TERRAIN.maxZ;
  const bent = (z: number) => z < ROAD_BENDS.north || z > ROAD_BENDS.south;
  const open = (x: number, z: number) =>
    !insideTerrain(x, z) && !(beyond(z) && !bent(z) && Math.abs(x) < VERGE);
  // How far a spot lies outside the authored terrain.
  const out = (x: number, z: number) =>
    Math.max(TERRAIN.minX - x, x - TERRAIN.maxX, TERRAIN.minZ - z, z - TERRAIN.maxZ, 0);
  const w = OUTER.maxX - OUTER.minX,
    h = OUTER.maxZ - OUTER.minZ;
  const scatter = (total: number, tall: boolean) => {
    for (let placed = 0, tries = 0; placed < total && tries < total * 30; tries++) {
      const x = OUTER.minX + random() * w,
        z = OUTER.minZ + random() * h;
      if (!open(x, z)) continue;
      // Thinner far out, where the haze has the trees anyway.
      if (!tall && random() < 0.5 * Math.min(1, out(x, z) / 70)) continue;
      add(x, z, tall);
      placed++;
    }
  };
  scatter(2500, false);
  scatter(200, true);
  // The forest's edge down either side of the road where it runs on: a close row behind
  // the ditch, a second one staggered behind it.
  for (const [from, to] of [
    [TERRAIN.maxZ, ROAD_BENDS.south],
    [ROAD_BENDS.north, TERRAIN.minZ],
  ])
    for (let z = from + 1; z < to; z += 2.6 + random() * 1.6)
      for (const side of [-1, 1]) {
        add(side * (VERGE + 0.4 + random() * 2.4), z + random() * 1.2, false, true);
        if (random() < 0.7)
          add(side * (VERGE + 3.5 + random() * 4), z + 1.3, random() < 0.12, true);
      }
  // Where the road bends away: trees across it, as on its outside curve.
  for (const [z0, z1] of [
    [ROAD_BENDS.south, ROAD_BENDS.south + 22],
    [ROAD_BENDS.north - 22, ROAD_BENDS.north],
  ])
    for (let z = z0; z < z1; z += 2.4 + random() * 1.4)
      for (let x = -VERGE - 1; x <= VERGE + 1; x += 2.8 + random() * 1.4)
        add(x + random() * 1.2, z + random() * 1.2, random() < 0.1, true);
  return trees;
}

/** The road's far world: its ground past TERRAIN and the far trees on it. */
export function buildRoadFarForest(
  scene: Scene,
  wind: WindState,
  blended: Material | null = null,
): Mesh[] {
  const ground = blended
    ? buildFarGround(scene, { road: blended, ditch: blended, floor: blended }, GROUND_TILE)
    : buildFarGround(scene, {
        road: scene.getMaterialByName("M_ep2_road_road"),
        ditch: scene.getMaterialByName("M_ep2_road_ditch"),
        floor: scene.getMaterialByName("M_ep2_road_floor"),
      });
  return [
    ...ground,
    ...buildFarTreeCards(scene, "ep2_road_far_forest", layoutRoadFarForest(), wind),
  ];
}
