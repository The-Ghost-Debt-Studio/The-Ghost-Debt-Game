import { afterEach, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { EventBus } from "@/core/EventBus";
import type { GameEvents } from "@/core/events";
import { Interaction } from "@/systems/interaction/Interaction";
import { InteractionHint } from "@/systems/interaction/InteractionHint";

const engines: NullEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  vi.unstubAllGlobals();
});

function setup(reducedMotion = false) {
  vi.stubGlobal("matchMedia", () => ({ matches: reducedMotion }));
  const engine = new NullEngine();
  engines.push(engine);
  vi.spyOn(engine, "getDeltaTime").mockReturnValue(20);
  const scene = new Scene(engine);
  const camera = new FreeCamera("eye", Vector3.Zero(), scene);
  camera.setTarget(Vector3.Forward());
  const bus = new EventBus<GameEvents>();
  const interaction = new Interaction(scene, camera, bus);
  const box = (name: string, x = 0, z = 1) => {
    const mesh = CreateBox(name, { size: 0.2 }, scene);
    mesh.position.set(x, 0, z);
    mesh.computeWorldMatrix(true);
    return mesh;
  };
  const settle = () => {
    for (let i = 0; i < 12; i++) interaction.update();
  };
  return { engine, scene, camera, bus, interaction, box, settle };
}

it("gives every registered object a contour and uses the same focused target", () => {
  const { interaction, box, bus, settle } = setup();
  const focus = vi.fn(),
    use = vi.fn();
  bus.on("interact:focus", focus);
  bus.on("interact:use", use);
  const drawer = box("drawer");
  interaction.add("drawer", drawer);
  interaction.update();
  const firstAlpha = drawer.edgesColor.a;
  settle();
  expect(interaction.focus).toBe("drawer");
  expect(drawer.edgesRenderer?.isEnabled).toBe(true);
  expect(firstAlpha).toBeGreaterThan(0);
  expect(drawer.edgesColor.a).toBeGreaterThan(firstAlpha);
  expect(drawer.edgesColor.a).toBeCloseTo(0.85);
  expect(focus).toHaveBeenCalledTimes(1);
  expect(interaction.use()).toBe("drawer");
  expect(use).toHaveBeenCalledWith({ id: "drawer" });
});

it("lets invisible pickup volumes focus visible geometry without outlining the volume", () => {
  const { scene, interaction, box, settle } = setup();
  const root = new TransformNode("lantern", scene);
  const volume = box("pickup");
  volume.visibility = 0;
  volume.parent = root;
  const body = box("body", 0.25);
  body.parent = root;
  interaction.add("lantern", root);
  settle();
  expect(interaction.focus).toBe("lantern");
  expect(body.edgesRenderer?.isEnabled).toBe(true);
  expect(volume.edgesRenderer).toBeNull();
});

it("keeps a whole shrine selectable while limiting its visual hint to the offering bowl", () => {
  const { scene, interaction, box, settle } = setup();
  const root = new TransformNode("shrine", scene);
  const carving = box("carved shrine");
  carving.parent = root;
  const bowl = box("offering bowl", 0.3);
  bowl.parent = root;
  interaction.add("shrine", root, [bowl]);
  settle();
  expect(interaction.focus).toBe("shrine");
  expect(interaction.use()).toBe("shrine");
  expect(carving.edgesRenderer).toBeNull();
  expect(bowl.edgesRenderer?.isEnabled).toBe(true);
  interaction.remove("shrine");
  expect(bowl.edgesRenderer?.isEnabled).toBe(false);
  expect(interaction.focus).toBeNull();
});

it("respects reach, walls, story gates and inactive menus", () => {
  const { interaction, box, settle } = setup();
  const item = box("item");
  interaction.add("item", item);
  settle();
  const wall = box("wall", 0, 0.5);
  settle();
  expect(interaction.focus).toBeNull();
  expect(item.edgesRenderer?.isEnabled).toBe(false);
  wall.dispose();
  interaction.allow = () => false;
  settle();
  expect(interaction.use()).toBeNull();
  interaction.allow = () => true;
  item.position.z = 3;
  item.computeWorldMatrix(true);
  settle();
  expect(interaction.focus).toBeNull();
  item.position.z = 1;
  item.computeWorldMatrix(true);
  settle();
  interaction.active = false;
  interaction.update();
  expect(item.edgesRenderer?.isEnabled).toBe(false);
  expect(interaction.use()).toBeNull();
});

it("clears collected or disabled geometry and fades the previous focus", () => {
  const { interaction, box, settle } = setup();
  const first = box("first");
  const second = box("second", 0.4);
  interaction.add("first", first);
  interaction.add("second", second);
  settle();
  first.position.x = -0.4;
  second.position.x = 0;
  first.computeWorldMatrix(true);
  second.computeWorldMatrix(true);
  interaction.update();
  expect(interaction.focus).toBe("second");
  expect(first.edgesColor.a).toBeLessThan(0.85);
  settle();
  expect(first.edgesRenderer?.isEnabled).toBe(false);
  second.setEnabled(false);
  interaction.update();
  expect(second.edgesRenderer?.isEnabled).toBe(false);
  second.setEnabled(true);
  settle();
  interaction.remove("second");
  expect(second.edgesRenderer?.isEnabled).toBe(false);
  expect(interaction.focus).toBeNull();
});

it("honours reduced motion and keeps the stroke consistent as distance changes", () => {
  const { interaction, box } = setup(true);
  const mesh = box("item");
  interaction.add("item", mesh);
  interaction.update();
  expect(mesh.edgesColor.a).toBeCloseTo(0.85);
  const width = mesh.edgesWidth;
  mesh.position.z = 1.5;
  mesh.computeWorldMatrix(true);
  interaction.update();
  expect(mesh.edgesWidth / width).toBeCloseTo(1.5);
});

it("installs the rim once per material and binds strength per mesh, including multi-materials", () => {
  const { scene, interaction, box, settle, engine } = setup();
  const shared = new PBRMaterial("shared wood", scene);
  const standard = new StandardMaterial("paper", scene);
  const multi = new MultiMaterial("combined", scene);
  multi.subMaterials = [shared, standard];
  const first = box("drawer");
  first.material = multi;
  const second = box("scenery", 0.5);
  second.material = shared;
  interaction.add("drawer", first);
  interaction.add("another", second);
  const rim = shared.pluginManager?.getPlugin("InteractionHint") as InteractionHint;
  expect(rim).toBeInstanceOf(InteractionHint);
  expect(standard.pluginManager?.getPlugin("InteractionHint")).toBeInstanceOf(InteractionHint);
  settle();
  const setFloat = vi.fn();
  for (const mesh of [first, second]) {
    rim.hardBindForSubMesh(undefined!, scene, engine, {
      effect: { setFloat },
      getRenderingMesh: () => mesh,
    } as never);
  }
  expect(setFloat.mock.calls).toEqual([
    ["interactionHint", 1],
    ["interactionHint", 0],
  ]);
  interaction.add("drawer", first);
  expect(shared.pluginManager?.getPlugin("InteractionHint")).toBe(rim);
});

it("never outlines or highlights contact shadow quads attached to pickups", () => {
  const { scene, interaction, box, settle } = setup();
  const root = new TransformNode("interact_satchel", scene);
  const body = box("satchel_body", 0, 1);
  body.material = new PBRMaterial("satchel_leather", scene);
  body.parent = root;
  const shadow = box("interact_satchel_contact_shadow", 0, 1);
  const shadowMat = new PBRMaterial("M_studio_contact_shadow", scene);
  shadowMat.alpha = 0.56;
  shadowMat.disableDepthWrite = true;
  shadow.material = shadowMat;
  shadow.isPickable = false;
  shadow.parent = root;

  interaction.add("interact_satchel", root);
  settle();

  expect(interaction.focus).toBe("interact_satchel");
  expect(body.edgesRenderer?.isEnabled).toBe(true);
  expect(shadow.edgesRenderer).toBeNull();
  expect(shadowMat.pluginManager?.getPlugin("InteractionHint")).toBeNull();
});

it("prefers a small foreground pickup over a large background interactable when aiming near it", () => {
  const { scene, interaction, settle } = setup();
  const cabinet = CreateBox("hall_altar_cabinet", { width: 1.8, height: 1.4, depth: 0.6 }, scene);
  cabinet.position.set(0, 0, 1.5);
  cabinet.computeWorldMatrix(true);
  const candle = CreateBox("interact_altar_candle_pickup_hit", { size: 0.14 }, scene);
  // Slightly off the centre ray (about 5 degrees right) directly in front of the cabinet
  candle.position.set(0.11, 0, 1.15);
  candle.computeWorldMatrix(true);

  interaction.add("interact_altar", cabinet);
  interaction.add("interact_altar_candle", candle);
  settle();

  expect(interaction.focus).toBe("interact_altar_candle");
  expect(interaction.use()).toBe("interact_altar_candle");
});

it("reaches floor-level pickups while standing (~2.0 m diagonal) but rejects 3 m away", () => {
  const { scene, camera, interaction, settle } = setup();
  camera.position.set(0, 1.65, 0);
  const tray = CreateBox("tray", { width: 0.44, height: 0.14, depth: 0.44 }, scene);
  tray.position.set(0, 0.07, 1.1);
  tray.computeWorldMatrix(true);
  camera.setTarget(tray.position);
  camera.computeWorldMatrix();

  interaction.add("interact_betel_tray", tray);
  settle();
  expect(interaction.focus).toBe("interact_betel_tray");

  tray.position.set(0, 0.07, 3.0);
  tray.computeWorldMatrix(true);
  camera.setTarget(tray.position);
  camera.computeWorldMatrix();
  settle();
  expect(interaction.focus).toBeNull();
});

it("picks the small item the aim is nearest the middle of, not a neighbour's bigger outline", () => {
  const { scene, interaction, settle } = setup();
  // Two small things side by side on a table, the aim a little right of the left one.
  const spool = CreateBox("spool", { size: 0.04 }, scene);
  spool.position.set(-0.03, 0, 1.0);
  spool.computeWorldMatrix(true);
  const tin = CreateBox("tin", { size: 0.09 }, scene);
  tin.position.set(0.1, 0, 1.0);
  tin.computeWorldMatrix(true);
  interaction.add("spool", spool);
  interaction.add("tin", tin);
  settle();
  expect(interaction.focus).toBe("spool");
});

it("does not let an invisible pickup volume take the aim from a visible item in front of it", () => {
  const { scene, interaction, settle } = setup();
  const page = CreateBox("page", { width: 0.2, height: 0.01, depth: 0.2 }, scene);
  page.position.set(0.4, -0.3, 1.6);
  page.computeWorldMatrix(true);
  const volume = CreateBox("page_hit", { size: 1.2 }, scene);
  volume.position.set(0.4, -0.3, 1.6);
  volume.visibility = 0;
  volume.computeWorldMatrix(true);
  const jar = CreateBox("jar", { size: 0.2 }, scene);
  jar.position.set(0, 0, 1.0);
  jar.computeWorldMatrix(true);
  interaction.add("page", [page, volume]);
  interaction.add("jar", jar);
  settle();
  expect(interaction.focus).toBe("jar");
});

it("keeps a tiny pickup in focus when the aim drifts just off its edge", () => {
  const { scene, interaction, settle } = setup();
  const pin = CreateBox("pin", { size: 0.02 }, scene);
  // About 4 degrees right of the aim at 1.2 m: off it, but within reach of the slack.
  pin.position.set(0.085, 0, 1.2);
  pin.computeWorldMatrix(true);
  interaction.add("pin", pin);
  settle();
  expect(interaction.focus).toBe("pin");
});

it("lets an altar key recess capture aim cleanly above a completed offering tray while outlining only the key", () => {
  const { scene, camera, interaction, settle } = setup();
  const tray = CreateBox("betel_tray", { width: 0.4, height: 0.05, depth: 0.4 }, scene);
  tray.position.set(0, -0.36, 1.0);
  tray.computeWorldMatrix(true);

  const recess = CreateBox("key_recess_shadow", { width: 0.46, height: 0.18, depth: 0.01 }, scene);
  recess.position.set(0, 0, 1.25);
  recess.computeWorldMatrix(true);

  const key = CreateBox("sok_desk_key", { width: 0.1, height: 0.02, depth: 0.006 }, scene);
  key.position.set(0, 0, 1.23);
  key.computeWorldMatrix(true);

  interaction.add("interact_altar", tray);
  interaction.add("interact_desk_key", [key, recess], [key]);

  // Aim inside the open recess, below and right of the thin key shaft (missing the key mesh itself).
  camera.setTarget(new Vector3(0.14, -0.05, 1.25));
  camera.computeWorldMatrix();
  settle();

  expect(interaction.focus).toBe("interact_desk_key");
  expect(interaction.use()).toBe("interact_desk_key");
  expect(key.edgesRenderer?.isEnabled).toBe(true);
  expect(recess.edgesRenderer).toBeNull();

  // Looking directly down at the offering tray still focuses the tray cleanly.
  camera.setTarget(tray.position);
  camera.computeWorldMatrix();
  settle();

  expect(interaction.focus).toBe("interact_altar");
});
