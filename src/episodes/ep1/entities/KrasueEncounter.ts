import { Ray } from "@babylonjs/core/Culling/ray";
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
  nearBarn,
  rooftopSideFor,
  type RooftopSide,
} from "../data/krasue";
import { language, t } from "@/data/strings";
import {
  MAW,
  krasueBurst,
  krasueDriven,
  krasueFeeding,
  krasueLament,
  krasueMaw,
  krasueShriek,
  krasueSnarl,
  krasueSniff,
  krasueSting,
} from "@/audio/sounds/krasueSounds";
import { scareBlow } from "@/audio/sounds/scareSounds";
import { seededRandom } from "@/audio/synth";
import { ep1AudioUrls, sharedAudioUrls, type VillageAudio } from "../audio/VillageAudio";
import type { VillageSayOptions, VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { KrasueBrain } from "./KrasueBrain";
import { STUPA_FEAST, type FeastPhase } from "./KrasueFeast";
import { KrasueFlyer } from "./KrasueFlyer";
import type { HuntPhase } from "./KrasueHunt";
import { SHRINE_PAGE_TAKEN } from "../data/shrineRite";
import { waitStory } from "@/ui/html/StoryUi";
import "@/ui/html/krasue.css";
import "@/ui/html/walker.css";

const after = waitStory;
/** Enough for a scare, and two thirds of the work of making it. */
const SCORE_RATE = 32000;
/** Sora has made the stupas' offering: the Krasue never feeds there again. */
const STUPAS_WARDED = "ep1.puzzle.ward.stupas";
/** Seconds before she is back at the stupas, once Sora has been well away from them. */
const FEAST_AGAIN = 45;

type ChaseSound = "shriek" | "sting" | "snarl" | "burst" | "sniff0" | "sniff1" | "driven";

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
  /** The sound of her at the dead's food. */
  private feeding: StaticSound | null = null;
  private feedingOn = false;
  /** From where she is. */
  private readonly cries = new Map<ChaseSound, StaticSound>();
  /** From nowhere: the stab as she comes out of the dark, and the catch. */
  private stab: StaticSound | null = null;
  private maw: StaticSound | null = null;
  private lastPhase: HuntPhase | null = null;
  private lastFound = 0;
  private lastFeast: FeastPhase | null = null;
  private sniffIn = 0;
  private leant = false;
  private feastRest = 0;
  private warded: boolean | null = null;
  private lastAlert = 0;
  private lastPass = 0;
  private lastHunt = 0;
  private lastEscape = 0;
  private screamAt = -Infinity;
  /** Seconds until she next laughs while in flight (she laughs as she hunts). */
  private laughIn = 6;
  /** Seconds until next terrifying predatory chase vocalization while pursuing Sora. */
  private chaseCryIn = 1.6;
  private stopped = false;
  private recovering = false;
  private catchGen = 0;
  /** Sora has reacted once to first seeing the green light drifting over the paddies. */
  private sighted = false;
  /** Continuous seconds Sora has had clear unobstructed outdoor sight of the green Krasue. */
  private sightHold = 0;
  /** Sora has warned herself once when it turns blood-red toward her lamp. */
  private warned = false;
  /** Time spent in the attic / rooftop room waiting for a gable window Krasue pass. */
  private rooftopWait = 0;
  /** Short beat between the first attic arrival jumpscare and the Krasue gliding outside the roof. */
  private rooftopScareDelay = -1;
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
    text.textContent = t("caught.page.krasue");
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
      this.feeding?.dispose();
      for (const cry of this.cries.values()) cry.dispose();
      this.stab?.dispose();
      this.maw?.dispose();
    });
  }

  /** 0–1 horror danger level for dynamic heartbeat & peripheral vignette. */
  get danger(): number {
    if (this.brain.hidden || this.brain.state === "retreating" || this.recovering) return 0;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    const near = Math.max(0, Math.min(1, (26 - dist) / 22));
    if (this.brain.feasting)
      return this.brain.feast.phase === "feeding" ? 0 : this.brain.feast.secret ? 0.32 : 0.55;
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
        return t("krasue.roof.lampStand");
      }
      if (lampOpen) {
        return t("krasue.roof.lamp");
      }
      if (!crouched) {
        return t("krasue.roof.stand");
      }
      return t("krasue.roof.hidden");
    }
    if (
      this.brain.obstacleMode === "pathBlockade" &&
      (this.brain.state === "drifting" ||
        this.brain.state === "alert" ||
        this.brain.state === "approaching")
    ) {
      if (lampOpen && !crouched) {
        return t("krasue.path.lampStand");
      }
      if (lampOpen) {
        return t("krasue.path.lamp");
      }
      if (!crouched) {
        return t("krasue.path.stand");
      }
      return t("krasue.path.hidden");
    }
    if (
      this.brain.obstacleMode === "barnAmbush" &&
      (this.brain.state === "drifting" ||
        this.brain.state === "alert" ||
        this.brain.state === "approaching")
    ) {
      if (lampOpen && !crouched) {
        return t("krasue.barn.lampStand");
      }
      if (lampOpen) {
        return t("krasue.barn.lamp");
      }
      if (!crouched) {
        return t("krasue.barn.stand");
      }
      return t("krasue.barn.hidden");
    }
    if (this.brain.feasting) {
      const { phase } = this.brain.feast;
      if (phase !== "listening" && phase !== "passing") return undefined;
      if (lampOpen) return t(crouched ? "krasue.stupa.lamp" : "krasue.stupa.lampStand");
      return t(crouched ? "krasue.stupa.hidden" : "krasue.stupa.stand");
    }
    if (this.brain.state !== "hunting") return undefined;
    // Gone: nothing says where, or that she will be back.
    if (this.brain.hunt.phase === "vanish") return undefined;
    if (this.brain.hunt.phase === "search") return t("krasue.hunt.search");
    return lampOpen ? t("krasue.hunt.lamp") : t("krasue.hunt.dark");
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

  /** At the food left for the dead, behind the stupas. */
  summonFeast(): void {
    if (this.stopped || this.recovering) return;
    this.lastFeast = null;
    this.feastRest = FEAST_AGAIN;
    this.brain.summonFeast();
  }

  /** Sora's offering has been taken: whatever was at the dead's food is driven off it for good. */
  private driveOff(): void {
    const near =
      !this.brain.hidden &&
      Vector3.Distance(this.brain.position, STUPA_FEAST.altar) < STUPA_FEAST.leaves;
    if (near && this.brain.repelWithThorns()) {
      this.screamAt = this.brain.elapsed;
      this.villageAudio?.playScare("krasueAttack", this.brain.position);
      this.game.atmosphere.scare();
      return;
    }
    this.cry("driven", 0.9, 1, STUPA_FEAST.exit);
  }

  /** Not a sound from her, from one moment to the next. */
  private cut(): void {
    for (const sound of [this.hum, this.chaseLament, this.feeding]) sound?.stop();
    this.humOn = this.chaseLamentOn = this.feedingOn = false;
    this.volume = this.chaseLamentVol = 0;
    for (const cry of this.cries.values()) cry.stop();
    for (const kind of ["krasueShriek", "krasueAlert", "krasueLaugh", "ghostRattle"] as const)
      this.villageAudio?.stopKind?.(kind);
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
        "amb_ep1_krasue_flight",
        this.brain.position,
        "threat",
        { panning: "HRTF", minDistance: 6, maxDistance: 58, volume: 0 },
      );
    }
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    // Prefer mastered cinema horror recordings, falling back to procedural synths offline/in tests.
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));
    const [
      recFlight,
      recCackle,
      recAlert,
      recHiss1,
      recHiss2,
      recPass,
      recRecoil,
      recFeed,
      recDetected,
      recCaught,
    ] = await Promise.all([
      audio.load(ep1AudioUrls("amb_ep1_krasue_flight")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_cackle")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_alert")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_hiss_1")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_hiss_2")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_pass")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_recoil")),
      audio.load(ep1AudioUrls("sfx_ep1_krasue_feed")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_detected")),
      audio.load(sharedAudioUrls("sfx_ghost_catch")),
    ]);
    if (this.game.scene.isDisposed) return;

    const lamentBuf = recFlight ?? audio.buffer(krasueLament(rate, seededRandom(42)), rate);
    this.chaseLament = await audio.spatialSound(
      "krasue_chase_lament",
      lamentBuf,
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
    const cries: [ChaseSound, AudioBuffer | null, () => Float32Array, number, number, number][] = [
      ["shriek", recCackle, () => krasueShriek(rate, seededRandom(77)), rate, 7, 62],
      ["sting", recAlert, () => krasueSting(rate, seededRandom(91)), rate, 8, 64],
      ["snarl", recHiss1, () => krasueSnarl(SCORE_RATE, seededRandom(113)), SCORE_RATE, 6, 50],
      ["burst", recPass, () => krasueBurst(SCORE_RATE, seededRandom(127)), SCORE_RATE, 9, 60],
      ["sniff0", recHiss1, () => krasueSniff(SCORE_RATE, seededRandom(131)), SCORE_RATE, 1.8, 22],
      ["sniff1", recHiss2, () => krasueSniff(SCORE_RATE, seededRandom(137)), SCORE_RATE, 1.8, 22],
      ["driven", recRecoil, () => krasueDriven(SCORE_RATE, seededRandom(139)), SCORE_RATE, 14, 120],
    ];
    for (const [name, recorded, make, at, minDistance, maxDistance] of cries) {
      await yieldSlice();
      if (this.game.scene.isDisposed) return;
      this.cries.set(
        name,
        await audio.spatialSound(
          `krasue_chase_${name}`,
          recorded ?? audio.buffer(make(), at),
          "threat",
          this.brain.position,
          { panning: "HRTF", minDistance, maxDistance, rolloffFactor: 0.82, volume: 0.88 },
        ),
      );
    }
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    this.feeding = await audio.spatialSound(
      "krasue_feeding",
      recFeed ?? audio.buffer(krasueFeeding(SCORE_RATE, seededRandom(149)), SCORE_RATE),
      "threat",
      STUPA_FEAST.feeds,
      {
        loop: true,
        panning: "HRTF",
        minDistance: 4.5,
        maxDistance: 32,
        rolloffFactor: 0.9,
        volume: 0.82,
      },
    );
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    this.stab = await audio.sound(
      "krasue_stab",
      recDetected ?? audio.buffer(scareBlow(SCORE_RATE, seededRandom(151), "stab"), SCORE_RATE),
      "ui",
      0.92,
    );
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    this.maw = await audio.sound(
      "krasue_maw",
      recCaught ?? audio.buffer(krasueMaw(SCORE_RATE, seededRandom(157)), SCORE_RATE),
      "ui",
      0.98,
    );
  }

  /** Forces an immediate rice-field flight pass (for story milestones or dev QA). */
  summon(pathIndex?: number): void {
    if (!this.stopped) this.brain.summon(pathIndex);
  }

  /**
   * `protectedMoment`: something else has Sora, and she is not to be troubled. `reading`: only that
   * she is bent over an altar or a book, which is nothing to a thing already behind the stones.
   */
  update(dt: number, protectedMoment = false, reading = false): void {
    if (this.stopped || this.recovering) return;
    const g = this.game;
    if (document.hidden || !g.input.pointerLocked) {
      this.silence();
      return;
    }
    const blockedByThreat = g.threatActive && this.brain.obstacleMode !== "barnAmbush";
    if (g.cutscene || blockedByThreat || g.flags.get("ep1.seal1.broken", false)) {
      if (!this.brain.hidden) this.reset();
      return;
    }
    const warded = g.flags.get(STUPAS_WARDED, false);
    if (!reading) {
      if (warded && this.warded === false) this.driveOff();
      this.warded = warded;
    }
    if (reading && this.brain.feasting) {
      // It stops as Sora kneels, and is still there when she looks up.
      this.brain.feast.hush();
      if (this.feedingOn) this.cut();
      return;
    }
    const eye = g.camera.globalPosition;
    const feet = g.player.feet;
    const inAttic = inAtticRoom(feet);
    const firstAtticScarePending = inAttic && !g.flags.get("ep1.attic.scareSeen", false);
    if (protectedMoment && !firstAtticScarePending) {
      if (this.brain.hidden) return;
      this.brain.leave();
    }
    g.camera.getDirectionToRef(Axis.Z, this.forward);
    if (Math.hypot(this.forward.x, this.forward.z) > 0.1)
      this.brain.facing.set(this.forward.x, 0, this.forward.z).normalize();

    const toKrasue = this.brain.position.subtract(eye);
    const dist = toKrasue.length();
    const looking =
      !this.brain.hidden &&
      dist > 0.5 &&
      Vector3.Dot(this.forward, toKrasue.scale(1 / dist)) > 0.72;
    const gateOpen = g.flags.get("ep1.puzzle.gate.open", false);
    this.rooftopCooldown = Math.max(0, this.rooftopCooldown - dt);
    this.pathBlockadeCooldown = Math.max(0, this.pathBlockadeCooldown - dt);

    // Rooftop Room arrival jumpscare + Krasue outside the sloped wooden roof rafters:
    // First time Sora arrives in the rooftop room, override any distant paddy drift so the
    // jumpscare (flash + shriek + voiced Khmer subtitle) ALWAYS fires and immediately summons
    // the glowing Krasue outside the sloped roof rafters in front of her!
    if (this.rooftopScareDelay >= 0) {
      this.rooftopScareDelay -= dt;
      if (this.rooftopScareDelay <= 0) {
        this.rooftopScareDelay = -1;
        if (inAttic) {
          this.summonRooftop(rooftopSideFor(feet, this.forward.z));
        }
      }
    } else if (inAttic && !this.brain.rooftopMode && !this.brain.hunting) {
      const scareSeen = g.flags.get("ep1.attic.scareSeen", false);
      if (!scareSeen) {
        this.rooftopWait += dt;
        if (this.rooftopWait >= 0.35) {
          g.flags.set?.("ep1.attic.scareSeen", true);
          this.noteKrasue();
          g.atmosphere.scare();
          this.villageAudio?.playScare("krasueAttack", eye);
          this.villageAudio?.play("krasueShriek", eye, 1.0, 0.96);
          this.say("E1-K07-ROOF-SCARE", { interrupt: true, delaySeconds: 0.2 });
          this.rooftopScareDelay = 0.45;
        }
      } else if (this.rooftopCooldown <= 0) {
        this.rooftopWait += dt;
        if (this.rooftopWait >= 0.8) {
          this.summonRooftop(rooftopSideFor(feet, this.forward.z));
        }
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

    // The stupas: she is already there as Sora comes up the garden, and must be seen by nobody
    // as she is put there.
    const fromStupas = Math.hypot(feet.x - STUPA_FEAST.altar.x, feet.z - STUPA_FEAST.altar.z);
    if (fromStupas > STUPA_FEAST.leaves) this.feastRest = Math.max(0, this.feastRest - dt);
    if (
      gateOpen &&
      !warded &&
      this.feastRest <= 0 &&
      fromStupas < STUPA_FEAST.heard &&
      fromStupas > STUPA_FEAST.stops + 1 &&
      exposedToPaddies(feet) &&
      (this.brain.hidden || (this.brain.state === "drifting" && !looking && dist > 36))
    ) {
      this.summonFeast();
    }

    // The ambush belongs to the barn: once Sora has run from it she has got away, and the
    // Krasue must not hang at the empty doorway with its warning up in the house.
    if (this.brain.obstacleMode === "barnAmbush" && !nearBarn(feet)) {
      g.flags.set?.("ep1.krasue.barnCleared", true);
      this.reset();
      return;
    }

    const lampOpen = this.vigil.lamp.state === "open";
    const crouched = g.player.stance === "crouch" || g.hiding;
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
    const hiddenInDark = this.brain.feasting
      ? crouched
      : this.brain.rooftopMode || obstacle !== "none"
        ? !lampOpen && crouched
        : crouched || (typeof g.player.speed === "number" && g.player.speed < 0.35);

    const prevState = this.brain.state;
    const prevObstacle = this.brain.obstacleMode;
    this.brain.shrineWarded = g.flags.get(SHRINE_PAGE_TAKEN, false);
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

    // First visual sighting of the drifting green light over the dark paddies:
    // ONLY fires outdoors with clear unobstructed line of sight (never indoors through walls).
    const canSeeGreenPaddyLight =
      !this.sighted &&
      !this.brain.hidden &&
      !this.brain.unseen &&
      !inAttic &&
      exposedToPaddies(feet) &&
      looking &&
      this.brain.state === "drifting" &&
      dist < 34 &&
      this.hasClearSight(eye, this.brain.position);
    if (canSeeGreenPaddyLight) {
      this.sightHold += dt;
      if (this.sightHold >= 0.45) {
        this.sighted = true;
        this.noteKrasue();
        this.say("E1-K00-SIGHT");
      }
    } else {
      this.sightHold = 0;
    }

    // Green -> Blood-Red Alert: scary horror sting + Krasue warning cry (let SFX finish first)
    if (this.brain.alerts !== this.lastAlert) {
      this.lastAlert = this.brain.alerts;
      this.villageAudio?.playScare("krasueAlert", this.brain.position);
      if (!this.warned && lampOpen && exposed) {
        this.warned = true;
        this.say("E1-K01-ALERT", { delaySeconds: 1.9 });
      }
    }

    // Blood-Red Attack Pass: terrifying shriek + horror flash + lamp blown out (never yanks camera rotation)
    if (this.brain.passes !== this.lastPass) {
      this.lastPass = this.brain.passes;
      this.screamAt = this.brain.elapsed;
      this.villageAudio?.playScare("krasueAttack", this.brain.position);
      g.atmosphere.scare();
      if (this.vigil.lamp.burning) this.vigil.lamp.putOut();
      if (exposed && lampOpen) this.say("E1-K02-PASS", { interrupt: true, delaySeconds: 1.85 });
    }

    // Blood-Red Lethal Pursuit Lock-On: relentless outdoor chase with terrifying horror shriek & sting
    if (this.brain.hunts !== this.lastHunt) {
      this.lastHunt = this.brain.hunts;
      this.screamAt = this.brain.elapsed;
      this.chaseCryIn = 1.65;
      this.lastPhase = "press";
      this.villageAudio?.playScare("krasueChase", this.brain.position);
      this.cry("sting", 0.88);
      g.atmosphere.scare();
      this.say("E1-K03-HUNT", { interrupt: true, delaySeconds: 1.95 });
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
      this.say(exposed ? "E1-K04-ESCAPE-DARK" : "E1-K05-ESCAPE-ROOF", {
        delaySeconds: 1.65,
        yieldIfActive: true,
      });
    }

    // Caught in the open paddies by the blood-red Krasue -> cinematic jumpscare & shelter recovery
    if (this.brain.state === "caught") {
      void this.handleCaught();
      return;
    }

    this.huntTurns();
    this.feastTurns(eye);

    // Drive emerald-green (0 = calm/no attack) -> deep blood-red (1 = alerted/attacking)
    this.model.redness = this.brain.redness;
    const wantVisible = !this.brain.hidden && !this.brain.unseen;
    const fastShift =
      this.brain.hunting &&
      (this.brain.hunt.phase === "vanish" || this.brain.hunt.phase === "burst");
    if (typeof this.model.setTargetVisible === "function") {
      this.model.setTargetVisible(wantVisible, dt, fastShift);
    } else {
      this.model.root.setEnabled(wantVisible);
    }
    const attacking =
      this.brain.state === "approaching" ||
      this.brain.state === "pass" ||
      this.brain.state === "hunting";
    const feast = this.brain.feasting ? this.brain.feast.phase : null;
    const spill = feast && this.brain.feast.secret ? 3.2 : 1;
    this.model.spill += (spill - this.model.spill) * Math.min(1, dt * 1.5);
    this.model.pose(
      this.brain.position,
      this.brain.active || feast === "passing"
        ? eye
        : this.brain.position.add(this.brain.direction.scale(6)),
      this.brain.elapsed,
      attacking,
      this.brain.direction,
      this.brain.active,
      this.screamAt >= 0 ? this.brain.elapsed - this.screamAt : -1,
    );

    this.updateAudio(dt, dist);
    if (this.brain.feasting || this.brain.unseen) return;
    this.laughInFlight(dt);
    this.chaseVocalize(dt, dist, eye);
  }

  /** The chase has turned: each turn has its own sound, or takes every sound away. */
  private huntTurns(): void {
    const { hunt, position, elapsed } = this.brain;
    const phase = this.brain.hunting ? hunt.phase : null;
    if (phase && hunt.found !== this.lastFound) {
      // Sora stirred: Krasue locks onto her immediately with the ghost-spotted detection alert.
      this.lastFound = hunt.found;
      this.screamAt = elapsed;
      this.villageAudio?.playScare("detected", position);
      this.cry("shriek", 0.92, 1.05);
      this.villageAudio?.play("krasueShriek", position, 0.92, 1.04);
      this.game.atmosphere.scare();
      this.chaseCryIn = 2.2;
    }
    if (phase === this.lastPhase) return;
    const was = this.lastPhase;
    this.lastPhase = phase;
    if (phase === "surge") {
      this.screamAt = elapsed + 0.35;
      this.cry("snarl", 0.9, 0.96 + Math.random() * 0.1);
      this.chaseCryIn = Math.max(this.chaseCryIn, 1.8);
    } else if (phase === "vanish") {
      // All of it, the rain too.
      this.cut();
      this.villageAudio?.triggerVacuum?.(3, 0.05);
    } else if (phase === "burst") {
      this.screamAt = elapsed;
      this.stab?.play();
      this.cry("burst", 0.94);
      this.villageAudio?.play("krasueShriek", position, 0.95, 1.02);
      this.game.atmosphere.scare();
      this.chaseCryIn = 2.6;
    } else if (phase === "search") {
      this.cut();
      this.villageAudio?.triggerVacuum?.(7, 0.14);
      this.sniffIn = 0.9;
      this.leant = false;
    } else if (was === "search" && phase === null) {
      this.villageAudio?.triggerVacuum?.(0.4, 0.14);
    }
  }

  private feastTurns(_eye: Vector3): void {
    const phase = this.brain.feasting ? this.brain.feast.phase : null;
    if (phase === this.lastFeast) return;
    const was = this.lastFeast;
    this.lastFeast = phase;
    if (was === "feeding" || phase === "hushed") this.cut();
    if (phase === "feeding") {
      this.feeding?.play();
      this.feedingOn = true;
    } else if (phase === "hushed") {
      this.villageAudio?.triggerVacuum?.(6, 0.04);
    } else if (phase === "listening") {
      this.cry("sniff0", 0.8, 0.9);
    } else if (phase === "passing") {
      this.sniffIn = 1.6;
    } else if (phase === null && this.brain.alerts !== this.lastAlert) {
      this.stab?.play();
    }
  }

  /**
   * What she sounds like as she hunts tells how near she is: a laugh from far behind, her cry as
   * she gains, and close to, only the wet breath in her throat, at one ear or the other. As she
   * searches for Sora there is nothing but her breath.
   */
  private chaseVocalize(dt: number, dist: number, _eye: Vector3): void {
    const hunting = this.brain.state === "hunting";
    if (hunting && this.brain.hunt.phase === "search") {
      this.sniffIn -= dt;
      const leaning = this.brain.hunt.leaning;
      if (leaning && !this.leant) {
        this.leant = true;
        this.sniffIn = 1.2;
        this.villageAudio?.play("ghostRattle", this.brain.position, 0.95, 0.86);
      } else if (this.sniffIn <= 0) {
        this.cry(Math.random() < 0.5 ? "sniff0" : "sniff1", 1, 0.9 + Math.random() * 0.16);
        this.sniffIn = leaning ? 1.1 : 1.7 + Math.random() * 0.5;
      }
      return;
    }
    const closeApproach =
      this.brain.state === "approaching" && this.brain.redness > 0.7 && dist < 16;
    if (!hunting && !closeApproach) {
      this.chaseCryIn = Math.min(this.chaseCryIn, 1.4);
      return;
    }
    if (this.brain.hunt.phase === "burst") return;
    this.chaseCryIn -= dt;
    if (this.chaseCryIn > 0) return;

    const pos = this.brain.position;
    if (dist > 13) {
      this.villageAudio?.play("krasueLaugh", pos, hunting ? 0.95 : 0.8, 1.02);
      this.chaseCryIn = 3.2 + Math.random() * 1.4;
    } else if (dist > 5.5) {
      this.screamAt = this.brain.elapsed;
      if (Math.random() < 0.5)
        this.cry("shriek", hunting ? 0.92 : 0.74, 0.95 + Math.random() * 0.12);
      else this.villageAudio?.play("krasueShriek", pos, hunting ? 0.95 : 0.84, 1.04);
      this.chaseCryIn = 2.5 + Math.random() * 1.2;
    } else {
      this.villageAudio?.play("krasueHiss", pos, 0.92, 0.95 + Math.random() * 0.1);
      this.chaseCryIn = 1.7 + Math.random() * 0.7;
    }
  }

  /** One of her own cries, from where she is (or `from`). */
  private cry(name: ChaseSound, volume: number, rate = 1, from = this.brain.position): void {
    const sound = this.cries.get(name);
    if (!sound) return;
    try {
      sound.spatial.position = from.clone();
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
    // In a chase her distance decides what is heard of her (`chaseVocalize`).
    if (hunting) return;
    this.villageAudio?.play("krasueLaugh", this.brain.position, 0.8);
    this.laughIn = 9 + Math.random() * 7;
  }

  private async handleCaught(): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    const gen = ++this.catchGen;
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

    const eye = g.camera.globalPosition;
    g.camera.getDirectionToRef(Axis.Z, this.forward);
    let seconds = 0;
    const frame = g.scene.onBeforeRenderObservable?.add(() => {
      if (gen !== this.catchGen) return;
      seconds += Math.min(0.05, g.scene.getEngine().getDeltaTime() / 1000);
      this.model.maul(eye, this.forward, seconds, g.player.reducedMotion);
    });
    try {
      this.model.confront?.(eye, this.forward, 2.3);
      this.villageAudio?.triggerVacuum?.(4, 0.02);
      if (this.maw) this.maw.play();
      else this.villageAudio?.playScare("krasueCaught", eye);
      await after(MAW.strikes);
      if (gen !== this.catchGen) return;
      this.villageAudio?.play("krasueShriek", eye, 0.94, 0.94);
      g.atmosphere.scare();

      // The picture and the sound end together, and then there is nothing at all for a moment.
      await after(MAW.cut - MAW.strikes);
      if (gen !== this.catchGen) return;
      this.villageAudio?.stopKind?.("krasueShriek");
      if (g.fade) await g.fade.to(1, 0.03);
      if (gen !== this.catchGen) return;
      frame?.remove();
      if (typeof this.model.hideInstant === "function") this.model.hideInstant();
      else this.model.root.setEnabled(false);
      await after(0.75);
      if (gen !== this.catchGen) return;
      this.caught.hidden = false;
      await after(1.5);
      if (gen !== this.catchGen) return;

      this.reset();
      g.player.teleport?.(SHELTER_RESPAWN, 0);
      if (typeof g.player.pitch === "number") g.player.pitch = 0;
      g.player.stabilizeCamera?.();
      g.player.resetStamina?.();
      this.caught.hidden = true;

      if (g.fade) await g.fade.to(0, 0.7);
    } finally {
      frame?.remove();
      if (gen === this.catchGen) {
        g.input?.clear?.();
        g.player.stabilizeCamera?.();
        g.cutscene = false;
        if (g.gated) {
          g.gated.holdStill = false;
          g.gated.holdLook = false;
        }
        this.recovering = false;
      }
    }
    if (gen === this.catchGen) this.say("E1-K06-RECOVER", { yieldIfActive: true });
  }

  /** Verifies no solid house wall, roof, or barn blocks Sora's view of the Krasue. */
  private hasClearSight(eye: Vector3, target: Vector3): boolean {
    const delta = target.subtract(eye);
    const dist = delta.length();
    if (dist < 1.2) return true;
    const scene = this.game.scene;
    if (!scene || typeof (scene as { pickWithRay?: unknown }).pickWithRay !== "function") {
      return true;
    }
    const ray = new Ray(eye, delta.scale(1 / dist), dist - 0.9);
    const hit = scene.pickWithRay(ray, (m) => {
      if (!m.isEnabled() || !m.isVisible || m.visibility <= 0.1) return false;
      return !/krasue|hand|lamp|lantern|rain|mist|fog|sky|leaf|leaves|palm|banana|grass|paddy|flora|pickup_hit/i.test(
        m.name,
      );
    });
    return !hit?.hit;
  }

  /** Silently notes the Krasue in Sora's notebook so players know she is unrelated to Chea's debt. */
  private noteKrasue(): void {
    const g = this.game;
    const raw = g.flags.get?.("sketchbook.written", "") ?? "";
    const written = new Set([...(g.sketchbook?.written ?? []), ...raw.split(",").filter(Boolean)]);
    if (written.has("SB-KRASUE")) return;
    written.add("SB-KRASUE");
    g.flags.set?.("sketchbook.written", [...written].join(","));
    g.sketchbook?.restore?.(["SB-KRASUE"]);
  }

  private say(id: VillageLineId, options?: VillageSayOptions): void {
    if (this.voice) {
      void this.voice.say(id, options);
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
    if (this.brain.unseen) return;
    if (this.brain.hidden) {
      this.fadeHum(dt, 0);
      this.fadeLament(dt, 0);
      return;
    }
    const searching = this.brain.hunting && this.brain.hunt.phase === "search";
    const hunting = this.brain.state === "hunting" && !searching;
    const approaching = this.brain.state === "approaching" || this.brain.state === "pass";
    if (hum) {
      hum.spatial.position = this.brain.position.clone();
      hum.spatial.update?.();
      const prox = Math.max(0.14, Math.min(1, (54 - dist) / 42));
      const urgency = hunting ? 1.2 : 0.58 + this.brain.redness * 0.45;
      hum.playbackRate = hunting
        ? 1.1 + Math.min(0.16, Math.max(0, (16 - dist) / 80))
        : 0.92 + this.brain.redness * 0.2;
      // At the stupas it is her feeding that is heard, and then nothing.
      const part = this.brain.feasting ? (this.brain.feast.secret ? 0 : 0.4) : searching ? 0.3 : 1;
      this.fadeHum(dt, Math.min(0.86, 0.48 * prox * urgency) * part);
    }
    if (lament) {
      lament.spatial.position = this.brain.position.clone();
      lament.spatial.update?.();
      const near = Math.max(0.2, Math.min(1, (36 - dist) / 28));
      const target = hunting ? Math.min(0.72, 0.42 + near * 0.36) : approaching ? near * 0.42 : 0;
      lament.playbackRate = hunting ? 1.16 + near * 0.18 : 1.06;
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
    if (this.feeding && this.feedingOn) {
      this.feeding.stop();
      this.feedingOn = false;
      // It goes on when she is back.
      this.lastFeast = null;
    }
    for (const cry of this.cries.values()) cry.stop();
  }

  reset(): void {
    this.brain.reset();
    this.rooftopScareDelay = -1;
    this.rooftopWait = 0;
    if (typeof this.model.hideInstant === "function") this.model.hideInstant();
    else this.model.root.setEnabled(false);
    this.model.redness = 0;
    this.warning.hidden = true;
    this.game.player?.stabilizeCamera?.();
    this.silence();
  }

  /** Aborts any in-flight catch cutscene and resets cleanly on checkpoint rollback. */
  resetForRetry(): void {
    this.catchGen++;
    this.stopped = false;
    this.recovering = false;
    this.caught.hidden = true;
    this.reset();
  }

  stop(): void {
    this.catchGen++;
    this.stopped = true;
    this.recovering = false;
    this.caught.hidden = true;
    this.reset();
  }
}
