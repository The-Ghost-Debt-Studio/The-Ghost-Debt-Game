import { t } from "@/data/strings";
import type { DocumentLabel, DocumentPage } from "@/ui/html/DocumentReader";
import { ARRIVAL_NOTE } from "./arrival";
import {
  FUNERAL_SLIP_DOC,
  HOUSEHOLD_TALLY_DOC,
  SHRINE_OFFERING_SLIP_DOC,
  TAILOR_SLIP_DOC,
  TORN_DRAWING_DOC,
} from "./chanthouPuzzle";
import { JOURNAL_B } from "./desk";
import { JOURNAL_A } from "./investigation";
import { JOURNAL_SHRINE } from "./shrineRite";
import { WARD_GUIDE_DOC } from "./villagePuzzles";

export interface Letter {
  readonly pages: readonly DocumentPage[];
  readonly label: DocumentLabel;
}

/**
 * Every letter, note and journal of Episode 1. The sheet lying in the world, the one Sora
 * reads and the one in her bag are all painted from its entry here, so they cannot differ.
 */
export const LETTERS = {
  arrival: {
    pages: ARRIVAL_NOTE,
    label: { en: "Yay Mey’s Instructions", km: "សំបុត្រផ្ដាំរបស់យាយម៉ី" },
  },
  wardGuide: {
    pages: WARD_GUIDE_DOC,
    label: { en: "Monks’ Offering Guide", km: "កំណត់ត្រារៀបតង្វាយរបស់លោកសង្ឃ" },
  },
  tailorSlip: {
    pages: TAILOR_SLIP_DOC,
    label: { en: "Tailor’s Receipt · 1920", km: "បង្កាន់ដៃហាងកាត់ដេរ · ១៩២០" },
  },
  funeralSlip: {
    pages: FUNERAL_SLIP_DOC,
    label: { en: "Half-Burnt Funeral Slip · 1920", km: "ក្រដាសបុណ្យសពឆេះមួយចំហៀង · ១៩២០" },
  },
  /** Her red box: the diary, then the burnt plea folded inside it. */
  redBox: {
    pages: [...HOUSEHOLD_TALLY_DOC, ...SHRINE_OFFERING_SLIP_DOC],
    label: { en: "Yay Mey’s Red Box · 1920–1931", km: "ប្រអប់ក្រហមរបស់យាយម៉ី · ១៩២០–១៩៣១" },
  },
  diary: {
    pages: HOUSEHOLD_TALLY_DOC,
    label: { en: "Yay Mey’s Diary · 1920–1931", km: "សៀវភៅកំណត់ហេតុយាយម៉ី · ១៩២០–១៩៣១" },
  },
  journalWall: {
    pages: JOURNAL_A,
    label: { en: "Uncle Sok’s Hidden Journal", km: "សៀវភៅកំណត់ហេតុលាក់ទុករបស់ពូសុខ" },
  },
  journalDesk: {
    pages: JOURNAL_B,
    label: { en: "Uncle Sok’s Last Notes", km: "កំណត់ត្រាចុងក្រោយរបស់ពូសុខ" },
  },
  journalShrine: {
    pages: JOURNAL_SHRINE,
    label: { en: "Uncle Sok’s Page from the Shrine", km: "ក្រដាសរបស់ពូសុខពីខ្ទមក្នុងព្រៃ" },
  },
  tornDrawing: {
    pages: TORN_DRAWING_DOC,
    label: { en: "Torn Half of Kanha’s Drawing", km: "ក្រដាសគំនូរម៉ាក់មួយចំហៀងដែលហែក" },
  },
} as const satisfies Record<string, Letter>;

/** Yay Mey's letter from the prologue: one sheet about Sok, one with her warning. */
export function grandmothersLetter(): Letter {
  const paragraphs = t("letter.text").split("\n\n");
  return {
    label: () => t("letter.label"),
    pages: [
      { title: t("letter.title"), text: paragraphs.slice(0, 2).join("\n\n"), paper: "letter" },
      { title: "", text: paragraphs.slice(2).join("\n\n"), paper: "letter" },
    ],
  };
}
