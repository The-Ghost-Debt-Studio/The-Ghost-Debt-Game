import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import type { DreadScore } from "@/audio/DreadScore";
import type { StudioLine } from "../data/prologue";
import {
  BEDROOM_WAKE_FEET,
  BEDROOM_WAKE_PITCH,
  BEDROOM_WAKE_YAW,
  DREAM_CAMERA_POSES,
  STUDIO_DREAM_FLAG,
  clamp01,
  sampleDreamCamera,
  sampleDreamMotherPos,
  smootherstep,
  type DreamCameraPose,
} from "../data/studioDream";
import type { StudioLights } from "./Studio";
import type { StudioScares } from "./StudioScares";
import "./studioDream.css";

export interface StudioDreamDeps {
  readonly game: Game;
  readonly lights: StudioLights;
  readonly scares: StudioScares;
  readonly score: () => DreadScore;
  readonly say: (line: StudioLine, interrupt?: boolean) => Promise<void>;
  readonly waitForDialogueReady: () => Promise<void>;
  readonly playBreath: () => void;
  readonly lines: {
    readonly dream1: StudioLine;
    readonly dream2: StudioLine;
    readonly dream3: StudioLine;
  };
}

/**
 * Pure backlit shadow silhouette of Sora's mother Kanha in the opening dream:
 * traditional 1920s Cambodian swept-hair silhouette & draped sbai/sampot posture
 * (never reusing Chanthou's white-dress ghost rig), framed softly against warm
 * candlelit dream glow so she reads as a tender remembered shadow.
 */
class KanhaDreamShadow {
  readonly root: TransformNode;
  private readonly figureNode: TransformNode;
  private readonly shadowMesh: Mesh;
  private readonly haloMesh: Mesh;
  private readonly shadowMat: PBRMaterial;
  private readonly haloMat: PBRMaterial;
  private readonly shadowTex: DynamicTexture;
  private readonly haloTex: DynamicTexture;
  private disposed = false;

  constructor(scene: Scene) {
    this.root = new TransformNode("studio_dream_kanha_shadow", scene);
    this.figureNode = new TransformNode("studio_dream_kanha_posture", scene);
    this.figureNode.parent = this.root;

    this.haloTex = this.paintHaloTexture(scene);
    this.haloMat = new PBRMaterial("M_studio_dream_kanha_halo", scene);
    this.haloMat.unlit = true;
    this.haloMat.albedoColor = Color3.Black();
    this.haloMat.emissiveTexture = this.haloTex;
    this.haloMat.opacityTexture = this.haloTex;
    this.haloMat.emissiveColor = new Color3(0.96, 0.72, 0.44);
    this.haloMat.alpha = 0;
    this.haloMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.haloMat.alphaMode = Constants.ALPHA_ADD;
    this.haloMat.disableDepthWrite = true;
    this.haloMat.backFaceCulling = false;

    this.haloMesh = CreatePlane("studio_dream_kanha_halo", { width: 2.9, height: 2.65 }, scene);
    this.haloMesh.parent = this.root;
    this.haloMesh.position.set(0, 1.18, -0.22);
    this.haloMesh.material = this.haloMat;
    this.haloMesh.alphaIndex = 14;
    this.haloMesh.isPickable = false;
    this.haloMesh.receiveShadows = false;

    this.shadowTex = this.paintShadowTexture(scene);
    this.shadowMat = new PBRMaterial("M_studio_dream_kanha_shadow", scene);
    this.shadowMat.unlit = true;
    this.shadowMat.albedoColor = new Color3(0.01, 0.008, 0.012);
    this.shadowMat.emissiveColor = Color3.Black();
    this.shadowMat.opacityTexture = this.shadowTex;
    this.shadowMat.alpha = 0;
    this.shadowMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.shadowMat.alphaMode = Constants.ALPHA_COMBINE;
    this.shadowMat.disableDepthWrite = true;
    this.shadowMat.backFaceCulling = false;

    this.shadowMesh = CreatePlane("studio_dream_kanha_body", { width: 1.14, height: 1.7 }, scene);
    this.shadowMesh.parent = this.figureNode;
    this.shadowMesh.position.set(0, 0.85, 0);
    this.shadowMesh.material = this.shadowMat;
    this.shadowMesh.alphaIndex = 18;
    this.shadowMesh.isPickable = false;
    this.shadowMesh.receiveShadows = false;

    this.hide();
  }

  /** Updates shadow placement, facing toward `eye`, calm breathing, and opacity (`0..1`). */
  update(at: Vector3, eye: Vector3, presence: number, time: number, reducedMotion: boolean): void {
    if (this.disposed) return;
    const p = clamp01(presence);
    if (p <= 0.003) {
      this.hide();
      return;
    }
    this.root.setEnabled(true);
    this.shadowMesh.isVisible = true;
    this.haloMesh.isVisible = true;
    this.root.position.copyFrom(at);
    // Face cleanly toward Sora's pillow eye along the horizontal plane (plane front is -Z).
    const yaw = Math.atan2(eye.x - at.x, eye.z - at.z) + Math.PI;
    this.root.rotationQuaternion = null;
    this.root.rotation.set(0, yaw, 0);

    const breathe = reducedMotion ? 0 : Math.sin(time * 1.15);
    const sway = reducedMotion ? 0 : Math.sin(time * 0.62 + 0.4);
    this.figureNode.scaling.set(1, 1 + breathe * 0.007, 1);
    this.figureNode.rotation.set(0, 0, sway * 0.012);

    const soft = smootherstep(p);
    this.shadowMat.alpha = 0.9 * soft;
    this.haloMat.alpha = (0.44 + 0.04 * breathe) * soft;
  }

  hide(): void {
    if (this.disposed) return;
    this.shadowMat.alpha = 0;
    this.haloMat.alpha = 0;
    this.shadowMesh.isVisible = false;
    this.haloMesh.isVisible = false;
    this.root.setEnabled(false);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.shadowMesh.dispose();
    this.haloMesh.dispose();
    this.shadowMat.dispose();
    this.haloMat.dispose();
    this.shadowTex.dispose();
    this.haloTex.dispose();
    this.figureNode.dispose();
    this.root.dispose();
  }

  /** Paints a soft, tall candlelit glow that blends naturally with the slatted bedroom door light. */
  private paintHaloTexture(scene: Scene): DynamicTexture {
    const tex = new DynamicTexture("T_studio_dream_kanha_halo", { width: 256, height: 256 }, scene);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 256, 256);
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(0.82, 1.15);
    const g = ctx.createRadialGradient(0, -10, 6, 0, 0, 112);
    g.addColorStop(0, "rgba(242, 186, 118, 0.58)");
    g.addColorStop(0.36, "rgba(210, 142, 74, 0.30)");
    g.addColorStop(0.7, "rgba(148, 88, 40, 0.10)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(-160, -140, 320, 280);
    ctx.restore();
    tex.update();
    return tex;
  }

  /**
   * Paints a realistic, softly feathered pure-shadow silhouette of a 1920s Cambodian mother:
   * delicate feminine proportions, neat classic Khmer hair with a low bun at the nape,
   * natural trapezius-to-shoulder slope, clear waist/arm separation so she reads immediately
   * as a slender woman, subtle sbai shoulder drape, and long sampot fading into floor shadow.
   */
  private paintShadowTexture(scene: Scene): DynamicTexture {
    const w = 512;
    const h = 1024;
    const tex = new DynamicTexture("T_studio_dream_kanha_shadow", { width: w, height: h }, scene);
    tex.hasAlpha = true;
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, w, h);

    const traceKanhaSilhouette = () => {
      // 1. Head & classic 1920s Cambodian hair with neat low chignon bun (matching Kanha's photo)
      ctx.save();
      ctx.translate(256, 168);
      ctx.rotate(0.06);
      // Graceful oval face & neatly brushed hair crown
      ctx.beginPath();
      ctx.moveTo(-40, -14);
      ctx.bezierCurveTo(-46, -46, -34, -74, 0, -76);
      ctx.bezierCurveTo(34, -74, 46, -46, 40, -14);
      ctx.bezierCurveTo(38, 12, 30, 34, 18, 47);
      ctx.bezierCurveTo(8, 56, -8, 56, -18, 47);
      ctx.bezierCurveTo(-30, 34, -38, 12, -40, -14);
      ctx.closePath();
      ctx.fill();
      // Distinct low traditional Cambodian hair bun tucked behind the left nape
      ctx.beginPath();
      ctx.ellipse(-36, 18, 18, 16, 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Natural neck & soft trapezius slope into slender shoulders
      ctx.beginPath();
      ctx.moveTo(239, 210);
      ctx.bezierCurveTo(239, 232, 232, 248, 206, 260);
      ctx.lineTo(306, 260);
      ctx.bezierCurveTo(280, 248, 273, 232, 273, 210);
      ctx.closePath();
      ctx.fill();

      // 3. Slender female torso, fitted blouse, waist & long wrapped sampot skirt
      ctx.beginPath();
      ctx.moveTo(206, 260);
      // Left shoulder sloping gently
      ctx.bezierCurveTo(188, 266, 174, 278, 169, 298);
      // Inner blouse side tapering gracefully to feminine waist
      ctx.bezierCurveTo(176, 340, 190, 392, 198, 442);
      // Gentle feminine hip flare into long Khmer sampot
      ctx.bezierCurveTo(178, 488, 172, 548, 176, 636);
      ctx.bezierCurveTo(180, 742, 186, 868, 190, 1004);
      ctx.lineTo(324, 1004);
      ctx.bezierCurveTo(328, 868, 334, 742, 336, 636);
      ctx.bezierCurveTo(338, 548, 332, 488, 314, 442);
      ctx.bezierCurveTo(322, 392, 334, 340, 342, 298);
      ctx.bezierCurveTo(338, 278, 324, 266, 306, 260);
      ctx.closePath();
      ctx.fill();

      // 4. Slender left arm hanging relaxed with subtle daylight gap at waist + trailing sbai cloth
      ctx.beginPath();
      ctx.moveTo(178, 276);
      ctx.bezierCurveTo(156, 298, 146, 356, 146, 420);
      ctx.bezierCurveTo(146, 466, 152, 514, 162, 558);
      ctx.bezierCurveTo(166, 574, 180, 570, 180, 552);
      ctx.bezierCurveTo(176, 512, 172, 466, 174, 424);
      ctx.bezierCurveTo(176, 376, 184, 330, 196, 296);
      ctx.closePath();
      ctx.fill();

      // Soft sbai sash tail flowing gently off the left shoulder/hip
      ctx.beginPath();
      ctx.moveTo(170, 290);
      ctx.bezierCurveTo(152, 352, 142, 448, 136, 566);
      ctx.bezierCurveTo(142, 576, 156, 574, 162, 558);
      ctx.bezierCurveTo(168, 468, 174, 384, 188, 304);
      ctx.closePath();
      ctx.fill();

      // 5. Slender right arm gently bent inward at the waist (natural calm maternal stance)
      ctx.beginPath();
      ctx.moveTo(334, 276);
      ctx.bezierCurveTo(354, 298, 366, 352, 364, 408);
      ctx.bezierCurveTo(362, 448, 346, 480, 320, 496);
      ctx.bezierCurveTo(306, 502, 298, 488, 308, 476);
      ctx.bezierCurveTo(328, 456, 338, 434, 338, 404);
      ctx.bezierCurveTo(338, 364, 330, 324, 316, 294);
      ctx.closePath();
      ctx.fill();
    };

    // Soft outer penumbra shadow halo
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.filter = "blur(12px)";
    traceKanhaSilhouette();
    ctx.restore();

    // Rich inner core shadow with subtle natural edge feathering
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
    ctx.filter = "blur(3.5px)";
    traceKanhaSilhouette();
    ctx.restore();

    // Feather the bottom hem cleanly into bedroom floor darkness (no hard bottom edge)
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    const hem = ctx.createLinearGradient(0, 0, 0, h);
    hem.addColorStop(0, "rgba(0, 0, 0, 1)");
    hem.addColorStop(0.76, "rgba(0, 0, 0, 1)");
    hem.addColorStop(0.94, "rgba(0, 0, 0, 0.28)");
    hem.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = hem;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    tex.update();
    return tex;
  }
}

/**
 * Opening dream and bedroom wake-up sequence for Episode 1's Studio scene:
 *
 * Sora lies asleep under the back bedroom's mosquito net as her late mother Kanha's
 * protective voice warns her not to go anywhere tonight while a warm backlit motherly
 * shadow lingers gently across the rainy room. A thunderclap shatters the dream—her
 * eyelids snap open to an empty bedroom, she sits up off the mattress, and stands
 * beside the bed.
 */
export class StudioDreamOpening {
  private readonly shadow: KanhaDreamShadow;
  private veil: HTMLDivElement | null = null;
  private disposed = false;
  private readonly eyeVec = new Vector3();

  constructor(private readonly deps: StudioDreamDeps) {
    this.shadow = new KanhaDreamShadow(deps.game.scene);
    deps.game.scene.onDisposeObservable.addOnce(() => this.dispose());
  }

  /**
   * Places Sora's capsule on the open floor beside her bed while locking the camera
   * onto the pillow pose so even the live blurred entry screen looks into the dim bedroom.
   */
  prepareSleepingPose(): void {
    const { game } = this.deps;
    game.player.teleport(BEDROOM_WAKE_FEET.clone(), BEDROOM_WAKE_YAW);
    game.player.pitch = BEDROOM_WAKE_PITCH;
    game.fallGuard.reset(BEDROOM_WAKE_FEET);
    game.player.externalCamera = true;
    this.applyCameraPose(DREAM_CAMERA_POSES.lying);
    this.mountVeil();
    this.setVeil(0.02, 0.96, 6.5);
  }

  /** Plays the full dream, thunderclap wake-up, and rise from bed, then hands over control. */
  async play(): Promise<void> {
    const { game, lights, scares, score, lines } = this.deps;
    if (this.disposed || game.scene.isDisposed) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    game.cutscene = true;
    game.gated.holdStill = true;
    game.gated.holdLook = true;
    game.handsHidden = true;
    game.player.externalCamera = true;
    this.mountVeil();

    let dreamClock = 0;
    let mode: "dream" | "wakeHold" | "rise" = "dream";
    let phaseElapsed = 0;
    let phaseDuration = 1;
    let shadowTarget = 0;
    let shadowPresence = 0;
    let shadowDrift = 0;
    let lidTarget = 0.02;
    let lidOpen = 0.02;
    let lidRate = 2.4;
    let hazeTarget = 0.95;
    let haze = 0.95;
    let blurTarget = 6.5;
    let blur = 6.5;
    let wakeSpeechFired = false;

    const frameObs = game.scene.onBeforeRenderObservable.add(() => {
      if (this.disposed || game.scene.isDisposed) return;
      const dt = game.deltaSeconds;
      dreamClock += dt;
      phaseElapsed += dt;

      const t =
        mode === "dream" ? dreamClock : clamp01(phaseElapsed / Math.max(0.01, phaseDuration));
      const pose = sampleDreamCamera(mode, t, reducedMotion);
      this.applyCameraPose(pose);

      // Smooth eyelid, haze, and blur interpolation
      const lidStep = 1 - Math.exp(-dt * lidRate);
      lidOpen += (lidTarget - lidOpen) * lidStep;
      haze += (hazeTarget - haze) * (1 - Math.exp(-dt * 3.8));
      blur += (blurTarget - blur) * (1 - Math.exp(-dt * 4.4));
      this.setVeil(lidOpen, haze, reducedMotion ? 0 : blur);

      // Smooth backlit Kanha shadow materialization & gentle drift
      const sStep = 1 - Math.exp(-dt * (shadowTarget > shadowPresence ? 1.6 : 9.5));
      shadowPresence += (shadowTarget - shadowPresence) * sStep;
      if (shadowPresence > 0.004) {
        if (shadowTarget > 0) shadowDrift = Math.min(1, shadowDrift + dt * 0.11);
        this.eyeVec.set(pose.x, pose.y, pose.z);
        this.shadow.update(
          sampleDreamMotherPos(shadowDrift),
          this.eyeVec,
          shadowPresence,
          dreamClock,
          reducedMotion,
        );
      } else if (shadowTarget <= 0) {
        this.shadow.hide();
      }
    });

    try {
      // Reveal the dark rainy dream veil smoothly from black after Enter
      game.audio?.duckAmbience(0.56, 0.35);
      score().pressure(0.14);
      void game.fade.to(0, 0.85);

      // Eyelids drift drowsily half-open as Kanha's warm backlit shadow appears across the room
      await this.wait(0.35);
      lidRate = 1.85;
      lidTarget = reducedMotion ? 0.68 : 0.56;
      hazeTarget = 0.62;
      blurTarget = 3.6;
      shadowTarget = 0.85;
      await this.wait(0.85);

      // Beat 1: Mom calls gently to Sora inside the dream
      await this.sayDreamTurn(lines.dream1, 0.35);

      // Brief breath: eyelids flutter slightly wider, shadow drifts gently nearer
      lidRate = 2.0;
      lidTarget = reducedMotion ? 0.74 : 0.64;
      hazeTarget = 0.54;
      blurTarget = 2.8;
      shadowTarget = 1;
      await this.wait(0.42);

      // Beat 2: Mom pleads with Sora not to go anywhere tonight
      await this.sayDreamTurn(lines.dream2, 0.25);

      // Beat 3: Thunderclap + lightning flash shatter the dream!
      await this.wait(0.24);
      const stormAt = new Vector3(-2.6, 3.8, -15.5);
      lights.strike();
      scares.playStormThunder(stormAt);
      score().pressure(0);
      game.audio?.duckAmbience(1, 0.9);

      // Involuntary startled blink as Kanha's shadow dissolves into the empty bedroom
      shadowTarget = 0;
      if (!reducedMotion) {
        lidRate = 28;
        lidTarget = 0.05;
        await this.wait(0.11);
      }

      // Eyelids snap wide open to the crisp, quiet, empty candlelit bedroom
      this.shadow.hide();
      this.deps.playBreath();
      mode = "wakeHold";
      phaseElapsed = 0;
      phaseDuration = 0.75;
      lidRate = 6.2;
      lidTarget = 1;
      hazeTarget = 0;
      blurTarget = 0;
      await this.wait(0.78);

      // Beat 4: Sora sits up onto the mattress edge and stands beside the bed
      mode = "rise";
      phaseElapsed = 0;
      phaseDuration = reducedMotion ? 1.15 : 2.15;
      await this.wait(phaseDuration * 0.82);

      // Non-blocking quiet murmur right as she finishes standing up so control feels immediate
      if (!wakeSpeechFired && !this.disposed && !game.scene.isDisposed) {
        wakeSpeechFired = true;
        void this.deps.say(lines.dream3);
      }
      await this.wait(phaseDuration * 0.18 + 0.05);
    } finally {
      game.scene.onBeforeRenderObservable.remove(frameObs);
      this.shadow.dispose();
      this.unmountVeil();
      game.handsHidden = false;
      game.player.yaw = BEDROOM_WAKE_YAW;
      game.player.pitch = BEDROOM_WAKE_PITCH;
      game.player.externalCamera = false;
      game.player.stabilizeCamera();
      game.gated.holdStill = false;
      game.gated.holdLook = false;
      game.cutscene = false;
      game.flags.set(STUDIO_DREAM_FLAG, true);
    }
  }

  private async sayDreamTurn(line: StudioLine, tailGap: number): Promise<void> {
    const done = this.deps.say(line, true);
    await this.deps.waitForDialogueReady();
    await Promise.race([done, this.wait(line.clip + tailGap)]);
  }

  private applyCameraPose(pose: DreamCameraPose): void {
    const cam = this.deps.game.camera;
    if (cam.rotationQuaternion !== null) cam.rotationQuaternion = null;
    if (cam.cameraRotation.x !== 0 || cam.cameraRotation.y !== 0) cam.cameraRotation.set(0, 0);
    cam.position.set(pose.x, pose.y, pose.z);
    cam.rotation.set(pose.pitch, pose.yaw, pose.roll);
  }

  private mountVeil(): void {
    if (this.veil || typeof document === "undefined") return;
    const root = document.createElement("div");
    root.className = "studio-dream-veil";
    root.setAttribute("aria-hidden", "true");
    root.innerHTML =
      `<div class="studio-dream-haze"></div>` +
      `<div class="studio-dream-lid studio-dream-lid-top"></div>` +
      `<div class="studio-dream-lid studio-dream-lid-bottom"></div>`;
    document.body.appendChild(root);
    this.veil = root;
  }

  private setVeil(lidOpen: number, haze: number, blurPx: number): void {
    if (!this.veil) return;
    const open = smootherstep(clamp01(lidOpen));
    this.veil.style.setProperty("--dream-lid-open", open.toFixed(4));
    this.veil.style.setProperty("--dream-haze", clamp01(haze).toFixed(4));
    this.veil.style.setProperty("--dream-blur", `${Math.max(0, blurPx).toFixed(2)}px`);
  }

  private unmountVeil(): void {
    this.veil?.remove();
    this.veil = null;
  }

  private wait(seconds: number): Promise<void> {
    if (seconds <= 0 || this.disposed || this.deps.game.scene.isDisposed) return Promise.resolve();
    return new Promise((done) => {
      let left = seconds;
      const obs = this.deps.game.scene.onBeforeRenderObservable.add(() => {
        if (this.disposed || this.deps.game.scene.isDisposed) {
          obs.remove();
          done();
          return;
        }
        left -= this.deps.game.deltaSeconds;
        if (left <= 0) {
          obs.remove();
          done();
        }
      });
    });
  }

  dispose(): void {
    this.disposed = true;
    this.shadow.dispose();
    this.unmountVeil();
  }
}
