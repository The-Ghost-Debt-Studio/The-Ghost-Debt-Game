import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PAPER_CUES, paperUrls, type PaperCue } from "@/audio/PaperSounds";

const publicDir = resolve(__dirname, "../../public");

describe("paper sounds", () => {
  it("ships every take of every cue, in Opus and AAC", () => {
    for (const cue of Object.keys(PAPER_CUES) as PaperCue[]) {
      const { takes } = PAPER_CUES[cue];
      expect(takes).toBeGreaterThan(0);
      for (let take = 0; take < takes; take++) {
        const urls = paperUrls(cue, take);
        expect(urls.map((url) => url.split(".").pop())).toEqual(["ogg", "m4a"]);
        for (const url of urls) {
          const file = resolve(publicDir, url.replace(/^.*?assets\//, "assets/"));
          expect(existsSync(file), file).toBe(true);
        }
      }
    }
  });
});
