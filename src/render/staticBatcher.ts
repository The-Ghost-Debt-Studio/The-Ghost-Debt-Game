import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";

export interface BatchOptions {
  /** Size of the grid cells (m). Smaller cells cull better; larger cells mean fewer draw calls. */
  cellSize?: number;
  /** A different cell size for some meshes (scattered plants want larger cells). */
  cellSizeFor?: (mesh: Mesh) => number | undefined;
  /** Meshes to keep apart (for example, ones that must not cast shadows). Merged only with each other. */
  group?: (mesh: Mesh) => string;
  /** Batch in 2D (x, z) columns instead of 3D cubes so tall trees/buildings don't split across Y. */
  planar?: boolean;
  /** Custom cell key (e.g. Z-only slices along a driving route). Overrides cellSize/planar. */
  cellKeyFor?: (mesh: Mesh, centerX: number, centerY: number, centerZ: number) => string;
}

/**
 * Merges static meshes that share a material and a grid cell into one mesh.
 * This is the "merge by material where possible" rule (TDD section 11): far
 * fewer draw calls, while cells stay small enough for camera and shadow-face
 * culling to skip what is out of view or out of a light's range.
 * Meshes with physics bodies are left alone. Returns the resulting meshes; each
 * has `metadata.batchGroup` set to its group name.
 */
export function mergeStaticMeshes(meshes: readonly Mesh[], options: BatchOptions): Mesh[] {
  const groups = new Map<string, Mesh[]>();
  const groupNames = new Map<string, string>();
  for (const mesh of meshes) {
    if (
      mesh.isDisposed() ||
      !mesh.material ||
      mesh.physicsBody ||
      mesh.skeleton ||
      mesh.morphTargetManager ||
      mesh.getTotalVertices() === 0
    )
      continue;
    mesh.computeWorldMatrix(true);
    const c = mesh.getBoundingInfo().boundingSphere.centerWorld;
    let cell: string;
    if (options.cellKeyFor) {
      cell = options.cellKeyFor(mesh, c.x, c.y, c.z);
    } else {
      const size = options.cellSizeFor?.(mesh) ?? options.cellSize ?? 14;
      cell = options.planar
        ? `${Math.floor(c.x / size)},${Math.floor(c.z / size)}`
        : `${Math.floor(c.x / size)},${Math.floor(c.y / size)},${Math.floor(c.z / size)}`;
    }
    // Only meshes with the same vertex attributes can merge (a lightmapped mesh has a
    // second UV set; a decimated library mesh may lack tangents).
    const kinds = mesh.getVerticesDataKinds().sort().join(",");
    const groupName = options.group?.(mesh) ?? "";
    const key = `${mesh.material.uniqueId}|${cell}|${groupName}|${kinds}`;
    groupNames.set(key, groupName);
    let list = groups.get(key);
    if (!list) groups.set(key, (list = []));
    list.push(mesh);
  }

  /** Keep merged vertex buffers well below WebGPU's mappedAtCreation staging limit. */
  const MAX_BATCH_VERTS = 120_000;
  const merged: Mesh[] = [];
  for (const [key, list] of groups) {
    const batchGroup = groupNames.get(key) ?? "";
    // Split oversized cells into vertex-bounded chunks while keeping small cells as a single draw.
    const chunks: Mesh[][] = [];
    let cur: Mesh[] = [];
    let verts = 0;
    for (const m of list) {
      const mv = m.getTotalVertices();
      if (cur.length > 0 && verts + mv > MAX_BATCH_VERTS) {
        chunks.push(cur);
        cur = [];
        verts = 0;
      }
      cur.push(m);
      verts += mv;
    }
    if (cur.length > 0) chunks.push(cur);

    for (let ci = 0; ci < chunks.length; ci++) {
      const chunk = chunks[ci];
      if (chunk.length < 2) {
        chunk[0].metadata = { ...(chunk[0].metadata as object | null), batchGroup };
        chunk[0].isPickable = false;
        chunk[0].freezeWorldMatrix();
        chunk[0].doNotSyncBoundingInfo = true;
        merged.push(chunk[0]);
        continue;
      }
      const receiveShadows = chunk.some((m) => m.receiveShadows);
      const result = Mesh.MergeMeshes(chunk, true, true);
      if (!result) continue;
      result.name = chunks.length > 1 ? `batch_${key}_c${ci}` : `batch_${key}`;
      result.metadata = { batchGroup };
      result.receiveShadows = receiveShadows;
      result.isPickable = false;
      result.freezeWorldMatrix();
      result.doNotSyncBoundingInfo = true;
      merged.push(result);
    }
  }
  return merged;
}

export interface RigidMergeOptions {
  /** Skip merging specific meshes (or any descendant of a skipped node, e.g. animated lid/handle). */
  skip?: (mesh: Mesh) => boolean;
  /** Keep meshes in distinct merge buckets (e.g. separating door handles for interaction hints). */
  group?: (mesh: Mesh) => string;
  /** Whether merged meshes remain pickable (default: true if any source mesh was pickable). */
  pickable?: boolean;
  /** Freeze world matrices on resulting meshes (only for rigid props that never move). */
  freeze?: boolean;
  /** Prefix for merged mesh names. */
  prefix?: string;
}

/**
 * Merges static child meshes inside a single rigid TransformNode (e.g. a hinged door,
 * falling altar prop, marigold dish, or pickup) by material while keeping the merged
 * meshes parented to `root` so the whole prop still moves, hides, or rotates as one.
 */
export function mergeRigidHierarchy(root: TransformNode, options: RigidMergeOptions = {}): Mesh[] {
  root.computeWorldMatrix(true);
  const children = root.getChildMeshes(false);
  const groups = new Map<string, Mesh[]>();
  const kept: Mesh[] = [];

  const enabledUnderRoot = (node: Node): boolean => {
    for (let n: Node | null = node; n && n !== root; n = n.parent) {
      if (!n.isEnabled(false)) return false;
    }
    return true;
  };

  for (const child of children) {
    if (
      !(child instanceof Mesh) ||
      child.isDisposed() ||
      !enabledUnderRoot(child) ||
      !child.isVisible ||
      child.visibility <= 0 ||
      !child.material ||
      child.physicsBody ||
      child.skeleton ||
      child.morphTargetManager ||
      child.getTotalVertices() === 0 ||
      options.skip?.(child)
    ) {
      if (child instanceof Mesh && !child.isDisposed()) kept.push(child);
      continue;
    }
    child.computeWorldMatrix(true);
    const kinds = child.getVerticesDataKinds().sort().join(",");
    const group = options.group?.(child) ?? "";
    const key = `${child.material.uniqueId}|${group}|${kinds}`;
    let list = groups.get(key);
    if (!list) groups.set(key, (list = []));
    list.push(child);
  }

  const out: Mesh[] = [...kept];
  const prefix = options.prefix ?? `${root.name}_m`;
  let idx = 0;
  for (const [, list] of groups) {
    if (list.length < 2) {
      const single = list[0];
      if (options.pickable !== undefined) single.isPickable = options.pickable;
      if (options.freeze) {
        single.freezeWorldMatrix();
        single.doNotSyncBoundingInfo = true;
      }
      out.push(single);
      continue;
    }
    const receiveShadows = list.some((m) => m.receiveShadows);
    const anyPickable = list.some((m) => m.isPickable);
    const renderingGroupId = list[0].renderingGroupId;
    const matName = list[0].material?.name ?? `${idx}`;
    const inGroup = new Set<Node>(list);
    for (const m of list) {
      for (const k of m.getChildren(undefined, true)) {
        if (!inGroup.has(k) && k instanceof TransformNode) {
          k.computeWorldMatrix(true);
          k.setParent(root);
        }
      }
    }
    const result = Mesh.MergeMeshes(list, true, true);
    if (!result) continue;
    result.name = `${prefix}_${idx++}_${matName}`;
    result.receiveShadows = receiveShadows;
    result.isPickable = options.pickable ?? anyPickable;
    result.renderingGroupId = renderingGroupId;
    // Re-parent under `root` while preserving world transform so rotating/moving `root` works.
    result.setParent(root);
    result.computeWorldMatrix(true);
    if (options.freeze) {
      result.freezeWorldMatrix();
      result.doNotSyncBoundingInfo = true;
    }
    out.push(result);
  }

  // Clean up now-empty intermediate TransformNodes that only existed to position merged parts.
  const emptyCheck = (node: Node): boolean => {
    if (node === root) return false;
    const kids = node.getChildren(undefined, true);
    let allEmpty = true;
    for (const k of kids) {
      if (!emptyCheck(k)) allEmpty = false;
    }
    if (
      allEmpty &&
      !(node instanceof Mesh) &&
      !(node instanceof TransformNode && node.physicsBody) &&
      !/^(interact|col|ladder|trigger|hide|spawn|marker)_/.test(node.name) &&
      !/(hinge|pivot|lid|handle|drawer|needle|pendulum|flame|lamp|light|cord|terminal|rest|anchor|socket)/i.test(
        node.name,
      )
    ) {
      node.dispose();
      return true;
    }
    return false;
  };
  for (const child of root.getChildren(undefined, true)) emptyCheck(child);

  return out;
}
