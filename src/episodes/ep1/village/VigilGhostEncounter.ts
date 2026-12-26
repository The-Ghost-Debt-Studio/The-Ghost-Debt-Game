import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import type { Game } from "@/core/Game";
import { t } from "@/data/strings";
import type { NightLife } from "../act1/NightLife";
import type { Vigil } from "../act1/Vigil";
import type { VillageLights } from "../act1/VillageLights";
import type { SurvivalAudio } from "../audio/SurvivalAudio";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import { COFFIN } from "../data/funeral";
import { Preay } from "../entities/Preay";
import { VIGIL_RECOVER_SPOT, VigilGhostBrain, type VigilGhostState } from "./VigilGhostBrain";
import { waitStory } from "@/ui/html/StoryUi";

const after = waitStory;

/** Nearly solid so depth-prepassed alpha blend engages on frame 1 with zero pop. */
const FADING = 0.999;
const COLD_ASH = new Color3(0.24, 0.3, 0.42);
const KEY_POWER = 3.8;
const RIM_POWER = 1.65;

interface SavedGhostMat {
  readonly mesh: AbstractMesh;
  readonly material: PBRMaterial;
  readonly albedo: Color3;
  readonly env: number;
  readonly spec: number;
  readonly baseMode: number | null;
  readonly isHair: boolean;
}

/**
 * 3D stealth encounter for dying corner incense (Version B):
 *
 * When Uncle Sok's four corner incense sticks burn out naturally, the Woman in White condenses
 * beside the darkened coffin. Keeping a lit hurricane lamp draws her gaze (`turning`); dousing
 * the lamp (`F`) or breaking sight lets her fade into a translucent shadow drifting aside so
 * Sora can slip to a corner burner and strike a match. Relighting fresh incense triggers a
 * smooth, eerie recoil, backward levitating glide, and smoky PBR dissolve (`vanishing`).
 */
export class VigilGhostEncounter {
  readonly brain = new VigilGhostBrain();
  readonly preay: Preay;
  /** Optional unobstructed line-of-sight predicate injected by ActOne/VillageHorrorDirector. */
  hasSight: (point: Vector3) => boolean = () => true;

  private readonly ghostKey: PointLight;
  private readonly ghostRim: PointLight;
  private readonly savedMats: SavedGhostMat[] = [];
  private readonly caught = document.createElement("div");
  private readonly forward = new Vector3();
  private readonly headPos = new Vector3();
  private readonly toEye = new Vector3();
  private readonly sightHit = new PhysicsRaycastResult();
  private approach: StaticSound | null = null;
  private approaching = false;
  private recovering = false;
  private catchGen = 0;
  private over = false;
  private warnedTurn = false;
  private hoverLift = 0;
  private time = 0;

  constructor(
    private readonly game: Game,
    private readonly vigil: Vigil,
    private readonly lights: VillageLights,
    private readonly night: NightLife,
    private readonly villageAudio: VillageAudio | null,
    private readonly survivalAudio: SurvivalAudio | null,
    preayAsset: AssetContainer,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    const scene = game.scene;
    this.preay = new Preay(preayAsset, "vigil_incense_ghost", 1.7);
    this.preay.ground = groundAt;
    this.preay.setEnabled(false);

    // Capture baseline PBR parameters so smooth depth-prepassed dissolving restores identically.
    for (const mesh of this.preay.figure.meshes) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const mat = mesh.material;
      this.savedMats.push({
        mesh,
        material: mat,
        albedo: mat.albedoColor.clone(),
        env: mat.environmentIntensity,
        spec: mat.specularIntensity,
        baseMode: mat.transparencyMode,
        isHair: mat.name.includes("hair"),
      });
    }

    // Dedicated cold storm-blue horror lights sculpting only this apparition in the darkened tent.
    this.ghostKey = new PointLight("vigil_ghost_key", Vector3.Zero(), scene);
    this.ghostKey.diffuse.set(0.66, 0.78, 0.96);
    this.ghostKey.specular.set(0.06, 0.08, 0.12);
    this.ghostKey.range = 8.5;
    this.ghostKey.intensity = 0;
    this.ghostKey.renderPriority = 10;
    this.ghostKey.includedOnlyMeshes = [...this.preay.figure.meshes];

    this.ghostRim = new PointLight("vigil_ghost_rim", Vector3.Zero(), scene);
    this.ghostRim.diffuse.set(0.38, 0.54, 0.8);
    this.ghostRim.specular.set(0.1, 0.15, 0.22);
    this.ghostRim.range = 6.5;
    this.ghostRim.intensity = 0;
    this.ghostRim.renderPriority = 10;
    this.ghostRim.includedOnlyMeshes = [...this.preay.figure.meshes];

    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const caption = document.createElement("p");
    caption.textContent = t("caught.page.vigilGhost");
    this.caught.append(caption);
    document.body.append(this.caught);

    // Wire directly to corner incense lighting/renewal so fresh smoke immediately banishes her!
    vigil.onIncenseLightingStart = () => this.brain.noteMatchStrike();
    vigil.onIncenseRenewed = () => {
      if (this.brain.banish()) this.onStateEntered("vanishing");
    };

    scene.onDisposeObservable.addOnce(() => this.dispose());
  }

  async load(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    try {
      const buf = await audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_under"));
      if (buf) {
        this.approach = await audio.spatialSound(
          "vigil_ghost_approach",
          buf,
          "threat",
          this.brain.position,
          { loop: true, minDistance: 5.0, maxDistance: 34, rolloffFactor: 0.68, volume: 1.15 },
        );
      }
    } catch {
      this.approach = null;
    }
  }

  /** Pre-warms both opaque and alpha-blended dissolve shaders behind the loading screen. */
  prepareWarm(): () => void {
    const { scene } = this.game;
    this.preay.place(this.brain.position, 0);
    this.applyDissolve(1);
    let frame = 0;
    const flip = scene.onBeforeRenderObservable.add(() => {
      this.applyDissolve(Math.floor(frame++ / 3) % 2 ? 1 : 0.45);
    });
    return () => {
      scene.onBeforeRenderObservable.remove(flip);
      this.applyDissolve(0);
    };
  }

  get active(): boolean {
    return this.brain.active || this.recovering;
  }

  get haunting(): boolean {
    return this.brain.haunting;
  }

  get danger(): number {
    return this.brain.danger;
  }

  get chill(): number {
    return this.brain.chill;
  }

  get position(): Vector3 {
    return this.brain.position;
  }

  /** Suppresses cleanly when the seal is broken (dawn). */
  layToRest(): void {
    this.over = true;
    if (this.brain.haunting) {
      this.brain.banish();
      this.onStateEntered("vanishing");
    } else if (!this.brain.active) {
      this.reset();
    }
  }

  /** Hard reset on checkpoint rollback. */
  reset(): void {
    this.catchGen++;
    this.over = false;
    this.recovering = false;
    this.caught.hidden = true;
    this.brain.reset();
    this.stopApproach();
    this.applyDissolve(0);
    this.ghostKey.intensity = 0;
    this.ghostRim.intensity = 0;
  }

  update(dt: number, suppressed: boolean): void {
    if (this.recovering) return;
    this.time += dt;
    const g = this.game;
    const flags = g.flags;

    const shouldHaunt =
      !this.over &&
      !suppressed &&
      !g.cutscene &&
      !g.threatActive &&
      flags.get("ep1.vigil.started", false) &&
      !flags.get("ep1.ritual.coffinRefused", false) &&
      !flags.get("ep1.ritual.tokenPlaced", false) &&
      !flags.get("ep1.seal1.broken", false) &&
      !flags.get("ep1.incense.scripted", false) &&
      !this.vigil.incense.alive;

    // Summon when corner incense burns out naturally; smoothly vanish if suppressed by a major beat.
    if (shouldHaunt && !this.brain.active) {
      if (this.brain.summon()) {
        const y = this.groundAt(this.brain.position.x, this.brain.position.z);
        this.brain.position.y = y;
        const yawToCoffin = Math.atan2(
          COFFIN.x - this.brain.position.x,
          COFFIN.z - this.brain.position.z,
        );
        this.preay.place(this.brain.position, yawToCoffin);
        this.preay.perform("grieve", 0.6, true);
        this.onStateEntered("appearing");
      }
    } else if (!shouldHaunt && this.brain.haunting) {
      if (this.brain.banish()) this.onStateEntered("vanishing");
    }

    if (!this.brain.active) return;

    const prevState = this.brain.state;
    this.headPos.set(
      this.brain.position.x,
      this.groundAt(this.brain.position.x, this.brain.position.z) + 1.52,
      this.brain.position.z,
    );

    const transitioned = this.brain.update(dt, {
      feet: g.player.feet,
      speed: g.player.speed,
      lampLit: this.vigil.lamp.burning,
      crouched: g.player.stance === "crouch",
      hiding: g.hiding,
      hasSight: this.hasClearSight(this.headPos, g.camera.globalPosition),
    });

    if (transitioned) {
      this.onStateTransition(prevState, this.brain.state);
    }
    if (this.brain.state === "caught") {
      void this.handleCaught();
      return;
    }
    if (!this.brain.active) {
      this.stopApproach();
      this.applyDissolve(0);
      this.ghostKey.intensity = 0;
      this.ghostRim.intensity = 0;
      return;
    }

    // Pose Preay, keep her eyes locked onto Sora while turning/advancing/vanishing, and apply PBR dissolve.
    const eye = g.camera.globalPosition;
    const state = this.brain.state;
    const pos = this.brain.position;
    const targetLift =
      state === "vanishing" ? 0.19 : state === "advancing" ? 0.13 : state === "drifting" ? 0.06 : 0;
    this.hoverLift += (targetLift - this.hoverLift) * Math.min(1, dt * 4.5);
    const bob =
      this.hoverLift > 0.02 ? 0.022 * Math.sin(this.time * 2.1) * (this.hoverLift / 0.19) : 0;
    pos.y = this.groundAt(pos.x, pos.z) + this.hoverLift + bob;

    this.preay.setHorror({
      neckTilt: this.brain.neckTilt,
      hunch: this.brain.hunch,
      twitch: this.brain.shudder,
    });

    if (this.brain.staringAtPlayer) {
      this.preay.watch(eye);
      this.preay.face(eye);
    } else {
      this.preay.watch(null);
      this.preay.face(COFFIN);
    }

    if (state === "advancing") {
      this.preay.release();
      this.preay.follow(dt, pos, eye.subtract(pos), true);
      this.updateApproach(pos, 1.18);
    } else if (state === "vanishing") {
      this.preay.release();
      // Levitate slightly backward while keeping her face & pale eyes locked directly on Sora!
      const lookDir = eye.subtract(pos);
      this.preay.follow(dt, pos, lookDir, true);
      this.stopApproach();
    } else if (state === "drifting") {
      this.preay.perform("grieve", 1.1, true);
      this.preay.follow(dt, pos, COFFIN.subtract(pos), true);
      this.stopApproach();
    } else {
      this.preay.perform(state === "turning" ? "stand" : "grieve", 0.5, true);
      this.preay.position.copyFrom(pos);
      this.preay.standStill(dt);
      this.stopApproach();
    }

    this.applyDissolve(this.brain.presence);
    this.updateLights(eye, pos, this.brain.lightLevel);
  }

  private onStateTransition(prev: VigilGhostState, next: VigilGhostState): void {
    if (next === "idle" && prev === "vanishing") {
      if (this.vigil.incense.alive) {
        this.game.hints.show("note.vigilGhostBanished", 5);
      }
      return;
    }
    this.onStateEntered(next, prev);
  }

  private onStateEntered(state: VigilGhostState, prev?: VigilGhostState): void {
    const at = new Vector3(
      this.brain.position.x,
      this.groundAt(this.brain.position.x, this.brain.position.z) + 1.45,
      this.brain.position.z,
    );
    if (state === "appearing") {
      this.night.hushDogs();
      this.lights.flickerBurst(0.95);
      this.villageAudio?.play("woodCreak", COFFIN.add(new Vector3(0, 0.8, 0)), 1.05, 0.78);
      this.game.hints.show("note.vigilGhostArrived", 7);
    } else if (state === "turning") {
      this.lights.flickerBurst(0.55);
      this.villageAudio?.play("preayNeck", at, 1.12, 1.02);
      if (!this.warnedTurn) {
        this.warnedTurn = true;
        this.game.hints.show("hint.vigilGhostTurned", 6.5);
      }
    } else if (state === "drifting") {
      this.stopApproach();
      this.villageAudio?.play("ghostGlide", at, 0.95, 0.88);
      if (prev === "turning" || prev === "advancing") {
        this.survivalAudio?.playRelievedExhale(0.6);
      }
    } else if (state === "advancing") {
      this.villageAudio?.playScare("detected", at);
      this.game.player.jolt?.(0.35);
      this.game.hints.show("hint.vigilGhostChase", 5.5);
    } else if (state === "vanishing") {
      this.stopApproach();
      // Eerie supernatural vacuum drop + sliding glide as she melts into smoke
      this.villageAudio?.triggerVacuum(2.2, 0.28);
      this.villageAudio?.play("neakTaEmpty", at, 0.75, 1.08);
      this.villageAudio?.play("ghostGlide", at, 0.74, 0.82);
      this.lights.flickerBurst(0.6);
    }
  }

  /**
   * Silky, zero-pop PBR dissolve across the ghost's dress, face, locks, and loose hair strands:
   * - Body/dress/face use depth-prepassed alpha blend + cooling ash tint & specular suppression.
   * - Wet hair ribbons raise alphaCutOff smoothly so strands thin away organically like smoke.
   */
  private applyDissolve(amount: number): void {
    if (amount <= 0.002) {
      this.preay.setEnabled(false);
      for (const s of this.savedMats) s.mesh.visibility = 0;
      return;
    }
    this.preay.setEnabled(true);
    const solid = amount >= 0.999;
    const tone = solid ? 1 : 0.22 + 0.78 * amount;
    const specFade = solid ? 1 : amount * amount;
    for (const s of this.savedMats) {
      const { mesh, material, albedo, env, spec, baseMode, isHair } = s;
      mesh.visibility = solid ? 1 : Math.min(FADING, amount);
      if (isHair) {
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        material.alphaCutOff = solid ? 0.3 : 0.3 + (1 - amount) * 0.66;
        material.environmentIntensity = env * specFade;
        material.specularIntensity = spec * specFade;
        continue;
      }
      material.transparencyMode = solid
        ? (baseMode ?? PBRMaterial.PBRMATERIAL_OPAQUE)
        : PBRMaterial.PBRMATERIAL_ALPHABLEND;
      material.needDepthPrePass = !solid;
      material.useRadianceOverAlpha = solid;
      material.useSpecularOverAlpha = solid;
      Color3.LerpToRef(COLD_ASH, albedo, tone, material.albedoColor);
      material.environmentIntensity = env * specFade;
      material.specularIntensity = spec * specFade;
    }
  }

  private hasClearSight(from: Vector3, to: Vector3): boolean {
    if (!this.hasSight(from)) return false;
    const physics = this.game.scene.getPhysicsEngine() as PhysicsEngine | null;
    if (!physics) return true;
    physics.raycastToRef(from, to, this.sightHit);
    const player = this.game.player.collisionShape;
    return (
      !this.sightHit.hasHit ||
      this.sightHit.shape === player ||
      this.sightHit.body?.shape === player ||
      this.sightHit.hitDistance >= Vector3.Distance(from, to) - 0.45
    );
  }

  private updateLights(eye: Vector3, pos: Vector3, level: number): void {
    if (level <= 0.005) {
      this.ghostKey.intensity = 0;
      this.ghostRim.intensity = 0;
      return;
    }
    const pulse = 0.92 + 0.08 * Math.sin(this.time * 6.4);
    this.toEye.set(eye.x - pos.x, 0, eye.z - pos.z);
    if (this.toEye.lengthSquared() < 1e-4) this.toEye.set(0, 0, 1);
    else this.toEye.normalize();
    this.ghostKey.position.set(
      pos.x + this.toEye.x * 1.45,
      pos.y + 1.58,
      pos.z + this.toEye.z * 1.45,
    );
    this.ghostRim.position.set(
      pos.x - this.toEye.x * 1.25,
      pos.y + 1.9,
      pos.z - this.toEye.z * 1.25,
    );
    this.ghostKey.intensity = KEY_POWER * level * pulse;
    this.ghostRim.intensity = RIM_POWER * level * pulse;
  }

  private updateApproach(feet: Vector3, volume: number): void {
    const sound = this.approach;
    if (!sound) return;
    sound.spatial.position = new Vector3(feet.x, feet.y + 1.35, feet.z);
    sound.spatial.update?.();
    sound.volume = volume;
    if (!this.approaching) {
      sound.play();
      this.approaching = true;
    }
  }

  private stopApproach(): void {
    if (this.approaching && this.approach) this.approach.stop();
    this.approaching = false;
  }

  private async handleCaught(): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    const gen = ++this.catchGen;
    const g = this.game;
    this.stopApproach();
    g.bus.emit("player:caught", { by: "vigil_ghost" });
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.stopInspecting();
    g.satchel.close();
    g.hints.hide();
    if (this.vigil.lamp.burning) this.vigil.lamp.putOut();

    // Mark vigil neglected (costs the Respect pip) without erasing the player's puzzle progress!
    g.flags.set("ep1.incense.neglected", true);

    const eye = g.camera.globalPosition;
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    const flatFwd = new Vector3(this.forward.x, 0, this.forward.z);
    if (flatFwd.lengthSquared() < 1e-4) flatFwd.set(0, 0, 1);
    else flatFwd.normalize();

    const lungePos = new Vector3(
      eye.x + flatFwd.x * 0.72,
      this.groundAt(eye.x + flatFwd.x * 0.72, eye.z + flatFwd.z * 0.72),
      eye.z + flatFwd.z * 0.72,
    );
    this.preay.place(lungePos, Math.atan2(-flatFwd.x, -flatFwd.z));
    this.preay.setHorror({ neckTilt: 0.44, hunch: 0.25, twitch: 1.0 });
    this.preay.watch(eye);
    this.preay.standStill(0);
    this.applyDissolve(1);
    this.updateLights(eye, lungePos, 1.45);
    g.player.jolt?.(1.05);

    try {
      await after(0.75);
      if (gen !== this.catchGen) return;
      await g.fade.to(1, 0.08);
      if (gen !== this.catchGen) return;
      this.applyDissolve(0);
      this.ghostKey.intensity = 0;
      this.ghostRim.intensity = 0;
      await after(0.45);
      if (gen !== this.catchGen) return;
      this.caught.hidden = false;
      await after(1.35);
      if (gen !== this.catchGen) return;

      const recoverPos = new Vector3(
        VIGIL_RECOVER_SPOT.x,
        this.groundAt(VIGIL_RECOVER_SPOT.x, VIGIL_RECOVER_SPOT.z),
        VIGIL_RECOVER_SPOT.z,
      );
      g.player.teleport(recoverPos, Math.PI);
      g.player.pitch = 0;
      g.player.stabilizeCamera?.();
      g.player.resetStamina?.();
      this.brain.afterCatch();
      this.brain.position.y = this.groundAt(this.brain.position.x, this.brain.position.z);
      this.preay.place(this.brain.position, 0);
      this.caught.hidden = true;
      await g.fade.to(0, 0.65);
    } finally {
      if (gen === this.catchGen) {
        g.input.clear();
        g.player.stabilizeCamera?.();
        g.cutscene = false;
        g.gated.holdStill = false;
        g.gated.holdLook = false;
        this.recovering = false;
      }
    }
    if (gen === this.catchGen) g.hints.show("note.vigilGhostRecover", 7);
  }

  dispose(): void {
    this.stopApproach();
    this.caught.remove();
    this.ghostKey.dispose();
    this.ghostRim.dispose();
    this.preay.dispose();
  }
}
