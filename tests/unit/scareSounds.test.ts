import { describe, expect, it } from "vitest";
import { creepingStrings, lightsSlam, scareBlow } from "@/audio/sounds/scareSounds";
import { seededRandom } from "@/audio/synth";

const RATE = 22050;

/** Root mean square between two times (s). */
function loudness(side: Float32Array, from: number, to: number): number {
  let sum = 0;
  const a = Math.round(from * RATE);
  const b = Math.min(side.length, Math.round(to * RATE));
  for (let i = a; i < b; i++) sum += side[i] ** 2;
  return Math.sqrt(sum / Math.max(1, b - a));
}

const peak = (side: Float32Array) => side.reduce((m, s) => Math.max(m, Math.abs(s)), 0);

describe("the sounds of a scare", () => {
  it("creep up from almost nothing, and are cut off at their loudest", () => {
    for (const side of creepingStrings(RATE, seededRandom(57), 3.2)) {
      expect(side.length / RATE).toBeCloseTo(3.2, 2);
      expect(side.every(Number.isFinite)).toBe(true);
      expect(loudness(side, 2.7, 3.15)).toBeGreaterThan(5 * loudness(side, 0.3, 0.75));
      expect(Math.abs(side[side.length - 1])).toBeLessThan(0.01);
    }
  });

  for (const kind of ["blade", "iron", "dark", "stab"] as const)
    it(`the ${kind} lands at once, at full weight, and dies away`, () => {
      for (const side of scareBlow(RATE, seededRandom(61), kind)) {
        expect(side.every(Number.isFinite)).toBe(true);
        expect(peak(side)).toBeLessThanOrEqual(0.95 + 1e-6);
        expect(loudness(side, 0, 0.1)).toBeGreaterThan(0.2);
        const end = side.length / RATE;
        expect(loudness(side, end - 0.3, end)).toBeLessThan(0.1 * loudness(side, 0, 0.3));
      }
    });

  it("throw the lights off with one slam", () => {
    const side = lightsSlam(RATE, seededRandom(41));
    expect(side.every(Number.isFinite)).toBe(true);
    expect(loudness(side, 0, 0.1)).toBeGreaterThan(6 * loudness(side, 1.2, 1.8));
  });
});
