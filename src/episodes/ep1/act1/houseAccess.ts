import type { Scene } from "@babylonjs/core/scene";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Area } from "@/core/areaLoader";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { RelicCraft } from "@/shared/RelicCraft";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";

/** Against the cross corridor's end wall, clear of the gallery's opening (x 6 to 7.5). */
const BENCH = { at: new Vector3(7.72, 2.5, -22.72), size: new Vector3(0.36, 0.46, 0.75) };

/**
 * The level puts a bench across the only way from the house to the raised kitchen: the
 * cross corridor's opening onto the west gallery. Stood against the end wall instead, before
 * the batching fixes it in place.
 */
export function clearGalleryDoorway(scene: Scene): void {
  const body = scene.getTransformNodeByName("col_corridor_bench_body");
  const bench = scene.getNodeByName("corridor_bench");
  if (!body || !(bench instanceof TransformNode)) return;
  const shape = body.physicsBody?.shape;
  body.physicsBody?.dispose();
  shape?.dispose();
  body.dispose();
  bench.setAbsolutePosition(BENCH.at);
  bench.rotate(Vector3.Up(), Math.PI / 2);
  bench.computeWorldMatrix(true);

  const node = new TransformNode("corridor_bench_moved_body", scene);
  node.position = BENCH.at.add(new Vector3(0, BENCH.size.y / 2, 0));
  node.metadata = { surface: "teak" };
  const moved = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
  moved.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), BENCH.size, scene);
}

/** On the low table among the offerings, beside the areca nut. */
const MATCHES_AT: [number, number, number] = [24.58, 2.933, -16.28];

/**
 * The second box of matches (Beat Sheet, section 5). `Vigil` hands them out for an "open"
 * target holding matches, and the hints send Sora to the kitchen when she runs out, but the
 * level has no such target: this box on the kitchen table is it.
 */
export function addKitchenMatches(scene: Scene, area: Area): void {
  const held = area.level.interactables.some(
    ({ extras }) => extras.action === "open" && extras.item === "matches",
  );
  if (held) return;
  const craft = new RelicCraft(scene);
  const node = craft.root("interact_kitchen_matches", MATCHES_AT);
  node.rotation.y = 0.5;
  const makePbr = (
    name: string,
    bcUrl: string,
    nUrl: string,
    hex: string,
    roughness: number,
    bumpLevel: number,
    clamp = false,
  ): PBRMaterial => {
    const m = new PBRMaterial(name, scene);
    const wrap = clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const bc = new Texture(bcUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    bc.wrapU = wrap;
    bc.wrapV = wrap;
    bc.anisotropicFilteringLevel = 4;
    const nt = new Texture(nUrl, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    nt.wrapU = wrap;
    nt.wrapV = wrap;
    nt.level = bumpLevel;
    m.albedoTexture = bc;
    m.bumpTexture = nt;
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = 0;
    m.maxSimultaneousLights = 8;
    return m;
  };
  const card = makePbr(
    "M_kitchen_matchbox_sleeve",
    villageBrandTextureUrl("aged_cotton_linen_bc"),
    villageBrandTextureUrl("paper_fiber_n"),
    "#b8aa8a",
    0.9,
    0.7,
  );
  const label = makePbr(
    "M_kitchen_matchbox_label",
    studioBrandTextureUrl("matchbox_label"),
    villageBrandTextureUrl("paper_fiber_n"),
    "#a89e88",
    0.88,
    0.65,
    true,
  );
  const striker = makePbr(
    "M_kitchen_matchbox_striker",
    villageBrandTextureUrl("prop_dark_iron_bc"),
    villageBrandTextureUrl("prop_dark_iron_n"),
    "#6e3c2c",
    0.96,
    1.35,
  );
  const trayWood = makePbr(
    "M_kitchen_matchbox_tray",
    villageBrandTextureUrl("bamboo_culm_bc"),
    villageBrandTextureUrl("bamboo_culm_n"),
    "#c8b48c",
    0.88,
    0.85,
  );
  const matchHead = craft.mat("kitchen_match_head", "#6e1812", 0.78, 0);
  craft.box(node, "kitchen_matchbox", [0.095, 0.025, 0.065], [0, 0, 0], card);
  craft.box(node, "kitchen_matchbox_label", [0.091, 0.001, 0.061], [0, 0.0131, 0], label);
  for (const z of [-0.0328, 0.0328])
    craft.box(node, "kitchen_matchbox_striker", [0.088, 0.018, 0.001], [0, 0, z], striker);
  craft.box(node, "kitchen_matchbox_drawer", [0.096, 0.021, 0.06], [0.012, 0, 0], trayWood);
  for (let k = -1; k <= 1; k++) {
    const mz = k * 0.011;
    craft.box(node, `kitchen_match_stick_${k}`, [0.02, 0.003, 0.003], [0.052, 0.002, mz], trayWood);
    craft.sphere(
      node,
      `kitchen_match_tip_${k}`,
      [0.0055, 0.0042, 0.0042],
      [0.061, 0.002, mz],
      matchHead,
    );
  }
  mergeRigidHierarchy(node);
  area.level.interactables.push({
    name: node.name,
    position: node.position.clone(),
    yaw: 0,
    extras: { action: "open", item: "matches" },
    node,
  });
}
