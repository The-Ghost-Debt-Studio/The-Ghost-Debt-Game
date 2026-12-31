/**
 * Prologue content (Episode 1 Beat Sheet, section 3.1; Script, section 3.1):
 * the items Sora packs, her lines and Vuthy's call, and the timing of the
 * scripted beats. English is the master text; Khmer voice and subtitles follow.
 */

/** The starting kit (P04): the door stays shut until Sora has all four. */
export const KIT = ["satchel", "sketchbook", "matches", "lamp"] as const;

/** Matches in the first box (Beat Sheet, section 5: "Start with 10"). */
export const STARTING_MATCHES = 10;

export interface Line {
  id: string;
  speaker: string;
  text: string;
  /** Optional natural spoken Khmer subtitle matching a recorded voice take. */
  km?: string;
  /** Optional mastered audio clip duration in seconds. */
  clip?: number;
  /** Seconds on screen (covers both spoken clip and comfortable reading speed). */
  seconds: number;
}

export interface StudioLine extends Line {
  speaker: "Sora" | "Vuthy" | "Mom";
  km: string;
  clip: number;
}

/** Localizes Studio speaker labels for English and Khmer subtitle modes. */
export function studioSpeakerName(speaker: StudioLine["speaker"], lang: string): string {
  if (lang !== "km") return speaker;
  if (speaker === "Vuthy") return "បងវុទ្ធី";
  if (speaker === "Mom") return "ម៉ាក់";
  return "សូរ៉ា";
}

/** Recorded Khmer voice URLs for a Studio dialogue line (Opus first, AAC for iOS/Safari). */
export function studioVoiceUrls(id: string): string[] {
  const base = `assets/ep1/audio/vo_studio_km_${id}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

/** Natural, conversational Studio lines (opening dream + core beats + exploration reactions). */
export const LINES = {
  dream1: {
    id: "E1-P00-1",
    speaker: "Mom",
    text: "Sora… Sora, please listen to Mom.",
    km: "សូរ៉ា… សូរ៉ាកូន ស្ដាប់ម៉ាក់សិនណា។",
    clip: 3.93,
    seconds: 4.5,
  },
  dream2: {
    id: "E1-P00-2",
    speaker: "Mom",
    text: "Your life is in danger… please don't go back there.",
    km: "កូនកំពុងមានគ្រោះថ្នាក់ដល់ជីវិតហើយ កូនកុំត្រឡប់ទៅទីនោះវិញអី។",
    clip: 5.57,
    seconds: 6.2,
  },
  dream3: {
    id: "E1-P00-3",
    speaker: "Sora",
    text: "…Mom, is that you? It was only a dream…",
    km: "…ម៉ាក់មែនទេ? តាមពិតគ្រាន់តែយល់សប្ដិសោះ…។",
    clip: 2.75,
    seconds: 3.6,
  },
  letters: {
    id: "E1-P03-1",
    speaker: "Sora",
    text: "More letters from home… I just can't open them tonight.",
    km: "សំបុត្រពីស្រុកផ្ញើមកទៀតហើយ… យប់នេះខ្ញុំអត់ទាន់ហ៊ានបើកអានទេ។",
    clip: 4.06,
    seconds: 4.8,
  },
  call1: {
    id: "E1-P06-1",
    speaker: "Vuthy",
    text: "Hello! Sora, is that you? Can you hear me?",
    km: "អាឡូ! សូរ៉ាមែនទេហ្នឹង? អូនឮបងនិយាយអត់?",
    clip: 2.73,
    seconds: 3.6,
  },
  call2: {
    id: "E1-P06-2",
    speaker: "Sora",
    text: "Yeah, I hear you! It's so late—what's wrong?",
    km: "ចាស ឮហើយបង! យប់ស្មើនេះហើយ មានរឿងអីហ្នឹងបង?",
    clip: 3.17,
    seconds: 3.9,
  },
  call3: {
    id: "E1-P06-3",
    speaker: "Vuthy",
    text: "My father died two days ago, Sora! Tonight's the third night—everyone in the village ran because a woman's ghost is haunting us!",
    km: "ប៉ាបងស្លាប់ពីរថ្ងៃហើយសូរ៉ា! យប់នេះយប់ទីបីហើយ អ្នកភូមិរត់អស់ហើយ ព្រោះមានវិញ្ញាណនារីម្នាក់តាមលងបន្លាច!",
    clip: 7.07,
    seconds: 8.2,
  },
  call4: {
    id: "E1-P06-4",
    speaker: "Sora",
    text: "What?! Uncle Sok is dead?! Hold on—what's that noise at the house?",
    km: "ថាម៉េច! ពូសុខស្លាប់បាត់ហើយ?! ឈប់សិនបង… សំឡេងអីគេនៅផ្ទះហ្នឹង?",
    clip: 4.12,
    seconds: 4.9,
  },
  call5: {
    id: "E1-P06-4b",
    speaker: "Vuthy",
    text: "A few days ago he took a box from the shrine deep in the forest… Now something is haunting our family! Hurry home right now, Sora!",
    km: "ប៉ុន្មានថ្ងៃមុនគាត់ទៅយកប្រអប់មួយ នៅខ្ទមអ្នកតាក្នុងព្រៃជ្រៅ… ពេលនេះមានអ្វីមិនដឹងកំពុងតាមយាយីនិងលងបន្លាចគ្រួសារយើង! អូនប្រញាប់មកផ្ទះវិញភ្លាមមកសូរ៉ា!",
    clip: 9.4,
    seconds: 10.2,
  },
  call6: {
    id: "E1-P06-4c",
    speaker: "Sora",
    text: "Vuthy! Can you hear me?! Hello?! Vuthy, answer me!",
    km: "បងវុទ្ធី! ឮអត់បង?! អាឡូ?! បងវុទ្ធី ឆ្លើយមកបង!",
    clip: 3.93,
    seconds: 4.6,
  },
  afterCall: {
    id: "E1-P06-5",
    speaker: "Sora",
    text: "Something's terribly wrong at home… I have to rush back to the village right now.",
    km: "អត់កើតទេ នៅផ្ទះមានរឿងធំហើយ… ខ្ញុំត្រូវប្រញាប់ទៅស្រុកឥឡូវហ្នឹង។",
    clip: 4.27,
    seconds: 5.6,
  },
  letterRead: {
    id: "E1-P07-3",
    speaker: "Sora",
    text: "Don't answer if someone calls my name in the dark… Uncle Sok, what did you do?",
    km: "បើមានគេហៅឈ្មោះក្នុងទីងងឹត កុំឆ្លើយ… ពូសុខទៅធ្វើស្អីហ្នឹង?",
    clip: 3.98,
    seconds: 5.8,
  },
} satisfies Record<string, StudioLine>;

/** Seconds between scripted beats. */
export const TIMING = {
  /** P01: pencil hints appear if the player hasn't looked or moved by then. */
  idleHint: 3,
  /** Checkpoint CP1: the carriage arrives at the village at 11:30 PM. */
  cp1Clock: "23:30",
};

/** Sketchbook entry the ink blot writes (P05). */
export const INK_BLOT_ENTRY = "SB-01";
