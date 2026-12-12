import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { PRINT, SEAT, SEAT_REACH, SEAT_TIMES, footprints, seatWick } from "../data/neakTa";
import { mudPrintMaterial, wetPatch } from "./wetMarks";

/** He has left his seat, and he has been given what he was owed there and come back to it. */
const LEFT = "ep1.haunt.neakta";
const BACK = "ep1.haunt.neaktaBack";

/**
 * A wrong offering at the Neak Ta's shrine, once: her flame sinks, stone drags on stone, and heavy
 * wet feet go by her in the dark. When the flame comes back his seat is empty and the prints lead
 * off into the village (data/neakTa.ts). He himself is never seen. The right offering, made to the
 * empty seat, brings him back to it while she is away.
 */
export class NeakTaSeat {
  private since = -1;
  private dragged = false;
  private steps = 0;
  private stone: AbstractMesh | null = null;
  private readonly root: TransformNode;
  private readonly wet: Mesh;
  private readonly prints: Mesh[] = [];

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    groundAt: (x: number, z: number) => number,
    private readonly audio: VillageAudio | null = null,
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
    damp.albedoColor = new Color3(0.03, 0.026, 0.022);
    damp.metallic = 0;
    damp.roughness = 0.12;
    damp.environmentIntensity = 1.6;
    if (typeof document !== "undefined") damp.opacityTexture = wetPatch(scene);
    damp.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    damp.alpha = 0.6;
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
    this.game.flags.set(LEFT, true);
    this.game.flags.set(BACK, false);
    this.audio?.triggerVacuum(SEAT_TIMES.end, 0.12);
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
    this.lights.wick = seatWick(t);
    if (!this.dragged && t >= SEAT_TIMES.stone) {
      this.dragged = true;
      this.audio?.play("neakTaStone", new Vector3(SEAT.x, SEAT.y + 0.3, SEAT.z));
    }
    if (t >= SEAT_TIMES.empty) this.leave();
    while (
      this.steps < this.prints.length &&
      t >= SEAT_TIMES.step + this.steps * SEAT_TIMES.every
    ) {
      const print = this.prints[this.steps++];
      print.setEnabled(true);
      this.audio?.play("neakTaStep", print.position);
    }
    if (t >= SEAT_TIMES.end) this.lights.wick = 1;
    if (this.steps === this.prints.length && t >= SEAT_TIMES.end) this.since = -1;
  }

  /** Broken off (a cutscene, the dawn): what has begun is simply done. */
  cancel(): void {
    if (!this.active) return;
    this.since = -1;
    this.lights.wick = 1;
    this.show(true);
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
    return () => this.show(before);
  }

  private leave(): void {
    this.stone?.setEnabled(false);
    this.wet.setEnabled(true);
  }

  private show(gone: boolean): void {
    this.stone?.setEnabled(!gone);
    this.wet.setEnabled(gone);
    for (const print of this.prints) print.setEnabled(gone);
  }
}
