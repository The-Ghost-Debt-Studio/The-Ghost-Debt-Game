import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { LevelMarker } from "@/core/levelBuilder";
import { addStaticBox } from "@/core/physics";
import { seededRandom } from "@/audio/synth";
import type { DreadScore } from "@/audio/DreadScore";
import { gutter } from "@/shared/motion/flicker";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { cordSnap } from "../audio/forestSounds";
import { OLD_SHRINE } from "../data/oldForest";
import { trailNear } from "../data/oldForestPath";
import {
  EXTRA,
  OLD_SHRINE_LAMP,
  OLD_SHRINE_OPENED,
  SHRINE_SCARE,
  ShrineScare,
  TokenProcession,
  type ProcessionCue,
  type ShrineCue,
  type ShrineStage,
} from "../data/oldShrine";
import { buildOldShrine, type OldShrineModel, type ShrineAssets } from "./OldShrineModel";
import { ShrineGirlPresence } from "./ShrineGirlPresence";
import { ALTAR, SHRINE_ANSWERED } from "../data/shrineRite";
import { ShrineRite } from "./ShrineRite";
import { touchable } from "./ShrineRiteModel";
import type { ShrineWoods } from "./shrineStrings";
import { TrailGate, type Say } from "./TrailGate";

/** The nine on the altar: how bright they are together, and how high their light stands (m). */
const ALTAR_GLOW = 13;
const ALTAR_LIGHT = 1.02;
/** From this far off the doors are heard to shut when the token burns (m). */
const CARRIES = 13;
/** How far each leaf comes open (radians): neither goes all the way, and not alike. */
const OPEN = [2.02, 1.64] as const;
/** How long they take to swing open (s), and how fast they slam shut when the seal breaks (s). */
const SWING = 3.1;
const SLAM = 0.24;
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
  /** Act III Bronze Token dread procession along the dark old-forest trail. */
  readonly procession = new TokenProcession();
  /** The gate across the trail, and the candle altar before the doors. */
  readonly gate: TrailGate;
  readonly rite: ShrineRite;
  /** The act's stingers, once they are made (ActOne). */
  get score(): DreadScore | null {
    return this.stings;
  }
  set score(score: DreadScore | null) {
    this.stings = score;
    this.gate.score = score;
  }
  private stings: DreadScore | null = null;
  private readonly chamber: Vector3;
  private readonly doorway: Vector3;
  private readonly extra: Vector3;
  private readonly seatedPresence: ShrineGirlPresence;
  private readonly standingPresence: ShrineGirlPresence;
  private readonly groundAt: (x: number, z: number) => number;
  private savedPasserPos: Vector3 | null = null;
  private snap: StaticSound | null = null;
  private time = 0;
  /** 0 shut, 1 open. */
  private swing = 0;
  private opening = false;
  private slamming = false;
  /** Seconds since the candles began to go out; below 0 they burn. */
  private dying = -1;
  private shown = true;
  /** The token has burned: the doors are shut, and nothing here burns any more. */
  private answered = false;
  /** Sora has been here while it had not burned yet. */
  private tokenWhole = false;
  private readonly slamTimers = new Set<ReturnType<typeof setTimeout>>();
  /** Where the candlelight stands: before the doors, or over the altar once those are out. */
  private readonly glowAt: Vector3;
  private onAltar = false;
  /** How far Sora's own flame is drawn down by this place, 1 not at all. */
  private drawn = 1;
  private readonly processionRustled = new Set<number>();
  private lightSpectral = false;

  constructor(
    private readonly game: Game,
    assets: ShrineAssets,
    groundAt: (x: number, z: number) => number,
    floor: Mesh | null,
    threadFrom: Vector3 | null,
    woods: ShrineWoods,
    save: () => Promise<unknown>,
    remember: (id: string) => void,
    say: Say,
    private readonly isLampLit: () => boolean = () => false,
  ) {
    const scene = game.scene;
    this.groundAt = groundAt;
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

    this.gate = new TrailGate(game, this.model, groundAt, save, remember, say);
    this.seatedPresence = new ShrineGirlPresence(scene, this.model.seated, "seated");
    this.standingPresence = new ShrineGirlPresence(scene, this.model.standing, "standing");
    this.rite = new ShrineRite(
      game,
      this.model,
      {
        listening: () => this.scare.opened || this.scare.stage === "parting",
        dead: () => this.answered,
        breathe: () => this.breathe(),
        awaken: () => this.awaken(),
        lampLit: () => this.isLampLit(),
      },
      save,
      remember,
      say,
    );
    this.glowAt = light.position.clone();
    this.offerDoors();
    game.bus.on("interact:focus", ({ id }) => {
      if (id === "interact_shrine_doors" && !this.scare.opened && !this.answered) {
        game.hints.show("hint.shrineDoors", 4);
      }
    });
    game.bus.on("interact:use", ({ id }) => {
      if (id !== "interact_shrine_doors" || this.scare.opened || this.answered) return;
      if (game.cutscene || game.threatActive || game.hiding || game.inspecting) return;
      this.awaken();
    });
    game.scene.onDisposeObservable.addOnce(() => this.clearSlamTimers());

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
    return this.scare.active || this.gate.active;
  }

  /** 0–1: cold presence chill from the white-dress girl & Act III Bronze Token procession. */
  get chill(): number {
    return Math.max(
      this.seatedPresence.chill,
      this.standingPresence.chill,
      this.gate.chill,
      this.procession.chill,
    );
  }

  /** 0–1: Act III Bronze Token forest trail dread pressure for DreadScore. */
  get processionDread(): number {
    return this.procession.dread;
  }

  /** 0–1: Act III Bronze Token forest hush driving NightLife insect silence. */
  get processionSilence(): number {
    return this.procession.silence;
  }

  /** Resolves once shrine cloth/stone/bark detail maps are bound to materials. */
  get grainReady(): Promise<void> {
    return this.model.grainReady;
  }

  /** Focused camera view inside the shrine clearing framing seated, standing, and passer together. */
  get warmView(): { readonly eye: Vector3; readonly target: Vector3 } {
    this.model.root.computeWorldMatrix(true);
    const world = (local: Vector3) =>
      Vector3.TransformCoordinates(local, this.model.root.getWorldMatrix());
    return {
      eye: world(new Vector3(0.35, 1.55, 7.6)),
      target: world(new Vector3(0.25, 1.15, 0.2)),
    };
  }

  /**
   * Deterministically stages all three shrine-girl apparitions (`solid`, `fading`, or `hidden`)
   * for two fast focused WebGPU warmup passes at `warmView` (zero per-frame oscillation!).
   */
  setWarmMode(mode: "hidden" | "solid" | "fading"): void {
    const { passer, root, light } = this.model;
    if (mode === "hidden") {
      if (this.savedPasserPos) {
        passer.root.position.copyFrom(this.savedPasserPos);
        this.savedPasserPos = null;
      }
      this.seatedPresence.setWarmMode("hidden");
      this.standingPresence.setWarmMode("hidden");
      this.gate.setWarmMode("hidden");
      return;
    }
    root.setEnabled(true);
    light.setEnabled(true);
    if (!this.savedPasserPos) this.savedPasserPos = passer.root.position.clone();
    root.computeWorldMatrix(true);
    const spot = Vector3.TransformCoordinates(new Vector3(-0.75, 0, 4.9), root.getWorldMatrix());
    passer.root.position.set(spot.x, this.groundAt(spot.x, spot.z), spot.z);
    this.seatedPresence.setWarmMode(mode);
    this.standingPresence.setWarmMode(mode);
    this.gate.setWarmMode(mode);
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    await Promise.all([this.gate.makeSounds(), this.rite.makeSounds()]);
    const rate = audio.context.sampleRate;
    this.snap = await audio.spatialSound(
      "old_shrine_cotton",
      audio.buffer(cordSnap(rate, seededRandom(86118)), rate),
      "sfx",
      this.doorway,
      { minDistance: 1.2, maxDistance: 16, volume: 0.55 },
    );
    this.snap.playbackRate = 0.82;
  }

  update(dt: number, lights: VillageLights, sounds: VillageAudio, blocked: boolean): void {
    const { game, scare } = this;
    const feet = game.player.feet;
    const distance = Math.hypot(feet.x - this.doorway.x, feet.z - this.doorway.z);
    if (!this.answered && game.flags.get(SHRINE_ANSWERED, false)) this.fallSilent();
    const ritualOpen =
      game.flags.get("ep1.ritual.tokenPlaced", false) ||
      (game.flags.get("ep1.ritual.ready", false) &&
        !game.flags.get("ep1.village.puzzlesActive", false));
    if (
      !this.answered &&
      scare.stage !== "spent" &&
      (game.flags.get(OLD_SHRINE_OPENED, false) || ritualOpen) &&
      !scare.opened
    )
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
      this.animate(dt, sounds);
      this.rite.update(dt, this.time, sounds);
    }
    this.stepProcession(dt, distance, lights, sounds, blocked);
    this.gate.update(dt, lights, sounds, blocked || this.scare.active);
    const burning = near || this.answered ? this.burning(0.5) : 1;
    const flicker =
      0.9 + 0.07 * Math.sin(this.time * 8.7) * Math.sin(this.time * 5.3) + 0.1 * gutter(this.time);
    const altar = burning > 0.002 ? 0 : this.rite.glow;
    if (altar > 0 !== this.onAltar) this.moveLight(altar > 0);
    const spectral =
      !this.answered && burning <= 0.002 && altar <= 0.002 && this.procession.dread > 0.08;
    if (spectral !== this.lightSpectral) {
      this.lightSpectral = spectral;
      if (spectral) {
        this.model.light.diffuse.set(0.5, 0.62, 0.78);
        this.model.light.specular.set(0.22, 0.28, 0.38);
      } else {
        this.model.light.diffuse.set(1, 0.47, 0.15);
        this.model.light.specular.set(0.5, 0.25, 0.09);
      }
    }
    const level =
      altar > 0
        ? ALTAR_GLOW * altar
        : burning > 0.002
          ? GLOW * burning
          : spectral
            ? 4.2 * this.procession.dread
            : 0;
    this.model.light.intensity = level > 0.02 ? level * flicker : 0;
    // Keep shrine light enabled while inside the forest clearing (intensity 0 when candles die)
    // so extinguishing candles never triggers mid-scare WebGPU shader recompiles across the shrine.
    this.model.light.setEnabled(near);
    this.draw(dt, distance, lights, blocked);
    // The wick she carries is drawn down, not the candles among the trees.
    lights.practicalLevels.set(OLD_SHRINE_LAMP, burning / Math.max(0.2, this.drawn));
  }

  private moveLight(onAltar: boolean): void {
    this.onAltar = onAltar;
    const { light } = this.model;
    if (onAltar) light.position.set(ALTAR.x, ALTAR_LIGHT, ALTAR.z);
    else light.position.copyFrom(this.glowAt);
    this.model.redrawShadows();
  }

  /** What sits in there lets its breath go. */
  private breathe(): void {
    this.score?.sting("drop", 0.4);
  }

  /** Parts the shrine cords and starts swinging the doors open immediately. */
  private awaken(): void {
    if (this.answered || this.scare.opened || this.scare.stage === "parting") return;
    const cues = this.scare.part();
    if (cues.includes("snap")) {
      this.snap?.play();
      this.part();
    }
  }

  /**
   * The bronze token has burned before the shrine (or back at the farm): the candles go out and
   * the doors slam shut violently right in front of Sora when she stands in the clearing.
   */
  heedToken(burned: boolean, sounds: VillageAudio): void {
    const { flags, player } = this.game;
    if (!burned) {
      this.tokenWhole = true;
      return;
    }
    if (this.answered || flags.get(SHRINE_ANSWERED, false)) return;
    flags.set(SHRINE_ANSWERED, true);
    // A game saved after it burned finds it so, with nothing to hear.
    if (!this.tokenWhole) {
      this.fallSilent();
      return;
    }
    const way = this.doorway.subtract(player.feet);
    const far = way.length();
    if (far < 14) {
      this.model.strings.gust();
      sounds.play("doorSlam", this.doorway, 0.96, 0.72);
      this.afterSlam(140, () => sounds.play("doorSlam", this.doorway, 0.82, 0.64));
      player.jolt?.(0.65);
      this.fallSilent(true);
      return;
    }
    // From where the shrine lies, as far off as it can still be heard.
    const heard = player.feet.add(way.scale(Math.min(1, CARRIES / Math.max(1, far))));
    heard.y = player.feet.y + 1.4;
    sounds.play("doorSlam", heard, 0.62, 0.62);
    this.afterSlam(330, () => sounds.play("doorSlam", heard, 0.5, 0.56));
    this.fallSilent();
  }

  private afterSlam(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.slamTimers.delete(timer);
      if (!this.game.scene.isDisposed) run();
    }, ms);
    this.slamTimers.add(timer);
  }

  private clearSlamTimers(): void {
    for (const timer of this.slamTimers) clearTimeout(timer);
    this.slamTimers.clear();
  }

  /** Allows inspecting the tied shrine doors until they open or fall silent. */
  private offerDoors(): void {
    const targets = [...this.model.doors, ...this.model.tied];
    if (this.scare.opened || this.answered) {
      this.game.interaction.remove("interact_shrine_doors");
      for (const mesh of targets) mesh.isPickable = false;
      return;
    }
    this.game.interaction.add("interact_shrine_doors", touchable(targets), this.model.doors);
  }

  /** Re-syncs shrine doors, scares, gate knots, and nine-candle altar after checkpoint retry. */
  resetForRetry(): void {
    this.clearSlamTimers();
    const flags = this.game.flags;
    this.answered = false;
    this.tokenWhole = !flags.get("ep1.seal1.broken", false);
    this.opening = false;
    this.slamming = false;
    this.swing = 0;
    this.dying = -1;
    this.drawn = 1;
    this.onAltar = false;
    this.model.light.position.copyFrom(this.glowAt);
    this.snap?.stop();
    this.procession.reset();
    this.processionRustled.clear();
    this.seatedPresence.hideInstant();
    this.standingPresence.hideInstant();
    for (const { head } of this.model.watchers) {
      head.rotation.y = 0;
      head.rotation.z = 0;
    }
    if (flags.get(SHRINE_ANSWERED, false)) {
      this.fallSilent();
    } else if (flags.get(OLD_SHRINE_OPENED, false)) {
      this.standOpen();
    } else {
      this.scare.reset();
      for (const mesh of this.model.tied) mesh.setEnabled(true);
      for (const mesh of this.model.parted) mesh.setEnabled(false);
      this.model.holdAgain();
      this.pose();
      this.model.faceVotives(null);
      this.offerDoors();
    }
    this.gate.resetForRetry();
    this.rite.resetForRetry();
    this.model.redrawShadows();
  }

  /** Shut, dark, and nobody in there. */
  private fallSilent(animateSlam = false): void {
    this.answered = true;
    this.scare.spend();
    this.procession.reset();
    this.processionRustled.clear();
    this.offerDoors();
    this.opening = false;
    if (animateSlam && this.swing > 0.02) {
      this.slamming = true;
    } else {
      this.slamming = false;
      this.swing = 0;
    }
    this.dying = 60;
    if (this.game.flags.get(OLD_SHRINE_OPENED, false)) {
      this.part();
      this.model.letGo();
    }
    this.seatedPresence.hideInstant();
    this.standingPresence.hideInstant();
    this.pose();
    this.model.burn(0, () => 0, this.doorway);
    this.rite.putOut();
  }

  /** 1 while a candle burns, 0 once it is out; `order` 0–1, the first to go and the last. */
  private burning(order: number): number {
    if (this.dying < 0) return 1;
    return Math.max(0, Math.min(1, 1 - (this.dying - order * DIES) / 0.14));
  }

  /** Sora's lantern sinks as they come into the ring, and during the Act III Bronze Token procession. */
  private draw(dt: number, distance: number, lights: VillageLights, blocked: boolean): void {
    const { lit, dark, from, to } = DRAWN;
    const inside = Math.max(0, Math.min(1, (to - distance) / (to - from)));
    const processionHold = !blocked && this.procession.dread > 0.15 ? inside * 0.65 : 0;
    const held = blocked ? 0 : this.scare.stage === "spent" ? processionHold : inside;
    const target = 1 - held * (1 - (this.dying < 0 ? lit : dark));
    if (this.drawn === 1 && target === 1) return;
    this.drawn += (target - this.drawn) * (1 - Math.exp(-dt * 1.7));
    if (Math.abs(this.drawn - target) < 0.004) this.drawn = target;
    if (!blocked) lights.wick = this.drawn;
  }

  /**
   * Act III Climax Walk: when Sora carries the refused Bronze Token back through the old forest
   * to the abandoned shrine hearth, the woods fall into a cold vacuum, distant Neak Ta tremors
   * answer from ahead, red cords shiver, and the straw watchers silently turn toward her.
   */
  private stepProcession(
    dt: number,
    clearingDistance: number,
    lights: VillageLights,
    sounds: VillageAudio,
    blocked: boolean,
  ): void {
    const flags = this.game.flags;
    const active =
      !this.answered &&
      !blocked &&
      flags.get("ep1.ritual.coffinRefused", false) &&
      !flags.get("ep1.ritual.tokenPlaced", false) &&
      !flags.get("ep1.seal1.broken", false);
    const feet = this.game.player.feet;
    const trail = trailNear(feet.x, feet.z);
    const cues = this.procession.update(dt, {
      active,
      trailDistance: trail.distance,
      trailAlong: trail.along,
      clearingDistance,
    });
    for (const cue of cues) this.playProcessionCue(cue, feet, lights, sounds);
    if (active && this.procession.ringAwake && clearingDistance < 14) {
      this.watchProcession(dt, feet);
    }
  }

  private playProcessionCue(
    cue: ProcessionCue,
    feet: Vector3,
    lights: VillageLights,
    sounds: VillageAudio,
  ): void {
    const ahead = Vector3.Lerp(feet, this.doorway, 0.35);
    ahead.y = feet.y + 1.2;
    if (cue === "vacuum") {
      sounds.triggerVacuum(4.8, 0.03);
      this.model.strings.gust();
      this.score?.sting("drop", 0.38);
    } else if (cue === "tremor") {
      sounds.play("neakTaStep", ahead, 0.72, 0.78);
      sounds.play("neakTaDread", this.doorway, 0.34, 0.85);
      this.gate.scaryDissolveLights(lights);
    } else if (cue === "cordGust") {
      this.model.strings.gust();
      this.score?.sting("rise", 0.48);
      sounds.play("woodCreak", this.doorway, 0.68, 0.74);
    } else if (cue === "ringAwake") {
      this.model.strings.gust();
      this.model.faceVotives(feet);
      sounds.play("neakTaStep", this.doorway, 0.56, 0.72);
    }
  }

  /** Straw watchers slowly creep their heads toward Sora as she carries the Bronze Token into the ring. */
  private watchProcession(dt: number, feet: Vector3): void {
    let moved = false;
    for (const [idx, { root, head }] of this.model.watchers.entries()) {
      const viewDot = this.facing(root.position);
      if (viewDot > 0.96) continue;
      const to = Math.atan2(feet.x - root.position.x, feet.z - root.position.z) - root.rotation.y;
      const round = Math.atan2(Math.sin(to), Math.cos(to));
      const target = round - Math.sign(round) * Math.min(SHORT, Math.abs(round));
      // Shortest signed angular path prevents 353-degree wrap flips when Sora crosses behind a watcher.
      const diff = Math.atan2(
        Math.sin(target - head.rotation.y),
        Math.cos(target - head.rotation.y),
      );
      if (Math.abs(diff) >= 0.03) {
        const rate = viewDot > 0.65 ? 0.45 : 1.25;
        head.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * rate);
        moved = true;
      }
      // Subtle crooked straw-neck tilt as each watcher locks onto Sora.
      const tiltTarget = (idx % 2 === 0 ? 1 : -1) * 0.075;
      const tiltDiff = tiltTarget - head.rotation.z;
      if (Math.abs(tiltDiff) > 0.004) {
        head.rotation.z += Math.sign(tiltDiff) * Math.min(Math.abs(tiltDiff), dt * 0.22);
      }
      const dist = Math.hypot(feet.x - root.position.x, feet.z - root.position.z);
      if (moved && dist < 8.5 && !this.processionRustled.has(idx)) {
        this.processionRustled.add(idx);
        this.gate.playStrawRustle(root.position, 0.56);
      }
    }
    if (moved) this.model.redrawShadows();
  }

  /** Where a save finds it: open, dark, and nobody in there. */
  private standOpen(): void {
    this.scare.spend();
    this.offerDoors();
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
        this.game.interaction.remove("interact_shrine_doors");
        for (const mesh of [...model.doors, ...model.tied]) mesh.isPickable = false;
        model.strings.gust();
        sounds.play("doorCreak", this.doorway, 0.85, 0.72);
        break;
      case "lampOut":
        // Behind their back: she smoothly condenses inside the dark doorway, head bowed low,
        // and every clay votive has silently turned toward Sora.
        this.seatedPresence.appear();
        model.faceVotives(this.game.player.feet);
        this.game.flags.set(OLD_SHRINE_OPENED, true);
        break;
      case "breath":
        sounds.triggerVacuum(1.9, 0.03);
        this.score?.sting("drop", 0.65);
        sounds.play("preayNeck", this.chamber, 0.36, 0.84);
        break;
      case "rise":
        this.seatedPresence.vanish("slip");
        model.letGo();
        this.standingPresence.appear();
        break;
      case "meet":
        this.score?.sting("shock", 0.58);
        this.game.atmosphere.scare();
        sounds.triggerVacuum(2.4, 0.04);
        sounds.play("ghostGlide", this.extra, 0.38, 0.78);
        break;
      case "vanish":
        // Brief cold lamp shiver as she locks eyes & smoothly melts away into dark forest mist.
        this.gate.scaryDissolveLights(lights);
        this.game.atmosphere.scare();
        sounds.play("preayNeck", this.extra, 0.48, 0.92);
        sounds.play("ghostGlide", this.extra, 0.66, 0.76);
        this.game.player.jolt?.(0.14);
        this.standingPresence.vanish("scary");
        break;
      case "slip":
        this.seatedPresence.vanish("slip");
        model.letGo();
        this.standingPresence.vanish("slip");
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

  private animate(dt: number, sounds: VillageAudio): void {
    const eye = this.game.camera.globalPosition;
    const seatedLooked = this.scare.stage === "seated" && this.facing(this.doorway) > 0.72;
    const standingLooked = this.scare.stage === "standing" && this.facing(this.extra) > 0.72;
    const seatedCue = this.seatedPresence.update(dt, this.time, eye, seatedLooked);
    if (seatedCue.shouldPlayCockCue) {
      sounds.play("preayNeck", this.chamber, 0.26, 0.8);
    }
    const standingCue = this.standingPresence.update(dt, this.time, eye, standingLooked);
    if (standingCue.shouldPlayTurnCue) {
      sounds.play("preayNeck", this.extra.add(new Vector3(0, 0.2, 0)), 0.54, 0.84);
    }

    this.model.strings.sway(dt, STILL[this.scare.stage] ?? 0.55);
    if (this.slamming && this.swing > 0) {
      this.swing = Math.max(0, this.swing - dt / SLAM);
      this.pose();
      if (this.swing <= 0) {
        this.slamming = false;
        this.model.redrawShadows();
      }
    } else if (this.opening && this.swing < 1) {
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
