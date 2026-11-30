import { describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { rms, seededRandom } from "@/audio/synth";
import { ClinicDoor, doorLine, tryDoor } from "@/episodes/ep3/ClinicDoors";
import { chainRattle, haspBreak, hingeCreak, pryBoards } from "@/episodes/ep3/audio/doorSounds";
import { DOORS } from "@/episodes/ep3/data/village";

describe("the clinic's locked doors", () => {
  it("open boarded and padlocked doors only with the crowbar, from the near side", () => {
    for (const kind of ["boarded", "padlocked"] as const) {
      expect(tryDoor(kind, false, false)).toBe("need_crowbar");
      expect(tryDoor(kind, true, false)).toBe("open");
      expect(tryDoor(kind, true, true)).toBe("far_side");
    }
  });

  it("lift a chain off by hand from its own side only", () => {
    expect(tryDoor("chained", false, true)).toBe("open");
    expect(tryDoor("chained", true, false)).toBe("far_side");
  });

  it("give Sora a different line for every outcome", () => {
    const lines = new Set<string>();
    for (const kind of ["boarded", "chained", "padlocked"] as const)
      for (const verdict of ["open", "need_crowbar", "far_side"] as const) {
        const line = doorLine(kind, verdict);
        expect(line.length).toBeGreaterThan(10);
        lines.add(line);
      }
    expect(lines.size).toBeGreaterThanOrEqual(7);
  });

  it("make every door sound audible and finite", () => {
    const rate = 22050;
    for (const [make, seconds] of [
      [pryBoards, 1.6],
      [chainRattle, 1.2],
      [haspBreak, 0.9],
      [hingeCreak, 1.8],
    ] as const) {
      const s = make(rate, seededRandom(7));
      expect(s.length).toBe(Math.round(seconds * rate));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(rms(s)).toBeGreaterThan(0.01);
    }
  });

  it("lists every door the clinic plan rigs", () => {
    expect(Object.keys(DOORS).sort()).toEqual(["consulting", "isolation", "records", "sterile"]);
  });

  it("swings into its marked room under a mirrored glTF parent, drops its boards and its collider", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const gltf = new TransformNode("village_axes", scene);
      gltf.scaling.x = -1;
      const root = new TransformNode("interact_door_consulting", scene);
      root.parent = gltf;
      root.position.set(5, -0.5, 6.0);
      root.rotation.y = Math.PI / 2;
      const leaf = CreateBox(
        "door_consulting_leaf",
        { width: 0.94, height: 2.1, depth: 0.04 },
        scene,
      );
      leaf.parent = root;
      leaf.position.set(0.47, 1.05, 0);
      const board = CreateBox(
        "door_consulting_board0",
        { width: 1.2, height: 0.18, depth: 0.02 },
        scene,
      );
      board.parent = root;
      board.position.set(0.47, 1.0, -0.1);
      const swing = new TransformNode("door_consulting_swing", scene);
      swing.parent = root;
      swing.position.set(0.47, 1.0, 0.8);
      const anchor = new TransformNode("col_door_consulting_body", scene);
      const disposeBody = vi.fn();
      Object.defineProperty(anchor, "physicsBody", {
        value: { dispose: disposeBody, shape: { dispose: vi.fn() } },
        writable: true,
      });
      root.computeWorldMatrix(true);
      leaf.computeWorldMatrix(true);
      const closed = leaf.getBoundingInfo().boundingBox.centerWorld.clone();
      swing.computeWorldMatrix(true);
      const into = swing.getAbsolutePosition().clone();

      const door = new ClinicDoor(scene, "consulting", root);
      leaf.computeWorldMatrix(true);
      expect(Vector3.Distance(closed, leaf.getBoundingInfo().boundingBox.centerWorld)).toBeLessThan(
        1e-5,
      );
      expect(door.onSwingSide(into)).toBe(true);
      expect(door.onSwingSide(closed.add(closed.subtract(into)))).toBe(false);

      door.open(true);
      leaf.computeWorldMatrix(true);
      const opened = leaf.getBoundingInfo().boundingBox.centerWorld;
      expect(Vector3.Distance(opened, into)).toBeLessThan(Vector3.Distance(closed, into));
      expect(disposeBody).toHaveBeenCalled();
      expect(board.isEnabled()).toBe(false);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
