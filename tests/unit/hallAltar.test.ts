import { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import {
  SHELF_EDGE,
  SOOT,
  deadLotuses,
  shedWax,
  sootedWall,
  sunken,
} from "@/episodes/ep1/village/AltarYears";
import { ALTAR_SURFACES, boardUvs, refineHallAltar } from "@/episodes/ep1/village/HallAltar";
import { VILLAGE_BRAND_IDS } from "@/episodes/ep1/village/VillageBrandLibrary";
import { TurnedWork } from "@/shared/TurnedWork";

const makeScene = () => new Scene(new NullEngine());

/** Every face must be wound so that it is seen from the side its normals point to. */
function facing(mesh: Mesh): number {
  const p = mesh.getVerticesData("position")!;
  const n = mesh.getVerticesData("normal")!;
  const at = (list: ArrayLike<number>, i: number) =>
    new Vector3(list[i * 3], list[i * 3 + 1], list[i * 3 + 2]);
  const indices = mesh.getIndices()!;
  let wrong = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const out = Vector3.Cross(at(p, b).subtract(at(p, a)), at(p, c).subtract(at(p, a)));
    if (Vector3.Dot(out, at(n, a).add(at(n, b)).add(at(n, c))) > 1e-12) wrong++;
  }
  return wrong;
}

describe("the family altar upstairs", () => {
  it("only wears map sets that are there", () => {
    const ids = new Set<string>(VILLAGE_BRAND_IDS);
    for (const { map, worn } of Object.values(ALTAR_SURFACES)) {
      expect(ids).toContain(`${map}_bc`);
      expect(ids).toContain(`${map}_n`);
      if (worn) expect(ids).toContain(`${map}_r`);
    }
  });

  it("turns, rods, balls and sheets that face outwards, with real numbers in them", () => {
    const scene = makeScene();
    const work = new TurnedWork()
      .lathe(
        [
          [0, 0],
          [0.04, 0],
          [0.05, 0.06],
          [0.045, 0.06],
          [0.035, 0.01],
          [0, 0.01],
        ],
        new Vector3(1, 2, 3),
      )
      .rod([Vector3.Zero(), new Vector3(0.1, 0.02, 0), new Vector3(0.2, 0, 0.1)], 0.004)
      .ball(Vector3.Zero(), new Vector3(0.04, 0.03, 0.04), new Vector3(0.4, 1, 0))
      .sheet(6, 4, (u, v) => new Vector3(u, Math.sin(u * 4) * 0.05, v));
    const mesh = work.build("work", scene);
    for (const kind of ["position", "normal", "uv", "color"])
      expect(Array.from(mesh.getVerticesData(kind)!).every(Number.isFinite)).toBe(true);
    expect(facing(mesh)).toBe(0);
  });

  it("lays the grain along a board, whichever way the board stands", () => {
    const scene = makeScene();
    for (const size of [
      { width: 1, height: 0.1, depth: 0.04 },
      { width: 0.1, height: 1, depth: 0.04 },
    ]) {
      const board = CreateBox("board", size, scene);
      boardUvs(board, 0.5);
      const uv = board.getVerticesData("uv")!;
      const along = Array.from(uv).filter((_, i) => i % 2 === 0);
      const across = Array.from(uv).filter((_, i) => i % 2 === 1);
      const span = (list: number[]) => Math.max(...list) - Math.min(...list);
      expect(span(along)).toBeCloseTo(2, 1);
      expect(span(across)).toBeLessThan(0.6);
    }
  });

  it("gives the incense pot a bed of ash, right up to the brass", () => {
    const scene = makeScene();
    const container = new AssetContainer(scene);
    for (const material of ["M_hall_altar_brass", "M_hall_altar_ash"]) {
      const made = new PBRMaterial(material, scene);
      container.materials.push(made);
      const mesh = CreateBox(`hall_altar_brassware_${material}`, { size: 0.1 }, scene);
      mesh.material = made;
      container.meshes.push(mesh);
    }
    refineHallAltar(scene, container);
    const bed = container.meshes.filter((m) => m.material?.name === "M_hall_altar_ash");
    expect(bed).toHaveLength(1);
    const box = bed[0].getBoundingInfo().boundingBox;
    expect(box.extendSizeWorld.x).toBeGreaterThan(0.061);
    // Above the sticks' feet, below the rim.
    expect(box.minimumWorld.y).toBeGreaterThan(3.95 + 0.079);
    expect(box.maximumWorld.y).toBeLessThan(3.95 + 0.1);
    expect(container.meshes.every((m) => !m.isDisposed())).toBe(true);
  });

  it("sheds wax that goes over the shelf's edge but never down to the things on the step", () => {
    const scene = makeScene();
    const stick = new Vector3(0.25, 3.95, -17.25);
    let k = 0;
    const mesh = shedWax(stick, () => (k = (k * 16807 + 11) % 2147483647) / 2147483647).build(
      "wax",
      scene,
    );
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    expect(hi.z).toBeGreaterThan(SHELF_EDGE);
    expect(hi.z).toBeLessThan(SHELF_EDGE + 0.02);
    expect(lo.y).toBeLessThan(3.95 - 0.03);
    expect(lo.y).toBeGreaterThan(3.95 - 0.13);
    // Clear of the incense pot's ears and of the vases.
    expect(lo.x).toBeGreaterThan(0.1);
    expect(hi.x).toBeLessThan(0.44);
  });

  it("keeps the dead lotuses over the shelf, hanging from the vase", () => {
    const scene = makeScene();
    for (const side of [-1, 1]) {
      const mouth = new Vector3(side * 0.5, 4.15, -17.28);
      let k = 5;
      const random = () => (k = (k * 16807 + 11) % 2147483647) / 2147483647;
      const { petals, stalks } = deadLotuses(mouth, side, random);
      for (const work of [petals, stalks]) {
        const mesh = work.build("lotus", scene);
        const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
        expect(Array.from(mesh.getVerticesData("position")!).every(Number.isFinite)).toBe(true);
        expect(lo.y).toBeGreaterThan(3.949);
        expect(hi.y).toBeLessThan(4.45);
        expect(lo.z).toBeGreaterThan(-17.47);
        expect(hi.z).toBeLessThan(SHELF_EDGE);
      }
    }
  });

  it("lays the smoke on the wall, facing the room, clear of the pictures beside it", () => {
    const mesh = sootedWall().build("soot", makeScene());
    expect(facing(mesh)).toBe(0);
    expect(mesh.getVerticesData("normal")![2]).toBeGreaterThan(0.99);
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    expect(Math.max(-lo.x, hi.x)).toBeLessThan(0.97);
    expect(hi.y).toBeCloseTo(SOOT.foot + SOOT.high);
  });

  it("lets an old orange sink, never swell or turn inside out", () => {
    const form = sunken(2.3);
    for (let i = 0; i <= 20; i++)
      for (let k = 0; k <= 20; k++) {
        expect(form(i / 20, k / 20)).toBeGreaterThan(0.7);
        expect(form(i / 20, k / 20)).toBeLessThan(1.03);
      }
  });
});
