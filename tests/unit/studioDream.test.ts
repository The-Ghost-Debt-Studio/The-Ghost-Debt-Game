import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import {
  BEDROOM_WAKE_FEET,
  BEDROOM_WAKE_PITCH,
  BEDROOM_WAKE_YAW,
  DREAM_CAMERA_POSES,
  DREAM_FOREST_TREES,
  DREAM_MOTHER_AT,
  DREAM_MOTHER_DRIFT_AT,
  DREAM_SHRINE_CAMERA_END,
  DREAM_SHRINE_CAMERA_START,
  DREAM_SHRINE_MOTHER_END,
  DREAM_SHRINE_MOTHER_START,
  DREAM_SHRINE_ORIGIN,
  DREAM_WAKE_DOORWAY_ECHO_AT,
  DREAM_WAKE_ECHO_SECONDS,
  STUDIO_DREAM_FLAG,
  sampleDreamCamera,
  sampleDreamMotherPos,
  sampleDreamShrineCamera,
  sampleDreamShrineMotherPos,
  shouldPlayOpeningDream,
} from "@/episodes/ep1/data/studioDream";
import { along, inBackRoom, inBathroom, runtime } from "@/episodes/ep1/data/studioScares";
import { KanhaDreamPresence } from "@/episodes/ep1/prologue/StudioDreamKanha";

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

    // Fleeting wake-up doorway echo sits cleanly inside the bedroom doorway threshold on the pillow sightline.
    expect(inBackRoom(DREAM_WAKE_DOORWAY_ECHO_AT)).toBe(true);
    expect(inBathroom(DREAM_WAKE_DOORWAY_ECHO_AT)).toBe(false);
    expect(DREAM_WAKE_DOORWAY_ECHO_AT.y).toBe(0);
    expect(along(pillow, DREAM_WAKE_DOORWAY_ECHO_AT)).toBeGreaterThan(2.8);
    expect(DREAM_WAKE_ECHO_SECONDS).toBeCloseTo(0.45, 2);

    // Wake-up poses frame the bedroom interior & doorway cleanly instead of staring up into dark ceiling/net.
    expect(Math.abs(DREAM_CAMERA_POSES.lying.pitch)).toBeLessThan(0.15);
    expect(Math.abs(DREAM_CAMERA_POSES.joltAwake.pitch)).toBeLessThan(0.15);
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

  it("stages the dark hidden forest shrine cleanly away from the Studio with unobstructed framing", () => {
    // Isolated far from the Phnom Penh Studio at ground level for VolumetricFog
    expect(DREAM_SHRINE_ORIGIN.y).toBe(0);
    expect(Vector3.Distance(DREAM_SHRINE_ORIGIN, BEDROOM_WAKE_FEET)).toBeGreaterThan(100);

    // Camera dollies smoothly forward toward the shrine (-Z) facing the bound doors
    const startStill = sampleDreamShrineCamera(0, 1.5, true);
    const endStill = sampleDreamShrineCamera(1, 3.2, true);
    expect(startStill.x).toBeCloseTo(DREAM_SHRINE_CAMERA_START.x, 6);
    expect(startStill.y).toBeCloseTo(DREAM_SHRINE_CAMERA_START.y, 6);
    expect(startStill.z).toBeCloseTo(DREAM_SHRINE_CAMERA_START.z, 6);
    expect(startStill.yaw).toBeCloseTo(DREAM_SHRINE_CAMERA_START.yaw, 6);
    expect(startStill.pitch).toBeCloseTo(DREAM_SHRINE_CAMERA_START.pitch, 6);
    expect(startStill.roll).toBeCloseTo(DREAM_SHRINE_CAMERA_START.roll, 6);
    expect(endStill.x).toBeCloseTo(DREAM_SHRINE_CAMERA_END.x, 6);
    expect(endStill.y).toBeCloseTo(DREAM_SHRINE_CAMERA_END.y, 6);
    expect(endStill.z).toBeCloseTo(DREAM_SHRINE_CAMERA_END.z, 6);
    expect(endStill.yaw).toBeCloseTo(DREAM_SHRINE_CAMERA_END.yaw, 6);
    expect(endStill.pitch).toBeCloseTo(DREAM_SHRINE_CAMERA_END.pitch, 6);
    expect(endStill.roll).toBeCloseTo(DREAM_SHRINE_CAMERA_END.roll, 6);
    expect(startStill.z).toBeGreaterThan(endStill.z + 1.5);
    expect(Math.abs(startStill.yaw - Math.PI)).toBeLessThan(0.15);
    expect(Math.abs(endStill.yaw - Math.PI)).toBeLessThan(0.15);

    const swaying = sampleDreamShrineCamera(0.4, 2.1, false);
    const fixed = sampleDreamShrineCamera(0.4, 2.1, true);
    expect(Math.abs(swaying.x - fixed.x)).toBeLessThan(0.05);
    expect(Math.abs(swaying.y - fixed.y)).toBeLessThan(0.02);

    // Mom's backlit figure stands before the shrine steps and stays clearly in front of the camera
    const m0 = sampleDreamShrineMotherPos(0);
    const m1 = sampleDreamShrineMotherPos(1);
    expect(Vector3.Distance(m0, DREAM_SHRINE_MOTHER_START)).toBeLessThan(1e-5);
    expect(Vector3.Distance(m1, DREAM_SHRINE_MOTHER_END)).toBeLessThan(1e-5);
    expect(m0.z).toBeGreaterThan(DREAM_SHRINE_ORIGIN.z + 1.8);
    expect(m1.z).toBeGreaterThan(m0.z);
    expect(endStill.z).toBeGreaterThan(m1.z + 1.0);

    // Surrounding jungle trunks enclose the shrine without blocking the central camera sightline
    expect(DREAM_FOREST_TREES.length).toBeGreaterThanOrEqual(14);
    const tiePosts = DREAM_FOREST_TREES.filter((tree) => tree.tiePost);
    expect(tiePosts.length).toBeGreaterThanOrEqual(6);
    for (const tree of DREAM_FOREST_TREES) {
      if (tree.z > 0) {
        expect(Math.abs(tree.x)).toBeGreaterThan(2.2);
      }
      expect(Math.hypot(tree.x, tree.z)).toBeGreaterThan(3.4);
    }
  });

  it("loads, updates, warms, hides, and disposes 3D KanhaDreamPresence cleanly across shrine and bedroom doorway", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const kanha = new KanhaDreamPresence(scene);
      await kanha.load();
      expect(kanha.isReady).toBe(true);
      expect(kanha.meshes.length).toBeGreaterThanOrEqual(4);

      // Shrine dream placement
      const shrineEye = new Vector3(
        DREAM_SHRINE_CAMERA_START.x,
        DREAM_SHRINE_CAMERA_START.y,
        DREAM_SHRINE_CAMERA_START.z,
      );
      kanha.update(DREAM_SHRINE_MOTHER_START, shrineEye, 0.9, 1.2, false, 1, 0.2);
      expect(kanha.root.isEnabled()).toBe(true);
      expect(Vector3.Distance(kanha.root.position, DREAM_SHRINE_MOTHER_START)).toBeLessThan(1e-4);

      // Fleeting Studio bedroom doorway echo placement
      const bedroomEye = new Vector3(
        DREAM_CAMERA_POSES.lying.x,
        DREAM_CAMERA_POSES.lying.y,
        DREAM_CAMERA_POSES.lying.z,
      );
      kanha.update(DREAM_WAKE_DOORWAY_ECHO_AT, bedroomEye, 0.72, 2.0, false, 0.85, 0.25);
      expect(kanha.root.isEnabled()).toBe(true);
      expect(Vector3.Distance(kanha.root.position, DREAM_WAKE_DOORWAY_ECHO_AT)).toBeLessThan(1e-4);

      // Warmup toggle & clean hide/dispose
      kanha.setWarmMode("visible", DREAM_SHRINE_MOTHER_START, shrineEye);
      expect(kanha.root.isEnabled()).toBe(true);
      kanha.setWarmMode("hidden");
      expect(kanha.root.isEnabled()).toBe(false);

      kanha.dispose();
      expect(kanha.isReady).toBe(false);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
