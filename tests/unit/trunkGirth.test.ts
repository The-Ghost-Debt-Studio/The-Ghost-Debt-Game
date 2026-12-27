import { describe, expect, it } from "vitest";
import { girthRadius, hullOf, sliceBark, trunkGirth } from "@/render/trunkGirth";

/** A standing prism with the outline `points`, between two heights: its sides as triangles. */
function prism(points: readonly (readonly [number, number])[], from: number, to: number): number[] {
  const out: number[] = [];
  points.forEach(([ax, az], i) => {
    const [bx, bz] = points[(i + 1) % points.length];
    out.push(ax, from, az, bx, from, bz, bx, to, bz);
    out.push(ax, from, az, bx, to, bz, ax, to, az);
  });
  return out;
}

/** A trunk of 24 sides, 0.4 m through, with every other rib standing `deep` out of a hollow. */
const ribbed = (deep: number, x = 3, z = -5) =>
  Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2;
    const r = i % 2 ? 0.4 : 0.4 - deep;
    return [x + Math.cos(a) * r, z + Math.sin(a) * r] as const;
  });

describe("a cord pulled tight round a trunk", () => {
  const band = { from: 1, to: 1.4, rings: 5 };

  it("lies on the ribs of the bark and straight across the hollows between them", () => {
    const girth = trunkGirth(prism(ribbed(0.12), 0, 3), band, { x: 3, z: -5 }, 1)!;
    expect(girth.x).toBeCloseTo(3, 3);
    expect(girth.z).toBeCloseTo(-5, 3);
    for (let k = 0; k < 90; k++) {
      const r = girthRadius(girth, (k / 90) * Math.PI * 2, 1.2);
      expect(r).toBeLessThanOrEqual(0.4 + 1e-6);
      // Never sunk into a hollow, where the bark beside it would hide it.
      expect(r).toBeGreaterThan(0.4 * Math.cos(Math.PI / 12) - 1e-6);
    }
  });

  it("follows a trunk that is thicker lower down", () => {
    const low = prism(ribbed(0, 0, 0), 0, 1.2);
    const cone = low.map((v, i) => (i % 3 === 1 ? v : v * (low[i - (i % 3) + 1] > 0.6 ? 0.5 : 1)));
    const girth = trunkGirth(cone, { from: 0.2, to: 1, rings: 9 }, { x: 0, z: 0 }, 1)!;
    expect(girthRadius(girth, 0.3, 0.3)).toBeGreaterThan(girthRadius(girth, 0.3, 0.9) + 0.05);
  });

  it("is not tied where there is no bark all the way round", () => {
    const half = prism(ribbed(0), 0, 3).slice(0, 9 * 6);
    expect(trunkGirth(half, band, { x: 3, z: -5 }, 1)).toBeNull();
    expect(trunkGirth([], band, { x: 3, z: -5 }, 1)).toBeNull();
  });

  it("leaves out what grows further off than its reach", () => {
    const both = [...prism(ribbed(0), 0, 3), ...prism(ribbed(0, 6, -5), 0, 3)];
    const cut = sliceBark(both, 1.2, { x: 3, z: -5 }, 1);
    expect(Math.max(...cut.map(([x]) => x))).toBeLessThan(3.5);
    expect(hullOf(cut).length).toBeGreaterThan(20);
  });
});
