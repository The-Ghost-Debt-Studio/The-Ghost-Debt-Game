import { describe, expect, it } from "vitest";
import en from "@/data/strings/en.json";
import km from "@/data/strings/km.json";
import {
  LAMP_RING_CIRCUMFERENCE,
  LOADING_NOTES,
  LOADING_SCENES,
  LOADING_STAGES,
  hurricaneLampSvg,
  relicIconSvg,
  selectLoadingNotes,
  type LoadingSceneTheme,
} from "@/ui/html/loadingContent";
import {
  creepCeiling,
  formatTapeCounter,
  resolveMonotonicRatio,
  stallHintKey,
  stepDisplayedRatio,
} from "@/ui/html/LoadingScreen";

const ALL_SCENES: readonly LoadingSceneTheme[] = ["studio", "taxi", "village", "pagoda", "drowned"];

describe("loading screen content & progress logic", () => {
  it("provides chapter-prioritized, spoiler-safe field notes for every scene", () => {
    for (const scene of ALL_SCENES) {
      const notes = selectLoadingNotes(scene);
      const episode = LOADING_SCENES[scene].episode;
      expect(notes.length).toBeGreaterThanOrEqual(6);
      expect(notes.every((n) => n.minEpisode <= episode)).toBe(true);
      // Primary notes for the active chapter always appear before secondary notes.
      const firstSecondary = notes.findIndex((n) => !n.primaryScenes.includes(scene));
      if (firstSecondary >= 0) {
        const trailingPrimary = notes
          .slice(firstSecondary)
          .some((n) => n.primaryScenes.includes(scene));
        expect(trailingPrimary).toBe(false);
      }
    }
    // Episode 1 scenes must not spoil Episode 2 or Episode 3 specific notes.
    const ep1Ids = new Set(selectLoadingNotes("village").map((n) => n.id));
    expect(ep1Ids.has("pagoda")).toBe(false);
    expect(ep1Ids.has("water")).toBe(false);

    // Episode 2 & 3 prioritize their chapter notes first.
    expect(selectLoadingNotes("pagoda")[0]?.id).toBe("pagoda");
    expect(selectLoadingNotes("drowned")[0]?.id).toBe("water");
  });

  it("maps every loading string key in both English and Khmer", () => {
    for (const stage of LOADING_STAGES) {
      expect(en[stage.labelKey]).toBeTruthy();
      expect(km[stage.labelKey]).toBeTruthy();
    }
    for (const scene of ALL_SCENES) {
      const meta = LOADING_SCENES[scene];
      expect(en[meta.episodeKey]).toBeTruthy();
      expect(en[meta.placeKey]).toBeTruthy();
      expect(en[meta.tapeKey]).toBeTruthy();
      expect(km[meta.placeKey]).toBeTruthy();
      expect(km[meta.tapeKey]).toBeTruthy();
    }
    for (const note of LOADING_NOTES) {
      expect(en[note.categoryKey]).toBeTruthy();
      expect(en[note.titleKey]).toBeTruthy();
      expect(en[note.bodyKey]).toBeTruthy();
      expect(km[note.titleKey]).toBeTruthy();
      expect(km[note.bodyKey]).toBeTruthy();
      expect(relicIconSvg(note.relic)).toContain("<svg");
    }
  });

  it("renders the centerpiece 1932 hurricane lamp and progress ring", () => {
    const svg = hurricaneLampSvg();
    expect(svg).toContain("loading-lamp-arc");
    expect(svg).toContain(`pathLength="${LAMP_RING_CIRCUMFERENCE}"`);
    expect(svg).toContain("loading-flame-group");
  });

  it("keeps loading progress monotonic across multi-asset loads and clamps to [0, 1]", () => {
    expect(resolveMonotonicRatio(0, 0.42, "area")).toBe(0.42);
    // Secondary GLB reporting a smaller ratio must never jerk the bar backward.
    expect(resolveMonotonicRatio(0.78, 0.25, "area")).toBe(0.78);
    expect(resolveMonotonicRatio(0.78, 0.86, "scene")).toBe(0.86);
    expect(resolveMonotonicRatio(0.86, 1.5, "shaders")).toBe(1);
    expect(resolveMonotonicRatio(0, -0.3, "engine")).toBe(0);
    // Indeterminate stage updates raise to a sensible floor without going backward.
    expect(resolveMonotonicRatio(0, null, "engine")).toBeGreaterThan(0);
    expect(resolveMonotonicRatio(0.72, null, "area")).toBe(0.72);
    expect(resolveMonotonicRatio(0.72, null, "scene")).toBeGreaterThan(0.72);
  });

  it("formats VHS camcorder tape elapsed counter cleanly", () => {
    expect(formatTapeCounter(0)).toBe("SP 0:00:00");
    expect(formatTapeCounter(9.8)).toBe("SP 0:00:09");
    expect(formatTapeCounter(75)).toBe("SP 0:01:15");
    expect(formatTapeCounter(3661)).toBe("SP 1:01:01");
    expect(formatTapeCounter(-5)).toBe("SP 0:00:00");
  });

  it("glides the shown percentage up to each report and never backwards", () => {
    let shown = 0.2;
    for (let i = 0; i < 60; i++) shown = stepDisplayedRatio(shown, 0.6, 0.6, 1 / 60);
    // About a second later it has nearly arrived, without overshooting.
    expect(shown).toBeGreaterThan(0.59);
    expect(shown).toBeLessThanOrEqual(0.6);
    // A lower report never pulls it back.
    expect(stepDisplayedRatio(0.7, 0.4, 0.4, 0.5)).toBe(0.7);
  });

  it("keeps inching through a silent stage but stays under the next real report", () => {
    let shown = 0.86;
    const ceiling = creepCeiling("scene", 0.86, false);
    expect(ceiling).toBeLessThan(0.94); // the shaders stage reports 0.94
    for (let i = 0; i < 20 * 30; i++) shown = stepDisplayedRatio(shown, 0.86, ceiling, 1 / 30);
    expect(shown).toBeGreaterThan(0.89); // visibly moved after twenty quiet seconds
    expect(shown).toBeLessThan(ceiling);
    // Known-size downloads only lead their bytes slightly; unknown ones may wander further.
    expect(creepCeiling("area", 0.4, false)).toBeCloseTo(0.43);
    expect(creepCeiling("area", 0.4, true)).toBe(0.6);
    expect(creepCeiling("engine", 0.14, false)).toBeLessThan(0.18);
    expect(creepCeiling("shaders", 0.94, false)).toBeLessThan(1);
  });

  it("explains a quiet stage in both languages", () => {
    for (const stage of ["engine", "area", "scene", "shaders"] as const) {
      const key = stallHintKey(stage);
      expect(en[key]).toBeTruthy();
      expect(km[key]).toBeTruthy();
    }
  });
});
