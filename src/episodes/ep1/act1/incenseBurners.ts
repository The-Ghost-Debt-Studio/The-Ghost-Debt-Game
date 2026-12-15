import type { Scene } from "@babylonjs/core/scene";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Area } from "@/core/areaLoader";
import { JossBundle, jossMaterial } from "@/shared/JossSticks";
import { RelicCraft } from "@/shared/RelicCraft";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

const tips = new WeakMap<TransformNode, Vector3[]>();
/** Where each of a pot's sticks burns, in the world. */
export const burnerTips = (marker: TransformNode): readonly Vector3[] => tips.get(marker) ?? [];

/** A glazed clay pot's profile, base to rim and down inside to the sand: radius, height (m). */
const POT: [number, number][] = [
  [0, 0],
  [0.085, 0],
  [0.09, 0.018],
  [0.078, 0.03],
  [0.112, 0.085],
  [0.122, 0.13],
  [0.112, 0.165],
  [0.126, 0.18],
  [0.126, 0.19],
  [0.104, 0.188],
  [0.102, 0.16],
];
const SAND_AT = 0.168;
const STICK = 0.27;
/** The bare bamboo below the paste. */
const STEM = 0.06;
/** The parts of a pot's sticks, by mesh name (Vigil.makeBurner). */
export const BURNER_PARTS = {
  stem: "incense_stems",
  coat: "incense_sticks",
  tip: "incense_embers",
} as const;
/** Three sticks to a pot, as they are offered to the dead: lean along x and z. */
const STICKS: [number, number, number, number][] = [
  [0, 0.016, 0, 0.05],
  [-0.026, -0.014, 0.07, -0.04],
  [0.026, -0.012, -0.06, -0.03],
];

/**
 * The four corner burners round the coffin. The level holds only their markers
 * (`interact_incense_0…3`), so nothing showed where to renew the vigil's incense and there
 * was nothing to use: each marker gets a clay pot of sand with three burning sticks.
 */
export function buildIncenseBurners(
  scene: Scene,
  area: Area,
  groundAt: (x: number, z: number) => number,
): void {
  const markers = area.level.interactables.filter((m) => m.extras.action === "tend");
  if (!markers.length) return;
  const craft = new RelicCraft(scene);
  const named = (material: PBRMaterial, name: string): PBRMaterial => {
    material.name = name;
    return material;
  };
  const textured = (
    material: PBRMaterial,
    map: "weathered_terracotta" | "fu_ash",
    around: number,
    up: number,
  ): PBRMaterial => {
    const load = (id: VillageBrandId): Texture => {
      const texture = new Texture(villageBrandTextureUrl(id), scene);
      texture.uScale = around;
      texture.vScale = up;
      texture.anisotropicFilteringLevel = 4;
      return texture;
    };
    material.albedoTexture = load(`${map}_bc`);
    material.bumpTexture = load(`${map}_n`);
    return material;
  };
  const clay = textured(craft.mat("incense_pot", "#b58a74", 0.78), "weathered_terracotta", 3, 1);
  clay.backFaceCulling = false;
  const sand = textured(
    named(craft.mat("incense_sand", "#d8cdb8", 1), "M_incense_sand"),
    "fu_ash",
    1,
    1,
  );
  for (const { node, position } of markers) {
    // Already modelled in the level: leave it.
    if (node.getChildMeshes(false).length) continue;
    const root = craft.root(`${node.name}_burner`, [0, 0, 0]);
    const pot = CreateLathe(
      "incense_pot",
      { shape: POT.map(([r, y]) => new Vector3(r, y, 0)), tessellation: 24, closed: true },
      scene,
    );
    craft.finish(pot, root, [0, 0, 0], clay);
    craft.cylinder(root, "incense_sand", 0.205, 0.012, [0, SAND_AT - 0.006, 0], sand);

    // A mesh each: the vigil burns the paste down, and lowers the embers with it.
    const ends: Vector3[] = [];
    for (const part of ["stem", "coat", "tip"] as const) {
      const bundle = new JossBundle(Math.round(position.x * 31 + position.z * 17));
      for (const [x, z, leanX, leanZ] of STICKS) {
        const end = bundle.add(
          {
            foot: new Vector3(x, SAND_AT - 0.01, z),
            way: new Vector3(leanX, 1, leanZ).normalize(),
            stem: STEM,
            coat: STICK - STEM,
            state: "lit",
            ash: 0.013,
            radius: 0.0024,
          },
          [part],
        );
        if (part === "tip") ends.push(end);
      }
      bundle.mesh(BURNER_PARTS[part], scene, jossMaterial(scene)).parent = root;
    }
    // The marker's own frame mirrors (glTF): set the pot down in the world, then hang it there.
    root.position.set(position.x, groundAt(position.x, position.z), position.z);
    tips.set(
      node,
      ends.map((end) => end.add(root.position)),
    );
    root.setParent(node, true);
  }
}
