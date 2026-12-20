import { describe, expect, it } from "vitest";
import {
  inStupaField,
  keepRoadOpen,
  layoutTaxiForest,
  TAXI_ROAD_CLEAR,
  type TaxiPlant,
} from "@/episodes/ep1/travel/taxiForest";
import { TAXI_FOREST_START, taxiRoadPoint, taxiRoadX } from "@/episodes/ep1/travel/taxiMotion";

const TREES = new Set(["tree", "treeFar", "banyan"]);

describe("the ride's forest", () => {
  const plants = layoutTaxiForest([]);

  it("plants nothing on the road, and the same forest every time", () => {
    for (const p of plants) expect(Math.abs(p.lateral)).toBeGreaterThanOrEqual(TAXI_ROAD_CLEAR);
    expect(layoutTaxiForest([])).toEqual(plants);
  });

  it("stands a wall of trees on both sides with no gap, but for the stupas' field", () => {
    for (const side of [-1, 1])
      for (let along = TAXI_FOREST_START + 5; along < 530; along += 2) {
        if (inStupaField(side * 8, along)) continue;
        const near = plants.filter(
          (p) =>
            TREES.has(p.kind) && Math.sign(p.lateral) === side && Math.abs(p.along - along) < 6,
        );
        expect(near.length, `${side} at ${along} m`).toBeGreaterThanOrEqual(3);
      }
  });

  it("keeps the trees off the open field of stupas", () => {
    expect(plants.some((p) => TREES.has(p.kind) && inStupaField(p.lateral, p.along))).toBe(false);
  });

  it("leaves room for what already stands by the road", () => {
    const { x, z } = taxiRoadPoint(8, 220);
    const cleared = layoutTaxiForest([{ x, z, r: 4 }]);
    expect(plants.some((p) => Math.hypot(p.x - x, p.z - z) < 4)).toBe(true);
    expect(cleared.some((p) => Math.hypot(p.x - x, p.z - z) < 4)).toBe(false);
  });

  it("thins only the floor on lean hardware", () => {
    const lean = layoutTaxiForest([], 0.5);
    const trees = (list: TaxiPlant[]) => list.filter((p) => TREES.has(p.kind)).length;
    expect(lean.length).toBeLessThan(plants.length * 0.8);
    expect(trees(lean)).toBeGreaterThan(trees(plants) * 0.9);
  });

  it("turns a low limb away from the road", () => {
    const along = 200;
    const tree: TaxiPlant = {
      kind: "tree",
      lateral: 5,
      along,
      ...taxiRoadPoint(5, along),
      y: -0.5,
      yaw: Math.PI,
      scale: 1,
    };
    const limb = [5, 1.5, 0];
    const tip = (p: TaxiPlant) => {
      const x = p.x + limb[0] * Math.cos(p.yaw) * p.scale;
      const z = p.z - limb[0] * Math.sin(p.yaw) * p.scale;
      return Math.abs(x - taxiRoadX(z));
    };
    expect(tip(tree)).toBeLessThan(2);
    expect(tip(keepRoadOpen(tree, limb))).toBeGreaterThan(2.4);
  });
});
