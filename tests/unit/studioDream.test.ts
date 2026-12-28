import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  BEDROOM_WAKE_FEET,
  BEDROOM_WAKE_PITCH,
  BEDROOM_WAKE_YAW,
  DREAM_CAMERA_POSES,
  DREAM_MOTHER_AT,
  DREAM_MOTHER_DRIFT_AT,
  STUDIO_DREAM_FLAG,
  sampleDreamCamera,
  sampleDreamMotherPos,
  shouldPlayOpeningDream,
} from "@/episodes/ep1/data/studioDream";
import { along, inBackRoom, inBathroom, runtime } from "@/episodes/ep1/data/studioScares";

describe("studio opening dream and bedroom wake-up", () => {
  it("plays only on a fresh Episode 1 start and skips on checkpoints, post-call saves, or dev spots", () => {
    expect(STUDIO_DREAM_FLAG).toBe("ep1.studio.dreamSeen");
    expect(
      shouldPlayOpeningDream({
        resumedSave: false,
        dreamSeen: false,
        phoneAnswered: false,
        hasDevSpot: false,
      }),
    ).toBe(true);
    expect(
      shouldPlayOpeningDream({
        resumedSave: true,
        dreamSeen: false,
        phoneAnswered: false,
        hasDevSpot: false,
      }),
    ).toBe(false);
    expect(
      shouldPlayOpeningDream({
        resumedSave: false,
        dreamSeen: true,
        phoneAnswered: false,
        hasDevSpot: false,
      }),
    ).toBe(false);
    expect(
      shouldPlayOpeningDream({
        resumedSave: false,
        dreamSeen: false,
        phoneAnswered: true,
        hasDevSpot: false,
      }),
    ).toBe(false);
    expect(
      shouldPlayOpeningDream({
        resumedSave: false,
        dreamSeen: false,
        phoneAnswered: false,
        hasDevSpot: true,
      }),
    ).toBe(false);
  });

  it("places Sora's bedside stand spot and Mom's dream silhouette cleanly inside the back bedroom", () => {
    expect(inBackRoom(BEDROOM_WAKE_FEET)).toBe(true);
    expect(inBathroom(BEDROOM_WAKE_FEET)).toBe(false);
    expect(BEDROOM_WAKE_FEET.y).toBe(0);

    // Clear of the mattress west edge (runtime x = -3.42) and folding screen (runtime z = -10.47).
    expect(BEDROOM_WAKE_FEET.x).toBeGreaterThan(-3.42 + 0.45);
    expect(BEDROOM_WAKE_FEET.z).toBeLessThan(-10.47 - 1.5);

    // Mom's dream silhouette stays in the open bedroom floor and drifts gently closer (~0.18 m).
    const m0 = sampleDreamMotherPos(0);
    const m1 = sampleDreamMotherPos(1);
    expect(inBackRoom(m0)).toBe(true);
    expect(inBathroom(m0)).toBe(false);
    expect(inBackRoom(m1)).toBe(true);
    expect(Vector3.Distance(m0, DREAM_MOTHER_AT)).toBeLessThan(1e-5);
    expect(Vector3.Distance(m1, DREAM_MOTHER_DRIFT_AT)).toBeLessThan(1e-5);
    const pillow = new Vector3(DREAM_CAMERA_POSES.lying.x, 0, DREAM_CAMERA_POSES.lying.z);
    expect(along(pillow, m0)).toBeGreaterThan(1.6);
    expect(along(pillow, m1)).toBeLessThan(along(pillow, m0));
  });

  it("transitions smoothly from pillow to sitting on the mattress edge to standing beside the bed", () => {
    const dreamStill = sampleDreamCamera("dream", 1.2, true);
    expect(dreamStill).toEqual(DREAM_CAMERA_POSES.lying);

    const dreamBreath = sampleDreamCamera("dream", 1.3, false);
    expect(Math.abs(dreamBreath.y - DREAM_CAMERA_POSES.lying.y)).toBeLessThan(0.015);
    expect(Math.abs(dreamBreath.pitch - DREAM_CAMERA_POSES.lying.pitch)).toBeLessThan(0.025);

    const wakeStart = sampleDreamCamera("wakeHold", 0, false);
    const wakeEnd = sampleDreamCamera("wakeHold", 1, false);
    expect(wakeStart.y).toBeCloseTo(DREAM_CAMERA_POSES.lying.y, 4);
    expect(wakeEnd.y).toBeCloseTo(DREAM_CAMERA_POSES.joltAwake.y, 4);

    const riseStart = sampleDreamCamera("rise", 0, false);
    const riseMid = sampleDreamCamera("rise", 0.48, false);
    const riseEnd = sampleDreamCamera("rise", 1, false);
    expect(riseStart.y).toBeCloseTo(DREAM_CAMERA_POSES.joltAwake.y, 4);
    expect(riseMid.y).toBeCloseTo(DREAM_CAMERA_POSES.sittingEdge.y, 4);
    // Exact handoff to PlayerController standing eye (1.58 m), yaw, pitch, and zero roll.
    expect(riseEnd.x).toBeCloseTo(BEDROOM_WAKE_FEET.x, 4);
    expect(riseEnd.y).toBeCloseTo(1.58, 4);
    expect(riseEnd.z).toBeCloseTo(BEDROOM_WAKE_FEET.z, 4);
    expect(riseEnd.yaw).toBeCloseTo(BEDROOM_WAKE_YAW, 4);
    expect(riseEnd.pitch).toBeCloseTo(BEDROOM_WAKE_PITCH, 4);
    expect(riseEnd.roll).toBeCloseTo(0, 4);

    // Facing from the wake spot points cleanly toward the bedroom door (Blender x ≈ 0.6, y ≈ 9.27).
    const door = runtime(0.6, 9.27, 0);
    const doorYaw = Math.atan2(door.x - BEDROOM_WAKE_FEET.x, door.z - BEDROOM_WAKE_FEET.z);
    expect(Math.abs(BEDROOM_WAKE_YAW - doorYaw)).toBeLessThan(0.05);
  });
});
