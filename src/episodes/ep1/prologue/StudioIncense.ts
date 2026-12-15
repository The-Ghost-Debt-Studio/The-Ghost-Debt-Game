import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { jossMaterial, refineSticks } from "@/shared/JossSticks";

const STICK = /^((?:altar|studio)_incense_\d)(?:_primitive\d+)?$/;

/**
 * Remakes the studio's sticks (two on the shelf, five on the altar) as JossSticks.ts makes
 * them, before the level is batched. The altar's hang on its bowl, which falls.
 */
export function refineStudioIncense(scene: Scene, container: AssetContainer): number {
  const sets = new Map<string, Mesh[]>();
  for (const mesh of container.meshes) {
    const name = STICK.exec(mesh.name)?.[1];
    if (!name || !(mesh instanceof Mesh) || mesh.getTotalVertices() === 0) continue;
    const set = sets.get(name);
    if (set) set.push(mesh);
    else sets.set(name, [mesh]);
  }
  for (const [name, meshes] of sets) {
    const part = (material: string): Mesh | undefined =>
      meshes.find((m) => m.material?.name === material);
    const red = part("M_studio_incense_red");
    const paste = part("M_studio_incense");
    if (!red || !paste) continue;
    const made = refineSticks(
      scene,
      `${name}_joss`,
      { sticks: [red, paste], ash: part("M_studio_incense_ash"), lit: true, gap: 0.01 },
      jossMaterial(scene),
    );
    if (!made) continue;
    // The primitives hang on the stick's own node, and that on the bowl (or on nothing).
    const own = meshes.find((m) => m.name === name) ?? red.parent;
    made.mesh.setParent(red.name === name ? red.parent : (own?.parent ?? null));
    container.meshes.push(made.mesh);
    // The glow and the smoke are hung on this marker (StudioFlamesAndSmoke.ts).
    container.transformNodes
      .find((n) => n.name === `marker_${name}`)
      ?.setAbsolutePosition(made.tips[0]);
    for (const mesh of meshes) {
      container.meshes.splice(container.meshes.indexOf(mesh), 1);
      mesh.dispose(true);
    }
  }
  return sets.size;
}
