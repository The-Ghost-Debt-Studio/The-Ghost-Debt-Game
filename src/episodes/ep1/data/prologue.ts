/**
 * Prologue content (Episode 1 Beat Sheet, section 3.1; Script, section 3.1):
 * the items Sora packs, her lines and Yay Mey's call, and the timing of the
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
  speaker: "Sora" | "Yay Mey";
  km: string;
  clip: number;
}

/** Localizes Studio speaker labels for English and Khmer subtitle modes. */
export function studioSpeakerName(speaker: StudioLine["speaker"], lang: string): string {
  if (lang !== "km") return speaker;
  return speaker === "Yay Mey" ? "យាយម៉ី" : "សូរ៉ា";
}

/** Recorded Khmer voice URLs for a Studio dialogue line (Opus first, AAC for iOS/Safari). */
export function studioVoiceUrls(id: string): string[] {
  const base = `assets/ep1/audio/vo_studio_km_${id}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

/** Natural, conversational Studio lines (core beats + non-blocking exploration reactions). */
export const LINES = {
  letters: {
    id: "E1-P03-1",
    speaker: "Sora",
    text: "More letters from Yay… I just can't bring myself to open them tonight.",
    km: "សំបុត្រយាយទៀតហើយ… យប់នេះ ខ្ញុំអត់ទាន់ហ៊ានបើកអានទេ។",
    clip: 3.33,
    seconds: 4.73,
  },
  call1: {
    id: "E1-P06-1",
    speaker: "Yay Mey",
    text: "Hello… Sora… is that you? Sweetheart, can you hear me?",
    km: "អាឡូ… សូរ៉ា… សូរ៉ាចៅមែនទេ? ឮយាយនិយាយអត់ចៅអើយ?",
    clip: 5.02,
    seconds: 5.27,
  },
  call2: {
    id: "E1-P06-2",
    speaker: "Sora",
    text: "Yes, Yay, I hear you… what's wrong? It's so late—why is your voice shaking?",
    km: "ចាសយាយ! ឮតើ… មានរឿងអីហ្នឹងយាយ? យប់ស្មើនេះហើយ ម៉េចសំឡេងយាយញ័រអ៊ីចឹង?",
    clip: 4.72,
    seconds: 5.09,
  },
  call3: {
    id: "E1-P06-3",
    speaker: "Yay Mey",
    text: "Child… come home right now! Uncle Sok broke it… it's inside the house—",
    km: "ចៅអើយ… មកផ្ទះវិញភ្លាមមកចៅ! ពូសុខធ្វើឱ្យវាបែកហើយ… វាចូលមកដល់ក្នុងផ្ទះហើយ—",
    clip: 6.47,
    seconds: 6.61,
  },
  call4: {
    id: "E1-P06-4",
    speaker: "Sora",
    text: "Hello, Yay?! Can you hear me? Yay… answer me!",
    km: "អាឡូយាយ! យាយឮចៅអត់?! យាយ… ឆ្លើយចៅផងយាយ!",
    clip: 3.54,
    seconds: 3.79,
  },
  afterCall: {
    id: "E1-P06-5",
    speaker: "Sora",
    text: "No… I have to get back to the village tonight.",
    km: "អត់កើតទេ… ខ្ញុំត្រូវប្រញាប់ទៅផ្ទះយប់នេះតែម្ដង។",
    clip: 3.24,
    seconds: 3.64,
  },
  lampLit: {
    id: "E1-P07-1",
    speaker: "Sora",
    text: "Okay… at least I can see my way now.",
    km: "អឺ… បានហើយ យ៉ាងណាក៏ភ្លឺគ្រាន់មើលផ្លូវដែរ។",
    clip: 2.26,
    seconds: 3.27,
  },
  fareFound: {
    id: "E1-P07-2",
    speaker: "Sora",
    text: "Good, my savings are still here… enough for a taxi out to the village.",
    km: "ល្អណាស់ លុយនៅហ្នឹងតើ… ល្មមថ្លៃតាក់ស៊ីទៅភូមិហើយ។",
    clip: 3.19,
    seconds: 5.09,
  },
  letterRead: {
    id: "E1-P07-3",
    speaker: "Sora",
    text: "Don't answer if someone calls my name in the dark… Uncle Sok, what did you do?",
    km: "បើមានគេហៅឈ្មោះក្នុងទីងងឹត កុំឆ្លើយ… ពូសុខទៅធ្វើស្អីហ្នឹង?",
    clip: 3.73,
    seconds: 5.82,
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
