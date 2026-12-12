import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** Anything thick enough to stand behind: an upright cylinder of leaves. */
export interface LeafScreen {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly bottom: number;
  readonly top: number;
}

type Point = { readonly x: number; readonly y: number; readonly z: number };

/** Leaves thin out towards their tips: this much of a plant's spread really hides something. */
const DENSE = 0.62;

/**
 * Notes the big plants among `meshes`, by the material of their `leaves`. It has to be done before they are merged and uploaded: the
 * graphics card keeps the only copy of them after that, and a ray goes straight through.
 */
export function leafScreens(meshes: readonly AbstractMesh[], leaves: RegExp): LeafScreen[] {
  const screens: LeafScreen[] = [];
  for (const mesh of meshes) {
    if (
      !leaves.test(mesh.material?.name ?? "") ||
      !mesh.isEnabled() ||
      mesh.getTotalVertices() === 0
    )
      continue;
    mesh.computeWorldMatrix(true);
    const { centerWorld: c, extendSizeWorld: half } = mesh.getBoundingInfo().boundingBox;
    if (half.y < 0.6) continue;
    const radius = Math.min(2.2, ((half.x + half.z) / 2) * DENSE);
    screens.push({ x: c.x, z: c.z, radius, bottom: c.y - half.y, top: c.y + half.y });
  }
  return screens;
}

/** Does the line from `a` to `b` go through one of them? */
export function behindLeaves(a: Point, b: Point, screens: readonly LeafScreen[]): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const flat = dx * dx + dz * dz;
  return screens.some((s) => {
    const k = flat > 0 ? ((s.x - a.x) * dx + (s.z - a.z) * dz) / flat : 0;
    const at = Math.max(0, Math.min(1, k));
    const y = a.y + (b.y - a.y) * at;
    if (y < s.bottom || y > s.top) return false;
    return Math.hypot(a.x + dx * at - s.x, a.z + dz * at - s.z) < s.radius;
  });
}
