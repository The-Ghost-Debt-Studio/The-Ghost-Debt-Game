/**
 * Sora's handwriting (Art Bible, section 10): Patrick Hand for English and
 * Freehand for Khmer, both SIL Open Font Licence (public/fonts/). Held letters write
 * their Khmer in Chenla instead: a brush script is tiring over a whole page. Canvas
 * text only uses a font once it has loaded, so pages wait for this.
 */
const HANDS = [
  { family: "Patrick Hand", file: "PatrickHand-Regular.woff2" },
  { family: "Freehand", file: "Freehand-Regular.woff2" },
  { family: "Letter Khmer", file: "Chenla-Regular.woff2" },
];

let loading: Promise<void> | null = null;

/** Loads the hands once; later calls wait for the same fonts. */
export function loadSketchbookFonts(): Promise<void> {
  loading ??= Promise.all(
    HANDS.map(async ({ family, file }) => {
      const face = new FontFace(family, `url(${import.meta.env.BASE_URL}fonts/${file})`);
      document.fonts.add(await face.load());
    }),
  ).then(
    () => undefined,
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}
