import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { SpaceName } from "@/audio/acoustics";
import { seededRandom } from "@/audio/synth";
import { floorDrips, houseSettle, roofRain, shutterWind } from "../audio/houseSounds";
import { inHunt } from "../data/hunt";
import { ROOFS } from "../data/farmLayout";
import { ep1AudioUrls, ep2AudioUrls } from "../audio/VillageAudio";

/** Under the house's footprint (its two blocks and the veranda), off the floor above. */
const underFootprint = (feet: Vector3) => Math.abs(feet.x) < 8.3 && feet.z < -9.6 && feet.z > -34.3;

/** On a floor at 2.5 m: the house's (and its veranda's), or the kitchen house's. */
const inHouse = (feet: Vector3) =>
  feet.y > 1.9 &&
  (underFootprint(feet) || (feet.x > 19.9 && feet.x < 28.1 && feet.z < -15.6 && feet.z > -22.7));

/** Under one of the farm's own roofs (barn, kitchen, tool shed, servants' hut, shops...). */
export const underHutRoof = (feet: Vector3) =>
  ROOFS.slice(1).some(
    (r) =>
      feet.x > r.minX &&
      feet.x < r.maxX &&
      feet.z > r.minZ &&
      feet.z < r.maxZ &&
      feet.y < r.top - 1.6,
  );

/** Which space Sora is in, for its acoustics and room ambience. */
export function spaceAt(feet: Vector3): SpaceName {
  if (underHutRoof(feet) && !underFootprint(feet)) return "house";
  if (inHunt(feet) || (feet.y < 0.9 && underFootprint(feet))) return "underHouse";
  if (inHouse(feet) || underHutRoof(feet)) return "house";
  return "outdoors";
}

/** [Roof rain, shutter wind, drips, canopy wind]. Calm indoor beds so quietness carries tension. */
const LAYERS: Record<SpaceName, [number, number, number, number]> = {
  house: [0.13, 0.032, 0, 0],
  wardrobe: [0.06, 0.015, 0, 0],
  underHouse: [0.055, 0, 0.1, 0],
  tent: [0.08, 0.02, 0, 0],
  outdoors: [0, 0, 0, 0],
  studio: [0, 0, 0, 0],
};

/**
 * Spatial acoustics & room beds for the redesigned Episode 1 Village: backed by real
 * mastered CC0 roof-rain, water-drip, canopy-wind, and timber-creak recordings with
 * clean procedural fallback if offline.
 */
export class Soundscape {
  private roof: StaticSound | null = null;
  private wind: StaticSound | null = null;
  private drips: StaticSound | null = null;
  private canopy: StaticSound | null = null;
  private readonly settles: StaticSound[] = [];
  private readonly levels = [0, 0, 0, 0];
  private nextSettle = 12;
  private lastSettle = -1;
  private stopped = false;
  private readonly rand = seededRandom(2501);

  constructor(
    private readonly game: Game,
    private readonly silence: () => number,
  ) {}

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio || this.stopped) return;
    const rate = audio.context.sampleRate;
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));

    const loadOrSynth = async (
      name: string,
      urls: string[],
      fallback: () => Float32Array | Float32Array[],
    ) => {
      const recorded = await audio.load(urls);
      if (this.stopped || this.game.scene.isDisposed) return null;
      if (!recorded) await yieldSlice();
      if (this.stopped || this.game.scene.isDisposed) return null;
      const sound = await audio.sound(name, recorded ?? audio.buffer(fallback(), rate), "room", 0);
      if (this.stopped || this.game.scene.isDisposed) return null;
      sound.loop = true;
      sound.play();
      return sound;
    };

    const creakClips = [
      "sfx_ep1_house_wood_haunt_1",
      "sfx_ep1_house_wood_haunt_2",
      "sfx_ep1_house_wood_haunt_3",
      "sfx_ep1_house_wood_haunt_4",
      "sfx_ep1_house_wood_haunt_5",
      "sfx_ep1_house_wood_haunt_6",
    ];
    // Canopy wind is handled directly by WindAudio (no redundant looping bed).
    this.canopy = null;
    const [roof, wind, drips, settles] = await Promise.all([
      loadOrSynth("village_roof_rain", ep1AudioUrls("amb_ep1_village_roof_rain"), () => [
        roofRain(rate, seededRandom(2511)),
        roofRain(rate, seededRandom(2512)),
      ]),
      loadOrSynth("village_shutter_wind", ep2AudioUrls("amb_ep2_wind_leaves"), () =>
        shutterWind(rate, seededRandom(2513)),
      ),
      loadOrSynth("village_floor_drips", ep1AudioUrls("amb_ep1_village_under_drips"), () =>
        floorDrips(rate, seededRandom(2514)),
      ),
      Promise.all(
        creakClips.map(async (clip, k) => {
          const rec = await audio.load(ep1AudioUrls(clip));
          if (this.stopped || this.game.scene.isDisposed) return null;
          return audio.spatialSound(
            `house_settle_${k}`,
            rec ?? audio.buffer(houseSettle(rate, seededRandom(2520 + k)), rate),
            "sfx",
            Vector3.Zero(),
            {
              panning: "HRTF",
              minDistance: 2.6,
              maxDistance: 22,
              rolloffFactor: 0.88,
              volume: 0.46,
            },
          );
        }),
      ),
    ]);
    if (this.stopped || this.game.scene.isDisposed) return;
    this.roof = roof;
    this.wind = wind;
    this.drips = drips;
    for (const s of settles) if (s) this.settles.push(s);
  }

  update(dt: number): void {
    if (this.stopped) return;
    const g = this.game;
    const feet = g.player.feet;
    const where = spaceAt(feet);
    const space = where === "house" && g.hiding ? "wardrobe" : where;
    g.audio?.setSpace(space, space === "wardrobe" || where === "house" ? 0.6 : 2.2);
    const target = LAYERS[space];
    const thatch = where === "house" && !inHouse(feet) ? 0.58 : 1;
    const k = Math.min(1, dt / 0.8);
    const gusts = 0.45 + 0.7 * Math.min(1.6, g.wind.at(feet.x, feet.z));
    [this.roof, this.wind, this.drips, this.canopy].forEach((sound, i) => {
      const level =
        target[i] *
        (i >= 3 ? 1 - this.silence() * 0.8 : 1) *
        (i === 1 || i >= 3 ? gusts : 1) *
        (i === 0 ? thatch : 1);
      this.levels[i] += (level - this.levels[i]) * k;
      if (sound) sound.volume = this.levels[i];
    });

    this.nextSettle -= dt;
    const quiet =
      this.silence() > 0 || g.threatActive || !!g.hiding || g.cutscene || space === "outdoors";
    if (this.nextSettle <= 0) {
      this.nextSettle = 16 + this.rand() * 24;
      if (this.settles.length && !quiet && (space === "house" || space === "underHouse")) {
        let idx = Math.floor(this.rand() * this.settles.length);
        if (this.settles.length > 1 && idx === this.lastSettle) {
          idx = (idx + 1) % this.settles.length;
        }
        this.lastSettle = idx;
        const sound = this.settles[idx];
        const a = this.rand() * Math.PI * 2;
        const r = 2.8 + this.rand() * 3.4;
        // Haunted knocking footsteps along nearby teak planks or overhead joists (when under-house).
        const up =
          space === "underHouse" ? 1.9 : this.rand() < 0.6 ? 0.15 : 1.1 + this.rand() * 1.2;
        sound.spatial.position = new Vector3(
          feet.x + Math.cos(a) * r,
          feet.y + up,
          feet.z + Math.sin(a) * r,
        );
        sound.spatial.update?.();
        sound.playbackRate = 0.92 + this.rand() * 0.14;
        sound.play();
      }
    }
  }

  stop(): void {
    this.stopped = true;
    for (const sound of [this.roof, this.wind, this.drips, this.canopy, ...this.settles])
      sound?.stop();
    this.game.audio?.setSpace("outdoors");
  }
}
