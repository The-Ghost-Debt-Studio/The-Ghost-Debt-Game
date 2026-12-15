/** Episode 1 Script, A2-03–05. Sok's hidden wall journal in easy-to-understand English & Khmer. */
export const JOURNAL_A = [
  {
    title: "To Whoever Keeps My Vigil",
    titleKm: "ជូនអ្នកដែលនៅចាំយាមសពរបស់ខ្ញុំ",
    text: "In the famine year of 1910, my grandfather Chea walked into the deep forest shrine carrying our family’s silver betel box. The village was starving, and his children were dying. He came home with the box filled with forest earth — and a blood promise to the guardian spirit (Neak Ta).",
    textKm:
      "នៅឆ្នាំទុរ្ភិក្ស ១៩១០ ជីតា «ជា» របស់ខ្ញុំបានកាន់ប្រអប់ស្លាប្រាក់របស់គ្រួសារ ដើរចូលទៅខ្ទមអ្នកតាក្នុងព្រៃជ្រៅ។ ពេលនោះភូមិទាំងមូលកំពុងអត់ឃ្លាន ហើយកូនៗរបស់គាត់ជិតស្លាប់អស់។ គាត់ត្រឡប់មកផ្ទះវិញ ជាមួយដីព្រៃពេញប្រអប់ និងពាក្យសន្យាដូរជីវិតជាមួយអ្នកតា។",
  },
  {
    title: "The Four Payments",
    titleKm: "ជីវិតទាំងបួនដែលត្រូវសង",
    text: "We were saved. Our family received land, rice, and this house. In return, the guardian comes to claim one life from each generation — four lives in total.\n\nFirst Grandfather Chea, within days (1910). Next my father Chhun, the following year (1911). Then my sister Kanha — your mother — drowned in 1920 while I held her hand and could not pull her free. Three have been paid. One name remains.",
    textKm:
      "គ្រួសារយើងត្រូវបានសង្គ្រោះ ទទួលបានដីធ្លី ស្រូវអង្ករ និងផ្ទះនេះ។ ជាថ្នូរ អ្នកតានឹងមកយកជីវិតមនុស្សម្នាក់ក្នុងមួយជំនាន់ — សរុបបួនជីវិត។\n\nទីមួយគឺជីតាជា តែប៉ុន្មានថ្ងៃក្រោយមក (១៩១០)។ ទីពីរគឺឪពុកឈុន នៅឆ្នាំបន្ទាប់ (១៩១១)។ ទីបីគឺប្អូនស្រីកញ្ញា — ម្ដាយរបស់ក្មួយ — លង់ទឹកនៅឆ្នាំ ១៩២០ ទាំងខ្ញុំកាន់ដៃគាត់ជាប់តែជួយមិនបាន។ សងអស់បីនាក់ហើយ នៅសល់តែឈ្មោះចុងក្រោយមួយទៀត។",
  },
  {
    title: "Five Seals Along the River",
    titleKm: "ត្រាទាំងប្រាំតាមដងទន្លេ",
    text: "The elders, the monks, and the old palm-leaf manuscripts all say the same thing: the pact is bound by five seals placed along the river. If the fourth named heir breaks all five seals before the seventh night ends, the ghost debt can finally be ended.\n\nListen to my gramophone recording here in the study. I locked the clear playback behind a 4-digit cipher (I · II · III · IV) — I chalked all four signs across the walls of this study so no stranger would guess it. Shine your lamp around the room, read marks I to IV, and enter the code on the gramophone.",
    textKm:
      "ចាស់ទុំ ព្រះសង្ឃ និងសាស្ត្រាស្លឹករឹតចាស់ៗ សុទ្ធតែប្រាប់ដូចគ្នាថា កិច្ចសន្យានេះត្រូវបានចងភ្ជាប់ដោយត្រាចំនួនប្រាំតាមដងទន្លេ។ បើអ្នកដែលមានឈ្មោះទីបួនអាចបំបែកត្រាទាំងប្រាំមុនផុតយប់ទីប្រាំពីរ បំណុលខ្មោចនេះនឹងត្រូវបញ្ចប់ជាស្ថាពរ។\n\nស្ដាប់ថាសម៉ាស៊ីនចាក់សំឡេងរបស់ពូនៅក្នុងបន្ទប់នេះចុះ។ ពូបានចាក់សោសំឡេងច្បាស់ដោយលេខសម្ងាត់ ៤ ខ្ទង់ (I · II · III · IV) — ពូបានគូសសញ្ញាទាំងបួនដោយដីសនៅលើជញ្ជាំងបន្ទប់នេះ។ បំភ្លឺចង្កៀងមើលជុំវិញជញ្ជាំង អានសញ្ញាពី I ដល់ IV ហើយបញ្ចូលលេខសម្ងាត់នៅលើម៉ាស៊ីនចាក់ថាស។",
  },
] as const;

/** English subtitles; each paragraph follows the duration of its Khmer voice recording. */
export const SOK_RECORDING = [
  "If this is playing, then I am dead, and you are the one keeping my vigil. Listen to me.",
  "In 1910 my grandfather, Chea, made a bargain with the guardian of the land. Our lives, and a fortune, for a price: one of us from each generation. Four lives. Three have been paid. My father. My sister.",
  "On the seventh night after my death, it will come to collect what is owed. Break the seals before then. There are five. The first is in my chest. Its key I gave to the water jars below the house. The key to my desk is where the ancestors keep watch.",
  "I tried to begin. If you are hearing this, I failed. Forgive me. Forgive me for all of it.",
] as const;

export const GOVERNOR = { min: 60, max: 90, correct: 78, initial: 64, holdSeconds: 1.8 } as const;

/** Uncle Sok's 4-digit gramophone cipher code, chalked as marks I–IV on his study walls. */
export const GRAMOPHONE_PASSWORD = "4715" as const;

export interface SokWallClueSpec {
  readonly index: 1 | 2 | 3 | 4;
  readonly roman: "I" | "II" | "III" | "IV";
  readonly digit: string;
  readonly motif: "lives" | "nights" | "heir" | "seals";
  readonly caption: string;
  readonly position: readonly [number, number, number];
  readonly yaw: number;
  readonly flag: string;
}

/** Four hand-drawn chalk symbols placed cleanly on unobstructed walls of Uncle Sok's study. */
export const SOK_WALL_CLUES: readonly SokWallClueSpec[] = [
  {
    index: 1,
    roman: "I",
    digit: "4",
    motif: "lives",
    caption: "FOUR LIVES",
    // East wall beside Sok's door & north of the pillar (facing +X into the room)
    position: [0.77, 3.98, -26.75],
    yaw: -Math.PI / 2,
    flag: "ep1.gramophone.wallClue.1",
  },
  {
    index: 2,
    roman: "II",
    digit: "7",
    motif: "nights",
    caption: "SEVENTH NIGHT",
    // North wall beside the gramophone, left of the bedroom doorway (facing +Z into the room)
    position: [3.15, 3.98, -27.32],
    yaw: Math.PI,
    flag: "ep1.gramophone.wallClue.2",
  },
  {
    index: 3,
    roman: "III",
    digit: "1",
    motif: "heir",
    caption: "ONE HEIR LEFT",
    // North wall right of the bedroom doorway (facing +Z into the room)
    position: [6.45, 3.98, -27.32],
    yaw: Math.PI,
    flag: "ep1.gramophone.wallClue.3",
  },
  {
    index: 4,
    roman: "IV",
    digit: "5",
    motif: "seals",
    caption: "FIVE SEALS",
    // West wall south of the barred study window (facing -X into the room)
    position: [7.88, 3.98, -24.15],
    yaw: Math.PI / 2,
    flag: "ep1.gramophone.wallClue.4",
  },
] as const;

export function checkGramophonePassword(input: string): {
  solved: boolean;
  matchedCount: number;
} {
  const clean = input.replace(/\D/g, "").slice(0, GRAMOPHONE_PASSWORD.length);
  let matchedCount = 0;
  for (let i = 0; i < GRAMOPHONE_PASSWORD.length; i++) {
    if (clean[i] === GRAMOPHONE_PASSWORD[i]) matchedCount++;
  }
  return {
    solved:
      clean.length === GRAMOPHONE_PASSWORD.length && matchedCount === GRAMOPHONE_PASSWORD.length,
    matchedCount,
  };
}

/** Legacy calibration constants preserved for compatibility. */
export const GRAMOPHONE_CODE = {
  winds: 4,
  rpm: 78,
  groove: 2,
  maxWinds: 6,
  rpmStops: [64, 70, 78, 84, 90] as readonly number[],
  grooves: [1, 2, 3] as readonly number[],
} as const;
