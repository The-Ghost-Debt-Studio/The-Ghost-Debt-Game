import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { ep1AudioUrls } from "./VillageAudio";

/** Who is after Sora this frame. */
export interface ChaseState {
  /** Where the hunter is (null: nobody is after her). */
  from: Vector3 | null;
  /** Metres between them. */
  distance: number;
  /** Stills everything: a menu, a cutscene, the fade after a catch. */
  paused: boolean;
  /** Not a note while this holds: cut dead, not faded (the Krasue gone dark, or over Sora's head). */
  hush?: boolean;
}

/** Loudness of the two loops, 0–1, for a hunter `distance` metres away. */
export function chaseMix(distance: number | null): { drums: number; strings: number } {
  if (distance === null) return { drums: 0, strings: 0 };
  const near = Math.max(0, Math.min(1, (13 - distance) / 10.5));
  return { drums: 0.5 + 0.4 * near, strings: 0.16 + 0.72 * near * near };
}

/** It is on her at once; after she gets away her nerves take a while to believe it (s). */
const RISE = 0.55;
const FALL = 2.8;
const LOUDEST = 0.62;

/**
 * The sound of being hunted, the same for every ghost of Episode 1: skin drums that will not
 * settle while the chase lasts, bowed strings that climb the closer she comes, and her cry
 * from where she is each few seconds. Built by tools/audio/make-ep1-chase.mjs.
 */
export class ChaseMusic {
  private drums: StaticSound | null = null;
  private strings: StaticSound | null = null;
  private readonly cries: StaticSound[] = [];
  private playing = false;
  private level = { drums: 0, strings: 0 };
  private nextCry = 0;
  private cry = 0;

  constructor(private readonly audio: AudioSystem | null) {}

  async load(): Promise<void> {
    const audio = this.audio;
    if (!audio) return;
    const [drums, strings, ...cries] = await Promise.all(
      [
        "amb_ep1_chase_drums",
        "amb_ep1_chase_strings",
        "sfx_ep1_chase_cry_1",
        "sfx_ep1_chase_cry_2",
      ].map((name) => audio.load(ep1AudioUrls(name))),
    );
    if (drums && strings) {
      [this.drums, this.strings] = await Promise.all([
        audio.sound("ep1_chase_drums", drums, "threat", 0),
        audio.sound("ep1_chase_strings", strings, "threat", 0),
      ]);
      this.drums.loop = this.strings.loop = true;
    }
    for (const [k, buffer] of cries.entries()) {
      if (!buffer) continue;
      this.cries.push(
        await audio.spatialSound(`ep1_chase_cry_${k}`, buffer, "threat", Vector3.Zero(), {
          panning: "HRTF",
          minDistance: 4,
          maxDistance: 46,
          rolloffFactor: 0.8,
          volume: 0.85,
        }),
      );
    }
  }

  update(dt: number, { from, distance, paused, hush = false }: ChaseState): void {
    if (hush) {
      if (this.playing) this.stop();
      this.nextCry = Math.max(this.nextCry, 2);
      return;
    }
    const on = !!from && !paused;
    const want = chaseMix(on ? distance : null);
    for (const part of ["drums", "strings"] as const) {
      const rate = want[part] > this.level[part] ? RISE : paused ? 0.5 : FALL;
      this.level[part] += (want[part] - this.level[part]) * Math.min(1, (dt * 2.2) / rate);
    }
    const audible = Math.max(this.level.drums, this.level.strings) > 0.012;
    if (audible && !this.playing) {
      // Both at once, or the bow drags behind the drums.
      this.drums?.play();
      this.strings?.play();
    } else if (!audible && this.playing) {
      this.drums?.stop();
      this.strings?.stop();
    }
    this.playing = audible;
    if (this.drums) this.drums.volume = this.level.drums * LOUDEST;
    if (this.strings) this.strings.volume = this.level.strings * LOUDEST;

    if (!on) {
      this.nextCry = Math.max(this.nextCry, 2.6);
      return;
    }
    this.nextCry -= dt;
    if (this.nextCry <= 0 && this.cries.length) {
      const cry = this.cries[this.cry++ % this.cries.length];
      cry.spatial.position = from.clone();
      cry.spatial.update?.();
      cry.playbackRate = 0.94 + Math.random() * 0.12;
      cry.play();
      // Closer, more often.
      this.nextCry = 4.6 + Math.min(6, distance * 0.5) + Math.random() * 2;
    }
  }

  stop(): void {
    this.drums?.stop();
    this.strings?.stop();
    for (const cry of this.cries) cry.stop();
    this.playing = false;
    this.level = { drums: 0, strings: 0 };
  }

  dispose(): void {
    this.stop();
    this.drums?.dispose();
    this.strings?.dispose();
    for (const cry of this.cries) cry.dispose();
  }
}
