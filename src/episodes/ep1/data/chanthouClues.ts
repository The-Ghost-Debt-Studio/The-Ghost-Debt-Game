import type { VillageLineId } from "./villageDialogue";

export type ClueId = "comb" | "photo" | "hanger";

/** The clues to the white-dress ghost: what each is used by, what Sora says, what she writes. */
export const CLUES = {
  /** Taken from Yay Mey's camphor chest in the attic (`ChanthouPuzzle`), not looked at. */
  comb: { interact: null, line: "E1-V09-COMB", entry: "SB-C1" },
  photo: { interact: "interact_doorway_photo", line: "E1-V10-PHOTO", entry: "SB-C2" },
  /** Nothing to press: she sees it when Kanha's wardrobe is open. */
  hanger: { interact: null, line: "E1-V11-HANGER", entry: "SB-C3" },
} as const satisfies Record<
  ClueId,
  { interact: string | null; line: VillageLineId; entry: string }
>;

export const clueFlag = (id: ClueId): string => `ep1.clue.${id}`;

/** Clues found by looking: together they show the woman in white is not Mom. */
export const SEEN_CLUES = ["photo", "hanger"] as const satisfies readonly ClueId[];
export type SeenClueId = (typeof SEEN_CLUES)[number];
