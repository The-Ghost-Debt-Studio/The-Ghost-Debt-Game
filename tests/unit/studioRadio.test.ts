import { existsSync, readFileSync } from "node:fs";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { expect, it, vi } from "vitest";
import type { AudioSystem } from "@/audio/AudioSystem";
import { Flags } from "@/core/Flags";
import { RADIO_TIMING, StudioRadio } from "@/episodes/ep1/audio/StudioRadio";
import { Prologue } from "@/episodes/ep1/prologue/Prologue";
import { assetByteSize } from "./lfsAsset";

const open = { wall: 0, duck: 1 };

async function radioWith(initial: "on" | "off" | "dead", withSong = true) {
  const made = new Map<string, ReturnType<typeof sound>>();
  const sound = (buffer: unknown) => ({
    buffer,
    volume: 0,
    playbackRate: 1,
    play: vi.fn(),
    stop: vi.fn(),
  });
  const setWall = vi.fn();
  const audio = {
    context: { sampleRate: 8000 },
    buffer: () => ({ duration: 0.05 }),
    muffledBus: () => Promise.resolve({ bus: {}, setWall }),
    spatialSound: (name: string, buffer: unknown) => {
      const s = sound(buffer);
      made.set(name, s);
      return Promise.resolve(s);
    },
  } as unknown as AudioSystem;
  const radio = new StudioRadio(initial);
  const clip = { duration: 90 } as AudioBuffer;
  await radio.load(audio, Vector3.Zero(), withSong ? clip : null, clip);
  radio.start();
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) radio.update(0.05, open);
  };
  return {
    radio,
    run,
    setWall,
    song: made.get("studio_radio_song"),
    hiss: made.get("studio_radio_hiss")!,
  };
}

it("switches off and on without losing the station", async () => {
  const { radio, run, song } = await radioWith("on");
  run(1);
  expect(song!.volume).toBeGreaterThan(0.3);
  expect(radio.toggle()).toBe(true);
  run(1);
  expect(song!.volume).toBeLessThan(0.001);
  expect(song!.stop).not.toHaveBeenCalled();
  radio.toggle();
  run(1);
  expect(song!.volume).toBeGreaterThan(0.3);
  expect(song!.play).toHaveBeenCalledOnce();
});

it("runs down after the call, then stays dead under her hand", async () => {
  const { radio, run, song } = await radioWith("on");
  run(0.5);
  expect(radio.die()).toBeGreaterThan(RADIO_TIMING.die);
  run(RADIO_TIMING.die * 0.8);
  expect(song!.playbackRate).toBeLessThan(0.7);
  run(1);
  expect(radio.state).toBe("dead");
  expect(radio.glow).toBe(0);
  expect(song!.stop).toHaveBeenCalled();
  expect(radio.toggle()).toBe(false);
});

it("holds up nothing when she had switched it off, and is dead all the same", async () => {
  const { radio } = await radioWith("off");
  expect(radio.die()).toBe(0);
  expect(radio.state).toBe("dead");
});

it("comes back once by itself, slow, and stops", async () => {
  const { radio, run, song } = await radioWith("dead");
  expect(song!.play).not.toHaveBeenCalled();
  radio.comeBack();
  run(2);
  expect(song!.volume).toBeGreaterThan(0.3);
  expect(song!.playbackRate).toBeLessThan(0.95);
  run(RADIO_TIMING.returns);
  expect(radio.state).toBe("dead");
});

it("is a radio between stations when there is no song", async () => {
  const { run, song, hiss } = await radioWith("on", false);
  run(1);
  expect(song).toBeUndefined();
  expect(hiss.volume).toBeGreaterThan(0.05);
});

it("ships Studio radio audio in both Opus (.ogg) and AAC (.m4a) formats", () => {
  for (const ext of ["ogg", "m4a"]) {
    const path = `public/assets/ep1/audio/mus_ep1_studio_radio.${ext}`;
    expect(existsSync(path), path).toBe(true);
    expect(assetByteSize(path), path).toBeGreaterThan(100_000);
  }
});

it("loads the shipped Studio radio clip from assets/ep1/audio/ in production mode", async () => {
  const env = import.meta.env as Record<string, unknown>;
  const prevDev = env.DEV;
  env.DEV = false;
  try {
    const loadedUrls: string[][] = [];
    const songBuffer = { duration: 218 } as AudioBuffer;
    const genericBuffer = { duration: 9 } as AudioBuffer;
    const fakeSound = () => ({
      buffer: genericBuffer,
      loop: false,
      volume: 0,
      playbackRate: 1,
      play: vi.fn(),
      stop: vi.fn(),
    });
    const audio = {
      context: { sampleRate: 8000 },
      setSpace: vi.fn(),
      buffer: () => genericBuffer,
      load: vi.fn((urls: string[]) => {
        loadedUrls.push(urls);
        return Promise.resolve(
          urls.some((u) => u.includes("mus_ep1_studio_radio")) ? songBuffer : genericBuffer,
        );
      }),
      sound: vi.fn(() => Promise.resolve(fakeSound())),
      spatialSound: vi.fn(() => Promise.resolve(fakeSound())),
    } as unknown as AudioSystem;

    const radio = { load: vi.fn().mockResolvedValue(undefined), start: vi.fn() };
    const speaker = new Vector3(-2, 1, -3);
    const state = {
      game: {
        audio,
        scene: { isDisposed: false },
        flags: new Flags(),
      },
      loops: [],
      sfx: new Map(),
      dialogueReady: Promise.resolve(),
      entered: Promise.resolve(),
      dreamDone: Promise.resolve(),
      openingDreamPending: false,
      scares: { makeSounds: vi.fn().mockResolvedValue(undefined) },
      radio,
      radioProp: { speaker },
      loadDialogue: vi.fn().mockResolvedValue(undefined),
      node: () => null,
    };

    const makeSounds = Reflect.get(Prologue.prototype, "makeSounds") as (
      this: typeof state,
    ) => Promise<void>;
    await makeSounds.call(state);

    const base = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    expect(loadedUrls).toContainEqual([
      `${base}mus_ep1_studio_radio.ogg`,
      `${base}mus_ep1_studio_radio.m4a`,
    ]);
    expect(loadedUrls.flat().some((u) => u.includes("art-source/"))).toBe(false);
    expect(radio.load).toHaveBeenCalledWith(audio, speaker, songBuffer, genericBuffer);
  } finally {
    env.DEV = prevDev;
  }

  // Belt-and-suspenders source guard: production builds statically fold `import.meta.env.DEV`.
  const source = readFileSync("src/episodes/ep1/prologue/Prologue.ts", "utf8");
  expect(source).not.toContain("art-source/audio/local");
  expect(source).not.toMatch(/import\.meta\.env\.DEV[\s\S]{0,160}mus_ep1_studio_radio/);
});
