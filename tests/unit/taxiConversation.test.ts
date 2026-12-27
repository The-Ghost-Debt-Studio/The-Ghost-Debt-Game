import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  sampleVoiceEnvelope,
  TAXI_CONVERSATION,
  taxiConversationAt,
  taxiVoiceUrls,
} from "@/episodes/ep1/travel/taxiConversation";
describe("taxi conversation", () => {
  it("gives both characters a readable exchange without overlapping lines, scares, or the final fade", () => {
    expect(TAXI_CONVERSATION.filter((l) => l.speaker === "Sora")).toHaveLength(5);
    expect(TAXI_CONVERSATION.filter((l) => l.speaker === "Driver")).toHaveLength(6);
    expect(TAXI_CONVERSATION.some((l) => l.text.includes("right at my window"))).toBe(false);
    expect(TAXI_CONVERSATION.some((l) => l.text.includes("mirror"))).toBe(false);
    for (const [i, line] of TAXI_CONVERSATION.entries()) {
      expect(line.text.split(/\s+/).length / line.seconds).toBeLessThan(3);
      expect(line.km?.trim().length).toBeGreaterThan(4);
      expect(line.at + line.seconds).toBeLessThanOrEqual(TAXI_CONVERSATION[i + 1]?.at ?? 70);
      expect(taxiConversationAt(line.at)?.text).toBe(line.text);
    }
    // Pure silence for Beat 1 (white-dress crossing) and the quiet approach before the driver stops.
    expect(taxiConversationAt(38.2)).toBeNull();
    expect(taxiConversationAt(58.5)).toBeNull();
    expect(taxiConversationAt(63.0)).toBeNull();
    expect(taxiConversationAt(71)).toBeNull();
  });
  it("restores the current reply on a mid-line save and selects directly after a hitch", () => {
    expect(taxiConversationAt(32)?.speaker).toBe("Driver");
    expect(taxiConversationAt(32)?.text).toContain("weather");
    expect(taxiConversationAt(46)?.text).toContain("eyes forward");
    expect(taxiConversationAt(50)).toBeNull();
    expect(taxiConversationAt(66)?.speaker).toBe("Driver");
    expect(taxiConversationAt(66)?.text).toContain("flooded path");
    expect(taxiConversationAt(69.95)).toBeNull();
  });
  it("voices every line in Khmer, once each, finished before the next line, with driver lip-sync envelopes", () => {
    const driver = TAXI_CONVERSATION.filter((l) => l.speaker === "Driver");
    expect(driver.map((l) => l.voice)).toEqual([1, 2, 3, 4, 5, 7]);
    expect(TAXI_CONVERSATION.filter((l) => l.speaker === "Sora").map((l) => l.voice)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    for (const [i, line] of TAXI_CONVERSATION.entries()) {
      expect(line.clip).toBeLessThanOrEqual(line.seconds);
      expect(line.at + line.clip).toBeLessThanOrEqual(TAXI_CONVERSATION[i + 1]?.at ?? 70);
      for (const url of taxiVoiceUrls(line.speaker, line.voice))
        expect(existsSync(fileURLToPath(new URL(`../../public/${url}`, import.meta.url)))).toBe(
          true,
        );
      if (line.speaker === "Driver") {
        expect(line.envelope).toMatch(/^[0-9]{20,}$/);
        let peak = 0;
        for (let s = 0; s < line.clip; s += 0.05) {
          peak = Math.max(peak, sampleVoiceEnvelope(line, s) ?? 0);
        }
        expect(peak).toBeGreaterThan(0.7);
        expect(sampleVoiceEnvelope(line, line.clip + 0.1)).toBeNull();
      }
    }
  });
});
