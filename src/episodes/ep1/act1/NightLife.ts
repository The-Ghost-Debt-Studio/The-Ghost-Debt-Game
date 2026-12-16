import type { Scene } from "@babylonjs/core/scene";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { seededRandom } from "@/audio/synth";
import { ep1AudioUrls, ep2AudioUrls } from "../audio/VillageAudio";
import { SPEAKERS } from "../data/villageHaunts";
import "@babylonjs/core/Particles/particleSystemComponent";

/** Seconds between distant rural night calls (owl, gecko, bamboo) — sparse, never repetitive. */
const CALL_GAP: [number, number] = [28, 56];
/**
 * The village's dogs are a signature Khmer rural-horror presence: howling more often and
 * carrying clearly across the compound, with a second dog often answering from the opposite treeline.
 */
const DOG_GAP: [number, number] = [22, 46];
/** Chance that another dog answers a howl, and how long it waits (seconds). */
const DOG_ANSWER_CHANCE = 0.52;
const DOG_ANSWER_DELAY: [number, number] = [2.2, 4.6];
/**
 * Howl level at the source (the takes are levelled to -17 LUFS): present and eerie across
 * the courtyard and veranda without clipping or fatiguing dialogue.
 */
const DOG_VOLUME = 0.64;
const DOG_ANSWER_VOLUME = 0.72;
/** Distance falloff for the dogs: full level within 18 m, carrying clearly out to 148 m. */
const DOG_MIN_DISTANCE = 18;
const DOG_MAX_DISTANCE = 148;
/** Seconds the dogs stay quiet after something hushes them, before they creep back. */
const DOG_HUSH_SECONDS = 75;
/** Distant forest-edge howling wolves: sparse, chilling, often provoking a village dog answer. */
const WOLF_GAP: [number, number] = [56, 102];
const WOLF_VOLUME = 0.64;
const WOLF_MIN_DISTANCE = 20;
const WOLF_MAX_DISTANCE = 155;
const WOLF_DOG_ANSWER_CHANCE = 0.48;
/** Haunted female weeping drifting from the dark well, veranda, and shadows until Chanthou is appeased. */
const CRY_GAP: [number, number] = [62, 108];
const CRY_VOLUME = 0.56;
const CRY_MIN_DISTANCE = 8;
const CRY_MAX_DISTANCE = 56;
/** Minimum seconds between dogs, wolves, and female crying so atmospheric horror accents never overlap. */
const ACCENT_COOLDOWN = 13;
/** Seconds between sparse haunting Khmer folklore nocturnal omens (distant Tro, Khloy, dark gong). */
const OMEN_GAP: [number, number] = [38, 72];
/** Share of those omens that are the ghost children laughing far off. */
const CHILDREN_OMEN_CHANCE = 0.35;
/**
 * Authentic Khmer Buddhist funeral Smot chanting broadcast from the four horn loudspeakers
 * mounted on the courtyard pole (`SPEAKERS`). Carries faintly down the rainy village road,
 * feels solemn under the stilt house, muffles naturally indoors via the `"ambience"` bus,
 * ducks under speech/gramophone/weeping, and sags dead when the vigil generator fails.
 */
const SMOT_VOLUME = 0.34;
const SMOT_MIN_DISTANCE = 12;
const SMOT_MAX_DISTANCE = 96;
const SMOT_ROLLOFF = 0.72;

interface Bat {
  node: TransformNode;
  wings: [Mesh, Mesh];
  centre: Vector3;
  radius: number;
  speed: number;
  phase: number;
}

interface WildlifeLoop {
  sound: StaticSound;
  base: number;
}

/**
 * The village's living night, powered by mastered Southeast Asian field recordings
 * (flooded paddy frogs, tropical night crickets, distant Cambodian street dogs, Tokay
 * gecko, scops owl, bamboo & tree creaks, distant wolves, haunted weeping) and authentic
 * Khmer funeral Smot chanting drifting from the courtyard horn loudspeakers (`SPEAKERS`).
 */
export class NightLife {
  /** Ambient wildlife drops silent before major scares and Act II handover. */
  threatSilence = 0;
  /** Optional guard returning true while spoken dialogue or the gramophone is playing. */
  isVoiceActive?: () => boolean;
  /** Optional supplier returning courtyard speaker power (1 live, sagging 0..1, 0 dead). */
  getSpeakerPower?: () => number;
  private readonly loops: WildlifeLoop[] = [];
  private smot: StaticSound | null = null;
  private smotLevel = 0;
  private smotDead = false;
  private readonly calls: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
  private readonly omens: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
  /** Game time until which the dogs & wolves are hushed (the field sighting, a mistake at a ward). */
  private dogsHushedUntil = 0;
  /** The Khmer village dog's howls (tools/audio/make-ep1-horror-pack.sh) and where dogs are. */
  private dogs: StaticSound[] = [];
  private dogSpots: Vector3[] = [];
  private nextDog = 10;
  private lastDog = -1;
  private dogAnswer: { at: number; spot: Vector3 } | null = null;
  /** Distant jungle-edge wolf howls (sfx_ep1_village_wolf_howl) coordinated with the village dogs. */
  private wolf: StaticSound | null = null;
  private wolfSpots: Vector3[] = [];
  private nextWolf = 30;
  private lastWolfSpot = -1;
  /** Haunted female weeping (sfx_ep1_village_female_crying) drifting through dark compound spots. */
  private femaleCrying: StaticSound | null = null;
  private cryingSpots: Vector3[] = [];
  private nextCry = 42;
  private lastCrySpot = -1;
  private cryingEndsAt = 0;
  /** Last timestamp (s) any major vocal/animal horror accent fired (prevents audio clutter). */
  private lastAccentAt = -20;
  private readonly bats: Bat[] = [];
  private readonly swarms: { ps: ParticleSystem; at: Vector3; baseRate: number }[] = [];
  private batsVisible = true;
  private time = 0;
  private nextCall = 18;
  private nextOmen = 26;
  private presenceQuiet = 0;
  private stopped = false;
  private readonly rand = seededRandom(1932);
  private mothTexture: DynamicTexture | null = null;
  private flyTexture: DynamicTexture | null = null;

  constructor(
    private readonly game: Game,
    area: Area,
    private readonly localSilence: () => number = () => 0,
  ) {
    const scene = game.scene;
    this.makeBats(scene);
    const markers = area.level.markers;
    for (const [id, marker] of markers)
      if (id.startsWith("flies")) this.flies(scene, marker.position);
    for (const [id, flame] of area.level.flames)
      if (id.startsWith("tent_") || id === "fu_bulb") this.moths(scene, flame.position);
  }

  /**
   * The village's dogs fall silent: the whole village holds its breath for a while, then the
   * dogs start up again, as dogs do when something has passed.
   */
  hushDogs(seconds = DOG_HUSH_SECONDS): void {
    this.dogsHushedUntil = Math.max(this.dogsHushedUntil, this.time + seconds);
    this.dogAnswer = null;
    for (const dog of this.dogs) dog.stop();
    this.wolf?.stop();
  }

  stopForDawn(): void {
    this.stopped = true;
    this.threatSilence = 1;
    for (const l of this.loops) l.sound.stop();
    this.smot?.stop();
    this.smotLevel = 0;
    this.smotDead = true;
    for (const dog of this.dogs) dog.stop();
    this.wolf?.stop();
    this.femaleCrying?.stop();
    this.dogAnswer = null;
    for (const s of this.swarms) s.ps.emitRate = 0;
    if (this.batsVisible) {
      this.batsVisible = false;
      for (const bat of this.bats) bat.node.setEnabled(false);
    }
  }

  dispose(): void {
    this.stopForDawn();
    for (const s of this.swarms) s.ps.dispose(false);
    this.swarms.length = 0;
    this.mothTexture?.dispose();
    this.mothTexture = null;
    this.flyTexture?.dispose();
    this.flyTexture = null;
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio || this.stopped) return;
    const pos = (x: number, y: number, z: number) => new Vector3(-x, z, -y); // Blender to Babylon

    const addLoop = async (
      name: string,
      ep2Clip: string,
      at: Vector3,
      volume: number,
      minDistance: number,
    ) => {
      const buffer = await audio.load(ep2AudioUrls(ep2Clip));
      if (!buffer || this.stopped || this.game.scene.isDisposed) return;
      const sound = await audio.spatialSound(name, buffer, "ambience", at, {
        loop: true,
        distanceModel: "linear",
        minDistance,
        maxDistance: 58,
        volume,
      });
      if (this.stopped || this.game.scene.isDisposed) return;
      sound.play();
      this.loops.push({ sound, base: volume });
    };

    const addCallGroup = async (
      target: { sounds: StaticSound[]; near: Vector3[]; name: string }[],
      groupName: string,
      clips: string[],
      urlFn: (clip: string) => string[],
      volume: number,
      near: Vector3[],
      minDistance = 8,
      maxDistance = 85,
    ) => {
      const loaded = await Promise.all(
        clips.map(async (clip) => {
          const buffer = await audio.load(urlFn(clip));
          if (!buffer || this.stopped || this.game.scene.isDisposed) return null;
          return audio.spatialSound(`${groupName}_${clip}`, buffer, "ambience", near[0], {
            minDistance,
            maxDistance,
            volume,
          });
        }),
      );
      const sounds = loaded.filter((s): s is StaticSound => s !== null);
      if (sounds.length && !this.stopped && !this.game.scene.isDisposed) {
        target.push({ sounds, near, name: groupName });
      }
    };

    const farDogs = [
      pos(-36, -42, 1),
      pos(34, -36, 1),
      pos(-30, 32, 1),
      pos(32, 14, 1),
      pos(-44, -6, 1),
      pos(40, 40, 1),
    ];
    const farWolves = [
      pos(-48, -46, 2),
      pos(48, -34, 2),
      pos(-48, 36, 2),
      pos(44, 42, 2),
      pos(0, 56, 2),
    ];
    // Lore-synced haunted weeping spots in Babylon runtime space (brick well, shadows, veranda, hut).
    const cryingSpots = [
      new Vector3(-9.5, 1.4, 33.0),
      new Vector3(-16.5, 1.6, 8.5),
      new Vector3(4.5, 1.2, -24.0),
      new Vector3(-5.0, 3.9, -29.0),
      new Vector3(24.0, 1.5, -18.0),
      new Vector3(39.55, 1.5, -34.45),
      new Vector3(16.0, 1.6, 22.0),
    ];
    const farMists = [pos(-28, -18, 3), pos(28, -14, 3), pos(-24, 24, 3.5), pos(24, 26, 3.5)];
    // Restrained Southeast Asian countryside night loops + sparse eerie Khmer horror omens
    // (lonely bowed Tro fiddle, bamboo Khloy sigh, dark temple gong, children laughing far off),
    // with village dog howls, jungle-edge wolves, and haunted weeping coordinated cleanly.
    const dogs: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
    const [smotBuf, wolfBuf, cryingBuf] = await Promise.all([
      audio.load(ep1AudioUrls("amb_ep1_village_smot")),
      audio.load(ep1AudioUrls("sfx_ep1_village_wolf_howl")),
      audio.load(ep1AudioUrls("sfx_ep1_village_female_crying")),
      addLoop("village_frogs_w", "amb_ep2_frogs_a", pos(-22, -24, 0), 0.062, 12),
      addLoop("village_frogs_e", "amb_ep2_frogs_b", pos(24, -22, 0), 0.056, 12),
      addLoop("village_pond_water", "amb_ep2_pond", pos(-38, 12, 0), 0.044, 8),
      addLoop("village_insects_n", "amb_ep2_insects_a", pos(-10, 26, 0.8), 0.044, 12),
      addLoop("village_insects_s", "amb_ep2_insects_b", pos(8, -42, 0.8), 0.044, 12),
      addCallGroup(
        dogs,
        "khmer_dog_howl",
        ["sfx_ep1_village_dog_howl_1", "sfx_ep1_village_dog_howl_2", "sfx_ep1_village_dog_howl_3"],
        ep1AudioUrls,
        // Each howl sets its own level when it plays (see howl()).
        1,
        farDogs,
        DOG_MIN_DISTANCE,
        DOG_MAX_DISTANCE,
      ),
      addCallGroup(
        this.calls,
        "scops_owl",
        ["sfx_ep2_owl_1", "sfx_ep2_owl_2", "sfx_ep2_owl_3"],
        ep2AudioUrls,
        0.11,
        [pos(-7, -35, 9), pos(15, 10, 12), pos(-22, 16, 10)],
      ),
      addCallGroup(
        this.calls,
        "tokay_gecko",
        ["sfx_ep2_gecko_1", "sfx_ep2_gecko_2"],
        ep2AudioUrls,
        0.1,
        [pos(-5, 18.8, 4.5), pos(5, 9.2, 4.5), pos(-24, 18, 4.2)],
      ),
      addCallGroup(
        this.calls,
        "bamboo_creak",
        ["sfx_ep2_creak_bamboo_1", "sfx_ep2_creak_bamboo_2", "sfx_ep2_creak_tree_1"],
        ep2AudioUrls,
        0.11,
        [pos(-14, -26, 2.0), pos(12, -16, 2.0), pos(-18, 8, 2.0), pos(18, 6, 2.0)],
      ),
      addCallGroup(
        this.omens,
        "khmer_tro_sigh",
        ["sfx_ep1_village_tro_sigh_1", "sfx_ep1_village_tro_sigh_2"],
        ep1AudioUrls,
        0.22,
        farMists,
      ),
      addCallGroup(
        this.omens,
        "khmer_khloy_sigh",
        ["sfx_ep1_village_khloy_sigh"],
        ep1AudioUrls,
        0.2,
        farMists,
      ),
      addCallGroup(
        this.omens,
        "ghost_children",
        [
          "sfx_ep1_ghost_children_1",
          "sfx_ep1_ghost_children_2",
          "sfx_ep1_ghost_children_3",
          "sfx_ep1_ghost_children_4",
          "sfx_ep1_ghost_children_5",
        ],
        ep1AudioUrls,
        // Haunting distant laughter remains clearly audible above the calm night bed.
        0.54,
        farMists,
        16,
      ),
      addCallGroup(
        this.omens,
        "khmer_dark_gong",
        ["sfx_ep1_village_dark_gong"],
        ep1AudioUrls,
        0.26,
        [pos(-34, 38, 6), pos(36, 32, 6), pos(0, 48, 8)],
      ),
    ]);
    if (dogs[0]) {
      this.dogs = dogs[0].sounds;
      this.dogSpots = dogs[0].near;
    }
    if (smotBuf && !this.stopped && !this.game.scene.isDisposed) {
      const smot = await audio.spatialSound("village_funeral_smot", smotBuf, "ambience", SPEAKERS, {
        panning: "HRTF",
        loop: true,
        minDistance: SMOT_MIN_DISTANCE,
        maxDistance: SMOT_MAX_DISTANCE,
        rolloffFactor: SMOT_ROLLOFF,
        volume: 0,
      });
      if (!this.stopped && !this.game.scene.isDisposed) {
        this.smot = smot;
        this.smotLevel = 0;
        const flags = this.game.flags;
        const power = this.getSpeakerPower?.() ?? 1;
        const nightOver =
          flags.get("ep1.predawn.active", false) || flags.get("ep1.seal1.broken", false);
        if (power <= 0.001 || nightOver) {
          this.smotDead = true;
        } else {
          this.smotDead = false;
          smot.play();
        }
      }
    }
    if (wolfBuf && !this.stopped && !this.game.scene.isDisposed) {
      this.wolf = await audio.spatialSound("village_wolf_howl", wolfBuf, "ambience", farWolves[0], {
        panning: "HRTF",
        minDistance: WOLF_MIN_DISTANCE,
        maxDistance: WOLF_MAX_DISTANCE,
        rolloffFactor: 0.78,
        volume: WOLF_VOLUME,
      });
      this.wolfSpots = farWolves;
    }
    if (cryingBuf && !this.stopped && !this.game.scene.isDisposed) {
      this.femaleCrying = await audio.spatialSound(
        "village_female_crying",
        cryingBuf,
        "ambience",
        cryingSpots[0],
        {
          panning: "HRTF",
          minDistance: CRY_MIN_DISTANCE,
          maxDistance: CRY_MAX_DISTANCE,
          rolloffFactor: 0.85,
          volume: CRY_VOLUME,
        },
      );
      this.cryingSpots = cryingSpots;
    }
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const quietTarget = this.game.threatActive ? 0.92 : this.localSilence() * 0.9;
    this.presenceQuiet += (quietTarget - this.presenceQuiet) * (1 - Math.exp(-dt / 0.8));
    const keep = Math.max(0, 1 - Math.max(this.threatSilence, this.presenceQuiet));
    for (const l of this.loops) l.sound.volume = l.base * keep;
    this.updateSmot(dt, t, keep);

    const eye = this.game.camera.globalPosition;
    for (let i = 0; i < this.swarms.length; i++) {
      const s = this.swarms[i];
      const active = !this.stopped && Vector3.DistanceSquared(eye, s.at) < 20 * 20;
      s.ps.emitRate = active ? s.baseRate : 0;
      if (!active && s.ps.isStarted() && s.ps.getActiveCount() === 0) s.ps.stop();
      else if (active && !s.ps.isStarted()) s.ps.start();
    }

    const showBats = !this.stopped && eye.y < 3.6;
    if (showBats !== this.batsVisible) {
      this.batsVisible = showBats;
      for (const bat of this.bats) bat.node.setEnabled(showBats);
    }
    if (showBats) {
      for (const bat of this.bats) {
        const a = t * bat.speed + bat.phase;
        bat.node.position.set(
          bat.centre.x + Math.cos(a) * bat.radius + Math.sin(a * 2.7) * 1.5,
          bat.centre.y + Math.sin(a * 1.9) * 1.2,
          bat.centre.z + Math.sin(a) * bat.radius * 0.7 + Math.cos(a * 3.1) * 1.2,
        );
        bat.node.rotation.y = -a + Math.PI / 2;
        const flap = Math.sin(t * 22 + bat.phase) * 0.9;
        bat.wings[0].rotation.z = flap;
        bat.wings[1].rotation.z = -flap;
      }
    }

    if (
      this.threatSilence === 0 &&
      !this.game.threatActive &&
      this.localSilence() < 0.1 &&
      t >= this.nextCall &&
      this.calls.length
    ) {
      const group = this.calls[Math.floor(this.rand() * this.calls.length)];
      if (group) {
        const sound = group.sounds[Math.floor(this.rand() * group.sounds.length)];
        sound.spatial.position = group.near[Math.floor(this.rand() * group.near.length)].clone();
        sound.playbackRate = 0.94 + this.rand() * 0.12;
        sound.play();
      }
      this.nextCall = t + CALL_GAP[0] + this.rand() * (CALL_GAP[1] - CALL_GAP[0]);
    }

    this.updateDogs(t);
    this.updateWolves(t);
    this.updateFemaleCrying(t, eye);

    if (
      this.threatSilence === 0 &&
      !this.game.threatActive &&
      this.localSilence() < 0.1 &&
      t >= this.nextOmen &&
      this.omens.length
    ) {
      // The children's laughter is the night's main omen; the Tro, Khloy and gong share the rest.
      const children = this.omens.find((o) => o.name === "ghost_children");
      const others = this.omens.filter((o) => o !== children);
      const group =
        children && (this.rand() < CHILDREN_OMEN_CHANCE || !others.length)
          ? children
          : others[Math.floor(this.rand() * others.length)];
      const sound = group.sounds[Math.floor(this.rand() * group.sounds.length)];
      sound.spatial.position = group.near[Math.floor(this.rand() * group.near.length)].clone();
      sound.playbackRate = 0.95 + this.rand() * 0.1;
      sound.play();
      this.nextOmen = t + OMEN_GAP[0] + this.rand() * (OMEN_GAP[1] - OMEN_GAP[0]);
    }
  }

  /**
   * Funeral horn loudspeaker Smot chanting (`SPEAKERS`): smoothly fades in during arrival and
   * vigil, ducks under speech/gramophone/haunted weeping, drops cleanly on threats/cutscenes/
   * Act II dead air, sags in pitch when the vigil generator fails (`VigilWrongness`), and
   * fades away once the First Seal breaks at pre-dawn.
   */
  private updateSmot(dt: number, t: number, keep: number): void {
    const sound = this.smot;
    if (!sound || this.stopped) return;
    const flags = this.game.flags;
    const nightOver =
      flags.get("ep1.predawn.active", false) || flags.get("ep1.seal1.broken", false);
    const power = nightOver ? 0 : Math.max(0, Math.min(1, this.getSpeakerPower?.() ?? 1));

    if (power <= 0.001) {
      if (!this.smotDead) {
        if (nightOver && this.smotLevel > 0.005) {
          this.smotLevel += (0 - this.smotLevel) * (1 - Math.exp(-dt / 0.9));
          sound.volume = this.smotLevel;
          return;
        }
        sound.stop();
        this.smotLevel = 0;
        sound.volume = 0;
        this.smotDead = true;
      }
      return;
    }

    // Allow checkpoint restore back before the vigil power sag to resume the horns cleanly.
    if (this.smotDead) {
      this.smotDead = false;
      this.smotLevel = 0;
      sound.volume = 0;
      sound.playbackRate = 1;
      sound.play();
    }

    const voiceDuck = this.isVoiceActive?.() ? 0.18 : 1;
    const cryDuck = t < this.cryingEndsAt ? 0.38 : 1;
    const active = this.game.cutscene ? 0 : 1;
    const target = SMOT_VOLUME * keep * voiceDuck * cryDuck * active * power;

    if (power < 0.999) {
      // Generator voltage brownout: flutter gain and droop tape/amp pitch in lockstep with the bulb.
      sound.playbackRate = 0.74 + 0.26 * power;
      this.smotLevel = target;
      sound.volume = this.smotLevel;
      return;
    }

    if (sound.playbackRate !== 1) sound.playbackRate = 1;
    const tau = target < this.smotLevel ? 0.24 : 1.35;
    this.smotLevel += (target - this.smotLevel) * (1 - Math.exp(-dt / tau));
    if (Math.abs(target - this.smotLevel) < 0.0005) this.smotLevel = target;
    sound.volume = this.smotLevel;
  }

  /**
   * The dogs: one howls from out past the houses, and often another answers from a different
   * side a moment later, a little deeper and further off. They hold off while a threat is
   * close, a scene plays or the player is somewhere hushed, and for a while after something
   * has hushed them; the rest of the night's quiet (Act 2's dead air) does not stop them.
   */
  private updateDogs(t: number): void {
    if (!this.dogs.length || this.stopped) return;
    const quiet =
      t < this.dogsHushedUntil ||
      this.game.cutscene ||
      this.game.threatActive ||
      this.localSilence() >= 0.1;
    if (quiet) {
      this.dogAnswer = null;
      if (t >= this.nextDog) this.nextDog = t + 4 + this.rand() * 6;
      return;
    }
    const answer = this.dogAnswer;
    if (answer && t >= answer.at) {
      this.dogAnswer = null;
      this.howl(answer.spot, DOG_VOLUME * DOG_ANSWER_VOLUME, 0.86 + this.rand() * 0.08);
    }
    if (t < this.nextDog || t - this.lastAccentAt < ACCENT_COOLDOWN) return;
    const spot = this.dogSpots[Math.floor(this.rand() * this.dogSpots.length)];
    this.howl(spot, DOG_VOLUME * (0.88 + this.rand() * 0.14), 0.94 + this.rand() * 0.12);
    this.lastAccentAt = t;
    if (this.rand() < DOG_ANSWER_CHANCE && this.dogSpots.length > 1) {
      let other = spot;
      while (other === spot) other = this.dogSpots[Math.floor(this.rand() * this.dogSpots.length)];
      const delay = DOG_ANSWER_DELAY[0] + this.rand() * (DOG_ANSWER_DELAY[1] - DOG_ANSWER_DELAY[0]);
      this.dogAnswer = { at: t + delay, spot: other };
    }
    this.nextDog = t + DOG_GAP[0] + this.rand() * (DOG_GAP[1] - DOG_GAP[0]);
  }

  /**
   * Distant jungle-edge wolf howls beyond the rice paddies. Coordinates cleanly with village dogs
   * so they never collide, and often triggers a nervous village dog to bay back from the opposite side.
   */
  private updateWolves(t: number): void {
    if (!this.wolf || !this.wolfSpots.length || this.stopped) return;
    const quiet =
      t < this.dogsHushedUntil ||
      this.game.cutscene ||
      this.game.threatActive ||
      this.localSilence() >= 0.1;
    if (quiet) {
      if (t >= this.nextWolf) this.nextWolf = t + 6 + this.rand() * 8;
      return;
    }
    if (t < this.nextWolf || t - this.lastAccentAt < ACCENT_COOLDOWN) return;

    let idx = Math.floor(this.rand() * this.wolfSpots.length);
    if (this.wolfSpots.length > 1 && idx === this.lastWolfSpot) {
      idx = (idx + 1) % this.wolfSpots.length;
    }
    this.lastWolfSpot = idx;
    const spot = this.wolfSpots[idx];
    this.wolf.spatial.position = spot.clone();
    this.wolf.spatial.update?.();
    this.wolf.playbackRate = 0.94 + this.rand() * 0.1;
    this.wolf.play({ volume: WOLF_VOLUME * (0.88 + this.rand() * 0.14) });
    this.lastAccentAt = t;

    // Often a village dog answers from the opposite treeline a few seconds after the wolf howl.
    if (
      !this.dogAnswer &&
      this.dogs.length &&
      this.dogSpots.length &&
      this.rand() < WOLF_DOG_ANSWER_CHANCE
    ) {
      let bestSpot = this.dogSpots[0];
      let bestDistSq = -1;
      for (const candidate of this.dogSpots) {
        const dSq = Vector3.DistanceSquared(spot, candidate);
        if (dSq > bestDistSq) {
          bestDistSq = dSq;
          bestSpot = candidate;
        }
      }
      this.dogAnswer = { at: t + 4.5 + this.rand() * 2.7, spot: bestSpot };
    }

    this.nextWolf = t + WOLF_GAP[0] + this.rand() * (WOLF_GAP[1] - WOLF_GAP[0]);
  }

  /**
   * Haunted weeping of the girl in white drifting from dark compound landmarks (brick well,
   * shaded veranda, servants' hut, under-house darkness) until her spirit is laid to rest.
   * Cuts dead immediately on threats/cutscenes and never overlaps spoken dialogue or the gramophone.
   */
  private updateFemaleCrying(t: number, eye: Vector3): void {
    const sound = this.femaleCrying;
    if (!sound || !this.cryingSpots.length || this.stopped) return;
    const flags = this.game.flags;
    const appeased =
      flags.get("ep1.chanthou.appeased", false) || flags.get("ep1.seal1.broken", false);
    const entered =
      flags.get("ep1.puzzle.gate.open", false) || flags.get("ep1.vigil.started", false);
    const interrupted =
      appeased ||
      this.threatSilence > 0 ||
      this.game.cutscene ||
      this.game.threatActive ||
      this.localSilence() >= 0.1;
    if (interrupted) {
      if (t < this.cryingEndsAt) {
        sound.stop();
        this.cryingEndsAt = 0;
      }
      if (!appeased && t >= this.nextCry) this.nextCry = t + 10 + this.rand() * 12;
      return;
    }
    if (!entered || this.isVoiceActive?.()) {
      if (t >= this.nextCry) this.nextCry = t + 6 + this.rand() * 6;
      return;
    }
    if (t < this.nextCry || t - this.lastAccentAt < ACCENT_COOLDOWN) return;

    // Pick a dark landmark 11–44 m away so the weeping feels eerily nearby without spawning inside Sora.
    const candidates: number[] = [];
    for (let i = 0; i < this.cryingSpots.length; i++) {
      const dist = Vector3.Distance(eye, this.cryingSpots[i]);
      if (dist >= 11 && dist <= 44 && i !== this.lastCrySpot) candidates.push(i);
    }
    if (!candidates.length) {
      for (let i = 0; i < this.cryingSpots.length; i++) {
        const dist = Vector3.Distance(eye, this.cryingSpots[i]);
        if (dist >= 9 && dist <= 50) candidates.push(i);
      }
    }
    if (!candidates.length) {
      this.nextCry = t + 12;
      return;
    }
    const chosen = candidates[Math.floor(this.rand() * candidates.length)];
    this.lastCrySpot = chosen;
    sound.spatial.position = this.cryingSpots[chosen].clone();
    sound.spatial.update?.();
    sound.playbackRate = 0.96 + this.rand() * 0.07;
    sound.play({ volume: CRY_VOLUME * (0.9 + this.rand() * 0.14) });
    this.cryingEndsAt = t + 14.5;
    this.lastAccentAt = t;
    this.nextCry = t + CRY_GAP[0] + this.rand() * (CRY_GAP[1] - CRY_GAP[0]);
  }

  /** One howl at `spot`, never the take the last dog used. */
  private howl(spot: Vector3, volume: number, rate: number): void {
    const count = this.dogs.length;
    let k = Math.floor(this.rand() * count);
    if (count > 1 && k === this.lastDog) k = (k + 1) % count;
    this.lastDog = k;
    const sound = this.dogs[k];
    sound.spatial.position = spot.clone();
    sound.playbackRate = rate;
    sound.play({ volume });
  }

  /** Bats circling over the courtyard and roofs. */
  private makeBats(scene: Scene): void {
    const skin = new StandardMaterial("M_bat", scene);
    skin.diffuseColor = new Color3(0.04, 0.035, 0.03);
    skin.specularColor = Color3.Black();
    skin.backFaceCulling = false;
    const wingShape = (side: number): Mesh => {
      const wing = new Mesh(`bat_wing_${side}`, scene);
      const data = new VertexData();
      data.positions = [
        0,
        0,
        -0.05,
        0,
        0,
        0.06,
        side * 0.22,
        0.02,
        0.03,
        side * 0.3,
        0,
        -0.06,
        side * 0.14,
        0.01,
        -0.07,
      ];
      data.indices = [0, 1, 2, 0, 2, 3, 0, 3, 4];
      data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
      data.applyToMesh(wing);
      wing.material = skin;
      return wing;
    };
    for (let k = 0; k < 7; k++) {
      const node = new TransformNode(`bat_${k}`, scene);
      const body = new Mesh(`bat_body_${k}`, scene);
      const data = new VertexData();
      data.positions = [0, 0.02, 0.07, -0.025, 0, 0, 0.025, 0, 0, 0, -0.01, -0.07, 0, 0.025, 0];
      data.indices = [0, 1, 4, 0, 4, 2, 1, 3, 4, 4, 3, 2, 0, 2, 1, 1, 2, 3];
      VertexData.ComputeNormals(data.positions, data.indices, (data.normals = []));
      data.applyToMesh(body);
      body.material = skin;
      body.parent = node;
      const wings: [Mesh, Mesh] = [wingShape(1), wingShape(-1)];
      for (const w of wings) w.parent = node;
      for (const m of [body, ...wings]) m.isPickable = false;
      this.bats.push({
        node,
        wings,
        centre: new Vector3((this.rand() - 0.5) * 16, 6 + this.rand() * 6, -(this.rand() * 20 - 4)),
        radius: 3 + this.rand() * 6,
        speed: 0.5 + this.rand() * 0.6,
        phase: this.rand() * 10,
      });
    }
  }

  private moths(scene: Scene, at: Vector3): void {
    const low = this.game.preset.name === "low";
    const ps = new ParticleSystem("moths", low ? 8 : 12, scene);
    this.mothTexture ??= speck(scene, "T_moth", "rgba(230,215,190,1)");
    ps.particleTexture = this.mothTexture;
    const emitter = at.clone();
    ps.emitter = emitter;
    ps.minEmitBox.set(-0.3, -0.2, -0.3);
    ps.maxEmitBox.set(0.3, 0.3, 0.3);
    ps.direction1 = new Vector3(-0.6, -0.3, -0.6);
    ps.direction2 = new Vector3(0.6, 0.5, 0.6);
    ps.minEmitPower = 0.2;
    ps.maxEmitPower = 0.6;
    ps.minLifeTime = 1.5;
    ps.maxLifeTime = 3;
    ps.minSize = 0.015;
    ps.maxSize = 0.025;
    const baseRate = low ? 3 : 5;
    ps.emitRate = baseRate;
    ps.color1 = new Color4(1, 0.95, 0.85, 1);
    ps.color2 = new Color4(0.9, 0.85, 0.75, 1);
    ps.colorDead = new Color4(0.9, 0.85, 0.75, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.preWarmCycles = 40;
    ps.start();
    this.swarms.push({ ps, at: emitter, baseRate });
  }

  private flies(scene: Scene, at: Vector3): void {
    const low = this.game.preset.name === "low";
    const ps = new ParticleSystem("flies", low ? 18 : 30, scene);
    this.flyTexture ??= speck(scene, "T_fly", "rgba(20,18,16,1)");
    ps.particleTexture = this.flyTexture;
    const emitter = at.clone();
    ps.emitter = emitter;
    ps.minEmitBox.set(-0.2, 0, -0.2);
    ps.maxEmitBox.set(0.2, 0.25, 0.2);
    ps.direction1 = new Vector3(-1, -0.5, -1);
    ps.direction2 = new Vector3(1, 0.8, 1);
    ps.minEmitPower = 0.3;
    ps.maxEmitPower = 0.9;
    ps.minLifeTime = 0.4;
    ps.maxLifeTime = 0.9;
    ps.minSize = 0.008;
    ps.maxSize = 0.012;
    const baseRate = low ? 20 : 35;
    ps.emitRate = baseRate;
    ps.color1 = new Color4(0.1, 0.09, 0.08, 1);
    ps.color2 = new Color4(0.05, 0.05, 0.04, 1);
    ps.colorDead = new Color4(0.05, 0.05, 0.04, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    this.swarms.push({ ps, at: emitter, baseRate });
  }
}

function speck(scene: Scene, name: string, colour: string): DynamicTexture {
  const texture = new DynamicTexture(name, { width: 16, height: 16 }, scene, false);
  const ctx = texture.getContext();
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(8, 8, 6, 0, Math.PI * 2);
  ctx.fill();
  texture.hasAlpha = true;
  texture.update();
  return texture;
}
