import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { NightLife } from "../act1/NightLife";
import type { Vigil } from "../act1/Vigil";
import type { VillageLights } from "../act1/VillageLights";
import { JarFace } from "../act3/JarFace";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  HOUSE_DOORWAY_SPOT,
  HOUSE_FLOOR,
  PACE,
  POWER,
  bowlClatterDue,
  clothDue,
  doorKnockDue,
  hauntFlag,
  houseDoorwayDue,
  houseFlashSpot,
  housePassRoute,
  hutDue,
  monksDue,
  onHouseFloor,
  overheadStepsDue,
  photoDropDue,
  threadDue,
  walkwayDue,
  wardrobeKnockDue,
  wellHeardDue,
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
 * 1. the road: the shops' keepers close up ahead of her, never seen (RoadLife);
 * 2. the shrine inside the gate: the first time she looks at it the Neak Ta is standing beside it
 *    in slow lightning, once, and wants to be paid back (NeakTaShout);
 * 3. the vigil: the thread, the monks' cup and cushion, her shadow on the cloth, the
 *    loudspeakers losing their power (VigilWrongness);
 * 4. her chores: water poured at the well, her hair combed at the hut's ladder, a lamp
 *    carried across the walkway (PreaySightings);
 * 5. Act II's routine is the walker's own (HallwayWalker); 6. Act III's one jump scare is
 *    the face in the jar (JarFace);
 * 7. a wrong offering at the Neak Ta's own shrine: in the dark he gets up and goes, and his seat
 *    is empty (NeakTaSeat). He is the guardian, not her: he judges, and does not chase.
 * Long quiet between events (data/villageHaunts PACE); nothing resets; no screen jolts,
 * stingers, gasps or clock glitches.
 */
export class VillageHorrorDirector {
  readonly road: RoadLife;
  readonly sightings: PreaySightings;
  readonly poltergeist: HousePoltergeist;
  readonly vigilWrong: VigilWrongness;
  readonly jar: JarFace;
  readonly neakTaSeat: NeakTaSeat;
  readonly neakTaShout: NeakTaShout;
  /** Seconds until the Neak Ta leaves his seat, after the wrong offering; 0 when he will not. */
  private neakTaDue = 0;
  private time = 0;
  private lastSighting = -Infinity;
  private lastDetail = -Infinity;
  private lastIndoorScare = -Infinity;
  private lastIndoorDetail = -Infinity;
  private houseTime = 0;
  private vigilTime = 0;
  /** The first seal is broken: no more ghosts tonight, nor in the morning. */
  private over = false;
  private readonly forward = new Vector3();
  private readonly sightDir = new Vector3();
  private readonly sightRay = new Ray(Vector3.Zero(), Vector3.Forward(), 1);

  constructor(
    private readonly game: Game,
    lights: VillageLights,
    villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    combAsset: AssetContainer,
    neakTa: NeakTa,
    groundAt: (x: number, z: number) => number,
    private readonly night: NightLife,
    private readonly vigil: Vigil,
    voice: VillageVoice | null = null,
  ) {
    this.road = new RoadLife(game);
    this.sightings = new PreaySightings(
      game,
      lights,
      villageAudio,
      preayAsset,
      combAsset,
      groundAt,
    );
    this.poltergeist = new HousePoltergeist(game, villageAudio, lights);
    this.vigilWrong = new VigilWrongness(game, lights);
    this.jar = new JarFace(game);
    this.neakTaSeat = new NeakTaSeat(game, lights, groundAt, villageAudio);
    this.neakTaShout = new NeakTaShout(game, lights, neakTa, groundAt, villageAudio, voice);
    if (game.flags.get(NEAK_TA_SHOUTS, false)) night.hushDogs();
    if (import.meta.env.DEV) (window as unknown as { haunts: VillageHorrorDirector }).haunts = this;
  }

  async load(): Promise<void> {
    await Promise.all([
      this.road.load(),
      this.sightings.load(),
      this.vigilWrong.load(),
      this.jar.load(),
    ]);
    this.poltergeist.bindScene();
    this.neakTaSeat.bind();
  }

  /** Enables dormant apparition and jar-face meshes during scene warmup so first scares never hitch. */
  prepareWarm(): () => void {
    const restoreSightings = this.sightings.prepareWarm();
    const restoreJar = this.jar.prepareWarm();
    const restoreSeat = this.neakTaSeat.prepareWarm();
    return () => {
      restoreSightings();
      restoreJar();
      restoreSeat();
    };
  }

  /** True while a sighting or the jar's face is playing (the Krasue keeps away). */
  get active(): boolean {
    return (
      this.sightings.active ||
      this.jar.active ||
      this.vigilWrong.shadowShowing ||
      this.neakTaSeat.active ||
      this.neakTaShout.active
    );
  }

  /** 0-1 for the score's pressure: a little while she is about, nothing otherwise. */
  get dread(): number {
    return this.active ? 0.35 : 0;
  }

  /** 0-1: how near she is, for the lamp's gutter. */
  get preayChill(): number {
    return this.sightings.chill;
  }

  /** The hunt opened a jar (UnderHouseHunt.onJarOpened). */
  jarOpened(id: string, root: TransformNode, contents: TransformNode): void {
    this.jar.jarOpened(id, root, contents);
  }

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
    this.poltergeist.update(dt);
    this.vigilWrong.update(dt, feet);
    this.jar.update(dt);
    if (this.over) return;
    if (g.cutscene) {
      if (this.sightings.active) this.sightings.cancel();
      this.neakTaSeat.cancel();
      this.neakTaShout.cancel();
      return;
    }
    this.neakTaSeat.update(dt);
    this.neakTaShout.update(dt);
    this.sightings.update(dt);
    if (onHouseFloor(feet)) this.houseTime += dt;
    if (this.vigilRunning) this.vigilTime += dt;
    if (suppressed || g.threatActive || g.hiding || this.time < PACE.opening) return;

    if (this.neakTaDue > 0 && !this.active) {
      // Once the offering's panel is closed, and only while she is still before the shrine.
      this.neakTaDue = this.neakTaSeat.near ? this.neakTaDue - dt : 0;
      if (this.neakTaDue <= 0 && this.neakTaSeat.near) {
        this.neakTaDue = 0;
        this.neakTaSeat.begin();
        return;
      }
    }

    if (
      !this.active &&
      g.flags.get("ep1.puzzle.gate.open", false) &&
      !g.flags.get(NEAK_TA_SHOUTS, false) &&
      shoutDue(feet, Math.atan2(this.forward.x, this.forward.z))
    ) {
      g.flags.set(NEAK_TA_SHOUTS, true);
      this.lastSighting = this.time;
      this.lastDetail = this.time;
      this.night.hushDogs();
      this.neakTaShout.begin();
      return;
    }

    const flags = g.flags;
    const done = (id: VillageHauntId) => flags.get(hauntFlag(id), false);
    const mark = (id: VillageHauntId) => flags.set(hauntFlag(id), true);
    const busy = this.active;
    const sightingReady = !busy && this.time - this.lastSighting >= PACE.sighting;
    const detailReady = !busy && this.time - this.lastDetail >= PACE.detail;
    const indoorScareReady = !busy && this.time - this.lastIndoorScare >= PACE.indoorScare;
    const indoorDetailReady = !busy && this.time - this.lastIndoorDetail >= PACE.indoorDetail;
    const gateOpen = flags.get("ep1.puzzle.gate.open", false);

    // 4. Unseen physical outdoor chores (well water pours + wet footprints; servants' hut falling comb)
    // and Act I's second (and final) distant Preay sighting across the high covered walkway.
    // The Neak Ta's shrine comes first: the pours would hold him back.
    const shrineDone = flags.get(NEAK_TA_SHOUTS, false) || feet.z < 27;
    if (detailReady && !done("well") && gateOpen && shrineDone && wellHeardDue(feet)) {
      mark("well");
      this.lastDetail = this.time;
      this.sightings.well();
      return;
    }
    if (detailReady && !done("hut") && hutDue(feet, this.forward)) {
      mark("hut");
      this.lastDetail = this.time;
      this.sightings.hut();
      return;
    }
    if (sightingReady && !done("walkway") && walkwayDue(feet, this.forward)) {
      mark("walkway");
      this.lastSighting = this.time;
      this.sightings.walkway();
      return;
    }

    // 5. Inside the stilt house: genuine haunted jumpscares + physical poltergeist disturbances!
    //    - `houseDoorway`: corridor doorway lunge jumpscare with blackout + door slam
    //    - `housePass`: fast supernatural streak across the front hall or north corridor
    //    - `houseFlash`: close-up face-to-face lunge jumpscare after exploring upstairs
    //    - Unseen poltergeist knocks, clattering bowl, fallen shattered family photo
    if (indoorScareReady && !done("houseDoorway") && houseDoorwayDue(feet, this.forward)) {
      mark("houseDoorway");
      this.lastIndoorScare = this.time;
      this.sightings.houseDoorway(HOUSE_DOORWAY_SPOT);
      return;
    }
    if (indoorScareReady && !done("housePass") && this.houseTime >= 4) {
      const route = housePassRoute(feet, this.forward);
      if (route) {
        mark("housePass");
        this.lastIndoorScare = this.time;
        this.sightings.housePass(route);
        return;
      }
    }
    if (
      indoorScareReady &&
      !done("houseFlash") &&
      (this.houseTime >= 16 || flags.get("ep1.arrival.callComplete", false))
    ) {
      const flashSpot = houseFlashSpot(feet, this.forward);
      if (flashSpot && this.inSightAtY(flashSpot, HOUSE_FLOOR)) {
        mark("houseFlash");
        this.lastIndoorScare = this.time;
        this.sightings.houseJumpscare(flashSpot);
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

    // 3. The vigil, at the funeral.
    if (!this.vigilRunning) return;
    if (detailReady && !done("overheadSteps") && this.vigilTime > 30 && overheadStepsDue(feet)) {
      mark("overheadSteps");
      this.lastDetail = this.time;
      this.poltergeist.triggerOverheadSteps();
      return;
    }
    if (detailReady && !done("thread") && this.vigilTime > 60 && threadDue(feet, this.forward)) {
      mark("thread");
      this.lastDetail = this.time;
      this.vigilWrong.pullThread();
      return;
    }
    if (detailReady && !done("monks") && monksDue(feet, this.forward)) {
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
   * Can Sora see a woman standing at `spot`? Lines from her eyes to the woman's head,
   * chest and hips, each clear of the leaves, trunks and buildings in between.
   */
  private inSightAtY(spot: { x: number; z: number }, floorY: number): boolean {
    const scene = this.game.scene;
    const eye = this.game.camera.globalPosition;
    const blocks = (m: AbstractMesh) =>
      m.isEnabled() &&
      m.isVisible &&
      m.visibility > 0.5 &&
      m.getTotalVertices() > 0 &&
      !/preay|^col_/.test(m.name);
    let clear = 0;
    for (const h of [1.7, 1.3, 0.95]) {
      const dir = this.sightDir.set(spot.x - eye.x, floorY + h - eye.y, spot.z - eye.z);
      const length = dir.length();
      if (length < 0.45) {
        clear++;
        continue;
      }
      dir.scaleInPlace(1 / length);
      this.sightRay.origin.copyFrom(eye);
      this.sightRay.direction.copyFrom(dir);
      this.sightRay.length = length - 0.4;
      const hit = scene.pickWithRay(this.sightRay, blocks, true);
      if (!hit?.hit) clear++;
    }
    return clear >= 2;
  }

  /** The vigil is kept (after Mak Yey's call, before the footsteps upstairs). */
  private get vigilRunning(): boolean {
    const flags = this.game.flags;
    return flags.get("ep1.vigil.started", false) && !flags.get("ep1.act2.started", false);
  }

  /** The seal is broken: whoever is out is gone at once, and no one comes again. */
  layToRest(): void {
    this.over = true;
    this.neakTaSeat.cancel();
    this.neakTaSeat.giveBack();
    this.neakTaShout.cancel();
    this.sightings.cancel();
    this.jar.cancel();
    this.vigilWrong.dropShadow();
  }

  /** Dawn: nothing more tonight. */
  stop(): void {
    this.layToRest();
    this.vigilWrong.stop();
  }

  /**
   * Development review: stages a beat now, wherever Sora is, for screenshots (the
   * gallery, tests/browser/village-haunts.ts). Not part of play.
   */
  stage(
    beat:
      | "shout"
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
        this.sightings.walkway();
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
