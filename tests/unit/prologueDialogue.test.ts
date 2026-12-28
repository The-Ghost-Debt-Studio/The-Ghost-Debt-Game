import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LINES, studioSpeakerName, studioVoiceUrls } from "@/episodes/ep1/data/prologue";

describe("studio prologue dialogue", () => {
  it("voices every studio line in Khmer (OGG + M4A) with bilingual subtitles and readable pacing", () => {
    const entries = Object.values(LINES);
    expect(entries.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>();
    for (const line of entries) {
      expect(ids.has(line.id)).toBe(false);
      ids.add(line.id);
      expect(line.text.trim().length).toBeGreaterThan(8);
      expect(line.km.trim().length).toBeGreaterThan(8);
      expect(line.clip).toBeGreaterThan(1.5);
      expect(line.clip).toBeLessThanOrEqual(line.seconds);
      expect(line.text.split(/\s+/).length / line.seconds).toBeLessThan(3);
      for (const url of studioVoiceUrls(line.id)) {
        expect(existsSync(fileURLToPath(new URL(`../../public/${url}`, import.meta.url)))).toBe(
          true,
        );
      }
    }
  });

  it("localizes Studio speaker names for English and Khmer subtitles", () => {
    expect(studioSpeakerName("Sora", "en")).toBe("Sora");
    expect(studioSpeakerName("Vuthy", "en")).toBe("Vuthy");
    expect(studioSpeakerName("Mom", "en")).toBe("Mom");
    expect(studioSpeakerName("Sora", "km")).toBe("សូរ៉ា");
    expect(studioSpeakerName("Vuthy", "km")).toBe("បងវុទ្ធី");
    expect(studioSpeakerName("Mom", "km")).toBe("ម៉ាក់");
  });
});
