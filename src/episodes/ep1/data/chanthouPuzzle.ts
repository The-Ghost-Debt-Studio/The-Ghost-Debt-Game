import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";

export interface ChanthouDocumentPage {
  readonly title: string;
  readonly titleKm?: string;
  readonly khmer?: string;
  readonly text: string;
  readonly textKm?: string;
}

/** Durable flag keys for Episode 1's braided unnamed-servant mystery (never named past «ច» in Ep 1). */
export const CHANTHOU_FLAGS = {
  tailorTaken: "ep1.chanthou.tailor",
  shrineSlipSeen: "ep1.chanthou.shrineSlip",
  washSashTaken: "ep1.chanthou.washSash",
  loomShuttleSeen: "ep1.chanthou.loomShuttle",
  loomWebCleared: "ep1.chanthou.loomWebCleared",
  yaymeyBoxOpened: "ep1.chanthou.yaymeyBox",
  atticDummyTaken: "ep1.chanthou.atticDummy",
  atticNoteRead: "ep1.chanthou.atticNote",
  atticHauntSurvived: "ep1.chanthou.atticHauntSurvived",
  standoffSeen: "ep1.chanthou.standoffSeen",
  appeased: "ep1.chanthou.appeased",
} as const;

export type ChanthouThreadId = "dress" | "deception" | "well" | "erasure" | "fear";

export interface ChanthouStoryThread {
  readonly id: ChanthouThreadId;
  readonly num: "I" | "II" | "III" | "IV" | "V";
  readonly title: string;
  readonly found: boolean;
  readonly text: string;
}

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
  /** Far rim of the brick village well where her quiet apparition stands and dissolves at pre-dawn. */
  wellGhost: [-10.72, 0, 33.82] as const,
} as const;

/** Readable archival pages for the 1920 Tailor's Alteration Slip (Shop 7). */
export const TAILOR_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Tailor’s Receipt · Kampong Speu · August 1920",
    titleKm: "បង្កាន់ដៃហាងកាត់ដេរ · កំពង់ស្ពឺ · សីហា ១៩២០",
    khmer: "ហាងកាត់ដេរ · កំពង់ស្ពឺ · ឆ្នាំ ១៩២០",
    text:
      "Receipt N° 114 — Paid urgently in silver by Grandmother Mey.\n\n" +
      "Daughter Kanha’s white silk dress — shoulders and waist taken in for a very slight young build, hem shortened by 11 cm before the shrine moon.\n\n" +
      "Written beneath in Khmer: “For the young servant girl — must be ready before nightfall.”\n" +
      "Her name is scratched out in thick black ink, leaving only the first letter: ច.",
    textKm:
      "បង្កាន់ដៃលេខ ១១៤ — យាយម៉ីបានបង់ប្រាក់ជាប្រញាប់។\n\n" +
      "រ៉ូបសូត្រពណ៌សរបស់កូនស្រីកញ្ញា — កែស្មា និងចង្កេះឱ្យតូចសមនឹងរាងក្មេងស្រីស្ដើង ហើយកាត់ជាយឱ្យខ្លី ១១ សង់ទីម៉ែត្រ មុនរាត្រីថ្វាយខ្ទមអ្នកតា។\n\n" +
      "សរសេរបន្ថែមខាងក្រោមថា៖ «សម្រាប់ក្មេងស្រីបម្រើក្នុងផ្ទះ — ត្រូវធ្វើឱ្យហើយមុនយប់»។\n" +
      "ឈ្មោះរបស់នាងត្រូវបានគូសឈូសចោលដោយទឹកខ្មៅក្រាស់ នៅសល់តែអក្សរដំបូងមួយគត់គឺ៖ ច។",
  },
];

/** Readable archival pages for Yay Mey's scorched 1920 offering slip found behind the Neak Ta plinth. */
export const SHRINE_OFFERING_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Scorched Offering Slip · Behind the Neak Ta Plinth · 1920",
    titleKm: "សំបុត្រថ្វាយដែលឆេះខ្លោច · ក្រោយជើងទម្រអ្នកតា · ១៩២០",
    khmer: "សូមទទួលយកនាងជំនួសកញ្ញាកូនស្រីខ្ញុំ…",
    text:
      "Wedged beneath a wet stone behind the guardian’s seat, half-blackened and wrapped around a torn strip of white silk:\n\n" +
      "“Guardian of the land — I have already buried my husband to this debt. Spare my daughter Kanha, who carries a child. Take this girl wearing Kanha’s white dress in her place. I told her to answer to Kanha’s name at your shrine tonight.”\n\n" +
      "Scrawled harshly across the torn lower edge in dark charcoal:\n" +
      "“He refused her. She is not of the bloodline. She fled back toward the house in the dark…”",
    textKm:
      "ញាត់លាក់ក្រោមដុំថ្មសើមក្រោយជើងទម្រអ្នកតា ឆេះខ្លោចមួយចំហៀង និងរុំជុំវិញបំណែកក្រណាត់សូត្រសដែលរហែក៖\n\n" +
      "«អ្នកតាម្ចាស់ដីអើយ — ខ្ញុំបានកប់ប្ដីខ្ញុំសងបំណុលនេះម្ដងហើយ។ សូមអត់ឱនឱ្យកញ្ញាកូនស្រីខ្ញុំដែលកំពុងមានផ្ទៃពោះផង។ សូមទទួលយកក្មេងស្រីដែលស្លៀករ៉ូបសរបស់កញ្ញានេះជំនួសនាងចុះ។ ខ្ញុំបានប្រាប់នាងឱ្យឆ្លើយឈ្មោះកញ្ញានៅមុខខ្ទមអ្នកតាយប់នេះ។»\n\n" +
      "មានសរសេរដិតដោយធ្យូងក្រាស់នៅគែមរហែកខាងក្រោម៖\n" +
      "«គាត់មិនទទួលនាងទេ។ នាងមិនមែនជាឈាមជ័រគ្រួសារឡើយ។ នាងបានរត់ត្រឡប់ទៅផ្ទះវិញក្នុងទីងងឹត…»",
  },
];

/** Readable archival pages for Yay Mey's 1920 Household Account Book (Yay Mey's Room). */
export const HOUSEHOLD_TALLY_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Household Account Book · 1919–1920",
    titleKm: "សៀវភៅបញ្ជីផ្ទះ · ១៩១៩–១៩២០",
    khmer: "បញ្ជីផ្ទះ · កំពង់ស្ពឺ",
    text:
      "1919 · Apr — Rice: 14 sacks\n" +
      "1919 · Sep — Raw silk: 6 bolts\n" +
      "1920 · Mar — Lamp oil: 8 litres\n" +
      "1920 · Jun — Candles & incense: 4 bundles\n\n" +
      "1920 · Aug 12 — [Name scratched out past ច] — “gone”.\n" +
      "1920 · Sep — Kanha’s funeral rites · Tonle Sap. (It did not save her.)",
    textKm:
      "១៩១៩ · មេសា — អង្ករ៖ ១៤ បាវ\n" +
      "១៩១៩ · កញ្ញា — សូត្រឆៅ៖ ៦ ដុំ\n" +
      "១៩២០ · មីនា — ប្រេងកាត៖ ៨ លីត្រ\n" +
      "១៩២០ · មិថុនា — ទៀន និងធូប៖ ៤ បាច់\n\n" +
      "១៩២០ · ១២ សីហា — [ឈ្មោះត្រូវគូសចោលសល់តែ ច] — «បាត់ខ្លួន»។\n" +
      "១៩២០ · កញ្ញា — ពិធីបុណ្យសពកញ្ញា · ទន្លេសាប។ (វាមិនអាចជួយនាងបានទេ។)",
  },
  {
    title: "Margin Notes · Grandmother’s Hand",
    titleKm: "កំណត់ត្រានៅគែមទំព័រ · ដៃយាយម៉ី",
    khmer: "កុំនិយាយឈ្មោះគេទៀត — ប្រាប់ក្មេងថាគេត្រឡប់ទៅស្រុកវិញហើយ។",
    text:
      "“Dressing her in Kanha’s white silk did not fool the guardian. Running back from the shrine in the dark, she struck her head on the brick well curb and went under. There was blood on the hem and no funeral.”\n\n" +
      "“Do not open the attic trunk again. The dress form up there still holds the 1920 pins. Never speak her name again — tell twelve-year-old Sora she went back to her village.”\n\n" +
      "Pencilled lightly below:\n" +
      "Hall clock — 01:12 — the hour the well finally went quiet.",
    textKm:
      "«ការឱ្យនាងស្លៀករ៉ូបសូត្រសរបស់កញ្ញាមិនអាចបំភ័ន្តអ្នកតាបានទេ។ ពេលរត់ត្រឡប់ពីខ្ទមវិញក្នុងទីងងឹត នាងបានដួលបោកក្បាលនឹងមាត់អណ្ដូងឥដ្ឋ ហើយលង់ទឹកស្លាប់។ មានឈាមប្រឡាក់ជាយរ៉ូប ហើយគ្មានពិធីបុណ្យសពឡើយ។»\n\n" +
      "«កុំបើកហិបនៅលើពិដានទៀតឱ្យសោះ។ រូបប៉ាណូកាត់ដេរនៅខាងលើនៅមានម្ជុលឆ្នាំ ១៩២០ នៅឡើយ។ កុំនិយាយឈ្មោះគេទៀត — ប្រាប់សូរ៉ាអាយុ ១២ ឆ្នាំថាគេត្រឡប់ទៅស្រុកវិញហើយ។»\n\n" +
      "សរសេរដោយខ្មៅដៃស្រាលៗខាងក្រោម៖\n" +
      "នាឡិកាក្នុងសាល — ម៉ោង ០១:១២ — ជាម៉ោងដែលអណ្ដូងទឹកស្ងាត់ទៅវិញ។",
  },
];

/** Readable folded note tucked beside the attic camphorwood trunk. */
export const ATTIC_TRUNK_NOTE_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Folded Note Beside the Attic Trunk",
    titleKm: "ក្រដាសបត់ក្បែរហិបលើពិដាន",
    khmer: "ធូបតែមួយដើមនៅមាត់អណ្ដូង សម្រាប់អ្នកដែលគ្មានបុណ្យសព។",
    text:
      "Written in shaky charcoal beside the folded 1920 offcuts:\n\n" +
      "“She slept in the servants’ hut, combed Kanha’s hair, and died in Kanha’s white dress at 01:12 with no monks and no stupa. Even Sok knew I lied, and never dared ask.”\n\n" +
      "“Once the night’s blood-debt quiets before dawn, lay her damp silk sash and keepsake on the flat stone beside the village well, and light one single stick of incense — for the one left without a funeral — so her grief may rest.”",
    textKm:
      "សរសេរដោយធ្យូងញ័រដៃក្បែរកម្ទេចសូត្រឆ្នាំ ១៩២០៖\n\n" +
      "«នាងដេកនៅខ្ទមអ្នកបម្រើ សិតសក់ឱ្យកញ្ញា ហើយស្លាប់ក្នុងរ៉ូបសរបស់កញ្ញានៅម៉ោង ០១:១២ ដោយគ្មានលោកសង្ឃ និងគ្មានចេតិយ។ សូម្បីតែសុខក៏ដឹងថាខ្ញុំកុហក តែមិនហ៊ានសួរឡើយ។»\n\n" +
      "«ពេលបំណុលឈាមនាយប់នេះស្ងប់មុនព្រលឹម សូមដាក់ខ្សែក្រវាត់សូត្រសើម និងរបស់សំណល់របស់នាងលើថ្មរាបក្បែរមាត់អណ្ដូងភូមិ រួចអុជធូបតែមួយដើមគត់ — សម្រាប់អ្នកដែលគ្មានបុណ្យសព — ដើម្បីឱ្យទុក្ខនាងស្ងប់ទៅវិញ។»",
  },
];

/** Readable bilingual page for the torn right half of Kanha's betel drawing found in the Servants' Hut. */
export const TORN_DRAWING_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Torn Half of Mother’s Drawing · Servants’ Hut",
    titleKm: "គំនូរម៉ាក់មួយចំហៀងដែលរហែក · ខ្ទមអ្នកបម្រើ",
    khmer: "ខាងស្ដាំ — ស្លា · ខាងមុខ — ធូប",
    text:
      "Recovered from the wooden crate inside the servants’ hut:\n\n" +
      "• Right of tray — Areca nuts\n" +
      "• Front of tray — Incense\n\n" +
      "Lightly pencilled along the torn corner in a different, smaller hand: a quick practice copy of the lotus fold, signed with a single worn letter: ច. She must have helped Mother prepare the ancestors’ tray.",
    textKm:
      "រកឃើញពីប្រអប់ឈើក្នុងខ្ទមអ្នកបម្រើ៖\n\n" +
      "• ខាងស្ដាំថាស — ស្លា\n" +
      "• ខាងមុខថាស — ធូប\n\n" +
      "មានស្នាមខ្មៅដៃស្រាលៗនៅគែមរហែកដោយដៃមនុស្សម្នាក់ទៀត៖ រូបគូរហាត់បត់ស្លាម្លូ ជាមួយអក្សររលុបមួយតួ៖ ច។ នាងប្រហែលជាធ្លាប់ជួយម៉ាក់រៀបថាសថ្វាយដូនតា។",
  },
];

/**
 * Pure projection of the 5 narrative pillars reconstructing the white-dress servant's 1920 tragedy
 * for Sora's Sketchbook ("The Woman in White · «ច»" spread). Never reveals her full name in Ep 1.
 */
export function chanthouStoryThreads(flags: Flags): ChanthouStoryThread[] {
  const yes = (k: string) => flags.get(k, false);

  const dressFound = yes(CHANTHOU_FLAGS.tailorTaken) || yes("ep1.clue.hanger");
  const dressFull = yes(CHANTHOU_FLAGS.tailorTaken) && yes("ep1.clue.hanger");

  const deceptionFound = yes(CHANTHOU_FLAGS.shrineSlipSeen);
  const pactKnown = yes("ep1.journal.found") || yes("ep1.gramophone.heard");

  const wellFound =
    yes(CHANTHOU_FLAGS.yaymeyBoxOpened) ||
    yes("ep1.puzzle.well.hauled") ||
    yes("ep1.puzzle.well.complete") ||
    yes(CHANTHOU_FLAGS.washSashTaken);
  const wellFull = yes(CHANTHOU_FLAGS.yaymeyBoxOpened);

  const erasureFound =
    yes(CHANTHOU_FLAGS.atticNoteRead) ||
    yes(CHANTHOU_FLAGS.atticDummyTaken) ||
    yes("ep1.clue.photo") ||
    (yes("ep1.clue.comb") && yes(CHANTHOU_FLAGS.yaymeyBoxOpened)) ||
    (yes("ep1.puzzle.ward.ruin") && yes(CHANTHOU_FLAGS.yaymeyBoxOpened));
  const erasureFull =
    (yes(CHANTHOU_FLAGS.atticNoteRead) || yes(CHANTHOU_FLAGS.atticDummyTaken)) &&
    (yes("ep1.clue.photo") || yes("ep1.clue.comb"));

  const fearFound = yes(CHANTHOU_FLAGS.standoffSeen) || yes(CHANTHOU_FLAGS.appeased);

  return [
    {
      id: "dress",
      num: "I",
      title: "The White Silk Dress",
      found: dressFound,
      text: !dressFound
        ? "Why is the figure in white wearing a dress that looks like Mother’s?"
        : dressFull
          ? "In Aug 1920, Yay Mey urgently paid the roadside tailor to shorten Kanha’s white silk dress by 11 cm for a slight servant girl marked «ច». In Mother’s wardrobe, that exact hanger still hangs empty."
          : yes(CHANTHOU_FLAGS.tailorTaken)
            ? "In Aug 1920, Yay Mey urgently had Kanha’s white silk dress cut down 11 cm for a slight servant girl marked «ច» before the shrine moon."
            : "Every dress in Mother’s wardrobe still hangs in place — except the white silk dress.",
    },
    {
      id: "deception",
      num: "II",
      title: "The Refused Offering",
      found: deceptionFound,
      text: !deceptionFound
        ? "Why did Yay Mey alter Kanha’s white dress before the shrine moon?"
        : pactKnown
          ? "Behind the Neak Ta’s plinth lay Yay Mey’s scorched 1920 slip: she dressed the servant girl as Kanha to spare her pregnant daughter. Sok’s journal proves Chea’s 1910 pact accepts bloodline only — so the guardian refused her."
          : "Behind the Neak Ta’s plinth lay Yay Mey’s scorched 1920 slip: she dressed the servant girl in Kanha’s white silk and sent her to the shrine in Kanha’s place. The guardian refused her — not of the bloodline.",
    },
    {
      id: "well",
      num: "III",
      title: "01:12 Beside the Well",
      found: wellFound,
      text: !wellFound
        ? "What happened at the brick village well at 01:12?"
        : wellFull
          ? "Fleeing the shrine in the dark, she struck her head on the brick well curb and drowned in the blood-hemmed white dress. Yay Mey pencilled the hour in her 1920 ledger: 01:12 — when the well went quiet."
          : yes(CHANTHOU_FLAGS.washSashTaken)
            ? "Long wet black hair clung to the well bucket and Sok’s sunken pendulum; behind the altar, her damp white silk sash still smells of deep well water and old mud."
            : "Long wet black hair tangled around the sunken clock pendulum pulled from the brick well, and the south coping stone is chipped and darkly stained.",
    },
    {
      id: "erasure",
      num: "IV",
      title: "Denied a Funeral",
      found: erasureFound,
      text: !erasureFound
        ? "Why does nobody in the house speak her name?"
        : erasureFull
          ? "She slept in the servants’ hut, combed Mother’s hair, and helped fold betel offerings. After she drowned — weeks before Kanha died anyway — her name was blotted past «ច», she was denied a funeral and a stupa, and Yay Mey told twelve-year-old Sora she had gone home."
          : "Every ledger and keepsake blots her name past «ច». She received no funeral and no stupa; Yay Mey told twelve-year-old Sora she had simply gone back to her village.",
    },
    {
      id: "fear",
      num: "V",
      title: "Why She Fears the Guardian",
      found: fearFound,
      text: !fearFound
        ? "Why does she hunt the fourth generation — and what holds her back?"
        : yes(CHANTHOU_FLAGS.appeased)
          ? "She fled from the Neak Ta at the altar because he is the guardian who turned her away in 1920. Before dawn, I laid her sash and keepsake beside the well with one stick of incense — for the girl the family erased."
          : "She fled in terror when the Neak Ta stepped from the dark: he is the guardian who turned her away in 1920, and he stopped her only because my bloodline life is already owed to him. She still waits for someone to answer for her.",
    },
  ];
}

/** True once Sora has discovered at least one clue about the unnamed white-dress servant. */
export function hasAnyChanthouDiscovery(flags: Flags): boolean {
  return (
    flags.get(CHANTHOU_FLAGS.tailorTaken, false) ||
    flags.get(CHANTHOU_FLAGS.shrineSlipSeen, false) ||
    flags.get(CHANTHOU_FLAGS.washSashTaken, false) ||
    flags.get(CHANTHOU_FLAGS.yaymeyBoxOpened, false) ||
    flags.get(CHANTHOU_FLAGS.atticDummyTaken, false) ||
    flags.get(CHANTHOU_FLAGS.atticNoteRead, false) ||
    flags.get(CHANTHOU_FLAGS.standoffSeen, false) ||
    flags.get(CHANTHOU_FLAGS.appeased, false) ||
    flags.get("ep1.clue.comb", false) ||
    flags.get("ep1.clue.photo", false) ||
    flags.get("ep1.clue.hanger", false)
  );
}

export type WashAttemptResult = "already_taken" | "lamp_lit_warning" | "taken";
export type LoomWebResult = "already_cleared" | "need_shuttle" | "cleared";
export type YayMeyBoxResult = "already_open" | "locked" | "opened";
export type WellMemorialResult =
  "already_appeased" | "missing_sash" | "missing_keepsake" | "appeased";

/**
 * Pure state machine governing Episode 1's braided unnamed-servant mystery across Acts I–III & Pre-Dawn:
 *   1. Roadside Tailor (Shop 7): 1920 alteration slip & white silk hem swatch («ច»)
 *   2. Neak Ta Shrine Ward (Act I): scorched 1920 offering slip revealing Yay Mey's failed substitution
 *   3. Upstairs Washing Room (Act I): snuff lamp (F) to claim damp white silk sash + brass cabinet key
 *   4. Yay Mey's Room (Act I): unlock antique oxblood lacquer box → 1920 ledger (01:12 drowning hour) + oil & matches
 *   5. Upstairs Loom Room & Attic (Act I–III / Pre-Dawn): shuttle → clear red cords → dressmaker's form hairpin + trunk confession
 *   6. Brick Village Well curb (Pre-Dawn after First Seal breaks): lay sash + hairpin/comb & light 1 incense stick!
 */
export class ChanthouPuzzleProgress {
  constructor(
    readonly flags: Flags,
    readonly inventory: Inventory,
  ) {}

  get tailorTaken(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.tailorTaken, false);
  }
  get shrineSlipSeen(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.shrineSlipSeen, false);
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
  get standoffSeen(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.standoffSeen, false);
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

  markShrineSlipSeen(): boolean {
    if (this.shrineSlipSeen) return false;
    this.flags.set(CHANTHOU_FLAGS.shrineSlipSeen, true);
    return true;
  }

  markStandoffSeen(): boolean {
    if (this.standoffSeen) return false;
    this.flags.set(CHANTHOU_FLAGS.standoffSeen, true);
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
   * Loom Room stair obstacle: red silk warp cords snag across the foot of the attic stairs.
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
