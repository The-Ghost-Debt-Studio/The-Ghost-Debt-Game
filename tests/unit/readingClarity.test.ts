import { describe, expect, it } from "vitest";
import { fitTextureHeight, projectedHeightPx, PAPER_FIT } from "@/ui/diegetic/textureFit";
import { isKhmerLetter, splitLetterSheets } from "@/ui/diegetic/HeldLetter";
import {
  FUNERAL_SLIP_DOC,
  HOUSEHOLD_TALLY_DOC,
  SHRINE_OFFERING_SLIP_DOC,
  TAILOR_SLIP_DOC,
  TORN_DRAWING_DOC,
} from "@/episodes/ep1/data/chanthouPuzzle";

/** A stand-in 2D context: every glyph is half the font size wide. */
function fakeMeasure(): CanvasRenderingContext2D {
  const ctx = {
    font: "400 40px x",
    measureText(text: string) {
      const size = Number(/(\d+)px/.exec(ctx.font)?.[1] ?? 40);
      return { width: text.length * size * 0.5 };
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

describe("paper textures fitted to the screen", () => {
  it("paints at about the size the paper covers on screen", () => {
    expect(fitTextureHeight(790, 1320)).toBe(800);
    expect(fitTextureHeight(1580, 800)).toBe(1600);
  });

  it("keeps the current size for small changes, so dragging a window does not thrash", () => {
    expect(fitTextureHeight(820, 800)).toBe(800);
  });

  it("stays within the paper limits and ignores a missing projection", () => {
    expect(fitTextureHeight(100, 1024)).toBe(PAPER_FIT.min);
    expect(fitTextureHeight(5000, 1024)).toBe(PAPER_FIT.max);
    expect(fitTextureHeight(0, 1024)).toBe(1024);
    expect(fitTextureHeight(Number.NaN, 1024)).toBe(1024);
  });

  it("projects paper height by distance, field of view and tilt", () => {
    const flat = projectedHeightPx(0.3, 0.5, 0, Math.tan(Math.PI / 4), 1000);
    expect(flat).toBeCloseTo(300);
    expect(projectedHeightPx(0.3, 1, 0, Math.tan(Math.PI / 4), 1000)).toBeCloseTo(150);
    expect(projectedHeightPx(0.3, 0.5, 0.5, Math.tan(Math.PI / 4), 1000)).toBeLessThan(flat);
  });
});

describe("long letters carry over onto more sheets", () => {
  it("keeps a short letter on one sheet", () => {
    const text = "My Sora, my heart.\n\nCome home before the rites are finished.";
    expect(splitLetterSheets("Kampong Speu", text, fakeMeasure())).toEqual([text]);
  });

  it("splits a long letter without losing or reordering any words", () => {
    const paragraph = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const text = [paragraph, paragraph, paragraph, "Your grandmother, Mey"].join("\n\n");
    const sheets = splitLetterSheets(
      "Kampong Speu, the 3rd of the waning moon",
      text,
      fakeMeasure(),
    );
    expect(sheets.length).toBeGreaterThan(1);
    const words = (s: string) => s.split(/\s+/).filter(Boolean);
    expect(sheets.flatMap(words)).toEqual(words(text));
    expect(sheets.at(-1)).toContain("Your grandmother, Mey");
  });

  it("wraps and splits Khmer between words without adding spaces", () => {
    const words = ["ចូរអាន", "សំបុត្រ", "នេះ", "ពេល", "នៅ", "ម្នាក់ឯង", "។"];
    const paragraph = Array.from({ length: 240 }, (_, i) => words[i % words.length]).join("");
    const text = [paragraph, paragraph, "យាយរបស់ចៅ មី"].join("\n\n");
    const sheets = splitLetterSheets("កំពង់ស្ពឺ", text, fakeMeasure());
    expect(sheets.length).toBeGreaterThan(1);
    const flat = (s: string) => s.replace(/\n/g, "");
    expect(flat(sheets.join(""))).toBe(flat(text));
  });

  it("keeps an English letter in English handwriting when it quotes a Khmer name", () => {
    const docs = [
      ...TAILOR_SLIP_DOC,
      ...FUNERAL_SLIP_DOC,
      ...HOUSEHOLD_TALLY_DOC,
      ...SHRINE_OFFERING_SLIP_DOC,
      ...TORN_DRAWING_DOC,
    ];
    for (const page of docs) {
      expect(isKhmerLetter(page.title, page.text), page.title).toBe(false);
      expect(isKhmerLetter(page.titleKm ?? "", page.textKm ?? ""), page.titleKm).toBe(true);
    }
  });

  it("falls back to one sheet when nothing can measure text", () => {
    expect(splitLetterSheets("t", "a b c")).toEqual(["a b c"]);
  });
});
