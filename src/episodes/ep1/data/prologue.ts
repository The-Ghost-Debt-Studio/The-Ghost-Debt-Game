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
    text: "Sora… Sora, listen to Mom.",
    km: "សូរ៉ា… សូរ៉ា ស្ដាប់ម៉ាក់ណាកូន។",
    clip: 2.9,
    seconds: 3.6,
  },
  dream2: {
    id: "E1-P00-2",
    speaker: "Mom",
    text: "Don't go anywhere tonight… please, stay here. Don't go back to that house.",
    km: "យប់នេះកូនកុំទៅណាឱ្យសោះ… នៅទីនេះទៅកូន កុំត្រឡប់ទៅផ្ទះនោះវិញអី។",
    clip: 4.95,
    seconds: 5.8,
  },
  dream3: {
    id: "E1-P00-3",
    speaker: "Sora",
    text: "…Mom? Just a dream… I should check my desk.",
    km: "…ម៉ាក់? គ្រាន់តែយល់សប្ដិទេតើ… ទៅមើលតុសរសេរសិន។",
    clip: 3.76,
    seconds: 4.6,
  },
  letters: {
    id: "E1-P03-1",
    speaker: "Sora",
    text: "More letters from Grandma… I can't face them tonight.",
    km: "សំបុត្រយាយទៀតហើយ… យប់នេះខ្ញុំអត់ទាន់ហ៊ានបើកអានទេ។",
    clip: 3.63,
    seconds: 4.8,
  },
  call1: {
    id: "E1-P06-1",
    speaker: "Vuthy",
    text: "Hello, Sora! Is that you? Can you hear me?",
    km: "អាឡូ សូរ៉ា! សូរ៉ាមែនទេ? អូនឮបងអត់?",
    clip: 3.0,
    seconds: 3.8,
  },
  call2: {
    id: "E1-P06-2",
    speaker: "Sora",
    text: "Yeah, Vuthy! It's late—what happened?",
    km: "ចាសបងវុទ្ធី! យប់ស្មើនេះហើយ មានរឿងអីបង?",
    clip: 2.77,
    seconds: 3.4,
  },
  call3: {
    id: "E1-P06-3",
    speaker: "Vuthy",
    text: "My father's dead, Sora! Two days ago. Tonight's the third night—everyone in the village ran!",
    km: "ប៉ាបងស្លាប់ពីរថ្ងៃហើយសូរ៉ា! យប់នេះយប់ទីបី អ្នកភូមិរត់អស់ហើយ!",
    clip: 3.89,
    seconds: 5.4,
  },
  call4: {
    id: "E1-P06-4",
    speaker: "Sora",
    text: "Wait, what?! Uncle Sok died?! Hold on—what's that banging at the house?!",
    km: "ហ្អាស?! ពូសុខស្លាប់ហើយ?! ឈប់សិន សំឡេងអីគោះនៅផ្ទះហ្នឹងបង?!",
    clip: 4.34,
    seconds: 5.2,
  },
  call5: {
    id: "E1-P06-4b",
    speaker: "Vuthy",
    text: "He messed with the forest shrine… something's banging on the door outside! Hurry home right now, Sora!",
    km: "គាត់ទៅប៉ះអាសនៈក្នុងព្រៃ… មានអីមិនដឹងនៅគោះទ្វារផ្ទះ! អូនប្រញាប់មកផ្ទះវិញភ្លាមសូរ៉ា!",
    clip: 4.55,
    seconds: 6.2,
  },
  call6: {
    id: "E1-P06-4c",
    speaker: "Sora",
    text: "Vuthy! Can you hear me?! Hello?! Vuthy, answer me!",
    km: "បងវុទ្ធី! បងឮអូនអត់?! អាឡូ?! បងវុទ្ធី ឆ្លើយអូនផង!",
    clip: 3.89,
    seconds: 4.6,
  },
  afterCall: {
    id: "E1-P06-5",
    speaker: "Sora",
    text: "Something's terribly wrong at home… I have to get back to the village now.",
    km: "អត់កើតទេ ផ្ទះមានរឿងធំហើយ… ខ្ញុំត្រូវប្រញាប់ទៅភូមិឥឡូវនេះ។",
    clip: 4.17,
    seconds: 6.0,
  },
  letterRead: {
    id: "E1-P07-3",
    speaker: "Sora",
    text: "Don't answer if someone calls my name in the dark… Uncle Sok, what did you do?",
    km: "បើមានគេហៅឈ្មោះក្នុងទីងងឹត កុំឆ្លើយ… ពូសុខទៅធ្វើស្អីហ្នឹង?",
    clip: 4.01,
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
