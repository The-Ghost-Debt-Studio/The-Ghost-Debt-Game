import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { seededRandom } from "@/audio/synth";
import { FoliageWind } from "@/render/FoliageWind";
import type { WindState } from "@/render/wind";
import { TAXI_HOUSES, TAXI_HOUSE_YARD, type TaxiObstacle } from "./taxiForest";
import { TAXI_PADDY_WATER, taxiRoadPoint } from "./taxiMotion";

/**
 * The village's rice field, carried along the road. Its rice, dried mud and banks wear the
 * materials of the village's own file, and are laid out as that file's were: the rice by
 * tools/areas/village_review.py `rice`, the mud and the banks by village_fields.py.
 */
const RICE = "M_paddy_rice_full";
const MUD = "M_paddy_floor";
const BANK = "M_paddy_bund_mud";
/** A hill as the village plants it: three crossed cards of one of the atlas' four hills. */
const HILL = { spacing: 0.27, width: 0.78, height: 1.2, cells: 4, cards: 3 } as const;
/** Hills are planted two by two: one copy of the planted patch is this far across. */
const PATCH = HILL.spacing * 2;
/** A bank's cross-section: (metres from its middle, height). */
const BANK_PROFILE = [
  [-0.46, -0.03],
  [-0.3, 0.1],
  [-0.14, 0.19],
  [0, 0.21],
  [0.14, 0.19],
  [0.3, 0.1],
  [0.46, -0.03],
] as const;
/** Metres of mud one width of the picture covers, on the floor and on the banks. */
const MUD_TILE = 2.2;
const BANK_TILE = 2;

/** Where the fields begin beside the road, how far the rice is planted hill by hill, and their end. */
const BAND = { edge: 5.8, near: 13, mid: 33, far: 132 } as const;
/** The fields run on behind where the ride starts, so that nobody looking back sees them stop. */
const ALONG = { from: -130, hills: -60, to: 148 } as const;
/** The village's plots are about 6.8 by 6.2 m; beyond the hills the plots are drawn larger. */
const PLOT = { across: 6.8, along: 6.2, farAcross: 19.8 } as const;
/** The mud stands just clear of the flood that the road and the shops' stilts stand in. */
export const TAXI_PADDY_FLOOR = TAXI_PADDY_WATER + 0.06;
const CHUNK = 24;

/** The banks' lines: those along the road by how far out they run, and those across. */
export const TAXI_BANKS = {
  lanes: [
    ...Array.from({ length: 5 }, (_, i) => BAND.edge + PLOT.across * i),
    ...Array.from({ length: 5 }, (_, i) => BAND.mid + PLOT.farAcross * (i + 1)),
  ],
  cross: Array.from(
    { length: Math.floor((ALONG.to - ALONG.from) / PLOT.along) + 1 },
    (_, i) => ALONG.from + PLOT.along * i,
  ),
} as const;
/** Rice stands this far back from a bank's middle. */
const BANK_ROOM = 0.42;

const nearestTo = (at: number, start: number, step: number) =>
  Math.abs(at - start - Math.round((at - start) / step) * step);

/** Is this spot on one of the banks between the plots? */
export function onTaxiBank(lateral: number, along: number, room = BANK_ROOM): boolean {
  const out = Math.abs(lateral);
  return (
    TAXI_BANKS.lanes.some((lane) => Math.abs(lane - out) < room) ||
    (out < BAND.mid && nearestTo(along, ALONG.from, PLOT.along) < room)
  );
}

/** A two by two patch of hills in the route's frame. */
export interface RicePatch {
  lateral: number;
  along: number;
  x: number;
  z: number;
  yaw: number;
  /** How much broader than the village's the patch is, and how tall. */
  width: number;
  height: number;
  /** Which way and how far it is laid over: the storms have flattened a patch here and there. */
  lean: readonly [number, number];
  band: "near" | "mid";
}

/**
 * The rice near enough to be seen hill by hill: rows at the village's spacing over every plot,
 * between the shops and behind them, clear of the banks, the farmhouses' yards and whatever else
 * already stands there. Past the first plots the same hills are set wider. `density` opens the rows.
 */
export function layoutTaxiRice(
  obstacles: readonly TaxiObstacle[],
  density = 1,
  seed = 6241901,
): RicePatch[] {
  const random = seededRandom(seed);
  const patches: RicePatch[] = [];
  const spread = 1 / Math.sqrt(density);
  /** Flattened by the storms: (across, along, reach, which way), up to two in a plot. */
  const lodged = new Map<string, [number, number, number, number][]>();
  const lodgedIn = (side: number, lateral: number, along: number) => {
    const lane = Math.floor((Math.abs(lateral) - BAND.edge) / PLOT.across),
      row = Math.floor((along - ALONG.from) / PLOT.along);
    const key = `${side},${lane},${row}`;
    let spots = lodged.get(key);
    if (!spots) {
      const own = seededRandom(seed + side * 7 + lane * 131 + row * 17);
      spots = Array.from({ length: Math.floor(own() * 3) }, () => [
        side * (BAND.edge + PLOT.across * lane + 1 + own() * (PLOT.across - 2)),
        ALONG.from + PLOT.along * row + 1 + own() * (PLOT.along - 2),
        0.7 + own() * 0.8,
        own() * Math.PI * 2,
      ]);
      lodged.set(key, spots);
    }
    return spots;
  };
  const plant = (band: "near" | "mid", from: number, to: number, broad: number) => {
    const pitch = PATCH * spread * broad;
    for (const side of [-1, 1])
      for (let out = from; out < to; out += pitch)
        for (let z: number = ALONG.hills; z < ALONG.to - 0.6; z += pitch) {
          const lateral = side * (out + (random() - 0.5) * 0.08),
            along = z + (random() - 0.5) * 0.08,
            missing = random() < 0.015,
            yaw = (Math.floor(random() * 4) * Math.PI) / 2 + (random() - 0.5) * 0.24,
            height = 0.94 + random() * 0.12;
          const lean: [number, number] = [(random() - 0.5) * 0.12, (random() - 0.5) * 0.12];
          if (missing || onTaxiBank(lateral, along, BANK_ROOM + PATCH * 0.25)) continue;
          if (
            TAXI_HOUSES.some(([l, a]) => Math.hypot(l - lateral, a - along) < TAXI_HOUSE_YARD - 1.5)
          )
            continue;
          const { x, z: pz } = taxiRoadPoint(lateral, along);
          if (obstacles.some((o) => (o.x - x) ** 2 + (o.z - pz) ** 2 < (o.r + 0.25) ** 2)) continue;
          for (const [l, a, reach, way] of lodgedIn(side, lateral, along)) {
            const f = 1 - Math.hypot(lateral - l, along - a) / reach;
            if (f <= 0) continue;
            lean[0] += Math.cos(way) * 1.5 * f;
            lean[1] += Math.sin(way) * 1.5 * f;
          }
          patches.push({
            lateral,
            along,
            x,
            z: pz,
            yaw,
            width: spread * broad,
            height,
            lean,
            band,
          });
        }
  };
  plant("near", BAND.edge + 0.75, BAND.near, 1);
  plant("mid", BAND.near, BAND.mid, 1.35);
  return patches;
}

class Geometry {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly heights: number[] = [];
  readonly indices: number[] = [];

  get count(): number {
    return this.positions.length / 3;
  }

  point(p: readonly number[], n: readonly number[], u: number, v: number): void {
    const size = Math.hypot(n[0], n[1], n[2]);
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0] / size, n[1] / size, n[2] / size);
    this.uvs.push(u, v);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  build(scene: Scene, name: string, material: Material, route: TransformNode): Mesh {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.uvs = this.uvs;
    data.indices = this.indices;
    data.applyToMesh(mesh);
    if (this.heights.length) mesh.setVerticesData("uv6", this.heights, false, 2);
    mesh.material = material;
    mesh.parent = route;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }
}

/** Two rows of two hills, each its own turn, height, lean and picture, as `rice` lays them. */
function ricePatch(random: () => number): Geometry {
  const g = new Geometry();
  const pictures = [0, 1, 2, 3];
  for (const [i, j] of [
    [-0.5, -0.5],
    [0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
  ]) {
    const cell = pictures.splice(Math.floor(random() * pictures.length), 1)[0];
    const tall = 0.86 + random() * 0.22,
      turn = random() * Math.PI;
    const x = i * HILL.spacing + (random() - 0.5) * 0.06,
      z = j * HILL.spacing + (random() - 0.5) * 0.06;
    const up = new Vector3((random() - 0.5) * 0.2, 1, (random() - 0.5) * 0.2)
      .normalize()
      .scaleInPlace(HILL.height * tall);
    for (let card = 0; card < HILL.cards; card++) {
      const a = turn + (card * Math.PI) / HILL.cards;
      const ax = Math.cos(a),
        az = Math.sin(a),
        half = (HILL.width * tall) / 2;
      const first = g.count;
      for (const [s, t] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 1],
      ])
        g.point(
          [x + ax * half * s + up.x * t, up.y * t, z + az * half * s + up.z * t],
          // The normals stand up out of the field, so that the whole of it takes the sky evenly.
          [ax * 0.3 * s, 0.6 + 0.4 * t, az * 0.3 * s],
          (cell + (s + 1) / 2) / HILL.cells,
          1 - t,
        );
      g.quad(first, first + 1, first + 2, first + 3);
    }
  }
  return g;
}

function plantPatches(
  scene: Scene,
  route: TransformNode,
  patches: readonly RicePatch[],
  shape: Geometry,
  material: Material,
): Mesh[] {
  const chunks = new Map<string, RicePatch[]>();
  for (const patch of patches) {
    const key = `${patch.band}_${patch.lateral < 0 ? "l" : "r"}_${Math.floor(patch.along / CHUNK)}`;
    const list = chunks.get(key);
    if (list) list.push(patch);
    else chunks.set(key, [patch]);
  }
  const matrix = new Matrix(),
    turn = new Quaternion(),
    lay = new Quaternion(),
    size = new Vector3(),
    at = new Vector3(),
    axis = new Vector3();
  const y = TAXI_PADDY_FLOOR - 0.04;
  return [...chunks].map(([key, list]) => {
    const mesh = shape.build(scene, `taxi_rice_${key}`, material, route);
    const matrices = new Float32Array(list.length * 16);
    const lo = new Vector3(Infinity, y - 0.1, Infinity),
      hi = new Vector3(-Infinity, y + 1.5, -Infinity);
    list.forEach((patch, i) => {
      const [lx, lz] = patch.lean;
      Quaternion.RotationYawPitchRollToRef(patch.yaw, 0, 0, turn);
      axis.set(lz, 0, -lx).normalize();
      Quaternion.RotationAxisToRef(axis, Math.atan(Math.hypot(lx, lz)), lay);
      lay.multiplyToRef(turn, turn);
      size.set(patch.width, patch.height, patch.width);
      at.set(patch.x, y, patch.z);
      Matrix.ComposeToRef(size, turn, at, matrix);
      matrix.copyToArray(matrices, i * 16);
      lo.x = Math.min(lo.x, patch.x - 1.4);
      lo.z = Math.min(lo.z, patch.z - 1.4);
      hi.x = Math.max(hi.x, patch.x + 1.4);
      hi.z = Math.max(hi.z, patch.z + 1.4);
    });
    mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
    // The pre-pass asks for where everything stood last frame.
    mesh.thinInstanceSetBuffer("previousMatrix", matrices, 16, true);
    mesh.setBoundingInfo(new BoundingInfo(lo, hi));
    mesh.metadata = { roadsideReach: "rice" };
    return mesh;
  });
}

const point3 = (lateral: number, along: number, y: number) => {
  const { x, z } = taxiRoadPoint(lateral, along);
  return [x, y, z] as const;
};

/** Past where one hill can be told from the next: the same hills, shoulder to shoulder in rows. */
function standRows(scene: Scene, route: TransformNode, material: Material, density: number) {
  const random = seededRandom(6241903);
  const meshes: Mesh[] = [];
  const chunk = CHUNK * 2,
    step = 4,
    picture = HILL.width * HILL.cells;
  for (const side of [-1, 1])
    for (let from: number = ALONG.from; from < ALONG.to; from += chunk) {
      const g = new Geometry();
      const to = Math.min(ALONG.to, from + chunk);
      for (
        let out = BAND.mid + 0.4;
        out < BAND.far;
        out += (0.5 + (out - BAND.mid) * 0.016) / density
      ) {
        if (TAXI_BANKS.lanes.some((lane) => Math.abs(lane - out) < BANK_ROOM)) continue;
        const shift = random();
        let previous = -1;
        for (let along = from; ; along = Math.min(to, along + step)) {
          const yard = TAXI_HOUSES.some(
            ([l, a]) => Math.hypot(l - side * out, a - along) < TAXI_HOUSE_YARD + 1,
          );
          const tall = HILL.height * (0.86 + random() * 0.22),
            lateral = side * (out + (random() - 0.5) * 0.3);
          const first = g.count;
          const u = along / picture + shift;
          const y = TAXI_PADDY_FLOOR - 0.04;
          g.point(point3(lateral, along, y), [0, 1, 0], u, 1);
          g.point(point3(lateral + side * 0.08, along, y + tall), [0, 1, 0], u, 0);
          g.heights.push(0, along * 0.21 + out * 0.13, tall, along * 0.21 + out * 0.13);
          if (previous >= 0 && !yard) g.quad(previous, first, first + 1, previous + 1);
          previous = yard ? -1 : first;
          if (along >= to) break;
        }
      }
      if (g.indices.length)
        meshes.push(
          g.build(scene, `taxi_rice_far_${side < 0 ? "l" : "r"}_${from}`, material, route),
        );
    }
  return meshes;
}

/** How far the mud is sunk under the flood: at its edge by the road, and round the shops' stilts. */
function sunk(lateral: number, along: number, obstacles: readonly TaxiObstacle[]): number {
  const { x, z } = taxiRoadPoint(lateral, along);
  let clear = Math.abs(lateral) - BAND.edge + 1.35;
  for (const o of obstacles) clear = Math.min(clear, Math.hypot(o.x - x, o.z - z) - o.r + 0.6);
  return 0.22 * (1 - Math.min(1, Math.max(0, clear / 0.9)));
}

/** The plots' dried mud. */
function layMud(
  scene: Scene,
  route: TransformNode,
  material: Material,
  obstacles: readonly TaxiObstacle[],
): Mesh[] {
  const meshes: Mesh[] = [];
  const lanes: number[] = [];
  for (let out: number = BAND.edge - 1.3; out < 17; out += 0.7) lanes.push(out);
  for (const out of [18, 22, 27, BAND.mid, 45, 60, 80, 105, BAND.far]) lanes.push(out);
  const chunk = CHUNK * 2;
  for (const side of [-1, 1])
    for (let from: number = ALONG.from; from < ALONG.to; from += chunk) {
      const g = new Geometry();
      const to = Math.min(ALONG.to, from + chunk);
      const steps = Math.ceil((to - from) / 0.8);
      for (let i = 0; i <= steps; i++)
        lanes.forEach((out, j) => {
          const along = from + ((to - from) * i) / steps;
          const uneven = 0.012 * Math.sin(out * 2.3 + along * 1.1) * Math.sin(along * 1.9);
          const y = TAXI_PADDY_FLOOR + uneven - sunk(side * out, along, obstacles);
          const p = point3(side * out, along, y);
          g.point(p, [0, 1, 0], p[0] / MUD_TILE, p[2] / MUD_TILE);
          if (i === 0 || j === 0) return;
          const at = i * lanes.length + j,
            back = at - lanes.length;
          if (side > 0) g.quad(back - 1, back, at, at - 1);
          else g.quad(back, back - 1, at - 1, at);
        });
      meshes.push(g.build(scene, `taxi_paddy_mud_${side}_${from}`, material, route));
    }
  return meshes;
}

/** The banks: low, crowned, a little crooked, broken off where something stands in their way. */
function raiseBanks(
  scene: Scene,
  route: TransformNode,
  material: Material,
  obstacles: readonly TaxiObstacle[],
): Mesh[] {
  const chunks = new Map<string, Geometry>();
  const size = CHUNK * 2;
  const random = seededRandom(6241905);
  const blocked = (lateral: number, along: number) => sunk(lateral, along, obstacles) > 0.12;
  /** One bank; `place` gives (lateral, along) at `t` metres along it, `s` metres to its side. */
  const raise = (
    length: number,
    step: number,
    place: (t: number, s: number) => readonly [number, number],
    across: boolean,
  ) => {
    const phase = [random() * 9, random() * 9, random() * 9];
    const ring = (g: Geometry, t: number) => {
      const wander = 0.07 * Math.sin(t * 0.6 + phase[0]) + 0.03 * Math.sin(t * 2.1 + phase[1]);
      BANK_PROFILE.forEach(([s, h], k) => {
        const wide = s * (1 + 0.12 * Math.sin(t * 1.7 + s * 5 + phase[2])) + wander;
        const [lateral, along] = place(t, wide);
        const p = point3(
          lateral,
          along,
          TAXI_PADDY_FLOOR + h * (0.9 + 0.1 * Math.sin(t * 0.9 + phase[1])),
        );
        const [s0, h0] = BANK_PROFILE[Math.max(0, k - 1)],
          [s1, h1] = BANK_PROFILE[Math.min(BANK_PROFILE.length - 1, k + 1)];
        const slope = -(h1 - h0) / (s1 - s0);
        const normal = across ? [0, 1, slope] : [slope * Math.sign(lateral), 1, 0];
        g.point(p, normal, p[0] / BANK_TILE, p[2] / BANK_TILE);
      });
    };
    for (let t = 0; t < length; t += step) {
      const next = Math.min(length, t + step);
      const [l0, a0] = place(t, 0),
        [l1, a1] = place(next, 0);
      if (blocked(l0, a0) || blocked(l1, a1)) continue;
      const key = `${l0 < 0 ? "l" : "r"}_${Math.floor(a0 / size)}`;
      let g = chunks.get(key);
      if (!g) chunks.set(key, (g = new Geometry()));
      const first = g.count,
        n = BANK_PROFILE.length;
      ring(g, t);
      ring(g, next);
      for (let k = 0; k < n - 1; k++) {
        const a = first + k;
        if (l0 > 0 !== across) g.quad(a, a + 1, a + n + 1, a + n);
        else g.quad(a + 1, a, a + n, a + n + 1);
      }
    }
  };
  for (const side of [-1, 1]) {
    for (const lane of TAXI_BANKS.lanes)
      raise(
        ALONG.to - ALONG.from,
        lane > BAND.mid ? 3 : 0.7,
        (t, s) => [side * (lane + s), ALONG.from + t],
        false,
      );
    for (const along of TAXI_BANKS.cross)
      raise(BAND.mid - BAND.edge, 0.7, (t, s) => [side * (BAND.edge + t), along + s], true);
  }
  return [...chunks].map(([key, g]) => g.build(scene, `taxi_paddy_bank_${key}`, material, route));
}

/** The village's rice as Act I shows it (act1/ActOne.ts), swaying with the rest of the roadside. */
function villageRice(scene: Scene, wind: WindState): { hills: Material; rows: Material } | null {
  const rice = scene.getMaterialByName(RICE);
  if (!(rice instanceof PBRMaterial)) return null;
  rice.alphaCutOff = 0.34;
  rice.backFaceCulling = false;
  rice.twoSidedLighting = false;
  rice.roughness = 0.72;
  rice.specularIntensity = 0.22;
  const rows = rice.clone(`${RICE}_rows`);
  new FoliageWind(rice, wind, "grass", true);
  new FoliageWind(rows, wind, "grass", false);
  return { hills: rice, rows };
}

/** The fields on both sides of the road, under the moving `route`. */
export function buildTaxiPaddies(
  scene: Scene,
  route: TransformNode,
  wind: WindState,
  obstacles: readonly TaxiObstacle[],
  density: number,
): Mesh[] {
  const rice = villageRice(scene, wind),
    mud = scene.getMaterialByName(MUD),
    bank = scene.getMaterialByName(BANK);
  if (!rice || !mud || !bank) {
    console.warn("[TaxiPaddies] the village file has no rice field");
    return [];
  }
  const meshes = [
    ...plantPatches(
      scene,
      route,
      layoutTaxiRice(obstacles, density),
      ricePatch(seededRandom(6241904)),
      rice.hills,
    ),
    ...standRows(scene, route, rice.rows, density),
    ...layMud(scene, route, mud, obstacles),
    ...raiseBanks(scene, route, bank, obstacles),
  ];
  // glTF faces run clockwise, and so do these, to wear the file's materials.
  for (const mesh of meshes) mesh.sideOrientation = Material.ClockWiseSideOrientation;
  return meshes;
}
