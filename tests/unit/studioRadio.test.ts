import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { expect, it, vi } from "vitest";
import type { AudioSystem } from "@/audio/AudioSystem";
import { RADIO_TIMING, StudioRadio } from "@/episodes/ep1/audio/StudioRadio";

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
