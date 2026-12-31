export interface TaxiLine {
  at: number;
  speaker: "Sora" | "Driver";
  text: string;
  /** Natural Khmer subtitle matching the spoken Khmer voice take. */
  km?: string;
  seconds: number;
  /** The speaker's Khmer take number and its duration in seconds. */
  voice: number;
  clip: number;
  /** 16 Hz vowel-band speech loudness envelope ('0'..'9') extracted from the mastered driver voice. */
  envelope?: string;
}

/** Envelope sample rate (frames per second) for audio-synced driver lip-sync. */
export const TAXI_ENVELOPE_HZ = 16;

/** Sample the audio-synced loudness envelope (0..1) at `offsetSeconds` into a line, or null if absent. */
export function sampleVoiceEnvelope(line: TaxiLine, offsetSeconds: number): number | null {
  const env = line.envelope;
  if (!env || offsetSeconds < 0 || offsetSeconds > line.clip) return null;
  const f = offsetSeconds * TAXI_ENVELOPE_HZ;
  const i0 = Math.floor(f);
  if (i0 >= env.length) return 0;
  const i1 = Math.min(env.length - 1, i0 + 1);
  const frac = f - i0;
  const v0 = (env.charCodeAt(i0) - 48) / 9;
  const v1 = (env.charCodeAt(i1) - 48) / 9;
  return Math.max(0, Math.min(1, v0 + (v1 - v0) * frac));
}

/**
 * The road-synced exchange on the way to the village: leaves pure silence around
 * Beat 1 (the white-dress woman crossing at 37.8 s) and the final approach to the
 * flooded village drop-off. Both speakers carry authentic Khmer voice takes,
 * bilingual subtitles, and 16 Hz driver lip-sync envelopes.
 */
export const TAXI_CONVERSATION: readonly TaxiLine[] = [
  {
    at: 2.0,
    speaker: "Driver",
    text: "Rain's flooded the road… someone still up waiting for you?",
    km: "អូយ… ភ្លៀងលិចផ្លូវអស់ហើយក្មួយអើយ! យប់ជ្រៅប៉ុណ្ណេះ មានអ្នកចាំនៅផ្ទះអត់ហ្នឹង?",
    seconds: 4.4,
    voice: 1,
    clip: 4.08,
    envelope: "499420000003866417775862477996200000007208857394777085730887367400",
  },
  {
    at: 6.7,
    speaker: "Sora",
    text: "My cousin sounded terrified… I have to reach Uncle Sok's tonight.",
    km: "ចាសពូ… បងវុទ្ធីទូរស័ព្ទមក ដូចភ័យណាស់។ ខ្ញុំត្រូវទៅផ្ទះពូសុខយប់ហ្នឹង។",
    seconds: 4.5,
    voice: 1,
    clip: 4.06,
  },
  {
    at: 11.7,
    speaker: "Driver",
    text: "What a coincidence… I just drove folks to his funeral this morning.",
    km: "ថាម៉េច ចៃដន្យណាស់? ព្រឹកមិញពូទើបដឹកគេទៅបុណ្យគាត់ហ្នឹង។",
    seconds: 4.3,
    voice: 2,
    clip: 3.05,
    envelope: "1878319569595000000561464357273360847383592773000",
  },
  {
    at: 16.4,
    speaker: "Sora",
    text: "Yeah, that's why I hurried… why are all the roadside shops shut?",
    km: "ចាសពូ… ហ្នឹងហើយបានប្រញាប់មក។ តែហេតុអ្វីតូបនៅតាមផ្លូវបិទស្ងាត់ឈឹងចឹង?",
    seconds: 4.45,
    voice: 2,
    clip: 4.15,
  },
  {
    at: 21.2,
    speaker: "Driver",
    text: "Folks close early these nights… I wonder what's going on.",
    km: "ប៉ុន្មានថ្ងៃនេះ គេបិទតូបលឿនណាស់ក្មួយ… ពូកំពុងតែឆ្ងល់មិនដឹងមានរឿងអី។",
    seconds: 4.3,
    voice: 3,
    clip: 4.01,
    envelope: "66784187743829178259895166972000000894527636138946284553775751000",
  },
  {
    at: 25.8,
    speaker: "Sora",
    text: "Uncle… why keep looking into the trees?",
    km: "ពូ… ម៉េចពូចេះតែងាកមើលចូលទៅក្នុងព្រៃចឹង?",
    seconds: 3.2,
    voice: 3,
    clip: 2.81,
  },
  {
    at: 29.4,
    speaker: "Driver",
    text: "Nobody waits out in this weather… at least, nobody living.",
    km: "ភ្លៀងផ្គរប៉ុណ្ណេះហើយក្មួយ… អត់មានមនុស្សរស់ណា មកឈរចាំតាមផ្លូវអ៊ីចឹងទេ។",
    seconds: 4.45,
    voice: 4,
    clip: 4.13,
    envelope: "116732178465637524898400000005826656767848975169287396386266696200",
  },
  {
    at: 34.4,
    speaker: "Sora",
    text: "Wait… what do you mean?",
    km: "ពូ… ពូចង់និយាយថាម៉េច…?",
    seconds: 2.45,
    voice: 4,
    clip: 1.93,
  },
  {
    at: 39.4,
    speaker: "Sora",
    text: "Uncle, stop! A woman in white just floated across the road!",
    km: "អូយពូ! ឈប់សិន! មិញមានស្រីស្លៀកស អណ្ដែតកាត់មុខឡាន!",
    seconds: 4.0,
    voice: 5,
    clip: 3.61,
  },
  {
    at: 43.8,
    speaker: "Driver",
    text: "The road past the old stupas is full of spirits! Keep your eyes forward—don't speak!",
    km: "ផ្លូវកាត់ចេតិយចាស់នេះសម្បូរអមនុស្សណាស់ក្មួយ! មើលតែទៅមុខទៅបានហើយ កុំមាត់!",
    seconds: 5.5,
    voice: 5,
    clip: 4.03,
    envelope: "06817308619519467252896856777247984000003886574718589748746697100",
  },
  {
    at: 63.5,
    speaker: "Driver",
    text: "I can't drive any further… Follow this flooded path ahead, you're almost there—don't forget your lamp.",
    km: "ពូអត់ហ៊ានបើកចូលទៀតទេក្មួយ… ដើរតាមផ្លូវនេះទៅមុខតិចទៅដល់ហើយ កុំភ្លេចបើកចង្កៀងផងក្មួយ។",
    seconds: 6.2,
    voice: 7,
    clip: 5.4,
    envelope:
      "495815852950783553736897400000588377515755175507346975876200006539278342495293267851000",
  },
];

/** Select from the ride clock, including on resume, without replaying missed lines. */
export function taxiConversationAt(seconds: number): (TaxiLine & { index: number }) | null {
  const index = TAXI_CONVERSATION.findIndex(
    (line) => seconds >= line.at && seconds < line.at + line.seconds,
  );
  return index < 0 ? null : { ...TAXI_CONVERSATION[index], index };
}

/** The speaker's recorded Khmer line, Opus first, AAC for Safari. */
export function taxiVoiceUrls(speaker: TaxiLine["speaker"], voice: number): string[] {
  const base = `assets/ep1/audio/vo_taxi_${speaker.toLowerCase()}_km_${voice}`;
  return [`${base}.ogg`, `${base}.m4a`];
}
