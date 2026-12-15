import { describe, expect, it } from "vitest";
import { ClockTrain, clockAngles } from "@/episodes/ep1/village/clockTrain";

const TAU = Math.PI * 2;
const settle = (train: ClockTrain): number => {
  let ticks = 0;
  for (let i = 0; i < 300; i++) ticks += train.step(1 / 60);
  return ticks;
};

describe("ClockTrain", () => {
  it("carries the hour hand along when the minute hand is wound round", () => {
    const train = new ClockTrain(20, 12);
    train.drag("minute", train.heldAt, TAU * 5);
    train.release();
    settle(train);
    expect([train.hour, train.minute]).toEqual([1, 12]);
  });

  it("winds back past midnight, and takes the hour hand too", () => {
    const train = new ClockTrain(1, 12);
    train.drag("hour", train.heldAt, -TAU / 6);
    train.release();
    settle(train);
    expect([train.hour, train.minute]).toEqual([23, 12]);
  });

  it("rests on whole minutes and ticks once for each one passed", () => {
    const train = new ClockTrain(8, 0);
    train.drag("minute", train.heldAt, (TAU * 3.4) / 60);
    expect(train.step(1 / 60)).toBe(3);
    train.release();
    settle(train);
    expect(train.minute).toBe(3);
    expect(train.heldAt).toBe(483);
    train.turn(60);
    expect([train.hour, train.minute]).toEqual([9, 3]);
    expect(settle(train)).toBe(60);
  });

  it("keeps its course when a frame is slow", () => {
    const train = new ClockTrain(12, 0);
    train.turn(-60);
    for (let i = 0; i < 100; i++) train.step(0.5);
    expect(train.heldAt).toBe(660);
  });

  it("shows the moon at midnight and the sun at noon", () => {
    expect(clockAngles(0, 0).skyAngle).toBe(0);
    expect(clockAngles(12, 0).skyAngle).toBeCloseTo(Math.PI);
    expect(clockAngles(13, 12).minuteAngle % TAU).toBeCloseTo((12 / 60) * TAU);
  });
});
