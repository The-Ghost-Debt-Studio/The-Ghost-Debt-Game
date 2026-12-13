import { describe, expect, it } from "vitest";
import { LockWheel, WHEEL_STEP } from "@/episodes/ep1/village/lockWheel";

/** Runs the spring until it rests; returns how many grooves clicked past. */
function settle(wheel: LockWheel, frame = 1 / 60): number {
  let clicks = 0;
  for (let t = 0; t < 3; t += frame) if (wheel.step(frame)) clicks++;
  return clicks;
}

describe("LockWheel", () => {
  it("clicks once for each number it passes and rests square on the last", () => {
    const wheel = new LockWheel(0);
    wheel.turn(3);
    expect(wheel.digit).toBe(3);
    expect(wheel.passing).toBe(0);
    expect(settle(wheel)).toBe(3);
    expect(wheel.passing).toBe(3);
    expect(wheel.shown).toBeCloseTo(3 * WHEEL_STEP, 3);
  });

  it("goes round both ways without an end", () => {
    const wheel = new LockWheel(0);
    wheel.turn(-1);
    settle(wheel);
    expect(wheel.digit).toBe(9);
    wheel.turn(2);
    settle(wheel);
    expect(wheel.digit).toBe(1);
  });

  it("turns the short way to a number", () => {
    const wheel = new LockWheel(8);
    wheel.setDigit(1);
    expect(settle(wheel)).toBe(3);
    expect(wheel.digit).toBe(1);
  });

  it("drops into the nearest groove when let go between two", () => {
    const wheel = new LockWheel(4);
    wheel.hold(4.4 * WHEEL_STEP);
    wheel.release();
    settle(wheel);
    expect(wheel.digit).toBe(4);
    wheel.hold(4.6 * WHEEL_STEP);
    wheel.release();
    settle(wheel);
    expect(wheel.digit).toBe(5);
  });

  it("stays under the finger while held, and a hard flick carries it two numbers at most", () => {
    const wheel = new LockWheel(2);
    wheel.hold(2.3 * WHEEL_STEP);
    settle(wheel);
    expect(wheel.heldAt).toBeCloseTo(2.3 * WHEEL_STEP);
    wheel.hold(2 * WHEEL_STEP);
    wheel.release(1000);
    settle(wheel);
    expect(wheel.digit).toBe(4);
  });

  it("stays steady when frames are slow", () => {
    const wheel = new LockWheel(0);
    wheel.turn(5);
    settle(wheel, 0.5);
    expect(wheel.shown).toBeCloseTo(5 * WHEEL_STEP, 3);
  });
});
