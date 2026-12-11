import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { TurnedWork } from "@/shared/TurnedWork";
import { Surfacer, type Surface } from "./FuneralTextures";

/**
 * The level's small pieces, to be remade before the statics are merged: what is there, by
 * material and name; what goes; and what stands in its place.
 */
export class LevelParts {
  readonly surfacer: Surfacer;

  constructor(
    private readonly scene: Scene,
    private readonly container: AssetContainer,
  ) {
    this.surfacer = new Surfacer(scene);
  }

  readonly live = (): Mesh[] =>
    this.container.meshes.filter(
      (m): m is Mesh => m instanceof Mesh && m.isEnabled() && m.getTotalVertices() > 0,
    );

  readonly named = (material: string, name: RegExp): Mesh[] =>
    this.live().filter((m) => m.material?.name === material && name.test(m.name));

  readonly spent = (meshes: readonly Mesh[]): void => {
    for (const mesh of meshes) {
      const index = this.container.meshes.indexOf(mesh);
      if (index >= 0) this.container.meshes.splice(index, 1);
      mesh.dispose();
    }
  };

  /** A material of the level, if it has one of that name. */
  readonly stuff = (name: string): PBRMaterial | null => {
    const found = this.container.materials.find((m) => m.name === name);
    return found instanceof PBRMaterial ? found : null;
  };

  readonly own = (name: string, surface: Surface): PBRMaterial => {
    const made = new PBRMaterial(name, this.scene);
    this.surfacer.dress(made, surface);
    made.maxSimultaneousLights = 8;
    this.container.materials.push(made);
    return made;
  };

  readonly add = (work: TurnedWork, name: string, material: PBRMaterial): Mesh => {
    const mesh = work.build(name, this.scene);
    mesh.material = material;
    this.container.meshes.push(mesh);
    return mesh;
  };
}
