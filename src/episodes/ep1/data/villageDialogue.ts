/**
 * Episode 1 Village dialogue catalog (Acts I–III, puzzles, Krasue, Sok's gramophone, Dawn).
 * Auto-synced with mastered Khmer voice durations and per-sentence subtitle cues via
 * tools/audio/sync-village-dialogue.mjs from art-source/audio/ep1/village-km.json.
 */

export type VillageSpeaker =
  "Sora" | "Driver" | "Yay Mey · Phone" | "Vuthy · Phone" | "Vuthy" | "Sok" | "Presence";

export type VillageVoiceWave = "arrival" | "act1" | "act2" | "act3" | "dawn";
export type VillageAcoustic = "close" | "outdoor" | "phone" | "gramophone" | "whisper";

export interface VillageChunk {
  readonly en: string;
  readonly km: string;
  /** Exact start time (seconds from audio start) when this sentence begins. */
  readonly at: number;
}

export interface VillageLine {
  readonly id: string;
  readonly asset: string;
  readonly speaker: VillageSpeaker;
  readonly wave: VillageVoiceWave;
  readonly acoustic: VillageAcoustic;
  /** Natural conversational English subtitle. */
  readonly text: string;
  /** Natural conversational Khmer subtitle matching the spoken voice take. */
  readonly km: string;
  /** Mastered audio clip duration in seconds. */
  readonly clip: number;
  /** Total on-screen duration in seconds (>= clip, comfortable reading pace). */
  readonly seconds: number;
  /** Per-sentence timestamps synced to the mastered voice waveform. */
  readonly chunks: readonly VillageChunk[];
}

/** Localizes Episode 1 Village speaker labels for English and Khmer subtitle modes. */
export function villageSpeakerName(speaker: VillageSpeaker, lang: string): string {
  if (lang !== "km") return speaker;
  switch (speaker) {
    case "Sora":
      return "សូរ៉ា";
    case "Driver":
      return "អ្នកបើកតាក់ស៊ី";
    case "Yay Mey · Phone":
      return "យាយម៉ី · ទូរស័ព្ទ";
    case "Vuthy · Phone":
      return "វុទ្ធី · ទូរស័ព្ទ";
    case "Vuthy":
      return "វុទ្ធី";
    case "Sok":
      return "ពូសុខ";
    case "Presence":
      return "សំឡេងខ្សឹប";
  }
}

/** Recorded Khmer voice URLs (Opus first, AAC fallback for Safari/iOS). */
export function villageVoiceUrls(asset: string): string[] {
  const base = `assets/ep1/audio/${asset}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

export const VILLAGE_DIALOGUE = {
  "E1-V01-SHOP": {
    id: "E1-V01-SHOP",
    asset: "vo_village_km_E1-V01-SHOP",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Wait… did someone just pull that gate shut?",
    km: "អេ… មិញដូចមានគេទាញទ្វារដែកបិទ?",
    clip: 1.78,
    seconds: 3.69,
    chunks: [
      {
        en: "Wait… did someone just pull that gate shut?",
        km: "អេ… មិញដូចមានគេទាញទ្វារដែកបិទ?",
        at: 0,
      },
    ],
  },
  "E1-V02-NOODLE": {
    id: "E1-V02-NOODLE",
    asset: "vo_village_km_E1-V02-NOODLE",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Someone circled the seventh night in red on this calendar…",
    km: "លើប្រតិទិននេះ មានគេគូសវង់ពណ៌ក្រហមត្រង់ថ្ងៃទីប្រាំពីរ…",
    clip: 3.37,
    seconds: 4.47,
    chunks: [
      {
        en: "Someone circled the seventh night in red on this calendar…",
        km: "លើប្រតិទិននេះ មានគេគូសវង់ពណ៌ក្រហមត្រង់ថ្ងៃទីប្រាំពីរ…",
        at: 0,
      },
    ],
  },
  "E1-V03-BARBER-1": {
    id: "E1-V03-BARBER-1",
    asset: "vo_village_km_E1-V03-BARBER-1",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Hold on… someone knocked from inside. Four times.",
    km: "ឈប់សិន… ដូចមានគេគោះពីខាងក្នុង… បួនដង។",
    clip: 2.16,
    seconds: 3.69,
    chunks: [
      {
        en: "Hold on… someone knocked from inside. Four times.",
        km: "ឈប់សិន… ដូចមានគេគោះពីខាងក្នុង… បួនដង។",
        at: 0,
      },
    ],
  },
  "E1-V03-BARBER-2": {
    id: "E1-V03-BARBER-2",
    asset: "vo_village_km_E1-V03-BARBER-2",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Four slow knocks again… right behind the shutter.",
    km: "បួនដងទៀតហើយ… នៅខាងក្រោយទ្វារហ្នឹង។",
    clip: 1.85,
    seconds: 3.69,
    chunks: [
      {
        en: "Four slow knocks again… right behind the shutter.",
        km: "បួនដងទៀតហើយ… នៅខាងក្រោយទ្វារហ្នឹង។",
        at: 0,
      },
    ],
  },
  "E1-V04-MOTO": {
    id: "E1-V04-MOTO",
    asset: "vo_village_km_E1-V04-MOTO",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Uncle Sok's account—Lot two. Calendar, knocks, lot… And a note: the vigil starts an hour past midnight.",
    km: "បញ្ជីប្រេងពូសុខ ឡូត៍លេខពីរ។ ប្រតិទិន សំឡេងគោះ ឡូត៍… ហើយសរសេរថា យាមសពចាប់ផ្ដើមម៉ោងមួយយប់។",
    clip: 6.15,
    seconds: 7.22,
    chunks: [
      {
        en: "Uncle Sok's account—Lot two. Calendar, knocks, lot…",
        km: "បញ្ជីប្រេងពូសុខ ឡូត៍លេខពីរ។ ប្រតិទិន សំឡេងគោះ ឡូត៍…",
        at: 0,
      },
      {
        en: "And a note: the vigil starts an hour past midnight.",
        km: "ហើយសរសេរថា យាមសពចាប់ផ្ដើមម៉ោងមួយយប់។",
        at: 4.09,
      },
    ],
  },
  "E1-V05-CROWBAR": {
    id: "E1-V05-CROWBAR",
    asset: "vo_village_km_E1-V05-CROWBAR",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "An old iron bar… heavy enough to pry loose boards.",
    km: "ដែកគាស់ចាស់មួយ… ល្មមគាស់ក្ដាររបងបានហើយ។",
    clip: 2.37,
    seconds: 4.47,
    chunks: [
      {
        en: "An old iron bar… heavy enough to pry loose boards.",
        km: "ដែកគាស់ចាស់មួយ… ល្មមគាស់ក្ដាររបងបានហើយ។",
        at: 0,
      },
    ],
  },
  "E1-V06-FENCE-LOCKED": {
    id: "E1-V06-FENCE-LOCKED",
    asset: "vo_village_km_E1-V06-FENCE-LOCKED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Loose boards tied with red cord… I'd need an iron bar. Though breaking a ward feels wrong.",
    km: "ក្ដាររបងធូរ តែគេចងខ្សែក្រហមទុក… ទាល់តែមានដែកគាស់។ តែផ្ដាច់ខ្សែហ្នឹង ដូចមិនសូវស្រួលចិត្តសោះ។",
    clip: 5.2,
    seconds: 7.22,
    chunks: [
      {
        en: "Loose boards tied with red cord… I'd need an iron bar.",
        km: "ក្ដាររបងធូរ តែគេចងខ្សែក្រហមទុក… ទាល់តែមានដែកគាស់។",
        at: 0,
      },
      {
        en: "Though breaking a ward feels wrong.",
        km: "តែផ្ដាច់ខ្សែហ្នឹង ដូចមិនសូវស្រួលចិត្តសោះ។",
        at: 3.25,
      },
    ],
  },
  "E1-V07-FENCE-SNAP": {
    id: "E1-V07-FENCE-SNAP",
    asset: "vo_village_km_E1-V07-FENCE-SNAP",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The red cord snapped… the whole yard just went cold.",
    km: "ខ្សែក្រហមដាច់បាត់ហើយ… ទីធ្លាទាំងមូលស្រាប់តែត្រជាក់ស្រេប។",
    clip: 3.31,
    seconds: 4.47,
    chunks: [
      {
        en: "The red cord snapped… the whole yard just went cold.",
        km: "ខ្សែក្រហមដាច់បាត់ហើយ… ទីធ្លាទាំងមូលស្រាប់តែត្រជាក់ស្រេប។",
        at: 0,
      },
    ],
  },
  "E1-V08-GATE-OPEN": {
    id: "E1-V08-GATE-OPEN",
    asset: "vo_village_km_E1-V08-GATE-OPEN",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It's open… the house is just ahead.",
    km: "បើកបានហើយ… ផ្ទះនៅខាងមុខនេះឯង។",
    clip: 1.84,
    seconds: 3.3,
    chunks: [
      { en: "It's open… the house is just ahead.", km: "បើកបានហើយ… ផ្ទះនៅខាងមុខនេះឯង។", at: 0 },
    ],
  },
  "E1-A1-03-1": {
    id: "E1-A1-03-1",
    asset: "vo_village_km_E1-A1-03-1",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "Sora… thank goodness you made it. Vuthy took me to our relatives' house to rest. You're alone there tonight.",
    km: "សូរ៉ាចៅ… មកដល់ហើយអ្ហេចៅ។ វុទ្ធីនាំយាយមកសម្រាកផ្ទះបងប្អូនសិន យប់នេះចៅនៅតែម្នាក់ឯងហើយ។",
    clip: 9.23,
    seconds: 9.53,
    chunks: [
      { en: "Sora… thank goodness you made it.", km: "សូរ៉ាចៅ… មកដល់ហើយអ្ហេចៅ។", at: 0 },
      {
        en: "Vuthy took me to our relatives' house to rest. You're alone there tonight.",
        km: "វុទ្ធីនាំយាយមកសម្រាកផ្ទះបងប្អូនសិន យប់នេះចៅនៅតែម្នាក់ឯងហើយ។",
        at: 3.3,
      },
    ],
  },
  "E1-A1-03-2": {
    id: "E1-A1-03-2",
    asset: "vo_village_km_E1-A1-03-2",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "You didn't come for your mother's memorial… three years, Sora.",
    km: "បុណ្យម៉ាក់ចៅក៏ចៅអត់មកដែរ… បីឆ្នាំហើយណា សូរ៉ា។",
    clip: 5.77,
    seconds: 6.07,
    chunks: [
      {
        en: "You didn't come for your mother's memorial… three years, Sora.",
        km: "បុណ្យម៉ាក់ចៅក៏ចៅអត់មកដែរ… បីឆ្នាំហើយណា សូរ៉ា។",
        at: 0,
      },
    ],
  },
  "E1-A1-03-3": {
    id: "E1-A1-03-3",
    asset: "vo_village_km_E1-A1-03-3",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "I know, Yay… I'm here now.",
    km: "ចាសយាយ… ចៅដឹងហើយ។ ឥឡូវចៅមកដល់ហើយតើ។",
    clip: 3.05,
    seconds: 3.35,
    chunks: [
      { en: "I know, Yay… I'm here now.", km: "ចាសយាយ… ចៅដឹងហើយ។ ឥឡូវចៅមកដល់ហើយតើ។", at: 0 },
    ],
  },
  "E1-A1-04-1": {
    id: "E1-A1-04-1",
    asset: "vo_village_km_E1-A1-04-1",
    speaker: "Vuthy · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "Hey Sora… it's been a long time.",
    km: "សូរ៉ា… ខានជួបគ្នាយូរហើយណា។",
    clip: 1.61,
    seconds: 3.3,
    chunks: [{ en: "Hey Sora… it's been a long time.", km: "សូរ៉ា… ខានជួបគ្នាយូរហើយណា។", at: 0 }],
  },
  "E1-A1-04-2": {
    id: "E1-A1-04-2",
    asset: "vo_village_km_E1-A1-04-2",
    speaker: "Vuthy · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "Grandma hasn't slept in two days. All this incense and thread… it's just what the elders need, I guess.",
    km: "យាយអត់បានគេងពីរថ្ងៃហើយ។ រឿងធូប រឿងអំបោះអីហ្នឹង… តាមទម្លាប់ចាស់ៗទៅចុះ។",
    clip: 4.39,
    seconds: 8,
    chunks: [
      { en: "Grandma hasn't slept in two days.", km: "យាយអត់បានគេងពីរថ្ងៃហើយ។", at: 0 },
      {
        en: "All this incense and thread… it's just what the elders need, I guess.",
        km: "រឿងធូប រឿងអំបោះអីហ្នឹង… តាមទម្លាប់ចាស់ៗទៅចុះ។",
        at: 1.86,
      },
    ],
  },
  "E1-A1-04-3": {
    id: "E1-A1-04-3",
    asset: "vo_village_km_E1-A1-04-3",
    speaker: "Vuthy · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "I brought her here before you got in. I'll be back at dawn before work. Don't let her scare you with old stories.",
    km: "បងនាំយាយមកទីនេះមុនអូនមកដល់។ ព្រឹកឡើងបងទៅវិញមុនចូលធ្វើការ។ កុំភ័យតាមរឿងយាយនិយាយអី។",
    clip: 5.87,
    seconds: 9.57,
    chunks: [
      {
        en: "I brought her here before you got in. I'll be back at dawn before work.",
        km: "បងនាំយាយមកទីនេះមុនអូនមកដល់។ ព្រឹកឡើងបងទៅវិញមុនចូលធ្វើការ។",
        at: 0,
      },
      { en: "Don't let her scare you with old stories.", km: "កុំភ័យតាមរឿងយាយនិយាយអី។", at: 4.33 },
    ],
  },
  "E1-A1-05-1": {
    id: "E1-A1-05-1",
    asset: "vo_village_km_E1-A1-05-1",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "I left three blessed matches by the upstairs altar—save them for when you truly need them. Tonight you keep his watch. Remember three things.",
    km: "យាយទុកឈើគូសប្រសិទ្ធីបីដើមក្បែរអាសនៈខាងលើ ទុកប្រើពេលចាំបាច់ណា។ យប់នេះចៅយាមសពពូ ចាំបីយ៉ាងឱ្យច្បាស់។",
    clip: 10.25,
    seconds: 10.55,
    chunks: [
      {
        en: "I left three blessed matches by the upstairs altar—save them for when you truly need them.",
        km: "យាយទុកឈើគូសប្រសិទ្ធីបីដើមក្បែរអាសនៈខាងលើ ទុកប្រើពេលចាំបាច់ណា។",
        at: 0,
      },
      {
        en: "Tonight you keep his watch. Remember three things.",
        km: "យប់នេះចៅយាមសពពូ ចាំបីយ៉ាងឱ្យច្បាស់។",
        at: 6.82,
      },
    ],
  },
  "E1-A1-05-2": {
    id: "E1-A1-05-2",
    asset: "vo_village_km_E1-A1-05-2",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "Keep your lamp lit. Never leave a soul in the dark.",
    km: "ទីមួយ កុំឱ្យចង្កៀងរលត់… ព្រលឹងគេកុំទុកនៅក្នុងទីងងឹត។",
    clip: 5.4,
    seconds: 5.7,
    chunks: [
      {
        en: "Keep your lamp lit. Never leave a soul in the dark.",
        km: "ទីមួយ កុំឱ្យចង្កៀងរលត់… ព្រលឹងគេកុំទុកនៅក្នុងទីងងឹត។",
        at: 0,
      },
    ],
  },
  "E1-A1-05-3": {
    id: "E1-A1-05-3",
    asset: "vo_village_km_E1-A1-05-3",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "Keep the four incense sticks burning, one at each corner.",
    km: "ទីពីរ មើលធូបទាំងបួនជ្រុងកុំឱ្យរលត់ឱ្យសោះ។",
    clip: 4.17,
    seconds: 4.47,
    chunks: [
      {
        en: "Keep the four incense sticks burning, one at each corner.",
        km: "ទីពីរ មើលធូបទាំងបួនជ្រុងកុំឱ្យរលត់ឱ្យសោះ។",
        at: 0,
      },
    ],
  },
  "E1-A1-05-4": {
    id: "E1-A1-05-4",
    asset: "vo_village_km_E1-A1-05-4",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "And the thread around the coffin… don't let it break. No matter what you hear.",
    km: "ហើយអំបោះសីមាជុំវិញក្ដារមឈូស កុំឱ្យដាច់ណាចៅ… ទោះឮសំឡេងអីក៏ដោយ។",
    clip: 5.75,
    seconds: 6.43,
    chunks: [
      {
        en: "And the thread around the coffin… don't let it break. No matter what you hear.",
        km: "ហើយអំបោះសីមាជុំវិញក្ដារមឈូស កុំឱ្យដាច់ណាចៅ… ទោះឮសំឡេងអីក៏ដោយ។",
        at: 0,
      },
    ],
  },
  "E1-A1-06-1": {
    id: "E1-A1-06-1",
    asset: "vo_village_km_E1-A1-06-1",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "One more thing—set the betel tray for the ancestors, like your mother used to. Her drawing is still by the altar.",
    km: "មួយទៀត រៀបថាសស្លាម្លូថ្វាយដូនតាដូចម៉ាក់ចៅធ្លាប់ធ្វើណា។ គំនូរគាត់នៅក្បែរអាសនៈហ្នឹង។",
    clip: 9.13,
    seconds: 9.43,
    chunks: [
      {
        en: "One more thing—set the betel tray for the ancestors, like your mother used to.",
        km: "មួយទៀត រៀបថាសស្លាម្លូថ្វាយដូនតាដូចម៉ាក់ចៅធ្លាប់ធ្វើណា។",
        at: 0,
      },
      { en: "Her drawing is still by the altar.", km: "គំនូរគាត់នៅក្បែរអាសនៈហ្នឹង។", at: 6.56 },
    ],
  },
  "E1-A1-06-2": {
    id: "E1-A1-06-2",
    asset: "vo_village_km_E1-A1-06-2",
    speaker: "Yay Mey · Phone",
    wave: "act1",
    acoustic: "phone",
    text: "I need to rest now. Vuthy will come at dawn. Stay safe and keep the watch, child.",
    km: "យាយសុំសម្រាកសិនហើយចៅ។ ព្រឹកឡើងវុទ្ធីទៅដល់ហើយ… ប្រយ័ត្នខ្លួនផងណាចៅ។",
    clip: 7.49,
    seconds: 7.79,
    chunks: [
      {
        en: "I need to rest now. Vuthy will come at dawn. Stay safe and keep the watch, child.",
        km: "យាយសុំសម្រាកសិនហើយចៅ។ ព្រឹកឡើងវុទ្ធីទៅដល់ហើយ… ប្រយ័ត្នខ្លួនផងណាចៅ។",
        at: 0,
      },
    ],
  },
  "E1-A1-09-1": {
    id: "E1-A1-09-1",
    asset: "vo_village_km_E1-A1-09-1",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "That doesn't match Mom's drawing… let me check again.",
    km: "ដូចអត់ត្រូវតាមគំនូរម៉ាក់ទេ… សុំមើលម្ដងទៀតសិន។",
    clip: 2.54,
    seconds: 4.08,
    chunks: [
      {
        en: "That doesn't match Mom's drawing… let me check again.",
        km: "ដូចអត់ត្រូវតាមគំនូរម៉ាក់ទេ… សុំមើលម្ដងទៀតសិន។",
        at: 0,
      },
    ],
  },
  "E1-A1-09-2": {
    id: "E1-A1-09-2",
    asset: "vo_village_km_E1-A1-09-2",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "There… just like Mom drew it.",
    km: "បានហើយ… ត្រូវដូចម៉ាក់គូរទុកអ៊ីចឹង។",
    clip: 1.87,
    seconds: 2.9,
    chunks: [
      { en: "There… just like Mom drew it.", km: "បានហើយ… ត្រូវដូចម៉ាក់គូរទុកអ៊ីចឹង។", at: 0 },
    ],
  },
  "E1-A1-09-3": {
    id: "E1-A1-09-3",
    asset: "vo_village_km_E1-A1-09-3",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "That's the offering done. Better grab Yay's blessed matches by the altar.",
    km: "ថាសរៀបរួចហើយ… យកឈើគូសប្រសិទ្ធីរបស់យាយក្បែរអាសនៈទុកជាប់ខ្លួនសិន។",
    clip: 4.53,
    seconds: 5.26,
    chunks: [
      {
        en: "That's the offering done. Better grab Yay's blessed matches by the altar.",
        km: "ថាសរៀបរួចហើយ… យកឈើគូសប្រសិទ្ធីរបស់យាយក្បែរអាសនៈទុកជាប់ខ្លួនសិន។",
        at: 0,
      },
    ],
  },
  "E1-V09-WELL-WEIGHT": {
    id: "E1-V09-WELL-WEIGHT",
    asset: "vo_village_km_E1-V09-WELL-WEIGHT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "A heavy stone weight… should balance the well pole.",
    km: "ដុំថ្មធ្ងន់មួយ… ល្មមចងធ្វើទម្ងន់ដងអណ្ដូងបានហើយ។",
    clip: 2.78,
    seconds: 4.08,
    chunks: [
      {
        en: "A heavy stone weight… should balance the well pole.",
        km: "ដុំថ្មធ្ងន់មួយ… ល្មមចងធ្វើទម្ងន់ដងអណ្ដូងបានហើយ។",
        at: 0,
      },
    ],
  },
  "E1-V10-WELL-HOOK": {
    id: "E1-V10-WELL-HOOK",
    asset: "vo_village_km_E1-V10-WELL-HOOK",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "An iron hook and rope… just what the well needs.",
    km: "ទំពក់ដែក និងខ្សែពួរ… ត្រូវការសម្រាប់អណ្ដូងល្មម។",
    clip: 2.59,
    seconds: 4.47,
    chunks: [
      {
        en: "An iron hook and rope… just what the well needs.",
        km: "ទំពក់ដែក និងខ្សែពួរ… ត្រូវការសម្រាប់អណ្ដូងល្មម។",
        at: 0,
      },
    ],
  },
  "E1-V11-WELL-DONE": {
    id: "E1-V11-WELL-DONE",
    asset: "vo_village_km_E1-V11-WELL-DONE",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Nothing left in there now… just black water and wet hair.",
    km: "អត់មានអីទៀតទេ… នៅសល់តែទឹកខ្មៅ និងសក់សើម។",
    clip: 2.81,
    seconds: 4.86,
    chunks: [
      {
        en: "Nothing left in there now… just black water and wet hair.",
        km: "អត់មានអីទៀតទេ… នៅសល់តែទឹកខ្មៅ និងសក់សើម។",
        at: 0,
      },
    ],
  },
  "E1-V12-WELL-RIGGED": {
    id: "E1-V12-WELL-RIGGED",
    asset: "vo_village_km_E1-V12-WELL-RIGGED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Stone and hook are tied tight… let's see what's down there.",
    km: "ចងថ្ម និងទំពក់ជាប់ហើយ… សាកទាញមើលមានអីនៅខាងក្រោម។",
    clip: 3.06,
    seconds: 4.86,
    chunks: [
      {
        en: "Stone and hook are tied tight… let's see what's down there.",
        km: "ចងថ្ម និងទំពក់ជាប់ហើយ… សាកទាញមើលមានអីនៅខាងក្រោម។",
        at: 0,
      },
    ],
  },
  "E1-V13-WELL-NEED-WEIGHT": {
    id: "E1-V13-WELL-NEED-WEIGHT",
    asset: "vo_village_km_E1-V13-WELL-NEED-WEIGHT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Hook's on, but it still needs a heavy stone weight. Maybe near the buffalo shed.",
    km: "ចងទំពក់រួចហើយ តែខ្វះដុំថ្មថ្លឹង… សាករកក្បែរក្រោលក្របីមើល។",
    clip: 3.48,
    seconds: 6.43,
    chunks: [
      {
        en: "Hook's on, but it still needs a heavy stone weight. Maybe near the buffalo shed.",
        km: "ចងទំពក់រួចហើយ តែខ្វះដុំថ្មថ្លឹង… សាករកក្បែរក្រោលក្របីមើល។",
        at: 0,
      },
    ],
  },
  "E1-V14-WELL-NEED-HOOK": {
    id: "E1-V14-WELL-NEED-HOOK",
    asset: "vo_village_km_E1-V14-WELL-NEED-HOOK",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The stone's tied, but there's no hook on the line. Might be one in the old hut past the kitchen.",
    km: "ចងថ្មរួចហើយ តែអត់មានទំពក់ចងធុងទេ… ប្រហែលនៅខ្ទមចាស់ក្រោយផ្ទះបាយ។",
    clip: 4.37,
    seconds: 8.39,
    chunks: [
      {
        en: "The stone's tied, but there's no hook on the line. Might be one in the old hut past the kitchen.",
        km: "ចងថ្មរួចហើយ តែអត់មានទំពក់ចងធុងទេ… ប្រហែលនៅខ្ទមចាស់ក្រោយផ្ទះបាយ។",
        at: 0,
      },
    ],
  },
  "E1-V15-WELL-NEED-BOTH": {
    id: "E1-V15-WELL-NEED-BOTH",
    asset: "vo_village_km_E1-V15-WELL-NEED-BOTH",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The well pole's stripped… no stone weight, no hook either. Maybe I can find them by the shed or the old hut.",
    km: "ដងអណ្ដូងបាក់បែកអស់… ខ្វះទាំងដុំថ្មថ្លឹង ខ្វះទាំងទំពក់។ ប្រហែលមាននៅក្រោលក្របី ឬខ្ទមចាស់។",
    clip: 4.96,
    seconds: 9.18,
    chunks: [
      {
        en: "The well pole's stripped… no stone weight, no hook either.",
        km: "ដងអណ្ដូងបាក់បែកអស់… ខ្វះទាំងដុំថ្មថ្លឹង ខ្វះទាំងទំពក់។",
        at: 0,
      },
      {
        en: "Maybe I can find them by the shed or the old hut.",
        km: "ប្រហែលមាននៅក្រោលក្របី ឬខ្ទមចាស់។",
        at: 3.13,
      },
    ],
  },
  "E1-V16-WELL-RISING": {
    id: "E1-V16-WELL-RISING",
    asset: "vo_village_km_E1-V16-WELL-RISING",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It's heavy… something brass clinked inside. One more pull.",
    km: "ធ្ងន់ណាស់… ឮសូរលង្ហិនប៉ះគ្នាក្នុងធុង។ ទាញម្ដងទៀត។",
    clip: 3.38,
    seconds: 4.08,
    chunks: [
      {
        en: "It's heavy… something brass clinked inside. One more pull.",
        km: "ធ្ងន់ណាស់… ឮសូរលង្ហិនប៉ះគ្នាក្នុងធុង។ ទាញម្ដងទៀត។",
        at: 0,
      },
    ],
  },
  "E1-V17-WELL-TUG": {
    id: "E1-V17-WELL-TUG",
    asset: "vo_village_km_E1-V17-WELL-TUG",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Wait—something grabbed the rope! Put out the lamp and stay still!",
    km: "អូយ—មានអីទាញខ្សែពីខាងក្រោម! ពន្លត់ចង្កៀង ហើយនៅឱ្យស្ងៀម!",
    clip: 3.49,
    seconds: 4.86,
    chunks: [
      {
        en: "Wait—something grabbed the rope! Put out the lamp and stay still!",
        km: "អូយ—មានអីទាញខ្សែពីខាងក្រោម! ពន្លត់ចង្កៀង ហើយនៅឱ្យស្ងៀម!",
        at: 0,
      },
    ],
  },
  "E1-V18-WELL-YANKED": {
    id: "E1-V18-WELL-YANKED",
    asset: "vo_village_km_E1-V18-WELL-YANKED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It dragged it back down! Keep the lamp out and freeze when it pulls!",
    km: "វាទាញធ្លាក់ទៅវិញហើយ! ពន្លត់ចង្កៀង ហើយកុំកម្រើកពេលវាទាញ!",
    clip: 4.03,
    seconds: 6.04,
    chunks: [
      {
        en: "It dragged it back down! Keep the lamp out and freeze when it pulls!",
        km: "វាទាញធ្លាក់ទៅវិញហើយ! ពន្លត់ចង្កៀង ហើយកុំកម្រើកពេលវាទាញ!",
        at: 0,
      },
    ],
  },
  "E1-V19-WELL-RELEASED": {
    id: "E1-V19-WELL-RELEASED",
    asset: "vo_village_km_E1-V19-WELL-RELEASED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It let go… pull it up quick while it's dark.",
    km: "វាលែងហើយ… ប្រញាប់ទាញឡើងទាំងងងឹតទៅ។",
    clip: 2.15,
    seconds: 4.47,
    chunks: [
      {
        en: "It let go… pull it up quick while it's dark.",
        km: "វាលែងហើយ… ប្រញាប់ទាញឡើងទាំងងងឹតទៅ។",
        at: 0,
      },
    ],
  },
  "E1-V20-WELL-HAULED": {
    id: "E1-V20-WELL-HAULED",
    asset: "vo_village_km_E1-V20-WELL-HAULED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Wet hair tangled around… Uncle Sok's clock pendulum! And a bowl of cold well water.",
    km: "សក់សើមរុំជាប់… ប៉ោលនាឡិកាពូសុខតើ! ហើយមានចានទឹកអណ្ដូងត្រជាក់មួយដែរ។",
    clip: 4.45,
    seconds: 6.43,
    chunks: [
      {
        en: "Wet hair tangled around… Uncle Sok's clock pendulum!",
        km: "សក់សើមរុំជាប់… ប៉ោលនាឡិកាពូសុខតើ!",
        at: 0,
      },
      { en: "And a bowl of cold well water.", km: "ហើយមានចានទឹកអណ្ដូងត្រជាក់មួយដែរ។", at: 2.52 },
    ],
  },
  "E1-V21-TORN-DRAWING": {
    id: "E1-V21-TORN-DRAWING",
    asset: "vo_village_km_E1-V21-TORN-DRAWING",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The other half of Mom's drawing! Areca on the right, incense in front… Now I have the whole tray layout.",
    km: "ក្រដាសគំនូរម៉ាក់មួយចំហៀងទៀតតើ! ស្លាខាងស្ដាំ ធូបខាងមុខ… ឥឡូវខ្ញុំមានរបៀបរៀបថាសគ្រប់អស់ហើយ។",
    clip: 5.77,
    seconds: 8.39,
    chunks: [
      {
        en: "The other half of Mom's drawing! Areca on the right, incense in front…",
        km: "ក្រដាសគំនូរម៉ាក់មួយចំហៀងទៀតតើ! ស្លាខាងស្ដាំ ធូបខាងមុខ…",
        at: 0,
      },
      {
        en: "Now I have the whole tray layout.",
        km: "ឥឡូវខ្ញុំមានរបៀបរៀបថាសគ្រប់អស់ហើយ។",
        at: 3.62,
      },
    ],
  },
  "E1-V22-THREAD": {
    id: "E1-V22-THREAD",
    asset: "vo_village_km_E1-V22-THREAD",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "White cotton thread… for the family stupas.",
    km: "អំបោះស… សម្រាប់ដាក់នៅចេតិយដូនតា។",
    clip: 2,
    seconds: 3.3,
    chunks: [
      {
        en: "White cotton thread… for the family stupas.",
        km: "អំបោះស… សម្រាប់ដាក់នៅចេតិយដូនតា។",
        at: 0,
      },
    ],
  },
  "E1-V23-MARIGOLD": {
    id: "E1-V23-MARIGOLD",
    asset: "vo_village_km_E1-V23-MARIGOLD",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Fresh marigolds on a brass dish.",
    km: "ផ្កាស្បៃរឿងស្រស់នៅលើពានលង្ហិន។",
    clip: 1.93,
    seconds: 2.9,
    chunks: [
      { en: "Fresh marigolds on a brass dish.", km: "ផ្កាស្បៃរឿងស្រស់នៅលើពានលង្ហិន។", at: 0 },
    ],
  },
  "E1-V24-WARD-LIT": {
    id: "E1-V24-WARD-LIT",
    asset: "vo_village_km_E1-V24-WARD-LIT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "This offering is already burning steady.",
    km: "កន្លែងនេះធូបកំពុងឆេះស្រួលហើយ។",
    clip: 1.78,
    seconds: 2.9,
    chunks: [
      {
        en: "This offering is already burning steady.",
        km: "កន្លែងនេះធូបកំពុងឆេះស្រួលហើយ។",
        at: 0,
      },
    ],
  },
  "E1-V25-WARD-WRONG-INCENSE": {
    id: "E1-V25-WARD-WRONG-INCENSE",
    asset: "vo_village_km_E1-V25-WARD-WRONG-INCENSE",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The incense just snapped out… and the dogs went dead quiet.",
    km: "ធូបស្រាប់តែបាក់រលត់… ហើយឆ្កែខាងក្រៅក៏ស្ងាត់ជ្រៀបដែរ។",
    clip: 3.24,
    seconds: 4.86,
    chunks: [
      {
        en: "The incense just snapped out… and the dogs went dead quiet.",
        km: "ធូបស្រាប់តែបាក់រលត់… ហើយឆ្កែខាងក្រៅក៏ស្ងាត់ជ្រៀបដែរ។",
        at: 0,
      },
    ],
  },
  "E1-V26-WARD-WRONG-OFFERING": {
    id: "E1-V26-WARD-WRONG-OFFERING",
    asset: "vo_village_km_E1-V26-WARD-WRONG-OFFERING",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "That went sour right away… wrong offering for this spot.",
    km: "ដូចអត់ត្រូវទេ… របស់នេះមិនមែនសម្រាប់កន្លែងនេះទេ។",
    clip: 2.41,
    seconds: 4.47,
    chunks: [
      {
        en: "That went sour right away… wrong offering for this spot.",
        km: "ដូចអត់ត្រូវទេ… របស់នេះមិនមែនសម្រាប់កន្លែងនេះទេ។",
        at: 0,
      },
    ],
  },
  "E1-V27-WARD-1": {
    id: "E1-V27-WARD-1",
    asset: "vo_village_km_E1-V27-WARD-1",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The smoke's rising straight… that's one done.",
    km: "ផ្សែងធូបហុយត្រង់ឡើងលើហើយ… បានមួយកន្លែងហើយ។",
    clip: 2.52,
    seconds: 3.3,
    chunks: [
      {
        en: "The smoke's rising straight… that's one done.",
        km: "ផ្សែងធូបហុយត្រង់ឡើងលើហើយ… បានមួយកន្លែងហើយ។",
        at: 0,
      },
    ],
  },
  "E1-V28-WARD-2": {
    id: "E1-V28-WARD-2",
    asset: "vo_village_km_E1-V28-WARD-2",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Steady smoke… that's two. Just one more to go.",
    km: "ផ្សែងហុយត្រង់ល្អណាស់… បានពីរហើយ នៅសល់តែមួយទៀតទេ។",
    clip: 2.95,
    seconds: 4.08,
    chunks: [
      {
        en: "Steady smoke… that's two. Just one more to go.",
        km: "ផ្សែងហុយត្រង់ល្អណាស់… បានពីរហើយ នៅសល់តែមួយទៀតទេ។",
        at: 0,
      },
    ],
  },
  "E1-V29-WARD-ALL": {
    id: "E1-V29-WARD-ALL",
    asset: "vo_village_km_E1-V29-WARD-ALL",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "All three are holding! Wait… there's something carved under the ash. One past midnight, twelve beats after the bell… one-twelve.",
    km: "បានទាំងបីកន្លែងហើយ! អេ… ក្រោមផេះមានឆ្លាក់អក្សរ។ ផុតកណ្ដាលអធ្រាត្រមួយម៉ោង លើសដប់ពីរចង្វាក់… ម៉ោងមួយដប់ពីរ។",
    clip: 6.12,
    seconds: 8.39,
    chunks: [
      {
        en: "All three are holding! Wait… there's something carved under the ash.",
        km: "បានទាំងបីកន្លែងហើយ! អេ… ក្រោមផេះមានឆ្លាក់អក្សរ។",
        at: 0,
      },
      {
        en: "One past midnight, twelve beats after the bell… one-twelve.",
        km: "ផុតកណ្ដាលអធ្រាត្រមួយម៉ោង លើសដប់ពីរចង្វាក់… ម៉ោងមួយដប់ពីរ។",
        at: 3.05,
      },
    ],
  },
  "E1-V30-CLOCK-SOLVED": {
    id: "E1-V30-CLOCK-SOLVED",
    asset: "vo_village_km_E1-V30-CLOCK-SOLVED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It's ticking steady now, past one-twelve.",
    km: "នាឡិកាដើរស្រួលវិញហើយ ផុតម៉ោងមួយដប់ពីរហើយ។",
    clip: 2.56,
    seconds: 2.9,
    chunks: [
      {
        en: "It's ticking steady now, past one-twelve.",
        km: "នាឡិកាដើរស្រួលវិញហើយ ផុតម៉ោងមួយដប់ពីរហើយ។",
        at: 0,
      },
    ],
  },
  "E1-V31-CLOCK-NO-PENDULUM": {
    id: "E1-V31-CLOCK-NO-PENDULUM",
    asset: "vo_village_km_E1-V31-CLOCK-NO-PENDULUM",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Stopped at eight-twelve, just like Phnom Penh… And its pendulum's gone. Maybe it's down in the well.",
    km: "គាំងត្រង់ម៉ោងប្រាំបីដប់ពីរដូចនៅភ្នំពេញដែរ… ហើយបាត់ប៉ោលទៀត។ ប្រហែលធ្លាក់ក្នុងអណ្ដូងហើយ។",
    clip: 5.43,
    seconds: 7.22,
    chunks: [
      {
        en: "Stopped at eight-twelve, just like Phnom Penh…",
        km: "គាំងត្រង់ម៉ោងប្រាំបីដប់ពីរដូចនៅភ្នំពេញដែរ…",
        at: 0,
      },
      {
        en: "And its pendulum's gone. Maybe it's down in the well.",
        km: "ហើយបាត់ប៉ោលទៀត។ ប្រហែលធ្លាក់ក្នុងអណ្ដូងហើយ។",
        at: 2.56,
      },
    ],
  },
  "E1-V32-CLOCK-FITTED": {
    id: "E1-V32-CLOCK-FITTED",
    asset: "vo_village_km_E1-V32-CLOCK-FITTED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It caught—it's swinging again. Now I just need to set the vigil hour.",
    km: "ប៉ោលជាប់ហើយ ដើរវិញហើយ។ ឥឡូវត្រូវបង្វិលទ្រនិចឱ្យត្រូវម៉ោងយាមសព។",
    clip: 4.57,
    seconds: 5.65,
    chunks: [
      {
        en: "It caught—it's swinging again. Now I just need to set the vigil hour.",
        km: "ប៉ោលជាប់ហើយ ដើរវិញហើយ។ ឥឡូវត្រូវបង្វិលទ្រនិចឱ្យត្រូវម៉ោងយាមសព។",
        at: 0,
      },
    ],
  },
  "E1-V33-CLOCK-CURSED": {
    id: "E1-V33-CLOCK-CURSED",
    asset: "vo_village_km_E1-V33-CLOCK-CURSED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Wait… it just struck thirteen times…",
    km: "អេ… មិញវាវាយដប់បីដង…",
    clip: 1.53,
    seconds: 2.9,
    chunks: [{ en: "Wait… it just struck thirteen times…", km: "អេ… មិញវាវាយដប់បីដង…", at: 0 }],
  },
  "E1-V34-CLOCK-OPEN": {
    id: "E1-V34-CLOCK-OPEN",
    asset: "vo_village_km_E1-V34-CLOCK-OPEN",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "The latch popped open… wait, the air downstairs just shifted. I should go check the coffin.",
    km: "ទ្វារក្រោមនាឡិកាបើកហើយ… តែខ្យល់ខាងក្រោមដូចប្លែក។ ខ្ញុំគួរចុះទៅមើលក្ដារមឈូសសិន។",
    clip: 4.7,
    seconds: 6.82,
    chunks: [
      {
        en: "The latch popped open… wait, the air downstairs just shifted.",
        km: "ទ្វារក្រោមនាឡិកាបើកហើយ… តែខ្យល់ខាងក្រោមដូចប្លែក។",
        at: 0,
      },
      { en: "I should go check the coffin.", km: "ខ្ញុំគួរចុះទៅមើលក្ដារមឈូសសិន។", at: 2.85 },
    ],
  },
  "E1-K01-ALERT": {
    id: "E1-K01-ALERT",
    asset: "vo_village_km_E1-K01-ALERT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Its glow just turned red… it's coming for my lamp! Put it out!",
    km: "ភ្លើងវាប្រែជាក្រហមហើយ… វាហោះមករកចង្កៀងខ្ញុំ! ពន្លត់ចង្កៀងភ្លាម!",
    clip: 4.41,
    seconds: 5.65,
    chunks: [
      {
        en: "Its glow just turned red… it's coming for my lamp! Put it out!",
        km: "ភ្លើងវាប្រែជាក្រហមហើយ… វាហោះមករកចង្កៀងខ្ញុំ! ពន្លត់ចង្កៀងភ្លាម!",
        at: 0,
      },
    ],
  },
  "E1-K02-PASS": {
    id: "E1-K02-PASS",
    asset: "vo_village_km_E1-K02-PASS",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It came right for the flame! Get under a roof!",
    km: "វាហោះសំដៅចង្កៀងតែម្ដង! រត់ចូលក្រោមដំបូលសិន!",
    clip: 3.25,
    seconds: 4.47,
    chunks: [
      {
        en: "It came right for the flame! Get under a roof!",
        km: "វាហោះសំដៅចង្កៀងតែម្ដង! រត់ចូលក្រោមដំបូលសិន!",
        at: 0,
      },
    ],
  },
  "E1-K03-HUNT": {
    id: "E1-K03-HUNT",
    asset: "vo_village_km_E1-K03-HUNT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It's still after me! Kill the lamp—run under the house!",
    km: "វានៅដេញតាមទៀត! ពន្លត់ចង្កៀង រត់ចូលក្រោមផ្ទះ!",
    clip: 3.01,
    seconds: 4.47,
    chunks: [
      {
        en: "It's still after me! Kill the lamp—run under the house!",
        km: "វានៅដេញតាមទៀត! ពន្លត់ចង្កៀង រត់ចូលក្រោមផ្ទះ!",
        at: 0,
      },
    ],
  },
  "E1-K04-ESCAPE-DARK": {
    id: "E1-K04-ESCAPE-DARK",
    asset: "vo_village_km_E1-K04-ESCAPE-DARK",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "It flew right past… it can't see me in the dark.",
    km: "វាហោះផុតទៅហើយ… ក្នុងទីងងឹតវាមើលអត់ឃើញទេ។",
    clip: 2.78,
    seconds: 4.86,
    chunks: [
      {
        en: "It flew right past… it can't see me in the dark.",
        km: "វាហោះផុតទៅហើយ… ក្នុងទីងងឹតវាមើលអត់ឃើញទេ។",
        at: 0,
      },
    ],
  },
  "E1-K05-ESCAPE-ROOF": {
    id: "E1-K05-ESCAPE-ROOF",
    asset: "vo_village_km_E1-K05-ESCAPE-ROOF",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Under the roof… it won't come in here.",
    km: "ចូលក្រោមដំបូលហើយ… វាអត់ហ៊ានចូលមកទេ។",
    clip: 2.15,
    seconds: 3.69,
    chunks: [
      {
        en: "Under the roof… it won't come in here.",
        km: "ចូលក្រោមដំបូលហើយ… វាអត់ហ៊ានចូលមកទេ។",
        at: 0,
      },
    ],
  },
  "E1-K06-RECOVER": {
    id: "E1-K06-RECOVER",
    asset: "vo_village_km_E1-K06-RECOVER",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Made it under the eaves… keep the lamp off whenever it turns red.",
    km: "រួចមកដល់ក្រោមសំយាបផ្ទះហើយ… បើឃើញវាក្រហម ត្រូវពន្លត់ចង្កៀងភ្លាម។",
    clip: 3.49,
    seconds: 5.65,
    chunks: [
      {
        en: "Made it under the eaves… keep the lamp off whenever it turns red.",
        km: "រួចមកដល់ក្រោមសំយាបផ្ទះហើយ… បើឃើញវាក្រហម ត្រូវពន្លត់ចង្កៀងភ្លាម។",
        at: 0,
      },
    ],
  },
  "E1-A2-01-1": {
    id: "E1-A2-01-1",
    asset: "vo_village_km_E1-A2-01-1",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Footsteps? Wait… they both left already…",
    km: "សំឡេងជើងអ្នកណា? តែយាយ និងបងវុទ្ធីទៅអស់ហើយតើ…",
    clip: 3.09,
    seconds: 3.39,
    chunks: [
      {
        en: "Footsteps? Wait… they both left already…",
        km: "សំឡេងជើងអ្នកណា? តែយាយ និងបងវុទ្ធីទៅអស់ហើយតើ…",
        at: 0,
      },
    ],
  },
  "E1-A2-05-1": {
    id: "E1-A2-05-1",
    asset: "vo_sok_km_KH_1",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "If this is playing, then I am dead, and you are the one keeping my vigil. Listen to me.",
    km: "បើអ្នកកំពុងស្ដាប់ថាសនេះ មានន័យថាពូស្លាប់បាត់ហើយ ហើយអ្នកកំពុងយាមសពពូ។ ស្ដាប់ពូឱ្យច្បាស់ណា។",
    clip: 5.31,
    seconds: 8,
    chunks: [
      {
        en: "If this is playing, then I am dead, and you are the one keeping my vigil.",
        km: "បើអ្នកកំពុងស្ដាប់ថាសនេះ មានន័យថាពូស្លាប់បាត់ហើយ ហើយអ្នកកំពុងយាមសពពូ។",
        at: 0,
      },
      { en: "Listen to me.", km: "ស្ដាប់ពូឱ្យច្បាស់ណា។", at: 4.24 },
    ],
  },
  "E1-A2-05-2": {
    id: "E1-A2-05-2",
    asset: "vo_sok_km_KH_2",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "In 1910 my grandfather, Chea, made a bargain with the guardian of the land. Our lives, and a fortune, for a price: one of us from each generation. Four lives. Three have been paid. My father. My sister.",
    km: "កាលឆ្នាំ១៩១០ ជីតាជាបានធ្វើកិច្ចសន្យាជាមួយអ្នកតាម្ចាស់ដីនេះ។ ដូរយកជីវិត និងទ្រព្យសម្បត្តិ… តែត្រូវសងវិញមួយជំនាន់ម្នាក់។ បួននាក់។ បីនាក់បានសងរួចហើយ… ឪពុកពូ ហើយនិងបងស្រីពូ។",
    clip: 10.52,
    seconds: 15.45,
    chunks: [
      {
        en: "In 1910 my grandfather, Chea, made a bargain with the guardian of the land.",
        km: "កាលឆ្នាំ១៩១០ ជីតាជាបានធ្វើកិច្ចសន្យាជាមួយអ្នកតាម្ចាស់ដីនេះ។",
        at: 0,
      },
      {
        en: "Our lives, and a fortune, for a price: one of us from each generation.",
        km: "ដូរយកជីវិត និងទ្រព្យសម្បត្តិ… តែត្រូវសងវិញមួយជំនាន់ម្នាក់។",
        at: 4.35,
      },
      {
        en: "Four lives. Three have been paid. My father. My sister.",
        km: "បួននាក់។ បីនាក់បានសងរួចហើយ… ឪពុកពូ ហើយនិងបងស្រីពូ។",
        at: 7.48,
      },
    ],
  },
  "E1-A2-05-3": {
    id: "E1-A2-05-3",
    asset: "vo_sok_km_KH_3",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "On the seventh night after my death, it will come to collect what is owed. Break the seals before then. There are five. The first is in my chest. Its key I gave to the water jars below the house. The key to my desk is where the ancestors keep watch.",
    km: "ដល់យប់ទីប្រាំពីរក្រោយពូស្លាប់ វានឹងមកទារបំណុលចុងក្រោយ។ ត្រូវបំបែកត្រាទាំងអស់មុនថ្ងៃហ្នឹងមកដល់។ មានត្រាប្រាំ។ ត្រាទីមួយនៅក្នុងហិបពូ។ កូនសោហិប ពូលាក់ក្នុងពាងទឹកក្រោមផ្ទះ។ ឯកូនសោតុ នៅកន្លែងដូនតាចាំយាម។",
    clip: 12.16,
    seconds: 20.55,
    chunks: [
      {
        en: "On the seventh night after my death, it will come to collect what is owed.",
        km: "ដល់យប់ទីប្រាំពីរក្រោយពូស្លាប់ វានឹងមកទារបំណុលចុងក្រោយ។",
        at: 0,
      },
      {
        en: "Break the seals before then. There are five.",
        km: "ត្រូវបំបែកត្រាទាំងអស់មុនថ្ងៃហ្នឹងមកដល់។ មានត្រាប្រាំ។",
        at: 3.38,
      },
      {
        en: "The first is in my chest. Its key I gave to the water jars below the house.",
        km: "ត្រាទីមួយនៅក្នុងហិបពូ។ កូនសោហិប ពូលាក់ក្នុងពាងទឹកក្រោមផ្ទះ។",
        at: 6.33,
      },
      {
        en: "The key to my desk is where the ancestors keep watch.",
        km: "ឯកូនសោតុ នៅកន្លែងដូនតាចាំយាម។",
        at: 10.17,
      },
    ],
  },
  "E1-A2-05-4": {
    id: "E1-A2-05-4",
    asset: "vo_sok_km_KH_4",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "I tried to begin. If you are hearing this, I failed. Forgive me. Forgive me for all of it.",
    km: "ពូប្រឹងចាប់ផ្ដើមហើយ… បើអ្នកឮសំឡេងនេះ មានន័យថាពូធ្វើអត់ទាន់ទេ។ សុំទោសផង… ពូសុំទោសគ្រប់យ៉ាង។",
    clip: 5.73,
    seconds: 8,
    chunks: [
      {
        en: "I tried to begin. If you are hearing this, I failed.",
        km: "ពូប្រឹងចាប់ផ្ដើមហើយ… បើអ្នកឮសំឡេងនេះ មានន័យថាពូធ្វើអត់ទាន់ទេ។",
        at: 0,
      },
      { en: "Forgive me. Forgive me for all of it.", km: "សុំទោសផង… ពូសុំទោសគ្រប់យ៉ាង។", at: 4.02 },
    ],
  },
  "E1-A2-09-1": {
    id: "E1-A2-09-1",
    asset: "vo_village_km_E1-A2-09-1",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "No… no, no, no.",
    km: "អត់ទេ… អត់ទេ អត់ទេ។",
    clip: 1.23,
    seconds: 2.12,
    chunks: [{ en: "No… no, no, no.", km: "អត់ទេ… អត់ទេ អត់ទេ។", at: 0 }],
  },
  "E1-A3-01-1": {
    id: "E1-A3-01-1",
    asset: "vo_village_km_E1-A3-01-1",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "The thread—!",
    km: "អំបោះដាច់ហើយ—!",
    clip: 0.93,
    seconds: 1.9,
    chunks: [{ en: "The thread—!", km: "អំបោះដាច់ហើយ—!", at: 0 }],
  },
  "E1-A3-03-1": {
    id: "E1-A3-03-1",
    asset: "vo_village_km_E1-A3-03-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Something's dragging through the mud… keep the lamp off and stay quiet.",
    km: "មានអីអូសក្នុងភក់… ពន្លត់ចង្កៀង ហើយដើរឱ្យស្ងាត់។",
    clip: 2.51,
    seconds: 5.26,
    chunks: [
      {
        en: "Something's dragging through the mud… keep the lamp off and stay quiet.",
        km: "មានអីអូសក្នុងភក់… ពន្លត់ចង្កៀង ហើយដើរឱ្យស្ងាត់។",
        at: 0,
      },
    ],
  },
  "E1-A3-04-1": {
    id: "E1-A3-04-1",
    asset: "vo_village_km_E1-A3-04-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "It fits… the chest under Uncle Sok's floorboards.",
    km: "ត្រូវគ្នាហើយ… កូនសោហិបក្រោមក្ដារបន្ទប់ពូសុខ។",
    clip: 2.49,
    seconds: 3.69,
    chunks: [
      {
        en: "It fits… the chest under Uncle Sok's floorboards.",
        km: "ត្រូវគ្នាហើយ… កូនសោហិបក្រោមក្ដារបន្ទប់ពូសុខ។",
        at: 0,
      },
    ],
  },
  "E1-A3-05-1": {
    id: "E1-A3-05-1",
    asset: "vo_village_km_E1-A3-05-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Grandfather's bronze token… this is the first seal.",
    km: "បន្តោងលង្ហិនលោកតា… នេះហើយត្រាទីមួយ។",
    clip: 2.15,
    seconds: 3.69,
    chunks: [
      {
        en: "Grandfather's bronze token… this is the first seal.",
        km: "បន្តោងលង្ហិនលោកតា… នេះហើយត្រាទីមួយ។",
        at: 0,
      },
    ],
  },
  "E1-A3-06-1": {
    id: "E1-A3-06-1",
    asset: "vo_village_km_E1-A3-06-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Before three… the burner, the blessed matches, and don't turn around.",
    km: "មុនម៉ោងបី… ជើងធូប ឈើគូសប្រសិទ្ធី ហើយកុំងាកក្រោយឱ្យសោះ។",
    clip: 3.32,
    seconds: 4.86,
    chunks: [
      {
        en: "Before three… the burner, the blessed matches, and don't turn around.",
        km: "មុនម៉ោងបី… ជើងធូប ឈើគូសប្រសិទ្ធី ហើយកុំងាកក្រោយឱ្យសោះ។",
        at: 0,
      },
    ],
  },
  "E1-A3-06-2": {
    id: "E1-A3-06-2",
    asset: "vo_village_km_E1-A3-06-2",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Wait… I closed this, didn't I?",
    km: "អេ… មិញខ្ញុំបិទហើយតើ មិនអ៊ីចឹង?",
    clip: 1.7,
    seconds: 2.9,
    chunks: [
      { en: "Wait… I closed this, didn't I?", km: "អេ… មិញខ្ញុំបិទហើយតើ មិនអ៊ីចឹង?", at: 0 },
    ],
  },
  "E1-A3-ESC-1": {
    id: "E1-A3-ESC-1",
    asset: "vo_village_km_E1-A3-ESC-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "She knows I took it—run downstairs to the altar!",
    km: "វាដឹងថាខ្ញុំយកហើយ—រត់ចុះទៅអាសនៈខាងក្រោមភ្លាម!",
    clip: 2.85,
    seconds: 4.08,
    chunks: [
      {
        en: "She knows I took it—run downstairs to the altar!",
        km: "វាដឹងថាខ្ញុំយកហើយ—រត់ចុះទៅអាសនៈខាងក្រោមភ្លាម!",
        at: 0,
      },
    ],
  },
  "E1-A3-ESC-2": {
    id: "E1-A3-ESC-2",
    asset: "vo_village_km_E1-A3-ESC-2",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "The fire held her back… put the token in the burner now!",
    km: "ភ្លើងជួយទប់វាបានហើយ… ប្រញាប់ដាក់បន្តោងចូលជើងធូបឥឡូវទៅ!",
    clip: 3.25,
    seconds: 5.26,
    chunks: [
      {
        en: "The fire held her back… put the token in the burner now!",
        km: "ភ្លើងជួយទប់វាបានហើយ… ប្រញាប់ដាក់បន្តោងចូលជើងធូបឥឡូវទៅ!",
        at: 0,
      },
    ],
  },
  "E1-A3-ESC-3": {
    id: "E1-A3-ESC-3",
    asset: "vo_village_km_E1-A3-ESC-3",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Still got the token… run straight for the front stairs!",
    km: "បន្តោងនៅក្នុងដៃនៅឡើយ… រត់ត្រង់ទៅជណ្ដើរមុខតែម្ដង!",
    clip: 3.3,
    seconds: 4.47,
    chunks: [
      {
        en: "Still got the token… run straight for the front stairs!",
        km: "បន្តោងនៅក្នុងដៃនៅឡើយ… រត់ត្រង់ទៅជណ្ដើរមុខតែម្ដង!",
        at: 0,
      },
    ],
  },
  "E1-A3-07-1": {
    id: "E1-A3-07-1",
    asset: "vo_village_km_E1-A3-07-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "I'm giving it back… whatever he took, I give it all back.",
    km: "ខ្ញុំសងវិញហើយ… អ្វីដែលពូសុខយក ខ្ញុំសងវិញទាំងអស់។",
    clip: 2.56,
    seconds: 5.26,
    chunks: [
      {
        en: "I'm giving it back… whatever he took, I give it all back.",
        km: "ខ្ញុំសងវិញហើយ… អ្វីដែលពូសុខយក ខ្ញុំសងវិញទាំងអស់។",
        at: 0,
      },
    ],
  },
  "E1-A3-07-2": {
    id: "E1-A3-07-2",
    asset: "vo_village_km_E1-A3-07-2",
    speaker: "Presence",
    wave: "act3",
    acoustic: "whisper",
    text: "…Sora.",
    km: "…សូរ៉ា…",
    clip: 0.73,
    seconds: 1.9,
    chunks: [{ en: "…Sora.", km: "…សូរ៉ា…", at: 0 }],
  },
  "E1-R02-1": {
    id: "E1-R02-1",
    asset: "vo_village_km_E1-R02-1",
    speaker: "Vuthy",
    wave: "dawn",
    acoustic: "outdoor",
    text: "Sora? You look pale… what happened here?",
    km: "សូរ៉ា? មុខអូនស្លេកណាស់… យប់មិញមានរឿងអីកើតឡើង?",
    clip: 2.63,
    seconds: 3.3,
    chunks: [
      {
        en: "Sora? You look pale… what happened here?",
        km: "សូរ៉ា? មុខអូនស្លេកណាស់… យប់មិញមានរឿងអីកើតឡើង?",
        at: 0,
      },
    ],
  },
  "E1-R02-2": {
    id: "E1-R02-2",
    asset: "vo_village_km_E1-R02-2",
    speaker: "Vuthy",
    wave: "dawn",
    acoustic: "outdoor",
    text: "Did my dad leave anything? Papers, letters… anything for me?",
    km: "ប៉ាបងមានបន្សល់អីទុកអត់? ក្រដាស សំបុត្រ… មានអីសម្រាប់បងអត់?",
    clip: 3.59,
    seconds: 4.47,
    chunks: [
      {
        en: "Did my dad leave anything? Papers, letters… anything for me?",
        km: "ប៉ាបងមានបន្សល់អីទុកអត់? ក្រដាស សំបុត្រ… មានអីសម្រាប់បងអត់?",
        at: 0,
      },
    ],
  },
  "E1-R02-A1": {
    id: "E1-R02-A1",
    asset: "vo_village_km_E1-R02-A1",
    speaker: "Sora",
    wave: "dawn",
    acoustic: "close",
    text: "He left this. You should read it.",
    km: "ពូទុកសៀវភៅនេះ។ បងគួរអានមើល។",
    clip: 2.22,
    seconds: 3.3,
    chunks: [{ en: "He left this. You should read it.", km: "ពូទុកសៀវភៅនេះ។ បងគួរអានមើល។", at: 0 }],
  },
  "E1-R02-A2": {
    id: "E1-R02-A2",
    asset: "vo_village_km_E1-R02-A2",
    speaker: "Vuthy",
    wave: "dawn",
    acoustic: "outdoor",
    text: "…He really believed all of this. Every single word.",
    km: "…គាត់ជឿរឿងទាំងអស់នេះមែនទែន។ ជឿគ្រប់ពាក្យតែម្ដង។",
    clip: 3.15,
    seconds: 4.08,
    chunks: [
      {
        en: "…He really believed all of this. Every single word.",
        km: "…គាត់ជឿរឿងទាំងអស់នេះមែនទែន។ ជឿគ្រប់ពាក្យតែម្ដង។",
        at: 0,
      },
    ],
  },
  "E1-R02-A3": {
    id: "E1-R02-A3",
    asset: "vo_village_km_E1-R02-A3",
    speaker: "Vuthy",
    wave: "dawn",
    acoustic: "outdoor",
    text: "I need some time to think. I'll head back to Grandma.",
    km: "បងសុំពេលគិតសិន។ បងទៅមើលយាយវិញហើយ។",
    clip: 2.42,
    seconds: 4.86,
    chunks: [
      {
        en: "I need some time to think. I'll head back to Grandma.",
        km: "បងសុំពេលគិតសិន។ បងទៅមើលយាយវិញហើយ។",
        at: 0,
      },
    ],
  },
  "E1-R02-B1": {
    id: "E1-R02-B1",
    asset: "vo_village_km_E1-R02-B1",
    speaker: "Sora",
    wave: "dawn",
    acoustic: "close",
    text: "Just old papers and notes. Nothing for you.",
    km: "មានតែក្រដាសចាស់ៗទេបង។ អត់មានអីសម្រាប់បងទេ។",
    clip: 2.86,
    seconds: 3.69,
    chunks: [
      {
        en: "Just old papers and notes. Nothing for you.",
        km: "មានតែក្រដាសចាស់ៗទេបង។ អត់មានអីសម្រាប់បងទេ។",
        at: 0,
      },
    ],
  },
  "E1-R02-B2": {
    id: "E1-R02-B2",
    asset: "vo_village_km_E1-R02-B2",
    speaker: "Vuthy",
    wave: "dawn",
    acoustic: "outdoor",
    text: "…Right. Old papers. I'll head back to Grandma then.",
    km: "…អូ ក្រដាសចាស់។ អ៊ីចឹងបងទៅមើលយាយវិញហើយ។",
    clip: 2.64,
    seconds: 4.08,
    chunks: [
      {
        en: "…Right. Old papers. I'll head back to Grandma then.",
        km: "…អូ ក្រដាសចាស់។ អ៊ីចឹងបងទៅមើលយាយវិញហើយ។",
        at: 0,
      },
    ],
  },
  "E1-R03-1": {
    id: "E1-R03-1",
    asset: "vo_village_km_E1-R03-1",
    speaker: "Sora",
    wave: "dawn",
    acoustic: "close",
    text: "…Me.",
    km: "…ខ្ញុំ។",
    clip: 0.59,
    seconds: 1.9,
    chunks: [{ en: "…Me.", km: "…ខ្ញុំ។", at: 0 }],
  },
} as const satisfies Record<string, VillageLine>;

export type VillageLineId = keyof typeof VILLAGE_DIALOGUE;

/** Sok's four gramophone paragraphs with synced Khmer/English sentence cues. */
export const SOK_RECORDING_LINES: readonly VillageLine[] = [
  VILLAGE_DIALOGUE["E1-A2-05-1"],
  VILLAGE_DIALOGUE["E1-A2-05-2"],
  VILLAGE_DIALOGUE["E1-A2-05-3"],
  VILLAGE_DIALOGUE["E1-A2-05-4"],
];
