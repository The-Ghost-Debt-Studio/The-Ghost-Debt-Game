import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Area } from "@/core/areaLoader";
import { RelicCraft } from "@/shared/RelicCraft";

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
 * `Vigil.makeBurner` finds the parts by their materials' names.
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
  const clay = craft.mat("incense_pot", "#5b3527", 0.5);
  clay.backFaceCulling = false;
  const sand = named(craft.mat("incense_sand", "#8d8472", 1), "M_incense_sand");
  const stick = named(craft.mat("incense_stick", "#7a3a22", 0.95), "M_incense");
  const ember = named(craft.mat("incense_ember", "#ff5a1c", 1), "M_ember");
  ember.emissiveColor = new Color3(1, 0.22, 0.04);
  ember.emissiveIntensity = 2.5;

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

    const sticks: Mesh[] = [];
    const tips: Mesh[] = [];
    for (const [x, z, leanX, leanZ] of STICKS) {
      const s = craft.cylinder(root, "incense_stick", 0.0055, STICK, [0, 0, 0], stick);
      s.setPivotPoint(new Vector3(0, -STICK / 2, 0));
      s.position.set(x, SAND_AT + STICK / 2 - 0.01, z);
      s.rotation.set(leanZ, 0, -leanX);
      sticks.push(s);
      const tip = Vector3.TransformCoordinates(
        new Vector3(0, STICK / 2, 0),
        s.computeWorldMatrix(true),
      );
      tips.push(
        craft.sphere(root, "incense_ember", [0.009, 0.014, 0.009], [tip.x, tip.y, tip.z], ember),
      );
    }
    // One mesh each: the vigil shortens the sticks, and lowers the embers, together.
    for (const parts of [sticks, tips]) {
      const merged = Mesh.MergeMeshes(parts, true, true);
      if (!merged) continue;
      merged.name = parts === sticks ? "incense_sticks" : "incense_embers";
      merged.parent = root;
    }
    // The marker's own frame mirrors (glTF): set the pot down in the world, then hang it there.
    root.position.set(position.x, groundAt(position.x, position.z), position.z);
    root.setParent(node, true);
  }
}
