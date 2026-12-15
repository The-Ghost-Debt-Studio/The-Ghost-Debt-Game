import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { GramophoneGovernor } from "@/episodes/ep1/act2/GramophoneGovernor";
import {
  GOVERNOR,
  GRAMOPHONE_CODE,
  GRAMOPHONE_PASSWORD,
  SOK_WALL_CLUES,
  checkGramophonePassword,
} from "@/episodes/ep1/data/investigation";

describe("Sok’s gramophone governor", () => {
  it("requires sustained active listening and resets when Sora steps away", () => {
    const flags = new Flags();
    const governor = new GramophoneGovernor(flags);
    governor.adjust(78 - governor.rpm);
    expect(governor.update(1, true)).toBe(false);
    expect(governor.update(10, false)).toBe(false);
    expect(governor.update(1, true)).toBe(false);
    expect(governor.update(0.9, true)).toBe(true);
    expect(flags.get("ep1.gramophone.solved", false)).toBe(true);
    expect(flags.get("ep1.gramophone.heard", false)).toBe(false);
    expect(governor.update(10, true)).toBe(false);
  });

  it("does not solve at the wrong speed or when sweeping past the correct setting", () => {
    const governor = new GramophoneGovernor(new Flags());
    governor.adjust(13);
    expect(governor.rpm).toBe(77);
    expect(governor.update(90, true)).toBe(false);
    governor.adjust(1);
    expect(governor.update(0.8, true)).toBe(false);
    governor.adjust(1);
    governor.adjust(-1);
    expect(governor.update(1.2, true)).toBe(false);
    expect(governor.update(0.7, true)).toBe(true);
  });

  it("restores partial tuning, clamps damaged values and locks a solved record", () => {
    const flags = new Flags();
    const first = new GramophoneGovernor(flags);
    first.adjust(5);
    const restored = new Flags();
    restored.load(flags.toJSON());
    expect(new GramophoneGovernor(restored).rpm).toBe(69);
    restored.set("ep1.gramophone.rpm", -500);
    expect(new GramophoneGovernor(restored).rpm).toBe(GOVERNOR.min);
    restored.set("ep1.gramophone.rpm", NaN);
    expect(new GramophoneGovernor(restored).rpm).toBe(GOVERNOR.initial);
    restored.set("ep1.gramophone.solved", true);
    const solved = new GramophoneGovernor(restored);
    solved.adjust(-20);
    expect(solved.rpm).toBe(GOVERNOR.correct);
  });

  it("solves cleanly via 3-step calibration solveNow() and locks at 78 RPM", () => {
    const flags = new Flags();
    const governor = new GramophoneGovernor(flags);
    expect(GRAMOPHONE_CODE.winds).toBe(4);
    expect(GRAMOPHONE_CODE.rpm).toBe(GOVERNOR.correct);
    expect(GRAMOPHONE_CODE.groove).toBe(2);
    expect(governor.solveNow()).toBe(true);
    expect(governor.solved).toBe(true);
    expect(governor.rpm).toBe(GOVERNOR.correct);
    expect(flags.get("ep1.gramophone.solved", false)).toBe(true);
    expect(governor.solveNow()).toBe(false);
  });

  it("resets governor rpm and steady-hold cleanly from rolled-back checkpoint flags", () => {
    const flags = new Flags();
    const governor = new GramophoneGovernor(flags);
    governor.solveNow();
    expect(governor.solved).toBe(true);
    expect(governor.rpm).toBe(GOVERNOR.correct);

    // Simulate rolling back to a pre-solve checkpoint
    flags.load({ "ep1.gramophone.rpm": 68 });
    governor.resetFromFlags();
    expect(governor.solved).toBe(false);
    expect(governor.rpm).toBe(68);
  });

  it("validates Uncle Sok’s 4-digit wall-chalk password and places all 4 clues inside his study", () => {
    expect(SOK_WALL_CLUES.map((c) => c.digit).join("")).toBe(GRAMOPHONE_PASSWORD);
    expect(checkGramophonePassword(GRAMOPHONE_PASSWORD)).toEqual({ solved: true, matchedCount: 4 });
    expect(checkGramophonePassword("4710")).toEqual({ solved: false, matchedCount: 3 });
    expect(checkGramophonePassword("0000")).toEqual({ solved: false, matchedCount: 0 });
    expect(checkGramophonePassword("47")).toEqual({ solved: false, matchedCount: 2 });
    // Every chalk drawing sits cleanly inside Uncle Sok's study room bounds (x: 0.7..7.97, z: -27.4..-23.4)
    for (const c of SOK_WALL_CLUES) {
      expect(c.position[0]).toBeGreaterThanOrEqual(0.74);
      expect(c.position[0]).toBeLessThanOrEqual(7.92);
      expect(c.position[1]).toBeGreaterThanOrEqual(3.5);
      expect(c.position[1]).toBeLessThanOrEqual(4.4);
      expect(c.position[2]).toBeGreaterThanOrEqual(-27.36);
      expect(c.position[2]).toBeLessThanOrEqual(-23.44);
    }
  });
});
