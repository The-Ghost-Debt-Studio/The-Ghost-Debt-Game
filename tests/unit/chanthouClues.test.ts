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

  it("withholds her full name on early clues («ច») and reveals Chanthou (ចាន់ធូ) only at the attic discovery and well ending", () => {
    const revealLineIds = new Set([
      "E1-CH-WELL-WAIT",
      "E1-CH-NAME-FOUND",
      "E1-CH-PREDAWN-SORA",
      "E1-CH-END-SORA1",
      "E1-CH-END-CHANTHOU",
      "E1-CH-END-SORA2",
      // Spoken at dawn, and only once Sora has laid her to rest by name.
      "E1-R03-LIKE-HER",
    ]);
    const revealEntryIds = new Set(["SB-C9", "SB-C10"]);

    const earlyText = [
      ...Object.entries(VILLAGE_DIALOGUE)
        .filter(([id]) => !revealLineIds.has(id))
        .flatMap(([, line]) => [line.text, line.km]),
      ...EP1_SKETCHBOOK.entries
        .filter((e) => !revealEntryIds.has(e.id))
        .flatMap((e) => [e.text ?? "", e.khmer ?? ""]),
    ].join(" ");
    expect(earlyText).not.toMatch(/Chanthou|ចាន់ធូ/i);

    for (const id of ["comb", "photo"] as const)
      expect(VILLAGE_DIALOGUE[CLUES[id].line].km).toContain("ច»");

    // At the attic Sora pieces both halves ("Chan" + "thou") together into Chanthou.
    expect(VILLAGE_DIALOGUE["E1-CH-NAME-FOUND"].text).toContain("Chanthou");
    expect(VILLAGE_DIALOGUE["E1-CH-NAME-FOUND"].km).toContain("«ចាន់»");
    expect(VILLAGE_DIALOGUE["E1-CH-NAME-FOUND"].km).toContain("«ធូ»");
    expect(VILLAGE_DIALOGUE["E1-CH-NAME-FOUND"].km).toContain("ចាន់ធូ");
    expect(VILLAGE_DIALOGUE["E1-CH-END-SORA1"].text).toContain("Chanthou");
    expect(VILLAGE_DIALOGUE["E1-CH-END-SORA1"].km).toContain("ចាន់ធូ");
    expect(VILLAGE_DIALOGUE["E1-CH-END-CHANTHOU"].speaker).toBe("Chanthou");
  });

  it("synthesizes all three clues into SB-C4 and E1-V12-SERVANT without revealing her name", () => {
    const synth = EP1_SKETCHBOOK.entries.find((e) => e.id === "SB-C4");
    expect(synth?.section).toBe("notes");
    expect(synth?.khmer).toBe("ច");
    const line = VILLAGE_DIALOGUE["E1-V12-SERVANT"];
    expect(line.speaker).toBe("Sora");
    // She sees it is not Mom, and asks the question the rest of the night answers.
    expect(line.text).toMatch(/isn't Mom/i);
    expect(line.text).toMatch(/Who was wearing Mom's dress\?/);
    expect(line.km).toMatch(/[ក-៿]/);
  });

  it("ships the photograph and the comb's letter", () => {
    for (const id of ["doorway_photo_bc", "comb_wood_bc"] as const)
      expect(existsSync(`public/${villageBrandTextureUrl(id)}`)).toBe(true);
  });
});
