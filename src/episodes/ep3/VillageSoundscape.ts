import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import { seededRandom, brown, normalise, boardCreak, wetStep, rattlingBreath } from "@/audio/synth";
import { villageRain, dawnBirds, branchSnap } from "@/audio/sounds/nightSounds";
import { DreadScore } from "@/audio/DreadScore";
import type { VillageStage } from "./VillageProgress";
import type { Sting } from "@/audio/sounds/dreadSounds";
import {
  roofDrips,
  salaGong,
  shriek,
  thunderRoll,
  waterBurst,
  windGust,
} from "./audio/stormSounds";

/** Positioned water, breathing under the boards, tin rain and timber failure share the series mix. */
export class VillageSoundscape {
  private water: StaticSound | null = null;
  private rain: StaticSound | null = null;
  private birds: StaticSound | null = null;
  private breath: StaticSound | null = null;
  private creak: StaticSound | null = null;
  private snap: StaticSound | null = null;
  private stroke: StaticSound | null = null;
  private pump: StaticSound | null = null;
  private lullaby: StaticSound | null = null;
  private readonly score: DreadScore;
  private time = 0;
  private thunder: StaticSound[] = [];
  private gust: StaticSound | null = null;
  private drips: StaticSound | null = null;
  private gong: StaticSound | null = null;
  private burstSound: StaticSound | null = null;
  private shriekSound: StaticSound | null = null;
  private catchSound: StaticSound | null = null;
  /** Thunder waiting to arrive: seconds left and how near (0 far, 1 overhead). */
  private pending: { at: number; near: number }[] = [];
  private wasFlashing = false;
  private gustIn = 9;
  private dripIn = 4;
  private gongIn = 20;
  private readonly rand = seededRandom(3301);
  constructor(private readonly game: Game) {
    this.score = new DreadScore(game.audio);
    game.scene.onDisposeObservable.addOnce(() => this.dispose());
  }
  async load(): Promise<void> {
    const a = this.game.audio;
    if (!a) return;
    const rate = a.context.sampleRate;
    const water = brown(rate * 12, seededRandom(315));
    for (let i = 0; i < water.length; i++)
      water[i] *= 0.35 + 0.25 * Math.sin((i / rate) * 2.3) ** 2;
    this.water = await a.sound(
      "ep3_water",
      a.buffer(normalise(water, 0.65), rate),
      "ambience",
      0.16,
    );
    this.water.loop = true;
    this.water.play();
    this.rain = await a.sound(
      "ep3_tin_rain",
      a.buffer(villageRain(rate, seededRandom(316)), rate),
      "room",
      0,
    );
    this.rain.loop = true;
    this.rain.play();
    this.birds = await a.sound(
      "ep3_market_birds",
      a.buffer(dawnBirds(rate, seededRandom(317)), rate),
      "ambience",
      0.12,
    );
    this.birds.loop = true;
    this.birds.play();
    this.breath = await a.spatialSound(
      "ep3_underwater_breath",
      a.buffer(rattlingBreath(rate, seededRandom(318)), rate),
      "threat",
      new Vector3(4, 0.1, -4),
      { volume: 0, loop: true, minDistance: 2, maxDistance: 18 },
    );
    this.breath.play();
    this.creak = await a.spatialSound(
      "ep3_timber_strain",
      a.buffer(boardCreak(rate, seededRandom(319)), rate),
      "threat",
      new Vector3(0, 2, -5),
      { volume: 0.35, minDistance: 3 },
    );
    this.snap = await a.spatialSound(
      "ep3_breaking_piles",
      a.buffer(branchSnap(rate, seededRandom(320)), rate),
      "threat",
      new Vector3(-10, -1, -4),
      { volume: 0.5, minDistance: 5 },
    );
    this.stroke = await a.sound(
      "ep3_oar_stroke",
      a.buffer(wetStep(rate, seededRandom(321)), rate),
      "sfx",
      0.3,
    );
    const diesel = new Float32Array(rate * 4);
    for (let i = 0; i < diesel.length; i++) {
      const t = i / rate;
      diesel[i] =
        (Math.sin(t * 2 * Math.PI * 42) * 0.3 + Math.sin(t * 2 * Math.PI * 84) * 0.12) *
        (0.5 + 0.5 * Math.cos(t * 2 * Math.PI * 7) ** 4);
    }
    this.pump = await a.spatialSound(
      "ep3_drainage_pump",
      a.buffer(diesel, rate),
      "sfx",
      new Vector3(7, 0.8, -8),
      { volume: 0, loop: true, minDistance: 2, maxDistance: 25 },
    );
    this.pump.play();
    // An original, wordless four-note fragment. No simulated Khmer dialogue or ceremonial recording.
    const melody = new Float32Array(rate * 10),
      notes = [196, 220, 174.61, 146.83];
    for (let i = 0; i < melody.length; i++) {
      const t = i / rate,
        k = Math.floor(t / 2.5),
        phase = t % 2.5;
      melody[i] =
        Math.sin(t * Math.PI * 2 * notes[k] + 0.018 * Math.sin(t * 29)) *
        Math.sin((Math.PI * phase) / 2.5) ** 2 *
        0.22;
    }
    this.lullaby = await a.spatialSound(
      "ep3_kanha_lullaby",
      a.buffer(melody, rate),
      "threat",
      new Vector3(0, 0.2, -4),
      { volume: 0, loop: true, minDistance: 2, maxDistance: 18 },
    );
    this.lullaby.play();
    await this.score.load();
    // The storm (thunder near and far), gusts, drips through the roof, the sala's gong.
    this.thunder = await Promise.all(
      [0.15, 0.55, 1].map((near, k) =>
        a.sound(
          `ep3_thunder_${k}`,
          a.buffer(thunderRoll(rate, seededRandom(330 + k), near), rate),
          "ambience",
          0.8,
        ),
      ),
    );
    this.gust = await a.sound(
      "ep3_gust",
      a.buffer(windGust(rate, seededRandom(334)), rate),
      "ambience",
      0.22,
    );
    this.drips = await a.spatialSound(
      "ep3_roof_drips",
      a.buffer(roofDrips(rate, seededRandom(335)), rate),
      "sfx",
      new Vector3(0, 1, 0),
      { volume: 0.35, minDistance: 1, maxDistance: 10 },
    );
    this.gong = await a.spatialSound(
      "ep3_sala_gong",
      a.buffer(salaGong(rate, seededRandom(336)), rate),
      "ambience",
      new Vector3(-64, 2, -26),
      { volume: 0.4, minDistance: 8, maxDistance: 120 },
    );
    this.burstSound = await a.sound(
      "ep3_water_burst",
      a.buffer(waterBurst(rate, seededRandom(337)), rate),
      "threat",
      0.9,
    );
    this.shriekSound = await a.sound(
      "ep3_shriek",
      a.buffer(shriek(rate, seededRandom(338)), rate),
      "threat",
      0.8,
    );
    const catchBase = `${import.meta.env.BASE_URL}assets/shared/audio/sfx_ghost_catch`;
    const catchBuf = await a.load([`${catchBase}.ogg`, `${catchBase}.m4a`]);
    if (catchBuf) {
      this.catchSound = await a.sound("ep3_ghost_catch", catchBuf, "ui", 0.98);
    }
  }
  /** A dread sting, its hit `lead` seconds after now (see DreadScore). */
  sting(kind: Sting, volume = 1): void {
    this.score.sting(kind, volume);
  }
  /** Thunder `delay` seconds from now, `near` 0 (far) to 1 (overhead). */
  thunderSoon(delay: number, near: number): void {
    this.pending.push({ at: delay, near });
  }
  /** The lake bursting as she stands up out of it. */
  burst(): void {
    this.burstSound?.play();
  }
  /** The shriek on a face-to-face scare. */
  shriek(): void {
    this.shriekSound?.play();
  }
  /** Universal ghost-catch hit when the drowned spirit catches Sora. */
  caught(): void {
    if (this.catchSound) {
      this.catchSound.stop();
      this.catchSound.play();
    } else {
      this.shriekSound?.play();
    }
  }
  oar(): void {
    this.stroke?.play();
  }
  update(
    dt: number,
    stage: VillageStage,
    at: { x: number; z: number },
    danger: number,
    pumping: boolean,
    weather: {
      flashing: boolean;
      indoors: boolean;
      listener: { x: number; y: number; z: number };
    } = {
      flashing: false,
      indoors: false,
      listener: { x: 0, y: 0, z: 0 },
    },
  ): void {
    this.time += dt;
    this.weather(dt, stage, weather);
    const storm = !["market", "memory", "dawn", "complete"].includes(stage);
    if (this.rain) this.rain.volume = storm ? 0.24 : stage === "market" ? 0.14 : 0;
    if (this.birds)
      this.birds.volume =
        stage === "market" ? 0.025 : stage === "dawn" || stage === "complete" ? 0.08 : 0;
    if (this.breath) {
      this.breath.volume = danger * 0.18;
      this.breath.spatial.position = new Vector3(at.x, 0.1, at.z);
    }
    if (this.lullaby) {
      this.lullaby.volume = stage === "purification" ? 0.1 : danger * 0.07;
      this.lullaby.spatial.position = new Vector3(at.x, 0.2, at.z);
    }
    if (this.pump) this.pump.volume = pumping && storm ? 0.18 : 0;
    this.score.pressure(stage === "escape" ? 0.6 : danger * 0.4);
    this.score.update(dt);
    if (this.time > (stage === "escape" ? 4 : 18)) {
      this.time = 0;
      if (storm) this.creak?.play();
      if (stage === "escape" || stage === "purification") this.snap?.play();
    }
  }
  /** Thunder after each flash, gusts outside, drips inside, the gong across the market. */
  private weather(
    dt: number,
    stage: VillageStage,
    w: { flashing: boolean; indoors: boolean; listener: { x: number; y: number; z: number } },
  ): void {
    const storm = !["market", "memory", "dawn", "complete"].includes(stage);
    const r = this.rand;
    if (w.flashing && !this.wasFlashing && (storm || stage === "market"))
      this.pending.push({
        at: 1.2 + r() * 3.5,
        near: stage === "market" ? 0.2 + r() * 0.3 : 0.4 + r() * 0.6,
      });
    this.wasFlashing = w.flashing;
    for (const p of this.pending) p.at -= dt;
    for (const p of this.pending.filter((p) => p.at <= 0)) {
      const sound = this.thunder[p.near > 0.75 ? 2 : p.near > 0.35 ? 1 : 0];
      if (sound) {
        sound.volume = (w.indoors ? 0.5 : 0.8) * (0.6 + 0.4 * p.near);
        sound.play();
      }
    }
    this.pending = this.pending.filter((p) => p.at > 0);
    if ((this.gustIn -= dt) <= 0) {
      this.gustIn = 12 + r() * 14;
      if ((storm || stage === "market") && !w.indoors && this.gust) {
        this.gust.volume = storm ? 0.24 : 0.12;
        this.gust.play();
      }
    }
    if ((this.dripIn -= dt) <= 0) {
      this.dripIn = 2.5 + r() * 4;
      if (storm && w.indoors && this.drips) {
        const a = r() * Math.PI * 2,
          d = 1.5 + r() * 3;
        this.drips.spatial.position = new Vector3(
          w.listener.x + Math.cos(a) * d,
          w.listener.y + 1.8,
          w.listener.z + Math.sin(a) * d,
        );
        this.drips.play();
      }
    }
    if ((this.gongIn -= dt) <= 0) {
      this.gongIn = 40 + r() * 30;
      if (stage === "market") this.gong?.play();
    }
  }
  private dispose(): void {
    for (const s of [
      this.water,
      this.rain,
      this.birds,
      this.breath,
      this.creak,
      this.snap,
      this.stroke,
      this.pump,
      this.lullaby,
      this.gust,
      this.drips,
      this.gong,
      this.burstSound,
      this.shriekSound,
      this.catchSound,
      ...this.thunder,
    ])
      s?.stop();
    this.score.stop();
  }
}
