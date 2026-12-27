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
  [0.098, 0],
  [0.102, 0.009],
  [0.092, 0.02],
  [0.078, 0.032],
  [0.108, 0.078],
  [0.123, 0.126],
  [0.114, 0.156],
  [0.122, 0.162],
  [0.115, 0.168],
  [0.123, 0.174],
  [0.115, 0.179],
  [0.128, 0.184],
  [0.127, 0.194],
  [0.104, 0.19],
  [0.102, 0.16],
];
const SAND_AT = 0.168;
const SAND_MOUND: [number, number][] = [
  [0, 0.014],
  [0.032, 0.011],
  [0.068, 0.006],
  [0.098, 0.001],
  [0.103, -0.008],
  [0, -0.008],
];
const SPENT_STUBS: readonly [number, number, number, number, number][] = [
  [-0.056, 0.038, 0.24, -0.18, 0.042],
  [0.052, 0.044, -0.22, -0.15, 0.036],
  [-0.042, -0.054, 0.16, 0.22, 0.048],
  [0.048, -0.046, -0.19, 0.2, 0.034],
];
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
    const sandMound = CreateLathe(
      "incense_sand",
      { shape: SAND_MOUND.map(([r, y]) => new Vector3(r, y, 0)), tessellation: 24, closed: true },
      scene,
    );
    craft.finish(sandMound, root, [0, SAND_AT, 0], sand);

    // Spent charred incense stubs scattered around the ash/sand rim from earlier vigils
    const stubBundle = new JossBundle(Math.round(position.x * 43 + position.z * 29));
    for (const [sx, sz, leanX, leanZ, len] of SPENT_STUBS) {
      stubBundle.add(
        {
          foot: new Vector3(sx, SAND_AT - 0.006, sz),
          way: new Vector3(leanX, 1, leanZ).normalize(),
          stem: Math.min(0.022, len * 0.55),
          coat: Math.max(0.01, len * 0.45),
          state: "out",
          ash: 0.006,
          radius: 0.0022,
        },
        ["stem", "coat"],
      );
    }
    stubBundle.mesh("incense_spent_stubs", scene, jossMaterial(scene)).parent = root;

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
