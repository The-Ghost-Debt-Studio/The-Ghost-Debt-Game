import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { BusName, SpatialOptions } from "@/audio/AudioSystem";
import { seededRandom } from "@/audio/synth";
import { ep2AudioUrls } from "../audio/VillageAudio";
import { STREET, runtime } from "../data/studioScares";

/** One recording placed somewhere outside, and how loud it plays there. */
interface Voice {
  sound: StaticSound;
  volume: number;
}

/**
 * Phnom Penh outside Sora's studio on a monsoon night in 1932, from real field
 * recordings (Episode 2's, made in Cambodia's countryside): frogs calling in the flooded
 * street under the balcony, a tokay gecko on the wall of the airwell, dogs along the
 * street, and the evening chanting from a wat across the rooftops, far off. The house
 * is ordinary until the silence (beat 2): then the frogs stop together, the chanting
 * thins away, the gecko breaks off in the middle of a call, and a dog whines and is
 * quiet. Only the rain is left.
 */
export class StudioStreetLife {
  private readonly frogs: Voice[] = [];
  private chant: Voice | null = null;
  private readonly geckos: Voice[] = [];
  private readonly dogs: Voice[] = [];
  /** The gecko recording that is cut off: three calls, the last broken after "tok". */
  private cutGecko: Voice | null = null;
  private readonly rand = seededRandom(1932_11);
  private nextGecko = 9;
  private nextDog = 16;
  private time = 0;
  private quiet = false;
  private quietAt = 0;
  private readonly cues: { at: number; play: () => void }[] = [];

  /** Under the balcony, one floor down (the street is flooded to the kerb). */
  private readonly street = runtime(2.3, -3.2, -2.4);
  /** The airwell's wall, where the gecko lives (its calls carry through the house). */
  private readonly wall = runtime(2.4, 7.4, 2.9);

  constructor(private readonly game: Game) {}

  async load(silent: boolean): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const make = async (
      name: string,
      file: string,
      bus: BusName,
      at: Vector3,
      options: SpatialOptions,
    ): Promise<Voice | null> => {
      const buffer = await audio.load(ep2AudioUrls(file));
      if (!buffer) return null;
      const volume = options.volume ?? 1;
      return { sound: await audio.spatialSound(name, buffer, bus, at, options), volume };
    };
    const left = runtime(0.4, -3.4, -2.4);
    const right = runtime(4.4, -2.8, -2.4);
    const loaded = await Promise.all([
      make("street_frogs_a", "amb_ep2_frogs_a", "ambience", left, {
        loop: true,
        minDistance: 4,
        maxDistance: 40,
        volume: 0.42,
      }),
      make("street_frogs_b", "amb_ep2_frogs_b", "ambience", right, {
        loop: true,
        minDistance: 4,
        maxDistance: 40,
        volume: 0.34,
      }),
      // Far over the rooftops to the north-east: Wat Phnom's monks at evening prayers.
      make("street_chant", "amb_ep2_chant", "ambience", runtime(40, 90, 14), {
        loop: true,
        minDistance: 30,
        maxDistance: 200,
        volume: 0.16,
      }),
      ...["sfx_ep2_gecko_1", "sfx_ep2_gecko_2"].map((file, k) =>
        make(`street_gecko_${k}`, file, "ambience", this.wall, {
          minDistance: 2.5,
          maxDistance: 30,
          volume: 0.36,
        }),
      ),
      make("street_gecko_cut", "sfx_ep2_gecko_2", "ambience", this.wall, {
        minDistance: 2.5,
        maxDistance: 30,
        volume: 0.4,
      }),
      ...[1, 2, 3, 4].map((k) =>
        make(`street_dog_${k}`, `sfx_ep2_dog_${k}`, "ambience", this.street, {
          minDistance: 8,
          maxDistance: 120,
          volume: 0.22,
        }),
      ),
    ]);
    const [frogA, frogB, chant, gecko1, gecko2, cut, ...dogs] = loaded;
    for (const frog of [frogA, frogB]) if (frog) this.frogs.push(frog);
    this.chant = chant;
    for (const gecko of [gecko1, gecko2]) if (gecko) this.geckos.push(gecko);
    this.cutGecko = cut;
    for (const dog of dogs) if (dog) this.dogs.push(dog);
    if (silent || this.quiet) {
      this.quiet = true;
      return;
    }
    for (const voice of [...this.frogs, ...(this.chant ? [this.chant] : [])]) voice.sound.play();
  }

  /** Beat 2: the street goes quiet, one sound at a time. */
  silence(): void {
    if (this.quiet) return;
    this.quiet = true;
    this.quietAt = this.time;
    // The frogs, all at once, as frogs do when something comes near.
    for (const frog of this.frogs) frog.sound.setVolume(0, { duration: 0.35 });
    this.after(0.5, () => this.frogs.forEach((f) => f.sound.stop()));
    // The chanting thins out and is gone.
    this.chant?.sound.setVolume(0, { duration: STREET.chantFade });
    this.after(STREET.chantFade + 0.2, () => this.chant?.sound.stop());
    // The gecko starts its count, and stops in the middle of a call.
    this.after(STREET.gecko, () => {
      for (const g of this.geckos) g.sound.stop();
      const cut = this.cutGecko;
      if (!cut) return;
      cut.sound.volume = cut.volume;
      cut.sound.play();
      this.after(STREET.gecko + STREET.geckoCut, () => cut.sound.stop());
    });
    // A dog along the street, once; then nothing.
    this.after(STREET.dogs, () => {
      const dog = this.dogs[1] ?? this.dogs[0];
      if (!dog) return;
      dog.sound.volume = dog.volume * 0.7;
      dog.sound.play();
    });
  }

  get silent(): boolean {
    return this.quiet;
  }

  update(dt: number): void {
    this.time += dt;
    for (let i = this.cues.length - 1; i >= 0; i--)
      if (this.time >= this.cues[i].at) this.cues.splice(i, 1)[0].play();
    if (this.quiet) return;
    // Now and then, the gecko; now and then, dogs down the street.
    if (this.time >= this.nextGecko && this.geckos.length) {
      const gecko = this.geckos[Math.floor(this.rand() * this.geckos.length)];
      gecko.sound.volume = gecko.volume * (0.8 + this.rand() * 0.2);
      gecko.sound.play();
      this.nextGecko = this.time + 32 + this.rand() * 38;
    }
    if (this.time >= this.nextDog && this.dogs.length) {
      const dog = this.dogs[Math.floor(this.rand() * this.dogs.length)];
      dog.sound.volume = dog.volume * (0.6 + this.rand() * 0.4);
      dog.sound.play();
      this.nextDog = this.time + 24 + this.rand() * 30;
    }
  }

  /** Everything outside stops (the studio is left). */
  stop(): void {
    for (const voice of [
      ...this.frogs,
      ...this.geckos,
      ...this.dogs,
      ...(this.chant ? [this.chant] : []),
      ...(this.cutGecko ? [this.cutGecko] : []),
    ])
      voice.sound.stop();
    this.cues.length = 0;
  }

  /** `seconds` after the silence began (cues are timed from it). */
  private after(seconds: number, play: () => void): void {
    this.cues.push({ at: this.quietAt + seconds, play });
  }
}
