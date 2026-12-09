import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AudioSystem } from "./AudioSystem";
import { pickTake } from "./Footsteps";
import { seededRandom } from "./synth";

/** What Sora's hands just did with paper. */
export type PaperCue =
  "pageTurn" | "bookOpen" | "bookClose" | "sheetTurn" | "letterRaise" | "letterLower";

interface CueSpec {
  /** File stem in assets/shared/audio (tools/audio/make-paper-audio.sh). */
  file: string;
  takes: number;
  /** All takes are levelled to -26 LUFS; this sets each cue against the footsteps. */
  volume: number;
  /** Seconds to wait, so the recorded thump lands with the animation. */
  delay: number;
}

/** Paper is right under Sora's face, so it sits a little above her footsteps. */
export const PAPER_CUES: Record<PaperCue, CueSpec> = {
  pageTurn: { file: "sfx_paper_page_turn", takes: 5, volume: 0.34, delay: 0 },
  bookOpen: { file: "sfx_paper_book_open", takes: 2, volume: 0.34, delay: 0 },
  // The board meets the pages about 0.36 s into each take; the cover shuts at ~0.55 s.
  bookClose: { file: "sfx_paper_book_close", takes: 3, volume: 0.4, delay: 0.18 },
  sheetTurn: { file: "sfx_paper_sheet_turn", takes: 5, volume: 0.3, delay: 0 },
  letterRaise: { file: "sfx_paper_letter_raise", takes: 2, volume: 0.28, delay: 0 },
  letterLower: { file: "sfx_paper_letter_lower", takes: 2, volume: 0.24, delay: 0 },
};

/** Two cues of one kind closer than this are one gesture: the second is dropped. */
const MIN_REPEAT_MS = 90;

/** The URLs of one recorded take, Opus first and AAC as the fallback. */
export function paperUrls(cue: PaperCue, take: number): string[] {
  const base = `${import.meta.env.BASE_URL}assets/shared/audio/${PAPER_CUES[cue].file}_${take}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

/**
 * The held letter and the sketchbook, heard: recorded paper (CC0, Freesound) for
 * each page turned, each sheet slid behind the others, the letter raised and
 * lowered, the book's board opening and shutting. A different take each time,
 * never the same one twice running, a little faster or slower and louder or softer.
 */
export class PaperSounds {
  private readonly last = new Map<PaperCue, number>();
  private readonly lastAt = new Map<PaperCue, number>();
  private readonly rand = seededRandom(4127);

  private constructor(private readonly takes: Map<PaperCue, StaticSound[]>) {}

  /** Decodes every take up front, so the first page turned is heard at once. */
  static async load(audio: AudioSystem): Promise<PaperSounds> {
    const cues = Object.keys(PAPER_CUES) as PaperCue[];
    const entries = await Promise.all(
      cues.map(async (cue) => {
        const buffers = await Promise.all(
          Array.from({ length: PAPER_CUES[cue].takes }, (_, k) => audio.load(paperUrls(cue, k))),
        );
        const loaded = buffers.filter((b): b is AudioBuffer => b !== null);
        const sounds = await Promise.all(
          loaded.map((b, k) => audio.sound(`paper_${cue}_${k}`, b, "sfx")),
        );
        return [cue, sounds] as const;
      }),
    );
    return new PaperSounds(new Map(entries));
  }

  play(cue: PaperCue): void {
    const takes = this.takes.get(cue);
    if (!takes || takes.length === 0) return;
    const now = performance.now();
    if (now - (this.lastAt.get(cue) ?? -Infinity) < MIN_REPEAT_MS) return;
    this.lastAt.set(cue, now);
    const k = pickTake(takes.length, this.last.get(cue) ?? -1, this.rand);
    this.last.set(cue, k);
    const spec = PAPER_CUES[cue];
    const take = takes[k];
    take.playbackRate = 0.96 + this.rand() * 0.08;
    take.play({ volume: spec.volume * (0.88 + this.rand() * 0.2), waitTime: spec.delay });
  }
}
