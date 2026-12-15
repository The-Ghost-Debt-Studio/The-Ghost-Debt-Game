import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { Preay, shudderAt } from "@/episodes/ep1/entities/Preay";
import { Spring } from "@/shared/motion/spring";
import { PREAY_CLIPS } from "@/episodes/ep1/data/preayClips";
import {
  ROAMER_CHASE_SPEED,
  ROAMER_PATROL_SPEED,
  ROAMER_SURGE_SPEED,
} from "@/episodes/ep1/data/hunt";
import { WALKER_SPEED } from "@/episodes/ep1/data/walker";
import { DEFAULT_PLAYER_CONFIG } from "@/player/PlayerConfig";

/** The most any of her clips is ever sped up (Preay.ts MAX_RATE). */
const MAX_RATE = 1.6;

describe("the Preay moves as a person moves", () => {
  it("walks at an ordinary human pace, with two steps a cycle per foot", () => {
    expect(PREAY_CLIPS.walk.speed).toBeGreaterThan(0.6);
    expect(PREAY_CLIPS.walk.speed).toBeLessThan(1.4);
    expect(PREAY_CLIPS.walk.strikes).toHaveLength(4);
    for (const s of PREAY_CLIPS.walk.strikes) expect(s).toBeLessThan(PREAY_CLIPS.walk.seconds);
  });

  it("keeps patrol unhurried and floating chase speeds threatening yet escapable", () => {
    expect(WALKER_SPEED).toBeLessThanOrEqual(PREAY_CLIPS.walk.speed * MAX_RATE);
    expect(ROAMER_PATROL_SPEED).toBeLessThanOrEqual(PREAY_CLIPS.walk.speed * MAX_RATE);
    expect(ROAMER_CHASE_SPEED).toBeGreaterThan(DEFAULT_PLAYER_CONFIG.walkSpeed);
    expect(ROAMER_CHASE_SPEED).toBeLessThan(DEFAULT_PLAYER_CONFIG.hurrySpeed);
    expect(ROAMER_SURGE_SPEED).toBeLessThan(DEFAULT_PLAYER_CONFIG.hurrySpeed);
  });
});

describe("nothing about the Preay starts or stops at once", () => {
  const FRAME = 1 / 60;
  let engine: NullEngine | null = null;
  afterEach(() => engine?.dispose());

  function her(): Preay {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const ghost = new Preay(new AssetContainer(scene), "her");
    ghost.ground = () => 2;
    ghost.place(new Vector3(0, 2, 0), 0);
    return ghost;
  }

  /** Where she is and how she is turned, frame by frame, while `act` runs her. */
  function film(ghost: Preay, seconds: number, act: (t: number) => void) {
    const frames = [];
    for (let t = 0; t < seconds; t += FRAME) {
      act(t);
      const { position: p, rotation: r } = ghost.root;
      frames.push({ x: p.x, y: p.y, z: p.z, yaw: r.y, pitch: r.x, roll: r.z });
    }
    return frames;
  }
  type Frame = ReturnType<typeof film>[number];

  /** The greatest change of speed between one frame and the next (a second, per frame). */
  const jolt = (frames: Frame[], key: keyof Frame) =>
    Math.max(
      ...frames
        .slice(2)
        .map((f, i) => Math.abs(f[key] - 2 * frames[i + 1][key] + frames[i][key]) / FRAME),
    );

  it("gathers speed, stops where she is sent and comes down to the floor", () => {
    const ghost = her();
    const goal = new Vector3(0, 2, 5);
    const frames = film(ghost, 4, () => ghost.glideTowards(FRAME, goal, 8));
    expect(jolt(frames, "z")).toBeLessThan(1.5);
    expect(jolt(frames, "y")).toBeLessThan(0.2);
    const last = frames[frames.length - 1];
    expect(Math.abs(last.z - goal.z)).toBeLessThan(0.1);
    expect(Math.max(...frames.map((f) => f.z))).toBeLessThan(goal.z + 0.05);
    expect(Math.max(...frames.map((f) => f.y))).toBeGreaterThan(2.1);
    expect(last.y).toBeCloseTo(2, 2);
  });

  it("sweeps past a place she does not stop at without slowing", () => {
    const ghost = her();
    const legs = [new Vector3(0, 2, 6), new Vector3(0, 2, 12)];
    let leg = 0;
    const frames = film(ghost, 1.2, () => {
      if (ghost.glideTowards(FRAME, legs[leg], 8, undefined, true)) leg = Math.min(1, leg + 1);
    });
    expect(leg).toBe(1);
    const speeds = frames.slice(1).map((f, i) => (f.z - frames[i].z) / FRAME);
    expect(Math.min(...speeds.slice(24))).toBeGreaterThan(7.5);
  });

  it("turns right round without snapping, and does not swing past", () => {
    const ghost = her();
    ghost.face(new Vector3(0.4, 2, -3));
    const frames = film(ghost, 4, () => ghost.standStill(FRAME));
    const want = Math.atan2(0.4, -3);
    expect(jolt(frames, "yaw")).toBeLessThan(0.7);
    expect(Math.max(...frames.map((f) => f.yaw))).toBeLessThan(want + 0.03);
    expect(frames[frames.length - 1].yaw).toBeCloseTo(want, 2);
  });

  it("is swept round the corners her brain turns on the spot", () => {
    const ghost = her();
    const at = new Vector3(5, 0, 5);
    const way = new Vector3(1, 0, 0);
    const frames = film(ghost, 3, (t) => {
      if (t > 1.5) way.set(0, 0, 1);
      at.addInPlace(way.scale(3 * FRAME));
      ghost.follow(FRAME, at, way, false);
    });
    // In the world: the brain's place and hers against it.
    const world = frames.map((f, i) => {
      const t = i * FRAME;
      const turned = Math.min(t, 1.5);
      return { ...f, x: f.x + 5 + 3 * turned, z: f.z + 5 + 3 * (t - turned) };
    });
    expect(jolt(world.slice(30), "x")).toBeLessThan(1);
    expect(jolt(world.slice(30), "z")).toBeLessThan(1);
    expect(jolt(frames, "yaw")).toBeLessThan(2);
    for (const f of frames) expect(Math.hypot(f.x, f.z)).toBeLessThan(0.3);
  });

  it("shudders in fits, with stillness between them", () => {
    const levels = Array.from({ length: 1200 }, (_, i) => shudderAt(i * FRAME));
    expect(shudderAt(0.15)).toBeGreaterThan(0.95);
    expect(levels.filter((v) => v < 0.1).length / levels.length).toBeGreaterThan(0.6);
    for (let i = 1; i < levels.length; i++)
      expect(Math.abs(levels[i] - levels[i - 1])).toBeLessThan(0.4);
  });

  it("moves the same on a slow machine as on a quick one", () => {
    const quick = new Spring(6.5, 0.42);
    const slow = new Spring(6.5, 0.42);
    for (let i = 0; i < 60; i++) quick.step(1, 1 / 120);
    for (let i = 0; i < 15; i++) slow.step(1, 1 / 30);
    expect(slow.value).toBeCloseTo(quick.value, 5);
  });
});
