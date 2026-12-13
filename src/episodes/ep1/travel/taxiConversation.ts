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
    text: "Man, the rain's flooded the road. Someone waiting up for you tonight?",
    km: "អូយ… ភ្លៀងលិចផ្លូវអស់ហើយក្មួយ! យប់ស្មើនេះ មានអ្នកចាំនៅផ្ទះអត់ហ្នឹង?",
    seconds: 4.8,
    voice: 1,
    clip: 3.53,
    envelope: "594147670396924832888740000000650388676764095606793675100",
  },
  {
    at: 7.0,
    speaker: "Sora",
    text: "Yeah, Uncle… Vuthy called sounding terrified. I have to get to Uncle Sok's tonight.",
    km: "ចាសពូ… មិញបងខ្ញុំខលមក សំឡេងគាត់ដូចភ័យណាស់។ ខ្ញុំត្រូវប្រញាប់ទៅផ្ទះពូសុខយប់នេះ។",
    seconds: 5.0,
    voice: 1,
    clip: 4.82,
  },
  {
    at: 12.2,
    speaker: "Driver",
    text: "Uncle Sok's place? I drove mourners to his funeral this morning.",
    km: "ហ្អា ផ្ទះពូសុខមែនទេក្មួយ? ព្រឹកមិញពូទើបដឹកគេទៅបុណ្យសពនៅហ្នឹងតើ។",
    seconds: 4.3,
    voice: 2,
    clip: 3.47,
    envelope: "59008355463725127873000000421633509353294585192866055542",
  },
  {
    at: 16.6,
    speaker: "Sora",
    text: "Every shop on the road is shut… everything looks so different.",
    km: "តូបតាមផ្លូវបិទស្ងាត់អស់ហើយ… ខានមកភូមិយូរ មើលទៅប្លែកភ្នែកណាស់ពូ។",
    seconds: 4.4,
    voice: 2,
    clip: 3.87,
  },
  {
    at: 21.1,
    speaker: "Driver",
    text: "Past the shops the trees close in. Same old road as always.",
    km: "អឺ… ផុតពីតូបមក ព្រៃដុះគ្របផ្លូវជិតអស់ហើយក្មួយ តែផ្លូវនេះនៅដដែលហ្នឹង។",
    seconds: 4.65,
    voice: 3,
    clip: 4.53,
    envelope: "5973000000037031079238137170460372628666007674100000049518685748597532100",
  },
  {
    at: 25.8,
    speaker: "Sora",
    text: "Wait, Uncle… why do you keep looking into the trees?",
    km: "អេ ពូ… ម៉េចពូចេះតែងាកមើលចូលក្នុងព្រៃម្ល៉េះ?",
    seconds: 3.5,
    voice: 3,
    clip: 2.32,
  },
  {
    at: 29.4,
    speaker: "Driver",
    text: "Nobody waits by these trees in this weather. Not anyone living.",
    km: "ភ្លៀងផ្គរស្មើនេះហើយ… អត់មានមនុស្សរស់ណាមកឈរក្បែរផ្លូវនេះទេក្មួយ។",
    seconds: 5.0,
    voice: 4,
    clip: 4.27,
    envelope: "000000038309703966443000000009059557585887406538806864078530005886100",
  },
  {
    at: 34.6,
    speaker: "Sora",
    text: "Wait… what do you mean?",
    km: "ហ្អាស? ពូនិយាយហ្នឹងបានន័យថាម៉េច?",
    seconds: 2.4,
    voice: 4,
    clip: 1.75,
  },
  {
    at: 39.5,
    speaker: "Sora",
    text: "Whoa, Uncle! A woman in white just ran across the road!",
    km: "អូយពូ! មិញពូឃើញអត់?! មនុស្សស្រីស្លៀកសឆ្លងកាត់មុខឡានមិញហ្នឹង!",
    seconds: 4.2,
    voice: 5,
    clip: 4.09,
  },
  {
    at: 43.76,
    speaker: "Driver",
    text: "That's the old stupas! Keep your eyes forward—don't speak to it!",
    km: "ដល់ចេតិយចាស់ហើយក្មួយ! មើលតែទៅមុខទៅ កុំមាត់ កុំហៅវាឱ្យសោះ!",
    seconds: 4.4,
    voice: 5,
    clip: 3.73,
    envelope: "395171606361277640000001894446823605388000055905427536713930",
  },
  {
    at: 48.85,
    speaker: "Sora",
    text: "Someone was in the mirror… wait, there's nobody behind us!",
    km: "ពូ… ក្នុងកញ្ចក់មិញដូចមានគេអង្គុយ តែងាកទៅក្រោយអត់មានអ្នកណាសោះ!",
    seconds: 3.75,
    voice: 6,
    clip: 3.27,
  },
  {
    at: 52.7,
    speaker: "Driver",
    text: "Don't look back! Keep your lamp covered until you're inside.",
    km: "កុំងាកមើលទៀតក្មួយ! គ្របចង្កៀងទុកសិនទៅ ទាល់តែចូលដល់ក្នុងផ្ទះ។",
    seconds: 4.0,
    voice: 6,
    clip: 3.3,
    envelope: "27882480770268630000196052781390263717863669435107620",
  },
  {
    at: 65.2,
    speaker: "Driver",
    text: "I can't go further. Follow the flooded path ahead—and stay quiet!",
    km: "ពូអត់ហ៊ានចូលទៀតទេក្មួយ… ដើរតាមផ្លូវទឹកខាងមុខនេះទៅដល់ហើយ កុំមាត់ឮៗណា!",
    seconds: 4.7,
    voice: 7,
    clip: 4.26,
    envelope: "495831762781705642000017818928815532166547377951000097565927837574200",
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
