import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { describe, expect, it, vi } from "vitest";
import { assetByteSize } from "./lfsAsset";
import type { Game } from "@/core/Game";
import { SOK_RECORDING } from "@/episodes/ep1/data/investigation";
import {
  SOK_RECORDING_LINES,
  VILLAGE_DIALOGUE,
  villageSpeakerName,
  villageVoiceUrls,
  type VillageLine,
  type VillageSpeaker,
} from "@/episodes/ep1/data/villageDialogue";
import type { VillageAudio } from "@/episodes/ep1/audio/VillageAudio";
import { VillageVoice } from "@/episodes/ep1/audio/VillageVoice";

const AUDIO_DIR = resolve(process.cwd(), "public");
const KHMER_RE = /[\u1780-\u17FF]/;
const UI_ARTIFACT_RE = /\([A-Z]\)|\(\d+ of \d+|\[[A-Z]\]|Press /;

function makeVoiceRig(options: { silence?: boolean; audio?: boolean } = {}) {
  let active = false;
  let audioTime = 10;
  const createdSounds: Array<{
    name: string;
    spatial: boolean;
    play: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    volume: number;
  }> = [];

  const duckAmbience = vi.fn();
  const hide = vi.fn(() => {
    active = false;
  });

  const sayCalls: Array<{
    speaker: string;
    text: string;
    seconds: number;
    sync?: { chunks?: readonly { text: string; at: number }[]; elapsed?: () => number | null };
    resolve: () => void;
  }> = [];

  const say = vi.fn(
    (
      speaker: string,
      text: string,
      seconds: number,
      sync?: { chunks?: readonly { text: string; at: number }[]; elapsed?: () => number | null },
    ) => {
      active = true;
      return new Promise<void>((resolve) => {
        sayCalls.push({
          speaker,
          text,
          seconds,
          sync,
          resolve: () => {
            active = false;
            resolve();
          },
        });
      });
    },
  );

  const audio =
    options.audio === false
      ? null
      : {
          context: {
            state: "running",
            get currentTime() {
              return audioTime;
            },
          },
          load: vi.fn((_urls: string[]) =>
            Promise.resolve({ duration: 2.5 } as unknown as AudioBuffer),
          ),
          sound: vi.fn((name: string, _buf: AudioBuffer, _bus: string, volume: number) => {
            const s = {
              name,
              spatial: false,
              play: vi.fn(),
              stop: vi.fn(),
              dispose: vi.fn(),
              volume,
            };
            createdSounds.push(s);
            return Promise.resolve(s);
          }),
          spatialSound: vi.fn(
            (
              name: string,
              _buf: AudioBuffer,
              _bus: string,
              _pos: Vector3,
              opts: { volume?: number },
            ) => {
              const s = {
                name,
                play: vi.fn(),
                stop: vi.fn(),
                dispose: vi.fn(),
                volume: opts.volume ?? 1,
                spatial: { update: vi.fn() },
              };
              createdSounds.push({
                name: s.name,
                spatial: true,
                play: s.play,
                stop: s.stop,
                dispose: s.dispose,
                volume: s.volume,
              });
              return Promise.resolve(s);
            },
          ),
          duckAmbience,
        };

  const game = {
    audio,
    scene: { isDisposed: false },
    subtitles: {
      get active() {
        return active;
      },
      say,
      hide,
    },
  } as unknown as Game;

  const villageAudio = {
    silence: options.silence ?? false,
  } as unknown as VillageAudio;

  const voice = new VillageVoice(game, villageAudio);
  return {
    voice,
    game,
    villageAudio,
    audio,
    duckAmbience,
    say,
    hide,
    sayCalls,
    createdSounds,
    setAudioTime: (t: number) => {
      audioTime = t;
    },
  };
}

const isVoiced = (line: VillageLine) => line.voiced !== false;

describe("Episode 1 Village dialogue catalog", () => {
  const lines = Object.values(VILLAGE_DIALOGUE);

  it("ships complete bilingual copy with synced audio assets for every voiced village line", () => {
    expect(lines.length).toBe(109);
    for (const removed of [
      "E1-A1-02-HOME",
      "E1-S0-NOODLE",
      "E1-S1-COFFEE",
      "E1-S2-MOTO",
      "E1-S5-BARBER-SHADOW",
      "E1-V05-CROWBAR",
      "E1-V08-SEAT-EMPTY",
      "E1-G01-WELL",
      "E1-G07-JARFACE",
      "E1-A2-06-WHISPER",
      "E1-A3-07-2",
    ]) {
      expect((VILLAGE_DIALOGUE as Record<string, unknown>)[removed]).toBeUndefined();
    }
    for (const id of [
      "E1-V08-NEAKTA-SHOUT",
      "E1-G08-WHY-KILL",
      "E1-G09-ROAD-BLACKOUT",
      "E1-G09-ROAD-SORA",
      "E1-A3-ESC-0",
      "E1-CH-TAILOR",
      "E1-CH-WELL-WHISPER",
      "E1-CH-WELL-EARLY",
      "E1-CH-WELL-WAIT",
      "E1-CH-FUNERAL-GHOST",
      "E1-CH-FUNERAL-SORA",
      "E1-CH-YAYMEY",
      "E1-CH-LOOM",
      "E1-CH-NAME-FOUND",
      "E1-CH-PREDAWN-CALL",
      "E1-CH-PREDAWN-SORA",
      "E1-CH-WELL-WRONG-KANHA",
      "E1-CH-WELL-WRONG-OTHER",
      "E1-CH-END-SORA1",
      "E1-CH-END-CHANTHOU",
      "E1-CH-END-SORA2",
      "E1-K07-ROOF-SCARE",
    ] as const) {
      expect(VILLAGE_DIALOGUE[id]).toBeDefined();
      expect(isVoiced(VILLAGE_DIALOGUE[id])).toBe(true);
    }
    expect(VILLAGE_DIALOGUE["E1-V08-NEAKTA"].km).toBe("អូយ… មិញស្អីគេហ្នឹង?! សងគាត់វិញ… សងអីទៅ?");
    expect(VILLAGE_DIALOGUE["E1-V08-NEAKTA"].km).not.toContain("ខ្ញុំអត់ដែលឃើញគាត់ផង");
    for (const line of lines) {
      expect(line.text.trim().length).toBeGreaterThan(0);
      expect(line.km.trim().length).toBeGreaterThan(0);
      expect(line.km).toMatch(KHMER_RE);
      expect(line.text).not.toMatch(UI_ARTIFACT_RE);
      expect(line.km).not.toMatch(UI_ARTIFACT_RE);

      expect(line.clip).toBeGreaterThan(0);
      expect(line.seconds).toBeGreaterThanOrEqual(line.clip);
      expect(line.chunks.length).toBeGreaterThanOrEqual(1);
      expect(line.chunks[0].at).toBe(0);

      for (let i = 0; i < line.chunks.length; i++) {
        const chunk = line.chunks[i];
        expect(chunk.en.trim().length).toBeGreaterThan(0);
        expect(chunk.km.trim().length).toBeGreaterThan(0);
        expect(chunk.at).toBeLessThan(line.clip);
        if (i > 0) expect(chunk.at).toBeGreaterThan(line.chunks[i - 1].at);
      }

      // Written, but waiting to be recorded: subtitles only.
      if (!isVoiced(line)) continue;
      for (const rel of villageVoiceUrls(line.asset)) {
        const full = resolve(AUDIO_DIR, rel);
        expect(existsSync(full), `Missing audio asset ${rel}`).toBe(true);
        expect(assetByteSize(full), `Empty audio asset ${rel}`).toBeGreaterThan(1000);
      }
    }
  });

  it("voices every village line with Vuthy reporting on the phone (zero Mak Yey voice lines)", () => {
    expect(lines.filter((line) => !isVoiced(line))).toEqual([]);
    expect(lines.filter((line) => (line.speaker as string) === "Yay Mey · Phone")).toEqual([]);
    expect(lines.filter((line) => line.speaker === "Vuthy · Phone").length).toBe(10);
  });

  it("keeps Sok's gramophone English chunks aligned with SOK_RECORDING", () => {
    expect(SOK_RECORDING_LINES.length).toBe(SOK_RECORDING.length);
    for (let i = 0; i < SOK_RECORDING.length; i++) {
      const line = SOK_RECORDING_LINES[i];
      expect(line.speaker).toBe("Sok");
      expect(line.acoustic).toBe("gramophone");
      expect(line.text).toBe(SOK_RECORDING[i]);
      expect(line.chunks.map((c) => c.en).join(" ")).toBe(SOK_RECORDING[i]);
    }
  });

  it("localizes every village speaker label into Khmer", () => {
    const speakers: VillageSpeaker[] = [
      "Sora",
      "Driver",
      "Yay Mey · Phone",
      "Vuthy · Phone",
      "Vuthy",
      "Sok",
      "Presence",
      "White Ghost",
      "Chanthou",
      "Neak Ta",
    ];
    for (const speaker of speakers) {
      expect(villageSpeakerName(speaker, "en")).toBe(speaker);
      const km = villageSpeakerName(speaker, "km");
      expect(km).not.toBe(speaker);
      expect(km).toMatch(KHMER_RE);
    }
  });
});

describe("VillageVoice runtime player", () => {
  it("plays voice with audio-clock-synced chunks and gently ducks ambience", async () => {
    const r = makeVoiceRig();
    const p = r.voice.say("E1-A1-03-1");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));

    expect(r.createdSounds).toHaveLength(1);
    expect(r.createdSounds[0].play).toHaveBeenCalledTimes(1);
    expect(r.createdSounds[0].volume).toBeLessThanOrEqual(0.9);
    expect(r.duckAmbience).toHaveBeenCalledWith(0.7, 0.18);

    const call = r.sayCalls[0];
    expect(call.speaker).toBe("Vuthy · Phone");
    // Subtitle display time stays tightly locked to the spoken clip length when audio plays.
    expect(call.seconds).toBeLessThanOrEqual(VILLAGE_DIALOGUE["E1-A1-03-1"].clip + 0.35);
    expect(call.sync?.chunks?.length).toBe(VILLAGE_DIALOGUE["E1-A1-03-1"].chunks.length);
    expect(call.sync?.elapsed?.()).toBe(0);
    r.setAudioTime(12.25);
    expect(call.sync?.elapsed?.()).toBeCloseTo(2.25, 4);

    call.resolve();
    await p;
    expect(r.duckAmbience).toHaveBeenLastCalledWith(1, 0.45);
  });

  it("does not override VillageAudio.silence horror sound vacuum", async () => {
    const r = makeVoiceRig({ silence: true });
    const p = r.voice.say("E1-A3-07-1");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.duckAmbience).not.toHaveBeenCalled();
    r.sayCalls[0].resolve();
    await p;
    expect(r.duckAmbience).not.toHaveBeenCalled();
  });

  it("queues overlapping lines sequentially so two voices never play at once, and supports urgent interrupt", async () => {
    const r = makeVoiceRig();
    const first = r.voice.say("E1-G08-WHY-KILL", { position: new Vector3(1, 1.5, 2) });
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.createdSounds[0].spatial).toBe(true);

    // Yielding call skips while a line is active.
    await r.voice.say("E1-V08-NEAKTA", { yieldIfActive: true });
    expect(r.sayCalls.length).toBe(1);

    // Normal second call queues cleanly without stopping or overlapping the active line.
    const queued = r.voice.say("E1-A1-01-GATE", { cooldownSeconds: 10 });
    await Promise.resolve();
    expect(r.sayCalls.length).toBe(1);
    expect(r.createdSounds).toHaveLength(1);
    expect(r.createdSounds[0].stop).not.toHaveBeenCalled();

    // Once the first line finishes, the queued line starts cleanly after the breath gap.
    r.sayCalls[0].resolve();
    await first;
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(2), { timeout: 1000 });
    expect(r.sayCalls[1].text).toBe(VILLAGE_DIALOGUE["E1-A1-01-GATE"].text);

    // Urgent interrupt cuts the active line cleanly and starts immediately.
    const urgent = r.voice.say("E1-V09-COMB", { interrupt: true, cooldownSeconds: 10 });
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(3));
    expect(r.createdSounds[1].stop).toHaveBeenCalled();

    r.sayCalls[1].resolve();
    r.sayCalls[2].resolve();
    await Promise.all([queued, urgent]);

    // Immediate repeat inside cooldown window is suppressed.
    await r.voice.say("E1-V09-COMB", { cooldownSeconds: 10 });
    expect(r.sayCalls.length).toBe(3);
  });

  it("blocks speech cleanly while isBlocked() is true and exposes speaking state", async () => {
    const r = makeVoiceRig();
    expect(r.voice.speaking).toBe(false);
    r.voice.isBlocked = () => true;
    await r.voice.say("E1-A1-03-1");
    expect(r.sayCalls.length).toBe(0);
    expect(r.createdSounds.length).toBe(0);

    r.voice.isBlocked = () => false;
    const p = r.voice.say("E1-A1-03-1");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.voice.speaking).toBe(true);
    r.sayCalls[0].resolve();
    await p;
    expect(r.voice.speaking).toBe(false);
  });

  it("plays voiced White Ghost chase scream with audio and preserves key copy", async () => {
    const r = makeVoiceRig();
    await r.voice.preload("act3");
    const asked = () => r.audio!.load.mock.calls.flat(2).map(String);
    expect(asked().some((url) => url.includes("E1-A3-ESC-0"))).toBe(true);
    const p = r.voice.say("E1-A3-ESC-0");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.sayCalls[0].text).toContain("WHY DID YOU KILL ME");
    expect(r.createdSounds).toHaveLength(1);
    r.sayCalls[0].resolve();
    await p;
  });

  it("shows a line marked voiced:false in silence without requesting audio", async () => {
    const r = makeVoiceRig();
    const target = VILLAGE_DIALOGUE["E1-A1-01-GATE"] as unknown as { voiced?: false };
    target.voiced = false;
    try {
      const p = r.voice.say("E1-A1-01-GATE");
      await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
      expect(r.audio!.load).not.toHaveBeenCalled();
      expect(r.createdSounds).toHaveLength(0);
      r.sayCalls[0].resolve();
      await p;
    } finally {
      delete target.voiced;
    }
  });

  it("honors delaySeconds so ghost SFX finishes first and keeps follow-up lines queued in order", async () => {
    const r = makeVoiceRig();
    const first = r.voice.say("E1-A3-ESC-0", { interrupt: true, delaySeconds: 0.08 });
    const second = r.voice.say("E1-A3-ESC-1");
    // Immediately after scheduling, neither line has started speaking yet.
    await Promise.resolve();
    expect(r.sayCalls.length).toBe(0);

    // After the delay elapses, the ghost scream starts first while Sora waits behind it.
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1), { timeout: 600 });
    expect(r.sayCalls[0].text).toBe(VILLAGE_DIALOGUE["E1-A3-ESC-0"].text);

    r.sayCalls[0].resolve();
    await first;
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(2), { timeout: 600 });
    expect(r.sayCalls[1].text).toBe(VILLAGE_DIALOGUE["E1-A3-ESC-1"].text);
    r.sayCalls[1].resolve();
    await second;
  });

  it("falls back cleanly to timed subtitles when audio is unavailable and stops cleanly", async () => {
    const r = makeVoiceRig({ audio: false });
    const p = r.voice.say("E1-A1-01-GATE");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.sayCalls[0].text).toBe(VILLAGE_DIALOGUE["E1-A1-01-GATE"].text);
    r.voice.stop(true);
    expect(r.hide).toHaveBeenCalledTimes(1);
    r.sayCalls[0].resolve();
    await p;
  });
});
