import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLUES, clueFlag, type ClueId } from "@/episodes/ep1/data/chanthouClues";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import { VILLAGE_DIALOGUE } from "@/episodes/ep1/data/villageDialogue";
import { villageBrandTextureUrl } from "@/episodes/ep1/village/VillageBrandLibrary";

describe("the clues to the white-dress ghost", () => {
  const ids = Object.keys(CLUES) as ClueId[];

  it("gives each clue a line in both languages, a sketchbook note and its own flag", () => {
    for (const id of ids) {
      const line = VILLAGE_DIALOGUE[CLUES[id].line];
      expect(line.speaker).toBe("Sora");
      expect(line.km).toMatch(/[ក-៿]/);
      const entry = EP1_SKETCHBOOK.entries.find((e) => e.id === CLUES[id].entry);
      expect(entry?.section).toBe("notes");
    }
    expect(new Set(ids.map(clueFlag)).size).toBe(ids.length);
  });

  it("never says her name in Episode 1: only its first letter", () => {
    const said = [
      ...Object.values(VILLAGE_DIALOGUE).flatMap((line) => [line.text, line.km]),
      ...EP1_SKETCHBOOK.entries.flatMap((e) => [e.text ?? "", e.khmer ?? ""]),
    ].join(" ");
    expect(said).not.toMatch(/Chanthou|ចាន់ធូ/);
    for (const id of ["comb", "photo"] as const)
      expect(VILLAGE_DIALOGUE[CLUES[id].line].km).toContain("ច»");
  });

  it("synthesizes all three clues into SB-C4 and E1-V12-SERVANT without revealing her name", () => {
    const synth = EP1_SKETCHBOOK.entries.find((e) => e.id === "SB-C4");
    expect(synth?.section).toBe("notes");
    expect(synth?.khmer).toBe("ច");
    const line = VILLAGE_DIALOGUE["E1-V12-SERVANT"];
    expect(line.speaker).toBe("Sora");
    expect(line.text).toMatch(/servant girl/i);
    expect(line.km).toMatch(/[ក-៿]/);
  });

  it("ships the photograph and the comb's letter", () => {
    for (const id of ["doorway_photo_bc", "comb_wood_bc"] as const)
      expect(existsSync(`public/${villageBrandTextureUrl(id)}`)).toBe(true);
  });
});
