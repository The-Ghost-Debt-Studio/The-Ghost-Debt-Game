import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  PRINT,
  SEAT,
  SEAT_REACH,
  SEAT_TIMES,
  SEAT_TURN,
  STOPS,
  footprints,
  seatMoment,
  seatTurned,
  seesSeat,
  stepAt,
  stepShiver,
  wrap,
} from "../data/neakTa";
import { mudPrintMaterial, wetPatch } from "./wetMarks";

/** He has left his seat, and he has been given what he was owed there and come back to it. */
const LEFT = "ep1.haunt.neakta";
const BACK = "ep1.haunt.neaktaBack";

/** Seconds a wet print, and the wet he leaves on his seat, take to come up out of the brick. */
const SOAK = 0.55;
/** Nearly solid, so that he is already drawn as he will be when he fades (NeakTa.fade). */
const FADING = 0.999;

/**
 * A wrong offering at the Neak Ta's shrine, once. Her flame sinks and the stone figure turns on its
 * seat to look at her; in the dark he gets down, walks by her and stops. When the flame comes back
 * and she looks, his seat is empty; then he walks on, and the prints lead off into the village
 * (data/neakTa.ts). He himself is never seen. The right offering, made to the empty seat, brings
 * him back to it while she is away.
 */
export class NeakTaSeat {
  private since = -1;
  private dragged = false;
  private breathed = false;
  private steps = 0;
  /** When each print was made, and when the last step fell (s). */
  private readonly made: number[] = [];
  private stepped = -9;
  /** When she saw that the seat was empty, or -1. */
  private struck = -1;
  private reacted = false;
  /** When he walks on, once that is settled, or -1. */
  private walksOn = -1;
  private stone: AbstractMesh | null = null;
  /** How he sits, and how far he has to turn to face her (rad). */
  private readonly sits = new Quaternion();
  private toHer = 0;
  private readonly turned = new Quaternion();
  private readonly forward = new Vector3();
  private readonly root: TransformNode;
  private readonly wet: Mesh;
  private readonly prints: Mesh[] = [];

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    groundAt: (x: number, z: number) => number,
    private readonly audio: VillageAudio | null = null,
    private readonly voice: VillageVoice | null = null,
  ) {
    const scene = game.scene;
    this.root = new TransformNode("neak_ta_left_seat", scene);
    const skin = mudPrintMaterial(scene, "M_neak_ta_footprint");
    for (const [i, at] of footprints().entries()) {
      const print = CreateGround(
        `neak_ta_footprint_${i}`,
        { width: PRINT.width, height: PRINT.length },
        scene,
      );
      const y = at.inside ? PRINT.floor : groundAt(at.x, at.z) + 0.014;
      print.position.set(at.x, y, at.z);
      print.rotation.y = at.heading;
      print.scaling.x = at.left ? 1 : -1;
      print.material = skin;
      this.prints.push(print);
    }
    const damp = new PBRMaterial("M_neak_ta_wet_seat", scene);
    // Stone that has drunk water: darker and a little smoother, its own grain still showing.
    damp.albedoColor = new Color3(0.06, 0.047, 0.036);
    damp.metallic = 0;
    damp.roughness = 0.3;
    damp.environmentIntensity = 0.6;
    damp.useRadianceOverAlpha = false;
    damp.useSpecularOverAlpha = false;
    if (typeof document !== "undefined") damp.opacityTexture = wetPatch(scene);
    damp.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    damp.alpha = 0.42;
    damp.maxSimultaneousLights = 8;
    this.wet = CreateGround("neak_ta_wet_seat", { width: 0.42, height: 0.72 }, scene);
    this.wet.position.set(SEAT.x, SEAT.y, SEAT.z);
    this.wet.material = damp;
    for (const mark of [...this.prints, this.wet]) {
      mark.parent = this.root;
      mark.isPickable = false;
    }
    this.show(false);
  }

  /** The stone figure is the level's own; call once it is there. A save may find him gone. */
  bind(): void {
    this.stone = this.game.scene.getMeshByName("neakta_stone_watch");
    if (this.stone) {
      const { rotationQuaternion: now, rotation } = this.stone;
      this.sits.copyFrom(now ?? Quaternion.FromEulerVector(rotation));
    }
    if (this.away) this.show(true);
  }

  get active(): boolean {
    return this.since >= 0;
  }

  /** She has offered wrongly before: it happens once. */
  get spent(): boolean {
    return this.game.flags.get(LEFT, false);
  }

  private get away(): boolean {
    return this.spent && !this.game.flags.get(BACK, false);
  }

  /** Is she near enough to the shrine for it to be hers? */
  get near(): boolean {
    return this.distance < SEAT_REACH.near;
  }

  private get distance(): number {
    const feet = this.game.player.feet;
    return Math.hypot(feet.x - SEAT.x, feet.z - SEAT.z);
  }

  begin(): void {
    this.show(false);
    this.since = 0;
    this.dragged = false;
    this.steps = 0;
    this.made.length = 0;
    this.stepped = -9;
    this.struck = -1;
    this.reacted = false;
    this.walksOn = -1;
    const feet = this.game.player.feet;
    // He sits facing down the shrine, -X. Never further round than his seat has room for.
    const round = wrap(Math.atan2(feet.x - SEAT.x, feet.z - SEAT.z) + Math.PI / 2);
    this.toHer = Math.max(-SEAT_TURN, Math.min(SEAT_TURN, round));
    this.game.flags.set(LEFT, true);
    this.game.flags.set(BACK, false);
    this.breathed = false;
    // No lightning into his dark, and no thunder over his silence.
    this.lights.storm.hold = 0;
    this.audio?.triggerVacuum(SEAT_TIMES.anyway + 1, 0.05);
    this.audio?.play("neakTaWatch", new Vector3(SEAT.x, SEAT.y, SEAT.z));
  }

  update(dt: number): void {
    if (this.since < 0) {
      if (
        this.away &&
        this.game.flags.get("ep1.puzzle.ward.neakta", false) &&
        this.distance > SEAT_REACH.away
      )
        this.giveBack();
      return;
    }
    this.since += dt;
    const t = this.since;
    const at = SEAT_TIMES;
    const { wick, there } = seatMoment(t);
    this.lights.wick = wick * (1 - 0.3 * stepShiver(t - this.stepped));

    if (!this.dragged && t >= at.turn) {
      this.dragged = true;
      this.audio?.play("neakTaStone", new Vector3(SEAT.x, SEAT.y + 0.3, SEAT.z));
    }
    if (t < at.gone) {
      this.turnStone(this.toHer * seatTurned(t));
      if (this.stone && t >= at.sinks) this.stone.visibility = Math.min(FADING, there);
    } else this.stone?.setEnabled(false);

    if (!this.breathed && t >= at.breath) {
      this.breathed = true;
      const { x, z } = this.prints[STOPS - 1].position;
      this.audio?.play("neakTaBreath", new Vector3(x, this.game.player.feet.y + 2, z));
    }

    // The blow is hers: it waits until she looks at where he was.
    if (this.struck < 0 && t >= at.relight + 0.35 && this.near) {
      this.game.camera.getDirectionToRef(Vector3.Forward(), this.forward);
      if (seesSeat(this.game.player.feet, Math.atan2(this.forward.x, this.forward.z))) {
        this.struck = t;
        this.audio?.play("neakTaEmpty", new Vector3(SEAT.x, SEAT.y + 0.4, SEAT.z));
        this.game.player.jolt(0.45);
      }
    }
    if (!this.reacted && this.struck >= 0 && t >= this.struck + 0.55) {
      this.reacted = true;
      void this.voice?.say("E1-V08-SEAT-EMPTY");
    }
    if (this.walksOn < 0 && this.struck >= 0) this.walksOn = t + at.on;
    else if (this.walksOn < 0 && t >= at.anyway) this.walksOn = t;
    const next = this.steps < STOPS || this.walksOn >= 0 ? stepAt(this.steps, this.walksOn) : t + 1;
    if (this.steps < this.prints.length && t >= next) this.step(t);

    this.soak(this.wet, t - at.gone);
    for (const [i, made] of this.made.entries()) this.soak(this.prints[i], t - made);
    if (t >= at.end || (this.steps === this.prints.length && t >= this.stepped + SOAK))
      this.finish();
  }

  /** His next foot comes down: the ground gives under her, and it is wet where he stood. */
  private step(t: number): void {
    const print = this.prints[this.steps++];
    this.made.push(t);
    this.stepped = t;
    this.audio?.play("neakTaStep", print.position);
    const feet = this.game.player.feet;
    const far = Math.hypot(print.position.x - feet.x, print.position.z - feet.z);
    if (far < 4) this.game.player.jolt(0.34 * (1 - far / 5));
  }

  private soak(mark: Mesh, since: number): void {
    if (since < 0) return;
    const k = Math.min(1, since / SOAK);
    mark.setEnabled(true);
    mark.visibility = k * k * (3 - 2 * k);
  }

  private turnStone(by: number): void {
    const stone = this.stone;
    if (!stone) return;
    const frozen = stone.isWorldMatrixFrozen;
    if (frozen) stone.unfreezeWorldMatrix();
    // The level is mirrored (its root), so the same turn goes the other way round in it.
    const parent = stone.parent?.getWorldMatrix();
    const mirrored = parent ? parent.determinant() < 0 : false;
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, mirrored ? -by : by, this.turned);
    stone.rotationQuaternion = this.turned.multiply(this.sits);
    stone.computeWorldMatrix(true);
    if (frozen) stone.freezeWorldMatrix();
  }

  private finish(): void {
    this.since = -1;
    this.lights.wick = 1;
    this.lights.storm.hold = null;
    this.show(true);
  }

  /** Broken off (a cutscene, the dawn): what has begun is simply done. */
  cancel(): void {
    if (this.active) this.finish();
  }

  /** He is on his seat again, and the prints have dried. */
  giveBack(): void {
    if (!this.away) return;
    this.game.flags.set(BACK, true);
    this.show(false);
  }

  /** Every mark drawn once behind the loading screen, so that none is first drawn in play. */
  prepareWarm(): () => void {
    const before = this.away;
    this.show(true);
    // Solid and half gone, the stone is two shaders: the second must not first be made in play.
    const { scene } = this.game;
    this.stone?.setEnabled(true);
    let frame = 0;
    const flip = scene.onBeforeRenderObservable.add(() => {
      if (this.stone) this.stone.visibility = Math.floor(frame++ / 4) % 2 ? 1 : 0.5;
    });
    return () => {
      scene.onBeforeRenderObservable.remove(flip);
      this.show(before);
    };
  }

  private show(gone: boolean): void {
    this.turnStone(0);
    if (this.stone) this.stone.visibility = 1;
    this.stone?.setEnabled(!gone);
    for (const mark of [this.wet, ...this.prints]) {
      mark.visibility = 1;
      mark.setEnabled(gone);
    }
  }
}
