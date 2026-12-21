import { describe, expect, it } from "vitest";
import { EXTRA, WATCHERS } from "@/episodes/ep1/data/oldShrine";
import { SHRINE_LINES, hangAt, written } from "@/episodes/ep1/data/shrineStrings";

/** A strip's length, and a small straw person's, at the largest they are hung (m). */
const STRIP = 0.34 * 1.14;
const EYES = 1.62;

describe("the red cords over the shrine's clearing", () => {
  it("hangs everything that a line is given, apart from one another", () => {
    for (const line of SHRINE_LINES) {
      const hung = hangAt(line);
      expect(hung).toHaveLength(line.strips + line.dolls);
      expect(hung.filter(({ doll }) => doll)).toHaveLength(line.dolls);
      for (const [i, { t }] of hung.entries()) {
        expect(t).toBeGreaterThan(0.1);
        expect(t).toBeLessThan(0.9);
        if (i) expect(t - hung[i - 1].t).toBeGreaterThan(0.05);
      }
    }
  });

  it("turns every strip's writing to whoever reads it, and no further than that", () => {
    const at = { x: 1.5, z: 2 };
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2 + 0.1;
      for (const reader of [
        { x: 0, z: 3.2 },
        { x: 4, z: -1 },
      ]) {
        const turned = written(yaw, at, reader);
        const [x, z] = [Math.sin(turned), Math.cos(turned)];
        expect(x * (reader.x - at.x) + z * (reader.z - at.z)).toBeGreaterThanOrEqual(0);
        expect([0, Math.PI].some((half) => Math.abs(turned - yaw - half) < 1e-9)).toBe(true);
      }
    }
  });

  it("passes over the way in above anybody's head, strips and all", () => {
    // The lines that go out before the doors, over where Sora walks up to them.
    const over = SHRINE_LINES.filter(({ toward }) => Math.abs(toward) < 1);
    expect(over.length).toBeGreaterThan(2);
    for (const { tie, high, sag } of over) {
      // Made fast no lower than the face's brow (build-shrine-bindings.py, tie_*).
      expect(tie).toMatch(/^(ridge|brow_)/);
      expect(Math.min(high, 2.5) - sag - STRIP).toBeGreaterThan(EYES + 0.15);
    }
  });

  it("goes out to both sides, over the ring of straw people", () => {
    const sides = (end: string) => SHRINE_LINES.filter(({ tie }) => tie.endsWith(end)).length;
    expect(sides("_left")).toBeGreaterThan(2);
    expect(sides("_right")).toBeGreaterThan(2);
    const reach = Math.max(...[...WATCHERS, EXTRA].map(({ x, z }) => Math.hypot(x, z)));
    expect(reach).toBeLessThan(6);
  });
});
