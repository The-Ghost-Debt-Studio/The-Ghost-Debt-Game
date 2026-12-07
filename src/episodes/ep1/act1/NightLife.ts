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
import "@babylonjs/core/Particles/particleSystemComponent";

/** Seconds between distant rural night calls (owl, gecko, bamboo) — sparse, never repetitive. */
const CALL_GAP: [number, number] = [28, 56];
/**
 * The village's dogs are an occasional eerie background accent: a distant howl now and then
 * from past the treeline, with a rarer second dog answering from another direction.
 */
const DOG_GAP: [number, number] = [45, 90];
/** Chance that another dog answers a howl, and how long it waits (seconds). */
const DOG_ANSWER_CHANCE = 0.25;
const DOG_ANSWER_DELAY: [number, number] = [1.8, 4.2];
/**
 * Howl level at the source (the takes are levelled to -17 LUFS): kept genuinely distant
 * so village dogs add rural unease without nagging or fatiguing the player.
 */
const DOG_VOLUME = 0.36;
const DOG_ANSWER_VOLUME = 0.55;
/** Distance falloff for the dogs: full level within 10 m, gently trailing off to 120 m. */
const DOG_MIN_DISTANCE = 10;
const DOG_MAX_DISTANCE = 120;
/** Seconds the dogs stay quiet after something hushes them, before they start up again. */
const DOG_HUSH_SECONDS = 150;
/** Seconds between sparse haunting Khmer folklore nocturnal omens (distant Tro, Khloy, dark gong). */
const OMEN_GAP: [number, number] = [38, 72];
/** Share of those omens that are the ghost children laughing far off. */
const CHILDREN_OMEN_CHANCE = 0.35;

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
 * The village's living night, redesigned with real mastered Southeast Asian CC0
 * field recordings (flooded paddy frogs, tropical night crickets, distant Cambodian
 * street dogs, Tokay gecko, scops owl, bamboo & tree creaks) — with the old unverified
 * `amb_ep1_smot` MP3 loop completely removed.
 */
export class NightLife {
  /** Ambient wildlife drops silent before major scares and Act II handover. */
  threatSilence = 0;
  private readonly loops: WildlifeLoop[] = [];
  private readonly calls: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
  private readonly omens: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
  /** Game time until which the dogs are hushed (the field sighting, a mistake at a ward). */
  private dogsHushedUntil = 0;
  /** The Khmer village dog's howls (tools/audio/make-ep1-horror-pack.sh) and where dogs are. */
  private dogs: StaticSound[] = [];
  private dogSpots: Vector3[] = [];
  private nextDog = 24;
  private lastDog = -1;
  private dogAnswer: { at: number; spot: Vector3 } | null = null;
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
  }

  stopForDawn(): void {
    this.stopped = true;
    this.threatSilence = 1;
    for (const l of this.loops) l.sound.stop();
    for (const dog of this.dogs) dog.stop();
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
    const farMists = [pos(-28, -18, 3), pos(28, -14, 3), pos(-24, 24, 3.5), pos(24, 26, 3.5)];
    // Restrained Southeast Asian countryside night loops + sparse eerie Khmer horror omens
    // (lonely bowed Tro fiddle, bamboo Khloy sigh, dark temple gong, children laughing far off),
    // with the village's howling dogs as their own background layer.
    const dogs: { sounds: StaticSound[]; near: Vector3[]; name: string }[] = [];
    await Promise.all([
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
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const quietTarget = this.game.threatActive ? 0.92 : this.localSilence() * 0.9;
    this.presenceQuiet += (quietTarget - this.presenceQuiet) * (1 - Math.exp(-dt / 0.8));
    const keep = Math.max(0, 1 - Math.max(this.threatSilence, this.presenceQuiet));
    for (const l of this.loops) l.sound.volume = l.base * keep;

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
    if (t < this.nextDog) return;
    const spot = this.dogSpots[Math.floor(this.rand() * this.dogSpots.length)];
    this.howl(spot, DOG_VOLUME * (0.85 + this.rand() * 0.15), 0.95 + this.rand() * 0.1);
    if (this.rand() < DOG_ANSWER_CHANCE && this.dogSpots.length > 1) {
      let other = spot;
      while (other === spot) other = this.dogSpots[Math.floor(this.rand() * this.dogSpots.length)];
      const delay = DOG_ANSWER_DELAY[0] + this.rand() * (DOG_ANSWER_DELAY[1] - DOG_ANSWER_DELAY[0]);
      this.dogAnswer = { at: t + delay, spot: other };
    }
    this.nextDog = t + DOG_GAP[0] + this.rand() * (DOG_GAP[1] - DOG_GAP[0]);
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
