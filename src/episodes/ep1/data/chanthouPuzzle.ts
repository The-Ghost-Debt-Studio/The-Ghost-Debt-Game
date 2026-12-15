import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";

export interface ChanthouDocumentPage {
  readonly title: string;
  readonly khmer?: string;
  readonly text: string;
}

/** Durable flag keys for the expanded Episode 1 unnamed-servant puzzle chain (never named in Ep 1). */
export const CHANTHOU_FLAGS = {
  tailorTaken: "ep1.chanthou.tailor",
  washSashTaken: "ep1.chanthou.washSash",
  loomShuttleSeen: "ep1.chanthou.loomShuttle",
  loomWebCleared: "ep1.chanthou.loomWebCleared",
  yaymeyBoxOpened: "ep1.chanthou.yaymeyBox",
  atticDummyTaken: "ep1.chanthou.atticDummy",
  atticNoteRead: "ep1.chanthou.atticNote",
  atticHauntSurvived: "ep1.chanthou.atticHauntSurvived",
  appeased: "ep1.chanthou.appeased",
} as const;

/** Exact Babylon (x, y, z) anchor coordinates for each prop across Episode 1's rooms & yard. */
export const CHANTHOU_SPOTS = {
  /** Roadside Salon / Tailor (Shop 7) sewing machine table beside the shears. */
  tailorSlip: [25.62, 1.24, 43.35] as const,
  /** Upstairs Funeral Store Room behind the altar: grounded wooden wash bucket (clear of coffin lid & rice sacks). */
  washBucket: [0.52, 2.5, -20.92] as const,
  /** Upstairs Loom Room silk stool (`dress_loom_stool`) beside the attic stairs. */
  loomStool: [5.45, 2.5, -18.15] as const,
  /** Snagged white-silk warp thread barrier stretched across the foot of the attic stairs. */
  loomWeb: [4.16, 2.5, -21.53] as const,
  /** Yay Mey's Room antique carved dowry cabinet (`r6_yaymey_cabinet`). */
  yaymeyCabinet: [5.58, 3.105, -13.18] as const,
  /** Slatted west wooden window just above Yay Mey's dowry cabinet (world exterior side). */
  yaymeyWindow: [6.08, 3.85, -13.34] as const,
  /** Attic dressmaker's dummy (`Blender 2.05, 17.45 -> Babylon -2.05, 5.27, -17.45`). */
  atticDummy: [-2.05, 5.27, -17.45] as const,
  /** Attic domed camphorwood trunk (`Blender -0.85, 18.85 -> Babylon 0.85, 5.27, -18.85`). */
  atticTrunk: [0.85, 5.27, -18.85] as const,
  /** Top landing of the attic stairwell (`Blender -5.38, 18.84 -> Babylon 5.38, 5.27, -18.84`). */
  atticStairTop: [5.38, 5.27, -18.84] as const,
  /** Flat mossy paving stone right beside the Brick Village Well curb (100% clear of well_jar & well_stool!). */
  wellMemorial: [-8.05, 0, 33.05] as const,
  /** Far rim of the brick village well where her quiet apparition stands and dissolves upon appeasement. */
  wellGhost: [-10.72, 0, 33.82] as const,
} as const;

/** Readable archival pages for the 1920 Tailor's Alteration Slip (Shop 7). */
export const TAILOR_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Atelier de Couture · Kampong Speu · Août 1920",
    khmer: "ហាងកាត់ដេរ · កំពង់ស្ពឺ · ឆ្នាំ ១៩២០",
    text: "Slip N° 114 — Paid.\n\nMother’s old white silk dress — shoulders and waist taken in for a very slight build, hem shortened 11 cm.\n\nBeneath in Khmer: “For the small servant girl.”\nHer name is scratched out in black ink past one letter: ច.",
  },
];

/** Readable archival pages for Yay Mey's 1920 Household Account Book (Yay Mey's Room). */
export const HOUSEHOLD_TALLY_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Livre de Maison · 1919–1920",
    khmer: "បញ្ជីផ្ទះ · កំពង់ស្ពឺ",
    text: "1919 · ០៤ — Rice: 14 piculs\n1919 · ០៩ — Raw silk: 6 bolts\n1920 · ០៣ — Lamp oil: 8 litres\n1920 · ០៦ — Candles & incense: 4 bundles\n\n1920 · ០៨ — [Scratched out past ច] — “gone”.\n1920 · ០៩ — Altar: 3 sticks.",
  },
  {
    title: "Margin Notes · Grandmother’s Hand",
    khmer: "កុំនិយាយឈ្មោះគេទៀត — ប្រាប់ក្មេងថាគេត្រឡប់ទៅស្រុកវិញហើយ។",
    text: "“Do not open the attic trunk again. The dress form still holds the 1920 pinning.”\n\n“Never say her name — tell the child she went home.”\n\nPencilled below:\nParlour clock — 01:12 — when the well went quiet.",
  },
];

/** Readable folded note tucked beside the attic camphorwood trunk. */
export const ATTIC_TRUNK_NOTE_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Folded Note on the Trunk",
    khmer: "ធូបតែមួយដើមនៅមាត់អណ្ដូង សម្រាប់អ្នកដែលគ្មានបុណ្យសព។",
    text: "Written in shaky charcoal:\n\n“One stick of incense beside the water, with what belongs to her — so her anger may soften.”",
  },
];

export type WashAttemptResult = "already_taken" | "lamp_lit_warning" | "taken";
export type LoomWebResult = "already_cleared" | "need_shuttle" | "cleared";
export type YayMeyBoxResult = "already_open" | "locked" | "opened";
export type WellMemorialResult =
  "already_appeased" | "missing_sash" | "missing_keepsake" | "appeased";

/**
 * Pure state machine governing the multi-room Episode 1 unnamed-servant puzzle:
 *   1. Roadside Tailor (Shop 7): 1920 alteration slip & white silk hem swatch
 *   2. Upstairs Washing Room: snuff lamp (F) to claim damp white silk sash + brass cabinet key
 *   3. Upstairs Loom Room: teak weaving shuttle leading toward the attic stairs (+2 matches)
 *   4. Yay Mey's Room: unlock antique oxblood lacquer box → 1920 household tally (01:12 clock clue) + oil & matches
 *   5. Attic: dressmaker's dummy silver lotus hairpin + camphorwood trunk note
 *   6. Brick Village Well curb: lay damp white silk sash + hairpin/comb & light 1 incense stick → appeased!
 */
export class ChanthouPuzzleProgress {
  constructor(
    readonly flags: Flags,
    readonly inventory: Inventory,
  ) {}

  get tailorTaken(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.tailorTaken, false);
  }
  get washSashTaken(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.washSashTaken, false);
  }
  get loomShuttleSeen(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.loomShuttleSeen, false);
  }
  get loomWebCleared(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.loomWebCleared, false);
  }
  get yaymeyBoxOpened(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.yaymeyBoxOpened, false);
  }
  get atticDummyTaken(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.atticDummyTaken, false);
  }
  get atticNoteRead(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.atticNoteRead, false);
  }
  get atticHauntSurvived(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.atticHauntSurvived, false);
  }
  get appeased(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.appeased, false);
  }

  /** True once Sora carries the damp silk sash plus either her silver hairpin or carved wooden comb. */
  get canOfferAtWell(): boolean {
    return (
      !this.appeased &&
      this.inventory.has("white_silk_sash") &&
      (this.inventory.has("servant_hairpin") || this.inventory.has("wooden_comb"))
    );
  }

  takeTailorSlip(): boolean {
    if (this.tailorTaken) return false;
    this.flags.set(CHANTHOU_FLAGS.tailorTaken, true);
    this.inventory.add("tailor_slip");
    return true;
  }

  /**
   * Washing Room stealth micro-puzzle: reaching for the damp sash with an open lamp startles the
   * restless washing presence; snuffing the lamp (F) lets Sora retrieve the sash & hidden cabinet key.
   */
  tryTakeWashSash(lampOpen: boolean): WashAttemptResult {
    if (this.washSashTaken) return "already_taken";
    if (lampOpen) return "lamp_lit_warning";
    this.flags.set(CHANTHOU_FLAGS.washSashTaken, true);
    this.inventory.add("white_silk_sash");
    this.inventory.add("yaymey_cabinet_key");
    return "taken";
  }

  inspectLoomShuttle(): boolean {
    if (this.loomShuttleSeen) return false;
    this.flags.set(CHANTHOU_FLAGS.loomShuttleSeen, true);
    this.inventory.add("matches", 2);
    return true;
  }

  /**
   * Loom Room stair obstacle: white silk warp threads snag across the foot of the attic stairs.
   * Inspecting the teak weaving shuttle on the stool reveals the tensioned lead so Sora can clear it.
   */
  tryClearLoomWeb(): LoomWebResult {
    if (this.loomWebCleared) return "already_cleared";
    if (!this.loomShuttleSeen) return "need_shuttle";
    this.flags.set(CHANTHOU_FLAGS.loomWebCleared, true);
    return "cleared";
  }

  markAtticHauntSurvived(): boolean {
    if (this.atticHauntSurvived) return false;
    this.flags.set(CHANTHOU_FLAGS.atticHauntSurvived, true);
    return true;
  }

  tryOpenYayMeyBox(): YayMeyBoxResult {
    if (this.yaymeyBoxOpened) return "already_open";
    if (!this.inventory.has("yaymey_cabinet_key")) return "locked";
    this.inventory.remove("yaymey_cabinet_key");
    this.flags.set(CHANTHOU_FLAGS.yaymeyBoxOpened, true);
    this.inventory.add("household_tally");
    this.inventory.add("oil", 1);
    this.inventory.add("matches", 3);
    return "opened";
  }

  takeAtticHairpin(): boolean {
    if (this.atticDummyTaken) return false;
    this.flags.set(CHANTHOU_FLAGS.atticDummyTaken, true);
    this.inventory.add("servant_hairpin");
    return true;
  }

  readAtticTrunkNote(): boolean {
    if (this.atticNoteRead) return false;
    this.flags.set(CHANTHOU_FLAGS.atticNoteRead, true);
    return true;
  }

  tryOfferAtWell(): WellMemorialResult {
    if (this.appeased) return "already_appeased";
    if (!this.inventory.has("white_silk_sash")) return "missing_sash";
    const hasHairpin = this.inventory.has("servant_hairpin");
    const hasComb = this.inventory.has("wooden_comb");
    if (!hasHairpin && !hasComb) return "missing_keepsake";
    this.inventory.remove("white_silk_sash");
    if (hasHairpin) this.inventory.remove("servant_hairpin");
    if (hasComb) this.inventory.remove("wooden_comb");
    this.flags.set(CHANTHOU_FLAGS.appeased, true);
    return "appeased";
  }
}
