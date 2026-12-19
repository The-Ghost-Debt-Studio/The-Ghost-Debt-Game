#!/usr/bin/env node
/**
 * Generates src/episodes/ep1/data/villageDialogue.ts from
 * art-source/audio/ep1/village-km.json + art-source/audio/ep1/village-km-timings.json.
 * Falls back to clean estimated timings if village-km-timings.json is partial or absent.
 *
 * A take with `"voiced": false` is written but not recorded yet: the game shows its subtitle
 * in silence. Once its .ogg and .m4a are in public/assets/ep1/audio, take the flag out and run
 * this again.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const MANIFEST_PATH = resolve(ROOT, "art-source/audio/ep1/village-km.json");
const TIMINGS_PATH = resolve(ROOT, "art-source/audio/ep1/village-km-timings.json");
const OUT_PATH = resolve(ROOT, "src/episodes/ep1/data/villageDialogue.ts");

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
const timings = existsSync(TIMINGS_PATH)
  ? Object.fromEntries(
      (JSON.parse(readFileSync(TIMINGS_PATH, "utf8")).takes ?? []).map((t) => [t.id, t]),
    )
  : {};

function estimateTiming(take) {
  const chunks = [];
  let cursor = 0;
  for (let i = 0; i < take.segments.length; i++) {
    const seg = take.segments[i];
    chunks.push({ en: seg.en, km: seg.km, at: Number(cursor.toFixed(2)) });
    const words = seg.en.split(/\s+/).filter(Boolean).length;
    cursor += Math.max(1.2, words / 2.6);
    if (i < take.segments.length - 1) cursor += 0.26;
  }
  const clip = Number(cursor.toFixed(2));
  const enFull = take.segments.map((s) => s.en).join(" ");
  const words = enFull.split(/\s+/).filter(Boolean).length;
  const seconds = Number(Math.max(clip + 0.3, Math.max(1.9, words / 2.55 + 0.55)).toFixed(2));
  return { clip, seconds, chunks };
}

const entries = manifest.takes.map((take) => {
  const timed = take.voiced === false ? undefined : timings[take.id];
  const fallback = estimateTiming(take);
  const enFull = take.segments.map((s) => s.en).join(" ");
  const kmFull = take.segments.map((s) => s.km).join(" ");
  const clip = timed?.clip ?? fallback.clip;
  const seconds = timed?.seconds ?? fallback.seconds;
  const chunks = timed?.chunks ?? fallback.chunks;
  return {
    id: take.id,
    asset: take.asset,
    speaker: take.speaker,
    wave: take.wave,
    acoustic: take.acoustic,
    voiced: take.voiced !== false,
    text: enFull,
    km: kmFull,
    clip,
    seconds,
    chunks,
  };
});

const lines = [
  "/**",
  " * Episode 1 Village dialogue catalog (Acts I–III, puzzles, Krasue, Sok's gramophone, Dawn).",
  " * Auto-synced with mastered Khmer voice durations and per-sentence subtitle cues via",
  " * tools/audio/sync-village-dialogue.mjs from art-source/audio/ep1/village-km.json.",
  " */",
  "",
  "export type VillageSpeaker =",
  '  | "Sora"',
  '  | "Driver"',
  '  | "Yay Mey · Phone"',
  '  | "Vuthy · Phone"',
  '  | "Vuthy"',
  '  | "Sok"',
  '  | "Presence"',
  '  | "White Ghost"',
  '  | "Chanthou"',
  '  | "Neak Ta";',
  "",
  'export type VillageVoiceWave = "arrival" | "act1" | "act2" | "act3" | "dawn";',
  'export type VillageAcoustic = "close" | "outdoor" | "phone" | "gramophone" | "whisper" | "supernatural";',
  "",
  "export interface VillageChunk {",
  "  readonly en: string;",
  "  readonly km: string;",
  "  /** Exact start time (seconds from audio start) when this sentence begins. */",
  "  readonly at: number;",
  "}",
  "",
  "export interface VillageLine {",
  "  readonly id: string;",
  "  readonly asset: string;",
  "  readonly speaker: VillageSpeaker;",
  "  readonly wave: VillageVoiceWave;",
  "  readonly acoustic: VillageAcoustic;",
  "  /** False while a line is written but not recorded: its subtitle plays in silence. */",
  "  readonly voiced?: false;",
  "  /** Natural conversational English subtitle. */",
  "  readonly text: string;",
  "  /** Natural conversational Khmer subtitle matching the spoken voice take. */",
  "  readonly km: string;",
  "  /** Mastered audio clip duration in seconds. */",
  "  readonly clip: number;",
  "  /** Total on-screen duration in seconds (>= clip, comfortable reading pace). */",
  "  readonly seconds: number;",
  "  /** Per-sentence timestamps synced to the mastered voice waveform. */",
  "  readonly chunks: readonly VillageChunk[];",
  "}",
  "",
  "/** Localizes Episode 1 Village speaker labels for English and Khmer subtitle modes. */",
  "export function villageSpeakerName(speaker: VillageSpeaker, lang: string): string {",
  '  if (lang !== "km") return speaker;',
  "  switch (speaker) {",
  '    case "Sora":',
  '      return "សូរ៉ា";',
  '    case "Driver":',
  '      return "អ្នកបើកតាក់ស៊ី";',
  '    case "Yay Mey · Phone":',
  '      return "យាយម៉ី · ទូរស័ព្ទ";',
  '    case "Vuthy · Phone":',
  '      return "វុទ្ធី · ទូរស័ព្ទ";',
  '    case "Vuthy":',
  '      return "វុទ្ធី";',
  '    case "Sok":',
  '      return "ពូសុខ";',
  '    case "Presence":',
  '      return "សំឡេងខ្សឹប";',
  '    case "White Ghost":',
  '      return "ព្រាយស";',
  '    case "Chanthou":',
  '      return "ចាន់ធូ";',
  '    case "Neak Ta":',
  '      return "អ្នកតា";',
  "  }",
  "}",
  "",
  "/** Recorded Khmer voice URLs (Opus first, AAC fallback for Safari/iOS). */",
  "export function villageVoiceUrls(asset: string): string[] {",
  "  const base = `assets/ep1/audio/${asset}`;",
  "  return [`${base}.ogg`, `${base}.m4a`];",
  "}",
  "",
  "export const VILLAGE_DIALOGUE = {",
];

for (const e of entries) {
  lines.push(`  ${JSON.stringify(e.id)}: {`);
  lines.push(`    id: ${JSON.stringify(e.id)},`);
  lines.push(`    asset: ${JSON.stringify(e.asset)},`);
  lines.push(`    speaker: ${JSON.stringify(e.speaker)},`);
  lines.push(`    wave: ${JSON.stringify(e.wave)},`);
  lines.push(`    acoustic: ${JSON.stringify(e.acoustic)},`);
  if (!e.voiced) lines.push(`    voiced: false,`);
  lines.push(`    text: ${JSON.stringify(e.text)},`);
  lines.push(`    km: ${JSON.stringify(e.km)},`);
  lines.push(`    clip: ${e.clip},`);
  lines.push(`    seconds: ${e.seconds},`);
  lines.push(`    chunks: [`);
  for (const c of e.chunks) {
    lines.push(`      { en: ${JSON.stringify(c.en)}, km: ${JSON.stringify(c.km)}, at: ${c.at} },`);
  }
  lines.push(`    ],`);
  lines.push(`  },`);
}

lines.push("} as const satisfies Record<string, VillageLine>;");
lines.push("");
lines.push("export type VillageLineId = keyof typeof VILLAGE_DIALOGUE;");
lines.push("");
lines.push("/** Sok's four gramophone paragraphs with synced Khmer/English sentence cues. */");
lines.push("export const SOK_RECORDING_LINES: readonly VillageLine[] = [");
lines.push('  VILLAGE_DIALOGUE["E1-A2-05-1"],');
lines.push('  VILLAGE_DIALOGUE["E1-A2-05-2"],');
lines.push('  VILLAGE_DIALOGUE["E1-A2-05-3"],');
lines.push('  VILLAGE_DIALOGUE["E1-A2-05-4"],');
lines.push("];");
lines.push("");

writeFileSync(OUT_PATH, lines.join("\n"), "utf8");
const syncedCount = entries.filter((e) => e.id in timings).length;
console.log(
  `Wrote ${OUT_PATH} (${entries.length} lines; ${syncedCount}/${entries.length} with measured audio timings).`,
);
