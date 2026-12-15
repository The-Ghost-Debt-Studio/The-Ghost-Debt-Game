import { describe, expect, it } from "vitest";
import { clusterOffsets, inkClusters } from "@/ui/diegetic/handwriting";
import { wrapText } from "@/ui/diegetic/pageLayout";

describe("handwriting pieces", () => {
  it("writes English letter by letter", () => {
    expect(inkClusters("Hy Sora")).toEqual(["H", "y", " ", "S", "o", "r", "a"]);
  });

  it("keeps a Khmer subscript consonant with the one above it", () => {
    // ស្រី: SA + COENG + RO + vowel II is one written syllable.
    expect(inkClusters("ស្រី")).toEqual(["ស្រី"]);
    // ខ្ញុំ: KHA + COENG + NYO + vowel U + NIKAHIT.
    expect(inkClusters("ខ្ញុំ")).toEqual(["ខ្ញុំ"]);
  });

  it("splits Khmer into syllables and never loses a character", () => {
    const text = "ចៅស្រលាញ់របស់យាយ";
    const pieces = inkClusters(text);
    expect(pieces.join("")).toBe(text);
    expect(pieces.length).toBeGreaterThan(3);
    for (const piece of pieces) expect(piece.startsWith("្")).toBe(false);
  });

  it("places letters at the font's own advances, kerning included", () => {
    const widths: Record<string, number> = { A: 10, V: 10, AV: 17, VA: 17, o: 6, Vo: 15 };
    const measure = (s: string) => widths[s] ?? s.length * 8;
    // AV kerns by 3: V starts at 7, not 10.
    expect(clusterOffsets(["A", "V", "o"], measure)).toEqual([0, 7, 16]);
  });
});

describe("line breaks", () => {
  it("never starts a line with punctuation", () => {
    const measure = (s: string) => s.length;
    const lines = wrapText(
      "Do not stop on the road. And child, if someone calls",
      25,
      "body",
      measure,
    );
    for (const line of lines) expect(line).not.toMatch(/^[,.;:!?។]/);
    expect(lines.join(" ")).toBe("Do not stop on the road. And child, if someone calls");
  });
});
