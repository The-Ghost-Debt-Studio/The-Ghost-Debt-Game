import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Game } from "@/core/Game";
import type { VillageAudio } from "../audio/VillageAudio";
import { SEAT, SEAT_REACH, SEAT_TIMES, seatMoment } from "../data/neakTa";
import { GHOST_SHADOW_CHARCOAL, ghostDissolveCurves } from "../entities/whiteGhostLook";

/** He has left his seat, and he has been given what he was owed there and come back to it. */
const LEFT = "ep1.haunt.neakta";
const BACK = "ep1.haunt.neaktaBack";

/** Nearly solid, so that the alpha-blend pass is active from the very first dissolve frame. */
const FADING = 0.999;

interface SavedStonePbr {
  readonly material: PBRMaterial;
  readonly albedo: Color3;
  readonly env: number;
  readonly spec: number;
}

/**
 * A wrong offering at the Neak Ta's shrine, once: without dimming the lamp, spawning footprints,
 * or jolting the camera, a scary supernatural sound strikes and the stone statue dissolves
 * smoothly out of sight. The right offering, made to the empty seat, brings him back while Sora
 * is away.
 */
export class NeakTaSeat {
  private since = -1;
  private stone: AbstractMesh | null = null;
  private stonePbr: SavedStonePbr | null = null;
  private excludedFromPrePass = false;

  constructor(
    private readonly game: Game,
    private readonly audio: VillageAudio | null = null,
  ) {
    game.scene.onDisposeObservable.addOnce(() => this.syncPrePass(false));
  }

  /** The stone figure is the level's own; call once it is there. A save may find him gone. */
  bind(): void {
    this.stone = this.game.scene.getMeshByName("neakta_stone_watch");
    this.stonePbr = null;
    if (this.stone && this.stone.material instanceof PBRMaterial) {
      let mat = this.stone.material;
      // Clone only if shared with another mesh so fading never affects any other stonework.
      const shared = this.game.scene.meshes.some((m) => m !== this.stone && m.material === mat);
      if (shared) {
        mat = mat.clone("M_neakta_guardian_fade");
        this.stone.material = mat;
      }
      // Pre-configured upfront for zero-recompile silky C2 dissolve.
      mat.transparencyMode = null;
      mat.needDepthPrePass = true;
      mat.useRadianceOverAlpha = false;
      mat.useSpecularOverAlpha = false;
      this.stonePbr = {
        material: mat,
        albedo: mat.albedoColor.clone(),
        env: mat.environmentIntensity,
        spec: mat.specularIntensity,
      };
    }
    this.show(this.away);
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
    this.game.flags.set(LEFT, true);
    this.game.flags.set(BACK, false);
    this.audio?.triggerVacuum(SEAT_TIMES.end, 0.25);
    this.audio?.play("neakTaEmpty", new Vector3(SEAT.x, SEAT.y + 0.4, SEAT.z));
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
    const { there } = seatMoment(t);
    if (t < SEAT_TIMES.gone) this.fadeStone(there);
    else this.fadeStone(0);

    if (t >= SEAT_TIMES.end) this.finish();
  }

  /**
   * Smoothly dissolves the stone statue between solid (1) and vanished (0) with zero runtime
   * pipeline flips, PrePass fog exclusions, and C2 shadow-charcoal tone melt.
   */
  private fadeStone(amount: number): void {
    const stone = this.stone;
    if (!stone) return;
    const curves = ghostDissolveCurves(amount);
    if (curves.alpha <= 0.002) {
      this.syncPrePass(false);
      stone.visibility = 0;
      stone.setEnabled(false);
      return;
    }
    stone.setEnabled(true);
    const solid = curves.alpha >= 1 - 1e-4;
    this.syncPrePass(!solid);
    stone.visibility = solid ? 1 : Math.min(FADING, curves.alpha);
    const saved = this.stonePbr;
    if (!saved) return;
    const { material, albedo, env, spec } = saved;
    Color3.LerpToRef(GHOST_SHADOW_CHARCOAL, albedo, curves.tone, material.albedoColor);
    material.environmentIntensity = env * curves.tone;
    material.specularIntensity = spec * curves.tone;
  }

  private syncPrePass(fading: boolean): void {
    if (fading === this.excludedFromPrePass || !this.stonePbr) return;
    const prePass = this.game.scene.prePassRenderer;
    if (!prePass) return;
    this.excludedFromPrePass = fading;
    const excluded = prePass.excludedMaterials;
    const idx = excluded.indexOf(this.stonePbr.material);
    if (fading) {
      if (idx === -1) excluded.push(this.stonePbr.material);
    } else if (idx !== -1) {
      excluded.splice(idx, 1);
    }
  }

  private finish(): void {
    this.since = -1;
    this.show(true);
  }

  /** Broken off (a cutscene, the dawn): what has begun is simply done. */
  cancel(): void {
    if (this.active) this.finish();
  }

  /** He is on his seat again once the right offering has been left. */
  giveBack(): void {
    if (!this.away) return;
    this.game.flags.set(BACK, true);
    this.show(false);
  }

  /** Warm both solid and alpha-blended shaders behind the loading screen so the fade never hitches. */
  prepareWarm(): () => void {
    const before = this.away;
    const { scene } = this.game;
    this.fadeStone(1);
    let frame = 0;
    const flip = scene.onBeforeRenderObservable.add(() => {
      this.fadeStone(Math.floor(frame++ / 4) % 2 ? 1 : 0.5);
    });
    return () => {
      scene.onBeforeRenderObservable.remove(flip);
      this.show(before);
    };
  }

  private show(gone: boolean): void {
    this.fadeStone(gone ? 0 : 1);
  }
}
