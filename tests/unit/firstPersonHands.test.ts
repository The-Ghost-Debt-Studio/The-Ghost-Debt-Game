import { readFileSync } from "node:fs";
import { decodeHandAsset } from "@/player/HandAsset";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { afterEach, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { drawingFrame } from "@/player/drawingPose";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  FirstPersonHands,
  LAMP_BAIL_CROWN_LOCAL,
  LEFT_LAMP_BASE_ROT,
  LEFT_LAMP_GRIP_POCKET,
  RIGHT_MATCH_CONTACT,
  RIGHT_MATCH_HEAD_LOCAL,
} from "@/player/FirstPersonHands";
const asset = decodeHandAsset(
  new Uint8Array(readFileSync("public/assets/shared/sora_hand.mesh")).buffer,
);
const engines: NullEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
});
function setup() {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);
  const camera = new UniversalCamera("eye", Vector3.Zero(), scene);
  const hands = new FirstPersonHands(scene, camera);
  hands.initialize(asset);
  const lamp = new TransformNode("lamp", scene);
  lamp.parent = camera;
  lamp.position.set(-0.26, -0.27, 0.58);
  lamp.rotation.y = Math.PI;
  hands.attachLamp(lamp);
  return { scene, hands, lamp, camera };
}
it("keeps the exploration view clear with only the left carrying hand and keeps first-person meshes out of world picking", () => {
  const { hands, lamp } = setup();
  hands.update(0.016, false, null, 2);
  expect(hands.left.isEnabled()).toBe(true);
  expect(hands.right.isEnabled()).toBe(false);
  expect(lamp.isEnabled()).toBe(true);
  expect(hands.meshes.every((m) => !m.isPickable && m.renderingGroupId === 1)).toBe(true);
  expect(hands.meshes.length).toBeLessThan(10);
});
it("strikes a visible match held in the anatomical tripod pinch with an upright flame, then stows it", () => {
  const { hands, scene } = setup();
  hands.animate("strike");
  hands.update(0.35, false, null, 0);
  expect(hands.right.isEnabled()).toBe(true);
  expect(hands.rightRig.grip).toBe("drawing");
  const flame = scene.getMeshByName("sora_match_flame")!;
  expect(flame.isEnabled()).toBe(true);
  // Match flame stays seated cleanly at the protruding crimson head ahead of the pinch pocket
  expect(Vector3.Distance(flame.position, RIGHT_MATCH_HEAD_LOCAL)).toBeLessThan(0.001);
  // Flame local +Y rises upright in camera space (counter-rotated against wrist tilt)
  const flameWorldUp = Vector3.TransformNormal(
    Vector3.Up(),
    flame.computeWorldMatrix(true),
  ).normalize();
  expect(flameWorldUp.y).toBeGreaterThan(0.95);
  // Matchstick head extends cleanly inward-left, gently upward, and forward past the pinched fingers
  const contactWorld = Vector3.TransformCoordinates(
    RIGHT_MATCH_CONTACT,
    hands.right.computeWorldMatrix(true),
  );
  const headWorld = Vector3.TransformCoordinates(
    RIGHT_MATCH_HEAD_LOCAL,
    hands.right.computeWorldMatrix(true),
  );
  expect(contactWorld.x - headWorld.x).toBeGreaterThan(0.02);
  expect(headWorld.y - contactWorld.y).toBeGreaterThan(0.005);
  expect(headWorld.z - contactWorld.z).toBeGreaterThan(0.005);
  hands.animate("reach"); // An interaction cannot interrupt the strike.
  hands.update(0.6, false, null, 0);
  expect(hands.right.isEnabled()).toBe(false);
  expect(flame.isEnabled()).toBe(false);
});
it("stows an unlit lamp and restores the carrying pose only while presented", () => {
  const { hands, lamp, scene } = setup();
  let presented = false;
  hands.attachLamp(lamp, () => presented);
  hands.update(0.016, false, null, 0);
  expect(lamp.isEnabled() || hands.left.isEnabled() || hands.right.isEnabled()).toBe(false);
  presented = true;
  hands.update(0.016, false, null, 0);
  expect(lamp.isEnabled() && hands.left.isEnabled()).toBe(true);
  expect(hands.right.isEnabled()).toBe(false);
  presented = false;
  hands.update(0.016, false, null, 0);
  expect(lamp.isEnabled() || hands.left.isEnabled() || hands.right.isEnabled()).toBe(false);
  const book = new TransformNode("book", scene);
  hands.update(0.016, false, book, 0);
  expect(hands.left.isEnabled() && hands.right.isEnabled()).toBe(true);
  expect(lamp.isEnabled()).toBe(false);
  hands.update(0.016, false, null, 0);
  expect(lamp.isEnabled() || hands.left.isEnabled() || hands.right.isEnabled()).toBe(false);
});
it("puts away the lamp for calls and restores it when the call ends", () => {
  const { hands, lamp } = setup();
  hands.holdPhone(true);
  hands.update(0.016, true, null, 0);
  expect(hands.right.isEnabled()).toBe(true);
  expect(hands.left.isEnabled()).toBe(false);
  expect(lamp.isEnabled()).toBe(false);
  expect(hands.phoneCordPoint).not.toBeNull();
  hands.holdPhone(false);
  hands.update(0.016, false, null, 0);
  expect(lamp.isEnabled()).toBe(true);
  expect(hands.left.isEnabled()).toBe(true);
  expect(hands.right.isEnabled()).toBe(false);
  expect(hands.phoneCordPoint).toBeNull();
});
it("raises the receiver upright with the ear cup above the gripping hand", () => {
  const { hands, scene } = setup();
  hands.holdPhone(true);
  hands.update(0.15, true, null, 0);
  const startingHeight = hands.right.position.y;
  for (let i = 0; i < 60; i++) hands.update(1 / 60, true, null, 0);
  const receiver = scene.getTransformNodeByName("sora_held_receiver")!;
  const matrix = receiver.computeWorldMatrix(true);
  const ear = Vector3.TransformCoordinates(new Vector3(0, 0.092, 0), matrix);
  const grip = Vector3.TransformCoordinates(Vector3.Zero(), matrix);
  const cord = hands.phoneCordPoint!;
  // A phone must be carried ear-end up; the previous sideways presentation
  // looked like Sora was displaying it in front of the wall rather than answering.
  expect(ear.y - grip.y).toBeGreaterThan(0.05);
  expect(grip.y - cord.y).toBeGreaterThan(0.06);
  expect(hands.right.position.y - startingHeight).toBeGreaterThan(0.2);
  expect(grip.x).toBeGreaterThan(0.05);
});
it("supports the book and hides hands and lamp during hiding or overlays", () => {
  const { hands, lamp, scene } = setup();
  const book = new TransformNode("book", scene);
  hands.update(0.016, false, book, 0);
  expect(hands.left.isEnabled() && hands.right.isEnabled()).toBe(true);
  expect(lamp.isEnabled()).toBe(false);
  hands.update(0.016, true, null, 0);
  expect(hands.left.isEnabled() || hands.right.isEnabled() || lamp.isEnabled()).toBe(false);
});
it("keeps the lamp bail seated in the left grip pocket when the camera rotates and moves", () => {
  const { hands, camera, lamp } = setup();
  camera.position.set(30, 2, -18);
  camera.rotation.y = 2;
  hands.update(0.016, false, null, 0);
  const expected = Vector3.TransformCoordinates(
    LAMP_BAIL_CROWN_LOCAL,
    lamp.computeWorldMatrix(true),
  );
  // Hand local grip pocket (unscaled by 0.85 because `left.scaling` already applies 0.85).
  const pocketInWorld = Vector3.TransformCoordinates(
    LEFT_LAMP_GRIP_POCKET.scale(1 / 0.85),
    hands.left.computeWorldMatrix(true),
  );
  expect(Vector3.Distance(pocketInWorld, expected)).toBeLessThan(0.0001);
});
it("blends authored anatomical poses on the GPU without rebuilding meshes", () => {
  const { hands, scene } = setup();
  const count = scene.meshes.length,
    rig = hands.rightRig;
  rig.update(0.016, "phone");
  const early = rig.poseWeights[2];
  for (let i = 0; i < 40; i++) rig.update(0.016, "phone");
  expect(early).toBeGreaterThan(0);
  expect(early).toBeLessThan(rig.poseWeights[2]);
  expect(rig.poseWeights[2]).toBeGreaterThan(0.99);
  for (let i = 0; i < 40; i++) rig.update(0.016, "journal");
  expect(rig.poseWeights[3]).toBeGreaterThan(0.99);
  expect(rig.poseWeights[2]).toBeLessThan(0.01);
  expect(rig.poseWeights.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  expect(scene.meshes.length).toBe(count);
  expect(rig.skin.morphTargetManager?.numTargets).toBe(7);
});
it("follows lamp raising without turning the hand around with the gauge", () => {
  const { hands, lamp } = setup();
  lamp.rotation.set(-0.2, Math.PI + 0.3, 0.07);
  hands.update(0.016, false, null, 0);
  expect(hands.left.rotation.x).toBeCloseTo(LEFT_LAMP_BASE_ROT.x - 0.2);
  expect(hands.left.rotation.y).toBeCloseTo(LEFT_LAMP_BASE_ROT.y + 0.3);
  expect(hands.left.rotation.z).toBeCloseTo(LEFT_LAMP_BASE_ROT.z + 0.07);
});

it("keeps skin surface winding aligned with its lighting normals", () => {
  const { hands } = setup();
  const mesh = hands.leftRig.skin;
  const computed: number[] = [];
  VertexData.ComputeNormals(mesh.getVerticesData("position")!, mesh.getIndices()!, computed);
  const normal = mesh.getVerticesData("normal")!;
  // UV seams duplicate boundary vertices, so test the averaged agreement over the surface.
  let agreement = 0,
    total = 0;
  for (let at = 0; at < normal.length; at += 3) {
    const dot =
      computed[at] * normal[at] +
      computed[at + 1] * normal[at + 1] +
      computed[at + 2] * normal[at + 2];
    if (Number.isFinite(dot)) {
      agreement += dot;
      total++;
    }
  }
  expect(agreement / total).toBeGreaterThan(0.9);
});
it("ships a textured anatomical mesh and rejects incomplete asset data", () => {
  expect(asset.vertexCount).toBeGreaterThan(5000);
  expect(asset.uvs.length).toBe(asset.vertexCount * 2);
  expect(Object.keys(asset.poses)).toHaveLength(7);
  expect(asset.poses.phone.positions).not.toEqual(asset.poses.journal.positions);
  expect(() => decodeHandAsset(new ArrayBuffer(12))).toThrow("Invalid Sora");
});
it("closes the lamp grip instead of retaining the open hand's finger and thumb splay", () => {
  const span = (positions: Float32Array) => {
    let min = Infinity,
      max = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] <= 0) continue; // Exclude the wider forearm.
      min = Math.min(min, positions[i]);
      max = Math.max(max, positions[i]);
    }
    return max - min;
  };
  expect(span(asset.poses.lamp.positions)).toBeLessThan(span(asset.poses.reach.positions) * 0.72);
});

it("shows the drawing grip during a cutscene and restores normal hand ownership afterward", () => {
  const { hands, scene, camera, lamp } = setup();
  const pen = new TransformNode("drawing_pen", scene);
  hands.animate("reach");
  hands.holdDrawing(pen);
  hands.update(0.2, true, null, 0);
  expect(hands.right.parent).toBe(pen);
  expect(hands.right.isEnabled()).toBe(true);
  expect(hands.rightRig.grip).toBe("drawing");
  expect(hands.left.isEnabled()).toBe(false);
  expect(lamp.isEnabled()).toBe(false);
  hands.holdDrawing(null);
  pen.dispose();
  hands.update(0.016, false, null, 0);
  expect(hands.right.parent).toBe(camera);
  expect(hands.right.isDisposed()).toBe(false);
  expect(hands.right.isEnabled()).toBe(false);
  expect(lamp.isEnabled()).toBe(true);
});

it("aligns the tripod's authored contact with the pencil shaft", () => {
  const { hands, scene } = setup();
  const pen = new TransformNode("tripod_pencil", scene);
  pen.position.set(3, 1, -2);
  pen.rotation.set(0.1, -0.3, 0.7);
  hands.holdDrawing(pen);
  hands.update(0.016, true, null, 0);
  const padContact = Vector3.TransformCoordinates(
    new Vector3(-0.025, 0.095, 0.028),
    hands.right.computeWorldMatrix(true),
  );
  const shaftContact = Vector3.TransformCoordinates(
    new Vector3(0, 0.03, 0),
    pen.computeWorldMatrix(true),
  );
  expect(Vector3.Distance(padContact, shaftContact)).toBeLessThan(0.00001);
  expect(asset.poses.drawing.positions).not.toEqual(asset.poses.lamp.positions);
  hands.holdDrawing(null);
  expect(hands.right.rotationQuaternion).toBeNull();
});

it("keeps the writing palm down, thumb towards the player, and pencil upright", () => {
  const frame = drawingFrame();
  const pen = Matrix.Compose(Vector3.One(), frame.pen, Vector3.Zero());
  const hand = Matrix.Compose(new Vector3(-0.85, 0.85, 0.85), frame.hand, Vector3.Zero()).multiply(
    pen,
  );
  const palm = Vector3.TransformNormal(new Vector3(0, 0, 1), hand).normalize();
  const thumb = Vector3.TransformNormal(new Vector3(-1, 0, 0), hand).normalize();
  const shaft = Vector3.TransformNormal(Vector3.Up(), pen).normalize();
  expect(palm.y).toBeLessThan(-0.9);
  expect(thumb.z).toBeLessThan(-0.5);
  expect(shaft.y).toBeGreaterThan(0.8);
});

it("keeps one hand supporting the cover while the other carries a page in either direction", () => {
  const { hands, scene, camera } = setup();
  const book = new TransformNode("held_book", scene);
  book.parent = camera;
  book.position.set(0, -0.005, 0.35);
  book.rotation.x = -Math.PI / 2 + 0.29;
  hands.update(0.1, false, book, 0);
  const leftRest = hands.left.position.clone(),
    rightRest = hands.right.position.clone();
  for (const direction of [-1, 1] as const) {
    for (let i = 0; i < 15; i++)
      hands.update(1 / 60, false, book, 0, { progress: 0.48, direction });
    const moving = direction > 0 ? hands.right : hands.left;
    const support = direction > 0 ? hands.left : hands.right;
    const movingRest = direction > 0 ? rightRest : leftRest;
    const supportRest = direction > 0 ? leftRest : rightRest;
    expect(Vector3.Distance(moving.position, movingRest)).toBeGreaterThan(0.07);
    expect(Vector3.Distance(support.position, supportRest)).toBeLessThan(0.004);
    const weights = direction > 0 ? hands.rightRig.poseWeights : hands.leftRig.poseWeights;
    expect(weights[6]).toBeGreaterThan(0.8); // Opposed fingertip pads, rather than a rigid journal grip.
    hands.update(0.1, false, book, 0);
    expect(Vector3.Distance(hands.left.position, leftRest)).toBeLessThan(1e-6);
    expect(Vector3.Distance(hands.right.position, rightRest)).toBeLessThan(1e-6);
  }
  hands.update(0.1, true, book, 0, { progress: 0.48, direction: 1 });
  expect(hands.left.isEnabled() || hands.right.isEnabled()).toBe(false);
});

it("carries a handheld letter in both hands even during a reading cutscene and stows the lamp", () => {
  const { hands, scene, camera } = setup();
  const lamp = new TransformNode("lamp", scene);
  lamp.parent = camera;
  hands.attachLamp(lamp, () => true);

  const letter = new TransformNode("held_letter", scene);
  letter.parent = camera;
  letter.position.set(0, 0.012, 0.34);
  letter.rotation.x = -Math.PI / 2 + 0.11;

  // Even when `hidden = true` (cutscene during Yay Mey's letter), both hands hold the letter symmetrically.
  hands.update(0.1, true, null, 0, null, letter);
  expect(hands.left.isEnabled()).toBe(true);
  expect(hands.right.isEnabled()).toBe(true);
  expect(lamp.isEnabled()).toBe(false);
  expect(hands.left.position.x).toBeLessThan(-0.14);
  expect(hands.right.position.x).toBeGreaterThan(0.14);
  expect(hands.leftRig.grip).toBe("journal");
  expect(hands.rightRig.grip).toBe("journal");

  // Once the letter closes, normal cutscene hiding resumes.
  letter.setEnabled(false);
  hands.update(0.1, true, null, 0, null, letter);
  expect(hands.left.isEnabled()).toBe(false);
  expect(hands.right.isEnabled()).toBe(false);
});
