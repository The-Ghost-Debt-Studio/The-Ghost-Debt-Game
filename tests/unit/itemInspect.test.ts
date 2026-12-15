import { describe, expect, it } from "vitest";
import { ITEMS } from "@/episodes/ep1/data/items";
import { EP2_ITEMS } from "@/episodes/ep2/data/pagoda";
import { EP3_ITEMS } from "@/episodes/ep3/data/village";
import { INSPECT_PRESETS, normalizeInspectBounds } from "@/ui/inspect/itemModels";
import {
  INSPECT_PITCH_LIMIT,
  INSPECT_ZOOM_MAX,
  INSPECT_ZOOM_MIN,
  inspectCameraDistance,
} from "@/ui/inspect/ItemInspectCloseUp";

describe("3D satchel item inspection", () => {
  it("defines hero 3D inspection framing presets for every inventory item across Episodes 1–3", () => {
    const allIds = [...Object.keys(ITEMS), ...Object.keys(EP2_ITEMS), ...Object.keys(EP3_ITEMS)];
    for (const id of allIds) {
      const preset = INSPECT_PRESETS[id];
      expect(preset, `missing 3D inspect preset for item "${id}"`).toBeDefined();
      expect(Math.abs(preset.pitch)).toBeLessThanOrEqual(INSPECT_PITCH_LIMIT);
      if (preset.targetSize !== undefined) {
        expect(preset.targetSize).toBeGreaterThanOrEqual(1.6);
        expect(preset.targetSize).toBeLessThanOrEqual(2.6);
      }
    }
  });

  it("centers and normalizes arbitrary prop bounding boxes cleanly to targetSize", () => {
    const res = normalizeInspectBounds([2, 10, -4], [4, 14, -2], 2.0);
    // Max axis span is 4 (y: 10..14) -> scale = 0.5; center is (3, 12, -3) -> offset = (-1.5, -6, 1.5).
    expect(res.scale).toBeCloseTo(0.5, 5);
    expect(res.offset[0]).toBeCloseTo(-1.5, 5);
    expect(res.offset[1]).toBeCloseTo(-6.0, 5);
    expect(res.offset[2]).toBeCloseTo(1.5, 5);
  });

  it("scales close-up camera distance inversely with zoom and adapts to narrow viewports", () => {
    const desktop = inspectCameraDistance(16 / 9, 1);
    const zoomedIn = inspectCameraDistance(16 / 9, INSPECT_ZOOM_MAX);
    const zoomedOut = inspectCameraDistance(16 / 9, INSPECT_ZOOM_MIN);
    const portrait = inspectCameraDistance(9 / 16, 1);

    expect(zoomedIn).toBeLessThan(desktop);
    expect(zoomedOut).toBeGreaterThan(desktop);
    expect(portrait).toBeGreaterThan(desktop);
    // Out-of-range zooms clamp safely.
    expect(inspectCameraDistance(16 / 9, 99)).toBeCloseTo(zoomedIn, 5);
    expect(inspectCameraDistance(16 / 9, 0.01)).toBeCloseTo(zoomedOut, 5);
  });
});
