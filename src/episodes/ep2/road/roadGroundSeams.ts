import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { GROUND_MATERIALS } from "./roadGround";

/**
 * Closes the hairline cracks along the road's ground seams. The authored ground is one surface
 * cut into a mesh per material (forest floor, road, ditch, yard: tools/areas/ep2_area_road.py),
 * and the asset pipeline's meshopt step quantizes each mesh's positions on a grid of its own
 * extent (~1.3 cm over 200 m), so a seam vertex the two sides share lands a few millimetres
 * apart on each, and the sky showed through the zig-zag seams as thin pale lines. Each seam
 * vertex is snapped back onto its partner, so the ground is watertight again.
 *
 * Runs on the loaded area before batching (areaLoader beforeBatch). Returns the vertices moved.
 */
const CELL = 0.05;
/** Twice the quantization error of the largest ground mesh; distinct vertices lie decimetres apart. */
const NEAR = 0.025;

export function weldGroundSeams(container: AssetContainer): number {
  const ground = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && !!m.material && GROUND_MATERIALS.includes(m.material.name),
  );
  if (ground.length < 2) return 0;
  const reps: number[] = []; // x, y, z world positions of the first copy of each vertex
  const grid = new Map<string, number[]>();
  const key = (cx: number, cz: number) => `${cx},${cz}`;
  const world = new Vector3();
  const local = new Vector3();
  let moved = 0;
  ground.forEach((mesh, order) => {
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) return;
    const toWorld = mesh.computeWorldMatrix(true);
    const toLocal = Matrix.Invert(toWorld);
    let changed = false;
    for (let i = 0; i < pos.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], toWorld, world);
      const cx = Math.floor(world.x / CELL);
      const cz = Math.floor(world.z / CELL);
      let hit = -1;
      // The first mesh's vertices are all distinct: it only seeds the grid.
      if (order > 0) {
        search: for (let dx = -1; dx <= 1; dx++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (const r of grid.get(key(cx + dx, cz + dz)) ?? []) {
              if (
                Math.abs(reps[r] - world.x) < NEAR &&
                Math.abs(reps[r + 2] - world.z) < NEAR &&
                Math.abs(reps[r + 1] - world.y) < NEAR * 2
              ) {
                hit = r;
                break search;
              }
            }
          }
        }
      }
      if (hit < 0) {
        const r = reps.length;
        reps.push(world.x, world.y, world.z);
        const k = key(cx, cz);
        const cell = grid.get(k);
        if (cell) cell.push(r);
        else grid.set(k, [r]);
        continue;
      }
      if (reps[hit] === world.x && reps[hit + 1] === world.y && reps[hit + 2] === world.z) continue;
      Vector3.TransformCoordinatesFromFloatsToRef(
        reps[hit],
        reps[hit + 1],
        reps[hit + 2],
        toLocal,
        local,
      );
      pos[i] = local.x;
      pos[i + 1] = local.y;
      pos[i + 2] = local.z;
      changed = true;
      moved++;
    }
    if (changed) {
      mesh.setVerticesData(VertexBuffer.PositionKind, pos, false);
      mesh.refreshBoundingInfo();
    }
  });
  return moved;
}
