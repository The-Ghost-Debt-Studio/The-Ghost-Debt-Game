import { afterEach, describe, expect, it, vi } from "vitest";
import { WelcomeAmbience, welcomeMusicUrl } from "@/audio/WelcomeAmbience";

function audioFixture({ opus = true, denyPlay = false } = {}) {
  const param = () => ({
    value: 0,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  const master = { gain: param(), connect: vi.fn((target: unknown) => target) };
  const source = { connect: vi.fn((target: unknown) => target) };
  const context = {
    state: "suspended",
    currentTime: 10,
    destination: {},
    createGain: vi.fn(() => master),
    createMediaElementSource: vi.fn(() => source),
    resume: vi.fn((): Promise<void> => {
      context.state = "running";
      return Promise.resolve();
    }),
    close: vi.fn((): Promise<void> => {
      context.state = "closed";
      return Promise.resolve();
    }),
  };
  const music = {
    src: "",
    loop: false,
    preload: "",
    paused: true,
    canPlayType: vi.fn((type: string) => (opus && type.includes("opus") ? "probably" : "")),
    play: vi.fn((): Promise<void> => {
      if (denyPlay) return Promise.reject(new DOMException("Not allowed", "NotAllowedError"));
      music.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      music.paused = true;
    }),
    removeAttribute: vi.fn(),
    load: vi.fn(),
  };
  const createContext = vi.fn(() => context as unknown as AudioContext);
  const createAudio = vi.fn(() => music as unknown as HTMLAudioElement);
  return { context, master, music, createContext, createAudio };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("welcome music", () => {
  it("streams Opus where the browser plays it, and AAC elsewhere", () => {
    expect(welcomeMusicUrl({ canPlayType: () => "probably" })).toMatch(
      /assets\/ui\/mus_welcome_music_box\.ogg$/,
    );
    expect(welcomeMusicUrl({ canPlayType: () => "" })).toMatch(
      /assets\/ui\/mus_welcome_music_box\.m4a$/,
    );
  });

  it("creates no audio before a gesture, or while sound is disabled", async () => {
    const { createContext, createAudio, music } = audioFixture();
    const sound = new WelcomeAmbience(false, createContext, createAudio);
    expect(createContext).not.toHaveBeenCalled();
    expect(await sound.unlock()).toBe(false);
    sound.setEnabled(true);
    expect(await sound.unlock()).toBe(true);
    await sound.unlock();
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(createAudio).toHaveBeenCalledTimes(1);
    expect(music.loop).toBe(true);
    expect(music.src).toMatch(/\.ogg$/);
    expect(sound.started).toBe(true);
    sound.dispose();
  });

  it("mutes and holds the music on hiding and on the sound toggle, and fades back in", async () => {
    const { master, music, createContext, createAudio } = audioFixture();
    const sound = new WelcomeAmbience(true, createContext, createAudio);
    await sound.unlock();
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.75, 10, 1.2);
    sound.setVisible(false);
    expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(0, 10);
    expect(music.paused).toBe(true);
    expect(sound.started).toBe(false);
    sound.setVisible(true);
    expect(music.paused).toBe(false);
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.75, 10, 1.2);
    sound.setEnabled(false);
    expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(0, 10);
    expect(music.paused).toBe(true);
    sound.dispose();
  });

  it("fades away, then releases the track and closes its context exactly once", async () => {
    vi.useFakeTimers();
    const { context, master, music, createContext, createAudio } = audioFixture();
    const sound = new WelcomeAmbience(true, createContext, createAudio);
    await sound.unlock();
    sound.dispose();
    sound.dispose();
    expect(sound.started).toBe(false);
    expect(await sound.unlock()).toBe(false);
    expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledExactlyOnceWith(0, 11.2);
    expect(music.pause).not.toHaveBeenCalled();
    expect(context.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1300);
    expect(music.pause).toHaveBeenCalledTimes(1);
    expect(music.removeAttribute).toHaveBeenCalledWith("src");
    expect(context.close).toHaveBeenCalledTimes(1);
    expect(createContext).toHaveBeenCalledTimes(1);
  });

  it("cannot restart after disposal while the browser is resuming audio", async () => {
    vi.useFakeTimers();
    const { context, createContext, createAudio } = audioFixture();
    let finish!: () => void;
    context.resume.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const sound = new WelcomeAmbience(true, createContext, createAudio);
    const pending = sound.unlock();
    sound.dispose();
    finish();
    expect(await pending).toBe(false);
    await vi.advanceTimersByTimeAsync(1300);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it("starts at the player's first gesture when the browser refuses it at load", async () => {
    const { context, music, createContext, createAudio } = audioFixture();
    music.play.mockImplementationOnce(() =>
      Promise.reject(new DOMException("Not allowed", "NotAllowedError")),
    );
    context.resume.mockImplementationOnce(() => Promise.resolve());
    const sound = new WelcomeAmbience(true, createContext, createAudio);
    expect(await sound.unlock()).toBe(false);
    expect(sound.started).toBe(false);
    expect(await sound.unlock()).toBe(true);
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(sound.started).toBe(true);
    sound.dispose();
  });

  it("tolerates browsers denying audio", async () => {
    const denied = new WelcomeAmbience(true, () => {
      throw new Error("Audio unavailable");
    });
    expect(await denied.unlock()).toBe(false);
    expect(denied.started).toBe(false);
    denied.dispose();

    const { createContext, createAudio } = audioFixture({ denyPlay: true, opus: false });
    const blocked = new WelcomeAmbience(true, createContext, createAudio);
    expect(await blocked.unlock()).toBe(false);
    expect(blocked.started).toBe(false);
    blocked.dispose();
  });

  it("supports custom level and fade durations for pause and entry screens", async () => {
    vi.useFakeTimers();
    const { context, master, music, createContext, createAudio } = audioFixture();
    const sound = new WelcomeAmbience(true, createContext, createAudio, {
      level: 0.48,
      fadeIn: 0.55,
      fadeOut: 0.35,
    });
    expect(await sound.unlock()).toBe(true);
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.48, 10, 0.55);
    sound.dispose();
    expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledExactlyOnceWith(0, 10.35);
    await vi.advanceTimersByTimeAsync(450);
    expect(music.pause).toHaveBeenCalledTimes(1);
    expect(context.close).toHaveBeenCalledTimes(1);
  });
});
