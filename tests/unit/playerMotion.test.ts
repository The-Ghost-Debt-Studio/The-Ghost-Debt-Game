import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import HavokPhysics from "@babylonjs/havok";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent";
import { addStaticBox, GRAVITY } from "@/core/physics";
import { DEFAULT_PLAYER_CONFIG } from "@/player/PlayerConfig";
import { PlayerController } from "@/player/PlayerController";
import type { InputSource } from "@/player/InputSource";
import type { MoveIntent } from "@/player/movement";

/** Walks forward while `walk` is set; never looks. */
class Script implements InputSource {
  walk = false;
  crouch = false;
  readMove(out: MoveIntent): MoveIntent {
    out.x = 0;
    out.z = this.walk ? 1 : 0;
    out.hurry = false;
    out.crouch = this.crouch;
    return out;
  }
  consumeLook(out: { yaw: number; pitch: number }): void {
    out.yaw = 0;
    out.pitch = 0;
  }
  dispose(): void {}
}

const engines: NullEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
});

/** The village's ground: hollows and small bumps, with a row of house posts standing in it. */
function unevenGround(scene: Scene): void {
  const ground = CreateGround(
    "ground",
    { width: 24, height: 24, subdivisions: 40, updatable: true },
    scene,
  );
  const at = ground.getVerticesData(VertexBuffer.PositionKind)!;
  for (let i = 0; i < at.length; i += 3)
    at[i + 1] =
      0.05 * Math.sin(at[i] * 1.7) * Math.cos(at[i + 2] * 1.3) +
      0.012 * Math.sin(at[i] * 5.1 + at[i + 2] * 4.3);
  ground.updateVerticesData(VertexBuffer.PositionKind, at);
  ground.refreshBoundingInfo();
  new PhysicsAggregate(ground, PhysicsShapeType.MESH, { mass: 0, friction: 0.8 }, scene);
  for (let x = -9; x <= 9; x += 3) {
    const post = CreateBox("post", { width: 0.3, depth: 0.3, height: 3 }, scene);
    post.position.set(x, 1.5, 6);
    addStaticBox(post, "teak");
  }
}

async function setup(uneven = false) {
  const engine = new NullEngine();
  engines.push(engine);
  engine.getDeltaTime = () => 1000 / 60;
  const scene = new Scene(engine);
  const wasm = readFileSync("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm");
  const havok = await HavokPhysics({ wasmBinary: new Uint8Array(wasm).buffer });
  scene.enablePhysics(GRAVITY.clone(), new HavokPlugin(false, havok));
  scene.getPhysicsEngine()!.setTimeStep(1 / 60);
  if (uneven) unevenGround(scene);
  else {
    const floor = CreateBox("floor", { width: 20, depth: 20, height: 0.2 }, scene);
    floor.position.y = -0.1;
    addStaticBox(floor, "teak");
  }
  const camera = new UniversalCamera("eye", new Vector3(0, 1.6, 0), scene);
  scene.activeCamera = camera;
  const input = new Script();
  const player = new PlayerController(scene, camera, input, new Vector3(0, 0, 0));
  return { scene, camera, input, player };
}

describe("PlayerController on flat ground (real Havok)", () => {
  it("stops where the player lets go, instead of creeping on", async () => {
    const { scene, input, player } = await setup();
    for (let frame = 0; frame < 150; frame++) {
      input.walk = frame > 30 && frame < 120;
      scene.render();
    }
    const stopped = player.feet;
    for (let frame = 0; frame < 300; frame++) scene.render();
    expect(Vector3.Distance(player.feet, stopped)).toBeLessThan(0.002);
    expect(player.speed).toBeLessThan(0.01);
  });

  it("walks at a steady speed, not one that flips every frame", async () => {
    const { scene, input, player } = await setup();
    input.walk = true;
    const steps: number[] = [];
    let last = player.feet.z;
    for (let frame = 0; frame < 120; frame++) {
      scene.render();
      const z = player.feet.z;
      if (frame > 60) steps.push((z - last) * 60);
      last = z;
    }
    for (const speed of steps) expect(speed).toBeCloseTo(DEFAULT_PLAYER_CONFIG.walkSpeed, 2);
  });

  it("covers the same ground a second when the game runs slowly", async () => {
    // Upstairs at 20 fps she ran at two thirds of her pace, and what chased her did not.
    for (const fps of [60, 30, 20, 12]) {
      const { scene, input, player } = await setup();
      scene.getEngine().getDeltaTime = () => 1000 / fps;
      input.walk = true;
      for (let frame = 0; frame < fps; frame++) scene.render();
      const from = player.feet.z;
      for (let frame = 0; frame < fps; frame++) scene.render();
      expect(player.feet.z - from).toBeCloseTo(DEFAULT_PLAYER_CONFIG.walkSpeed, 1);
    }
  });
});

describe("PlayerController camera at rest (TAA needs an exactly still camera)", () => {
  it("holds the view exactly still once Sora stops walking", async () => {
    const { scene, camera, input } = await setup();
    const moved: boolean[] = [];
    for (let frame = 0; frame < 600; frame++) {
      input.walk = frame > 30 && frame < 120;
      scene.render();
      if (frame >= 300) moved.push(camera.hasMoved);
    }
    // Five seconds of standing still: not one frame with a moved camera.
    expect(moved.filter(Boolean)).toHaveLength(0);
  });

  it("stays exactly still for as long as she stands or holds C, on uneven ground and by a post", async () => {
    const { scene, camera, player, input } = await setup(true);
    const spots = [-9, -6, -3, 0, 3, 6, 9].flatMap((x) => [
      [x + 0.36, 6],
      [x + 0.1, 6],
      [x + 0.2, 6.3],
      [x + 1, 1],
    ]);
    const restless: string[] = [];
    for (const [x, z] of spots) {
      input.crouch = false;
      scene.render();
      player.teleport(new Vector3(x, 0.12, z));
      for (let frame = 0; frame < 120; frame++) scene.render();
      for (const crouch of [false, true]) {
        input.crouch = crouch;
        for (let frame = 0; frame < 180; frame++) scene.render();
        let moved = 0;
        for (let frame = 0; frame < 300; frame++) {
          scene.render();
          if (camera.hasMoved) moved++;
        }
        if (moved) restless.push(`${x},${z} ${crouch ? "crouched" : "standing"}: ${moved}`);
      }
    }
    expect(restless).toEqual([]);
  }, 60000);

  it("still moves the camera smoothly while walking", async () => {
    const { scene, camera, input } = await setup();
    input.walk = true;
    let movedFrames = 0;
    for (let frame = 0; frame < 120; frame++) {
      scene.render();
      if (frame > 30 && camera.hasMoved) movedFrames++;
    }
    expect(movedFrames).toBeGreaterThan(85);
    expect(camera.position.z).toBeGreaterThan(1);
  });

  it("never moves the view for a scare unless the player has asked for shake", async () => {
    const { scene, camera, player } = await setup();
    player.yaw = 0.7;
    player.pitch = -0.1;
    for (let i = 0; i < 90; i++) {
      player.dreadTremor = 1;
      if (i % 20 === 0) player.jolt(1.2);
      scene.render();
      expect(camera.rotation.asArray()).toEqual([-0.1, 0.7, 0]);
    }
  });

  it("keeps camera rotation rock-steady and bounded after jolt/tremor and stabilizeCamera()", async () => {
    const { scene, camera, player } = await setup();
    player.scareShake = true;
    player.pitch = -DEFAULT_PLAYER_CONFIG.maxPitch;
    player.dreadTremor = 0.8;
    player.jolt(1.2);
    scene.render();
    // Even at extreme upward look during a jolt, pitch never crosses ±maxPitch into gimbal lock.
    expect(Math.abs(camera.rotation.x)).toBeLessThanOrEqual(DEFAULT_PLAYER_CONFIG.maxPitch + 1e-6);

    // Stabilizing clears all residual roll, jolt, tremor, and inertia immediately.
    player.stabilizeCamera();
    scene.render();
    expect(camera.rotation.z).toBe(0);
    expect(camera.rotationQuaternion).toBeNull();
    expect(player.dreadTremor).toBe(0);
    const yawBefore = camera.rotation.y;
    const pitchBefore = camera.rotation.x;
    for (let i = 0; i < 60; i++) scene.render();
    expect(camera.rotation.y).toBe(yawBefore);
    expect(camera.rotation.x).toBe(pitchBefore);
    expect(camera.rotation.z).toBe(0);
  });
});
