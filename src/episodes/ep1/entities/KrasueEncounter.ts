import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Axis } from "@babylonjs/core/Maths/math.axis";
import type { Game } from "@/core/Game";
import type { Vigil } from "../act1/Vigil";
import {
  exposedToPaddies,
  inAtticRoom,
  inBarnAmbushZone,
  inKrasueTerritory,
  inPathBlockadeZone,
  rooftopSideFor,
  type RooftopSide,
} from "../data/krasue";
import { language } from "@/data/strings";
import { krasueLament, krasueShriek, krasueSting } from "@/audio/sounds/krasueSounds";
import { seededRandom } from "@/audio/synth";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { KrasueBrain } from "./KrasueBrain";
import { KrasueFlyer } from "./KrasueFlyer";
import "@/ui/html/krasue.css";
import "@/ui/html/walker.css";

const after = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));
/** Safe sheltered refuge right beneath the stilt house's south veranda eaves. */
const SHELTER_RESPAWN = new Vector3(0, 0, -10.8);

/**
 * The Krasue (អាប) over Episode 1's flooded rice paddies:
 *
 * - Appears only at the right atmospheric moments outdoors once Sora passes through the
 *   village gate into the paddies/yard (never spamming while exploring roadside shops).
 * - **Green light (no attack):** Glides smoothly along curved flight paths over the flooded
 *   rice with a pulsing emerald-green bioluminescent organ glow and eerie spatial hum while
 *   frogs and insects fall silent beneath her.
 * - **Red light (attack):** If Sora leaves her kerosene lantern open nearby (or stares close),
 *   her glowing viscera shift smoothly from emerald-green to deep blood-red with a scary horror
 *   alert sting. Dousing the lamp (`F`) or ducking under cover calms her so she drifts away;
 *   otherwise she swoops in with a terrifying shriek, blows out the lamp, and banks up into
 *   the monsoon clouds.
 */
export class KrasueEncounter {
  readonly brain = new KrasueBrain();
  readonly model: KrasueFlyer;
  private readonly warning = document.createElement("div");
  private readonly caught = document.createElement("div");
  private readonly forward = new Vector3();
  private hum: StaticSound | null = null;
  private humOn = false;
  private volume = 0;
  private chaseLament: StaticSound | null = null;
  private chaseLamentOn = false;
  private chaseLamentVol = 0;
  private chaseShriekSound: StaticSound | null = null;
  private chaseStingSound: StaticSound | null = null;
  private lastAlert = 0;
  private lastPass = 0;
  private lastHunt = 0;
  private lastEscape = 0;
  private screamAt = -Infinity;
  /** Seconds until she next laughs while in flight (she laughs as she hunts). */
  private laughIn = 6;
  /** Seconds until next terrifying predatory chase vocalization while pursuing Sora. */
  private chaseCryIn = 1.6;
  private chaseCryStep = 0;
  private stopped = false;
  private recovering = false;
  /** Sora has warned herself once when it turns blood-red toward her lamp. */
  private warned = false;
  /** Time spent in the attic / rooftop room waiting for a gable window Krasue pass. */
  private rooftopWait = 0;
  /** Quiet cooldown (s) after a rooftop pass finishes before another can occur in the attic. */
  private rooftopCooldown = 0;
  private wasRooftopMode = false;
  /** Cooldown (s) before the crossing blockade respawns if Sora slipped past without thorns. */
  private pathBlockadeCooldown = 0;
  private wasPathBlockade = false;
  private readonly abort = new AbortController();

  constructor(
    private readonly game: Game,
    private readonly vigil: Vigil,
    private readonly villageAudio: VillageAudio | null = null,
    private readonly voice: VillageVoice | null = null,
  ) {
    this.model = new KrasueFlyer(game.scene);
    this.warning.className = "krasue-warning";
    this.warning.setAttribute("role", "status");
    this.warning.hidden = true;
    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const text = document.createElement("p");
    text.textContent = "THE KRASUE FOUND YOU\nIN THE DARK";
    this.caught.append?.(text);
    document.body.append(this.warning);
    document.body.append(this.caught);

    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) this.silence();
      },
      { signal: this.abort.signal },
    );
    document.addEventListener(
      "pointerlockchange",
      () => {
        if (!game.input.pointerLocked) this.silence();
      },
      { signal: this.abort.signal },
    );
    game.scene.onDisposeObservable.addOnce(() => {
      this.stop();
      this.abort.abort();
      this.warning.remove();
      this.caught.remove();
      this.hum?.dispose();
      this.chaseLament?.dispose();
      this.chaseShriekSound?.dispose();
      this.chaseStingSound?.dispose();
    });
  }

  /** 0–1 horror danger level for dynamic heartbeat & peripheral vignette. */
  get danger(): number {
    if (this.brain.hidden || this.brain.state === "retreating" || this.recovering) return 0;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    const near = Math.max(0, Math.min(1, (26 - dist) / 22));
    if (this.brain.state === "hunting") return Math.max(0.82, near);
    if (this.brain.state === "approaching" || this.brain.state === "pass")
      return Math.max(0.5, near * 0.88);
    if (this.brain.state === "alert") return 0.35 + near * 0.35;
    return near * 0.22;
  }

  /** Urgent diegetic survival banner while locked in a blood-red pursuit or rooftop window sighting. */
  get banner(): string | undefined {
    if (this.recovering || this.brain.hidden) return undefined;
    const lampOpen = this.vigil.lamp.state === "open";
    const crouched = this.game.player.stance === "crouch";
    if (
      this.brain.rooftopMode &&
      (this.brain.state === "drifting" ||
        this.brain.state === "alert" ||
        this.brain.state === "approaching")
    ) {
      if (lampOpen && !crouched) {
        return "KRASUE OVER THE ROOF — CLOSE LAMP (F) AND CROUCH TO HIDE (C)";
      }
      if (lampOpen) {
        return "KRASUE SPOTS YOUR LIGHT — CLOSE LAMP (F) TO HIDE";
      }
      if (!crouched) {
        return "KRASUE OVER THE ROOF — CROUCH TO HIDE (C)";
      }
      return "STAY HIDDEN IN THE DARK UNTIL THE KRASUE PASSES…";
    }
    if (
      this.brain.obstacleMode === "pathBlockade" &&
      (this.brain.state === "drifting" ||
        this.brain.state === "alert" ||
        this.brain.state === "approaching")
    ) {
      if (lampOpen && !crouched) {
        return "KRASUE BLOCKING THE PATH — CLOSE LAMP (F) & CROUCH (C), OR PLANT THORNY BAMBOO";
      }
      if (lampOpen) {
        return "KRASUE SPOTS YOUR LIGHT — CLOSE LAMP (F) TO SLIP PAST";
      }
      if (!crouched) {
        return "KRASUE ON THE PATH — CROUCH (C) TO CREEP PAST, OR PLANT THORNY BAMBOO";
      }
      return "CREEP PAST LOW IN SHADOW — OR LASH THORNY BAMBOO TO THE WARD POST";
    }
    if (
      this.brain.obstacleMode === "barnAmbush" &&
      (this.brain.state === "drifting" ||
        this.brain.state === "alert" ||
        this.brain.state === "approaching")
    ) {
      if (lampOpen && !crouched) {
        return "KRASUE AT THE BARN DOOR — DOUSE LAMP (F) & CROUCH (C) IN SHADOW";
      }
      if (lampOpen) {
        return "KRASUE SEES YOUR LANTERN — DOUSE LAMP (F) AT ONCE";
      }
      if (!crouched) {
        return "KRASUE AT THE THRESHOLD — CROUCH (C) IN SHADOW UNTIL IT DRIFTS AWAY";
      }
      return "HOLD STILL IN THE DARK UNTIL THE KRASUE DRIFTS PAST…";
    }
    if (this.brain.state !== "hunting") return undefined;
    return lampOpen
      ? "KRASUE CHASING YOU — DOUSE LAMP (F) AND SPRINT FOR INDOOR SHELTER!"
      : "KRASUE CHASING YOU — RUN INSIDE A HOUSE, OR CROUCH STILL IN THE DARK";
  }

  /** Forces an immediate attic roof-rafter flyby (story trigger or live QA). */
  summonRooftop(side?: RooftopSide): void {
    if (this.stopped || this.recovering) return;
    this.game.camera.getDirectionToRef(Axis.Z, this.forward);
    const pick = side ?? rooftopSideFor(this.game.player.feet, this.forward.z);
    this.rooftopWait = 0;
    this.wasRooftopMode = true;
    this.brain.summonRooftop(pick);
    this.villageAudio?.play("krasueLaugh", this.brain.position, 0.85);
    this.laughIn = 7 + Math.random() * 4;
  }

  /** Forces an immediate blood-red pursuit for story escalations or live QA. */
  summonHunt(from?: Vector3): void {
    if (this.stopped || this.recovering) return;
    this.brain.startHunt(from);
  }

  /** Obstacle #1: Low-hovering Krasue blocking the narrow west crossing path. */
  summonPathBlockade(): void {
    if (this.stopped || this.recovering) return;
    this.wasPathBlockade = true;
    this.brain.summonPathBlockade();
    this.villageAudio?.play("krasueLaugh", this.brain.position, 0.78);
    this.laughIn = 8 + Math.random() * 5;
  }

  /** Obstacle #2: Krasue drops directly outside the West Barn doorway after Sora opens a jar inside. */
  summonBarnAmbush(): void {
    if (this.stopped || this.recovering) return;
    this.brain.summonBarnAmbush();
    this.villageAudio?.playScare("krasueAlert", this.brain.position);
    this.laughIn = 6 + Math.random() * 4;
  }

  /** Folklore counter: planting thorny bamboo (`បន្លាឫស្សី`) shrieks and drives the Krasue back into the palms. */
  repelWithThorns(): boolean {
    if (this.stopped || this.recovering) return false;
    if (!this.brain.repelWithThorns()) return false;
    this.screamAt = this.brain.elapsed;
    this.villageAudio?.playScare("krasueAttack", this.brain.position);
    this.game.atmosphere.scare();
    this.game.player?.stabilizeCamera?.();
    return true;
  }

  async makeSounds(): Promise<void> {
    if (this.villageAudio) {
      this.hum = await this.villageAudio.createSpatialLoop(
        "krasue_paddy_hum",
        "amb_ep1_krasue_hum",
        this.brain.position,
        "threat",
        { panning: "HRTF", minDistance: 6, maxDistance: 58, volume: 0 },
      );
    }
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    // One cry per task: the three stand-ins together held the main thread ~100 ms.
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));
    const lament = await audio.spatialSound(
      "krasue_chase_lament",
      audio.buffer(krasueLament(rate, seededRandom(42)), rate),
      "threat",
      this.brain.position,
      {
        loop: true,
        panning: "HRTF",
        minDistance: 5,
        maxDistance: 48,
        rolloffFactor: 0.85,
        volume: 0,
      },
    );
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    const shriek = await audio.spatialSound(
      "krasue_chase_shriek",
      audio.buffer(krasueShriek(rate, seededRandom(77)), rate),
      "threat",
      this.brain.position,
      { panning: "HRTF", minDistance: 7, maxDistance: 62, rolloffFactor: 0.82, volume: 0.96 },
    );
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    const sting = await audio.spatialSound(
      "krasue_chase_sting",
      audio.buffer(krasueSting(rate, seededRandom(91)), rate),
      "threat",
      this.brain.position,
      { panning: "HRTF", minDistance: 8, maxDistance: 64, rolloffFactor: 0.8, volume: 0.95 },
    );
    this.chaseLament = lament;
    this.chaseShriekSound = shriek;
    this.chaseStingSound = sting;
  }

  /** Forces an immediate rice-field flight pass (for story milestones or dev QA). */
  summon(pathIndex?: number): void {
    if (!this.stopped) this.brain.summon(pathIndex);
  }

  update(dt: number, protectedMoment = false): void {
    if (this.stopped || this.recovering) return;
    const g = this.game;
    if (document.hidden || !g.input.pointerLocked) {
      this.silence();
      return;
    }
    const blockedByThreat = g.threatActive && this.brain.obstacleMode !== "barnAmbush";
    if (
      g.cutscene ||
      protectedMoment ||
      blockedByThreat ||
      g.flags.get("ep1.seal1.broken", false)
    ) {
      if (!this.brain.hidden) this.reset();
      return;
    }

    const eye = g.camera.globalPosition;
    const feet = g.player.feet;
    g.camera.getDirectionToRef(Axis.Z, this.forward);

    const toKrasue = this.brain.position.subtract(eye);
    const dist = toKrasue.length();
    const looking =
      !this.brain.hidden &&
      dist > 0.5 &&
      Vector3.Dot(this.forward, toKrasue.scale(1 / dist)) > 0.72;
    const gateOpen = g.flags.get("ep1.puzzle.gate.open", false);
    const inAttic = inAtticRoom(feet);
    this.rooftopCooldown = Math.max(0, this.rooftopCooldown - dt);
    this.pathBlockadeCooldown = Math.max(0, this.pathBlockadeCooldown - dt);

    // Rooftop Room sighting: shortly after Sora climbs into the attic, the Krasue glides right
    // outside the sloped wooden roof rafters in front of her so she spots her and must close the
    // lamp (F) and crouch to hide (C)!
    if (inAttic && this.brain.hidden && this.rooftopCooldown <= 0) {
      this.rooftopWait += dt;
      if (this.rooftopWait >= 0.8) {
        this.summonRooftop(rooftopSideFor(feet, this.forward.z));
      }
    } else if (!inAttic) {
      this.rooftopWait = 0;
    }

    // Obstacle #1: Low-hovering Krasue blocking the narrow west muddy crossing until cleared with thorny bamboo
    if (
      gateOpen &&
      !inAttic &&
      this.brain.hidden &&
      this.pathBlockadeCooldown <= 0 &&
      !g.flags.get("ep1.krasue.pathCleared", false) &&
      inPathBlockadeZone(feet)
    ) {
      this.summonPathBlockade();
    }

    const lampOpen = this.vigil.lamp.state === "open";
    const crouched = g.player.stance === "crouch";
    const obstacle = this.brain.obstacleMode;
    // While dormant, only allow autonomous outdoor spawns once Sora enters the flooded paddies/yard past the gate.
    // While in rooftop or haunted-obstacle modes, hiding strictly requires lamp closed + crouched!
    const exposed = this.brain.rooftopMode
      ? inAttic
      : obstacle === "pathBlockade"
        ? inPathBlockadeZone(feet) || exposedToPaddies(feet)
        : obstacle === "barnAmbush"
          ? inBarnAmbushZone(feet)
          : this.brain.hidden
            ? inKrasueTerritory(feet, gateOpen)
            : exposedToPaddies(feet);
    const hiddenInDark =
      this.brain.rooftopMode || obstacle !== "none"
        ? !lampOpen && crouched
        : crouched || (typeof g.player.speed === "number" && g.player.speed < 0.35);

    const prevState = this.brain.state;
    const prevObstacle = this.brain.obstacleMode;
    this.brain.update(dt, eye, looking, lampOpen, exposed, hiddenInDark);

    // The moment the Krasue retreats or vanishes across ANY encounter (attic rooftop, paddies,
    // yard, obstacles), clear any transient camera shake/roll so player mouse rotation stays rock-steady.
    if (
      prevState !== this.brain.state &&
      (this.brain.state === "retreating" || this.brain.state === "dormant")
    ) {
      g.player.stabilizeCamera?.();
    }

    if (this.wasRooftopMode && !this.brain.rooftopMode) {
      this.wasRooftopMode = false;
      this.rooftopCooldown = 22;
    }
    if (this.wasPathBlockade && this.brain.obstacleMode !== "pathBlockade") {
      this.wasPathBlockade = false;
      this.pathBlockadeCooldown = 28;
    }

    // Green -> Blood-Red Alert: scary horror sting + Krasue warning cry
    if (this.brain.alerts !== this.lastAlert) {
      this.lastAlert = this.brain.alerts;
      this.villageAudio?.playScare("krasueAlert", this.brain.position);
      if (!this.warned && lampOpen) {
        this.warned = true;
        this.say("E1-K01-ALERT");
      }
    }

    // Blood-Red Attack Pass: terrifying shriek + horror flash + lamp blown out (never yanks camera rotation)
    if (this.brain.passes !== this.lastPass) {
      this.lastPass = this.brain.passes;
      this.screamAt = this.brain.elapsed;
      this.villageAudio?.playScare("krasueAttack", this.brain.position);
      g.atmosphere.scare();
      if (this.vigil.lamp.burning) this.vigil.lamp.putOut();
      this.say("E1-K02-PASS");
    }

    // Blood-Red Lethal Pursuit Lock-On: relentless outdoor chase with terrifying horror shriek & sting
    if (this.brain.hunts !== this.lastHunt) {
      this.lastHunt = this.brain.hunts;
      this.screamAt = this.brain.elapsed;
      this.chaseCryIn = 1.65;
      this.villageAudio?.playScare("krasueChase", this.brain.position);
      this.playChaseOneShot(this.chaseStingSound, 0.98, 1.0);
      g.atmosphere.scare();
      this.say("E1-K03-HUNT");
    }

    // Clean evasion feedback when Sora slips under a roof or hides still in the dark
    if (this.brain.escapes !== this.lastEscape) {
      this.lastEscape = this.brain.escapes;
      if (prevObstacle === "barnAmbush") {
        g.flags.set?.("ep1.krasue.barnCleared", true);
      }
      // She laughs as she loses her: not over, only for now.
      this.villageAudio?.play("krasueLaugh", this.brain.position, 0.85, 0.94);
      this.laughIn = 9 + Math.random() * 6;
      this.say(exposed ? "E1-K04-ESCAPE-DARK" : "E1-K05-ESCAPE-ROOF");
    }

    // Caught in the open paddies by the blood-red Krasue -> cinematic jumpscare & shelter recovery
    if (this.brain.state === "caught") {
      void this.handleCaught();
      return;
    }

    this.model.root.setEnabled(!this.brain.hidden);
    // Drive emerald-green (0 = calm/no attack) -> deep blood-red (1 = alerted/attacking)
    this.model.redness = this.brain.redness;
    const attacking =
      this.brain.state === "approaching" ||
      this.brain.state === "pass" ||
      this.brain.state === "hunting";
    this.model.pose(
      this.brain.position,
      this.brain.active ? eye : this.brain.position.add(this.brain.direction.scale(6)),
      this.brain.elapsed,
      attacking,
      this.brain.direction,
      this.brain.active,
      this.screamAt >= 0 ? this.brain.elapsed - this.screamAt : -1,
    );

    this.updateAudio(dt, dist);
    this.laughInFlight(dt);
    this.chaseVocalize(dt, dist, eye);
  }

  /**
   * Relentless, scary spatialized chase cries, ragged shrieks, wet guttural rattles, and
   * close near-ear predatory breathing while the blood-red Krasue is actively chasing Sora.
   */
  private chaseVocalize(dt: number, dist: number, eye: Vector3): void {
    const hunting = this.brain.state === "hunting";
    const closeApproach =
      this.brain.state === "approaching" && this.brain.redness > 0.7 && dist < 16;
    if (!hunting && !closeApproach) {
      this.chaseCryIn = Math.min(this.chaseCryIn, 1.4);
      return;
    }
    this.chaseCryIn -= dt;
    if (this.chaseCryIn > 0) return;

    const pos = this.brain.position;
    const step = this.chaseCryStep++ % 4;
    if (step === 0) {
      this.screamAt = this.brain.elapsed;
      this.villageAudio?.play("krasueShriek", pos, hunting ? 1.15 : 0.92, 1.04);
    } else if (step === 1) {
      this.screamAt = this.brain.elapsed;
      this.playChaseOneShot(
        this.chaseShriekSound,
        hunting ? 1.0 : 0.78,
        0.96 + Math.random() * 0.12,
      );
      if (dist < 12) {
        this.villageAudio?.play("ghostRattle", pos, 1.05, 0.95);
      }
    } else if (step === 2) {
      if (dist < 13) {
        const side: -1 | 1 = this.chaseCryStep % 2 === 0 ? 1 : -1;
        this.villageAudio?.playNearEar?.("preayBreath", eye, this.forward, side, 0.65, 1.05, 0.96);
        this.villageAudio?.play("ghostRattle", pos, 1.02, 1.04);
      } else {
        this.villageAudio?.play("krasueAlert", pos, 1.02, 1.06);
      }
    } else {
      this.villageAudio?.play("krasueLaugh", pos, hunting ? 1.08 : 0.85, 1.08);
    }
    const closeBias = Math.max(0, Math.min(1, (14 - dist) / 10));
    this.chaseCryIn = hunting
      ? 1.9 + (1 - closeBias) * 1.15 + Math.random() * 0.85
      : 2.8 + Math.random() * 1.2;
  }

  private playChaseOneShot(sound: StaticSound | null, volume: number, rate: number): void {
    if (!sound) return;
    try {
      sound.spatial.position = this.brain.position.clone();
      sound.spatial.update?.();
      sound.volume = volume;
      sound.playbackRate = rate;
      sound.stop();
      sound.play();
    } catch {
      // Ignore transient WebAudio state errors when tab focus switches.
    }
  }

  /**
   * Her laugh carries across the paddies every so often while she is out, so the player can
   * place her by ear before they see her (a spirit's sound only where the spirit is).
   */
  private laughInFlight(dt: number): void {
    if (this.brain.hidden) {
      this.laughIn = Math.max(this.laughIn, 4);
      return;
    }
    this.laughIn -= dt;
    if (this.laughIn > 0) return;
    const hunting = this.brain.state === "hunting";
    this.villageAudio?.play("krasueLaugh", this.brain.position, hunting ? 1 : 0.8);
    this.laughIn = hunting ? 5 + Math.random() * 4 : 9 + Math.random() * 7;
  }

  private async handleCaught(): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    const g = this.game;
    this.silence();
    this.voice?.stop(true);
    g.bus?.emit?.("player:caught", { by: "krasue" });
    g.cutscene = true;
    g.input?.clear?.();
    if (g.gated) {
      g.gated.holdStill = true;
      g.gated.holdLook = true;
    }
    g.stopInspecting?.();
    g.satchel?.close?.();
    g.hints?.hide?.();
    if (this.vigil.lamp.burning) this.vigil.lamp.putOut();

    try {
      const eye = g.camera.globalPosition;
      g.camera.getDirectionToRef(Axis.Z, this.forward);
      this.model.confront?.(eye, this.forward, 0.58);
      this.villageAudio?.playScare("krasueCaught", eye);
      g.atmosphere.scare();

      await after(0.75);
      this.caught.hidden = false;
      await after(0.85);
      if (g.fade) await g.fade.to(1, 0.45);

      this.reset();
      g.player.teleport?.(SHELTER_RESPAWN, 0);
      if (typeof g.player.pitch === "number") g.player.pitch = 0;
      g.player.stabilizeCamera?.();
      g.player.resetStamina?.();
      this.caught.hidden = true;

      if (g.fade) await g.fade.to(0, 0.7);
    } finally {
      g.input?.clear?.();
      g.player.stabilizeCamera?.();
      g.cutscene = false;
      if (g.gated) {
        g.gated.holdStill = false;
        g.gated.holdLook = false;
      }
      this.recovering = false;
    }
    this.say("E1-K06-RECOVER");
  }

  private say(id: VillageLineId): void {
    if (this.voice) {
      void this.voice.say(id);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }

  private updateAudio(dt: number, dist: number): void {
    const hum = this.hum;
    const lament = this.chaseLament;
    if (this.brain.hidden) {
      this.fadeHum(dt, 0);
      this.fadeLament(dt, 0);
      return;
    }
    const hunting = this.brain.state === "hunting";
    const approaching = this.brain.state === "approaching" || this.brain.state === "pass";
    if (hum) {
      hum.spatial.position = this.brain.position.clone();
      hum.spatial.update?.();
      const prox = Math.max(0.14, Math.min(1, (54 - dist) / 42));
      const urgency = hunting ? 1.35 : 0.6 + this.brain.redness * 0.55;
      hum.playbackRate = hunting
        ? 1.12 + Math.min(0.18, Math.max(0, (16 - dist) / 80))
        : 0.92 + this.brain.redness * 0.24;
      this.fadeHum(dt, Math.min(1.12, 0.52 * prox * urgency));
    }
    if (lament) {
      lament.spatial.position = this.brain.position.clone();
      lament.spatial.update?.();
      const near = Math.max(0.2, Math.min(1, (36 - dist) / 28));
      const target = hunting ? Math.min(1.05, 0.58 + near * 0.52) : approaching ? near * 0.55 : 0;
      lament.playbackRate = hunting ? 1.02 + near * 0.22 : 0.96;
      this.fadeLament(dt, target);
    }
  }

  private fadeLament(dt: number, target: number): void {
    const lament = this.chaseLament;
    if (!lament) return;
    if (target > 0.005 && !this.chaseLamentOn) {
      lament.volume = 0;
      lament.play();
      this.chaseLamentOn = true;
    }
    this.chaseLamentVol += (target - this.chaseLamentVol) * Math.min(1, dt * 4.5);
    lament.volume = Math.max(0, this.chaseLamentVol);
    if (target <= 0.005 && this.chaseLamentVol < 0.005 && this.chaseLamentOn) {
      lament.stop();
      this.chaseLamentOn = false;
      this.chaseLamentVol = 0;
    }
  }

  private fadeHum(dt: number, target: number): void {
    const hum = this.hum;
    if (!hum) return;
    if (target > 0.005 && !this.humOn) {
      hum.volume = 0;
      hum.play();
      this.humOn = true;
    }
    this.volume += (target - this.volume) * Math.min(1, dt * 4);
    hum.volume = Math.max(0, this.volume);
    if (target <= 0.005 && this.volume < 0.005 && this.humOn) {
      hum.stop();
      this.humOn = false;
      this.volume = 0;
    }
  }

  private silence(): void {
    if (this.hum && this.humOn) {
      this.hum.stop();
      this.humOn = false;
      this.volume = 0;
    }
    if (this.chaseLament && this.chaseLamentOn) {
      this.chaseLament.stop();
      this.chaseLamentOn = false;
      this.chaseLamentVol = 0;
    }
    this.chaseShriekSound?.stop();
    this.chaseStingSound?.stop();
  }

  reset(): void {
    this.brain.reset();
    this.model.root.setEnabled(false);
    this.model.redness = 0;
    this.warning.hidden = true;
    this.game.player?.stabilizeCamera?.();
    this.silence();
  }

  stop(): void {
    this.stopped = true;
    this.reset();
  }
}
