import type { DocumentPage } from "@/ui/html/DocumentReader";
import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";

export type ChanthouDocumentPage = DocumentPage;

/** Durable flag keys for Episode 1's Chanthou mystery across the road, well, funeral room, house, and pre-dawn ending. */
export const CHANTHOU_FLAGS = {
  tailorTaken: "ep1.chanthou.tailor",
  shrineSlipSeen: "ep1.chanthou.shrineSlip",
  washSashTaken: "ep1.chanthou.washSash",
  loomShuttleSeen: "ep1.chanthou.loomShuttle",
  loomWebCleared: "ep1.chanthou.loomWebCleared",
  yaymeyBoxOpened: "ep1.chanthou.yaymeyBox",
  atticDummyTaken: "ep1.chanthou.atticDummy",
  /** Older saves only: the attic note this pass removed. */
  atticNoteRead: "ep1.chanthou.atticNote",
  /** Her comb, taken from the camphor chest in the attic. */
  atticComb: "ep1.clue.comb",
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
  /** Beside the head of Uncle Sok's coffin: Chanthou's breath and voice come from here. She is not seen. */
  funeralVoice: [-0.35, 0, -17.65] as const,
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
    paper: "tailor",
    titleKm: "បង្កាន់ដៃហាងកាត់ដេរ · កំពង់ស្ពឺ · សីហា ១៩២០",
    khmer: "ហាងកាត់ដេរ · កំពង់ស្ពឺ · ឆ្នាំ ១៩២០",
    text:
      "Receipt No. 114 — Paid in a rush in silver by Grandmother Mey.\n\n" +
      "Daughter Kanha’s white silk dress — made smaller at the shoulders and waist, and shortened by 11 cm.\n\n" +
      "Written below in Khmer: “Must be ready before dark.”",
    textKm:
      "បង្កាន់ដៃលេខ ១១៤ — យាយម៉ីបានបង់ប្រាក់ជាប្រញាប់។\n\n" +
      "រ៉ូបសូត្រពណ៌សរបស់កូនស្រីកញ្ញា — កែស្មា និងចង្កេះឱ្យតូច ហើយកាត់ជាយឱ្យខ្លី ១១ សង់ទីម៉ែត្រ។\n\n" +
      "សរសេរបន្ថែមខាងក្រោមថា៖ «ត្រូវធ្វើឱ្យហើយមុនយប់»។",
  },
];

/** Uncle Sok's 1920 funeral slip for her, wrapped in the wet sash on the funeral mat: the farewell rite in his hand. */
export const FUNERAL_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Funeral Slip · Uncle Sok’s Hand · 1920",
    paper: "funeral",
    titleKm: "ក្រដាសបុណ្យសព · ពូសុខ · ១៩២០",
    khmer: "ឈ្មោះនាង ហៅឱ្យឮ៖ ចាន់…",
    text:
      "Wrapped in the wet white sash on the funeral mat, with a small brass key:\n\n" +
      "For the girl who died at our well.\n" +
      "Her white cloth. Her own comb and pin, so the spirits know it is her and not my sister.\n" +
      "One stick of incense where she died.\n" +
      "Her name, said aloud: ចាន់… (Chan…)\n\n" +
      "[The rest is burnt away.]\n\n" +
      "Along the edge: “Mother forbade it. I keep her box key with this so I never forget. Forgive me.”",
    textKm:
      "រុំក្នុងខ្សែក្រវាត់សូត្រសសើមលើកន្ទេលបុណ្យ ជាមួយកូនសោស្ពាន់តូចមួយ៖\n\n" +
      "សម្រាប់ក្មេងស្រីដែលស្លាប់នៅអណ្ដូងយើង។\n" +
      "ក្រណាត់សរបស់នាង។ ស្និត និងម្ជុលសក់របស់នាងផ្ទាល់ ដើម្បីឱ្យវិញ្ញាណដឹងថាជានាង មិនមែនប្អូនស្រីខ្ញុំទេ។\n" +
      "ធូបមួយសរសៃ នៅកន្លែងដែលនាងស្លាប់។\n" +
      "ឈ្មោះនាង ហៅឱ្យឮ៖ ចាន់…\n\n" +
      "[ផ្នែកដែលនៅសល់ឆេះបាត់អស់។]\n\n" +
      "នៅគែមក្រដាស៖ «ម៉ែហាមមិនឱ្យធ្វើ។ ខ្ញុំទុកសោប្រអប់របស់ម៉ែជាមួយក្រដាសនេះ ដើម្បីកុំឱ្យខ្ញុំភ្លេច។ សូមអភ័យទោសឱ្យខ្ញុំផង។»",
  },
];

/** Yay Mey's burnt 1920 plea to the Neak Ta, kept folded inside her diary in the red box. */
export const SHRINE_OFFERING_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Yay Mey’s Plea to the Neak Ta · 1920",
    paper: "plea",
    titleKm: "ពាក្យអង្វររបស់យាយម៉ីទៅអ្នកតា · ១៩២០",
    khmer: "សូមទទួលយកនាងជំនួសកញ្ញាកូនស្រីខ្ញុំ…",
    text:
      "Folded inside the diary, half burnt, as if she lit it at the shrine and lost her nerve:\n\n" +
      "“Guardian of the land — I already lost my husband to this debt. Spare my daughter Kanha, who is carrying her second child. Take this girl in Kanha’s white dress instead. I told her to answer to Kanha’s name at your shrine tonight.”\n\n" +
      "Along the torn bottom edge, in charcoal:\n" +
      "“He refused her. She is not our blood. She ran back toward the house in the dark…”",
    textKm:
      "បត់ទុកក្នុងកំណត់ហេតុ ឆេះមួយចំហៀង ដូចជាគាត់បានដុតវានៅខ្ទមអ្នកតា ហើយបាត់ចិត្តក្លាហាន៖\n\n" +
      "«អ្នកតាម្ចាស់ដីអើយ — ខ្ញុំបានបាត់ប្ដីខ្ញុំសងបំណុលនេះម្ដងហើយ។ សូមអត់ឱនឱ្យកញ្ញាកូនស្រីខ្ញុំដែលកំពុងមានផ្ទៃពោះកូនទីពីរផង។ សូមទទួលយកក្មេងស្រីដែលស្លៀករ៉ូបសរបស់កញ្ញានេះជំនួសនាងចុះ។ ខ្ញុំបានប្រាប់នាងឱ្យឆ្លើយឈ្មោះកញ្ញានៅមុខខ្ទមអ្នកតាយប់នេះ។»\n\n" +
      "នៅគែមរហែកខាងក្រោម សរសេរដោយធ្យូង៖\n" +
      "«គាត់មិនទទួលនាងទេ។ នាងមិនមែនជាឈាមគ្រួសារឡើយ។ នាងបានរត់ត្រឡប់ទៅផ្ទះវិញក្នុងទីងងឹត…»",
  },
];

/** Yay Mey's diary, 1920–1931, in her red box: eleven years of regret over the servant girl. She never writes the name. */
export const HOUSEHOLD_TALLY_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Yay Mey’s Diary · 13 August 1920",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · ១៣ សីហា ១៩២០",
    khmer: "ម៉ោង ០១:១២ ទឹកស្ងាត់ទៅវិញ។",
    text:
      "They brought her up from the well at first light. At 01:12 the water went quiet, and I did not go down.\n\n" +
      "I told the servants, and Sora, that she went home to her village. When Kanha asked for her girl, I lied to my own daughter.",
    textKm:
      "គេលើកនាងឡើងពីអណ្ដូងនៅពេលព្រលឹម។ ម៉ោង ០១:១២ ទឹកស្ងាត់ទៅវិញ ហើយខ្ញុំមិនបានចុះទៅទេ។\n\n" +
      "ខ្ញុំប្រាប់អ្នកបម្រើ និងសូរ៉ាថា នាងទៅស្រុកកំណើតវិញហើយ។ ពេលកញ្ញាសួររកក្មេងស្រីរបស់គេ ខ្ញុំកុហកកូនស្រីខ្ញុំផ្ទាល់។",
  },
  {
    title: "Yay Mey’s Diary · September 1920",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · កញ្ញា ១៩២០",
    khmer: "ខ្ញុំឮសំឡេងអណ្ដូងរៀងរាល់យប់។",
    text:
      "Kanha is gone anyway. The spirit never wanted the girl. I gave him a child who was not mine to give, and it bought nothing.\n\n" +
      "I hear the well at night.",
    textKm:
      "ទីបំផុតកញ្ញាក៏ស្លាប់ដដែល។ អ្នកតាមិនដែលចង់បានក្មេងស្រីនោះទេ។ ខ្ញុំយកកូនគេដែលមិនមែនជារបស់ខ្ញុំទៅថ្វាយ ហើយវាមិនបានជួយអ្វីសោះ។\n\n" +
      "យប់ៗ ខ្ញុំឮសំឡេងអណ្ដូង។",
  },
  {
    title: "Yay Mey’s Diary · 12 August 1921",
    paper: "diary",
    art: "hairpin",
    titleKm: "កំណត់ហេតុយាយម៉ី · ១២ សីហា ១៩២១",
    khmer: "ធូបមួយសរសៃនៅមាត់អណ្ដូង។",
    text:
      "One stick of incense at the well, where no one can see. It is all I dare.\n\n" +
      "I could not burn her things. Her silver pin is still on the collar of the dress I could not wash clean, on the old stand in the attic. Her comb is in the camphor chest beside it.",
    textKm:
      "ធូបមួយសរសៃនៅមាត់អណ្ដូង កន្លែងដែលគ្មាននរណាឃើញ។ ខ្ញុំហ៊ានត្រឹមតែប៉ុណ្ណឹង។\n\n" +
      "ខ្ញុំមិនហ៊ានដុតរបស់នាងទេ។ ម្ជុលសក់ប្រាក់របស់នាងនៅជាប់កអាវរ៉ូបដែលខ្ញុំលាងមិនជ្រះ លើបង្គោលព្យួរអាវចាស់លើពិដាន។ ស្និតរបស់នាងនៅក្នុងហិបឈើការបូក្បែរនោះ។",
  },
  {
    title: "Yay Mey’s Diary · 1931",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · ១៩៣១",
    khmer: "យាយនៅតែខ្សឹបហៅឈ្មោះនាងរៀងរាល់យប់។",
    text:
      "Eleven years. I scratched her out of every book, yet I still whisper her name each night so I do not lose it.\n\n" +
      "Sora used to hold her hand on the way to the market. If Sora ever reads this, forgive me. I never found the courage to tell her.",
    textKm:
      "ដប់មួយឆ្នាំហើយ។ ខ្ញុំគូសឈ្មោះនាងចោលពីគ្រប់សៀវភៅ តែខ្ញុំនៅតែខ្សឹបហៅឈ្មោះនាងរៀងរាល់យប់ ដើម្បីកុំឱ្យភ្លេច។\n\n" +
      "កាលពីមុន សូរ៉ាតែងកាន់ដៃនាងទៅផ្សារ។ បើថ្ងៃណាមួយសូរ៉ាអានឃើញនេះ សូមអភ័យទោសឱ្យយាយផង។ យាយមិនដែលហ៊ានប្រាប់ចៅសោះ។",
  },
];

/** Readable bilingual page for the torn right half of Kanha's betel drawing found in the Servants' Hut. */
export const TORN_DRAWING_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Torn Half of Mother’s Drawing",
    paper: "drawing",
    titleKm: "គំនូរម៉ាក់មួយចំហៀងដែលរហែក",
    text: "Half of a betel tray, drawn in pencil: three areca nuts on the right, three incense sticks at the front.",
    textKm: "ពានម្លូស្លាមួយចំហៀងគូរដោយខ្មៅដៃ៖ ផ្លែស្លា ៣ ផ្លែនៅខាងស្ដាំ និងធូប ៣ សរសៃនៅខាងមុខ។",
  },
  {
    title: "Torn Half of Mother’s Drawing · Servants’ Hut",
    paper: "sketchbook",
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
  const hasSecondHalf = yes(CHANTHOU_FLAGS.atticDummyTaken);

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
    yes(CHANTHOU_FLAGS.atticComb) ||
    (yes("ep1.puzzle.ward.ruin") && yes(CHANTHOU_FLAGS.yaymeyBoxOpened));

  const fearFound = yes(CHANTHOU_FLAGS.standoffSeen) || yes(CHANTHOU_FLAGS.appeased);
  const knowsNotMom =
    yes("ep1.clue.photo") ||
    yes("ep1.clue.synthesis") ||
    yes(CHANTHOU_FLAGS.shrineSlipSeen) ||
    yes(CHANTHOU_FLAGS.washSashTaken) ||
    yes(CHANTHOU_FLAGS.yaymeyBoxOpened) ||
    yes(CHANTHOU_FLAGS.atticDummyTaken) ||
    yes(CHANTHOU_FLAGS.appeased);
  const who = yes(CHANTHOU_FLAGS.appeased) ? "Chanthou" : "the servant girl";

  return [
    {
      id: "dress",
      num: "I",
      title: "The White Silk Dress",
      found: dressFound,
      text: !dressFound
        ? "Why is the woman in white wearing a dress that looks like Mother’s?"
        : dressFull
          ? knowsNotMom
            ? `In Aug 1920, Yay Mey paid the roadside tailor in a rush to shorten Kanha’s white silk dress by 11 cm for ${yes(CHANTHOU_FLAGS.appeased) ? "Chanthou" : "a small servant girl marked «ច»"}. In Mother’s wardrobe, that hanger is still empty.`
            : "In Aug 1920, Yay Mey paid the roadside tailor in a rush to make Kanha’s white silk dress smaller and 11 cm shorter before dark. In Mother’s wardrobe, that hanger is still empty. Who wore it?"
          : yes(CHANTHOU_FLAGS.tailorTaken)
            ? knowsNotMom
              ? `In Aug 1920, Yay Mey had Kanha’s white silk dress shortened 11 cm for ${yes(CHANTHOU_FLAGS.appeased) ? "Chanthou" : "a small servant girl marked «ច»"} before the shrine night.`
              : "In Aug 1920, Yay Mey paid the roadside tailor in a rush to take in Kanha’s white silk dress and shorten it by 11 cm before dark. Why make Mother’s dress smaller?"
            : "Every dress in Mother’s wardrobe is still hanging there — except the white silk dress.",
    },
    {
      id: "deception",
      num: "II",
      title: deceptionFound ? "The Rejected Offering" : "The Night in 1920",
      found: deceptionFound,
      text: !deceptionFound
        ? "Why did Yay Mey alter the white silk dress in such a rush?"
        : pactKnown
          ? `Folded in Yay Mey’s diary was her burnt 1920 plea to the Neak Ta: she dressed ${who} as Kanha to save Kanha while she was carrying her second child. Chea’s 1910 promise takes family blood only, so the spirit refused her.`
          : `Folded in Yay Mey’s diary was her burnt 1920 plea to the Neak Ta: she dressed ${who} in Kanha’s white silk and sent her to the shrine in Kanha’s place. The spirit refused her: she was not family blood.`,
    },
    {
      id: "well",
      num: "III",
      title: wellFull
        ? "01:12 Beside the Well"
        : wellFound
          ? "Beside the Brick Well"
          : "The Brick Well",
      found: wellFound,
      text: !wellFound
        ? "What is waiting at the bottom of the deep brick well?"
        : wellFull
          ? `Running from the shrine in the dark, ${who} hit her head on the brick well edge and fell into the deep water. Yay Mey wrote it in her diary: at 01:12 the water went quiet, and she told everyone the girl went home.`
          : yes(CHANTHOU_FLAGS.washSashTaken)
            ? "Long wet black hair stuck to Sok’s pendulum from the deep well. By Sok’s coffin, her wet white silk sash wrapped a half-burnt 1920 funeral slip: «ចាន់…»."
            : "Long wet black hair was tangled around the clock pendulum pulled from the bottomless well, and a cold whisper drifted up from the dark.",
    },
    {
      id: "erasure",
      num: "IV",
      title: yes(CHANTHOU_FLAGS.appeased)
        ? "Her Real Name · Chanthou (ចាន់ធូ)"
        : named
          ? "Her Name, in Two Halves"
          : erasureFound
            ? "Her Erased Name"
            : "Who Is She?",
      found: erasureFound,
      text: !erasureFound
        ? "Who is the woman in white following me tonight?"
        : named
          ? yes(CHANTHOU_FLAGS.appeased)
            ? "Her name was Chanthou (ចាន់ធូ). She combed Mother’s hair and held my hand on the way to the market. I said her name at the well, and she rested."
            : "«ចាន់…» (Chan…) on Uncle Sok’s funeral slip, and «…ធូ» (…thou) stitched inside the collar in the attic: two halves of one name. Holding her comb, I remembered her. She used to comb my hair."
          : hasFirstHalf
            ? "Beside Uncle Sok’s coffin lay the funeral he wrote for her in 1920 and was never allowed to hold. Only the first half of her name survived the flame: «ចាន់…» (Chan…)."
            : hasSecondHalf
              ? "Stitched inside the 1920 dress collar in the attic is the end of her name: «…ធូ» (-thou). Where is the rest of it?"
              : "Every book and item hides her name past «ច». She got no funeral and no stupa. Yay Mey told twelve-year-old Sora she went back to her village.",
    },
    {
      id: "fear",
      num: "V",
      title: yes(CHANTHOU_FLAGS.appeased)
        ? "Laid to Rest"
        : fearFound
          ? "Why She Fears the Spirit"
          : "Why She Lingers",
      found: fearFound,
      text: !fearFound
        ? "Why does she haunt our family — and how can she finally rest?"
        : yes(CHANTHOU_FLAGS.appeased)
          ? "Before dawn, I laid Chanthou’s wet silk sash, her comb and her silver hairpin beside the brick well, lit one incense stick, and called her true name. She thanked me and faded into the morning mist in peace."
          : `She ran in fear when the Neak Ta stepped from the dark: he is the spirit who rejected her in 1920. She is still waiting by the well for someone to remember her name.`,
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
 *   4. Yay Mey's Room (Act II): unlock red wooden box -> her diary (01:12) + her burnt plea to the Neak Ta + oil & matches
 *   5. Upstairs Loom Room & Attic: shuttle -> clear red cords -> collar tag («…ធូ») + silver hairpin on the stand, comb on the camphor chest -> Sora remembers her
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
  get atticCombTaken(): boolean {
    return this.flags.get(CHANTHOU_FLAGS.atticComb, false);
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

  /** True once Sora carries her damp silk sash, and the silver hairpin and comb from the attic. */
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

  /**
   * Both halves of the name («ចាន់…» on Sok's slip, «…ធូ» in the collar) and her comb in hand:
   * Sora remembers her. The full name is still only said at the well.
   */
  private checkNameComplete(): boolean {
    if (this.flags.get(CHANTHOU_FLAGS.nameDiscovered, false)) return false;
    if (this.washSashTaken && this.atticDummyTaken && this.atticCombTaken) {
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
    // Her burnt plea to the Neak Ta is folded inside the diary.
    this.flags.set(CHANTHOU_FLAGS.shrineSlipSeen, true);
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

  /** Her comb, from the camphor chest in the attic: a plain pickup that completes the memory. */
  takeAtticComb(): boolean {
    if (this.atticCombTaken) return false;
    this.flags.set(CHANTHOU_FLAGS.atticComb, true);
    if (!this.appeased) this.inventory.add("wooden_comb");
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
