import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { attachStairGateHinge, GATE_OPEN } from "@/episodes/ep1/prologue/Prologue";

const engines: NullEngine[] = [];
afterEach(() => engines.splice(0).forEach((engine) => engine.dispose()));

/**
 * Reconstructs the exact glTF `__root__` + `interact_door` hierarchy exported by
 * `tools/areas/ep1_area_studio.py`: `interact_door` sits at the middle of the gate,
 * while its iron hinge pins sit on the east post (`x = -4.504` in Babylon world space)
 * and the brass latch sits on the west newel (`x = -3.470`), stairs descending toward `-Z`.
 */
function buildStudioGate() {
  const engine = new NullEngine();
  engines.push(engine);
  const scene = new Scene(engine);

  const gltfRoot = new TransformNode("__root__", scene);
  gltfRoot.rotationQuaternion = new Quaternion(0, 1, 0, 0);
  gltfRoot.scaling.set(1, 1, -1);

  const gate = new TransformNode("interact_door", scene);
  gate.parent = gltfRoot;
  gate.position.set(3.975, 0.5, -6.98);

  const stileE = CreateBox(
    "stair_gate_stile_e",
    { width: 0.055, height: 0.85, depth: 0.034 },
    scene,
  );
  stileE.parent = gate;
  stileE.position.set(0.4775, 0, 0.001);

  const stileW = CreateBox(
    "stair_gate_stile_w",
    { width: 0.055, height: 0.85, depth: 0.034 },
    scene,
  );
  stileW.parent = gate;
  stileW.position.set(-0.4775, 0, 0.001);

  const topRail = CreateBox("stair_gate_top", { width: 1.01, height: 0.065, depth: 0.034 }, scene);
  topRail.parent = gate;
  topRail.position.set(0, 0.3925, 0.001);

  const hingePin0 = CreateBox(
    "stair_gate_hinge_pin_0",
    { width: 0.011, height: 0.068, depth: 0.011 },
    scene,
  );
  hingePin0.parent = gate;
  hingePin0.position.set(0.529, -0.26, 0.022);

  const hingePin1 = CreateBox(
    "stair_gate_hinge_pin_1",
    { width: 0.011, height: 0.068, depth: 0.011 },
    scene,
  );
  hingePin1.parent = gate;
  hingePin1.position.set(0.529, 0.26, 0.022);

  const latch = CreateBox("stair_gate_latch", { width: 0.08, height: 0.03, depth: 0.012 }, scene);
  latch.parent = gate;
  latch.position.set(-0.505, 0.34, 0.03);

  return { scene, gate, stileE, stileW, topRail, hingePin0, latch };
}

describe("Studio stair gate hinge", () => {
  it("keeps the closed pose intact and anchors the hinge at the east post instead of the middle", () => {
    const { scene, gate, stileE, stileW } = buildStudioGate();
    const closedCenter = gate.computeWorldMatrix(true) && gate.getAbsolutePosition().clone();
    stileE.computeWorldMatrix(true);
    stileW.computeWorldMatrix(true);
    const closedEast = stileE.getBoundingInfo().boundingBox.centerWorld.clone();
    const closedWest = stileW.getBoundingInfo().boundingBox.centerWorld.clone();

    const hinge = attachStairGateHinge(scene, gate);
    gate.computeWorldMatrix(true);
    stileE.computeWorldMatrix(true);
    stileW.computeWorldMatrix(true);

    expect(gate.getAbsolutePosition().x).toBeCloseTo(closedCenter.x, 4);
    expect(gate.getAbsolutePosition().z).toBeCloseTo(closedCenter.z, 4);
    expect(stileE.getBoundingInfo().boundingBox.centerWorld.x).toBeCloseTo(closedEast.x, 4);
    expect(stileW.getBoundingInfo().boundingBox.centerWorld.x).toBeCloseTo(closedWest.x, 4);
    // Hinge pivot sits at the east post (`x ≈ -4.504`), nowhere near the gate middle (`-3.975`).
    expect(hinge.pivot.position.x).toBeCloseTo(-4.504, 2);
  });

  it("swings the west latch end inward over the stairs (-Z) while keeping the east stile anchored at the post", () => {
    const { scene, gate, stileE, stileW, latch } = buildStudioGate();
    const hinge = attachStairGateHinge(scene, gate);

    for (const frac of [0.35, 0.7, 1.0]) {
      const angle = GATE_OPEN * frac;
      hinge.pivot.rotationQuaternion = Quaternion.RotationAxis(
        Vector3.Up(),
        hinge.swingSign * angle,
      );
      hinge.pivot.computeWorldMatrix(true);
      gate.computeWorldMatrix(true);
      stileE.computeWorldMatrix(true);
      stileW.computeWorldMatrix(true);
      latch.computeWorldMatrix(true);

      const eastBox = stileE.getBoundingInfo().boundingBox;
      const westBox = stileW.getBoundingInfo().boundingBox;
      const latchPos = latch.getBoundingInfo().boundingBox.centerWorld;

      // East stile stays anchored right beside `stair_gate_post` (x = -4.505) without clipping into it.
      expect(eastBox.minimumWorld.x).toBeGreaterThan(-4.508);
      expect(eastBox.centerWorld.z).toBeGreaterThan(-7.08);
      expect(eastBox.centerWorld.z).toBeLessThan(-6.94);

      // West latch end swings north into the stairwell (-Z), never backward into the hallway (+Z).
      expect(westBox.centerWorld.z).toBeLessThan(-7.3);
      expect(latchPos.z).toBeLessThan(-7.3);
    }

    // Fully open: the latch end has swung deep into the stairwell, clearing the stair opening.
    const openLatchZ = latch.getBoundingInfo().boundingBox.centerWorld.z;
    const openWestX = stileW.getBoundingInfo().boundingBox.centerWorld.x;
    expect(openLatchZ).toBeLessThan(-7.85);
    expect(openWestX).toBeLessThan(-4.15);
  });
});
