import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { LevelMarker } from "@/core/levelBuilder";
import { addStaticBox } from "@/core/physics";
import { rattlingBreath, seededRandom } from "@/audio/synth";
import type { DreadScore } from "@/audio/DreadScore";
import { gutter } from "@/shared/motion/flicker";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { silkWebSnap } from "../audio/chanthouSounds";
import { OLD_SHRINE } from "../data/oldForest";
import {
  EXTRA,
  OLD_SHRINE_LAMP,
  OLD_SHRINE_OPENED,
  SHRINE_SCARE,
  ShrineScare,
  type ShrineCue,
  type ShrineStage,
} from "../data/oldShrine";
import {
  buildOldShrine,
  type Figure,
  type OldShrineModel,
  type ShrineAssets,
} from "./OldShrineModel";
import type { ShrineWoods } from "./shrineStrings";

/** How far each leaf comes open (radians): neither goes all the way, and not alike. */
const OPEN = [2.02, 1.64] as const;
/** How long they take (s). */
const SWING = 3.1;
/** The candles' light on the shrine and whoever stands round it. */
const GLOW = 40;
/** Their light goes out one after another, in about this long (s). */
const DIES = 0.6;
/**
 * Inside the ring Sora's own flame draws down to this much: the candles do the lighting, from
 * below, until they are out. On the way in it still shows the straw people's backs.
 */
const DRAWN = { lit: 0.32, dark: 0.62, from: 4.9, to: 8.2 } as const;
/** What hangs on the cords stirs a little while it taps, and stops when that does (0–1). */
const STILL: Partial<Record<ShrineStage, number>> = { tapping: 0, listening: 1, parting: 1 };
/** A straw neck turns all the way round, but never quite to them. */
const SHORT = 0.06;

/**
 * The abandoned shrine at the end of the old forest's trail (data/oldForest): the ring of straw
 * people round it, the face over its doors, which are nailed and tied shut from outside with red
 * cord and a yantra cloth, its candles still burning, and something in there that taps. The scare itself is ShrineScare's; this is its wood, its light
 * and its sounds. Finding it is nobody's task, and nothing here says what it was for.
 */
export class OldShrine {
  readonly model: OldShrineModel;
  /** The candles, for VillageLights to light the trees round about with the other practicals. */
  readonly lamp: LevelMarker;
  /** What the shrine's own light falls on, and the practicals' must not light again. */
  readonly candlelit: readonly AbstractMesh[];
  readonly scare = new ShrineScare();
  /** The act's stingers, once they are made (ActOne). */
  score: DreadScore | null = null;
  private readonly chamber: Vector3;
  private readonly doorway: Vector3;
  private readonly extra: Vector3;
  private snap: StaticSound | null = null;
  private breath: StaticSound | null = null;
  private time = 0;
  /** 0 shut, 1 open. */
  private swing = 0;
  private opening = false;
  /** Seconds since the candles began to go out; below 0 they burn. */
  private dying = -1;
  private shown = true;
  /** How far Sora's own flame is drawn down by this place, 1 not at all. */
  private drawn = 1;

  constructor(
    private readonly game: Game,
    assets: ShrineAssets,
    groundAt: (x: number, z: number) => number,
    floor: Mesh | null,
    threadFrom: Vector3 | null,
    woods: ShrineWoods,
  ) {
    const scene = game.scene;
    const at = new Vector3(OLD_SHRINE.x, groundAt(OLD_SHRINE.x, OLD_SHRINE.z), OLD_SHRINE.z);
    this.model = buildOldShrine(scene, assets, {
      at,
      yaw: OLD_SHRINE.yaw,
      threadFrom,
      woods,
      groundAt,
      floor,
      shadowMap: game.preset.shadowedFlames > 0 ? game.preset.flameShadowMapSize : 0,
    });
    const { root, meshes, light } = this.model;
    const world = (local: Vector3) => Vector3.TransformCoordinates(local, root.getWorldMatrix());
    this.chamber = world(new Vector3(0, 1.25, -0.1));
    this.doorway = world(new Vector3(0, 1.3, 0.4));
    this.extra = world(new Vector3(EXTRA.x, 1.2, EXTRA.z));
    this.candlelit = floor ? [...meshes, floor] : meshes;

    const node = new TransformNode(OLD_SHRINE_LAMP, scene);
    node.position.copyFrom(world(light.position));
    this.lamp = {
      name: OLD_SHRINE_LAMP,
      position: node.position,
      yaw: 0,
      extras: { watts: 14, radius: 11, color: [1, 0.47, 0.15] },
      node,
    };

    // The platform with its steps and the clay rows, the house on it, the roots' feet and the
    // straw people's stakes: nothing to be caught on.
    const solid = (name: string, size: Vector3, centre: Vector3, yaw = OLD_SHRINE.yaw) => {
      const box = CreateBox(
        `old_shrine_solid_${name}`,
        { width: size.x, height: size.y, depth: size.z },
        scene,
      );
      box.position.copyFrom(centre);
      box.rotation.y = yaw;
      box.isVisible = false;
      box.isPickable = false;
      box.computeWorldMatrix(true);
      addStaticBox(box, "stone");
    };
    solid("house", new Vector3(2.1, 3, 2.5), world(new Vector3(0, 1.1, 0.3)));
    solid("rows", new Vector3(2.5, 1.4, 1.1), world(new Vector3(0, 0.3, 1.72)));
    for (const side of [-1, 1])
      solid(`roots_${side}`, new Vector3(0.7, 2, 2.1), world(new Vector3(side * 1.3, 0.6, 0.3)));
    for (const [n, { root: figure }] of this.model.watchers.entries())
      solid(
        `watcher_${n}`,
        new Vector3(0.42, 2.4, 0.42),
        figure.position.add(new Vector3(0, 0.9, 0)),
        figure.rotation.y,
      );
  }

  /** The doors are coming open, or somebody is being followed: nothing else should start. */
  get active(): boolean {
    return this.scare.active;
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    // The thread alone, without the loom's bobbin that falls after it.
    const cotton = silkWebSnap(rate, seededRandom(86118)).slice(0, Math.floor(rate * 0.33));
    for (let i = 0, n = Math.floor(rate * 0.05); i < n; i++) cotton[cotton.length - 1 - i] *= i / n;
    this.snap = await audio.spatialSound(
      "old_shrine_cotton",
      audio.buffer(cotton, rate),
      "sfx",
      this.doorway,
      { minDistance: 1.2, maxDistance: 16, volume: 0.55 },
    );
    this.snap.playbackRate = 0.82;
    this.breath = await audio.spatialSound(
      "old_shrine_breath",
      audio.buffer(rattlingBreath(rate, seededRandom(86119)), rate),
      "threat",
      this.chamber,
      { minDistance: 1.4, maxDistance: 18, volume: 0.62 },
    );
    this.breath.playbackRate = 0.72;
  }

  update(dt: number, lights: VillageLights, sounds: VillageAudio, blocked: boolean): void {
    const { game, scare } = this;
    const feet = game.player.feet;
    const distance = Math.hypot(feet.x - this.doorway.x, feet.z - this.doorway.z);
    if (scare.stage !== "spent" && game.flags.get(OLD_SHRINE_OPENED, false) && !scare.opened)
      this.standOpen();
    const near = distance < 60;
    if (near !== this.shown) {
      this.shown = near;
      this.model.root.setEnabled(near);
      for (const { root } of this.model.watchers) root.setEnabled(near);
    }
    if (near) {
      this.time += dt;
      this.move(dt, distance, lights, sounds, blocked);
      this.animate(dt);
    }
    const burning = near ? this.burning(0.5) : 1;
    const flicker =
      0.9 + 0.07 * Math.sin(this.time * 8.7) * Math.sin(this.time * 5.3) + 0.1 * gutter(this.time);
    this.model.light.intensity = GLOW * burning * flicker;
    this.model.light.setEnabled(near && burning > 0.002);
    this.draw(dt, distance, lights, blocked);
    // The wick she carries is drawn down, not the candles among the trees.
    lights.practicalLevels.set(OLD_SHRINE_LAMP, burning / Math.max(0.2, this.drawn));
  }

  /** 1 while a candle burns, 0 once it is out; `order` 0–1, the first to go and the last. */
  private burning(order: number): number {
    if (this.dying < 0) return 1;
    return Math.max(0, Math.min(1, 1 - (this.dying - order * DIES) / 0.14));
  }

  /** Sora's lantern sinks as they come into the ring, and half recovers once the candles are out. */
  private draw(dt: number, distance: number, lights: VillageLights, blocked: boolean): void {
    const { lit, dark, from, to } = DRAWN;
    const inside = Math.max(0, Math.min(1, (to - distance) / (to - from)));
    const held = blocked || this.scare.stage === "spent" ? 0 : inside;
    const target = 1 - held * (1 - (this.dying < 0 ? lit : dark));
    if (this.drawn === 1 && target === 1) return;
    this.drawn += (target - this.drawn) * (1 - Math.exp(-dt * 1.7));
    if (Math.abs(this.drawn - target) < 0.004) this.drawn = target;
    if (!blocked) lights.wick = this.drawn;
  }

  /** Where a save finds it: open, dark, and nobody in there. */
  private standOpen(): void {
    this.scare.spend();
    this.swing = 1;
    this.dying = 60;
    this.part();
    this.model.letGo();
    this.pose();
    this.model.burn(0, () => 0, this.doorway);
    this.model.faceVotives(this.game.player.feet);
  }

  private move(
    dt: number,
    distance: number,
    lights: VillageLights,
    sounds: VillageAudio,
    blocked: boolean,
  ): void {
    const { feet, speed } = this.game.player;
    if (!blocked && this.scare.watched) this.watch();
    const sense = {
      distance,
      facing: this.facing(this.doorway),
      extra: {
        distance: Math.hypot(this.extra.x - feet.x, this.extra.z - feet.z),
        facing: this.facing(this.extra),
      },
      speed,
      blocked,
    };
    for (const cue of this.scare.update(dt, sense)) this.cue(cue, lights, sounds);
  }

  /** How squarely Sora faces a place: 1 straight at it, -1 with their back to it. */
  private facing(at: Vector3): number {
    const { feet, yaw } = this.game.player;
    const [dx, dz] = [at.x - feet.x, at.z - feet.z];
    return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(0.2, Math.hypot(dx, dz));
  }

  /** The heads come round to Sora, each while nobody sees it move. */
  private watch(): void {
    const { feet } = this.game.player;
    let turned = false;
    for (const { root, head } of this.model.watchers) {
      if (this.facing(root.position) > SHRINE_SCARE.unseen) continue;
      const to = Math.atan2(feet.x - root.position.x, feet.z - root.position.z) - root.rotation.y;
      const round = Math.atan2(Math.sin(to), Math.cos(to));
      const target = round - Math.sign(round) * Math.min(SHORT, Math.abs(round));
      if (Math.abs(target - head.rotation.y) < 0.05) continue;
      head.rotation.y = target;
      turned = true;
    }
    if (turned && this.dying < 0) this.model.redrawShadows();
  }

  private show(figure: Figure, there: boolean): void {
    figure.root.setEnabled(there);
  }

  private cue(cue: ShrineCue, lights: VillageLights, sounds: VillageAudio): void {
    const { model } = this;
    switch (cue) {
      case "tap":
        sounds.play(
          "panelTap",
          this.chamber,
          0.5 + Math.random() * 0.18,
          0.82 + Math.random() * 0.1,
        );
        break;
      case "hush":
        sounds.stopKind("panelTap");
        sounds.triggerVacuum(3.4, 0.03);
        break;
      case "snap":
        this.snap?.play();
        this.part();
        break;
      case "open":
        this.opening = true;
        this.dying = 0;
        model.strings.gust();
        sounds.play("doorCreak", this.doorway, 0.85, 0.72);
        break;
      case "lampOut":
        // Behind their back: somebody sits in there now, and the clay people have all turned.
        this.show(model.seated, true);
        model.faceVotives(this.game.player.feet);
        this.game.flags.set(OLD_SHRINE_OPENED, true);
        break;
      case "breath":
        sounds.triggerVacuum(1.7, 0.03);
        this.breath?.play();
        this.score?.sting("drop", 0.6);
        break;
      case "rise":
        this.show(model.seated, false);
        model.letGo();
        this.show(model.standing, true);
        break;
      case "meet":
        this.score?.sting("shock", 0.5);
        sounds.triggerVacuum(2.2, 0.05);
        break;
      case "vanish":
        // Their flame dips, and nobody stands there when it comes up.
        lights.blackout(0.5);
        sounds.play("bulbFlicker", this.extra, 0.5, 0.8);
        setTimeout(() => this.show(model.standing, false), 120);
        break;
      case "slip":
        this.show(model.seated, false);
        model.letGo();
        this.show(model.standing, false);
        break;
      case "step":
        this.footfall(sounds, 2.5, 0.5);
        break;
      case "lastStep":
        this.footfall(sounds, 1.25, 0.85);
        break;
    }
  }

  /** A wet foot set down on the trail, `behind` metres back from where Sora is going. */
  private footfall(sounds: VillageAudio, behind: number, volume: number): void {
    const { feet } = this.game.player;
    const [dx, dz] = [this.doorway.x - feet.x, this.doorway.z - feet.z];
    const l = Math.max(0.5, Math.hypot(dx, dz));
    const at = new Vector3(feet.x + (dx / l) * behind, feet.y + 0.05, feet.z + (dz / l) * behind);
    sounds.play("ghostStepMud", at, volume, 0.86);
  }

  private part(): void {
    for (const mesh of this.model.tied) mesh.setEnabled(false);
    for (const mesh of this.model.parted) mesh.setEnabled(true);
  }

  private animate(dt: number): void {
    this.model.strings.sway(dt, STILL[this.scare.stage] ?? 0.55);
    if (this.opening && this.swing < 1) {
      this.swing = Math.min(1, this.swing + dt / SWING);
      this.pose();
    }
    if (this.dying > 3) return;
    if (this.dying >= 0) this.dying += dt;
    const { candles } = this.model;
    this.model.burn(
      this.time,
      // The ones nearest the doors first, as if somebody had breathed out through them.
      (i) => this.burning(Math.max(0, Math.min(1, (candles[i].z - 0.7) / 0.4))),
      this.game.camera.globalPosition,
    );
  }

  /** They stick, then give: a jerk off the thread, a slow swing, a settling. */
  private pose(): void {
    const [left, right] = OPEN.map((open, n) => {
      const t = Math.max(0, Math.min(1, n ? this.swing * 1.25 - 0.25 : this.swing * 1.12));
      const ease = t < 1 ? 1 - (1 - t) ** 2.4 : 1;
      return open * (0.94 * ease + 0.06 * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.5));
    });
    this.model.swing(left, right);
  }
}
