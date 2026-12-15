import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { IncenseSmoke } from "@/shared/IncenseSmoke";
import { JossBundle, refineSticks } from "@/shared/JossSticks";

const makeScene = () => new Scene(new NullEngine());
const UP = new Vector3(0, 1, 0);

/** A plain upright rod from `low` to `high`, as the level has them. */
function rod(scene: Scene, x: number, low: number, high: number, size = 0.003): Mesh {
  const box = CreateBox("rod", { width: size, depth: size, height: high - low }, scene);
  box.position.set(x, (low + high) / 2, 0);
  box.bakeCurrentTransformIntoVertices();
  return box;
}

function level(scene: Scene) {
  const sticks = Mesh.MergeMeshes(
    [rod(scene, 0, 0, 0.06), rod(scene, 0, 0.0605, 0.2, 0.004), rod(scene, 0.1, 0, 0.05)],
    true,
  )!;
  // One curl standing on the first stick, and one fallen a good way off.
  const ash = Mesh.MergeMeshes(
    [rod(scene, 0, 0.201, 0.215, 0.002), rod(scene, 0.05, 0, 0.012, 0.002)],
    true,
  )!;
  return { sticks: [sticks], ash };
}

describe("incense sticks", () => {
  it("makes a stick with real numbers in it, and gives its end", () => {
    const scene = makeScene();
    const bundle = new JossBundle(3);
    const joss = { foot: new Vector3(1, 2, 3), way: UP, stem: 0.05, coat: 0.15 };
    const tip = bundle.add({ ...joss, state: "lit" });
    expect(tip.y).toBeCloseTo(2.2, 3);
    const mesh = bundle.mesh("stick", scene, new PBRMaterial("m", scene));
    const points = mesh.getVerticesData("position")!;
    expect(points.every(Number.isFinite)).toBe(true);
    expect(mesh.getVerticesData("uv")).toHaveLength((points.length / 3) * 2);
  });

  it("remakes a level's plain sticks where they stood, taking only the ash that was on them", () => {
    const scene = makeScene();
    const plain = level(scene);
    const before = plain.ash.getIndices()!.length;
    const made = refineSticks(scene, "pot", plain, new PBRMaterial("m", scene))!;
    expect(made.spent).toEqual(plain.sticks);
    expect(plain.ash.getIndices()).toHaveLength(before / 2);
    // The whole stick burns; the bare splint beside it has long gone out.
    expect(made.tips).toHaveLength(1);
    expect(made.tips[0].y).toBeCloseTo(0.2, 2);
    expect(made.mesh.getBoundingInfo().boundingBox.maximumWorld.x).toBeGreaterThan(0.1);
  });

  it("leaves the bed of ash in the pot, however short the sticks in it have burnt", () => {
    const scene = makeScene();
    const bed = CreateBox("bed", { width: 0.12, depth: 0.12, height: 0.002 }, scene);
    const before = bed.getIndices()!.length;
    const plain = { sticks: [rod(scene, 0, 0, 0.005)], ash: bed, whole: true, gap: 0.01 };
    const made = refineSticks(scene, "pot", plain, new PBRMaterial("m", scene))!;
    expect(made.spent).toEqual(plain.sticks);
    expect(bed.getIndices()).toHaveLength(before);
    expect(made.tips).toHaveLength(0);
  });

  it("leaves the old stubs dead in the pots Sora tends", () => {
    const scene = makeScene();
    const plain = { ...level(scene), dead: () => true };
    const made = refineSticks(scene, "pot", plain, new PBRMaterial("m", scene))!;
    expect(made.tips).toHaveLength(0);
  });
});

describe("incense smoke", () => {
  const eye = new Vector3(0, 1.6, 1);
  const points = (scene: Scene) =>
    scene.getMeshByName("incense_smoke")!.getVerticesData("position")!;

  it("stays in one piece through a long burn, jerky frames and a hard draught", () => {
    const scene = makeScene();
    const smoke = new IncenseSmoke(scene);
    const plume = smoke.add(new Vector3(0, 1, 0), Color3.White());
    for (let i = 0; i < 600; i++) {
      plume.push.x = i > 300 ? 0.8 : 0;
      smoke.update(i % 7 ? 0.016 : 0.4, eye);
    }
    expect(smoke.active).toBe(1);
    expect(points(scene).every((v) => Number.isFinite(v) && Math.abs(v) < 8)).toBe(true);
  });

  it("works out only as many sticks as it has room for, and none far away", () => {
    const smoke = new IncenseSmoke(makeScene(), { low: true });
    for (let i = 0; i < 9; i++) smoke.add(new Vector3(i * 0.3, 1, 0), Color3.White());
    smoke.add(new Vector3(60, 1, 0), Color3.White());
    smoke.update(0.016, eye);
    expect(smoke.active).toBe(4);
  });

  it("lets the last of the smoke drift off when a stick goes out", () => {
    const smoke = new IncenseSmoke(makeScene());
    const plume = smoke.add(new Vector3(0, 1, 0), Color3.White());
    smoke.update(0.016, eye);
    plume.strength = 0;
    for (let i = 0; i < 60; i++) smoke.update(0.016, eye);
    expect(smoke.active).toBe(1);
    for (let i = 0; i < 400; i++) smoke.update(0.016, eye);
    expect(smoke.active).toBe(0);
  });
});
