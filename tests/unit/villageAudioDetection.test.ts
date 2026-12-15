import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assetByteSize } from "./lfsAsset";
import type { AudioSystem } from "@/audio/AudioSystem";
import { VillageAudio } from "@/episodes/ep1/audio/VillageAudio";

const AUDIO_DIR = resolve(process.cwd(), "public/assets/ep1/audio");

function makeAudioRig() {
  const loadedUrls: string[] = [];
  const sounds = new Map<
    string,
    {
      name: string;
      bus: string;
      volume: number;
      playbackRate: number;
      play: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
      spatial?: { position: Vector3; update: ReturnType<typeof vi.fn> };
    }
  >();

  const audio = {
    context: { sampleRate: 48000 },
    duckAmbience: vi.fn(),
    setAmbienceDuck: vi.fn(),
    buffer: vi.fn(() => ({ duration: 1.5 }) as unknown as AudioBuffer),
    load: vi.fn((urls: string[]) => {
      loadedUrls.push(...urls);
      return Promise.resolve({ duration: 1.5 } as unknown as AudioBuffer);
    }),
    sound: vi.fn((name: string, _buf: AudioBuffer, bus: string, volume: number) => {
      const s = {
        name,
        bus,
        volume,
        playbackRate: 1,
        play: vi.fn(),
        stop: vi.fn(),
        dispose: vi.fn(),
      };
      sounds.set(name, s);
      return Promise.resolve(s);
    }),
    spatialSound: vi.fn(
      (name: string, _buf: AudioBuffer, bus: string, pos: Vector3, opts?: { volume?: number }) => {
        const s = {
          name,
          bus,
          volume: opts?.volume ?? 0.8,
          playbackRate: 1,
          play: vi.fn(),
          stop: vi.fn(),
          dispose: vi.fn(),
          spatial: { position: pos.clone(), update: vi.fn() },
        };
        sounds.set(name, s);
        return Promise.resolve(s);
      },
    ),
  };

  return {
    audio: audio as unknown as AudioSystem,
    duckAmbience: audio.duckAmbience,
    loadedUrls,
    sounds,
  };
}

describe("VillageAudio horror SFX pools & unique Ghost-Spotted detection alert", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads the unique ghost-spotted stinger dry on the ui bus and replaces studio/car-mud horror clips", async () => {
    const rig = makeAudioRig();
    const va = new VillageAudio(rig.audio);
    await va.load();

    // Unique ghost-spotted detection stinger is dry on the "ui" bus (zero reverb mud / ducking).
    const detectedLayer = rig.sounds.get("village_scare_detected");
    expect(detectedLayer).toBeDefined();
    expect(detectedLayer?.bus).toBe("ui");
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_ghost_detected.ogg"))).toBe(true);

    // Village scare hit replaces the Studio telephone crash clip.
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_village_scare_hit.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_call_terror"))).toBe(false);

    // Clean dry house & wood-step pools no longer pull car mud splashes or studio double-reverb clips.
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_ghost_step_wood_1.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_knock_1.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_pound_1.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_taxi_mud_splash"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_knock"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_whisper"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_preay_whisper"))).toBe(false);
  });

  it("fires the unique ghost-spotted alert on detection/chase and enforces cooldown to prevent double-triggering", async () => {
    let nowMs = 10_000;
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);

    const rig = makeAudioRig();
    const va = new VillageAudio(rig.audio);
    await va.load();

    const detected = rig.sounds.get("village_scare_detected")!;
    va.playScare("krasueAlert", new Vector3(4, 2, 10));
    expect(detected.play).toHaveBeenCalledTimes(1);

    // Immediate escalation to chase within 2.4s must NOT double-blast the detection stinger.
    nowMs += 800;
    va.playScare("krasueChase", new Vector3(3, 2, 8));
    expect(detected.play).toHaveBeenCalledTimes(1);

    // After the 2.4s cooldown expires, a fresh ghost sighting triggers cleanly again.
    nowMs += 2600;
    va.playScare("detected", new Vector3(1, 1.5, -12));
    expect(detected.play).toHaveBeenCalledTimes(2);
  });

  it("ships non-empty .ogg and .m4a masters on disk for every new Episode 1 horror asset", () => {
    const assets = [
      "sfx_ep1_ghost_detected",
      "amb_ep1_krasue_flight",
      "sfx_ep1_krasue_laugh_1",
      "sfx_ep1_krasue_laugh_4",
      "sfx_ep1_krasue_hiss_1",
      "sfx_ep1_krasue_alert",
      "sfx_ep1_krasue_cackle",
      "sfx_ep1_krasue_pass",
      "sfx_ep1_krasue_feed",
      "sfx_ep1_krasue_recoil",
      "sfx_ep1_krasue_caught",
      "sfx_ep1_ghost_step_wood_1",
      "sfx_ep1_ghost_step_mud_1",
      "sfx_ep1_ghost_glide",
      "sfx_ep1_village_scare_hit",
      "sfx_ep1_house_knock_1",
      "sfx_ep1_house_pound_1",
      "sfx_ep1_house_creak_1",
      "sfx_ep1_house_tap_1",
      "sfx_ep1_ghost_approach_house",
      "sfx_ep1_ghost_approach_under",
    ];
    for (const name of assets) {
      for (const ext of ["ogg", "m4a"]) {
        const full = resolve(AUDIO_DIR, `${name}.${ext}`);
        expect(existsSync(full), `Missing ${name}.${ext}`).toBe(true);
        expect(assetByteSize(full), `Empty ${name}.${ext}`).toBeGreaterThan(1000);
      }
    }
    for (const removed of [
      "sfx_ep1_preay_whisper_1",
      "sfx_ep1_preay_whisper_2",
      "sfx_ep1_studio_whisper_1",
      "vo_village_km_E1-A2-06-WHISPER",
      "vo_village_km_E1-A3-07-2",
      "vo_dark_call_dc_fu_ghost_1",
    ]) {
      for (const ext of ["ogg", "m4a"]) {
        expect(existsSync(resolve(AUDIO_DIR, `${removed}.${ext}`)), `${removed}.${ext}`).toBe(
          false,
        );
      }
    }
  });
});
