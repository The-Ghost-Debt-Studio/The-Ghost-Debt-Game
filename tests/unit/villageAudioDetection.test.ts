import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assetByteSize } from "./lfsAsset";
import type { AudioSystem } from "@/audio/AudioSystem";
import { Flags } from "@/core/Flags";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { NightLife } from "@/episodes/ep1/act1/NightLife";
import { VillageAudio } from "@/episodes/ep1/audio/VillageAudio";
import { SPEAKERS } from "@/episodes/ep1/data/villageHaunts";

const AUDIO_DIR = resolve(process.cwd(), "public/assets/ep1/audio");
const SHARED_AUDIO_DIR = resolve(process.cwd(), "public/assets/shared/audio");
const UI_AUDIO_DIR = resolve(process.cwd(), "public/assets/ui");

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

    // Unified Studio/Village jumpscare & universal dry ghost-catch layers replace legacy split clips.
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_ghost_jumpscare.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("assets/shared/audio/sfx_ghost_catch.ogg"))).toBe(
      true,
    );
    const caughtLayer = rig.sounds.get("village_scare_caught");
    expect(caughtLayer).toBeDefined();
    expect(caughtLayer?.bus).toBe("ui");
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_village_scare_hit"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_village_shock"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_village_stinger_low"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_krasue_caught"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_call_terror"))).toBe(false);

    // Haunted creaking/knocking wood slices power indoor footsteps, knocks, and wood creaks cleanly;
    // the crisp previous knock clips remain reserved exclusively for the barber shop's 4-knock clue.
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_wood_haunt_1.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_wood_haunt_4.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_knock_1.ogg"))).toBe(true);
    expect(rig.sounds.has("village_barberKnock_0_0")).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_pound_1.ogg"))).toBe(true);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_ghost_step_wood"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_house_creak"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_taxi_mud_splash"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_knock"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_studio_whisper"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_preay_whisper"))).toBe(false);
    expect(rig.loadedUrls.some((u) => u.includes("sfx_ep1_preay_breath"))).toBe(false);
  });

  it("plays the unified jumpscare on apparition/jumpscare and the universal catch sound on caught/krasueCaught", async () => {
    const rig = makeAudioRig();
    const va = new VillageAudio(rig.audio);
    await va.load();

    const jumpscare = rig.sounds.get("village_scare_jumpscare")!;
    const caught = rig.sounds.get("village_scare_caught")!;

    va.playScare("jumpscare", new Vector3(1, 2, -10));
    expect(jumpscare.play).toHaveBeenCalledTimes(1);
    expect(caught.play).not.toHaveBeenCalled();

    va.playScare("caught", new Vector3(1, 2, -10));
    expect(caught.play).toHaveBeenCalledTimes(1);

    va.playScare("krasueCaught", new Vector3(10, 2, 18));
    expect(caught.play).toHaveBeenCalledTimes(2);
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
      "amb_ep1_village_smot",
      "sfx_ep1_ghost_detected",
      "sfx_ep1_ghost_jumpscare",
      "sfx_ep1_village_female_crying",
      "sfx_ep1_village_wolf_howl",
      "sfx_ep1_house_knock_1",
      "sfx_ep1_house_knock_2",
      "sfx_ep1_house_knock_3",
      "sfx_ep1_house_wood_haunt_1",
      "sfx_ep1_house_wood_haunt_2",
      "sfx_ep1_house_wood_haunt_3",
      "sfx_ep1_house_wood_haunt_4",
      "sfx_ep1_house_wood_haunt_5",
      "sfx_ep1_house_wood_haunt_6",
      "amb_ep1_krasue_flight",
      "sfx_ep1_krasue_laugh_1",
      "sfx_ep1_krasue_laugh_4",
      "sfx_ep1_krasue_hiss_1",
      "sfx_ep1_krasue_alert",
      "sfx_ep1_krasue_cackle",
      "sfx_ep1_krasue_pass",
      "sfx_ep1_krasue_feed",
      "sfx_ep1_krasue_recoil",
      "sfx_ep1_ghost_step_mud_1",
      "sfx_ep1_ghost_glide",
      "sfx_ep1_house_pound_1",
      "sfx_ep1_house_tap_1",
      "sfx_ep1_ghost_steps_house",
      "sfx_ep1_ghost_steps_under",
    ];
    for (const name of assets) {
      for (const ext of ["ogg", "m4a"]) {
        const full = resolve(AUDIO_DIR, `${name}.${ext}`);
        expect(existsSync(full), `Missing ${name}.${ext}`).toBe(true);
        expect(assetByteSize(full), `Empty ${name}.${ext}`).toBeGreaterThan(1000);
      }
    }
    // Trimmed funeral Smot loop stays compact (< 900 KB per format instead of raw 17 MB source).
    for (const ext of ["ogg", "m4a"]) {
      const smotPath = resolve(AUDIO_DIR, `amb_ep1_village_smot.${ext}`);
      expect(assetByteSize(smotPath), `Compact amb_ep1_village_smot.${ext}`).toBeLessThan(900_000);
    }
    for (const [dir, name] of [
      [SHARED_AUDIO_DIR, "sfx_ghost_catch"],
      [UI_AUDIO_DIR, "mus_loading_dread"],
    ] as const) {
      for (const ext of ["ogg", "m4a"]) {
        const full = resolve(dir, `${name}.${ext}`);
        expect(existsSync(full), `Missing ${name}.${ext}`).toBe(true);
        expect(assetByteSize(full), `Empty ${name}.${ext}`).toBeGreaterThan(1000);
      }
    }
    // Trimmed funeral Smot loop stays compact (< 900 KB per format instead of raw 17 MB source).
    for (const ext of ["ogg", "m4a"]) {
      const smotPath = resolve(AUDIO_DIR, `amb_ep1_village_smot.${ext}`);
      expect(assetByteSize(smotPath), `Compact amb_ep1_village_smot.${ext}`).toBeLessThan(900_000);
    }
    for (const removed of [
      "sfx_ep1_village_scare_hit",
      "sfx_ep1_village_shock",
      "sfx_ep1_village_stinger_low",
      "sfx_ep1_krasue_caught",
      "sfx_ep1_house_creak_1",
      "sfx_ep1_house_creak_2",
      "sfx_ep1_house_creak_3",
      "sfx_ep1_ghost_step_wood_1",
      "sfx_ep1_ghost_step_wood_2",
      "sfx_ep1_ghost_step_wood_3",
      "sfx_ep1_ghost_step_wood_4",
      "sfx_ep1_studio_creak_1",
      "sfx_ep1_studio_creak_2",
      "sfx_ep1_studio_creak_3",
      "sfx_ep1_preay_whisper_1",
      "sfx_ep1_preay_whisper_2",
      "sfx_ep1_preay_breath_1",
      "sfx_ep1_preay_breath_2",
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

  it("spatializes Village funeral Smot at SPEAKERS, ducks under speech, and sags dead when power fails", async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const rig = makeAudioRig();
      const flags = new Flags();
      const game = {
        scene,
        audio: rig.audio,
        flags,
        camera: { globalPosition: new Vector3(0, 1.6, 10) },
        preset: { name: "high" },
        threatActive: false,
        cutscene: false,
      } as unknown as Game;
      const area = {
        level: { markers: new Map(), flames: new Map() },
      } as unknown as Area;

      let voiceActive = false;
      let speakerPower = 1;
      const night = new NightLife(game, area);
      night.isVoiceActive = () => voiceActive;
      night.getSpeakerPower = () => speakerPower;

      await night.makeSounds();

      const smot = rig.sounds.get("village_funeral_smot");
      expect(smot).toBeDefined();
      expect(smot?.bus).toBe("ambience");
      expect(smot?.spatial?.position.equals(SPEAKERS)).toBe(true);
      expect(smot?.play).toHaveBeenCalledTimes(1);
      expect(rig.loadedUrls.some((u) => u.includes("amb_ep1_village_smot.ogg"))).toBe(true);

      // Fades in smoothly during normal vigil playback.
      for (let i = 0; i < 60; i++) night.update(0.1);
      const normalLevel = smot!.volume;
      expect(normalLevel).toBeGreaterThan(0.28);
      expect(normalLevel).toBeLessThanOrEqual(0.35);

      // Ducks cleanly while Sora speaks or Uncle Sok's gramophone plays.
      voiceActive = true;
      for (let i = 0; i < 20; i++) night.update(0.1);
      expect(smot!.volume).toBeLessThan(normalLevel * 0.25);

      // Recovers once speech finishes.
      voiceActive = false;
      for (let i = 0; i < 60; i++) night.update(0.1);
      expect(smot!.volume).toBeGreaterThan(0.28);

      // Sags in pitch and volume during the VigilWrongness generator brownout.
      speakerPower = 0.45;
      night.update(0.05);
      expect(smot!.playbackRate).toBeLessThan(0.9);
      expect(smot!.volume).toBeLessThan(normalLevel * 0.6);

      // Cuts dead when the generator power hits 0.
      speakerPower = 0;
      night.update(0.05);
      expect(smot!.stop).toHaveBeenCalledTimes(1);
      expect(smot!.volume).toBe(0);

      // Restoring an earlier checkpoint before power failure resumes playback cleanly.
      speakerPower = 1;
      night.update(0.1);
      expect(smot!.play).toHaveBeenCalledTimes(2);
      expect(smot!.playbackRate).toBe(1);

      night.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
