import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import { type Color3, type Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import type { DreadScore } from "@/audio/DreadScore";
import { targetExposure } from "@/render/look";
import type { StudioLine } from "../data/prologue";
import {
  BEDROOM_WAKE_FEET,
  BEDROOM_WAKE_PITCH,
  BEDROOM_WAKE_YAW,
  DREAM_CAMERA_POSES,
  DREAM_SHRINE_CAMERA_START,
  DREAM_SHRINE_MOTHER_START,
  DREAM_SHRINE_ORIGIN,
  DREAM_WAKE_DOORWAY_ECHO_AT,
  DREAM_WAKE_ECHO_SECONDS,
  STUDIO_DREAM_FLAG,
  clamp01,
  sampleDreamCamera,
  sampleDreamMotherPos,
  sampleDreamShrineCamera,
  sampleDreamShrineMotherPos,
  smootherstep,
  type DreamCameraPose,
} from "../data/studioDream";
import type { StudioLights } from "./Studio";
import type { StudioScares } from "./StudioScares";
import { KanhaDreamPresence } from "./StudioDreamKanha";
import { StudioDreamShrine } from "./StudioDreamShrine";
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

interface SavedSceneAtmosphere {
  readonly clearColor: Color4;
  readonly fogDensity: number;
  readonly fogColor: Color3;
}

interface SavedVolumetricFog {
  readonly density: number;
  readonly heightFalloff: number;
  readonly fogBaseY: number;
  readonly maxDistance: number;
  readonly ambient: Color3;
  readonly mistStrength: number;
  readonly lights: PointLight[];
}

/**
 * Opening dream and bedroom wake-up sequence for Episode 1's Studio scene:
 *
 * Sora drifts down a rain-drenched dark forest path toward the hidden shrine (`old_shrine.glb`),
 * its 40 candles flickering through billowing mist beneath looming banyan trunks and swaying
 * red ritual cords. Her late mother Kanha's photorealistic 3D shadowed presence (`KanhaDreamPresence`)
 * stands before the steps, warning her not to return there. As the wind whips the cords, candles
 * sputter, and storm lightning rips across the dark forest, a thunderclap shatters the nightmare—
 * Sora's eyelids snap open after a crisp ~0.11 s blink in her Phnom Penh bedroom, catching a
 * fleeting 0.45 s doorway echo of Mom dissolving into the slatted-door light before she rises.
 */
export class StudioDreamOpening {
  private readonly kanha: KanhaDreamPresence;
  private shrine: StudioDreamShrine | null = null;
  private savedSceneAtmos: SavedSceneAtmosphere | null = null;
  private savedVolFog: SavedVolumetricFog | null = null;
  private veil: HTMLDivElement | null = null;
  private deferredDisposeTimer: ReturnType<typeof setTimeout> | null = null;
  private inShrineDream = false;
  private disposed = false;
  private readonly eyeVec = new Vector3();

  constructor(private readonly deps: StudioDreamDeps) {
    this.kanha = new KanhaDreamPresence(deps.game.scene);
    deps.game.scene.onDisposeObservable.addOnce(() => this.dispose());
  }

  /** True while the camera is inside the dark hidden forest shrine dream (for Prologue exposure hold). */
  get isInShrineDream(): boolean {
    return this.inShrineDream;
  }

  /** Loads the 3D hidden forest shrine stage and Kanha's 3D apparition in parallel (fresh Episode 1 starts). */
  async load(): Promise<void> {
    if (this.disposed) return;
    const { game } = this.deps;
    const shrine = new StudioDreamShrine(game.scene, game.preset.lampShadowMapSize);
    const [ok] = await Promise.all([shrine.load(), this.kanha.load()]);
    if (this.disposed || game.scene.isDisposed) {
      shrine.dispose();
      this.kanha.dispose();
      return;
    }
    if (!ok) {
      shrine.dispose();
      return;
    }
    this.shrine = shrine;
    // Include Kanha's 3D PBR meshes in the shrine's 5 dream lights (do NOT exclude her from Studio
    // lights so she catches doorway light cleanly during the 0.45 s bedroom echo with zero resyncs).
    shrine.includeDynamicMeshes(this.kanha.meshes, { excludeFromStudioLights: false });
  }

  /** Returns a camera view into the dark hidden shrine for `Prologue.warmup()` shader pre-compilation. */
  warmupView(): { eye: Vector3; target: Vector3 } | null {
    if (!this.shrine?.isReady) return null;
    return {
      eye: new Vector3(
        DREAM_SHRINE_CAMERA_START.x,
        DREAM_SHRINE_CAMERA_START.y,
        DREAM_SHRINE_CAMERA_START.z,
      ),
      target: DREAM_SHRINE_ORIGIN.add(new Vector3(0, 1.35, 0.4)),
    };
  }

  /**
   * Reveals the shrine and Kanha's 3D presence during `Prologue.warmup()` (after `createPostPipeline`
   * has initialized `prePassRenderer`) so every dream mesh and WGSL apparition shader compiles
   * behind the loading screen with zero runtime hitches.
   */
  prepareWarm(): () => void {
    if (this.disposed) return () => undefined;
    this.ensureKanhaPrePassExcluded();
    if (this.shrine?.isReady) {
      this.shrine.setVisible(true);
      this.eyeVec.set(
        DREAM_SHRINE_CAMERA_START.x,
        DREAM_SHRINE_CAMERA_START.y,
        DREAM_SHRINE_CAMERA_START.z,
      );
      this.shrine.update(0, 0, this.eyeVec, 1, true);
      this.kanha.setWarmMode("visible", DREAM_SHRINE_MOTHER_START, this.eyeVec);
    } else {
      this.eyeVec.set(
        DREAM_CAMERA_POSES.lying.x,
        DREAM_CAMERA_POSES.lying.y,
        DREAM_CAMERA_POSES.lying.z,
      );
      this.kanha.setWarmMode("visible", DREAM_WAKE_DOORWAY_ECHO_AT, this.eyeVec);
    }
    return () => {
      if (!this.disposed) this.kanha.setWarmMode("hidden");
    };
  }

  /**
   * Places Sora's capsule on the open bedroom floor while staging the camera at the dark
   * hidden forest shrine (or pillow fallback) so even the entry backdrop previews the dream.
   */
  prepareSleepingPose(): void {
    const { game } = this.deps;
    game.player.teleport(BEDROOM_WAKE_FEET.clone(), BEDROOM_WAKE_YAW);
    game.player.pitch = BEDROOM_WAKE_PITCH;
    game.fallGuard.reset(BEDROOM_WAKE_FEET);
    game.player.externalCamera = true;
    this.mountVeil();

    if (this.shrine?.isReady) {
      this.inShrineDream = true;
      this.shrine.setVisible(true);
      this.enterShrineAtmosphere(false);
      this.applyCameraPose(DREAM_SHRINE_CAMERA_START);
      this.eyeVec.set(
        DREAM_SHRINE_CAMERA_START.x,
        DREAM_SHRINE_CAMERA_START.y,
        DREAM_SHRINE_CAMERA_START.z,
      );
      this.shrine.update(0, 0, this.eyeVec, 1, false);
      this.setVeil(0.06, 0.9, 4.5, 0);
    } else {
      this.inShrineDream = false;
      this.applyCameraPose(DREAM_CAMERA_POSES.lying);
      this.setVeil(0.02, 0.96, 6.5, 0);
    }
  }

  /** Plays the hidden shrine nightmare, thunderclap wake-up, and rise from bed, then hands over control. */
  async play(): Promise<void> {
    const { game, lights, scares, score, lines } = this.deps;
    if (this.disposed || game.scene.isDisposed) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const useShrine = Boolean(this.shrine?.isReady);

    game.cutscene = true;
    game.gated.holdStill = true;
    game.gated.holdLook = true;
    game.handsHidden = true;
    game.player.externalCamera = true;
    this.mountVeil();
    this.ensureKanhaPrePassExcluded();

    if (useShrine && this.shrine) {
      this.inShrineDream = true;
      this.shrine.setVisible(true);
      this.enterShrineAtmosphere(true);
    }

    let dreamClock = 0;
    let mode: "dream" | "wakeHold" | "rise" = "dream";
    let phaseElapsed = 0;
    let phaseDuration = 1;
    let shrineProgress = 0;
    let shrineProgressRate = 0.048;
    let candleStrength = 1;
    let candleTarget = 1;
    let lightningLevel = 0;
    let fearTarget = 0.1;
    let shadowTarget = 0;
    let shadowPresence = 0;
    let shadowDrift = 0;
    let lidTarget = useShrine ? 0.06 : 0.02;
    let lidOpen = lidTarget;
    let lidRate = 2.4;
    let hazeTarget = useShrine ? 0.9 : 0.95;
    let haze = hazeTarget;
    let hazeRate = 3.4;
    let blurTarget = useShrine ? 4.5 : 6.5;
    let blur = blurTarget;
    let flashTarget = 0;
    let flash = 0;
    let wakeEchoActive = false;
    let wakeEchoElapsed = 0;
    let wakeSpeechFired = false;

    const frameObs = game.scene.onBeforeRenderObservable.add(() => {
      if (this.disposed || game.scene.isDisposed) return;
      const dt = game.deltaSeconds;
      dreamClock += dt;
      phaseElapsed += dt;

      let pose: DreamCameraPose;
      if (mode === "dream" && useShrine && this.shrine) {
        shrineProgress = clamp01(shrineProgress + dt * shrineProgressRate);
        pose = sampleDreamShrineCamera(shrineProgress, dreamClock, reducedMotion);
        candleStrength += (candleTarget - candleStrength) * (1 - Math.exp(-dt * 4.5));
        this.eyeVec.set(pose.x, pose.y, pose.z);
        this.shrine.setLightning(lightningLevel);
        this.shrine.update(dt, dreamClock, this.eyeVec, candleStrength, reducedMotion);
        game.atmosphere.mood.fear +=
          (fearTarget - game.atmosphere.mood.fear) * (1 - Math.exp(-dt * 1.8));
      } else {
        const t =
          mode === "dream" ? dreamClock : clamp01(phaseElapsed / Math.max(0.01, phaseDuration));
        pose = sampleDreamCamera(mode, t, reducedMotion);
        this.eyeVec.set(pose.x, pose.y, pose.z);
      }
      this.applyCameraPose(pose);

      // Smooth eyelid, vignette haze, blur, and storm lightning overlay interpolation
      const lidStep = 1 - Math.exp(-dt * lidRate);
      lidOpen += (lidTarget - lidOpen) * lidStep;
      haze += (hazeTarget - haze) * (1 - Math.exp(-dt * hazeRate));
      blur += (blurTarget - blur) * (1 - Math.exp(-dt * 8.5));
      flash += (flashTarget - flash) * (1 - Math.exp(-dt * 18));
      this.setVeil(lidOpen, haze, reducedMotion ? 0 : blur, reducedMotion ? 0 : flash);

      if (wakeEchoActive) {
        // Fleeting 0.45s wake-up echo of Mom's 3D shadow standing in the slatted bedroom doorway
        // before dissolving into the doorway light as Sora catches her breath.
        wakeEchoElapsed += dt;
        const u = clamp01(wakeEchoElapsed / DREAM_WAKE_ECHO_SECONDS);
        if (u >= 1) {
          wakeEchoActive = false;
          this.kanha.hide();
        } else {
          const echoPresence = 0.88 * Math.pow(1 - u, 0.85);
          const doorwayGlow = 0.62 + 0.36 * (1 - u);
          const afterFlash = Math.max(0, 0.3 * (1 - u * 2.1));
          this.kanha.update(
            DREAM_WAKE_DOORWAY_ECHO_AT,
            this.eyeVec,
            echoPresence,
            dreamClock,
            reducedMotion,
            doorwayGlow,
            afterFlash,
          );
        }
      } else {
        // Smooth backlit Kanha 3D presence materialization & gentle drift during the dream
        const sStep = 1 - Math.exp(-dt * (shadowTarget > shadowPresence ? 1.5 : 10.5));
        shadowPresence += (shadowTarget - shadowPresence) * sStep;
        if (shadowPresence > 0.004) {
          if (shadowTarget > 0) shadowDrift = Math.min(1, shadowDrift + dt * 0.11);
          const motherAt =
            useShrine && this.inShrineDream
              ? sampleDreamShrineMotherPos(shadowDrift)
              : sampleDreamMotherPos(shadowDrift);
          this.kanha.update(
            motherAt,
            this.eyeVec,
            shadowPresence,
            dreamClock,
            reducedMotion,
            useShrine ? candleStrength : 1,
            useShrine ? lightningLevel : 0,
          );
        } else if (shadowTarget <= 0) {
          this.kanha.hide();
        }
      }
    });

    try {
      // Reveal the dark nocturnal hidden shrine smoothly from black after Enter
      game.audio?.duckAmbience(0.52, 0.35);
      score().pressure(useShrine ? 0.24 : 0.14);
      void game.fade.to(0, 0.95);

      // Eyelids part smoothly to frame the dark forest shrine, flickering candles, mist & rain
      await this.wait(0.32);
      lidRate = 2.0;
      lidTarget = useShrine ? (reducedMotion ? 0.96 : 0.9) : reducedMotion ? 0.68 : 0.56;
      hazeTarget = useShrine ? 0.32 : 0.62;
      blurTarget = useShrine ? 0.35 : 3.6;
      shadowTarget = 0.9;
      await this.wait(0.95);

      // Beat 1: Mom calls gently to Sora from before the candlelit shrine steps
      await this.sayDreamTurn(lines.dream1, 0.32);

      // Eerie detail: the 62 clay votives on the steps silently turn toward Sora as she drifts nearer
      if (useShrine && this.shrine) {
        this.shrine.turnVotivesToward(this.eyeVec);
        shrineProgressRate = 0.088;
        fearTarget = 0.44;
      }

      // Brief breath: focus sharpens completely on the dark shrine gable, swaying red cords, and Mom's backlit figure
      lidRate = 2.2;
      lidTarget = useShrine ? (reducedMotion ? 0.98 : 0.95) : reducedMotion ? 0.74 : 0.64;
      hazeTarget = useShrine ? 0.26 : 0.54;
      blurTarget = useShrine ? 0 : 2.8;
      shadowTarget = 1;
      score().pressure(useShrine ? 0.38 : 0.2);
      await this.wait(0.4);

      // Beat 2: Mom warns Sora that her life is in danger—do not return to this place!
      await this.sayDreamTurn(lines.dream2, 0.2);

      // Nightmare crescendo: forest gust whips red cords, candles sputter, and lightning cuts the dark
      if (useShrine && this.shrine) {
        this.shrine.triggerGust();
        candleTarget = 0.22;
        fearTarget = 0.72;
        await this.wait(0.24);
        if (!reducedMotion) {
          lightningLevel = 0.92;
          flashTarget = 0.34;
          await this.wait(0.08);
          lightningLevel = 0.14;
          flashTarget = 0.05;
          await this.wait(0.07);
          lightningLevel = 1.0;
          flashTarget = 0.46;
          await this.wait(0.11);
          lightningLevel = 0;
          flashTarget = 0;
        } else {
          await this.wait(0.22);
        }
      } else {
        await this.wait(0.24);
      }

      // Beat 3: Thunderclap shatters the hidden shrine nightmare!
      const stormAt = new Vector3(-2.6, 3.8, -15.5);
      lights.strike();
      scares.playStormThunder(stormAt);
      game.atmosphere.mood.scare = reducedMotion ? 0 : 0.65;
      score().pressure(0);
      game.audio?.duckAmbience(1, 0.9);

      // Crisp ~0.11s involuntary startled blink cuts instantaneously from the hidden shrine to Sora's bedroom
      shadowTarget = 0;
      if (!reducedMotion) {
        lidRate = 48;
        lidTarget = 0;
        hazeRate = 14;
        hazeTarget = 0.2;
        blurTarget = 0;
        flashTarget = 0;
        await this.wait(0.11);
      }

      // <1-frame cut behind closed eyelids: zero-recompile hide of shrine, uniform-only atmosphere
      // restore, immediate bedroom dark-adaptation snap, and fleeting 0.45s doorway shadow echo!
      this.inShrineDream = false;
      this.shrine?.setVisible(false);
      this.restoreStudioAtmosphere();
      this.applyCameraPose(DREAM_CAMERA_POSES.lying);
      this.snapBedroomExposure(DREAM_CAMERA_POSES.lying);
      this.deps.playBreath();

      shadowPresence = 0;
      if (!reducedMotion) {
        wakeEchoElapsed = 0;
        wakeEchoActive = true;
        this.eyeVec.set(
          DREAM_CAMERA_POSES.lying.x,
          DREAM_CAMERA_POSES.lying.y,
          DREAM_CAMERA_POSES.lying.z,
        );
        this.kanha.update(
          DREAM_WAKE_DOORWAY_ECHO_AT,
          this.eyeVec,
          0.88,
          dreamClock,
          false,
          0.95,
          0.3,
        );
      } else {
        this.kanha.hide();
      }

      // Eyelids snap wide open immediately (~0.10s) to the warmly lit Phnom Penh bedroom
      mode = "wakeHold";
      phaseElapsed = 0;
      phaseDuration = 0.72;
      lidRate = 24;
      lidTarget = 1;
      hazeRate = 14;
      hazeTarget = 0;
      blurTarget = 0;
      flashTarget = 0;
      await this.wait(0.74);

      // Beat 4: Sora sits up onto the mattress edge and stands beside the bed
      mode = "rise";
      phaseElapsed = 0;
      phaseDuration = reducedMotion ? 1.05 : 1.95;
      await this.wait(phaseDuration * 0.82);

      // Non-blocking quiet murmur right as she finishes standing up so control feels immediate
      if (!wakeSpeechFired && !this.disposed && !game.scene.isDisposed) {
        wakeSpeechFired = true;
        void this.deps.say(lines.dream3);
      }
      await this.wait(phaseDuration * 0.18 + 0.05);
    } finally {
      game.scene.onBeforeRenderObservable.remove(frameObs);
      this.inShrineDream = false;
      this.restoreStudioAtmosphere();
      this.shrine?.setVisible(false);
      this.kanha.hide();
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
      // Defer heavy GPU mesh/texture teardown past control handover so zero frame hitch occurs.
      this.scheduleDeferredCleanup();
    }
  }

  private enterShrineAtmosphere(includePostPipeline: boolean): void {
    const { game } = this.deps;
    const { scene } = game;
    if (!this.savedSceneAtmos) {
      this.savedSceneAtmos = {
        clearColor: scene.clearColor.clone(),
        fogDensity: scene.fogDensity,
        fogColor: scene.fogColor.clone(),
      };
    }

    // NEVER mutate `scene.fogMode`: flipping FOGMODE_NONE <-> FOGMODE_EXP2 dirties every material
    // in the entire Studio scene (`markAllMaterialsAsDirty(16)`) and forces multi-second WebGPU
    // shader recompiles on the wake-up frame! Only update uniform values (clearColor, VolumetricFog,
    // and fogDensity/fogColor when Low-preset EXP2 fog is already active).
    scene.clearColor.set(0.002, 0.003, 0.006, 1);
    if (scene.fogMode !== Scene.FOGMODE_NONE) {
      scene.fogDensity = 0.042;
      scene.fogColor.set(0.004, 0.006, 0.011);
    }

    if (!includePostPipeline) return;

    const volFog = game.pipeline?.fog;
    if (volFog && this.shrine) {
      if (!this.savedVolFog) {
        this.savedVolFog = {
          density: volFog.density,
          heightFalloff: volFog.heightFalloff,
          fogBaseY: volFog.fogBaseY,
          maxDistance: volFog.maxDistance,
          ambient: volFog.ambient.clone(),
          mistStrength: volFog.mistStrength,
          lights: [...volFog.lights],
        };
      }
      volFog.density = 0.022;
      volFog.heightFalloff = 0.45;
      volFog.fogBaseY = DREAM_SHRINE_ORIGIN.y - 0.1;
      volFog.maxDistance = 26;
      volFog.ambient.set(0.0018, 0.0028, 0.0055);
      volFog.setMistPockets(this.shrine.getMistPockets());
      volFog.lights.splice(0, volFog.lights.length, ...this.shrine.getFogLights());
    }

    if (game.atmosphere) {
      game.atmosphere.mood.memory = true;
      game.atmosphere.mood.fear = 0.12;
    }
  }

  private restoreStudioAtmosphere(): void {
    const { game } = this.deps;
    const { scene } = game;
    if (this.savedSceneAtmos && !scene.isDisposed) {
      scene.clearColor.copyFrom(this.savedSceneAtmos.clearColor);
      if (scene.fogMode !== Scene.FOGMODE_NONE) {
        scene.fogDensity = this.savedSceneAtmos.fogDensity;
        scene.fogColor.copyFrom(this.savedSceneAtmos.fogColor);
      }
      this.savedSceneAtmos = null;
    }

    const volFog = game.pipeline?.fog;
    if (volFog && this.savedVolFog && !scene.isDisposed) {
      volFog.density = this.savedVolFog.density;
      volFog.heightFalloff = this.savedVolFog.heightFalloff;
      volFog.fogBaseY = this.savedVolFog.fogBaseY;
      volFog.maxDistance = this.savedVolFog.maxDistance;
      volFog.ambient.copyFrom(this.savedVolFog.ambient);
      volFog.setMistPockets([]);
      volFog.mistStrength = this.savedVolFog.mistStrength;
      volFog.lights.splice(0, volFog.lights.length, ...this.savedVolFog.lights);
      this.savedVolFog = null;
    }

    if (game.atmosphere) {
      game.atmosphere.mood.memory = false;
      game.atmosphere.mood.fear = 0;
    }
  }

  /**
   * Immediately snaps `EyeAdaptation` and `nightSight` to the Studio bedroom's lighting level
   * behind the closed wake-up blink (Sora has been sleeping in this room all night), eliminating
   * the 2.5 s dark-adaptation recovery lag from the brighter shrine dream.
   */
  private snapBedroomExposure(pose: DreamCameraPose): void {
    const { game, lights } = this.deps;
    const atmos = game.atmosphere;
    if (!atmos) return;
    const eyes = lights.power;
    const base = 1.25 * (0.3 + 0.7 * eyes);
    atmos.baseExposure = base;
    atmos.nightSightIntensity = 1.8 * eyes;
    const bedroomEye = new Vector3(pose.x, pose.y, pose.z);
    atmos.nightSight.position.set(pose.x, pose.y + atmos.nightSightLift, pose.z);
    const light = lights.lightAtEye(bedroomEye);
    atmos.eye.exposure = targetExposure(light, base, atmos.maxExposure);
    atmos.update(0.016, light);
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
    cam.computeWorldMatrix?.();
  }

  private mountVeil(): void {
    if (this.veil || typeof document === "undefined") return;
    const root = document.createElement("div");
    root.className = "studio-dream-veil";
    root.setAttribute("aria-hidden", "true");
    root.innerHTML =
      `<div class="studio-dream-haze"></div>` +
      `<div class="studio-dream-flash"></div>` +
      `<div class="studio-dream-lid studio-dream-lid-top"></div>` +
      `<div class="studio-dream-lid studio-dream-lid-bottom"></div>`;
    document.body.appendChild(root);
    this.veil = root;
  }

  private setVeil(lidOpen: number, haze: number, blurPx: number, flash = 0): void {
    if (!this.veil) return;
    const open = smootherstep(clamp01(lidOpen));
    const h = clamp01(haze);
    const b = Math.max(0, blurPx);
    const f = clamp01(flash);
    const clear = open >= 0.996 && h <= 0.008 && b <= 0.05 && f <= 0.008;
    this.veil.classList.toggle("is-clear", clear);
    this.veil.classList.toggle("has-blur", !clear && b > 0.08);
    if (clear) return;
    this.veil.style.setProperty("--dream-lid-open", open.toFixed(4));
    this.veil.style.setProperty("--dream-haze", h.toFixed(4));
    this.veil.style.setProperty("--dream-blur", `${b.toFixed(2)}px`);
    this.veil.style.setProperty("--dream-flash", f.toFixed(4));
  }

  private unmountVeil(): void {
    this.veil?.remove();
    this.veil = null;
  }

  private ensureKanhaPrePassExcluded(): void {
    const prePass = this.deps.game.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    for (const mesh of this.kanha.meshes) {
      const mat = mesh.material;
      if (mat && !excluded.includes(mat)) excluded.push(mat);
    }
  }

  private scheduleDeferredCleanup(): void {
    if (this.deferredDisposeTimer !== null) return;
    this.deferredDisposeTimer = setTimeout(() => {
      this.deferredDisposeTimer = null;
      this.disposeDreamAssets();
    }, 450);
  }

  private disposeDreamAssets(): void {
    this.shrine?.dispose();
    this.shrine = null;
    this.kanha.dispose();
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
    this.inShrineDream = false;
    if (this.deferredDisposeTimer !== null) {
      clearTimeout(this.deferredDisposeTimer);
      this.deferredDisposeTimer = null;
    }
    this.restoreStudioAtmosphere();
    this.disposeDreamAssets();
    this.unmountVeil();
  }
}
