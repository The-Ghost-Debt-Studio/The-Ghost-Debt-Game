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
  yaymeyWindow: [6.08, 3.82, -13.0] as const,
  /** Attic dressmaker's dummy (`Blender 2.05, 17.45 -> Babylon -2.05, 5.27, -17.45`). */
  atticDummy: [-2.05, 5.27, -17.45] as const,
  /** Attic domed camphorwood trunk (`Blender -0.85, 18.85 -> Babylon 0.85, 5.27, -18.85`). */
  atticTrunk: [0.85, 5.27, -18.85] as const,
  /** Top landing of the attic stairwell (`Blender -5.38, 18.84 -> Babylon 5.38, 5.27, -18.84`). */
  atticStairTop: [5.38, 5.27, -18.84] as const,
  /** Flat mossy paving stone right beside the Brick Village Well curb (100% clear of well_jar & well_stool!). */
  wellMemorial: [-8.05, 0, 33.05] as const,
  /** Far rim of the brick village well where Chanthou stands unobstructed and fades into morning mist. */
  wellGhost: [-10.65, 0, 34.48] as const,
} as const;

/** Readable archival pages for the 1920 Tailor's Alteration Slip (Shop 7). */
export const TAILOR_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Tailor’s Receipt · Kampong Speu · August 1920",
    paper: "tailor",
    titleKm: "បង្កាន់ដៃហាងកាត់ដេរ · កំពង់ស្ពឺ · ខែសីហា ១៩២០",
    khmer: "ហាងកាត់ដេរ · កំពង់ស្ពឺ · ខែសីហា ឆ្នាំ ១៩២០",
    text:
      "Receipt No. 114 — Paid up front in extra silver by Grandmother Mey for urgent same-day work.\n\n" +
      "Garment: Daughter Kanha’s white silk dress.\n" +
      "• Take in the shoulders and waist tightly for a much smaller, slimmer build.\n" +
      "• Cut the hem 11 cm shorter and stitch it neatly.\n\n" +
      "Scrawled hurriedly at the bottom in Khmer: “She asked us not to tell anyone at the house — must be finished and handed over before dark tonight.”",
    textKm:
      "បង្កាន់ដៃលេខ ១១៤ — អ្នកបង់ប្រាក់៖ យាយម៉ី (បង់ប្រាក់បន្ថែមមុន ឱ្យធ្វើបន្ទាន់ក្នុងមួយរសៀល)។\n\n" +
      "របស់យកមកកែ៖ រ៉ូបសូត្រពណ៌សរបស់កូនស្រីឈ្មោះ «កញ្ញា»។\n" +
      "• បង្រួមស្មា និងចង្កេះឱ្យតូចខ្លាំង សមនឹងមាឌមនុស្សស្រីតូចស្គមជាងមុន។\n" +
      "• កាត់ជាយរ៉ូបឱ្យខ្លី ១១ សង់ទីម៉ែត្រ រួចដេរជាយថ្មីឱ្យស្អាត។\n\n" +
      "កំណត់ចំណាំសរសេរប្រញាប់នៅខាងក្រោម៖ «គាត់ផ្ដាំកុំឱ្យនិយាយប្រាប់អ្នកណានៅផ្ទះដឹង — ត្រូវធ្វើឱ្យហើយ ប្រគល់ឱ្យគាត់មុនមេឃងងឹតល្ងាចនេះ។»",
  },
];

/** Uncle Sok's 1920 funeral slip for her, wrapped in the wet sash on the funeral mat: the farewell rite in his hand. */
export const FUNERAL_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Funeral Slip · Uncle Sok’s Hand · 1920",
    paper: "funeral",
    titleKm: "ក្រដាសពិធីបុណ្យសព · អក្សរដៃពូសុខ · ១៩២០",
    khmer: "ហៅឈ្មោះពិតនាងឱ្យឮ៖ ចាន់…",
    text:
      "Found wrapped inside the damp white silk sash on the funeral mat, tucked around a small brass key:\n\n" +
      "Farewell rite for the young girl who drowned at our brick well — 1920:\n" +
      "• Lay down her white silk cloth, along with her own carved comb and silver hairpin, so the spirits know this offering belongs to her and not to my sister.\n" +
      "• Light just one stick of incense right beside the well where she died.\n" +
      "• Speak her real name aloud so she can receive it and rest: ចាន់… (Chan…)\n\n" +
      "[The rest of her name is burnt away to black ash.]\n\n" +
      "Scribbled hastily along the margin: “Mother caught me and forbade any funeral for her. I hid this burnt slip and kept the key to Mother’s red box wrapped inside it so I could never pretend this didn’t happen. Forgive me.”",
    textKm:
      "រុំទុកក្នុងស្បៃសូត្រសសើមនៅលើកន្ទេលក្បែរក្ដារមឈូស ដោយមានលាក់កូនសោលង្ហិនតូចមួយនៅខាងក្នុង៖\n\n" +
      "ពិធីឧទ្ទិសជូនក្មេងស្រីដែលលង់ទឹកស្លាប់នៅអណ្ដូងឥដ្ឋផ្ទះយើង — ឆ្នាំ ១៩២០៖\n" +
      "• ដាក់ស្បៃសូត្រសរបស់នាង ជាមួយស្និតឈើ និងស្នៀតសក់ប្រាក់របស់នាងផ្ទាល់ ដើម្បីឱ្យព្រលឹង និងទេវតាដឹងថា តង្វាយនេះជារបស់នាង មិនមែនរបស់ប្អូនស្រីខ្ញុំទេ។\n" +
      "• អុជធូបតែ ១ សរសៃគត់ នៅក្បែរមាត់អណ្ដូងកន្លែងដែលនាងស្លាប់។\n" +
      "• ហៅឈ្មោះពិតរបស់នាងឱ្យឮៗ ដើម្បីឱ្យនាងទទួលបាន ហើយទៅកាន់សុគតិភព៖ ចាន់…\n\n" +
      "[តួអក្សរដែលនៅសល់ឆេះខ្លោចដាច់បាត់អស់ហើយ។]\n\n" +
      "សរសេរប្រញាប់នៅគែមក្រដាស៖ «ម៉ែទាន់ឃើញ ហើយហាមដាច់ខាតមិនឱ្យធ្វើបុណ្យឱ្យនាងទេ។ ខ្ញុំលាក់ក្រដាសឆេះនេះទុក ហើយយកកូនសោប្រអប់ក្រហមរបស់ម៉ែមកខ្ចប់ជាមួយ ដើម្បីកុំឱ្យខ្លួនឯងភ្លេចកំហុសនេះអស់មួយជីវិត។ សូមនាងអភ័យទោសឱ្យខ្ញុំផង។»",
  },
];

/** Yay Mey's burnt 1920 plea to the Neak Ta, kept folded inside her diary in the red box. */
export const SHRINE_OFFERING_SLIP_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Yay Mey’s Plea to the Neak Ta · 1920",
    paper: "plea",
    titleKm: "ក្រដាសអង្វររបស់យាយម៉ីថ្វាយអ្នកតា · ១៩២០",
    khmer: "សូមមេត្តាទទួលយកនាងជំនួសកញ្ញាកូនស្រីខ្ញុំផង…",
    text:
      "Folded inside Yay Mey’s diary, burnt halfway up the bottom edge as if she tried to burn it at the shrine and lost her nerve:\n\n" +
      "“Guardian of the land — I have already paid with my husband’s life for this debt. Please have mercy and spare my daughter Kanha, who is carrying her second child. Take this girl wearing Kanha’s white silk dress in her place. She does not know what is happening — I told her to answer to Kanha’s name before your shrine tonight.”\n\n" +
      "Scrawled desperately along the torn bottom edge in black charcoal:\n" +
      "“He refused her. She is not our blood. She realized what I had done and ran back toward the house in the dark…”",
    textKm:
      "បត់លាក់ទុកក្នុងសៀវភៅកំណត់ហេតុយាយម៉ី ឆេះខ្លោចមួយចំហៀងខាងក្រោម ដូចជាគាត់ព្យាយាមដុតវានៅមុខខ្ទមអ្នកតា តែភ័យញ័រដៃរហូតពន្លត់ទុកវិញ៖\n\n" +
      "«លោកតាម្ចាស់ទឹកម្ចាស់ដីអើយ — ខ្ញុំបានបាត់បង់ប្ដីខ្ញុំដើម្បីសងបំណុលនេះម្ដងហើយ។ សូមលោកតាមេត្តាទុកជីវិតឱ្យកញ្ញាកូនស្រីខ្ញុំដែលកំពុងមានផ្ទៃពោះកូនទីពីរផងចុះ។ សូមទទួលយកក្មេងស្រីដែលស្លៀករ៉ូបសូត្រសរបស់កញ្ញានេះជំនួសកូនខ្ញុំទៅ។ នាងអត់ដឹងរឿងអីទេ — ខ្ញុំបានប្រាប់នាងឱ្យឆ្លើយឈ្មោះកញ្ញានៅមុខខ្ទមលោកតាយប់នេះហើយ។»\n\n" +
      "នៅគែមក្រដាសរហែកខាងក្រោម មានសរសេរដោយធ្យូងខ្មៅទាំងប្រញាប់៖\n" +
      "«គាត់មិនព្រមទទួលនាងទេ។ នាងមិនមែនឈាមជ័រគ្រួសារយើងឡើយ។ នាងដឹងខ្លួន ហើយភ័យរត់ត្រឡប់ទៅផ្ទះវិញក្នុងទីងងឹតបាត់ហើយ…»",
  },
];

/** Yay Mey's diary, 1920–1931, in her red box: eleven years of regret over the servant girl. She never writes the name. */
export const HOUSEHOLD_TALLY_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Yay Mey’s Diary · 13 August 1920",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · ១៣ សីហា ១៩២០",
    khmer: "ម៉ោង ០១:១២ ទឹកអណ្ដូងស្ងាត់ឈឹងទៅវិញ។",
    text:
      "They pulled her body up from the brick well at first light. Last night, I heard the splash and the thrashing from my upstairs window, and I stood frozen without moving a step. At 01:12 the water went completely quiet, and still I did not go down.\n\n" +
      "This morning I told the other servants — and little Sora — that she had packed up and gone home to her own village. Even when Kanha looked at me with red eyes and asked where her helper had gone, I lied straight to my own daughter’s face.",
    textKm:
      "ព្រលឹមឡើង គេទើបនាំគ្នាស្រង់សពនាងចេញពីអណ្ដូងឥដ្ឋ។ យប់មិញ ខ្ញុំឈរនៅមាត់បង្អួចជាន់លើ ឮសំឡេងទឹកបែក និងសំឡេងប្រវេប្រវ៉ាច្បាស់នឹងត្រចៀក តែជើងខ្ញុំរឹងស្ដូក មិនហ៊ានចុះទៅជួយសោះ។ ដល់ម៉ោង ០១:១២ ទឹកអណ្ដូងក៏ស្ងាត់ឈឹងទៅវិញ ហើយខ្ញុំនៅតែមិនហ៊ានចុះទៅមើលដដែល។\n\n" +
      "ព្រឹកនេះ ខ្ញុំកុហកអ្នកបម្រើឯទៀត និងចៅសូរ៉ាថា នាងរៀបអីវ៉ាន់ត្រឡប់ទៅស្រុកកំណើតវិញបាត់ហើយ។ សូម្បីតែពេលកញ្ញាសួររកនាងទាំងភ្នែកក្រហម ក៏ខ្ញុំកុហកទាំងកូនស្រីបង្កើតខ្លួនឯងដែរ។",
  },
  {
    title: "Yay Mey’s Diary · September 1920",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · ខែកញ្ញា ១៩២០",
    khmer: "យប់ណាក៏ខ្ញុំឮសំឡេងទឹកអណ្ដូងដែរ។",
    text:
      "Kanha is gone anyway. Not even a month later, the water took my daughter too. The spirit never wanted the poor girl — it saw right through my trick. I gave away someone else’s child who had trusted our roof, and it bought us nothing at all.\n\n" +
      "Every night now, when the rain stops and the yard goes still, I lie awake listening to water dripping from the well.",
    textKm:
      "ទីបំផុត កញ្ញាក៏នៅតែទៅចោលខ្ញុំដដែល។ មិនទាន់បានមួយខែស្រួលបួលផង ទឹកក៏យកជីវិតកូនស្រីខ្ញុំទៅទៀត។ ម្ចាស់ទឹកម្ចាស់ដីមិនដែលចង់បានក្មេងស្រីកម្សត់នោះទេ — គេដឹងល្បិចខ្ញុំតាំងពីដំបូង។ ខ្ញុំយកកូនអ្នកដទៃដែលរស់ក្រោមដំបូលផ្ទះយើងទៅដូរជីវិត តែចុងក្រោយវាអត់បានជួយអ្វីសោះ មានតែបន្សល់ទុកបាបកម្ម។\n\n" +
      "ឥឡូវ យប់ណាក៏ដោយ ឱ្យតែភ្លៀងរាំងស្ងាត់ ខ្ញុំដេកមិនលក់ទេ ចេះតែឮសំឡេងទឹកស្រក់ពីមាត់អណ្ដូងមិនឈប់។",
  },
  {
    title: "Yay Mey’s Diary · 12 August 1921",
    paper: "diary",
    art: "hairpin",
    titleKm: "កំណត់ហេតុយាយម៉ី · ១២ សីហា ១៩២១",
    khmer: "ធូបមួយសរសៃនៅមាត់អណ្ដូង ពេលគ្មានមនុស្សឃើញ។",
    text:
      "One full year. Tonight I slipped out to the brick well when nobody was watching and lit a single stick of incense for her. That is all the courage I have left.\n\n" +
      "I could not bring myself to burn her belongings. Her old silver hairpin is still pinned to the collar of that white silk dress I could never wash clean, left hanging on the wooden stand up in the attic. Her carved wooden comb is tucked inside the camphor chest right beside it.",
    textKm:
      "គម្រប់មួយឆ្នាំហើយ។ យប់នេះ ខ្ញុំលួចចុះទៅមាត់អណ្ដូងឥដ្ឋពេលគ្មានអ្នកណាឃើញ រួចអុជធូបតែ ១ សរសៃឧទ្ទិសឱ្យនាង។ ខ្ញុំមានចិត្តហ៊ានធ្វើត្រឹមតែប៉ុណ្ណឹងឯង។\n\n" +
      "ខ្ញុំមិនដាច់ចិត្តដុតរបស់របរនាងចោលទេ។ ស្នៀតសក់ប្រាក់ចាស់របស់នាង នៅខ្ទាស់ជាប់កអាវរ៉ូបសូត្រសដែលខ្ញុំបោកលាងស្នាមអត់ជ្រះ ព្យួរទុកលើជើងទម្រព្យួរអាវចាស់នៅលើពិដាន។ ចំណែកស្និតឈើឆ្លាក់របស់នាង ខ្ញុំទុកក្នុងហិបឈើការបូនៅក្បែរនោះ។",
  },
  {
    title: "Yay Mey’s Diary · 1931",
    paper: "diary",
    titleKm: "កំណត់ហេតុយាយម៉ី · ឆ្នាំ ១៩៣១",
    khmer: "យាយនៅតែខ្សឹបហៅឈ្មោះនាងរៀងរាល់យប់។",
    text:
      "Eleven years have passed. I scratched her name out of every household book and forbade anyone in this house from speaking it aloud — yet every single night before I close my eyes, I still whisper her name to myself in the dark so I never let it disappear completely.\n\n" +
      "I still remember how little Sora used to hold her hand on the walk to the village market, and how patiently she braided Sora’s hair on the porch. If Sora ever opens this box and reads these pages, please forgive your grandmother. I was a coward, and I never found the strength to tell you the truth.",
    textKm:
      "ដប់មួយឆ្នាំកន្លងផុតទៅហើយ។ ខ្ញុំបានកោសលុបឈ្មោះនាងចេញពីសៀវភៅកត់ត្រាក្នុងផ្ទះអស់រលីង ហើយហាមគ្រប់គ្នាមិនឱ្យរំឭកឈ្មោះនាងទៀតទេ — ប៉ុន្តែរៀងរាល់យប់មុនបិទភ្នែកដេក ខ្ញុំនៅតែខ្សឹបហៅឈ្មោះនាងតិចៗតែម្នាក់ឯងក្នុងទីងងឹត ព្រោះខ្លាចថ្ងៃណាមួយខ្ញុំភ្លេចនាងបាត់អស់ពីចិត្ត។\n\n" +
      "យាយនៅចាំច្បាស់ណាស់ កាលពីតូច ចៅសូរ៉ាតែងកាន់ដៃនាងដើរទៅផ្សារភូមិ ហើយនាងតែងអង្គុយសិតសក់ក្រងឱ្យចៅនៅរានហាលមុខផ្ទះ។ បើថ្ងៃណាមួយចៅសូរ៉ាបើកប្រអប់នេះ ហើយអានឃើញទំព័រទាំងអស់នេះ សូមចៅអភ័យទោសឱ្យយាយផងណា។ យាយកំសាកពេក មិនដែលហ៊ាននិយាយការពិតប្រាប់ចៅសោះ។",
  },
];

/** Readable bilingual page for the torn right half of Kanha's betel drawing found in the Servants' Hut. */
export const TORN_DRAWING_DOC: readonly ChanthouDocumentPage[] = [
  {
    title: "Torn Half of Mother’s Drawing",
    paper: "drawing",
    titleKm: "ក្រដាសគំនូរម៉ាក់មួយចំហៀងដែលហែក",
    text: "The torn right half of a betel tray, drawn neatly in pencil: three areca nuts on the right, and three incense sticks at the front.",
    textKm:
      "ក្រដាសគំនូរពានម្លូស្លាមួយចំហៀងខាងស្ដាំ គូរដោយខ្មៅដៃយ៉ាងស្អាត៖ ផ្លែស្លា ៣ ផ្លែដាក់ខាងស្ដាំ និងធូប ៣ សរសៃដាក់ខាងមុខ។",
  },
  {
    title: "Torn Half of Mother’s Drawing · Servants’ Hut",
    paper: "sketchbook",
    titleKm: "ក្រដាសគំនូរម៉ាក់មួយចំហៀង · ខ្ទមអ្នកបម្រើ",
    khmer: "ខាងស្ដាំ — ផ្លែស្លា · ខាងមុខ — ធូប",
    text:
      "Found tucked inside the wooden crate in the servants’ hut — it matches the torn edge of Mother’s drawing beside the upstairs altar:\n\n" +
      "• Right of tray — Areca nuts (3 nuts)\n" +
      "• Front of tray — Incense (3 sticks)\n\n" +
      "On the torn corner, someone else practiced drawing folded betel leaves in light, smaller pencil strokes, signing one faint letter beside it: ច. Whoever lived in this hut must have sat beside Mother and helped her prepare the family offering tray.",
    textKm:
      "រកឃើញនៅលើប្រអប់ឈើក្នុងខ្ទមអ្នកបម្រើ — ស្នាមហែករបស់វាផ្គុំត្រូវគ្នាបេះបិទនឹងក្រដាសគំនូររបស់ម៉ាក់នៅជាន់លើ៖\n\n" +
      "• ខាងស្ដាំពាន — ផ្លែស្លា (៣ ផ្លែ)\n" +
      "• ខាងមុខពាន — ធូប (៣ សរសៃ)\n\n" +
      "នៅជ្រុងក្រដាសដែលហែក មានស្នាមខ្មៅដៃស្រាលៗគូរដោយដៃតូចជាងម៉ាក់៖ ជាគំនូរហាត់បត់ស្លឹកម្លូតាមម៉ាក់ រួចមានសរសេរអក្សររលុបៗតែមួយតួគត់ថា «ច»។ មើលទៅ អ្នកដែលធ្លាប់នៅក្នុងខ្ទមនេះ ប្រហែលជាធ្លាប់អង្គុយជួយម៉ាក់រៀបពានម្លូស្លាសែនដូនតាជាប្រចាំ។",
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
