import { describe, expect, it } from "vitest";
import { lampDies, scissorSnip, sewingMachine } from "@/audio/sounds/shopSounds";
import { seededRandom } from "@/audio/synth";
import { SHADOW_CLIPS } from "@/episodes/ep1/data/shopHaunts";

const RATE = 22050;

describe("the empty shops' sounds", () => {
  for (const [name, make] of Object.entries({ lampDies, scissorSnip, sewingMachine }))
    it(`${name} is finite, audible and within the peak`, () => {
      const samples = make(RATE, seededRandom(3));
      let peak = 0;
      for (const s of samples) {
        if (!Number.isFinite(s)) throw new Error("not finite");
        peak = Math.max(peak, Math.abs(s));
      }
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(0.9 + 1e-6);
    });

  it("sews in time with the shadow, and loops without a click", () => {
    const loop = sewingMachine(RATE, seededRandom(3));
    expect(loop.length / RATE).toBeCloseTo(SHADOW_CLIPS.sew, 2);
    let step = 0;
    for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
    expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(step);
  });

  it("is silent by the time each of them ends", () => {
    for (const make of [lampDies, scissorSnip]) {
      const s = make(RATE, seededRandom(8));
      expect(Math.abs(s[s.length - 1])).toBeLessThan(0.02);
    }
  });
});
