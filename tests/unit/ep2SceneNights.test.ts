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
import { ROAD } from "@/episodes/ep2/data/scenes";
import { roadCenterX, roadOffset, roadPoint, roadSlope } from "@/episodes/ep2/road/roadCurve";
import { nightRadiance } from "@/episodes/ep2/road/roadPuddles";

/** Each scene's ground with its forest margin: x0, x1 (west, east), z0, z1 (north, south). */
const SCENES: Record<string, { plan: NightPlan; bounds: [number, number, number, number] }> = {
  pagoda: { plan: PAGODA_NIGHT, bounds: [-100, 80, -120, 60] },
  road: { plan: ROAD_NIGHT, bounds: [-52, 42, -72, 134] },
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
  it("keep the curving road and its verges clear end to end", () => {
    for (let z = -60; z <= 130; z += 2)
      for (let lat = -4.5; lat <= 4.5; lat += 0.6) {
        const p = roadPoint(z, lat);
        expect(ROAD_FLOOR.keepClear(p.x, p.z)).toBe(false);
      }
  });

  it("keep off the road's forest path, old temple, and three expanded ritual shops' swept earth", () => {
    expect(ROAD_FLOOR.keepClear(-19.2, -11.4)).toBe(false); // on the forest path behind the old temple
    expect(ROAD_FLOOR.keepClear(-12.0, -0.4)).toBe(false); // Preah Vihear Chas old temple
    const coffin = roadPoint(76.5, -12.5); // expanded coffin rear workshop
    const incense = roadPoint(60.5, -12.0); // expanded incense drying room
    const offering = roadPoint(84.5, 12.0); // expanded offering baisey room
    const westHouse = roadPoint(92.0, -13.0);
    const eastHouse = roadPoint(68.5, 12.6);
    for (const pt of [coffin, incense, offering, westHouse, eastHouse])
      expect(ROAD_FLOOR.keepClear(pt.x, pt.z)).toBe(false);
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

describe("Scene I curved road, Episode 1-style folk shop posters, old temple, and ghost cleanup", () => {
  it("curves naturally while staying straight across the old temple and the bridge", () => {
    expect(roadCenterX(0)).toBeCloseTo(0, 5);
    expect(roadSlope(0)).toBeCloseTo(0, 5);
    expect(roadCenterX(40)).toBeCloseTo(0, 5);
    expect(roadSlope(40)).toBeCloseTo(0, 5);
    // Genuine S-curves in the forest tunnel and through the hamlet
    expect(roadCenterX(19)).toBeCloseTo(-3.2, 2);
    expect(roadCenterX(68)).toBeCloseTo(3.9, 2);
    expect(roadCenterX(104)).toBeCloseTo(-4.4, 2);
    // Perpendicular offset round-trip matches lateral shift
    const pt = roadPoint(76.5, -8.0);
    expect(Math.abs(roadOffset(pt.x, pt.z) - -8.0)).toBeLessThan(0.15);
  });

  it("ships Episode 1-style weathered folk posters, 2K old temple art, and deletes old ghosts/shops", () => {
    const stems = [
      "banner_coffin_shop",
      "board_coffin_services",
      "poster_coffin_wall",
      "banner_incense_shop",
      "board_incense_brands",
      "poster_incense_wall",
      "banner_offering_shop",
      "board_offering_prices",
      "poster_offering_wall",
      "temple_mural",
      "temple_kala",
      "temple_yantra",
    ];
    for (const s of stems) {
      expect(existsSync(`public/assets/ep2/road-brands/${s}_bc.webp`), `${s}_bc`).toBe(true);
      expect(existsSync(`public/assets/ep2/road-brands/${s}_n.webp`), `${s}_n`).toBe(true);
    }
    expect(existsSync("public/assets/ep2/road-brands/atlas_ritual_packs_bc.webp")).toBe(true);
    for (const removed of [
      "public/assets/ep2/ep2_kmaoch.glb",
      "public/assets/ep2/ep2_red.glb",
      "public/assets/ep2/road-brands/banner_noodle_shop_bc.webp",
      "public/assets/ep2/road-brands/banner_grocery_shop_bc.webp",
      "public/assets/ep2/road-brands/banner_tasaing_shop_bc.webp",
    ]) {
      expect(existsSync(removed), `removed ${removed}`).toBe(false);
    }
    for (const hero of ["old_coffin", "funeral_flowers", "funeral_things", "funeral_food"]) {
      expect(existsSync(`public/assets/ep1/${hero}.glb`), hero).toBe(true);
    }
  });

  it("registers indoor room bounds covering the old temple and all three expanded shops (including rear wings)", () => {
    const insideAny = (x: number, z: number) =>
      ROAD.rooms.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
    expect(insideAny(-10.2, -0.4)).toBe(true); // Old temple nave
    expect(insideAny(-16.0, -0.4)).toBe(true); // Old temple raised sanctum
    for (const [z, side] of [
      [60.5, -1],
      [76.5, -1],
      [84.5, 1],
    ] as const) {
      const main = roadPoint(z, side * 8.8);
      const rear = roadPoint(z, side * 12.6);
      expect(insideAny(main.x, main.z), `shop main at z=${z}`).toBe(true);
      expect(insideAny(rear.x, rear.z), `shop rear at z=${z}`).toBe(true);
    }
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
