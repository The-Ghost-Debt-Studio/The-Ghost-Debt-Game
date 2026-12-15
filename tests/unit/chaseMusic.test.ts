import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { ChaseMusic, chaseMix } from "@/episodes/ep1/audio/ChaseMusic";

class FakeSound {
  plays = 0;
  stops = 0;
  volume = 0;
  loop = false;
  playbackRate = 1;
  spatial = { position: Vector3.Zero() };
  play = () => void this.plays++;
  stop = () => void this.stops++;
  dispose = () => undefined;
}

async function music() {
  const sounds: FakeSound[] = [];
  const make = () => {
    const sound = new FakeSound();
    sounds.push(sound);
    return Promise.resolve(sound);
  };
  const audio = { load: () => Promise.resolve({}), sound: make, spatialSound: make };
  const chase = new ChaseMusic(audio as unknown as AudioSystem);
  await chase.load();
  const [drums, strings, ...cries] = sounds;
  return { chase, drums, strings, cries };
}
const from = new Vector3(1, 0, 2);
const run = (chase: ChaseMusic, seconds: number, distance: number | null, paused = false) => {
  for (let t = 0; t < seconds; t += 0.05)
    chase.update(0.05, {
      from: distance === null ? null : from,
      distance: distance ?? Infinity,
      paused,
    });
};

describe("chase music", () => {
  it("ships every take in both formats", () => {
    for (const name of [
      "amb_ep1_chase_drums",
      "amb_ep1_chase_strings",
      "sfx_ep1_chase_cry_1",
      "sfx_ep1_chase_cry_2",
    ])
      for (const type of ["ogg", "m4a"])
        expect(existsSync(`public/assets/ep1/audio/${name}.${type}`), name).toBe(true);
  });

  it("is silent with nobody after her, and the strings climb as she closes in", () => {
    expect(chaseMix(null)).toEqual({ drums: 0, strings: 0 });
    expect(chaseMix(2).strings).toBeGreaterThan(chaseMix(8).strings * 2);
    expect(chaseMix(30).drums).toBeGreaterThan(0.4);
  });

  it("starts both loops together, cries out from where she is, and dies away after", async () => {
    const { chase, drums, strings, cries } = await music();
    run(chase, 1, null);
    expect(drums.plays).toBe(0);
    run(chase, 12, 4);
    expect([drums.plays, strings.plays]).toEqual([1, 1]);
    expect(drums.loop && strings.loop).toBe(true);
    expect(drums.volume).toBeGreaterThan(0.3);
    expect(cries.reduce((n, cry) => n + cry.plays, 0)).toBeGreaterThanOrEqual(1);
    expect(cries[0].spatial.position.equals(from)).toBe(true);
    // She got away: it does not stop dead.
    run(chase, 0.5, null);
    expect(drums.stops).toBe(0);
    run(chase, 8, null);
    expect(drums.stops).toBe(1);
  });

  it("goes quiet for a menu or a cutscene in the middle of a chase", async () => {
    const { chase, drums, cries } = await music();
    run(chase, 2, 4);
    run(chase, 3, 4, true);
    const cried = cries.reduce((n, cry) => n + cry.plays, 0);
    expect(drums.volume).toBeLessThan(0.02);
    run(chase, 10, 4, true);
    expect(cries.reduce((n, cry) => n + cry.plays, 0)).toBe(cried);
  });

  it("is cut dead while the Krasue is out of sight or feeling for her, and comes back at once", async () => {
    const { chase, drums, strings, cries } = await music();
    run(chase, 4, 4);
    const before = cries.reduce((n, c) => n + c.plays, 0);
    expect(drums.volume).toBeGreaterThan(0.3);
    const stops = drums.stops;
    for (let t = 0; t < 3; t += 0.05)
      chase.update(0.05, { from, distance: 4, paused: false, hush: true });
    // In the first moment of it, not faded, and not asked for again.
    expect(drums.stops).toBe(stops + 1);
    expect(cries.reduce((n, c) => n + c.plays, 0)).toBe(before);
    const plays = strings.plays;
    run(chase, 0.5, 4);
    expect(strings.plays).toBe(plays + 1);
    expect(drums.volume).toBeGreaterThan(0.3);
  });
});
