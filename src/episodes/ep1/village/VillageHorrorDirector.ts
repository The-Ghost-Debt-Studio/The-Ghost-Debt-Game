import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import { behindLeaves, type LeafScreen } from "@/shared/sight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { DreadScore } from "@/audio/DreadScore";
import type { NightLife } from "../act1/NightLife";
import type { Vigil } from "../act1/Vigil";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  HOUSE_DOORWAY_SPOT,
  HOUSE_FLOOR,
  COFFIN,
  MONKS,
  PACE,
  RESTLESS_HOUSE_CREAKS,
  THREAD_NEAR_Z,
  POWER,
  bowlClatterDue,
  clothDue,
  doorKnockDue,
  hauntFlag,
  houseDoorwayDue,
  houseFlashSpot,
  housePassRoute,
  indoorScareAllowed,
  mistakeEscalation,
  monksDue,
  onHouseFloor,
  overheadStepsDue,
  photoDropDue,
  threadDue,
  walkwayDue,
  walkwayStands,
  wardrobeKnockDue,
  type VillageHauntId,
} from "../data/villageHaunts";
import { SEAT_TIMES, shoutDue } from "../data/neakTa";
import type { NeakTa } from "../entities/NeakTa";
import { NeakTaSeat } from "./NeakTaSeat";
import { NeakTaShout } from "./NeakTaShout";
import type { WardStationId } from "../data/villagePuzzles";
import { HousePoltergeist } from "./HousePoltergeist";
import { PreaySightings } from "./PreaySightings";
import { RoadLife } from "./RoadLife";
import { ShopHaunts } from "./ShopHaunts";
import { VigilWrongness } from "./VigilWrongness";

/** He has stood by his shrine and claimed his debt (NeakTaShout). */
const NEAK_TA_SHOUTS = "ep1.haunt.neaktaShouts";

/** The puzzle choices the village answers (VillagePuzzles' callbacks). */
export type VillageMistake = "ward" | "cord" | "clock";

/**
 * The village's haunting (Episode 1, Acts I-III), rebuilt on Nov 29, 2026 as one long
 * night that slowly goes wrong, after the user found the old ten rush-and-blackout scares
 * "like a cartoon": the same recipe each time (a hush, the ghost up close, a neck crack, a
 * rush, the lamp cut, a hit, a gasp, a jolt), every 24 seconds, the ghost spawned wherever
 * Sora looked. Now:
 * 1. the road: the shops stand open and lit with nobody in them (RoadLife), and somebody's
 *    shadow, footsteps and scissors (ShopHaunts);
 * 2. the shrine inside the gate: the first time she looks at it the Neak Ta is standing beside it
 *    in slow lightning, once, and wants to be paid back (NeakTaShout);
 * 3. the vigil: the thread, the monks' cup and cushion, her shadow on the cloth, the
 *    loudspeakers losing their power (VigilWrongness);
 * 4. her chores: water poured at the well, her hair combed at the hut's ladder, a lamp
 *    carried across the walkway (PreaySightings);
 * 5. Act II's routine is the walker's own (HallwayWalker);
 * 6. a wrong offering at the Neak Ta's own shrine: a scary supernatural sound strikes and the
 *    stone statue dissolves smoothly out of sight (NeakTaSeat). He is the guardian, not her: he
 *    judges, and does not chase.
 * Long quiet between events (data/villageHaunts PACE); nothing resets; no screen jolts,
 * stingers, gasps or clock glitches.
 */
export class VillageHorrorDirector {
  readonly road: RoadLife;
  readonly shops: ShopHaunts;
  readonly sightings: PreaySightings;
  readonly poltergeist: HousePoltergeist;
  readonly vigilWrong: VigilWrongness;
  readonly neakTaSeat: NeakTaSeat;
  readonly neakTaShout: NeakTaShout;
  /** Subtle dread-score stings wired by ActOne once loaded. */
  score: DreadScore | null = null;
  /** Seconds until the Neak Ta leaves his seat, after the wrong offering; 0 when he will not. */
  private neakTaDue = 0;
  private time = 0;
  private lastSighting = -Infinity;
  private lastDetail = -Infinity;
  private lastIndoorScare = -Infinity;
  private lastIndoorDetail = -Infinity;
  private lastRestlessCreak = 0;
  private restlessCreakIndex = 0;
  /** When something was last going on, and how long Sora has been free to see anything. */
  private lastStir = -Infinity;
  private free = 0;
  /** The sighting that is playing, until it is over. */
  private showing: VillageHauntId | null = null;
  /** When Sora's view of each place was last tried: a few rays, not every frame. */
  private readonly tried = new Map<VillageHauntId, number>();
  private houseTime = 0;
  private vigilTime = 0;
  /** The first seal is broken: no more ghosts tonight, nor in the morning. */
  private over = false;
  private readonly forward = new Vector3();
  private readonly misses = new Map<VillageHauntId, number>();
  private readonly sightTo = new Vector3();
  private readonly threadAt = new Vector3(COFFIN.x, 0.6, THREAD_NEAR_Z);
  private readonly sightHit = new PhysicsRaycastResult();

  constructor(
    private readonly game: Game,
    lights: VillageLights,
    private readonly villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    combAsset: AssetContainer,
    neakTa: NeakTa,
    groundAt: (x: number, z: number) => number,
    private readonly night: NightLife,
    private readonly vigil: Vigil,
    voice: VillageVoice | null = null,
    private readonly screens: readonly LeafScreen[] = [],
  ) {
    this.road = new RoadLife(game);
    this.shops = new ShopHaunts(game, lights, villageAudio, groundAt);
    this.shops.onScare = () => (this.lastStir = this.lastDetail = this.time);
    this.shops.onRoadBlackoutStart = () => {
      this.night.hushDogs();
      this.lastSighting = this.time;
      this.lastDetail = this.time;
    };
    this.shops.onRoadBlackoutScream = () => {
      this.night.hushDogs();
      this.lastSighting = this.time;
      this.lastDetail = this.time;
      this.sightings.cancel();
      this.sightings.roadBlackoutTerror();
    };
    this.sightings = new PreaySightings(
      game,
      lights,
      villageAudio,
      preayAsset,
      combAsset,
      groundAt,
      voice,
    );
    this.poltergeist = new HousePoltergeist(game, villageAudio, lights);
    this.vigilWrong = new VigilWrongness(game, lights);
    this.neakTaSeat = new NeakTaSeat(game, villageAudio);
    this.neakTaShout = new NeakTaShout(game, lights, neakTa, groundAt, villageAudio, voice);
    if (game.flags.get(NEAK_TA_SHOUTS, false)) night.hushDogs();
    this.sightings.sees = this.poltergeist.sees = (point) => this.sees(point);
    this.poltergeist.onMissed = (id) => this.missed(id);
    this.vigilWrong.sound = (kind, at, volume) => villageAudio?.play(kind, at, volume);
    const sting = (kind: "drop" | "shock" | "rise", volume: number) =>
      this.score?.sting(kind, volume);
    this.sightings.onImpact = sting;
    this.poltergeist.onImpact = sting;
    this.vigilWrong.onImpact = sting;
    this.shops.onImpact = sting;
    if (import.meta.env.DEV) (window as unknown as { haunts: VillageHorrorDirector }).haunts = this;
  }

  async load(): Promise<void> {
    await Promise.all([
      this.road.load(),
      this.shops.load(),
      this.sightings.load(),
      this.vigilWrong.load(),
    ]);
    this.poltergeist.bindScene();
    this.neakTaSeat.bind();
  }

  /** Enables dormant apparition meshes during scene warmup so first scares never hitch. */
  prepareWarm(): () => void {
    const restoreSightings = this.sightings.prepareWarm();
    const restoreSeat = this.neakTaSeat.prepareWarm();
    const restoreShops = this.shops.prepareWarm();
    return () => {
      restoreSightings();
      restoreSeat();
      restoreShops();
    };
  }

  /** True while a sighting is playing (the Krasue keeps away). */
  get active(): boolean {
    return (
      this.sightings.active ||
      this.shops.active ||
      this.vigilWrong.shadowShowing ||
      this.neakTaSeat.active ||
      this.neakTaShout.active
    );
  }

  /** 0-1 for the score's pressure: responds to active apparitions, poltergeist beats, vigil wrongness, and ritual mistakes. */
  get dread(): number {
    if (this.over) return 0;
    const esc = mistakeEscalation(this.game.flags.get("ep1.haunt.mistakes", 0));
    const inCompound = this.game.player.feet.z < 41;
    let level = inCompound ? esc.level * 0.05 : 0;
    if (this.vigilWrong.shadowShowing) level = Math.max(level, 0.48);
    if (this.neakTaShout.active || this.neakTaSeat.active) level = Math.max(level, 0.45);
    if (this.sightings.active) level = Math.max(level, 0.42);
    if (this.shops.active) level = Math.max(level, 0.38);
    if (this.poltergeist.active) level = Math.max(level, 0.28);
    if (this.vigilWrong.stirring) level = Math.max(level, 0.25);
    return Math.min(1, level);
  }

  /** 0-1: how near she is, plus subtle cold flame jitter after ritual mistakes inside the compound. */
  get preayChill(): number {
    if (this.over) return 0;
    const esc = mistakeEscalation(this.game.flags.get("ep1.haunt.mistakes", 0));
    const baseChill = this.game.player.feet.z < 41 ? esc.ambientChill : 0;
    return Math.max(this.sightings.chill, baseChill);
  }

  /** Rig Well haunting removed per playtest feedback (kept as no-op for compatibility). */
  triggerWellStoneHaunt(): void {}

  /**
   * A wrong choice at a ward, the snapped red cord, a cursed hour on the clock: the night
   * gets worse and stays worse. A corner's incense goes out by itself, the dogs stop for
   * good.
   */
  mistake(kind: VillageMistake, station?: WardStationId): void {
    const flags = this.game.flags;
    flags.increment("ep1.haunt.mistakes");
    flags.set(`ep1.haunt.mistake.${kind}`, true);
    this.night.hushDogs();
    if (this.vigilRunning) this.vigil.snuffCorner();
    if (station === "neakta" && !this.neakTaSeat.spent) this.neakTaDue = SEAT_TIMES.wait;
  }

  update(dt: number, suppressed: boolean): void {
    const g = this.game;
    this.time += dt;
    const feet = g.player.feet;
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    this.road.update(dt);
    const occupied =
      g.satchel.isOpen || !!g.sketchbook?.isOpen || !!g.sketchbook?.isBusy || !!g.inspecting;
    this.shops.update(dt, occupied);
    this.poltergeist.update(dt);
    this.vigilWrong.update(dt, feet);
    if (this.over) return;
    if (g.cutscene) {
      if (this.sightings.active) {
        // Broken off before she was seen: it has not happened, and may still.
        if (this.showing && !this.sightings.seen) g.flags.set(hauntFlag(this.showing), false);
        this.sightings.cancel();
      }
      this.showing = null;
      this.lastStir = this.time;
      this.neakTaSeat.cancel();
      this.neakTaShout.cancel();
      this.shops.cancel();
      return;
    }
    this.neakTaSeat.update(dt);
    this.neakTaShout.update(dt);
    this.sightings.update(dt);
    if (onHouseFloor(feet)) this.houseTime += dt;
    if (this.vigilRunning) this.vigilTime += dt;
    if (!this.sightings.active) {
      // Given up in the dark, with nowhere clear to stand.
      if (this.showing && !this.sightings.seen) this.missed(this.showing);
      this.showing = null;
    }
    if (this.active || this.poltergeist.active || this.vigilWrong.stirring)
      this.lastStir = this.time;
    this.free = suppressed || occupied ? 0 : this.free + dt;
    if (suppressed || g.threatActive || g.hiding) return;

    // 1. The road's empty shops answer what she does there, not the night's clock (ShopHaunts).
    if (!occupied) this.shops.begin(dt);

    // 2. Unmissable gate encounter: the moment Sora steps through the unlocked farm gate into the
    //    compound (even if sprinting straight toward the stilt house), Neak Ta stops her in her
    //    tracks beside his shrine so she never runs past his "Pay me back!" warning.
    const heading = Math.atan2(this.forward.x, this.forward.z);
    const steppingPastGate =
      feet.z <= 38.4 && feet.z >= 31.2 && Math.abs(feet.x) <= 6.0 && this.forward.z < -0.1;
    if (
      !occupied &&
      !this.active &&
      g.flags.get("ep1.puzzle.gate.open", false) &&
      !g.flags.get(NEAK_TA_SHOUTS, false) &&
      (shoutDue(feet, heading) || steppingPastGate)
    ) {
      g.flags.set(NEAK_TA_SHOUTS, true);
      this.lastSighting = this.time;
      this.lastDetail = this.time;
      this.night.hushDogs();
      this.neakTaShout.begin();
      return;
    }

    if (this.neakTaDue > 0 && !this.active) {
      // Once the offering's panel is closed, and only while she is still before the shrine.
      this.neakTaDue = this.neakTaSeat.near ? this.neakTaDue - dt : 0;
      if (this.neakTaDue <= 0 && this.neakTaSeat.near) {
        this.neakTaDue = 0;
        this.neakTaSeat.begin();
        return;
      }
    }

    if (this.time < PACE.opening) return;

    // Never behind an open book, nor the moment it shuts.
    if (this.free < PACE.free) return;

    const flags = g.flags;
    const done = (id: VillageHauntId) => flags.get(hauntFlag(id), false);
    const mark = (id: VillageHauntId) => flags.set(hauntFlag(id), true);
    const show = (id: VillageHauntId, play: () => void) => {
      mark(id);
      play();
      this.showing = id;
    };
    // One thing at a time, and a silence after each (tightened when ritual mistakes anger the night).
    const mistakes = flags.get("ep1.haunt.mistakes", 0);
    const esc = mistakeEscalation(mistakes);
    const busy =
      this.active ||
      this.poltergeist.active ||
      this.time - this.lastStir < PACE.breath * esc.paceScale;
    const sightingReady = !busy && this.time - this.lastSighting >= PACE.sighting * esc.paceScale;
    const detailReady = !busy && this.time - this.lastDetail >= PACE.detail * esc.paceScale;
    const indoorScareReady =
      !busy && this.time - this.lastIndoorScare >= PACE.indoorScare * esc.paceScale;
    const indoorDetailReady =
      !busy && this.time - this.lastIndoorDetail >= PACE.indoorDetail * esc.paceScale;

    // 4. Outdoor Preay distant sighting across the high covered walkway.
    //    (Well footsteps & servants' hut lamp/comb haunts removed; comb sits by the well
    //     and well stone placement triggers `triggerWellStoneHaunt` directly.)
    if (
      sightingReady &&
      !done("walkway") &&
      walkwayDue(feet, this.forward) &&
      this.time - (this.tried.get("walkway") ?? -Infinity) > 0.2
    ) {
      this.tried.set("walkway", this.time);
      const stand = walkwayStands(feet, this.forward).find((at) => this.clearTo(at));
      if (stand) {
        this.lastSighting = this.time;
        show("walkway", () => this.sightings.walkway(stand));
        return;
      }
    }

    // 5. Inside the stilt house: paced across Act I -> Act II -> Act III (plus mistake escalation):
    //    - Act I leans on unseen poltergeist disturbances + peripheral `housePass`.
    //    - `houseDoorway` unlocks once the vigil/call has begun (or after a ritual mistake).
    //    - `houseFlash` is held for Act II, prolonged vigil upstairs, or >= 2 ritual mistakes.
    const indoorPacing = {
      houseTime: this.houseTime,
      callComplete: flags.get("ep1.arrival.callComplete", false),
      vigilStarted: flags.get("ep1.vigil.started", false),
      act2Started: flags.get("ep1.act2.started", false),
      mistakes,
    };
    if (
      indoorScareReady &&
      !done("houseDoorway") &&
      indoorScareAllowed("houseDoorway", indoorPacing) &&
      houseDoorwayDue(feet, this.forward) &&
      this.inSight("houseDoorway", HOUSE_DOORWAY_SPOT)
    ) {
      this.lastIndoorScare = this.time;
      show("houseDoorway", () => this.sightings.houseDoorway(HOUSE_DOORWAY_SPOT));
      return;
    }
    if (indoorScareReady && !done("housePass") && indoorScareAllowed("housePass", indoorPacing)) {
      const route = housePassRoute(feet, this.forward);
      if (route && this.inSight("housePass", route.from)) {
        this.lastIndoorScare = this.time;
        show("housePass", () => this.sightings.housePass(route));
        return;
      }
    }
    if (indoorScareReady && !done("houseFlash") && indoorScareAllowed("houseFlash", indoorPacing)) {
      const flashSpot = houseFlashSpot(feet, this.forward);
      if (flashSpot && this.inSight("houseFlash", flashSpot)) {
        this.lastIndoorScare = this.time;
        show("houseFlash", () => this.sightings.houseJumpscare(flashSpot));
        return;
      }
    }
    if (indoorDetailReady && !done("doorKnock") && doorKnockDue(feet)) {
      mark("doorKnock");
      this.lastIndoorDetail = this.time;
      this.lastDetail = this.time;
      this.poltergeist.triggerDoorKnock();
      return;
    }
    if (indoorDetailReady && !done("bowlClatter") && bowlClatterDue(feet)) {
      mark("bowlClatter");
      this.lastIndoorDetail = this.time;
      this.lastDetail = this.time;
      this.poltergeist.triggerBowlClatter();
      return;
    }
    if (indoorDetailReady && !done("photoDrop") && photoDropDue(feet, this.forward)) {
      mark("photoDrop");
      this.lastIndoorDetail = this.time;
      this.lastDetail = this.time;
      this.poltergeist.triggerPhotoDrop();
      return;
    }
    if (indoorDetailReady && !done("wardrobeKnock") && wardrobeKnockDue(feet)) {
      mark("wardrobeKnock");
      this.lastIndoorDetail = this.time;
      this.lastDetail = this.time;
      this.poltergeist.triggerWardrobeKnock();
      return;
    }

    // 5b. Restless house micro-creaks when Sora has angered the night with ritual mistakes.
    if (
      !busy &&
      esc.level > 0 &&
      feet.z < 5 &&
      feet.z > -35 &&
      Math.abs(feet.x) < 12 &&
      this.time - this.lastRestlessCreak >= esc.creakInterval
    ) {
      const spot = RESTLESS_HOUSE_CREAKS[this.restlessCreakIndex++ % RESTLESS_HOUSE_CREAKS.length];
      if (Vector3.Distance(feet, spot) > 3.2) {
        this.lastRestlessCreak = this.time;
        const kind = this.restlessCreakIndex % 2 === 0 ? "woodCreak" : "panelTap";
        this.villageAudio?.play(kind, spot, 0.42 + esc.level * 0.1, 0.84 + Math.random() * 0.12);
      }
    }

    // 3. The vigil, at the funeral.
    if (!this.vigilRunning) return;
    if (detailReady && !done("overheadSteps") && this.vigilTime > 30 && overheadStepsDue(feet)) {
      mark("overheadSteps");
      this.lastDetail = this.time;
      this.poltergeist.triggerOverheadSteps();
      return;
    }
    if (
      detailReady &&
      !done("thread") &&
      this.vigilTime > 60 &&
      threadDue(feet, this.forward) &&
      this.sees(this.threadAt)
    ) {
      mark("thread");
      this.lastDetail = this.time;
      this.vigilWrong.pullThread();
      return;
    }
    if (detailReady && !done("monks") && monksDue(feet, this.forward) && this.sees(MONKS.cup)) {
      mark("monks");
      this.lastDetail = this.time;
      this.vigilWrong.riseCushion();
      return;
    }
    if (sightingReady && !done("cloth") && this.vigilTime > 150 && clothDue(feet, this.forward)) {
      mark("cloth");
      this.lastSighting = this.time;
      this.lastDetail = this.time;
      this.vigilWrong.shadowOnCloth();
      return;
    }
    if (!done("speakers") && !busy && this.vigilTime > POWER.after) {
      mark("speakers");
      this.lastDetail = this.time;
      this.vigilWrong.cutPower();
    }
  }

  /**
   * Can Sora see a woman standing at `spot`, asked a few times a second at most? Lines from her
   * eyes to the woman's head, chest and hips, clear of the walls (their colliders) and the big
   * plants (`screens`): the drawn meshes themselves are on the graphics card and stop no ray.
   */
  private inSight(id: VillageHauntId, spot: Vector3): boolean {
    if (this.time - (this.tried.get(id) ?? -Infinity) < 0.2) return false;
    this.tried.set(id, this.time);
    return this.clearTo(spot);
  }

  private clearTo(spot: Vector3): boolean {
    const eye = this.game.camera.globalPosition;
    let clear = 0;
    for (const h of [1.7, 1.3, 0.95]) {
      this.sightTo.set(spot.x, spot.y + h, spot.z);
      if (!behindLeaves(eye, this.sightTo, this.screens) && this.unwalled(eye, this.sightTo))
        clear++;
    }
    return clear >= 2;
  }

  /** Is this point well inside Sora's view (not its edge: `cone`), with nothing in front of it? */
  private sees(point: Vector3, open = false, cone = 0.84): boolean {
    const eye = this.game.camera.globalPosition;
    point.subtractToRef(eye, this.sightTo);
    const distance = this.sightTo.length();
    if (Vector3.Dot(this.sightTo, this.forward) < cone * distance) return false;
    return !behindLeaves(eye, point, this.screens) && (open || this.unwalled(eye, point));
  }

  /** Sora never looked: it has not happened, and will be tried again (three times at the most). */
  private missed(id: VillageHauntId): void {
    const times = (this.misses.get(id) ?? 0) + 1;
    this.misses.set(id, times);
    if (times < 3) this.game.flags.set(hauntFlag(id), false);
  }

  private unwalled(from: Vector3, to: Vector3): boolean {
    const physics = this.game.scene.getPhysicsEngine() as PhysicsEngine | null;
    if (!physics) return true;
    physics.raycastToRef(from, to, this.sightHit);
    const player = this.game.player.collisionShape;
    return (
      !this.sightHit.hasHit ||
      this.sightHit.shape === player ||
      this.sightHit.body?.shape === player ||
      this.sightHit.hitDistance >= Vector3.Distance(from, to) - 0.4
    );
  }

  /** The vigil is kept (after Mak Yey's call, before the footsteps upstairs). */
  private get vigilRunning(): boolean {
    const flags = this.game.flags;
    return flags.get("ep1.vigil.started", false) && !flags.get("ep1.act2.started", false);
  }

  /** Cancels in-flight scares without ending the director for the rest of the night. */
  cancelTransient(): void {
    this.neakTaDue = 0;
    this.showing = null;
    this.shops.cancel();
    this.neakTaSeat.cancel();
    this.neakTaSeat.giveBack();
    this.neakTaShout.cancel();
    this.sightings.cancel();
    this.vigilWrong.dropShadow();
  }

  /** Re-syncs every haunt sub-director after an in-place checkpoint rollback while staying active. */
  resetForRetry(): void {
    this.cancelTransient();
    this.over = this.game.flags.get("ep1.seal1.broken", false);
    this.free = 0;
    this.houseTime = 0;
    this.vigilTime = 0;
    this.lastSighting = -Infinity;
    this.lastDetail = -Infinity;
    this.lastIndoorScare = -Infinity;
    this.lastIndoorDetail = -Infinity;
    this.lastRestlessCreak = 0;
    this.restlessCreakIndex = 0;
    this.lastStir = -Infinity;
    this.tried.clear();
    this.misses.clear();
    this.shops.resetForRetry();
    this.poltergeist.resetForRetry();
    this.vigilWrong.resetForRetry();
  }

  /** The seal is broken: whoever is out is gone at once, and no one comes again. */
  layToRest(): void {
    this.over = true;
    this.cancelTransient();
  }

  /** Dawn: nothing more tonight. */
  stop(): void {
    this.layToRest();
    this.vigilWrong.stop();
    this.shops.stop();
  }

  /**
   * Development review: stages a beat now, wherever Sora is, for screenshots (the
   * gallery, tests/browser/village-haunts.ts). Not part of play.
   */
  stage(
    beat:
      | "shout"
      | "shopLamps"
      | "well"
      | "wellAftermath"
      | "hut"
      | "hutAftermath"
      | "walkway"
      | "housePass"
      | "houseDoorway"
      | "houseFlash"
      | "doorKnock"
      | "wardrobeKnock"
      | "photoDrop"
      | "bowlClatter"
      | "overheadSteps"
      | "thread"
      | "monks"
      | "cloth"
      | "power",
  ): void {
    switch (beat) {
      case "shopLamps":
        this.shops.stage(beat);
        break;
      case "shout":
        this.neakTaShout.begin();
        break;
      case "well":
        this.sightings.well();
        break;
      case "wellAftermath":
        this.sightings.stageAftermath("well");
        break;
      case "hut":
        this.sightings.hut();
        break;
      case "hutAftermath":
        this.sightings.stageAftermath("hut");
        break;
      case "walkway":
        this.sightings.walkway(
          walkwayStands(this.game.player.feet, this.forward).find((at) => this.clearTo(at)),
        );
        break;
      case "housePass":
        this.sightings.housePass({
          from: new Vector3(-0.32, HOUSE_FLOOR, -32.2),
          to: new Vector3(-0.32, HOUSE_FLOOR, -22.8),
          side: -1,
        });
        break;
      case "houseDoorway":
        this.sightings.houseDoorway(HOUSE_DOORWAY_SPOT);
        break;
      case "houseFlash":
        this.sightings.houseJumpscare(
          houseFlashSpot(this.game.player.feet, this.forward) ?? new Vector3(0, HOUSE_FLOOR, -14.6),
        );
        break;
      case "doorKnock":
      case "wardrobeKnock":
      case "photoDrop":
      case "bowlClatter":
      case "overheadSteps":
        this.poltergeist.stage(beat);
        break;
      case "thread":
        this.vigilWrong.pullThread();
        break;
      case "monks":
        this.vigilWrong.riseCushion();
        break;
      case "cloth":
        this.vigilWrong.shadowOnCloth();
        break;
      case "power":
        this.vigilWrong.cutPower();
        break;
    }
  }
}
