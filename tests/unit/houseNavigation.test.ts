import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  GROUND_OBSTACLES,
  groundClear,
  houseDistance,
  housePath,
  levelOf,
  stairAt,
  STAIRS,
} from "@/episodes/ep1/data/houseNavigation";
import { throughDoorways } from "@/episodes/ep1/data/walker";

const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Every leg is a room's, a stair's or clear ground: never a wall, a floor or a post. */
function sound(from: Vector3, way: readonly Vector3[]): void {
  let a = from;
  for (const b of way) {
    const middle = Vector3.Center(a, b);
    if (Math.abs(a.y - b.y) > 0.05)
      expect(
        STAIRS.some((s) =>
          s.points.some(
            (p, i) =>
              i > 0 &&
              Math.abs(Vector3.Distance(a, middle) - Vector3.Distance(b, middle)) < 1e-6 &&
              [s.points[i - 1], p].some((q) => Vector3.Distance(q, a) < 1.2) &&
              [s.points[i - 1], p].some((q) => Vector3.Distance(q, b) < 1.2),
          ),
        ),
        `${a.toString()} to ${b.toString()} is a stair`,
      ).toBe(true);
    else if (levelOf(a) === "house")
      expect(throughDoorways(a, b), `${a.toString()} to ${b.toString()}`).toBe(true);
    else if (levelOf(a) === "ground")
      expect(groundClear(a, b), `${a.toString()} to ${b.toString()}`).toBe(true);
    a = b;
  }
}

describe("the way round Sok's house", () => {
  it("goes down the nearest stairs, and back up after Sora", () => {
    const corridor = at(0, 2.5, -30);
    const funeral = at(-4, 0, -20);
    const down = housePath(corridor, funeral);
    sound(corridor, down);
    expect(down.at(-1)!.y).toBe(0);
    // By the rear stairs, not all the way round by the veranda.
    expect(down.some((p) => p.z < -33)).toBe(true);
    const up = housePath(funeral, corridor);
    sound(funeral, up);
    expect(up.at(-1)!.y).toBe(2.5);
    const front = housePath(at(0, 2.5, -13), at(-9.5, 0, -8));
    expect(front.some((p) => p.x < -9 && p.y === 0)).toBe(true);
    sound(at(0, 2.5, -13), front);
  });

  it("uses the hall trapdoor only while it is open", () => {
    const hall = at(1.5, 2.5, -14);
    const under = at(2.2, 0, -10.8);
    const shut = housePath(hall, under);
    expect(shut.some((p) => p.x < -9)).toBe(true);
    const open = housePath(hall, under, []);
    expect(open.some((p) => Math.abs(p.x - 2.35) < 0.01)).toBe(true);
    expect(houseDistance(hall, under, [])).toBeLessThan(houseDistance(hall, under) / 3);
  });

  it("finds the ground between every pair of places Sora can stand, clear of posts", () => {
    const places = [
      at(0, 0, -16.5),
      at(-7, 0, -32),
      at(7, 0, -29),
      at(0, 0, -5),
      at(11, 0, -20),
      at(16, 0, -18),
      at(-10, 0, -13),
    ];
    for (const a of places)
      for (const b of places) {
        if (a === b) continue;
        const way = housePath(a, b);
        sound(a, way);
        expect(way.at(-1)!.equalsWithEpsilon(b, 1e-6)).toBe(true);
      }
    expect(GROUND_OBSTACLES.length).toBeGreaterThan(40);
  });

  it("follows up into the attic, and knows when it is on a stair", () => {
    const attic = at(1, 5.27, -16);
    const way = housePath(at(0, 2.5, -15), attic);
    expect(way.at(-1)!.y).toBeCloseTo(5.27);
    sound(at(0, 2.5, -15), way.slice(0, -5));
    expect(stairAt(at(-7.5, 1.25, -10.75))?.id).toBe("front");
    expect(stairAt(at(-7.5, 2.5, -15))).toBeNull();
    // Half way down behind her: straight on down, not back to the top.
    const behind = housePath(at(-7, 1.6, -10.75), at(-11, 0, -14));
    expect(behind.every((p) => p.y < 1.7)).toBe(true);
  });
});
