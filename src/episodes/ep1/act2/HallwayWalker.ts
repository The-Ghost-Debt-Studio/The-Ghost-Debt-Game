import { t } from "@/data/strings";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { SaveData } from "@/systems/saves/SaveData";
import type { Vigil } from "../act1/Vigil";
import type { SokInvestigation } from "./SokInvestigation";
import { WalkerBrain, type WalkerState } from "./WalkerBrain";
import type { WalkerModels } from "./WalkerModels";
import { WardrobeHiding } from "./WardrobeHiding";
import { CP3_FEET, CP3_YAW } from "../data/walker";
import { boardCreak, seededRandom } from "@/audio/synth";
import { breathOut } from "@/audio/sounds/nightSounds";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import type { SurvivalAudio } from "../audio/SurvivalAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { StalkerVoice } from "../audio/StalkerVoice";

const copySave = (save: SaveData): SaveData => structuredClone(save);
const after = (seconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

/** A2-06: durable CP3, the Preay's round of the house, hiding, and a local checkpoint restart. */
export class HallwayWalker {
  readonly brain = new WalkerBrain();
  readonly hiding: WardrobeHiding;
  private checkpoint: SaveData | null = null;
  private preparing = false;
  private recovering = false;
  private over = false;
  private stepCount = 0;
  private hissIn = 0;
  private hinted = false;
  private approach: StaticSound | null = null;
  private approaching = false;
  private breath: StaticSound | null = null;
  private creak: StaticSound | null = null;
  /** Her round's sounds (bed, sigh, pour0, pour1), and which have played at this stop. */
  private readonly routine = new Map<string, StaticSound>();
  private readonly routineDone = new Set<string>();
  private readonly voice = new StalkerVoice(0.95);
  private pendingEntry = false;
  private wasInspecting = false;
  private inspectSfxTimer = 0;
  private inspectSfxCount = 0;
  private readonly caught = document.createElement("div");
  restarts = 0;
  private lastState: WalkerState = "idle";
  private readonly target = {
    feet: new Vector3(),
    concealed: false,
    wardrobe: null as { front: Vector3; at: Vector3 } | null,
    quiet: true,
    lampOpen: false,
    crouched: false,
    trapdoorOpen: false,
  };
  /** Is the hall's trapdoor up (ActOne)? She uses it if it is. */
  trapdoorOpen: () => boolean = () => false;
  /** Additional threat window (e.g., Act III after taking the bronze token / escape) enabling wardrobe hiding. */
  extraHunted: () => boolean = () => false;
  /** Additional wardrobe-slats inspection state (e.g., Act III escape pursuer listening outside). */
  extraInspecting: () => boolean = () => false;

  constructor(
    private readonly game: Game,
    readonly models: WalkerModels,
    private readonly vigil: Vigil,
    private readonly investigation: SokInvestigation,
    private readonly saveProgress: () => Promise<SaveData>,
    private readonly villageAudio: VillageAudio | null = null,
    private readonly survivalAudio: SurvivalAudio | null = null,
    private readonly villageVoice: VillageVoice | null = null,
  ) {
    this.hiding = new WardrobeHiding(
      game,
      models,
      vigil.lamp,
      () =>
        ((this.armed || this.brain.active) && !game.flags.get("ep1.walker.complete", false)) ||
        this.extraHunted(),
    );
    this.hiding.onDoorSound = (at, opening) => {
      this.villageAudio?.play(opening ? "doorCreak" : "doorLatch", at, 0.88);
    };
    this.hiding.onGasp = () => {
      this.survivalAudio?.playGasp(1.0);
    };
    this.hiding.onSurvivedInspection = () => {
      this.survivalAudio?.playRelievedExhale(1.0);
    };
    // Her bare steps on the boards land with her heels, not on a clock.
    models.onStep = (at) => this.footfall(at);
    if (game.resumedSave?.checkpoint === "CP3") this.checkpoint = copySave(game.resumedSave);
    const previousAllow = game.interaction.allow;
    game.interaction.allow = (id) =>
      previousAllow(id) &&
      (!(this.brain.active || this.recovering) || id.startsWith("interact_wardrobe_"));
    game.bus.on("noise:made", ({ position, loudness, source }) => {
      if (source !== "player" || this.recovering) return;
      this.brain.hear(
        new Vector3(position.x, position.y, position.z),
        loudness,
        this.hiding.concealed,
      );
    });
    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const page = document.createElement("p");
    page.textContent = t("caught.page.walker");
    this.caught.append(page);
    document.body.append(this.caught);
  }

  get restarting(): boolean {
    return this.recovering;
  }
  get armed(): boolean {
    return !!this.checkpoint && this.game.flags.get("ep1.walker.armed", false);
  }

  /** Instant in-place checkpoint reset so retries never require a full web reload. */
  resetForRetry(saved: SaveData): void {
    this.creak?.stop();
    this.breath?.stop();
    this.updateApproach(null);
    for (const sound of this.routine.values()) sound.stop();
    this.routineDone.clear();
    this.voice.stop();
    this.hiding.exit(false);
    this.hiding.shutAll();
    this.brain.reset();
    this.models.unlight();
    this.models.walker.setEnabled(false);
    this.caught.hidden = true;
    this.lastState = "idle";
    this.wasInspecting = false;
    this.pendingEntry = false;
    this.over = false;
    this.preparing = false;
    this.recovering = false;
    this.checkpoint = saved.checkpoint === "CP3" ? copySave(saved) : null;
  }
  /** She is in the house now, walking her round. */
  get active(): boolean {
    return this.brain.active && !this.recovering;
  }
  get inspectingWardrobe(): boolean {
    return this.brain.inspectingWardrobe && !!this.hiding.wardrobe;
  }
  /** 0–1 horror danger level for dynamic heartbeat & peripheral vignette. */
  get danger(): number {
    if (!this.brain.active || this.recovering) return 0;
    if (this.inspectingWardrobe) return 0.95;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    const near = Math.max(0, Math.min(1, (10 - dist) / 8.5));
    if (this.brain.hunting) return Math.max(0.8, near);
    return this.brain.state === "walking" ? near * 0.72 : Math.max(0.45, near);
  }

  /** The sounds of what she does where she stops: once each, at its moment. */
  private stepRoutine(): void {
    const act = this.brain.act;
    if (!act) {
      this.routineDone.clear();
      return;
    }
    const t = this.brain.paused;
    const at = this.brain.position.add(new Vector3(0, 0.9, 0));
    const cue = (key: string, when: number, where = at) => {
      if (t < when || this.routineDone.has(`${act}:${key}`)) return;
      this.routineDone.add(`${act}:${key}`);
      const sound = this.routine.get(key);
      if (!sound) return;
      sound.spatial.position = where.clone();
      sound.spatial.update?.();
      sound.play();
    };
    if (act === "kanha") {
      cue("bed", 1.6, at.add(new Vector3(-0.7, -0.4, 0)));
      cue("sigh", 3.4, at.add(new Vector3(0, 0.7, 0)));
    } else if (act === "desk") {
      cue("sigh", 1.2, at.add(new Vector3(0, 0.6, 0)));
    } else {
      cue("pour0", 0.9, at.add(new Vector3(0, -0.5, 0.3)));
      cue("pour1", 3.8, at.add(new Vector3(0, -0.5, 0.3)));
    }
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const [recApproach, recCreak, recBreath, recBed, recSigh, ...recPours] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_house")),
      audio.load(ep1AudioUrls("sfx_ep1_house_wood_haunt_5")),
      audio.load(ep1AudioUrls("sfx_ep1_preay_breath_2")),
      audio.load(ep1AudioUrls("sfx_ep1_village_bed_creak")),
      audio.load(ep1AudioUrls("sfx_ep1_preay_breath_1")),
      audio.load(ep1AudioUrls("sfx_ep1_village_pour_1")),
      audio.load(ep1AudioUrls("sfx_ep1_village_pour_3")),
    ]);
    if (recApproach) {
      this.approach = await audio.spatialSound(
        "hallway_walker_approach",
        recApproach,
        "threat",
        this.brain.position,
        {
          panning: "HRTF",
          loop: true,
          minDistance: 5.5,
          maxDistance: 36,
          rolloffFactor: 0.65,
          volume: 0,
        },
      );
    }
    this.creak = await audio.spatialSound(
      "hallway_walker_creak",
      recCreak ?? audio.buffer(boardCreak(rate, seededRandom(947)), rate),
      "threat",
      this.brain.position,
      { panning: "HRTF", minDistance: 4.0, maxDistance: 28, rolloffFactor: 0.72, volume: 0.92 },
    );
    this.breath = await audio.sound(
      "hallway_caught_breath",
      recBreath ?? audio.buffer(breathOut(rate, seededRandom(948)), rate),
      "threat",
      1.05,
    );
    // Her round: a hand on Kanha's bed, a long breath out; water poured in the washing room.
    const near = { minDistance: 3.2, maxDistance: 26, rolloffFactor: 0.72, volume: 0.92 };
    if (recBed)
      this.routine.set(
        "bed",
        await audio.spatialSound("walker_bed", recBed, "threat", Vector3.Zero(), near),
      );
    if (recSigh)
      this.routine.set(
        "sigh",
        await audio.spatialSound("walker_sigh", recSigh, "threat", Vector3.Zero(), near),
      );
    for (const [k, buffer] of recPours.entries())
      if (buffer)
        this.routine.set(
          `pour${k}`,
          await audio.spatialSound(`walker_pour_${k}`, buffer, "threat", Vector3.Zero(), {
            ...near,
            volume: 0.7,
          }),
        );
    await this.voice.load(audio, "hallway_walker", 950);
  }

  update(dt: number): void {
    const inspectingNow =
      (this.brain.inspectingWardrobe && !!this.hiding.wardrobe) || this.extraInspecting();
    this.hiding.update(dt, inspectingNow);
    if (this.recovering || this.over) return;
    const game = this.game,
      p = game.player.feet;
    if (this.pendingEntry && !game.hiding && !game.cutscene && !game.sketchbook?.isBusy) {
      this.pendingEntry = false;
      game.sketchbook?.record("SB-A2-06");
    }
    const completed = game.flags.get("ep1.walker.complete", false);
    if (
      !completed &&
      !this.armed &&
      !this.preparing &&
      game.flags.get("ep1.gramophone.heard", false) &&
      !this.investigation.playingMessage &&
      !game.cutscene &&
      !game.threatActive &&
      !game.sketchbook?.isBusy &&
      !game.sketchbook?.isOpen &&
      p.y > 2.2
    )
      void this.prepare();
    if (
      this.armed &&
      !completed &&
      this.brain.state === "idle" &&
      !this.investigation.playingMessage &&
      !game.cutscene &&
      !game.threatActive &&
      !game.sketchbook?.isBusy &&
      !game.sketchbook?.isOpen &&
      p.y > 2.2 &&
      p.z < -11.4 &&
      p.z > -22.1 &&
      p.x > -3.55 &&
      p.x < 3
    )
      this.start();
    if (!this.brain.active) {
      this.wasInspecting = false;
      this.updateApproach(null);
      return;
    }
    this.hissIn -= dt;
    if (this.hissIn <= 0 && this.hiding.inside && this.vigil.lamp.state === "open") {
      // Through the slats, and by its hiss, a burning wick gives the wardrobe away.
      this.hissIn = 1;
      this.brain.hear(this.hiding.wardrobe!.front, 0.12, false);
    }
    const spot = this.hiding.wardrobe;
    this.target.concealed = this.hiding.concealed;
    this.target.wardrobe = spot ? { front: spot.front, at: spot.root.position } : null;
    this.target.quiet = this.hiding.quiet;
    this.target.lampOpen = this.vigil.lamp.state === "open";
    this.target.crouched = game.player.stance === "crouch";
    this.target.trapdoorOpen = this.trapdoorOpen();
    this.target.feet.copyFrom(p);
    this.brain.appeased = game.flags.get("ep1.chanthou.appeased", false);
    this.brain.update(dt, this.target);
    if (this.brain.state !== this.lastState) this.reacts(this.brain.state);

    const peering = this.brain.inspectingWardrobe && this.hiding.wardrobe;
    if (peering) {
      if (!this.wasInspecting) {
        this.wasInspecting = true;
        this.inspectSfxTimer = 0.25;
        this.inspectSfxCount = 0;
        const slats = this.hiding.wardrobe.front.add(new Vector3(0, 1.45, 0));
        this.villageAudio?.play("preayNeck", slats, 1.05, 0.92);
        this.villageAudio?.play("preayBreath", slats, 1.12, 0.88);
        // Only speak "Why did your family kill me?" once Sora already knows she isn't Mom,
        // so the Act II photo/hanger twist isn't spoiled early.
        const knowsNotMom =
          game.flags.get("ep1.clue.synthesis", false) ||
          (game.flags.get("ep1.clue.photo", false) && game.flags.get("ep1.clue.hanger", false)) ||
          game.flags.get("ep1.chanthou.yaymeyBox", false) ||
          game.flags.get("ep1.chanthou.washSash", false);
        if (knowsNotMom) {
          void this.villageVoice?.say("E1-G08-WHY-KILL", {
            position: slats,
            volume: 1.18,
            interrupt: true,
          });
        }
        game.player.jolt?.(0.42);
      }
      this.inspectSfxTimer -= dt;
      if (this.inspectSfxTimer <= 0) {
        this.inspectSfxTimer = 1.05;
        const slats = this.hiding.wardrobe.front.add(new Vector3(0, 1.35, 0));
        const cue =
          this.inspectSfxCount % 3 === 0
            ? "preayClaw"
            : this.inspectSfxCount % 3 === 1
              ? "panelTap"
              : "preayBreath";
        this.inspectSfxCount++;
        this.villageAudio?.play(cue, slats, 1.05, 0.9 + Math.random() * 0.12);
      }
    } else {
      this.wasInspecting = false;
    }

    // At the foot of Kanha's bed she stands with her head bowed.
    this.models.act(this.brain.act === "kanha" ? "grieve" : null, this.brain.paused);
    this.models.pose(
      this.brain.position,
      this.brain.direction,
      this.brain.elapsed,
      peering || this.brain.hunting ? game.camera.globalPosition : null,
      peering ? "peer" : this.brain.hunting ? "hunt" : "walk",
    );
    if (this.brain.state === "caught") {
      void this.restart();
      return;
    }
    if (this.brain.state === "complete") {
      this.complete();
      return;
    }
    // Her slow creaking steps warn Sora she is moving through the house.
    this.updateApproach(
      this.brain.position,
      peering ? 0.65 : this.brain.hunting ? 1.24 : this.brain.waiting ? 0.88 : 1.08,
    );
    // Keep her close breath clearly audible under her approaching steps.
    this.voice.breathe(
      this.brain.position,
      this.brain.hunting ? 1 : this.brain.waiting ? 0.6 : 0.35,
      peering ? 1.05 : 0.78,
    );
    if (!this.hinted && this.brain.elapsed > 4 && !game.hiding) {
      this.hinted = true;
      game.hints.show("hint.walkerHide", 10);
    }
    this.stepRoutine();
  }

  /** The moment she notices Sora, starts after her, or loses her. */
  private reacts(state: WalkerState): void {
    const at = this.brain.position.add(new Vector3(0, 1.5, 0));
    if (state === "alerted") {
      // Unique ghost-spotted detection alert so the player immediately knows she sees Sora.
      this.villageAudio?.playScare("detected", at);
      this.villageAudio?.play("preayNeck", at, 0.95, 1.04);
      this.game.player.jolt?.(0.35);
    } else if (state === "chasing" && this.lastState !== "ripping") {
      this.villageAudio?.playScare("chase", at);
      this.game.player.jolt?.(0.7);
      this.game.hints.show("hint.walkerChase", 6);
    } else if (state === "searching") {
      this.voice.sniffAt(this.brain.position);
    } else if (state === "ripping") {
      this.villageAudio?.playScare("detected", at);
      this.villageAudio?.play("preayBreath", at, 0.96, 1.08);
    }
    this.lastState = state;
  }

  /** Tracks her looping footsteps on the boards at her 3D position. */
  private updateApproach(feet: Vector3 | null, volume = 0.78): void {
    const sound = this.approach;
    if (!sound) return;
    if (!feet) {
      if (this.approaching) sound.stop();
      this.approaching = false;
      return;
    }
    sound.spatial.position = feet.add(new Vector3(0, 1.35, 0));
    sound.spatial.update?.();
    sound.volume = volume;
    if (!this.approaching) sound.play();
    this.approaching = true;
  }

  /** Occasional teak board creak beneath her; her looping steps carry her approach. */
  private footfall(at: Vector3): void {
    if (!this.brain.active) return;
    const index = this.stepCount++;
    if (index % 4 === 0 && this.creak) {
      this.creak.spatial.position = at.clone();
      this.creak.spatial.update?.();
      this.creak.play();
    }
  }

  private async prepare(): Promise<void> {
    this.preparing = true;
    try {
      this.game.flags.set("ep1.walker.armed", true);
      this.game.flags.set("ep1.checkpoint", "CP3");
      this.game.flags.set("ep1.clock", "01:20");
      this.checkpoint = copySave(await this.saveProgress());
    } finally {
      this.preparing = false;
    }
  }

  private start(): void {
    this.game.stopInspecting();
    this.game.satchel.close();
    this.game.threatActive = true;
    this.brain.start();
    this.models.walker.setEnabled(true);
    this.hinted = false;
    this.stepCount = 0;
    this.game.bus.emit("sequence:start", { id: "A2-06" });
    this.game.hints.show("note.walkerApproach", 4);
    void this.villageVoice?.say("E1-A2-06-HIDE");
  }

  private complete(): void {
    const game = this.game;
    // Out in the yard by now. If Sora has come out after her, it is the dark that takes her.
    const eye = game.camera.globalPosition;
    const to = this.brain.position.subtract(eye);
    const watched =
      to.length() < 18 && Vector3.Dot(to.normalize(), game.camera.getForwardRay().direction) > 0.5;
    if (watched) game.atmosphere.dim = 0.06;
    void after(watched ? 0.22 : 0).then(() => {
      this.models.unlight();
      this.models.walker.setEnabled(false);
      if (watched) game.atmosphere.dim = 1;
    });
    this.updateApproach(null);
    this.voice.stop();
    game.threatActive = false;
    game.flags.set("ep1.walker.complete", true);
    game.flags.set("ep1.clock", "01:25");
    const written = new Set([
      ...game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      ...(game.sketchbook?.written ?? []),
      "SB-A2-06",
    ]);
    game.flags.set("sketchbook.written", [...written].join(","));
    // Record quietly in the notebook without popping the book open.
    if (!game.hiding) game.sketchbook?.record("SB-A2-06");
    else this.pendingEntry = true;
    game.hints.show("note.walkerPassed", 8);
    void this.villageVoice?.say("E1-A2-06-SAFE");
    game.bus.emit("sequence:end", { id: "A2-06" });
    void this.saveProgress();
  }

  /** The seal is broken: she is gone from the house, and does not come again. */
  layToRest(): void {
    this.over = true;
    this.brain.reset();
    this.models.unlight();
    this.models.walker.setEnabled(false);
    this.creak?.stop();
    this.updateApproach(null);
    this.voice.stop();
    this.villageVoice?.stop(false);
  }

  private async restart(): Promise<void> {
    if (this.recovering || !this.checkpoint) return;
    this.recovering = true;
    this.villageVoice?.stop(true);
    const game = this.game;
    const saved = copySave(this.checkpoint);
    game.bus.emit("player:caught", { by: "hallway_walker" });
    game.cutscene = true;
    game.gated.holdStill = true;
    game.gated.holdLook = true;
    game.stopInspecting();
    game.satchel.close();
    game.hints.hide();
    const caughtInWardrobe = this.hiding.wardrobe;
    if (caughtInWardrobe) {
      this.models.yankWardrobe(caughtInWardrobe.id);
      this.villageAudio?.play("doorSlam", caughtInWardrobe.front, 0.94);
    }
    this.hiding.exit(false);
    this.lastState = "idle";
    this.updateApproach(null);
    this.voice.breathe(null);
    this.breath?.play();
    game.player.jolt?.(1.1);
    const eye = game.camera.globalPosition;
    const forward = game.camera.getForwardRay().direction;
    this.models.confront(eye, forward, 0.62);
    await after(0.8);
    this.caught.hidden = false;
    await after(0.7);
    await game.fade.to(1, 0.45);
    this.creak?.stop();
    this.updateApproach(null);
    this.voice.stop();
    if (game.flags.get("ep1.opening.version", 0) >= 2 && game.checkpoints.last) {
      this.caught.hidden = true;
      await game.retryFromCheckpoint();
      return;
    }
    game.flags.load(saved.flags);
    game.inventory.load(saved.inventory);
    this.vigil.restoreCheckpoint(saved);
    game.sketchbook?.restore(
      String(saved.flags["sketchbook.written"] ?? "")
        .split(",")
        .filter(Boolean),
    );
    game.player.teleport(CP3_FEET, CP3_YAW);
    game.player.pitch = 0;
    game.player.resetStamina?.();
    this.brain.reset();
    this.hiding.shutAll();
    this.models.unlight();
    this.models.walker.setEnabled(false);
    this.caught.hidden = true;
    await game.fade.to(0, 0.65);
    game.threatActive = false;
    game.cutscene = false;
    game.gated.holdStill = false;
    game.gated.holdLook = false;
    this.restarts++;
    this.recovering = false;
    game.bus.emit("sequence:end", { id: "A2-06" });
    game.hints.show("note.cp3Restart", 7);
  }
}
