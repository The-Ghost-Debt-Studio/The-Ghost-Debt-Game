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
 * Beat 1 (the white-dress woman crossing at 38.2 s) and Beat 3 (the window rush,
 * thump, scrape, and glass face at 57.5–60.8 s). Both speakers carry authentic
 * Khmer voice takes, bilingual subtitles, and 16 Hz driver lip-sync envelopes.
 */
export const TAXI_CONVERSATION: readonly TaxiLine[] = [
  {
    at: 2.0,
    speaker: "Driver",
    text: "Rain's already flooded the ruts. Someone waiting up for you out there?",
    km: "អូយ… ភ្លៀងលិចផ្លូវអស់ហើយក្មួយអើយ! យប់ស្មើនេះ មានអ្នកចាំនៅផ្ទះអត់ហ្នឹង?",
    seconds: 4.8,
    voice: 1,
    clip: 3.74,
    envelope: "799730000059576039785560176881100000880079436650886048972100",
  },
  {
    at: 7.0,
    speaker: "Sora",
    text: "My grandmother called—she sounded terrified. I have to get to Uncle Sok's.",
    km: "ចាសពូ… មិញយាយខ្ញុំទូរស័ព្ទមក សំឡេងគាត់ដូចភ័យណាស់។ ខ្ញុំត្រូវប្រញាប់ទៅផ្ទះពូសុខយប់នេះហើយ។",
    seconds: 5.0,
    voice: 1,
    clip: 4.83,
  },
  {
    at: 12.2,
    speaker: "Driver",
    text: "Uncle Sok's? I drove mourners out to his funeral just this morning.",
    km: "ហ្អេ ផ្ទះពូសុខអ្ហេក្មួយ? ព្រឹកមិញពូទើបដឹកគេទៅបុណ្យសពនៅហ្នឹងតើ។",
    seconds: 4.2,
    voice: 2,
    clip: 3.37,
    envelope: "890890629757217930000008439316489060195707349167532431",
  },
  {
    at: 16.6,
    speaker: "Sora",
    text: "Every stall along the road is shut… everything looks so different.",
    km: "តូបតាមផ្លូវបិទស្ងាត់ជ្រៀបអស់ហើយ… ខានមកភូមិយូរ មើលទៅប្លែកភ្នែកណាស់ពូ។",
    seconds: 4.3,
    voice: 2,
    clip: 4.04,
  },
  {
    at: 21.1,
    speaker: "Driver",
    text: "Past the shops, the jungle closes right in. The road hasn't changed.",
    km: "អឺ… ផុតពីតូបមក ព្រៃដុះគ្របផ្លូវជិតអស់ហើយក្មួយ តែផ្លូវនេះនៅដដែលហ្នឹង។",
    seconds: 4.5,
    voice: 3,
    clip: 3.13,
    envelope: "463000005802697809895590790408253066444977795995510",
  },
  {
    at: 25.8,
    speaker: "Sora",
    text: "Wait… why do you keep looking into the trees?",
    km: "អេ ពូ… ម៉េចពូចេះតែងាកមើលចូលក្នុងព្រៃអ៊ីចឹង?",
    seconds: 3.4,
    voice: 3,
    clip: 3.1,
  },
  {
    at: 29.4,
    speaker: "Driver",
    text: "Nobody waits by these trees in this weather. Not anyone living.",
    km: "ភ្លៀងផ្គរស្មើនេះហើយ… អត់មានមនុស្សរស់ណាគេមកឈរចាំក្បែរផ្លូវនេះទេក្មួយ។",
    seconds: 5.0,
    voice: 4,
    clip: 3.85,
    envelope: "02960099117754144310069367666465833552186882197198409701467420",
  },
  {
    at: 34.6,
    speaker: "Sora",
    text: "Wait—what do you mean?",
    km: "ហ្អាស? ពូនិយាយអ៊ីចឹងបានន័យថាម៉េច?",
    seconds: 2.2,
    voice: 4,
    clip: 1.92,
  },
  {
    at: 39.5,
    speaker: "Sora",
    text: "Someone in white crossed in front of us! Did you see her?!",
    km: "អូយពូ! មិញពូឃើញអត់?! មនុស្សស្រីស្លៀកសឆ្លងកាត់មុខឡានមិញហ្នឹង!",
    seconds: 4.2,
    voice: 5,
    clip: 4.0,
  },
  {
    at: 43.9,
    speaker: "Driver",
    text: "Those are the old stupas. Keep your eyes forward—don't call to it!",
    km: "ដល់ចេតិយចាស់ហើយក្មួយ! មើលតែទៅមុខទៅ កុំមាត់ កុំហៅវាឱ្យសោះ!",
    seconds: 4.6,
    voice: 5,
    clip: 3.2,
    envelope: "5981898658173026851000017959476740786677062646980860",
  },
  {
    at: 48.7,
    speaker: "Sora",
    text: "Someone was in the mirror… wait, there's nobody behind us.",
    km: "ពូ… ក្នុងកញ្ចក់មិញដូចមានគេអង្គុយ តែងាកទៅក្រោយអត់មានអ្នកណាសោះ!",
    seconds: 3.9,
    voice: 6,
    clip: 3.61,
  },
  {
    at: 52.7,
    speaker: "Driver",
    text: "Don't look back! Keep your lamp covered until you're inside.",
    km: "កុំងាកមើលទៀតក្មួយ! គ្របចង្កៀងទុកសិនទៅ ទាល់តែចូលដល់ក្នុងផ្ទះ។",
    seconds: 3.8,
    voice: 6,
    clip: 3.38,
    envelope: "8869629946113763000006960525508305415098458969045107500",
  },
  {
    at: 61.3,
    speaker: "Sora",
    text: "She was right at my window! Take me to the house!",
    km: "ពូ! មិញវានៅជាប់កញ្ចក់ជិតខ្ញុំហ្នឹង! ពូជូនខ្ញុំដល់ផ្ទះតែម្ដងបានអត់?",
    seconds: 3.8,
    voice: 7,
    clip: 3.67,
  },
  {
    at: 65.2,
    speaker: "Driver",
    text: "I can't go any further. Follow the flooded path—don't make a sound.",
    km: "ពូអត់ហ៊ានចូលទៀតទេក្មួយអើយ… ដើរតាមផ្លូវទឹកនេះទៅដល់ហើយ កុំមាត់ឮៗណា!",
    seconds: 4.7,
    voice: 7,
    clip: 3.75,
    envelope: "799347289675600565631000008965924837342289345083870423427730",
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
