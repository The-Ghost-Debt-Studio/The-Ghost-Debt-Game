import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import type { AudioSystem } from "@/audio/AudioSystem";
import { DreadScore } from "@/audio/DreadScore";
import { TaxiSoundscape } from "@/episodes/ep1/travel/TaxiSoundscape";
import { assetByteSize } from "./lfsAsset";
import {
  taxiMeter,
  taxiMotor,
  taxiRoadWash,
  taxiWiperStroke,
  taxiWipers,
} from "@/episodes/ep1/audio/taxiSounds";
import {
  anxiousHeartbeat,
  brakeSlither,
  branchSnap,
  cabinStormBed,
  driverGasp,
  electricalArcZap,
  ghostRush,
  ghostScreechSting,
  glassNailScrape,
  mudSprint,
  neckBreathWhisper,
  radioStatic,
  seatSpringCreak,
  subTensionDrone,
  thunderCrack,
  windowSlap,
} from "@/episodes/ep1/audio/taxiDreadSounds";
import { seededRandom } from "@/audio/synth";

it.each([
  taxiMotor,
  taxiRoadWash,
  taxiWiperStroke,
  taxiWipers,
  taxiMeter,
  radioStatic,
  mudSprint,
  windowSlap,
  glassNailScrape,
  seatSpringCreak,
  driverGasp,
  brakeSlither,
  anxiousHeartbeat,
  subTensionDrone,
  neckBreathWhisper,
  ghostScreechSting,
  electricalArcZap,
  branchSnap,
  cabinStormBed,
  thunderCrack,
])("generates bounded audible taxi ambience and dread audio without invalid samples", (synth) => {
  const samples = synth(12000, seededRandom(7));
  let energy = 0,
    max = 0,
    allFinite = true;
  for (const sample of samples) {
    if (!Number.isFinite(sample)) allFinite = false;
    energy += sample * sample;
    const mag = Math.abs(sample);
    if (mag > max) max = mag;
  }
  expect(allFinite).toBe(true);
  expect(max).toBeLessThanOrEqual(1);
  expect(energy / samples.length).toBeGreaterThan(0.00001);
});

it("rushes past from one side to the other, loudest at its nearest point", () => {
  const rate = 12000,
    [left, right] = ghostRush(rate, seededRandom(9), -1, 1);
  const energy = (c: Float32Array, from: number, to: number) => {
    let sum = 0;
    for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) sum += c[i] * c[i];
    return sum;
  };
  let allFinite = true,
    max = 0;
  for (const c of [left, right])
    for (const v of c) {
      if (!Number.isFinite(v)) allFinite = false;
      const mag = Math.abs(v);
      if (mag > max) max = mag;
    }
  expect(allFinite).toBe(true);
  expect(max).toBeLessThanOrEqual(1);
  expect(energy(left, 0.2, 0.45)).toBeGreaterThan(energy(right, 0.2, 0.45));
  expect(energy(right, 0.85, 1.1)).toBeGreaterThan(energy(left, 0.85, 1.1));
  const near = energy(left, 0.5, 0.7) + energy(right, 0.5, 0.7),
    far = energy(left, 1.3, 1.5) + energy(right, 1.3, 1.5);
  expect(near).toBeGreaterThan(far * 4);
});

it("ships Taxi radio audio in both Opus (.ogg) and AAC (.m4a) formats", () => {
  for (const ext of ["ogg", "m4a"]) {
    const path = `public/assets/ep1/audio/mus_ep1_taxi_radio.${ext}`;
    expect(existsSync(path), path).toBe(true);
    expect(assetByteSize(path), path).toBeGreaterThan(100_000);
  }
});

it("loads and plays the shipped Taxi radio clip from assets/ep1/audio/ in production mode", async () => {
  const env = import.meta.env as Record<string, unknown>;
  const prevDev = env.DEV;
  env.DEV = false;
  try {
    const loadedUrls: string[][] = [];
    const madeSpatial = new Map<
      string,
      {
        buffer: AudioBuffer;
        loop: boolean;
        volume: number;
        playbackRate: number;
        play: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
      }
    >();
    const radioBuffer = { duration: 80 } as AudioBuffer;
    const genericBuffer = { duration: 4 } as AudioBuffer;
    const makeFakeSound = (buffer: AudioBuffer) => ({
      buffer,
      loop: false,
      volume: 0,
      playbackRate: 1,
      play: vi.fn(),
      stop: vi.fn(),
    });
    const audio = {
      context: { sampleRate: 8000 },
      buffer: () => genericBuffer,
      load: vi.fn((urls: string[]) => {
        loadedUrls.push(urls);
        return Promise.resolve(
          urls.some((u) => u.includes("mus_ep1_taxi_radio")) ? radioBuffer : genericBuffer,
        );
      }),
      sound: vi.fn((_name: string, buffer: AudioBuffer) => Promise.resolve(makeFakeSound(buffer))),
      spatialSound: vi.fn((name: string, buffer: AudioBuffer) => {
        const s = makeFakeSound(buffer);
        madeSpatial.set(name, s);
        return Promise.resolve(s);
      }),
    } as unknown as AudioSystem;

    const soundscape = new TaxiSoundscape(audio, new DreadScore(null));
    await soundscape.load();

    const base = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    expect(loadedUrls).toContainEqual([
      `${base}mus_ep1_taxi_radio.ogg`,
      `${base}mus_ep1_taxi_radio.m4a`,
    ]);
    expect(loadedUrls.flat().some((u) => u.includes("art-source/"))).toBe(false);

    const radioMusic = madeSpatial.get("taxi_radio_music");
    expect(radioMusic).toBeDefined();
    expect(radioMusic!.buffer).toBe(radioBuffer);

    soundscape.begin(0);
    expect(radioMusic!.play).toHaveBeenCalledWith({ startOffset: 0 });
    soundscape.update(10, 1);
    expect(radioMusic!.volume).toBeGreaterThan(0.5);
    soundscape.update(37, 1);
    expect(radioMusic!.stop).toHaveBeenCalled();
    soundscape.stop();
  } finally {
    env.DEV = prevDev;
  }

  // Belt-and-suspenders source guard: production builds statically fold `import.meta.env.DEV`.
  const source = readFileSync("src/episodes/ep1/travel/TaxiSoundscape.ts", "utf8");
  expect(source).not.toContain("art-source/audio/local");
  expect(source).not.toContain("import.meta.env.DEV");
});
