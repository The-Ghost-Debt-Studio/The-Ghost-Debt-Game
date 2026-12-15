import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PAGODA_NIGHT,
  ROAD_NIGHT,
  VAULT_NIGHT,
  type NightPlan,
} from "@/episodes/ep2/audio/nightPlans";
import { soundUrls } from "@/episodes/ep2/audio/recordings";
import { ROAD_FLOOR, VAULT_FLOOR } from "@/episodes/ep2/forestUndergrowth";
import { nightRadiance } from "@/episodes/ep2/road/roadPuddles";

/** Each scene's ground with its forest margin: x0, x1 (west, east), z0, z1 (north, south). */
const SCENES: Record<string, { plan: NightPlan; bounds: [number, number, number, number] }> = {
  pagoda: { plan: PAGODA_NIGHT, bounds: [-100, 80, -120, 60] },
  road: { plan: ROAD_NIGHT, bounds: [-45, 30, -72, 134] },
  vault: { plan: VAULT_NIGHT, bounds: [-40, 100, -50, 25] },
};

const inside = (p: { x: number; z: number }, [x0, x1, z0, z1]: number[]) =>
  p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1;

describe("Episode 2's night, scene by scene", () => {
  it("plays every bed from a recording that is there", () => {
    for (const [scene, { plan }] of Object.entries(SCENES))
      for (const bed of plan.beds)
        for (const url of soundUrls(bed.name, ""))
          expect(existsSync(`public/${url}`), `${scene}: ${url}`).toBe(true);
  });

  it("sets every bed, pool and gecko inside its own scene", () => {
    for (const [scene, { plan, bounds }] of Object.entries(SCENES)) {
      for (const bed of plan.beds)
        expect(inside(bed.at, bounds), `${scene}: ${bed.name}`).toBe(true);
      for (const p of [...plan.water, ...plan.eaves])
        expect(inside(p, bounds), `${scene}: ${p.toString()}`).toBe(true);
      expect(plan.eaves.length, scene).toBeGreaterThan(0);
    }
  });

  it("drips only where there is still water", () => {
    expect(VAULT_NIGHT.water).toHaveLength(0);
    expect(ROAD_NIGHT.water.length).toBeGreaterThan(0);
  });

  it("gives the road and the scripture house their own rooms, never the pagoda's hall or library", () => {
    for (const plan of [ROAD_NIGHT, VAULT_NIGHT])
      for (let x = -40; x <= 30; x += 5)
        for (let z = -40; z <= 120; z += 5) {
          expect(plan.space(x, z, { safe: false, inHall: false })).toBe("jungle");
          expect(plan.space(x, z, { safe: false, inHall: true })).toBe("kuti");
        }
  });
});

describe("Episode 2's forest floor companions", () => {
  it("keep the road and its verges clear end to end", () => {
    for (let z = -60; z <= 130; z += 2)
      for (let x = -4.8; x <= 4.8; x += 0.6) expect(ROAD_FLOOR.keepClear(x, z)).toBe(false);
  });

  it("keep off the road's forest path and its buildings' swept earth", () => {
    expect(ROAD_FLOOR.keepClear(-15.6, -13.8)).toBe(false); // on the forest path
    expect(ROAD_FLOOR.keepClear(-10, 69)).toBe(false); // Heng's coffin shop
    expect(ROAD_FLOOR.keepClear(12, 77)).toBe(false); // the east stilt house
    expect(ROAD_FLOOR.keepClear(-30, 20)).toBe(true); // the forest west of the road
  });

  it("keep off the scripture house, its yard, the sala, the paths and the shrine", () => {
    expect(VAULT_FLOOR.keepClear(0, -30)).toBe(false); // the house
    expect(VAULT_FLOOR.keepClear(-10, 0)).toBe(false); // the stupa yard
    expect(VAULT_FLOOR.keepClear(12, 8)).toBe(false); // the sala
    expect(VAULT_FLOOR.keepClear(0, -15)).toBe(false); // the path to the house
    expect(VAULT_FLOOR.keepClear(80, -7)).toBe(false); // the memory shrine
    expect(VAULT_FLOOR.keepClear(-35, 20)).toBe(true); // the forest's edge
  });
});

describe("the road's puddles", () => {
  const brightness = ([r, g, b]: readonly number[]) => r + g + b;
  const deg = (d: number) => Math.tan((d * Math.PI) / 180);

  it("hold the mist low down the road and the canopy a little higher", () => {
    const mist = brightness(nightRadiance(0, deg(1), 1));
    expect(mist).toBeGreaterThan(brightness(nightRadiance(0, deg(25), 1)) * 2);
    expect(brightness(nightRadiance(0, deg(1), -1))).toBe(mist);
  });

  it("hold the forest's dark wall across the road", () => {
    expect(brightness(nightRadiance(1, deg(10), 0))).toBeLessThan(
      brightness(nightRadiance(0, deg(1), 1)) / 2,
    );
  });

  it("hold the strip of overcast the road cuts overhead", () => {
    expect(brightness(nightRadiance(0, 1, 0.05))).toBeGreaterThan(
      brightness(nightRadiance(0.7, 0.7, 0)),
    );
  });
});
