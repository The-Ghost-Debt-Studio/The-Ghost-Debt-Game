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
    text: "Rain's flooded the whole road… somebody still up waiting for you?",
    km: "អូយ… ភ្លៀងលិចផ្លូវអស់ហើយក្មួយអើយ! យប់ជ្រៅប៉ុណ្ណេះ មានអ្នកចាំនៅផ្ទះអត់ហ្នឹង?",
    seconds: 3.95,
    voice: 1,
    clip: 3.61,
    envelope: "4770268670383817429779530000001704976465154618772097936520",
  },
  {
    at: 6.7,
    speaker: "Sora",
    text: "My brother called sounding terrified… I have to reach Uncle Sok's tonight.",
    km: "ចាសពូ… មិញបងវុទ្ធីខលមក ដូចភ័យណាស់។ ខ្ញុំត្រូវទៅផ្ទះពូសុខយប់ហ្នឹងហ្មង។",
    seconds: 4.65,
    voice: 1,
    clip: 4.35,
  },
  {
    at: 12.0,
    speaker: "Driver",
    text: "Wait—Uncle Sok's? I drove folks to his funeral this morning…",
    km: "ហ្អាស? ផ្ទះពូសុខហ្នឹងហ្អេសក្មួយ? ព្រឹកមិញពូទើបដឹកគេទៅបុណ្យគាត់តើ…",
    seconds: 4.05,
    voice: 2,
    clip: 3.72,
    envelope: "383000039337062554301577620000066265053393609362841920555200",
  },
  {
    at: 16.5,
    speaker: "Sora",
    text: "Yeah… why is every single shop along here shut dead quiet?",
    km: "ចាសពូ… ហ្នឹងហើយបានខ្ញុំប្រញាប់មក។ តែម៉េចតូបតាមផ្លូវបិទស្ងាត់ឈឹងអ៊ីចឹង?",
    seconds: 4.3,
    voice: 2,
    clip: 4.0,
  },
  {
    at: 21.2,
    speaker: "Driver",
    text: "Folks lock up early lately… gets pitch dark past these trees.",
    km: "មួយរយៈនេះ គេបិទតូបលឿនណាស់ក្មួយ… ផុតពីនេះទៅព្រៃងងឹតឈឹងហើយ។",
    seconds: 3.75,
    voice: 3,
    clip: 3.42,
    envelope: "2994766436522927863167652000000701453546956730654566200",
  },
  {
    at: 25.8,
    speaker: "Sora",
    text: "Uncle… why do you keep looking into the trees?",
    km: "អេ ពូ… ម៉េចពូចេះតែងាកមើលចូលព្រៃអ៊ីចឹង?",
    seconds: 3.15,
    voice: 3,
    clip: 2.18,
  },
  {
    at: 29.4,
    speaker: "Driver",
    text: "Nobody waits out in this weather… at least, nobody living.",
    km: "ភ្លៀងផ្គរប៉ុណ្ណេះហើយក្មួយ… អត់មានមនុស្សរស់ណាមកឈរចាំតាមផ្លូវហ្នឹងទេ។",
    seconds: 3.75,
    voice: 4,
    clip: 3.44,
    envelope: "0493097755253156641000008546667494797165781962765187510",
  },
  {
    at: 34.4,
    speaker: "Sora",
    text: "Wait… what do you mean by that?",
    km: "ហ្អាស? ពូនិយាយហ្នឹងម៉េចវិញ…?",
    seconds: 2.45,
    voice: 4,
    clip: 1.34,
  },
  {
    at: 39.4,
    speaker: "Sora",
    text: "Uncle, stop! A woman in white just floated across the road!",
    km: "អូយពូ! ឈប់សិន!! ស្រីស្លៀកសម្នាក់អណ្តែតកាត់មុខឡានមិញហ្នឹង!",
    seconds: 4.1,
    voice: 5,
    clip: 3.87,
  },
  {
    at: 43.8,
    speaker: "Driver",
    text: "The old stupas! Keep your eyes forward—don't say a word!",
    km: "កំពុងកាត់ចេតិយចាស់ហើយក្មួយ! មើលតែទៅមុខទៅ កុំមាត់ឱ្យសោះ!",
    seconds: 3.35,
    voice: 5,
    clip: 2.91,
    envelope: "34491916565564427775100018907079609156754036200",
  },
  {
    at: 48.85,
    speaker: "Sora",
    text: "Someone was in the mirror… I looked back, nobody's there!",
    km: "ពូ! មិញក្នុងកញ្ចក់មានគេអង្គុយខាងក្រោយ… តែងាកទៅអត់មានអ្នកណាសោះ!",
    seconds: 3.85,
    voice: 6,
    clip: 3.6,
  },
  {
    at: 52.8,
    speaker: "Driver",
    text: "Don't turn around! Cover that lamp till you're inside.",
    km: "កុំងាកក្រោយទៀតក្មួយ! គ្របចង្កៀងលើភ្លៅហ្នឹងឱ្យជិត ទាល់តែចូលដល់ក្នុងផ្ទះ។",
    seconds: 3.85,
    voice: 6,
    clip: 3.55,
    envelope: "575522972501444200008905326572077648070693608794273138510",
  },
  {
    at: 65.2,
    speaker: "Driver",
    text: "I can't go further. Take the flooded path ahead—stay quiet!",
    km: "ពូអត់ហ៊ានបើកចូលទៀតទេក្មួយ… ដើរតាមផ្លូវទឹកខាងមុខហ្នឹងទៅ កុំមាត់ឮៗណា!",
    seconds: 4.3,
    voice: 7,
    clip: 3.97,
    envelope: "5467276792891505149663000000991871635225623530945498196485874100",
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
