import { describe, expect, it, vi } from "vitest";
import { SoundState } from "@babylonjs/core/AudioV2/soundState";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BUS_DEFAULTS, composeDuckFactor, type AudioSystem } from "@/audio/AudioSystem";
import { VillageAudio } from "@/episodes/ep1/audio/VillageAudio";

describe("AudioSystem mix balance and reliability helpers", () => {
  it("keeps background beds calm while letting haunted threats hit louder", () => {
    expect(BUS_DEFAULTS.ambience).toBeLessThanOrEqual(0.75);
    expect(BUS_DEFAULTS.room).toBeLessThanOrEqual(0.75);
    expect(BUS_DEFAULTS.music).toBeLessThanOrEqual(0.8);
    expect(BUS_DEFAULTS.voice).toBeGreaterThan(BUS_DEFAULTS.ambience);
    expect(BUS_DEFAULTS.threat).toBeGreaterThan(BUS_DEFAULTS.voice);
    expect(BUS_DEFAULTS.threat).toBeGreaterThanOrEqual(1.05);
  });

  it("composes independent ambience ducking channels via the deepest active duck", () => {
    expect(composeDuckFactor([])).toBe(1);
    expect(composeDuckFactor([0.7])).toBeCloseTo(0.7, 6);
    expect(composeDuckFactor([0.7, 0.05])).toBeCloseTo(0.05, 6);
    expect(composeDuckFactor([0.05, 0.7])).toBeCloseTo(0.05, 6);
    expect(composeDuckFactor([0, 0.4])).toBeCloseTo(0.02, 6);
    expect(composeDuckFactor([1.5, Number.NaN])).toBe(1);
  });

  it("uses named vacuum ducking in VillageAudio without clobbering voice ducking", () => {
    const setAmbienceDuck = vi.fn();
    const mockAudio = { setAmbienceDuck } as unknown as AudioSystem;
    const va = new VillageAudio(mockAudio);

    va.triggerVacuum(1.2, 0.06);
    expect(setAmbienceDuck).toHaveBeenCalledWith("vacuum", 0.06, 0.22);
    expect(va.silence).toBeGreaterThan(0.8);

    va.update(0.5);
    expect(va.silence).toBeGreaterThan(0.8);

    va.update(0.8);
    expect(va.silence).toBe(0);
    expect(setAmbienceDuck).toHaveBeenLastCalledWith("vacuum", 1, 0.95);
  });

  it("prefers idle voices and throttles rapid duplicate triggers in VillageAudio", () => {
    const mockAudio = { setAmbienceDuck: vi.fn() } as unknown as AudioSystem;
    const va = new VillageAudio(mockAudio);
    const makeVoice = (state: SoundState) => ({
      state,
      volume: 1,
      playbackRate: 1,
      spatial: { position: Vector3.Zero(), update: vi.fn() },
      play: vi.fn(),
      stop: vi.fn(),
    });
    const busy = makeVoice(SoundState.Started);
    const idle = makeVoice(SoundState.Stopped);
    (va as unknown as { pools: Map<string, unknown> }).pools.set("woodCreak", {
      voices: [busy, idle],
      baseVolume: 0.56,
      lastIndex: -1,
      lastPlayedMs: -Infinity,
      minGapMs: 200,
    });

    const first = va.play("woodCreak", new Vector3(1, 2, 3));
    expect(first).toBe(idle);
    expect(idle.play).toHaveBeenCalledTimes(1);
    expect(busy.stop).not.toHaveBeenCalled();

    // Immediate re-trigger inside minGapMs is dropped cleanly.
    const spam = va.play("woodCreak", new Vector3(1, 2, 3));
    expect(spam).toBeNull();
    expect(idle.play).toHaveBeenCalledTimes(1);
  });

  it("suppresses soraGasp when suppressVoiceSfx signals active dialogue", () => {
    const mockAudio = { setAmbienceDuck: vi.fn() } as unknown as AudioSystem;
    const va = new VillageAudio(mockAudio);
    const voice = {
      state: SoundState.Stopped,
      volume: 1,
      playbackRate: 1,
      spatial: { position: Vector3.Zero(), update: vi.fn() },
      play: vi.fn(),
      stop: vi.fn(),
    };
    (va as unknown as { pools: Map<string, unknown> }).pools.set("soraGasp", {
      voices: [voice],
      baseVolume: 0.72,
      lastIndex: -1,
      lastPlayedMs: -Infinity,
      minGapMs: 0,
    });
    va.suppressVoiceSfx = () => true;
    expect(va.play("soraGasp", new Vector3(0, 1, 0))).toBeNull();
    expect(voice.play).not.toHaveBeenCalled();

    va.suppressVoiceSfx = () => false;
    expect(va.play("soraGasp", new Vector3(0, 1, 0))).toBe(voice);
    expect(voice.play).toHaveBeenCalledTimes(1);
  });
});
