import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import {
  DOORWAY_TIMES,
  FLASH_TIMES,
  HOUSE_FLOOR,
  PACE,
  WALKWAY_TIMES,
  walkwayStands,
} from "@/episodes/ep1/data/villageHaunts";
import { taxiElectrics, taxiPass, taxiPassBeat } from "@/episodes/ep1/travel/taxiApparitions";
import { easeDim } from "@/render/look";
import { gutter, swell } from "@/shared/motion/flicker";
import { Tumble } from "@/shared/motion/tumble";
import { Lean } from "@/shared/motion/lean";
import { BowlRoll } from "@/shared/motion/bowlRoll";
import { Notice } from "@/shared/notice";
import { behindLeaves } from "@/shared/sight";

/** The most flashes (a fall and a rise of a tenth or more) in any one second of `level`. */
function flashes(level: (t: number) => number, from: number, to: number): number {
  const at: number[] = [];
  let high = level(from);
  let low = high;
  let falling = false;
  for (let t = from; t <= to; t += 1 / 240) {
    const v = level(t);
    if (falling) {
      low = Math.min(low, v);
      if (v > low + 0.1) {
        at.push(t);
        falling = false;
        high = v;
      }
    } else {
      high = Math.max(high, v);
      if (v < high - 0.1) {
        falling = true;
        low = v;
      }
    }
  }
  return Math.max(0, ...at.map((t) => at.filter((u) => u >= t && u < t + 1).length));
}

describe("the haunting's light", () => {
  it("never flashes more than three times in a second", () => {
    for (let seed = 0; seed < 12; seed++)
      expect(flashes((t) => gutter(t, seed), 0, 60)).toBeLessThanOrEqual(3);
    const cross = taxiPassBeat(taxiPass("crossing"));
    expect(flashes(taxiElectrics, cross - 2, cross + 2)).toBeLessThanOrEqual(3);
  });

  it("gutters without a jump, differently each time", () => {
    const dips = new Set<number>();
    for (let t = 0; t < 30; t += 1 / 240) {
      const v = gutter(t, 1);
      expect(v).toBeGreaterThan(0.05);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - gutter(t + 1 / 240, 1))).toBeLessThan(0.06);
      dips.add(Math.round(v * 20));
    }
    expect(dips.size).toBeGreaterThan(10);
  });

  it("swells and ebbs to nothing", () => {
    expect(swell(0, 0, 1, 2, 3)).toBe(0);
    expect(swell(1.5, 0, 1, 2, 3)).toBe(1);
    expect(swell(3, 0, 1, 2, 3)).toBe(0);
  });

  it("falls dark at once and lifts slowly, however it is set", () => {
    let dark = 1;
    for (let t = 0; t < 0.12; t += 1 / 60) dark = easeDim(dark, 0.04, 1 / 60);
    expect(dark).toBeLessThan(0.12);
    const next = easeDim(dark, 1, 1 / 60);
    expect(next - dark).toBeLessThan(0.09);
    for (let t = 0; t < 2; t += 1 / 60) dark = easeDim(dark, 1, 1 / 60);
    expect(dark).toBe(1);
  });

  it("gives each scare its set-up, and a silence after it", () => {
    const { sinks, shows, lifts, strikes } = DOORWAY_TIMES;
    expect([sinks, shows, lifts, strikes]).toEqual([sinks, shows, lifts, strikes].sort());
    expect(FLASH_TIMES.waits).toBeGreaterThan(FLASH_TIMES.sinks);
    expect(PACE.breath).toBeLessThan(PACE.indoorDetail);
  });
});

describe("something that falls", () => {
  const node = () => new TransformNode("thing", new Scene(new NullEngine()));
  const turn = (x: number, y = 0, z = 0) => Quaternion.FromEulerAngles(x, y, z);

  it("takes the time its height takes", () => {
    const fall = new Tumble(new Vector3(0, 1.5, 0), turn(0), [
      { at: new Vector3(0.2, 0, 0), turn: turn(1) },
    ]);
    expect(fall.seconds).toBeCloseTo(Math.sqrt((2 * 1.5) / 9.81), 3);
  });

  it("bounces, rolls and lies still with no jump in place or turn", () => {
    const rest = new Vector3(0.7, 0, 0.3);
    const fall = new Tumble(new Vector3(0, 0.8, 0), turn(0), [
      { at: new Vector3(0.3, 0, 0.1), turn: turn(1.1, 2.8) },
      { at: new Vector3(0.45, 0, 0.18), turn: turn(1.1, 1.6), hop: 0.07 },
      { at: rest, turn: turn(1.1, 0.4), roll: 1 },
    ]);
    const thing = node();
    const step = 1 / 120;
    let before: Vector3 | null = null;
    let turned: Quaternion | null = null;
    let peak = 0;
    for (let t = 0; t <= fall.seconds + 0.1; t += step) {
      fall.pose(t, thing);
      expect(thing.position.y).toBeGreaterThan(-1e-3);
      if (t > fall.lands(0)) peak = Math.max(peak, thing.position.y);
      if (before && turned) {
        expect(Vector3.Distance(before, thing.position)).toBeLessThan(0.05);
        const dot = Math.min(1, Math.abs(Quaternion.Dot(turned, thing.rotationQuaternion!)));
        expect(2 * Math.acos(dot)).toBeLessThan(0.2);
      }
      before = thing.position.clone();
      turned = thing.rotationQuaternion!.clone();
    }
    expect(peak).toBeCloseTo(0.07, 2);
    expect(Vector3.Distance(thing.position, rest)).toBeLessThan(1e-6);
  });
});

describe("Sora's line of sight", () => {
  const plant = { x: 0, z: 5, radius: 1, bottom: 0, top: 4 };
  const eye = { x: 0, y: 1.6, z: 0 };

  it("is stopped by a plant in the way, not by one beside, beyond or below it", () => {
    expect(behindLeaves(eye, { x: 0, y: 1.6, z: 10 }, [plant])).toBe(true);
    expect(behindLeaves(eye, { x: 8, y: 1.6, z: 10 }, [plant])).toBe(false);
    expect(behindLeaves(eye, { x: 0, y: 1.6, z: 3 }, [plant])).toBe(false);
    expect(behindLeaves(eye, { x: 0, y: 12, z: 10 }, [plant])).toBe(false);
  });

  it("puts the woman grounded on the walkway boards where Sora is looking", () => {
    const [first] = walkwayStands({ x: 14, z: -8 }, { x: 0, z: -1 });
    expect(first.x).toBe(14);
    expect(first.y).toBe(HOUSE_FLOOR);
    expect(WALKWAY_TIMES.floats).toBe(0);
    expect(walkwayStands({ x: 14, z: -8 }, { x: 0, z: 1 })).toHaveLength(0);
  });
});

describe("Notice", () => {
  it("waits for a real look, forgives a glance away, and knows when it was missed", () => {
    const seen = new Notice(0.5, 6);
    for (let i = 0; i < 4; i++) seen.step(0.1, true);
    seen.step(0.1, false);
    expect(seen.taken).toBe(false);
    seen.step(0.2, true);
    expect(seen.taken).toBe(true);
    const missed = new Notice(0.5, 6);
    for (let i = 0; i < 70; i++) missed.step(0.1, false);
    expect(missed.missed).toBe(true);
  });
});

describe("Lean", () => {
  it("tips things about a world line, even under a mirrored parent, and puts them back exactly", () => {
    const scene = new Scene(new NullEngine());
    const root = new TransformNode("__root__", scene);
    root.scaling.set(1, 1, -1);
    root.rotationQuaternion = Quaternion.FromEulerAngles(0, Math.PI, 0);
    const vase = new TransformNode("vase", scene);
    vase.parent = root;
    vase.position.set(-1.5, 0.8, -15.9);
    vase.computeWorldMatrix(true);
    const before = vase.getAbsolutePosition().clone();
    const pivot = new Vector3(before.x, 0.6, before.z);
    const lean = new Lean([vase], pivot, Vector3.Right());
    lean.turn(0.4);
    vase.computeWorldMatrix(true);
    const after = vase.getAbsolutePosition();
    expect(Vector3.Distance(after, pivot)).toBeCloseTo(0.2, 5);
    expect(after.z - before.z).toBeCloseTo(0.2 * Math.sin(0.4), 5);
    lean.rest();
    expect(vase.position.asArray()).toEqual([-1.5, 0.8, -15.9]);
    expect(vase.rotationQuaternion).toBeNull();
  });
});

describe("BowlRoll", () => {
  const roll = new BowlRoll({
    from: new Vector3(0, 0.79, 0),
    heading: new Vector3(1, 0, 0),
    radius: 0.083,
    height: 0.065,
    slide: 0.3,
    roll: 1.25,
    ground: (x) => 0.14 - 0.02 * x,
  });
  const node = new TransformNode("bowl", new Scene(new NullEngine()));

  it("starts as it stood, never jumps, and never goes into the ground", () => {
    roll.pose(0, node);
    expect(Vector3.Distance(node.position, new Vector3(0, 0.79, 0))).toBeLessThan(1e-6);
    const step = 1 / 120;
    const last = node.position.clone();
    for (let t = step; t <= roll.seconds; t += step) {
      roll.pose(t, node);
      expect(Vector3.Distance(node.position, last)).toBeLessThan(0.06);
      last.copyFrom(node.position);
      const up = Vector3.Up().applyRotationQuaternion(node.rotationQuaternion!);
      const lowest =
        node.position.y +
        Math.min(0, 0.065 * up.y) -
        0.083 * Math.sqrt(Math.max(0, 1 - up.y * up.y));
      expect(lowest).toBeGreaterThan(0.14 - 0.02 * node.position.x - 0.012);
    }
  });

  it("comes to lie mouth up on the ground, well out from where it stood", () => {
    roll.pose(roll.seconds + 5, node);
    const up = Vector3.Up().applyRotationQuaternion(node.rotationQuaternion!);
    expect(up.y).toBeCloseTo(1, 5);
    expect(node.position.x).toBeGreaterThan(1.8);
    expect(node.position.y).toBeCloseTo(0.14 - 0.02 * node.position.x, 2);
  });
});
