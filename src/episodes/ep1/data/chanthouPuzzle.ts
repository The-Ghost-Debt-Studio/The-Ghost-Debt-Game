import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";

export interface ChanthouDocumentPage {
  readonly title: string;
  readonly titleKm?: string;
  readonly khmer?: string;
  readonly text: string;
  readonly textKm?: string;
}

/** Durable flag keys for Episode 1's Chanthou mystery across the road, well, funeral room, house, and pre-dawn ending. */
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
  nameDiscovered: "ep1.chanthou.nameDiscovered",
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

export type WellNameChoiceId = "kanha" | "channy" | "chanthou";

export interface WellNameChoice {
  readonly id: WellNameChoiceId;
  readonly en: string;
  readonly km: string;
  readonly correct: boolean;
}

/** Name choices offered at the brick village well before dawn so the player calls Chanthou's true name. */
export const WELL_NAME_CHOICES: readonly WellNameChoice[] = [
  { id: "kanha", en: "Kanha (កញ្ញា)", km: "កញ្ញា (Kanha)", correct: false },
  { id: "channy", en: "Channy (ចាន់នី)", km: "ចាន់នី (Channy)", correct: false },
  { id: "chanthou", en: "Chanthou (ចាន់ធូ)", km: "ចាន់ធូ (Chanthou)", correct: true },
];

/** Exact Babylon (x, y, z) anchor coordinates for each prop across Episode 1's rooms & yard. */
export const CHANTHOU_SPOTS = {
  /** Roadside Salon / Tailor (Shop 7) sewing machine table beside the shears. */
  tailorSlip: [25.62, 1.24, 43.35] as const,
  /** Downstairs Funeral Room (beside Uncle Sok's coffin & the lone watcher's candle on the woven reed mat). */
  funeralBundle: [1.25, 0, -17.45] as const,
  /** Beside the head of Uncle Sok's coffin where Chanthou's sorrowful silhouette appears during the funeral room scene. */
  funeralGhost: [-0.35, 0, -17.65] as const,
  /** Upstairs Loom Room silk stool (`dress_loom_stool`) beside the attic stairs. */
  loomStool: [5.45, 2.5, -18.15] as const,
  /** Snagged red-silk warp thread barrier stretched across the foot of the attic stairs. */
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
  /** Far rim of the brick village well where Chanthou stands peacefully and fades into the morning mist. */
  wellGhost: [-10.72, 0, 33.82] as const,
} as const;

/** Readable archival pages for the 1920 Tailor's Alteration Slip (Shop 7). */
export const TAILOR_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Tailor’s Receipt · Kampong Speu · August 1920",
    titleKm: "បង្កាន់ដៃហាងកាត់ដេរ · កំពង់ស្ពឺ · សីហា ១៩២០",
    khmer: "ហាងកាត់ដេរ · កំពង់ស្ពឺ · ឆ្នាំ ១៩២០",
    text:
      "Receipt No. 114 — Paid in a rush in silver by Grandmother Mey.\n\n" +
      "Daughter Kanha’s white silk dress — made smaller at the shoulders and waist for a thin young girl, and shortened by 11 cm before the shrine night.\n\n" +
      "Written below in Khmer: “For the young servant girl — must be ready before dark.”\n" +
      "Her name is scratched out with thick black ink, leaving only the first letter: ច.",
    textKm:
      "បង្កាន់ដៃលេខ ១១៤ — យាយម៉ីបានបង់ប្រាក់ជាប្រញាប់។\n\n" +
      "រ៉ូបសូត្រពណ៌សរបស់កូនស្រីកញ្ញា — កែស្មា និងចង្កេះឱ្យតូចសមនឹងរាងក្មេងស្រីស្ដើង ហើយកាត់ជាយឱ្យខ្លី ១១ សង់ទីម៉ែត្រ មុនរាត្រីថ្វាយខ្ទមអ្នកតា។\n\n" +
      "សរសេរបន្ថែមខាងក្រោមថា៖ «សម្រាប់ក្មេងស្រីបម្រើក្នុងផ្ទះ — ត្រូវធ្វើឱ្យហើយមុនយប់»។\n" +
      "ឈ្មោះរបស់នាងត្រូវបានគូសឈូសចោលដោយទឹកខ្មៅក្រាស់ នៅសល់តែអក្សរដំបូងមួយគត់គឺ៖ ច។",
  },
];

/** Readable archival pages for the half-burnt 1920 funeral prayer slip found in the Funeral Room beside Uncle Sok's coffin. */
export const FUNERAL_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Half-Burnt Funeral Slip · By Uncle Sok’s Coffin · 1920",
    titleKm: "ក្រដាសបុណ្យសពឆេះមួយចំហៀង · ក្បែរមឈូសពូសុខ · ១៩២០",
    khmer: "ឈ្មោះអ្នកស្លាប់៖ ចាន់… · ឆ្នាំ ១៩២០",
    text:
      "Wrapped inside the damp white silk sash on the funeral mat beside Uncle Sok’s coffin, together with a small brass key:\n\n" +
      "A 1920 funeral prayer paper burned in half before monks could ever read it. Only the first half of her name survived the flame:\n\n" +
      "“Name of the dead: ចាន់… (Chan…) — died by the brick well.”\n\n" +
      "Written along the edge in Uncle Sok’s hand:\n" +
      "“Mother stopped me from giving her a funeral. I hid Mother’s cabinet key here so I would never forget what we did.”",
    textKm:
      "រុំលាក់ក្នុងខ្សែក្រវាត់សូត្រសសើមលើកន្ទេលក្បែរមឈូសពូសុខ ជាមួយកូនសោស្ពាន់តូចមួយ៖\n\n" +
      "ក្រដាសបុណ្យសពឆ្នាំ ១៩២០ ដែលត្រូវដុតឆេះពាក់កណ្ដាលមុនពេលលោកសង្ឃបានសូត្រ។ នៅសល់តែពាក់កណ្ដាលដំបូងនៃឈ្មោះនាងប៉ុណ្ណោះ៖\n\n" +
      "«ឈ្មោះអ្នកស្លាប់៖ ចាន់… — ស្លាប់នៅមាត់អណ្ដូងឥដ្ឋ។»\n\n" +
      "សរសេរនៅគែមក្រដាសដោយដៃពូសុខ៖\n" +
      "«ម៉ែហាមមិនឱ្យធ្វើបុណ្យសពឱ្យនាង។ ខ្ញុំលាក់សោប្រអប់របស់ម៉ែទុកនៅទីនេះ ដើម្បីកុំឱ្យខ្ញុំភ្លេចអ្វីដែលយើងបានធ្វើ។»",
  },
];

/** Readable archival pages for Yay Mey's scorched 1920 offering slip found behind the Neak Ta plinth. */
export const SHRINE_OFFERING_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Burnt Offering Note · Behind the Neak Ta Shrine · 1920",
    titleKm: "សំបុត្រថ្វាយដែលឆេះខ្លោច · ក្រោយជើងទម្រអ្នកតា · ១៩២០",
    khmer: "សូមទទួលយកនាងជំនួសកញ្ញាកូនស្រីខ្ញុំ…",
    text:
      "Hidden under a wet stone behind the spirit’s seat, half burnt and wrapped around a torn strip of white silk:\n\n" +
      "“Guardian of the land — I already lost my husband to this debt. Please spare my daughter Kanha, who is having a baby. Take this girl in Kanha’s white dress instead. I told her to answer to Kanha’s name at your shrine tonight.”\n\n" +
      "Written hard along the torn bottom edge in dark charcoal:\n" +
      "“He rejected her. She is not our blood. She ran back toward the house in the dark…”",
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
    title: "House Record Book · 1919–1920",
    titleKm: "សៀវភៅបញ្ជីផ្ទះ · ១៩១៩–១៩២០",
    khmer: "បញ្ជីផ្ទះ · កំពង់ស្ពឺ",
    text:
      "1919 · Apr — Rice: 14 bags\n" +
      "1919 · Sep — Raw silk: 6 rolls\n" +
      "1920 · Mar — Lamp oil: 8 liters\n" +
      "1920 · Jun — Candles & incense: 4 bundles\n\n" +
      "1920 · Aug 12 — [Name scratched out past ច] — “gone”.\n" +
      "1920 · Sep — Kanha’s funeral · Tonle Sap. (It did not save her.)",
    textKm:
      "១៩១៩ · មេសា — អង្ករ៖ ១៤ បាវ\n" +
      "១៩១៩ · កញ្ញា — សូត្រឆៅ៖ ៦ ដុំ\n" +
      "១៩២០ · មីនា — ប្រេងកាត៖ ៨ លីត្រ\n" +
      "១៩២០ · មិថុនា — ទៀន និងធូប៖ ៤ បាច់\n\n" +
      "១៩២០ · ១២ សីហា — [ឈ្មោះត្រូវគូសចោលសល់តែ ច] — «បាត់ខ្លួន»។\n" +
      "១៩២០ · កញ្ញា — ពិធីបុណ្យសពកញ្ញា · ទន្លេសាប។ (វាមិនអាចជួយនាងបានទេ។)",
  },
  {
    title: "Side Notes · Grandmother’s Writing",
    titleKm: "កំណត់ត្រានៅគែមទំព័រ · ដៃយាយម៉ី",
    khmer: "កុំនិយាយឈ្មោះគេទៀត — ប្រាប់ក្មេងថាគេត្រឡប់ទៅស្រុកវិញហើយ។",
    text:
      "“Dressing her in Kanha’s white silk did not fool the spirit. Running back from the shrine in the dark, she hit her head on the brick well edge and fell into the deep water. There was blood on the dress, and she got no funeral.”\n\n" +
      "“I locked the attic above the loom room. Her dress collar and silver hairpin are still on the wooden stand up there. Never say her name again — tell twelve-year-old Sora she went back to her village.”\n\n" +
      "Written lightly in pencil below:\n" +
      "Hall clock — 01:12 — the time the well finally went quiet.",
    textKm:
      "«ការឱ្យនាងស្លៀករ៉ូបសូត្រសរបស់កញ្ញាមិនអាចបំភ័ន្តអ្នកតាបានទេ។ ពេលរត់ត្រឡប់ពីខ្ទមវិញក្នុងទីងងឹត នាងបានដួលបោកក្បាលនឹងមាត់អណ្ដូងឥដ្ឋ ហើយធ្លាក់ចូលទឹកជ្រៅលង់ស្លាប់។ មានឈាមប្រឡាក់ជាយរ៉ូប ហើយគ្មានពិធីបុណ្យសពឡើយ។»\n\n" +
      "«ខ្ញុំបានបិទពិដានលើបន្ទប់ត្បាញហើយ។ កអាវសូត្រ និងម្ជុលសក់ប្រាក់របស់នាងនៅជាប់រូបប៉ាណូខាងលើ។ កុំនិយាយឈ្មោះគេទៀត — ប្រាប់សូរ៉ាអាយុ ១២ ឆ្នាំថាគេត្រឡប់ទៅស្រុកវិញហើយ។»\n\n" +
      "សរសេរដោយខ្មៅដៃស្រាលៗខាងក្រោម៖\n" +
      "នាឡិកាក្នុងសាល — ម៉ោង ០១:១២ — ជាម៉ោងដែលអណ្ដូងទឹកស្ងាត់ទៅវិញ។",
  },
];

/** Readable folded note tucked beside the attic camphorwood trunk. */
export const ATTIC_TRUNK_NOTE_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Folded Note Beside the Attic Chest",
    titleKm: "ក្រដាសបត់ក្បែរហិបលើពិដាន",
    khmer: "ធូបតែមួយដើមនៅមាត់អណ្ដូង រួចហៅឈ្មោះពិតរបស់នាង។",
    text:
      "Written in shaky charcoal beside the folded 1920 silk scraps:\n\n" +
      "“She slept in the servants’ hut, combed Kanha’s hair, and died in Kanha’s white dress at 01:12 with no monks and no stupa. I scratched her name from every book, yet the tailor’s stitch inside the collar hem still shows the end of it: ‘…ធូ’ (-thou).”\n\n" +
      "“Once the family seal breaks before dawn, bring her wet silk sash, her silver hairpin from this attic, and her carved wooden comb dropped behind the Neak Ta shrine to the flat stone beside the brick well. Light one incense stick — for someone who got no funeral — and call her real name so she can finally rest.”",
    textKm:
      "សរសេរដោយធ្យូងញ័រដៃក្បែរកម្ទេចសូត្រឆ្នាំ ១៩២០៖\n\n" +
      "«នាងដេកនៅខ្ទមអ្នកបម្រើ សិតសក់ឱ្យកញ្ញា ហើយស្លាប់ក្នុងរ៉ូបសរបស់កញ្ញានៅម៉ោង ០១:១២ ដោយគ្មានលោកសង្ឃ និងគ្មានចេតិយ។ ខ្ញុំបានគូសឈ្មោះនាងចោលពីគ្រប់សៀវភៅ តែថ្នេរជាងកាត់ដេរនៅខាងក្នុងកអាវនៅសល់ពាក់កណ្ដាលចុងក្រោយ៖ ‹…ធូ›។»\n\n" +
      "«ពេលត្រាគ្រួសារបែកមុនព្រលឹម សូមយកខ្សែក្រវាត់សូត្រសើម ម្ជុលសក់ប្រាក់ពីលើពិដាននេះ និងស្និតសក់ឈើដែលនាងធ្វើធ្លាក់នៅក្រោយខ្ទមអ្នកតា ទៅដាក់លើថ្មរាបក្បែរអណ្ដូងឥដ្ឋ អុជធូបតែមួយដើម — សម្រាប់អ្នកដែលគ្មានបុណ្យសព — រួចហៅឈ្មោះពិតរបស់នាង ដើម្បីឱ្យនាងបានសម្រាកទៅចុះ។»",
  },
];

/** Readable bilingual page for the torn right half of Kanha's betel drawing found in the Servants' Hut. */
export const TORN_DRAWING_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Torn Half of Mother’s Drawing · Servants’ Hut",
    titleKm: "គំនូរម៉ាក់មួយចំហៀងដែលរហែក · ខ្ទមអ្នកបម្រើ",
    khmer: "ខាងស្ដាំ — ស្លា · ខាងមុខ — ធូប",
    text:
      "Found in the wooden box inside the servants’ hut:\n\n" +
      "• Right of tray — Areca nuts\n" +
      "• Front of tray — Incense\n\n" +
      "Written lightly in pencil on the torn corner in smaller handwriting: a practice sketch of folded leaves, signed with one letter: ច. She must have helped Mother set up the family tray.",
    textKm:
      "រកឃើញពីប្រអប់ឈើក្នុងខ្ទមអ្នកបម្រើ៖\n\n" +
      "• ខាងស្ដាំថាស — ស្លា\n" +
      "• ខាងមុខថាស — ធូប\n\n" +
      "មានស្នាមខ្មៅដៃស្រាលៗនៅគែមរហែកដោយដៃមនុស្សម្នាក់ទៀត៖ រូបគូរហាត់បត់ស្លាម្លូ ជាមួយអក្សររលុបមួយតួ៖ ច។ នាងប្រហែលជាធ្លាប់ជួយម៉ាក់រៀបថាសថ្វាយដូនតា។",
  },
];

/**
 * Pure projection of the 5 narrative pillars reconstructing Chanthou's 1920 tragedy
 * for Sora's Sketchbook. Pieces her name together dynamically: «ច» -> «ចាន់…» -> Chanthou (ចាន់ធូ).
 */
export function chanthouStoryThreads(flags: Flags): ChanthouStoryThread[] {
  const yes = (k: string) => flags.get(k, false);
  const named = yes(CHANTHOU_FLAGS.nameDiscovered) || yes(CHANTHOU_FLAGS.appeased);
  const hasFirstHalf = yes(CHANTHOU_FLAGS.washSashTaken);
  const hasSecondHalf = yes(CHANTHOU_FLAGS.atticDummyTaken) || yes(CHANTHOU_FLAGS.atticNoteRead);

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
    hasFirstHalf ||
    hasSecondHalf ||
    yes("ep1.clue.photo") ||
    (yes("ep1.clue.comb") && yes(CHANTHOU_FLAGS.yaymeyBoxOpened)) ||
    (yes("ep1.puzzle.ward.ruin") && yes(CHANTHOU_FLAGS.yaymeyBoxOpened));

  const fearFound = yes(CHANTHOU_FLAGS.standoffSeen) || yes(CHANTHOU_FLAGS.appeased);
  const who = named ? "Chanthou" : "the servant girl";

  return [
    {
      id: "dress",
      num: "I",
      title: "The White Silk Dress",
      found: dressFound,
      text: !dressFound
        ? "Why is the woman in white wearing a dress that looks like Mother’s?"
        : dressFull
          ? `In Aug 1920, Yay Mey paid the roadside tailor in a rush to shorten Kanha’s white silk dress by 11 cm for ${named ? "Chanthou" : "a small servant girl marked «ច»"}. In Mother’s wardrobe, that hanger is still empty.`
          : yes(CHANTHOU_FLAGS.tailorTaken)
            ? `In Aug 1920, Yay Mey had Kanha’s white silk dress shortened 11 cm for ${named ? "Chanthou" : "a small servant girl marked «ច»"} before the shrine night.`
            : "Every dress in Mother’s wardrobe is still hanging there — except the white silk dress.",
    },
    {
      id: "deception",
      num: "II",
      title: "The Rejected Offering",
      found: deceptionFound,
      text: !deceptionFound
        ? "Why did Yay Mey shorten Kanha’s white dress before the shrine night?"
        : pactKnown
          ? `Behind the Neak Ta shrine lay Yay Mey’s burnt 1920 note: she dressed ${who} as Kanha to save her pregnant daughter. Sok’s journal shows Chea’s 1910 promise takes family blood only — so the spirit rejected her.`
          : `Behind the Neak Ta shrine lay Yay Mey’s burnt 1920 note: she dressed ${who} in Kanha’s white silk and sent her to the shrine in Kanha’s place. The spirit rejected her — she was not family blood.`,
    },
    {
      id: "well",
      num: "III",
      title: "01:12 Beside the Well",
      found: wellFound,
      text: !wellFound
        ? "What happened at the deep brick well at 01:12?"
        : wellFull
          ? `Running from the shrine in the dark, ${who} hit her head on the brick well edge and fell into the deep water. Yay Mey wrote the time in her 1920 book: 01:12 — when the well went quiet.`
          : yes(CHANTHOU_FLAGS.washSashTaken)
            ? "Long wet black hair stuck to Sok’s pendulum from the deep well. By Sok’s coffin, her wet white silk sash wrapped a half-burnt 1920 funeral slip: «ចាន់…»."
            : "Long wet black hair was tangled around the clock pendulum pulled from the bottomless well, and a cold whisper drifted up from the dark.",
    },
    {
      id: "erasure",
      num: "IV",
      title: named ? "Her Real Name · Chanthou (ចាន់ធូ)" : "Her Erased Name",
      found: erasureFound,
      text: !erasureFound
        ? "Why does nobody in the house say her name?"
        : named
          ? "«ចាន់» (Chan) on the half-burnt funeral slip by Sok’s coffin + «ធូ» (thou) stitched inside the attic dress collar: her name is Chanthou (ចាន់ធូ). She combed Mother’s hair and looked after me when I was little — and she got no funeral."
          : hasFirstHalf
            ? "Beside Uncle Sok’s coffin lay an unfinished 1920 funeral slip showing the first half of her name: «ចាន់…» (Chan…). The rest of her things were locked in the attic."
            : hasSecondHalf
              ? "Stitched inside the 1920 dress collar in the attic is the end of her name: «…ធូ» (-thou). Check the funeral room by Uncle Sok’s coffin for the first half."
              : "Every book and item hides her name past «ច». She got no funeral and no stupa. Yay Mey told twelve-year-old Sora she went back to her village.",
    },
    {
      id: "fear",
      num: "V",
      title: yes(CHANTHOU_FLAGS.appeased) ? "Laid to Rest" : "Why She Fears the Spirit",
      found: fearFound,
      text: !fearFound
        ? "Why does she haunt our family — and how can she finally rest?"
        : yes(CHANTHOU_FLAGS.appeased)
          ? "Before dawn, I laid Chanthou’s wet silk sash and silver hairpin beside the brick well, lit one incense stick, and called her true name. She thanked me and faded into the morning mist in peace."
          : `She ran in fear when the Neak Ta stepped from the dark: he is the spirit who rejected her in 1920. ${named ? "Chanthou" : "She"} is still waiting by the well for someone to remember her name.`,
    },
  ];
}

/** True once Sora has discovered at least one clue about Chanthou. */
export function hasAnyChanthouDiscovery(flags: Flags): boolean {
  return (
    flags.get(CHANTHOU_FLAGS.tailorTaken, false) ||
    flags.get(CHANTHOU_FLAGS.shrineSlipSeen, false) ||
    flags.get(CHANTHOU_FLAGS.washSashTaken, false) ||
    flags.get(CHANTHOU_FLAGS.yaymeyBoxOpened, false) ||
    flags.get(CHANTHOU_FLAGS.atticDummyTaken, false) ||
    flags.get(CHANTHOU_FLAGS.atticNoteRead, false) ||
    flags.get(CHANTHOU_FLAGS.nameDiscovered, false) ||
    flags.get(CHANTHOU_FLAGS.standoffSeen, false) ||
    flags.get(CHANTHOU_FLAGS.appeased, false) ||
    flags.get("ep1.clue.comb", false) ||
    flags.get("ep1.clue.photo", false) ||
    flags.get("ep1.clue.hanger", false)
  );
}

export type WashAttemptResult = "already_taken" | "taken";
export type LoomWebResult = "already_cleared" | "need_shuttle" | "cleared";
export type YayMeyBoxResult = "already_open" | "locked" | "opened";
export type WellNameResult = "wrong_kanha" | "wrong_other" | "correct";
export type WellMemorialResult =
  "already_appeased" | "missing_sash" | "missing_keepsake" | "missing_comb" | "appeased";

/**
 * Pure state machine governing Episode 1's Chanthou mystery across Acts I–III & Pre-Dawn:
 *   1. Roadside Tailor (Shop 7): 1920 receipt & white silk hem swatch («ច»)
 *   2. Brick Well (Act I): wet black hair on pendulum + whisper from the pitch-dark shaft
 *   3. Downstairs Funeral Room (beside Uncle Sok's coffin): damp silk sash + half-burnt 1920 funeral slip («ចាន់…») + Yay Mey's brass key
 *   4. Yay Mey's Room (Act I): unlock red wooden box -> 1920 record book (01:12 drowning hour) + oil & matches
 *   5. Upstairs Loom Room & Attic: shuttle -> clear red cords -> 1920 collar stitched tag («…ធូ») + silver hairpin -> discovers "Chanthou" (ចាន់ធូ)
 *   6. Brick Village Well curb (Pre-Dawn after First Seal breaks): lay sash + hairpin/comb, light 1 incense stick, speak "Chanthou" -> farewell cutscene!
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
  get nameDiscovered(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.nameDiscovered, false) || this.appeased;
  }
  get standoffSeen(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.standoffSeen, false);
  }
  get appeased(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.appeased, false);
  }

  /** True once Sora carries Chanthou's damp silk sash, silver hairpin, and wooden comb from behind the Neak Ta shrine. */
  get canOfferAtWell(): boolean {
    return (
      !this.appeased &&
      this.inventory.has("white_silk_sash") &&
      this.inventory.has("servant_hairpin") &&
      this.inventory.has("wooden_comb")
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

  /** Checks whether Sora has uncovered both halves of the erased name («ចាន់» + «ធូ») and reveals "Chanthou". */
  private checkNameComplete(): boolean {
    if (this.flags.get(CHANTHOU_FLAGS.nameDiscovered, false)) return false;
    const hasFirst = this.washSashTaken;
    const hasSecond = this.atticDummyTaken || this.atticNoteRead;
    if (hasFirst && hasSecond) {
      this.flags.set(CHANTHOU_FLAGS.nameDiscovered, true);
      return true;
    }
    return false;
  }

  /**
   * Downstairs Funeral Room pickup beside Uncle Sok's coffin:
   * claims Chanthou's damp white silk sash, reveals the half-burnt 1920 funeral slip («ចាន់…`),
   * and recovers Yay Mey's brass cabinet key tucked inside it.
   */
  tryTakeWashSash(_lampOpen = false): WashAttemptResult {
    if (this.washSashTaken) return "already_taken";
    this.flags.set(CHANTHOU_FLAGS.washSashTaken, true);
    this.inventory.add("white_silk_sash");
    this.inventory.add("yaymey_cabinet_key");
    this.checkNameComplete();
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
   * Inspecting the wooden weaving shuttle on the stool reveals the tensioned lead so Sora can clear it.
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
    this.checkNameComplete();
    return true;
  }

  readAtticTrunkNote(): boolean {
    if (this.atticNoteRead) return false;
    this.flags.set(CHANTHOU_FLAGS.atticNoteRead, true);
    this.checkNameComplete();
    return true;
  }

  /** Evaluates the player's spoken name choice during the Pre-Dawn Brick Well farewell ritual. */
  trySpeakWellName(choiceId: WellNameChoiceId): WellNameResult {
    if (choiceId === "chanthou") return "correct";
    return choiceId === "kanha" ? "wrong_kanha" : "wrong_other";
  }

  tryOfferAtWell(): WellMemorialResult {
    if (this.appeased) return "already_appeased";
    if (!this.inventory.has("white_silk_sash")) return "missing_sash";
    const hasHairpin = this.inventory.has("servant_hairpin");
    const hasComb = this.inventory.has("wooden_comb");
    if (!hasHairpin) return "missing_keepsake";
    if (!hasComb) return "missing_comb";
    this.inventory.remove("white_silk_sash");
    this.inventory.remove("servant_hairpin");
    this.inventory.remove("wooden_comb");
    this.flags.set(CHANTHOU_FLAGS.nameDiscovered, true);
    this.flags.set(CHANTHOU_FLAGS.appeased, true);
    return "appeased";
  }
}
