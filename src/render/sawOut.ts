import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export interface FloorHole {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A vertex while it is being cut: its place along the cut, and all its attributes. */
interface Corner {
  at: number;
  data: number[];
}

/** The part of a convex polygon on one side of `limit`. */
function clip(polygon: Corner[], limit: number, keepBelow: boolean): Corner[] {
  const kept: Corner[] = [];
  const inside = (c: Corner) => (keepBelow ? c.at <= limit : c.at >= limit);
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    if (inside(a)) kept.push(a);
    if (inside(a) !== inside(b)) {
      const t = (limit - a.at) / (b.at - a.at);
      kept.push({ at: limit, data: a.data.map((v, k) => v + (b.data[k] - v) * t) });
    }
  });
  return kept;
}

/**
 * Saws `hole` (world metres) out of boards or joists that run along `axis`: every piece
 * lying in the hole across the grain is cut off at its two ends. Seen from above the cut
 * ends are open, so something has to line the hole.
 */
export function sawOut(mesh: Mesh, axis: "x" | "z", hole: FloorHole): void {
  const indices = mesh.getIndices();
  const kinds = mesh.getVerticesDataKinds().filter((kind) => !kind.startsWith("matrices"));
  const buffers = kinds.map((kind) => ({
    kind,
    size: mesh.getVertexBuffer(kind)?.getSize() ?? 3,
    data: mesh.getVerticesData(kind) ?? [],
  }));
  const positions = buffers.find((b) => b.kind === VertexBuffer.PositionKind)?.data;
  if (!indices || !positions) return;
  const world = mesh.computeWorldMatrix(true);
  const [from, to] = axis === "x" ? [hole.minX, hole.maxX] : [hole.minZ, hole.maxZ];
  const [near, far] = axis === "x" ? [hole.minZ, hole.maxZ] : [hole.minX, hole.maxX];

  const out: number[][] = buffers.map(() => []);
  const triangles: number[] = [];
  let count = 0;
  const emit = (polygon: Corner[]) => {
    for (let k = 1; k + 1 < polygon.length; k++) triangles.push(count, count + k, count + k + 1);
    for (const corner of polygon) {
      let offset = 0;
      buffers.forEach(({ size }, b) => {
        for (let k = 0; k < size; k++) out[b].push(corner.data[offset + k]);
        offset += size;
      });
      count++;
    }
  };
  for (let i = 0; i < indices.length; i += 3) {
    let across = 0;
    const corners: Corner[] = [0, 1, 2].map((k) => {
      const v = indices[i + k];
      const p = Vector3.TransformCoordinates(
        new Vector3(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]),
        world,
      );
      across += (axis === "x" ? p.z : p.x) / 3;
      const data: number[] = [];
      for (const b of buffers)
        for (let n = 0; n < b.size; n++) data.push(b.data[v * b.size + n] ?? 0);
      return { at: p[axis], data };
    });
    if (across <= near || across >= far) emit(corners);
    else {
      const before = clip(corners, from, true);
      const after = clip(corners, to, false);
      if (before.length > 2) emit(before);
      if (after.length > 2) emit(after);
    }
  }
  mesh.makeGeometryUnique();
  mesh.setIndices([]);
  buffers.forEach(({ kind, size }, b) => {
    mesh.removeVerticesData(kind);
    mesh.setVerticesData(kind, new Float32Array(out[b]), false, size);
  });
  mesh.setIndices(triangles, count);
  mesh.refreshBoundingInfo();
}
