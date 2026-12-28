import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import type { Game } from "@/core/Game";
import { addStaticBox } from "@/core/physics";
import { seededRandom } from "@/audio/synth";
import type { DreadScore } from "@/audio/DreadScore";
import type { VillageLights } from "../act1/VillageLights";
import { cordSnap, flameGutter, hurdleSwing, poleRattle, strawShift } from "../audio/forestSounds";
import type { ShrineFolkloreAudio } from "../audio/shrineFolkloreAudio";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageSayOptions } from "../audio/VillageVoice";
import type { VillageLineId } from "../data/villageDialogue";
import { trailAt, trailNear } from "../data/oldForestPath";
import { OLD_SHRINE_OPENED } from "../data/oldShrine";
import { language } from "@/data/strings";
import {
  FOLLOWER,
  formatCandleSquareRows,
  GATE_ALONG,
  GateKnots,
  resolveCandleOrder,
  SHRINE_GATE_OPENED,
  StrawFollower,
  type GateCue,
} from "../data/shrineRite";
import type { Figure, OldShrineModel } from "./OldShrineModel";
import { ShrineGirlPresence } from "./ShrineGirlPresence";
import { touchable } from "./ShrineRiteModel";

/** How far the hurdle swings, away from the farm (radians), and how long it takes (s). */
const SWUNG = -2.02;
const SWING = 2.9;
/** How far open it must be to see past it: nobody is looked at through the poles. */
const CLEAR = 0.86;
/** Someone small stands this far beyond it as it opens (m), and vanishes fast before Sora can run near her. */
const PASSER = { beyond: 6.4, stared: 0.65, looked: 0.8, shy: 5.0 } as const;
/** How high the slack cords lie at the post's foot (m). */
const LIES = 0.05;
/** The hurdle knocks against the poles behind it when it has come this far. */
const LANDS = 0.93;
/** Past here none of it is drawn (m). */
const SIGHT = 32;

/** Sora says a line, and it is written under the picture (audio/VillageVoice). */
export type Say = (id: VillageLineId, options?: VillageSayOptions) => void;

/**
 * The bamboo gate across the old forest's trail and what goes on behind it (data/shrineRite):
 * three knots tied from the farm's side, something that leans on the hurdle from the other, and
 * one of the straw people that comes along behind whoever goes through.
 */
export class TrailGate {
  readonly knots = new GateKnots();
  readonly straw = new StrawFollower();
  score: DreadScore | null = null;
  private readonly at: Vector3;
  private readonly bar: PhysicsAggregate[] = [];
  private readonly passerPresence: ShrineGirlPresence;
  /** Where Sora stood when a knot was taken hold of. */
  private readonly held = new Vector3();
  private readonly falling: { knot: number; time: number }[] = [];
  private snap: StaticSound | null = null;
  private rattle: StaticSound | null = null;
  private rustle: StaticSound | null = null;
  private hinge: StaticSound | null = null;
  private flame: StaticSound | null = null;
  private time = 0;
  /** 0 shut, 1 swung open. */
  private swing = 0;
  private opening = false;
  /** Seconds since something pushed at it; below 0 it hangs still. */
  private pushed = -1;
  /** How long whoever stands beyond it has been looked at (s); below 0 nobody does. */
  private met = -1;
  /** They have said that the straw figure was not there before. */
  private remarked = false;
  private vanishTimer: ReturnType<typeof setTimeout> | null = null;
  private shown = true;

  constructor(
    private readonly game: Game,
    private readonly model: OldShrineModel,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly save: () => Promise<unknown>,
    private readonly remember: (id: string) => void,
    private readonly say: Say,
    private readonly folklore?: ShrineFolkloreAudio,
  ) {
    const { gate, knots, strip } = model.rite;
    this.at = gate.position.clone();
    // The whole width of the trail, in three: the middle one goes when the hurdle does. Just
    // behind the poles, so that the knots are in front of it.
    for (const [x, width] of [
      [-1.6, 1.86],
      [0, 1.34],
      [1.6, 1.86],
    ]) {
      const box = CreateBox(`old_shrine_gate_solid_${x}`, { width, height: 3.4, depth: 0.3 });
      box.position.copyFrom(
        Vector3.TransformCoordinates(new Vector3(x, 1.2, -0.21), gate.computeWorldMatrix(true)),
      );
      box.rotation.y = gate.rotation.y;
      box.isVisible = false;
      box.isPickable = false;
      box.computeWorldMatrix(true);
      this.bar.push(addStaticBox(box, "teak"));
    }
    knots.forEach(({ meshes }, k) =>
      game.interaction.add(`interact_shrine_knot_${k}`, touchable(meshes)),
    );
    game.interaction.add("interact_shrine_strip", touchable(strip));
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => {
      if (!this.handsFree) return;
      if (/^interact_shrine_knot_/.test(id)) game.hints.show("hint.shrineKnot", 4);
      else if (id === "interact_shrine_strip") game.hints.show("hint.shrineStrip", 4);
    });
    this.passerPresence = new ShrineGirlPresence(game.scene, model.passer, "passer");
    this.setDown(this.model.follower);
    game.scene.onDisposeObservable.addOnce(() => {
      if (this.vanishTimer !== null) {
        clearTimeout(this.vanishTimer);
        this.vanishTimer = null;
      }
      this.feetFreezeTimer = 0;
      this.setFeetLocked(false);
    });
  }

  /** Somebody stands beyond the gate: no other scare should start. */
  get active(): boolean {
    return this.met >= 0 || this.pushed >= 0 || this.passerPresence.active;
  }

  /** Cold presence chill from the trail passer (0–1). */
  get chill(): number {
    return this.passerPresence.chill;
  }

  /** Stages trail passer into a deterministic warmup state (`solid`, `fading`, or `hidden`). */
  setWarmMode(mode: "hidden" | "solid" | "fading"): void {
    this.passerPresence.setWarmMode(mode);
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const near = this.at.add(new Vector3(0, 1, 0));
    const make = (name: string, data: Float32Array, options: object, bus: "sfx" | "threat") =>
      audio.spatialSound(name, audio.buffer(data, rate), bus, near, options);
    this.snap = await make(
      "shrine_gate_cord",
      cordSnap(rate, seededRandom(86131)),
      { minDistance: 1, maxDistance: 14, volume: 0.42 },
      "sfx",
    );
    this.rattle = await make(
      "shrine_gate_poles",
      poleRattle(rate, seededRandom(86132)),
      { minDistance: 1.6, maxDistance: 24, volume: 0.8 },
      "threat",
    );
    this.rustle = await make(
      "shrine_follower_straw",
      strawShift(rate, seededRandom(86133)),
      { minDistance: 1.4, maxDistance: 20, volume: 0.62 },
      "threat",
    );
    // Old culms turning on their cords: nothing here has an iron hinge.
    this.hinge = await make(
      "shrine_gate_hinge",
      hurdleSwing(rate, seededRandom(86135)),
      { minDistance: 1.6, maxDistance: 22, volume: 0.72 },
      "sfx",
    );
    this.flame = await make(
      "shrine_flame_gutter",
      flameGutter(rate, seededRandom(86136)),
      { minDistance: 1.2, maxDistance: 10, volume: 0.5 },
      "sfx",
    );
  }

  /** The flame Sora carries dips, and is heard to: there is no wire or bulb out here. */
  gutter(lights: VillageLights, seconds: number): void {
    lights.blackout(seconds);
    if (!this.flame) return;
    this.flame.spatial.position = this.game.player.feet.add(new Vector3(0, 1.1, 0));
    this.flame.play();
  }

  /** Plays a dry spatial straw-watcher rustle at `at` (reused by OldShrine during Act III procession). */
  playStrawRustle(at: Vector3, volume = 0.52): void {
    if (!this.rustle) return;
    this.rustle.spatial.position = at.add(new Vector3(0, 1.35, 0));
    this.rustle.spatial.update?.();
    this.rustle.play({ volume });
  }

  /**
   * Brief cold-draft kerosene tremble during the initial eye-lock hold (without strobing across
   * the silky dissolve) so Sora clearly witnesses her smooth fade into forest shadow mist.
   */
  scaryDissolveLights(lights: VillageLights): void {
    lights.flickerBurst(0.32);
    if (!this.flame) return;
    this.flame.spatial.position = this.game.player.feet.add(new Vector3(0, 1.1, 0));
    this.flame.play();
  }

  update(dt: number, lights: VillageLights, sounds: VillageAudio, blocked: boolean): void {
    const { game } = this;
    this.time += dt;
    const { feet } = game.player;
    const trail = trailNear(feet.x, feet.z);
    const inside = trail.distance < 7;
    if (!this.knots.opened) {
      // Been through already, in this save or an older one: it stands open, and nobody is there.
      const been =
        game.flags.get(SHRINE_GATE_OPENED, false) ||
        game.flags.get(OLD_SHRINE_OPENED, false) ||
        game.flags.get("ep1.ritual.tokenPlaced", false) ||
        (game.flags.get("ep1.ritual.ready", false) &&
          !game.flags.get("ep1.village.puzzlesActive", false));
      if (been || (inside && trail.along > GATE_ALONG + 0.8)) this.standOpen(!been);
    }
    const near = Vector3.Distance(feet, this.at) < SIGHT;
    if (near !== this.shown) {
      this.shown = near;
      this.model.rite.gate.setEnabled(near);
    }
    if (near) {
      this.untie(dt, lights, sounds);
      this.animate(dt);
    }
    if (this.passerPresence.active) {
      const passerAt = this.model.passer.root.position;
      const passerLooked =
        this.met >= 0 && this.swing >= CLEAR && this.facing(passerAt) > PASSER.looked - 0.06;
      const { shouldPlayTurnCue } = this.passerPresence.update(
        dt,
        this.time,
        game.camera.globalPosition,
        passerLooked,
      );
      if (shouldPlayTurnCue) {
        this.folklore?.playTurnWhisper(passerAt.add(new Vector3(0, 1.35, 0)), 0.5);
      }
    }
    if (this.met >= 0) this.meet(dt, lights, sounds, trail.along);
    if (this.feetFreezeTimer > 0) {
      this.feetFreezeTimer = Math.max(0, this.feetFreezeTimer - dt);
      if (blocked || this.feetFreezeTimer <= 0 || !this.passerPresence.bodyVisible) {
        this.feetFreezeTimer = 0;
        this.setFeetLocked(false);
      }
    }
    if (this.knots.opened && inside) this.follow(trail.along, lights, sounds, blocked);
  }

  // ------------------------------------------------------------- the knots

  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.inspecting &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy
    );
  }

  private use(id: string): void {
    if (!this.handsFree) return;
    if (id === "interact_shrine_strip") {
      const order = resolveCandleOrder(this.game.flags);
      const rows = formatCandleSquareRows(order, language);
      this.game.hints.show("note.shrineStrip", 10, { rows });
      this.remember("SB-SHRINE-SQUARE");
      void this.save();
      return;
    }
    const knot = /^interact_shrine_knot_(\d)$/.exec(id);
    if (!knot || !this.knots.begin(Number(knot[1]))) return;
    this.held.copyFrom(this.game.player.feet);
    this.game.hands?.animate("reach");
    this.game.hints.show("note.shrineUntying", 2);
    this.rustle?.play({ volume: 0.25 });
  }

  private untie(dt: number, lights: VillageLights, sounds: VillageAudio): void {
    const knot = this.knots.at;
    const moved = Vector3.Distance(this.game.player.feet, this.held);
    const cue = this.knots.update(dt, moved);
    if (!cue) {
      if (knot >= 0 && this.knots.at < 0) this.game.hints.show("note.shrineKnotSlip", 4);
      return;
    }
    this.snap?.play();
    this.game.interaction.remove(`interact_shrine_knot_${knot}`);
    this.falling.push({ knot, time: 0 });
    this.answer(cue, lights, sounds);
  }

  /** What is on the other side has noticed. */
  private answer(cue: GateCue, lights: VillageLights, sounds: VillageAudio): void {
    const { game } = this;
    if (cue === "hush") {
      // Every insect stops; then one step on wood, a long way in.
      sounds.triggerVacuum(4.2, 0.03);
      sounds.play("woodCreak", this.along(11), 0.7, 0.7);
      this.say("E1-F01-KNOTS", { yieldIfActive: true, delaySeconds: 1.7 });
    } else if (cue === "push") {
      this.pushed = 0;
      this.rattle?.play();
      this.score?.sting("drop", 0.45);
      this.say("E1-F02-LEANS", { yieldIfActive: true, delaySeconds: 2.1 });
    } else {
      this.opening = true;
      if (this.bar.length >= 3) for (const part of this.bar.splice(1, 1)) part.dispose();
      this.hinge?.play();
      sounds.triggerVacuum(2.4, 0.04);
      this.gutter(lights, 0.35);
      const { passer } = this.model;
      const at = trailAt(GATE_ALONG + PASSER.beyond);
      passer.root.position.set(at.x, this.groundAt(at.x, at.z), at.z);
      // Its back to them, going the way they are going — smoothly materializing out of the mist.
      passer.root.rotation.y = Math.atan2(at.dx, at.dz);
      this.passerPresence.appear();
      this.met = 0;
      game.flags.set(SHRINE_GATE_OPENED, true);
      void this.save();
    }
  }

  /** A place `metres` along the trail past the gate, at the height of a chest. */
  private along(metres: number): Vector3 {
    const at = trailAt(GATE_ALONG + metres);
    return new Vector3(at.x, this.at.y + 1.1, at.z);
  }

  private feetLocked = false;
  private feetFreezeTimer = 0;

  private setFeetLocked(locked: boolean): void {
    if (this.feetLocked === locked) return;
    this.feetLocked = locked;
    if (locked) {
      this.game.gated.holdStill = true;
    } else if (!this.game.cutscene && !this.game.hiding && !this.game.inspecting) {
      this.game.gated.holdStill = false;
    }
  }

  private meet(dt: number, lights: VillageLights, sounds: VillageAudio, along: number): void {
    if (this.swing < CLEAR || this.met < 0) return;
    const { passer } = this.model;
    const at = passer.root.position;
    const facing = this.facing(at);
    const distance = Vector3.Distance(this.game.player.feet, at);
    if (facing > PASSER.looked) {
      if (this.met === 0) {
        this.folklore?.playGatePasserSpot(at.add(new Vector3(0, 1.3, 0)), sounds);
        this.score?.sting("drop", 0.45);
        this.game.atmosphere.scare();
        this.game.player.jolt?.(0.35);
        this.feetFreezeTimer = 0.65;
        this.setFeetLocked(true);
      }
      this.met += dt;
    }
    const seen = this.met >= PASSER.stared || (distance < PASSER.shy && facing > 0.45);
    if (!seen && !(this.met > 0 && facing < 0.4) && along > GATE_ALONG - 6 && distance > 3.2)
      return;
    if (this.met > 0) this.say("E1-F03-GONE", { yieldIfActive: true, delaySeconds: 1.4 });
    this.met = -1;
    if (facing > 0.4) {
      // Deep dark gong & haunting weep burst as she dissolves rapidly into forest shadow mist.
      this.scaryDissolveLights(lights);
      this.game.atmosphere.scare();
      this.folklore?.playGatePasserVanish(at.add(new Vector3(0, 1.3, 0)), sounds);
      this.game.player.jolt?.(0.28);
      this.feetFreezeTimer = Math.max(this.feetFreezeTimer, 0.48);
      this.setFeetLocked(true);
      this.passerPresence.vanish("scary");
    } else {
      this.feetFreezeTimer = 0;
      this.setFeetLocked(false);
      this.passerPresence.vanish("slip");
    }
  }

  private standOpen(tell: boolean): void {
    this.knots.open();
    this.straw.gone = true;
    this.swing = 1;
    this.opening = false;
    if (this.bar.length >= 3) for (const part of this.bar.splice(1, 1)) part.dispose();
    this.model.follower.root.setEnabled(false);
    this.model.rite.knots.forEach((_, k) => {
      this.game.interaction.remove(`interact_shrine_knot_${k}`);
      this.drop(k, 1);
    });
    this.pose();
    if (tell) this.game.flags.set(SHRINE_GATE_OPENED, true);
  }

  /** Re-syncs the bamboo gate, knots, hurdle collider, and straw follower after checkpoint retry. */
  resetForRetry(): void {
    const { game } = this;
    if (this.vanishTimer !== null) {
      clearTimeout(this.vanishTimer);
      this.vanishTimer = null;
    }
    this.falling.length = 0;
    this.pushed = -1;
    this.met = -1;
    this.feetFreezeTimer = 0;
    this.setFeetLocked(false);
    this.remarked = false;
    this.passerPresence.hideInstant();
    for (const s of [this.snap, this.rattle, this.rustle, this.hinge, this.flame]) {
      s?.stop();
    }
    const been =
      game.flags.get(SHRINE_GATE_OPENED, false) || game.flags.get(OLD_SHRINE_OPENED, false);
    if (been) {
      this.standOpen(false);
      return;
    }
    this.knots.reset();
    this.straw.reset();
    this.swing = 0;
    this.opening = false;
    this.pose();
    this.model.rite.knots.forEach(({ node, meshes }, k) => {
      node.scaling.set(1, 1, 1);
      node.position.y = 0;
      game.interaction.add(`interact_shrine_knot_${k}`, touchable(meshes));
    });
    if (this.bar.length < 3 && game.scene.getPhysicsEngine()) {
      const { gate } = this.model.rite;
      const box = CreateBox("old_shrine_gate_solid_0", { width: 1.34, height: 3.4, depth: 0.3 });
      box.position.copyFrom(
        Vector3.TransformCoordinates(new Vector3(0, 1.2, -0.21), gate.computeWorldMatrix(true)),
      );
      box.rotation.y = gate.rotation.y;
      box.isVisible = false;
      box.isPickable = false;
      box.computeWorldMatrix(true);
      this.bar.splice(1, 0, addStaticBox(box, "teak"));
    }
    this.model.follower.root.setEnabled(true);
    this.setDown(this.model.follower);
  }

  // ------------------------------------------------------------- one of the straw people

  private setDown({ root }: Figure): void {
    const { along, aside } = this.straw;
    const at = trailAt(along);
    const [x, z] = [at.x - at.dz * aside, at.z + at.dx * aside];
    root.position.set(x, this.groundAt(x, z) - 0.03, z);
    // The first time (before there is anybody) it only looks across the trail; then at them.
    const to = along === FOLLOWER.from ? at : this.game.player.feet;
    root.rotation.y = Math.atan2(to.x - x, to.z - z);
    root.rotation.z = 0.05 * Math.sign(aside);
  }

  private follow(
    along: number,
    lights: VillageLights,
    sounds: VillageAudio,
    blocked: boolean,
  ): void {
    if (this.straw.gone) return;
    const { follower } = this.model;
    const at = follower.root.position;
    const cue = this.straw.update({
      along,
      facing: this.facing(at),
      distance: Vector3.Distance(this.game.player.feet, at),
      blocked: blocked || this.met >= 0,
    });
    if (cue === "moved") {
      this.setDown(follower);
      if (this.rustle) {
        this.rustle.spatial.position = at.add(new Vector3(0, 0.4, 0));
        this.rustle.play();
      }
    } else if (cue === "seen") {
      if (this.straw.along === FOLLOWER.from) return;
      this.score?.sting("shock", 0.34);
      sounds.triggerVacuum(1.6, 0.05);
      if (this.remarked) return;
      this.remarked = true;
      this.say("E1-F04-STRAW", { yieldIfActive: true, delaySeconds: 0.9 });
    } else if (cue === "vanish") {
      this.gutter(lights, 0.45);
      if (this.vanishTimer !== null) clearTimeout(this.vanishTimer);
      this.vanishTimer = setTimeout(() => {
        this.vanishTimer = null;
        if (!this.game.scene.isDisposed && this.straw.gone) follower.root.setEnabled(false);
      }, 120);
    } else if (cue === "slip") follower.root.setEnabled(false);
  }

  /** How squarely Sora faces a place: 1 straight at it, -1 with their back to it. */
  private facing(at: Vector3): number {
    const { feet, yaw } = this.game.player;
    const [dx, dz] = [at.x - feet.x, at.z - feet.z];
    return (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(0.2, Math.hypot(dx, dz));
  }

  // ------------------------------------------------------------- what moves

  private animate(dt: number): void {
    for (const fall of this.falling) {
      fall.time += dt;
      this.drop(fall.knot, Math.min(1, fall.time / 0.4));
    }
    for (let i = this.falling.length - 1; i >= 0; i--)
      if (this.falling[i].time > 0.4) this.falling.splice(i, 1);
    if (this.pushed >= 0) {
      this.pushed += dt;
      if (this.pushed > 1.4) this.pushed = -1;
      this.pose();
    }
    if (this.opening && this.swing < 1) {
      const before = this.swing;
      this.swing = Math.min(1, before + dt / SWING);
      if (before < LANDS && this.swing >= LANDS) this.rattle?.play({ volume: 0.4 });
      this.pose();
    }
  }

  /** A cord let go slides down the post, and lies slack at its foot. `t` 0 tied, 1 down. */
  private drop(knot: number, t: number): void {
    const { node, meshes } = this.model.rite.knots[knot];
    const [tied] = this.heights(meshes);
    // Its turns lose their hold on one another as it lands, and fall flat, each askew.
    const slack = Math.max(0, (t - 0.55) / 0.45);
    const flat = 1 - 0.74 * slack;
    node.scaling.set(1 + 0.05 * slack, flat, 1 + (0.1 + 0.07 * knot) * slack);
    node.position.y = tied + (LIES + 0.014 * knot - tied) * t * t - tied * flat;
  }

  private readonly lows = new Map<Mesh, number>();
  /** How high each of these hung to begin with, over the gate's foot. */
  private heights(meshes: readonly Mesh[]): number[] {
    return meshes.map((mesh) => {
      let low = this.lows.get(mesh);
      if (low === undefined) {
        mesh.computeWorldMatrix(true);
        const { centerWorld, extendSizeWorld } = mesh.getBoundingInfo().boundingBox;
        // The hanging ends fold up under it.
        low = centerWorld.y + extendSizeWorld.y * 0.4 - this.at.y;
        this.lows.set(mesh, low);
      }
      return low;
    });
  }

  private pose(): void {
    const shake =
      this.pushed >= 0
        ? -0.055 * Math.exp(-this.pushed * 3.1) * Math.abs(Math.sin(this.pushed * 17))
        : 0;
    const t = this.swing;
    // It sticks, gives, and comes to rest against the poles behind it.
    const ease = t < 1 ? t * t * (3 - 2 * t) + 0.03 * Math.sin(t * Math.PI * 3) * (1 - t) : 1;
    this.model.rite.hinge.rotation.y = SWUNG * ease + shake;
  }
}
