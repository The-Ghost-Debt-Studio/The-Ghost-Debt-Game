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
  FIELD_SPOTS,
  HOUSE_DOORWAY_SPOT,
  HOUSE_FLOOR,
  MISTAKE,
  PACE,
  POWER,
  clothDue,
  fieldSpots,
  hauntFlag,
  houseDoorwayDue,
  housePassRoute,
  hutDue,
  monksDue,
  onTrack,
  threadDue,
  walkwayDue,
  wellHeardDue,
  type VillageHauntId,
} from "../data/villageHaunts";
import { PreaySightings } from "./PreaySightings";
import { RoadLife } from "./RoadLife";
import { VigilWrongness } from "./VigilWrongness";

/** The puzzle choices the village answers (VillagePuzzles' callbacks). */
export type VillageMistake = "ward" | "cord" | "clock";

/**
 * The village's haunting (Episode 1, Acts I-III), rebuilt on Nov 29, 2026 as one long
 * night that slowly goes wrong, after the user found the old ten rush-and-blackout scares
 * "like a cartoon": the same recipe each time (a hush, the ghost up close, a neck crack, a
 * rush, the lamp cut, a hit, a gasp, a jolt), every 24 seconds, the ghost spawned wherever
 * Sora looked. Now:
 * 1. the road: the shops' keepers close up ahead of her, never seen (RoadLife);
 * 2. out in the paddies: one far sighting in a lightning flash, and the dogs fall silent;
 * 3. the vigil: the thread, the monks' cup and cushion, her shadow on the cloth, the
 *    loudspeakers losing their power (VigilWrongness);
 * 4. her chores: water poured at the well, her hair combed at the hut's ladder, a lamp
 *    carried across the walkway (PreaySightings);
 * 5. Act II's routine is the walker's own (HallwayWalker); 6. Act III's one jump scare is
 *    the face in the jar (JarFace).
 * Long quiet between events (data/villageHaunts PACE); nothing resets; no screen jolts,
 * stingers, gasps or clock glitches.
 */
export class VillageHorrorDirector {
  readonly road: RoadLife;
  readonly sightings: PreaySightings;
  readonly vigilWrong: VigilWrongness;
  readonly jar: JarFace;
  private time = 0;
  private lastSighting = -Infinity;
  private lastDetail = -Infinity;
  private vigilTime = 0;
  private nextLook = 0;
  private readonly forward = new Vector3();
  private readonly sightDir = new Vector3();
  private readonly sightRay = new Ray(Vector3.Zero(), Vector3.Forward(), 1);
  private readonly groundAt: (x: number, z: number) => number;

  constructor(
    private readonly game: Game,
    lights: VillageLights,
    villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    groundAt: (x: number, z: number) => number,
    private readonly night: NightLife,
    private readonly vigil: Vigil,
    _voice: VillageVoice | null = null,
  ) {
    void _voice;
    this.groundAt = groundAt;
    this.road = new RoadLife(game);
    this.sightings = new PreaySightings(game, lights, villageAudio, preayAsset, groundAt);
    this.sightings.onSeenInField = () => this.night.hushDogs();
    this.vigilWrong = new VigilWrongness(game, lights);
    this.jar = new JarFace(game);
    if (game.flags.get(hauntFlag("field"), false)) night.hushDogs();
    if (import.meta.env.DEV) (window as unknown as { haunts: VillageHorrorDirector }).haunts = this;
  }

  async load(): Promise<void> {
    await Promise.all([
      this.road.load(),
      this.sightings.load(),
      this.vigilWrong.load(),
      this.jar.load(),
    ]);
  }

  /** Enables dormant apparition and jar-face meshes during scene warmup so first scares never hitch. */
  prepareWarm(): () => void {
    const restoreSightings = this.sightings.prepareWarm();
    const restoreJar = this.jar.prepareWarm();
    return () => {
      restoreSightings();
      restoreJar();
    };
  }

  /** True while a sighting or the jar's face is playing (the Krasue keeps away). */
  get active(): boolean {
    return this.sightings.active || this.jar.active || this.vigilWrong.shadowShowing;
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
   * good, and her next sighting comes nearer.
   */
  mistake(kind: VillageMistake): void {
    const flags = this.game.flags;
    flags.increment("ep1.haunt.mistakes");
    flags.set(`ep1.haunt.mistake.${kind}`, true);
    this.night.hushDogs();
    if (this.vigilRunning) this.vigil.snuffCorner();
  }

  update(dt: number, suppressed: boolean): void {
    const g = this.game;
    this.time += dt;
    const feet = g.player.feet;
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    this.road.update(dt);
    this.vigilWrong.update(dt, feet);
    this.jar.update(dt);
    if (g.cutscene) {
      if (this.sightings.active) this.sightings.cancel();
      return;
    }
    this.sightings.update(dt);
    if (this.vigilRunning) this.vigilTime += dt;
    if (suppressed || g.threatActive || g.hiding || this.time < PACE.opening) return;

    const flags = g.flags;
    const done = (id: VillageHauntId) => flags.get(hauntFlag(id), false);
    const mark = (id: VillageHauntId) => flags.set(hauntFlag(id), true);
    const busy = this.active;
    const sightingReady = !busy && this.time - this.lastSighting >= PACE.sighting;
    const detailReady = !busy && this.time - this.lastDetail >= PACE.detail;
    const gateOpen = flags.get("ep1.puzzle.gate.open", false);
    const nearer = Math.min(MISTAKE.most, flags.get("ep1.haunt.mistakes", 0) * MISTAKE.nearer);

    // 2. Out in the paddies, beside the track.
    if (
      sightingReady &&
      !done("field") &&
      gateOpen &&
      onTrack(feet) &&
      this.time >= this.nextLook
    ) {
      // Twice a second at most: a place in the rice she can be seen in, past the groves.
      this.nextLook = this.time + 0.5;
      const spot = fieldSpots(feet, this.forward, nearer).find((s) => this.inSight(s));
      if (spot) {
        mark("field");
        this.lastSighting = this.time;
        this.sightings.field(spot);
        return;
      }
    }
    // 4. Water poured at the well, heard from the track.
    if (sightingReady && !done("well") && gateOpen && wellHeardDue(feet)) {
      mark("well");
      this.lastSighting = this.time;
      this.sightings.well();
      return;
    }
    if (sightingReady && !done("hut") && hutDue(feet, this.forward)) {
      mark("hut");
      this.lastSighting = this.time;
      this.sightings.hut();
      return;
    }
    if (sightingReady && !done("walkway") && walkwayDue(feet, this.forward)) {
      mark("walkway");
      this.lastSighting = this.time;
      this.sightings.walkway();
      return;
    }

    // 5. Inside the stilt house: fast supernatural float right past Sora down the corridor,
    // plus a Studio-style frozen apparition in the far doorway.
    if (sightingReady && !done("housePass")) {
      const route = housePassRoute(feet, this.forward);
      if (route) {
        mark("housePass");
        this.lastSighting = this.time;
        this.sightings.housePass(route);
        return;
      }
    }
    if (sightingReady && !done("houseDoorway") && houseDoorwayDue(feet, this.forward)) {
      mark("houseDoorway");
      this.lastSighting = this.time;
      this.sightings.houseDoorway(HOUSE_DOORWAY_SPOT);
      return;
    }

    // 3. The vigil, at the funeral.
    if (!this.vigilRunning) return;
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
  private inSight(spot: { x: number; z: number }): boolean {
    const scene = this.game.scene;
    const eye = this.game.camera.globalPosition;
    const ground = this.groundAt(spot.x, spot.z);
    const blocks = (m: AbstractMesh) =>
      m.isEnabled() &&
      m.isVisible &&
      m.visibility > 0.5 &&
      m.getTotalVertices() > 0 &&
      !/preay|^col_/.test(m.name);
    let clear = 0;
    for (const h of [1.7, 1.3, 0.95]) {
      const dir = this.sightDir.set(spot.x - eye.x, ground + h - eye.y, spot.z - eye.z);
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

  /** Dawn: nothing more tonight. */
  stop(): void {
    this.sightings.cancel();
    this.vigilWrong.stop();
  }

  /**
   * Development review: stages a beat now, wherever Sora is, for screenshots (the
   * gallery, tests/browser/village-haunts.ts). Not part of play.
   */
  stage(
    beat:
      | "field"
      | "well"
      | "hut"
      | "walkway"
      | "housePass"
      | "houseDoorway"
      | "thread"
      | "monks"
      | "cloth"
      | "power",
  ): void {
    switch (beat) {
      case "field":
        this.sightings.field(FIELD_SPOTS[0]);
        break;
      case "well":
        this.sightings.well();
        break;
      case "hut":
        this.sightings.hut();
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
