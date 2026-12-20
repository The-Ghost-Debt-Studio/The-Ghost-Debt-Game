/** What `keepGltfNodes` reads of a glTF file; everything else passes through untouched. */
export interface GltfNodeTree {
  scenes?: { nodes?: number[] }[];
  nodes?: { name?: string; children?: number[] }[];
  animations?: unknown[];
}

/**
 * Leaves only the chosen nodes in a parsed glTF's scenes, so a scene can borrow a few objects
 * from another area's file without a copy of them in a file of its own. A node whose name
 * passes `keep` stays with everything under it; its ancestors stay to hold it up. Babylon
 * builds geometry, materials and textures only for the nodes of the scene, so what is left
 * out costs nothing but its place in the file. Clips are dropped: they may drive nodes that
 * are gone. Returns how many nodes were kept by name.
 */
export function keepGltfNodes(gltf: GltfNodeTree, keep: (name: string) => boolean): number {
  const nodes = gltf.nodes ?? [];
  let kept = 0;
  /** True when the node, or something under it, stays. */
  const prune = (index: number): boolean => {
    const node = nodes[index];
    if (keep(node.name ?? "")) {
      kept++;
      return true;
    }
    if (!node.children) return false;
    node.children = node.children.filter(prune);
    if (node.children.length > 0) return true;
    delete node.children;
    return false;
  };
  for (const scene of gltf.scenes ?? []) scene.nodes = (scene.nodes ?? []).filter(prune);
  delete gltf.animations;
  return kept;
}
