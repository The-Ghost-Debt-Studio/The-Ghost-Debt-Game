import { GATE_ALONG } from "@/episodes/ep1/data/shrineRite";
import { describe, expect, it } from "vitest";
import {
  PLAY,
  TERRAIN,
  WATER_Y,
  borderHeight,
  inside,
  outside,
} from "@/episodes/ep1/data/forestBorder";
import { mistAt } from "@/episodes/ep1/data/forestMist";
import {
  OLD_SHRINE,
  THREAD_WALL_TREES,
  UNDER_BACK,
  forestWalls,
  layoutOldForest,
} from "@/episodes/ep1/data/oldForest";
import {
  CLEARING,
  FENCE_GAP,
  FOREST_BOUNDS,
  TRAIL,
  TRAIL_LENGTH,
  forestDepth,
  forestDistance,
  forestShare,
  trailAt,
  trailDistance,
  trailNear,
} from "@/episodes/ep1/data/oldForestPath";
import { groundMix } from "@/episodes/ep1/data/pathGround";

const flat = () => 0;
const plants = layoutOldForest({ density: 1 });

describe("the old forest behind the farm", () => {
  it("leads from the gap in the fence to the clearing, deep past the farm", () => {
    const gap = trailAt(trailNear(FENCE_GAP.x, -52.78).along);
    expect(gap.z).toBeGreaterThan(FENCE_GAP.minZ + 0.6);
    expect(gap.z).toBeLessThan(FENCE_GAP.maxZ - 0.6);
    expect(inside(PLAY, TRAIL[0][0], TRAIL[0][1])).toBe(true);
    expect(TRAIL_LENGTH).toBeGreaterThan(50);
    expect(TRAIL_LENGTH).toBeLessThan(85);
    expect(outside(PLAY, CLEARING.x, CLEARING.z)).toBeGreaterThan(40);
    const end = TRAIL[TRAIL.length - 1];
    expect(Math.hypot(end[0] - CLEARING.x, end[1] - CLEARING.z)).toBeLessThan(CLEARING.r);
    // It winds: from halfway in, the clearing cannot be seen down a straight line.
    expect(TRAIL_LENGTH).toBeGreaterThan(
      1.15 * Math.hypot(end[0] - TRAIL[0][0], end[1] - TRAIL[0][1]),
    );
  });

  it("keeps the way clear of trunks, and Sora able to pass", () => {
    for (const p of plants) {
      if (p.layer === "under") continue;
      expect(forestDistance(p.x, p.z)).toBeGreaterThan(0.4);
      expect(Math.hypot(p.x - OLD_SHRINE.x, p.z - OLD_SHRINE.z)).toBeGreaterThan(3);
    }
    for (const p of plants.filter((q) => q.layer === "under"))
      expect(trailDistance(p.x, p.z)).toBeGreaterThan(1);
  });

  it("grows nothing on the farm's side of the fence", () => {
    for (const p of plants) expect(outside(PLAY, p.x, p.z)).toBeGreaterThan(0);
  });

  it("closes the forest in round the trail, thickly", () => {
    const giants = plants.filter((p) => p.layer === "canopy");
    for (let s = 24; s < TRAIL_LENGTH; s += 4) {
      const at = trailAt(s);
      const close = giants.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) < 8);
      expect(close.length).toBeGreaterThan(5);
    }
    const count = (layer: string) => plants.filter((p) => p.layer === layer).length;
    console.info(
      `canopy ${count("canopy")} mid ${count("mid")} under ${count("under")} length ${TRAIL_LENGTH.toFixed(1)}`,
    );
    expect(plants.length).toBeLessThan(1600);
    const low = layoutOldForest({ density: 0.4 });
    expect(low.length).toBeLessThan(plants.length * 0.75);
  });

  it("is the same forest every time", () => {
    expect(layoutOldForest({ density: 1 })).toEqual(plants);
  });

  it("leads the thread tree by tree without ever crossing the trail", () => {
    const tied = plants.filter((p) => p.thread !== undefined);
    expect(tied.length).toBeGreaterThan(6);
    expect(THREAD_WALL_TREES.length).toBe(3);
    for (let i = 1; i < tied.length; i++)
      for (let t = 0; t <= 1; t += 0.1) {
        const x = tied[i - 1].x + (tied[i].x - tied[i - 1].x) * t,
          z = tied[i - 1].z + (tied[i].z - tied[i - 1].z) * t;
        expect(trailDistance(x, z)).toBeGreaterThan(1.1);
      }
  });

  it("stands on dry ground that meets the farm's and rises to the clearing", () => {
    for (let s = 0; s <= TRAIL_LENGTH; s += 1) {
      const { x, z } = trailAt(s);
      if (outside(TERRAIN, x, z) < 0) continue;
      expect(forestShare(x, z)).toBe(1);
      expect(borderHeight(x, z, flat)).toBeGreaterThan(WATER_Y + 0.05);
    }
    expect(borderHeight(CLEARING.x, CLEARING.z, flat)).toBeGreaterThan(0.5);
    expect(borderHeight(TERRAIN.minX, -56, () => -0.2)).toBeCloseTo(-0.2);
    // No step too steep to walk anywhere on the way.
    for (let s = 0.5; s <= TRAIL_LENGTH; s += 0.5) {
      const [a, b] = [trailAt(s - 0.5), trailAt(s)];
      if (outside(TERRAIN, a.x, a.z) < 0) continue;
      const rise = borderHeight(b.x, b.z, flat) - borderHeight(a.x, a.z, flat);
      expect(Math.abs(rise)).toBeLessThan(0.16);
    }
    // The open fields elsewhere are as they were.
    expect(forestShare(70, 10)).toBe(0);
    expect(forestShare(-80, 10)).toBe(0);
  });

  it("is walled in on every side but the gap", () => {
    const walls = forestWalls();
    expect(walls.length).toBeLessThan(260);
    const crosses = (ax: number, az: number, bx: number, bz: number) =>
      walls.some((w) => {
        const side = (px: number, pz: number, qx: number, qz: number, x: number, z: number) =>
          (qx - px) * (z - pz) - (qz - pz) * (x - px);
        return (
          side(ax, az, bx, bz, w.ax, w.az) * side(ax, az, bx, bz, w.bx, w.bz) <= 0 &&
          side(w.ax, w.az, w.bx, w.bz, ax, az) * side(w.ax, w.az, w.bx, w.bz, bx, bz) <= 0
        );
      });
    // Walking straight off the trail or out of the clearing always meets a wall.
    for (let s = 5; s < TRAIL_LENGTH; s += 1.3) {
      const { x, z } = trailAt(s);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + 0.13;
        const [bx, bz] = [x + Math.cos(a) * 70, z + Math.sin(a) * 70];
        if (outside(PLAY, bx, bz) < 0 || (bx > -46 && Math.abs(Math.sin(a)) < 0.6)) continue;
        expect(crosses(x, z, bx, bz)).toBe(true);
      }
    }
    // And the trail itself runs into none.
    for (let i = 1; i < TRAIL.length; i++)
      expect(crosses(TRAIL[i - 1][0], TRAIL[i - 1][1], TRAIL[i][0], TRAIL[i][1])).toBe(false);
  });

  it("thins the mist along the trail and lets the mud show through", () => {
    const { x, z } = trailAt(40);
    expect(mistAt(x, z).height).toBeLessThan(mistAt(x + 12, z - 12).height);
    const trodden = Array.from({ length: 40 }, (_, i) => trailAt(8 + i)).map(
      (p) => groundMix(p.x, p.z).mud,
    );
    expect(trodden.reduce((a, b) => a + b, 0) / trodden.length).toBeGreaterThan(0.3);
    expect(groundMix(x + 7, z + 7).mud).toBeLessThan(0.2);
  });

  it("gets deeper as she walks in", () => {
    expect(forestDepth(0, 0)).toBe(0);
    expect(forestDepth(FENCE_GAP.x + 1, -52.8)).toBe(0);
    expect(forestDepth(CLEARING.x, CLEARING.z)).toBe(1);
    expect(inside({ ...FOREST_BOUNDS }, CLEARING.x, CLEARING.z, 14)).toBe(true);
  });

  it("leaves the whole road bare: no grass, and nothing that reaches in over it", () => {
    const low = plants.filter((p) => p.layer === "under");
    expect(low.length).toBeGreaterThan(100);
    for (const p of low) {
      expect(["fern", "shrub"]).toContain(p.species);
      // Its foot stands off by as much as the widest of its leaves spread.
      expect(forestDistance(p.x, p.z)).toBeGreaterThanOrEqual(UNDER_BACK);
    }
  });

  it("leaves room to stand at the gate and see its knots", () => {
    const plants = layoutOldForest({ density: 1 });
    for (const along of [GATE_ALONG, GATE_ALONG - 1.4]) {
      const at = trailAt(along);
      const near = plants.filter(
        (p) =>
          p.layer !== "under" && p.thread === undefined && Math.hypot(p.x - at.x, p.z - at.z) < 3.4,
      );
      expect(near).toEqual([]);
    }
  });
});
