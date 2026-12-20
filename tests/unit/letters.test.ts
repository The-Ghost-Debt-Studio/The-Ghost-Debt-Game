import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { grandmothersLetter, LETTERS, type Letter } from "@/episodes/ep1/data/letters";
import { LETTER_ART, LETTER_PAPER_IDS, LETTER_PAPERS } from "@/shared/letterPapers";
import { documentSheet } from "@/ui/html/DocumentReader";

const PAPERS = "public/assets/ep1/papers";
const letters: [string, Letter][] = [
  ...(Object.entries(LETTERS) as [string, Letter][]),
  ["grandmother", grandmothersLetter()],
];

describe("the letters' papers", () => {
  it.each(LETTER_PAPER_IDS.map((id) => [id]))("has a drawn sheet and surface for %s", (id) => {
    expect(existsSync(`${PAPERS}/${id}_bc.webp`)).toBe(true);
    expect(existsSync(`${PAPERS}/${id}_n.webp`)).toBe(true);
    expect(LETTER_PAPERS[id]).toBeDefined();
  });

  it.each(Object.keys(LETTER_ART).map((id) => [id]))("has the sketch %s", (id) => {
    expect(existsSync(`${PAPERS}/art_${id}.webp`)).toBe(true);
  });

  it.each(letters)("writes every page of %s on a paper of its own", (_name, letter) => {
    for (const page of letter.pages) expect(page.paper, page.title).toBeDefined();
  });

  it.each(letters)("shows in the world the first sheet Sora reads of %s", (_name, letter) => {
    const whole = (_title: string, text: string) => [text];
    const sheet = documentSheet(letter.pages, letter.label, whole);
    expect(sheet.paper).toBe(letter.pages[0].paper);
    expect(sheet.text).toBe(letter.pages[0].text);
    expect(sheet.page).toBe(0);
    expect(sheet.total).toBe(letter.pages.length);
  });
});
