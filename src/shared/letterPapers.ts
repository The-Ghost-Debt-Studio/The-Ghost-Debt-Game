/**
 * The papers Episode 1's letters, notes and journals are written on: one blank sheet each
 * (tools/build-letter-papers.mjs), used for the sheet lying in the world and for the one in
 * Sora's hands, so what she picks up is what she reads.
 */
export const LETTER_PAPER_IDS = [
  "letter",
  "arrival",
  "monks",
  "tailor",
  "funeral",
  "plea",
  "diary",
  "journal_wall",
  "journal_desk",
  "journal_torn",
  "drawing",
  "sketchbook",
] as const;
export type LetterPaperId = (typeof LETTER_PAPER_IDS)[number];

export interface LetterPaper {
  /** Where the sheet was folded, as fractions from its top and from its left edge. */
  readonly folds?: { readonly y?: readonly number[]; readonly x?: readonly number[] };
  /** Writing starts this much lower: something is printed at the head of the sheet. */
  readonly head?: number;
  /** Clear space kept at the foot, where it is printed on, torn or burnt. */
  readonly foot?: number;
  /** Ruled like a school or account book; the writing keeps to the lines. */
  readonly ruled?: { readonly line: string; readonly margin?: string; readonly ledger?: boolean };
  /** A picture: no words are written over it. */
  readonly bare?: boolean;
  /** A page of a sewn book, with the rest of its pages under it. */
  readonly bound?: boolean;
}

/** Lengths are in the letter's logical canvas, 1024 x 1320 (see HeldLetter). */
export const LETTER_PAPERS: Record<LetterPaperId, LetterPaper> = {
  letter: { folds: { y: [1 / 3, 2 / 3] } },
  arrival: {
    folds: { y: [0.5], x: [0.5] },
    ruled: { line: "rgba(74, 104, 138, 0.34)", margin: "rgba(168, 58, 48, 0.42)" },
  },
  monks: { folds: { y: [0.5] }, head: 72, foot: 122 },
  tailor: { folds: { y: [0.5], x: [0.6] }, head: 122, foot: 196 },
  funeral: { folds: { y: [0.5], x: [0.58] }, foot: 196 },
  plea: { folds: { y: [0.36] }, foot: 226 },
  diary: {
    bound: true,
    ruled: {
      line: "rgba(82, 116, 140, 0.32)",
      margin: "rgba(176, 62, 56, 0.4)",
      ledger: true,
    },
  },
  journal_wall: { bound: true, ruled: { line: "rgba(96, 84, 66, 0.24)" } },
  journal_desk: { bound: true, ruled: { line: "rgba(96, 84, 66, 0.24)" } },
  journal_torn: { bound: true, foot: 150, ruled: { line: "rgba(96, 84, 66, 0.24)" } },
  drawing: { folds: { y: [0.5], x: [0.36] }, bare: true },
  sketchbook: { bound: true },
};

/** Small ink sketches the writer left under the words; pixel heights at 800 px wide. */
export const LETTER_ART = {
  shrine: 330,
  candles: 270,
  river: 290,
  chest: 330,
  jars: 290,
  offerings: 220,
  incense: 270,
  hairpin: 210,
} as const;
export type LetterArtId = keyof typeof LETTER_ART;

const base = (): string => `${import.meta.env?.BASE_URL ?? "/"}assets/ep1/papers/`;

export function letterPaperUrl(id: LetterPaperId, map: "bc" | "n"): string {
  return `${base()}${id}_${map}.webp`;
}

export function letterArtUrl(id: LetterArtId): string {
  return `${base()}art_${id}.webp`;
}
