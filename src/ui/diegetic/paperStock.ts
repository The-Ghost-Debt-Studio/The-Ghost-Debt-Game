import {
  letterArtUrl,
  letterPaperUrl,
  type LetterArtId,
  type LetterPaperId,
} from "@/shared/letterPapers";

/** Pictures the letters are painted with, each fetched once and kept by the browser. */
const images = new Map<string, { image: HTMLImageElement; ready: Promise<void> }>();

function fetchImage(url: string): { image: HTMLImageElement; ready: Promise<void> } {
  let entry = images.get(url);
  if (!entry) {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    const ready = image.decode().catch(() => {
      // Missing or broken: the painted sheet stands in (see paintLetterCanvas). Try again later.
      images.delete(url);
    });
    entry = { image, ready };
    images.set(url, entry);
  }
  return entry;
}

const usable = (image: HTMLImageElement): boolean => image.complete && image.naturalWidth > 0;

interface PaperUse {
  paper?: LetterPaperId;
  art?: LetterArtId;
}

const urlsOf = ({ paper, art }: PaperUse): string[] => [
  ...(paper ? [letterPaperUrl(paper, "bc")] : []),
  ...(art ? [letterArtUrl(art)] : []),
];

/** Fetches what a sheet is painted with. */
export async function loadPaper(use: PaperUse): Promise<void> {
  await Promise.all(urlsOf(use).map((url) => fetchImage(url).ready));
}

/** Whether a sheet can be painted as it should look, now. */
export function paperReady(use: PaperUse): boolean {
  if (typeof Image === "undefined") return true;
  return urlsOf(use).every((url) => usable(fetchImage(url).image));
}

/** The blank sheet, or null while it is still on its way. */
export function paperImage(id: LetterPaperId): HTMLImageElement | null {
  const { image } = fetchImage(letterPaperUrl(id, "bc"));
  return usable(image) ? image : null;
}

export function artImage(id: LetterArtId): HTMLImageElement | null {
  const { image } = fetchImage(letterArtUrl(id));
  return usable(image) ? image : null;
}
