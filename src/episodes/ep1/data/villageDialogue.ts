/**
 * Episode 1 Village dialogue catalog (Acts I–III, puzzles, Krasue, Sok's gramophone, Dawn).
 * Auto-synced with mastered Khmer voice durations and per-sentence subtitle cues via
 * tools/audio/sync-village-dialogue.mjs from art-source/audio/ep1/village-km.json.
 */

export type VillageSpeaker =
  | "Sora"
  | "Driver"
  | "Yay Mey · Phone"
  | "Vuthy · Phone"
  | "Vuthy"
  | "Sok"
  | "Presence"
  | "White Ghost"
  | "Neak Ta";

export type VillageVoiceWave = "arrival" | "act1" | "act2" | "act3" | "dawn";
export type VillageAcoustic =
  "close" | "outdoor" | "phone" | "gramophone" | "whisper" | "supernatural";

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
  /** False while a line is written but not recorded: its subtitle plays in silence. */
  readonly voiced?: false;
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
    case "White Ghost":
      return "ព្រាយស";
    case "Neak Ta":
      return "អ្នកតា";
  }
}

/** Recorded Khmer voice URLs (Opus first, AAC fallback for Safari/iOS). */
export function villageVoiceUrls(asset: string): string[] {
  const base = `assets/ep1/audio/${asset}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

export const VILLAGE_DIALOGUE = {
  "E1-A1-01-ROAD": {
    id: "E1-A1-01-ROAD",
    asset: "vo_village_km_E1-A1-01-ROAD",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "outdoor",
    text: "All the shops along the road are still lit… but there's nobody out here.",
    km: "តូបតាមផ្លូវសុទ្ធតែបើកភ្លើងទាំងអស់… តែអត់ឃើញមនុស្សម្នាក់សោះ។",
    clip: 2.89,
    seconds: 6.04,
    chunks: [
      {
        en: "All the shops along the road are still lit… but there's nobody out here.",
        km: "តូបតាមផ្លូវសុទ្ធតែបើកភ្លើងទាំងអស់… តែអត់ឃើញមនុស្សម្នាក់សោះ។",
        at: 0,
      },
    ],
  },
  "E1-A1-01-GATE": {
    id: "E1-A1-01-GATE",
    asset: "vo_village_km_E1-A1-01-GATE",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "Locked with a three-digit padlock… maybe one of the shops has a clue.",
    km: "ចាក់សោលេខបីខ្ទង់ជាប់បាត់ហើយ… ប្រហែលមានតម្រុយនៅតាមតូបក្បែរនេះទេដឹង។",
    clip: 4,
    seconds: 5.65,
    chunks: [
      {
        en: "Locked with a three-digit padlock… maybe one of the shops has a clue.",
        km: "ចាក់សោលេខបីខ្ទង់ជាប់បាត់ហើយ… ប្រហែលមានតម្រុយនៅតាមតូបក្បែរនេះទេដឹង។",
        at: 0,
      },
    ],
  },
  "E1-V08-NEAKTA-SHOUT": {
    id: "E1-V08-NEAKTA-SHOUT",
    asset: "vo_village_km_E1-V08-NEAKTA-SHOUT",
    speaker: "Neak Ta",
    wave: "act1",
    acoustic: "supernatural",
    text: "Pay me back!",
    km: "សងអញវិញ!",
    clip: 2.92,
    seconds: 3.22,
    chunks: [{ en: "Pay me back!", km: "សងអញវិញ!", at: 0 }],
  },
  "E1-V08-NEAKTA": {
    id: "E1-V08-NEAKTA",
    asset: "vo_village_km_E1-V08-NEAKTA",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "W-what was that?! Pay him back… for what?",
    km: "អូយ… មិញស្អីគេហ្នឹង?! សងគាត់វិញ… សងអីទៅ?",
    clip: 2.61,
    seconds: 3.8,
    chunks: [
      {
        en: "W-what was that?! Pay him back… for what?",
        km: "អូយ… មិញស្អីគេហ្នឹង?! សងគាត់វិញ… សងអីទៅ?",
        at: 0,
      },
    ],
  },
  "E1-V08-SEAT-EMPTY": {
    id: "E1-V08-SEAT-EMPTY",
    asset: "vo_village_km_E1-V08-SEAT-EMPTY",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "Hold on… the stone statue is gone! And these muddy footprints… he walked right past me!",
    km: "ឈប់សិន… រូបថ្មអ្នកតាបាត់ទៅណាហើយ?! ហើយស្នាមជើងភក់នេះ… គាត់ដើរកាត់មុខខ្ញុំមិញហ្នឹង!",
    clip: 4.9,
    seconds: 6.82,
    chunks: [
      { en: "Hold on… the stone statue is gone!", km: "ឈប់សិន… រូបថ្មអ្នកតាបាត់ទៅណាហើយ?!", at: 0 },
      {
        en: "And these muddy footprints… he walked right past me!",
        km: "ហើយស្នាមជើងភក់នេះ… គាត់ដើរកាត់មុខខ្ញុំមិញហ្នឹង!",
        at: 2.44,
      },
    ],
  },
  "E1-V09-COMB": {
    id: "E1-V09-COMB",
    asset: "vo_village_km_E1-V09-COMB",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "A woman's comb… someone carved a name into the wood. Only one letter is left… “Ch”.",
    km: "ស្និតរបស់អ្នកណាគេ… មានឆ្លាក់ឈ្មោះលើឈើនេះទៀត។ នៅសល់តែអក្សរ «ច» មួយតួទេ។",
    clip: 4.61,
    seconds: 6.82,
    chunks: [
      {
        en: "A woman's comb… someone carved a name into the wood.",
        km: "ស្និតរបស់អ្នកណាគេ… មានឆ្លាក់ឈ្មោះលើឈើនេះទៀត។",
        at: 0,
      },
      { en: "Only one letter is left… “Ch”.", km: "នៅសល់តែអក្សរ «ច» មួយតួទេ។", at: 2.79 },
    ],
  },
  "E1-V10-PHOTO": {
    id: "E1-V10-PHOTO",
    asset: "vo_village_km_E1-V10-PHOTO",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Mom… and someone standing in the doorway right behind her. Uncle Sok circled her and wrote one letter: “Ch”. Our servant girl… they told me she went back to her village.",
    km: "ម៉ាក់… ហើយមានម្នាក់ទៀតឈរនៅមាត់ទ្វារខាងក្រោយគាត់។ ពូសុខគូសវង់លើនាង… ហើយសរសេរអក្សរ «ច» មួយតួ។ អ្នកបម្រើស្រីនៅផ្ទះយើងតើ… គេប្រាប់ខ្ញុំថា នាងទៅស្រុកកំណើតវិញហើយ។",
    clip: 11.21,
    seconds: 12.71,
    chunks: [
      {
        en: "Mom… and someone standing in the doorway right behind her.",
        km: "ម៉ាក់… ហើយមានម្នាក់ទៀតឈរនៅមាត់ទ្វារខាងក្រោយគាត់។",
        at: 0,
      },
      {
        en: "Uncle Sok circled her and wrote one letter: “Ch”.",
        km: "ពូសុខគូសវង់លើនាង… ហើយសរសេរអក្សរ «ច» មួយតួ។",
        at: 2.97,
      },
      {
        en: "Our servant girl… they told me she went back to her village.",
        km: "អ្នកបម្រើស្រីនៅផ្ទះយើងតើ… គេប្រាប់ខ្ញុំថា នាងទៅស្រុកកំណើតវិញហើយ។",
        at: 6.51,
      },
    ],
  },
  "E1-V11-HANGER": {
    id: "E1-V11-HANGER",
    asset: "vo_village_km_E1-V11-HANGER",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Mom's clothes are still hanging here. One hanger's empty… where did her white dress go?",
    km: "ខោអាវម៉ាក់នៅព្យួរដដែលតើ។ តែកន្លែងព្យួរមួយទទេ… រ៉ូបសរបស់គាត់បាត់ទៅណា?",
    clip: 4.58,
    seconds: 6.43,
    chunks: [
      { en: "Mom's clothes are still hanging here.", km: "ខោអាវម៉ាក់នៅព្យួរដដែលតើ។", at: 0 },
      {
        en: "One hanger's empty… where did her white dress go?",
        km: "តែកន្លែងព្យួរមួយទទេ… រ៉ូបសរបស់គាត់បាត់ទៅណា?",
        at: 2.14,
      },
    ],
  },
  "E1-V12-SERVANT": {
    id: "E1-V12-SERVANT",
    asset: "vo_village_km_E1-V12-SERVANT",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Wait… the comb, the photo, Mom's missing white dress… She's not my mother. She's our servant girl…",
    km: "ឈប់សិន… ស្និត រូបថត ហើយរ៉ូបសរបស់ម៉ាក់បាត់… នាងមិនមែនម៉ាក់ខ្ញុំទេ។ នាងជាអ្នកបម្រើស្រីនៅផ្ទះយើងតើ…",
    clip: 6.76,
    seconds: 7.22,
    chunks: [
      {
        en: "Wait… the comb, the photo, Mom's missing white dress…",
        km: "ឈប់សិន… ស្និត រូបថត ហើយរ៉ូបសរបស់ម៉ាក់បាត់…",
        at: 0,
      },
      {
        en: "She's not my mother. She's our servant girl…",
        km: "នាងមិនមែនម៉ាក់ខ្ញុំទេ។ នាងជាអ្នកបម្រើស្រីនៅផ្ទះយើងតើ…",
        at: 2.85,
      },
    ],
  },
  "E1-A1-03-1": {
    id: "E1-A1-03-1",
    asset: "vo_village_km_E1-A1-03-1",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Hello, Sora! You made it home? What a relief—I kept calling, worried something happened on the road!",
    km: "អាឡូ សូរ៉ា! មកដល់ផ្ទះហើយមែនទេ? ធូរចិត្តណាស់ បងខលមករហូត ខ្លាចអូនមានរឿងតាមផ្លូវ!",
    clip: 4.67,
    seconds: 7.22,
    chunks: [
      { en: "Hello, Sora! You made it home?", km: "អាឡូ សូរ៉ា! មកដល់ផ្ទះហើយមែនទេ?", at: 0 },
      {
        en: "What a relief—I kept calling, worried something happened on the road!",
        km: "ធូរចិត្តណាស់ បងខលមករហូត ខ្លាចអូនមានរឿងតាមផ្លូវ!",
        at: 2.05,
      },
    ],
  },
  "E1-A1-03-1b": {
    id: "E1-A1-03-1b",
    asset: "vo_village_km_E1-A1-03-1b",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "close",
    text: "Vuthy! I heard something smash and the line went dead… Where are you and Grandma? Nobody's here!",
    km: "បងវុទ្ធី! មិញអូនឮសំឡេងបែកហើយដាច់ទូរស័ព្ទបាត់… បងនិងយាយនៅណា? ផ្ទះស្ងាត់ឈឹងអត់មានអ្នកណាសោះ!",
    clip: 6.22,
    seconds: 7.22,
    chunks: [
      {
        en: "Vuthy! I heard something smash and the line went dead…",
        km: "បងវុទ្ធី! មិញអូនឮសំឡេងបែកហើយដាច់ទូរស័ព្ទបាត់…",
        at: 0,
      },
      {
        en: "Where are you and Grandma? Nobody's here!",
        km: "បងនិងយាយនៅណា? ផ្ទះស្ងាត់ឈឹងអត់មានអ្នកណាសោះ!",
        at: 3.26,
      },
    ],
  },
  "E1-A1-03-2": {
    id: "E1-A1-03-2",
    asset: "vo_village_km_E1-A1-03-2",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "We're okay! The altar bowl fell and smashed by itself—Grandma fainted, so I carried her to Aunt's place. She's asleep now.",
    km: "អត់អីទេអូន! មិញចានលើអាសនៈធ្លាក់បែកឯង យាយភ័យឡើងសន្លប់ បងក៏បីគាត់ទៅផ្ទះមីងសិន។ ឥឡូវគាត់គេងលក់ហើយ។",
    clip: 6.84,
    seconds: 8.79,
    chunks: [
      {
        en: "We're okay! The altar bowl fell and smashed by itself—Grandma fainted,",
        km: "អត់អីទេអូន! មិញចានលើអាសនៈធ្លាក់បែកឯង យាយភ័យឡើងសន្លប់",
        at: 0,
      },
      {
        en: "so I carried her to Aunt's place. She's asleep now.",
        km: "បងក៏បីគាត់ទៅផ្ទះមីងសិន។ ឥឡូវគាត់គេងលក់ហើយ។",
        at: 3.6,
      },
    ],
  },
  "E1-A1-03-3": {
    id: "E1-A1-03-3",
    asset: "vo_village_km_E1-A1-03-3",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "close",
    text: "Vuthy… every shop on the road is lit up and empty! And a woman in white ran right in front of my taxi!",
    km: "បង… តូបតាមផ្លូវបើកភ្លើងចោលអត់មានមនុស្សសោះ! ហើយមិញមានស្រីស្លៀកសម្នាក់រត់កាត់មុខឡានអូនទៀត!",
    clip: 4.83,
    seconds: 9.57,
    chunks: [
      {
        en: "Vuthy… every shop on the road is lit up and empty!",
        km: "បង… តូបតាមផ្លូវបើកភ្លើងចោលអត់មានមនុស្សសោះ!",
        at: 0,
      },
      {
        en: "And a woman in white ran right in front of my taxi!",
        km: "ហើយមិញមានស្រីស្លៀកសម្នាក់រត់កាត់មុខឡានអូនទៀត!",
        at: 2.3,
      },
    ],
  },
  "E1-A1-04-1": {
    id: "E1-A1-04-1",
    asset: "vo_village_km_E1-A1-04-1",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Wait… you saw her too? When I carried Grandma downstairs, I saw a woman in white watching from upstairs… The whole village was terrified and fled!",
    km: "ឈប់សិន… អូនក៏ឃើញដែរមែនទេ? មិញពេលបងបីយាយចុះជណ្ដើរ បងឃើញស្រីស្លៀកសឈរមើលពីលើផ្ទះ… អ្នកភូមិខ្លាចរត់អស់ហើយ!",
    clip: 6.85,
    seconds: 10.75,
    chunks: [
      {
        en: "Wait… you saw her too? When I carried Grandma downstairs, I saw a woman in white watching from upstairs…",
        km: "ឈប់សិន… អូនក៏ឃើញដែរមែនទេ? មិញពេលបងបីយាយចុះជណ្ដើរ បងឃើញស្រីស្លៀកសឈរមើលពីលើផ្ទះ…",
        at: 0,
      },
      { en: "The whole village was terrified and fled!", km: "អ្នកភូមិខ្លាចរត់អស់ហើយ!", at: 5.37 },
    ],
  },
  "E1-A1-04-1b": {
    id: "E1-A1-04-1b",
    asset: "vo_village_km_E1-A1-04-1b",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "close",
    text: "No wonder the chanting speakers are playing to an empty yard… Sorry, Vuthy… three years since Mom passed and I never came home.",
    km: "បានជាមេក្រូស្មូតគេបើកចោលតែឯង… អូនសុំទោសបង… បីឆ្នាំហើយតាំងពីម៉ាក់ទៅ អូនអត់ដែលមកផ្ទះសោះ។",
    clip: 5.53,
    seconds: 9.57,
    chunks: [
      {
        en: "No wonder the chanting speakers are playing to an empty yard…",
        km: "បានជាមេក្រូស្មូតគេបើកចោលតែឯង…",
        at: 0,
      },
      {
        en: "Sorry, Vuthy… three years since Mom passed and I never came home.",
        km: "អូនសុំទោសបង… បីឆ្នាំហើយតាំងពីម៉ាក់ទៅ អូនអត់ដែលមកផ្ទះសោះ។",
        at: 2.15,
      },
    ],
  },
  "E1-A1-04-2": {
    id: "E1-A1-04-2",
    asset: "vo_village_km_E1-A1-04-2",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Don't worry about it, you're here now. Grandma hasn't slept in two days so I can't leave her… First light, I'm coming straight over!",
    km: "កុំគិតច្រើនអូន មកដល់ឥឡូវល្អហើយ។ យាយអត់បានគេងពីរថ្ងៃហើយ បងអត់ហ៊ានចោលគាត់ទេ… ព្រឹកឡើងភ្លឺភ្លាមបងជិះទៅរកអូន!",
    clip: 7.09,
    seconds: 9.96,
    chunks: [
      {
        en: "Don't worry about it, you're here now. Grandma hasn't slept in two days so I can't leave her…",
        km: "កុំគិតច្រើនអូន មកដល់ឥឡូវល្អហើយ។ យាយអត់បានគេងពីរថ្ងៃហើយ បងអត់ហ៊ានចោលគាត់ទេ…",
        at: 0,
      },
      {
        en: "First light, I'm coming straight over!",
        km: "ព្រឹកឡើងភ្លឺភ្លាមបងជិះទៅរកអូន!",
        at: 5.21,
      },
    ],
  },
  "E1-A1-04-3": {
    id: "E1-A1-04-3",
    asset: "vo_village_km_E1-A1-04-3",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Watch my dad's vigil for Grandma tonight, okay? She left three blessed matches by the altar—save them for emergencies.",
    km: "យប់នេះអូនជួយយាមសពប៉ាបងជំនួសយាយសិនណា! យាយទុកឈើគូសប្រសិទ្ធីបីដើមក្បែរអាសនៈ ទុកប្រើតែពេលអាសន្ន។",
    clip: 6.69,
    seconds: 8,
    chunks: [
      {
        en: "Watch my dad's vigil for Grandma tonight, okay?",
        km: "យប់នេះអូនជួយយាមសពប៉ាបងជំនួសយាយសិនណា!",
        at: 0,
      },
      {
        en: "She left three blessed matches by the altar—save them for emergencies.",
        km: "យាយទុកឈើគូសប្រសិទ្ធីបីដើមក្បែរអាសនៈ ទុកប្រើតែពេលអាសន្ន។",
        at: 3.19,
      },
    ],
  },
  "E1-A1-05-1": {
    id: "E1-A1-05-1",
    asset: "vo_village_km_E1-A1-05-1",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "close",
    text: "Got it… tell me, what do I need to watch out for?",
    km: "ចាសបង អូនចាំហើយ… ប្រាប់មក អូនត្រូវប្រយ័ត្នអីខ្លះ?",
    clip: 2.89,
    seconds: 5.26,
    chunks: [
      {
        en: "Got it… tell me, what do I need to watch out for?",
        km: "ចាសបង អូនចាំហើយ… ប្រាប់មក អូនត្រូវប្រយ័ត្នអីខ្លះ?",
        at: 0,
      },
    ],
  },
  "E1-A1-05-2": {
    id: "E1-A1-05-2",
    asset: "vo_village_km_E1-A1-05-2",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "First, don't ever let your lamp go out! In a mourning house, once it's dark, it comes straight after you.",
    km: "ទីមួយ ចង្កៀងក្នុងដៃកុំឱ្យរលត់ឱ្យសោះ! ផ្ទះមានសព បើងងឹត វាចូលមករករឿងភ្លាម។",
    clip: 4.84,
    seconds: 8.39,
    chunks: [
      {
        en: "First, don't ever let your lamp go out!",
        km: "ទីមួយ ចង្កៀងក្នុងដៃកុំឱ្យរលត់ឱ្យសោះ!",
        at: 0,
      },
      {
        en: "In a mourning house, once it's dark, it comes straight after you.",
        km: "ផ្ទះមានសព បើងងឹត វាចូលមករករឿងភ្លាម។",
        at: 2.29,
      },
    ],
  },
  "E1-A1-05-3": {
    id: "E1-A1-05-3",
    asset: "vo_village_km_E1-A1-05-3",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Second, watch the four incense sticks by the coffin— light fresh ones before they burn out.",
    km: "ទីពីរ មើលធូបបួនជ្រុងក្បែរមឈូស ជិតអស់ដោតថែមភ្លាម កុំឱ្យដាច់ផ្សែង។",
    clip: 3.93,
    seconds: 6.82,
    chunks: [
      {
        en: "Second, watch the four incense sticks by the coffin—",
        km: "ទីពីរ មើលធូបបួនជ្រុងក្បែរមឈូស",
        at: 0,
      },
      {
        en: "light fresh ones before they burn out.",
        km: "ជិតអស់ដោតថែមភ្លាម កុំឱ្យដាច់ផ្សែង។",
        at: 1.98,
      },
    ],
  },
  "E1-A1-05-4": {
    id: "E1-A1-05-4",
    asset: "vo_village_km_E1-A1-05-4",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "And don't let the white thread around the coffin break! If someone calls your name outside, don't answer or open the door—that's not a person!",
    km: "ហើយកុំឱ្យអំបោះសជុំវិញមឈូសដាច់! បើឮអ្នកណាហៅឈ្មោះពីក្រៅ កុំឆ្លើយ កុំបើកទ្វារឱ្យសោះ យប់នេះមិនមែនមនុស្សទេណាអូន!",
    clip: 6.46,
    seconds: 10.35,
    chunks: [
      {
        en: "And don't let the white thread around the coffin break!",
        km: "ហើយកុំឱ្យអំបោះសជុំវិញមឈូសដាច់!",
        at: 0,
      },
      {
        en: "If someone calls your name outside, don't answer or open the door—that's not a person!",
        km: "បើឮអ្នកណាហៅឈ្មោះពីក្រៅ កុំឆ្លើយ កុំបើកទ្វារឱ្យសោះ យប់នេះមិនមែនមនុស្សទេណាអូន!",
        at: 1.92,
      },
    ],
  },
  "E1-A1-06-1": {
    id: "E1-A1-06-1",
    asset: "vo_village_km_E1-A1-06-1",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "Oh, one more thing—set out the betel tray for the ancestors so they protect the house tonight. Mom's drawing is right by the altar.",
    km: "អូ មួយទៀត យាយផ្ដាំឱ្យរៀបថាសស្លាម្លូថ្វាយដូនតា ឱ្យគាត់ជួយការពារផ្ទះយប់នេះ។ គំនូរម៉ាក់នៅក្បែរអាសនៈហ្នឹងហើយ។",
    clip: 6.64,
    seconds: 9.96,
    chunks: [
      {
        en: "Oh, one more thing—set out the betel tray for the ancestors so they protect the house tonight.",
        km: "អូ មួយទៀត យាយផ្ដាំឱ្យរៀបថាសស្លាម្លូថ្វាយដូនតា ឱ្យគាត់ជួយការពារផ្ទះយប់នេះ។",
        at: 0,
      },
      {
        en: "Mom's drawing is right by the altar.",
        km: "គំនូរម៉ាក់នៅក្បែរអាសនៈហ្នឹងហើយ។",
        at: 4.89,
      },
    ],
  },
  "E1-A1-06-1b": {
    id: "E1-A1-06-1b",
    asset: "vo_village_km_E1-A1-06-1b",
    speaker: "Sora",
    wave: "arrival",
    acoustic: "close",
    text: "Okay, I remember! Take care of Grandma, and hurry back at dawn.",
    km: "ចាសបង អូនចាំបាន! បងមើលថែយាយផង ព្រឹកឡើងប្រញាប់មកណា។",
    clip: 3.47,
    seconds: 5.26,
    chunks: [
      {
        en: "Okay, I remember! Take care of Grandma, and hurry back at dawn.",
        km: "ចាសបង អូនចាំបាន! បងមើលថែយាយផង ព្រឹកឡើងប្រញាប់មកណា។",
        at: 0,
      },
    ],
  },
  "E1-A1-06-2": {
    id: "E1-A1-06-2",
    asset: "vo_village_km_E1-A1-06-2",
    speaker: "Vuthy · Phone",
    wave: "arrival",
    acoustic: "phone",
    text: "I will—first light I'm heading straight over! Lock the doors tight and stay safe, Sora!",
    km: "បងដឹងហើយ ភ្លឺភ្លាមបងជិះទៅភ្លាម! ចាក់សោទ្វារឱ្យជិត ប្រយ័ត្នខ្លួនផងណាសូរ៉ា!",
    clip: 4.37,
    seconds: 6.43,
    chunks: [
      {
        en: "I will—first light I'm heading straight over!",
        km: "បងដឹងហើយ ភ្លឺភ្លាមបងជិះទៅភ្លាម!",
        at: 0,
      },
      {
        en: "Lock the doors tight and stay safe, Sora!",
        km: "ចាក់សោទ្វារឱ្យជិត ប្រយ័ត្នខ្លួនផងណាសូរ៉ា!",
        at: 2.11,
      },
    ],
  },
  "E1-V17-WELL-TUG": {
    id: "E1-V17-WELL-TUG",
    asset: "vo_village_km_E1-V17-WELL-TUG",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Ah—something grabbed the rope! Kill the lamp and freeze!",
    km: "អូយ! មានអីទាញខ្សែពីខាងក្រោម! ពន្លត់ចង្កៀង ហើយនៅឱ្យស្ងៀម!",
    clip: 4.71,
    seconds: 5.01,
    chunks: [
      {
        en: "Ah—something grabbed the rope! Kill the lamp and freeze!",
        km: "អូយ! មានអីទាញខ្សែពីខាងក្រោម! ពន្លត់ចង្កៀង ហើយនៅឱ្យស្ងៀម!",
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
    text: "Wet hair wrapped around… Uncle Sok's clock pendulum! And a bowl of freezing well water.",
    km: "សក់សើមរុំជាប់… ប៉ោលនាឡិកាពូសុខតើ! ហើយមានចានទឹកអណ្ដូងត្រជាក់មួយដែរ។",
    clip: 4.45,
    seconds: 6.43,
    chunks: [
      {
        en: "Wet hair wrapped around… Uncle Sok's clock pendulum!",
        km: "សក់សើមរុំជាប់… ប៉ោលនាឡិកាពូសុខតើ!",
        at: 0,
      },
      {
        en: "And a bowl of freezing well water.",
        km: "ហើយមានចានទឹកអណ្ដូងត្រជាក់មួយដែរ។",
        at: 2.52,
      },
    ],
  },
  "E1-V33-CLOCK-CURSED": {
    id: "E1-V33-CLOCK-CURSED",
    asset: "vo_village_km_E1-V33-CLOCK-CURSED",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Wait… did it just strike thirteen times?!",
    km: "អេ… មិញវាវាយដប់បីដងមែន?!",
    clip: 1.68,
    seconds: 3.3,
    chunks: [
      { en: "Wait… did it just strike thirteen times?!", km: "អេ… មិញវាវាយដប់បីដងមែន?!", at: 0 },
    ],
  },
  "E1-G01-WELL": {
    id: "E1-G01-WELL",
    asset: "vo_village_km_E1-G01-WELL",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "Whoa—! Nobody's here… then who was pouring water? Those footprints are still wet!",
    km: "អូយ! អត់មានអ្នកណាទេ… ចុះអ្នកណាចាក់ទឹកមិញ? ស្នាមជើងនៅសើមៗទៀត!",
    clip: 4.16,
    seconds: 5.65,
    chunks: [
      {
        en: "Whoa—! Nobody's here… then who was pouring water? Those footprints are still wet!",
        km: "អូយ! អត់មានអ្នកណាទេ… ចុះអ្នកណាចាក់ទឹកមិញ? ស្នាមជើងនៅសើមៗទៀត!",
        at: 0,
      },
    ],
  },
  "E1-G03-WALKWAY": {
    id: "E1-G03-WALKWAY",
    asset: "vo_village_km_E1-G03-WALKWAY",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "Wait—up on the walkway! That woman in white… she went straight into the house!",
    km: "អូយ… លើស្ពានខាងលើ! មនុស្សស្រីស្លៀកសហ្នឹង… នាងដើរចូលក្នុងផ្ទះបាត់ហើយ!",
    clip: 4.51,
    seconds: 6.04,
    chunks: [
      {
        en: "Wait—up on the walkway! That woman in white… she went straight into the house!",
        km: "អូយ… លើស្ពានខាងលើ! មនុស្សស្រីស្លៀកសហ្នឹង… នាងដើរចូលក្នុងផ្ទះបាត់ហើយ!",
        at: 0,
      },
    ],
  },
  "E1-G06-FLASH": {
    id: "E1-G06-FLASH",
    asset: "vo_village_km_E1-G06-FLASH",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Ah!! Get back—stay away from me!!",
    km: "អា៎!! ថយទៅ—កុំមកជិតខ្ញុំ!!",
    clip: 2.12,
    seconds: 2.9,
    chunks: [{ en: "Ah!! Get back—stay away from me!!", km: "អា៎!! ថយទៅ—កុំមកជិតខ្ញុំ!!", at: 0 }],
  },
  "E1-G07-JARFACE": {
    id: "E1-G07-JARFACE",
    asset: "vo_village_km_E1-G07-JARFACE",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Ah!! Uncle Sok—?! No… it was just in the water… my hands won't stop shaking!",
    km: "អា៎!! ពូសុខ—?! អត់ទេ… គ្រាន់តែក្នុងទឹកទេ… ដៃខ្ញុំញ័រអស់ហើយ!",
    clip: 4.55,
    seconds: 6.43,
    chunks: [
      {
        en: "Ah!! Uncle Sok—?! No… it was just in the water… my hands won't stop shaking!",
        km: "អា៎!! ពូសុខ—?! អត់ទេ… គ្រាន់តែក្នុងទឹកទេ… ដៃខ្ញុំញ័រអស់ហើយ!",
        at: 0,
      },
    ],
  },
  "E1-K00-SIGHT": {
    id: "E1-K00-SIGHT",
    asset: "vo_village_km_E1-K00-SIGHT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "outdoor",
    text: "Wait… what is that green light floating over the paddies?! That's not a lantern…",
    km: "ឈប់សិន… ភ្លើងពណ៌បៃតងហោះលើវាលស្រែហ្នឹងស្អីគេ?! អាហ្នឹងមិនមែនចង្កៀងទេ…",
    clip: 4.32,
    seconds: 6.04,
    chunks: [
      {
        en: "Wait… what is that green light floating over the paddies?! That's not a lantern…",
        km: "ឈប់សិន… ភ្លើងពណ៌បៃតងហោះលើវាលស្រែហ្នឹងស្អីគេ?! អាហ្នឹងមិនមែនចង្កៀងទេ…",
        at: 0,
      },
    ],
  },
  "E1-K01-ALERT": {
    id: "E1-K01-ALERT",
    asset: "vo_village_km_E1-K01-ALERT",
    speaker: "Sora",
    wave: "act1",
    acoustic: "close",
    text: "Oh no—its glow just turned red! It's coming for my lamp—put it out!",
    km: "អូយ ភ្លើងវាប្រែជាក្រហមហើយ! វាហោះមករកចង្កៀងខ្ញុំ—ពន្លត់ចង្កៀងភ្លាម!",
    clip: 4.12,
    seconds: 5.65,
    chunks: [
      {
        en: "Oh no—its glow just turned red! It's coming for my lamp—put it out!",
        km: "អូយ ភ្លើងវាប្រែជាក្រហមហើយ! វាហោះមករកចង្កៀងខ្ញុំ—ពន្លត់ចង្កៀងភ្លាម!",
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
    text: "Wait—footsteps upstairs?! But Grandma and Vuthy already left…",
    km: "អេ… សំឡេងជើងនៅខាងលើ?! តែយាយ និងបងវុទ្ធីទៅអស់ហើយតើ…",
    clip: 4.6,
    seconds: 4.9,
    chunks: [
      {
        en: "Wait—footsteps upstairs?! But Grandma and Vuthy already left…",
        km: "អេ… សំឡេងជើងនៅខាងលើ?! តែយាយ និងបងវុទ្ធីទៅអស់ហើយតើ…",
        at: 0,
      },
    ],
  },
  "E1-A2-04-GRAMO": {
    id: "E1-A2-04-GRAMO",
    asset: "vo_village_km_E1-A2-04-GRAMO",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "That old gramophone started spinning by itself… wait, that's Uncle Sok's voice!",
    km: "ម៉ាស៊ីនចាក់ថាសចាស់ហ្នឹងវិលខ្លួនឯង… អេ សំឡេងពូសុខតើ!",
    clip: 3.09,
    seconds: 5.26,
    chunks: [
      {
        en: "That old gramophone started spinning by itself… wait, that's Uncle Sok's voice!",
        km: "ម៉ាស៊ីនចាក់ថាសចាស់ហ្នឹងវិលខ្លួនឯង… អេ សំឡេងពូសុខតើ!",
        at: 0,
      },
    ],
  },
  "E1-A2-05-1": {
    id: "E1-A2-05-1",
    asset: "vo_village_km_E1-A2-05-1",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "If this is playing, then I am dead, and you are the one keeping my vigil. Listen to me.",
    km: "បើចៅកំពុងស្ដាប់ថាសនេះ មានន័យថាពូស្លាប់បាត់ហើយ ហើយចៅជាអ្នកយាមសពពូ។ ស្ដាប់ពូឱ្យច្បាស់ណា។",
    clip: 5.91,
    seconds: 8,
    chunks: [
      {
        en: "If this is playing, then I am dead, and you are the one keeping my vigil.",
        km: "បើចៅកំពុងស្ដាប់ថាសនេះ មានន័យថាពូស្លាប់បាត់ហើយ ហើយចៅជាអ្នកយាមសពពូ។",
        at: 0,
      },
      { en: "Listen to me.", km: "ស្ដាប់ពូឱ្យច្បាស់ណា។", at: 4.8 },
    ],
  },
  "E1-A2-05-2": {
    id: "E1-A2-05-2",
    asset: "vo_village_km_E1-A2-05-2",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "In 1910 my grandfather, Chea, made a bargain with the guardian of the land. Our lives, and a fortune, for a price: one of us from each generation. Four lives. Three have been paid. My father. My sister.",
    km: "កាលឆ្នាំ១៩១០ តាទួតជាបានធ្វើកិច្ចសន្យាជាមួយអ្នកតាម្ចាស់ដីនេះ។ ដូរយកជីវិត និងទ្រព្យសម្បត្តិ… តែត្រូវសងវិញមួយជំនាន់ម្នាក់។ បួននាក់។ បីនាក់សងរួចហើយ… ប៉ាពូ ហើយនិងបងស្រីពូ។",
    clip: 10.59,
    seconds: 15.45,
    chunks: [
      {
        en: "In 1910 my grandfather, Chea, made a bargain with the guardian of the land.",
        km: "កាលឆ្នាំ១៩១០ តាទួតជាបានធ្វើកិច្ចសន្យាជាមួយអ្នកតាម្ចាស់ដីនេះ។",
        at: 0,
      },
      {
        en: "Our lives, and a fortune, for a price: one of us from each generation.",
        km: "ដូរយកជីវិត និងទ្រព្យសម្បត្តិ… តែត្រូវសងវិញមួយជំនាន់ម្នាក់។",
        at: 4.45,
      },
      {
        en: "Four lives. Three have been paid. My father. My sister.",
        km: "បួននាក់។ បីនាក់សងរួចហើយ… ប៉ាពូ ហើយនិងបងស្រីពូ។",
        at: 7.66,
      },
    ],
  },
  "E1-A2-05-3": {
    id: "E1-A2-05-3",
    asset: "vo_village_km_E1-A2-05-3",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "On the seventh night after my death, it will come to collect what is owed. Break the seals before then. There are five. The first is in my chest. Its key I gave to the water jars below the house. The key to my desk is where the ancestors keep watch.",
    km: "ដល់យប់ទីប្រាំពីរក្រោយពូស្លាប់ គាត់នឹងមកទារបំណុលចុងក្រោយ។ ត្រូវបំបែកត្រាទាំងអស់មុនថ្ងៃហ្នឹងមកដល់។ មានត្រាប្រាំ។ ត្រាទីមួយនៅក្នុងហិបពូ។ កូនសោហិប ពូលាក់ក្នុងពាងទឹកក្រោមផ្ទះ។ ឯកូនសោតុ នៅកន្លែងដូនតាចាំយាម។",
    clip: 12.94,
    seconds: 20.55,
    chunks: [
      {
        en: "On the seventh night after my death, it will come to collect what is owed.",
        km: "ដល់យប់ទីប្រាំពីរក្រោយពូស្លាប់ គាត់នឹងមកទារបំណុលចុងក្រោយ។",
        at: 0,
      },
      {
        en: "Break the seals before then. There are five.",
        km: "ត្រូវបំបែកត្រាទាំងអស់មុនថ្ងៃហ្នឹងមកដល់។ មានត្រាប្រាំ។",
        at: 3.52,
      },
      {
        en: "The first is in my chest. Its key I gave to the water jars below the house.",
        km: "ត្រាទីមួយនៅក្នុងហិបពូ។ កូនសោហិប ពូលាក់ក្នុងពាងទឹកក្រោមផ្ទះ។",
        at: 7.15,
      },
      {
        en: "The key to my desk is where the ancestors keep watch.",
        km: "ឯកូនសោតុ នៅកន្លែងដូនតាចាំយាម។",
        at: 10.88,
      },
    ],
  },
  "E1-A2-05-4": {
    id: "E1-A2-05-4",
    asset: "vo_village_km_E1-A2-05-4",
    speaker: "Sok",
    wave: "act2",
    acoustic: "gramophone",
    text: "I tried to begin. If you are hearing this, I failed. Forgive me. Forgive me for all of it.",
    km: "ពូប្រឹងចាប់ផ្ដើមហើយ… បើឮសំឡេងនេះ មានន័យថាពូធ្វើអត់ទាន់ទេ។ សុំទោសផង… ពូសុំទោសគ្រប់យ៉ាង។",
    clip: 5.74,
    seconds: 8,
    chunks: [
      {
        en: "I tried to begin. If you are hearing this, I failed.",
        km: "ពូប្រឹងចាប់ផ្ដើមហើយ… បើឮសំឡេងនេះ មានន័យថាពូធ្វើអត់ទាន់ទេ។",
        at: 0,
      },
      { en: "Forgive me. Forgive me for all of it.", km: "សុំទោសផង… ពូសុំទោសគ្រប់យ៉ាង។", at: 3.94 },
    ],
  },
  "E1-A2-06-HIDE": {
    id: "E1-A2-06-HIDE",
    asset: "vo_village_km_E1-A2-06-HIDE",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Footsteps right outside the door… quick, hide in a wardrobe and kill the lamp!",
    km: "ឮសំឡេងជើងនៅខាងក្រៅទ្វារហើយ… ប្រញាប់ពួនក្នុងទូ ហើយពន្លត់ចង្កៀងភ្លាម!",
    clip: 4.43,
    seconds: 6.04,
    chunks: [
      {
        en: "Footsteps right outside the door… quick, hide in a wardrobe and kill the lamp!",
        km: "ឮសំឡេងជើងនៅខាងក្រៅទ្វារហើយ… ប្រញាប់ពួនក្នុងទូ ហើយពន្លត់ចង្កៀងភ្លាម!",
        at: 0,
      },
    ],
  },
  "E1-A2-06-WHISPER": {
    id: "E1-A2-06-WHISPER",
    asset: "vo_village_km_E1-A2-06-WHISPER",
    speaker: "White Ghost",
    wave: "act2",
    acoustic: "supernatural",
    text: "…Is someone in there? Do you remember my name?",
    km: "…មានអ្នកណានៅខាងក្នុង? ឯងចាំឈ្មោះខ្ញុំទេ?",
    clip: 4.92,
    seconds: 5.22,
    chunks: [
      {
        en: "…Is someone in there? Do you remember my name?",
        km: "…មានអ្នកណានៅខាងក្នុង? ឯងចាំឈ្មោះខ្ញុំទេ?",
        at: 0,
      },
    ],
  },
  "E1-A2-08-ASH": {
    id: "E1-A2-08-ASH",
    asset: "vo_village_km_E1-A2-08-ASH",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Wait… why did all the incense ash drop at once? And the funeral portrait—did it just move?!",
    km: "អេ… ម៉េចផេះធូបជ្រុះព្រមគ្នាម្ល៉េះ? ហើយរូបថតសពពូសុខ—មិញដូចងាកមែន?!",
    clip: 4.11,
    seconds: 7.22,
    chunks: [
      {
        en: "Wait… why did all the incense ash drop at once? And the funeral portrait—did it just move?!",
        km: "អេ… ម៉េចផេះធូបជ្រុះព្រមគ្នាម្ល៉េះ? ហើយរូបថតសពពូសុខ—មិញដូចងាកមែន?!",
        at: 0,
      },
    ],
  },
  "E1-A2-09-1": {
    id: "E1-A2-09-1",
    asset: "vo_village_km_E1-A2-09-1",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "No… no, no, no…",
    km: "អត់ទេ… អត់ទេ អត់ទេ…",
    clip: 1.27,
    seconds: 2.12,
    chunks: [{ en: "No… no, no, no…", km: "អត់ទេ… អត់ទេ អត់ទេ…", at: 0 }],
  },
  "E1-A3-01-1": {
    id: "E1-A3-01-1",
    asset: "vo_village_km_E1-A3-01-1",
    speaker: "Sora",
    wave: "act2",
    acoustic: "close",
    text: "Oh no—the thread snapped!",
    km: "អូយ! អំបោះដាច់ហើយ!",
    clip: 1.58,
    seconds: 2.12,
    chunks: [{ en: "Oh no—the thread snapped!", km: "អូយ! អំបោះដាច់ហើយ!", at: 0 }],
  },
  "E1-A3-05-1": {
    id: "E1-A3-05-1",
    asset: "vo_village_km_E1-A3-05-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Grandfather's bronze token… This is the first seal.",
    km: "បន្តោងលង្ហិនលោកតា… នេះហើយត្រាទីមួយ។",
    clip: 2.93,
    seconds: 3.69,
    chunks: [
      { en: "Grandfather's bronze token…", km: "បន្តោងលង្ហិនលោកតា…", at: 0 },
      { en: "This is the first seal.", km: "នេះហើយត្រាទីមួយ។", at: 1.67 },
    ],
  },
  "E1-A3-06-2": {
    id: "E1-A3-06-2",
    asset: "vo_village_km_E1-A3-06-2",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "Wait… I closed this earlier, didn't I?",
    km: "អេ… មិញខ្ញុំបិទហើយតើ មែនទេ?",
    clip: 1.54,
    seconds: 3.3,
    chunks: [
      { en: "Wait… I closed this earlier, didn't I?", km: "អេ… មិញខ្ញុំបិទហើយតើ មែនទេ?", at: 0 },
    ],
  },
  "E1-A3-ESC-0": {
    id: "E1-A3-ESC-0",
    asset: "vo_village_km_E1-A3-ESC-0",
    speaker: "White Ghost",
    wave: "act3",
    acoustic: "supernatural",
    text: "WHY DID YOU KILL ME?! SAY MY NAME!!",
    km: "ហេតុអ្វីពួកឯងសម្លាប់ខ្ញុំ?! ហៅឈ្មោះខ្ញុំមក!!",
    clip: 4.94,
    seconds: 5.24,
    chunks: [
      {
        en: "WHY DID YOU KILL ME?! SAY MY NAME!!",
        km: "ហេតុអ្វីពួកឯងសម្លាប់ខ្ញុំ?! ហៅឈ្មោះខ្ញុំមក!!",
        at: 0,
      },
    ],
  },
  "E1-A3-ESC-1": {
    id: "E1-A3-ESC-1",
    asset: "vo_village_km_E1-A3-ESC-1",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "She knows I took it—run downstairs to the altar!",
    km: "នាងដឹងថាខ្ញុំយកហើយ—រត់ចុះទៅអាសនៈខាងក្រោមភ្លាម!",
    clip: 3.07,
    seconds: 4.08,
    chunks: [
      {
        en: "She knows I took it—run downstairs to the altar!",
        km: "នាងដឹងថាខ្ញុំយកហើយ—រត់ចុះទៅអាសនៈខាងក្រោមភ្លាម!",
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
    text: "I give it back… Everything Uncle Sok took, I return it all.",
    km: "ខ្ញុំសងវិញហើយ… អ្វីដែលពូសុខយក ខ្ញុំសងវិញទាំងអស់។",
    clip: 3.24,
    seconds: 5.26,
    chunks: [
      { en: "I give it back…", km: "ខ្ញុំសងវិញហើយ…", at: 0 },
      {
        en: "Everything Uncle Sok took, I return it all.",
        km: "អ្វីដែលពូសុខយក ខ្ញុំសងវិញទាំងអស់។",
        at: 1.45,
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
  "E1-A3-08-BROKEN": {
    id: "E1-A3-08-BROKEN",
    asset: "vo_village_km_E1-A3-08-BROKEN",
    speaker: "Sora",
    wave: "act3",
    acoustic: "close",
    text: "It cracked… the first seal is broken. I made it through the night…",
    km: "វាប្រេះបែកហើយ… ត្រាទីមួយបែកបាត់ហើយ។ ខ្ញុំឆ្លងផុតយប់នេះហើយ…",
    clip: 4.06,
    seconds: 5.65,
    chunks: [
      {
        en: "It cracked… the first seal is broken.",
        km: "វាប្រេះបែកហើយ… ត្រាទីមួយបែកបាត់ហើយ។",
        at: 0,
      },
      { en: "I made it through the night…", km: "ខ្ញុំឆ្លងផុតយប់នេះហើយ…", at: 2.62 },
    ],
  },
  "E1-R01-WAIT": {
    id: "E1-R01-WAIT",
    asset: "vo_village_km_E1-R01-WAIT",
    speaker: "Sora",
    wave: "dawn",
    acoustic: "outdoor",
    text: "Still no sign of Vuthy… I don't think he's coming.",
    km: "ចាំឡើងយូរហើយ អត់ឃើញបងវុទ្ធីមកសោះ… ប្រហែលបងអត់មកទេដឹង។",
    clip: 3.69,
    seconds: 4.47,
    chunks: [
      {
        en: "Still no sign of Vuthy… I don't think he's coming.",
        km: "ចាំឡើងយូរហើយ អត់ឃើញបងវុទ្ធីមកសោះ… ប្រហែលបងអត់មកទេដឹង។",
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
    km: "…ខ្ញុំ…",
    clip: 0.41,
    seconds: 1.9,
    chunks: [{ en: "…Me.", km: "…ខ្ញុំ…", at: 0 }],
  },
  "E1-R04-MAP": {
    id: "E1-R04-MAP",
    asset: "vo_village_km_E1-R04-MAP",
    speaker: "Sora",
    wave: "dawn",
    acoustic: "close",
    text: "Five seals along the river… one broken here at home. The next one is at the village pagoda.",
    km: "ត្រាប្រាំតាមដងទន្លេ… បែកមួយនៅផ្ទះនេះហើយ។ កន្លែងបន្ទាប់គឺវត្តភូមិ។",
    clip: 4.41,
    seconds: 7.61,
    chunks: [
      {
        en: "Five seals along the river… one broken here at home.",
        km: "ត្រាប្រាំតាមដងទន្លេ… បែកមួយនៅផ្ទះនេះហើយ។",
        at: 0,
      },
      { en: "The next one is at the village pagoda.", km: "កន្លែងបន្ទាប់គឺវត្តភូមិ។", at: 2.83 },
    ],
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
