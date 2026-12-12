import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { describe, expect, it, vi } from "vitest";
import { isLfsPointer } from "./lfsAsset";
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

  it("ships complete bilingual copy with synced audio assets for every village line", () => {
    expect(lines.length).toBe(84);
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
        const bytes = isLfsPointer(full)
          ? Number(readFileSync(full, "utf8").match(/^size\s+(\d+)$/m)?.[1] ?? 0)
          : statSync(full).size;
        expect(bytes, `Empty audio asset ${rel}`).toBeGreaterThan(1000);
      }
    }
  });

  it("marks only the lines still waiting for a recording as silent", () => {
    expect(lines.filter((line) => !isVoiced(line)).map((line) => line.id)).toEqual([
      "E1-V09-COMB",
      "E1-V10-PHOTO",
      "E1-V11-HANGER",
      "E1-A3-ESC-2",
    ]);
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
    expect(r.duckAmbience).toHaveBeenCalledWith(0.7, 0.18);

    const call = r.sayCalls[0];
    expect(call.speaker).toBe("Yay Mey · Phone");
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

  it("stops overlapping speech cleanly, respects yieldIfActive and cooldowns, and handles HRTF whispers", async () => {
    const r = makeVoiceRig();
    const first = r.voice.say("E1-A3-07-2", { position: new Vector3(1, 1.5, 2) });
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.createdSounds[0].spatial).toBe(true);

    // Yielding call skips while a line is active.
    await r.voice.say("E1-V02-NOODLE", { yieldIfActive: true });
    expect(r.sayCalls.length).toBe(1);

    // Non-yielding call cuts and disposes the previous spatial whisper.
    const second = r.voice.say("E1-V03-BARBER-1", { cooldownSeconds: 10 });
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(2));
    expect(r.createdSounds[0].stop).toHaveBeenCalledTimes(1);
    expect(r.createdSounds[0].dispose).toHaveBeenCalledTimes(1);

    r.sayCalls[0].resolve();
    r.sayCalls[1].resolve();
    await Promise.all([first, second]);

    // Immediate repeat inside cooldown window is suppressed.
    await r.voice.say("E1-V03-BARBER-1", { cooldownSeconds: 10 });
    expect(r.sayCalls.length).toBe(2);
  });

  it("shows a line that is not recorded yet in silence, and asks for no audio", async () => {
    const r = makeVoiceRig();
    await r.voice.preload("act3");
    const asked = () => r.audio!.load.mock.calls.flat(2).map(String);
    expect(asked().length).toBeGreaterThan(0);
    const p = r.voice.say("E1-A3-ESC-2");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.sayCalls[0].text).toContain("She was afraid of him");
    expect(asked().some((url) => url.includes("E1-A3-ESC-2"))).toBe(false);
    expect(r.createdSounds).toHaveLength(0);
    r.sayCalls[0].resolve();
    await p;
  });

  it("falls back cleanly to timed subtitles when audio is unavailable and stops cleanly", async () => {
    const r = makeVoiceRig({ audio: false });
    const p = r.voice.say("E1-V02-NOODLE");
    await vi.waitFor(() => expect(r.sayCalls.length).toBe(1));
    expect(r.sayCalls[0].text).toBe(VILLAGE_DIALOGUE["E1-V02-NOODLE"].text);
    r.voice.stop(true);
    expect(r.hide).toHaveBeenCalledTimes(1);
    r.sayCalls[0].resolve();
    await p;
  });
});
