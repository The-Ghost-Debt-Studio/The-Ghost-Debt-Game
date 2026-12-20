import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Constants } from "@babylonjs/core/Engines/constants";
import { RawTexture3D } from "@babylonjs/core/Materials/Textures/rawTexture3D";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { ColorCurves } from "@babylonjs/core/Materials/colorCurves";
import type { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import type { Observer } from "@babylonjs/core/Misc/observable";
import { buildLut, lerpGrade, type GradeParams } from "./grade";
import { DARK_VISION, type DarkVision } from "./DarkVision";
import {
  decayScare,
  easeDim,
  EyeAdaptation,
  lookValues,
  targetExposure,
  type LookSettings,
  type Mood,
} from "./look";

/** "lut" is the episode's lookup table; "curves" the S2 colour curves; "off" no grade. */
export type GradeMode = "lut" | "curves" | "off";

const LUT_SIZE = 32;

/**
 * Drives the 1930s look on the final post-process each frame (Art Bible,
 * section 4): the episode's colour grade, slow eye adaptation from the light
 * reaching Sora, and grain, vignette and aberration from her fear, scares and
 * the player's settings.
 */
export class Atmosphere {
  readonly eye: EyeAdaptation;
  settings: LookSettings = { grain: true, aberration: true, brightness: 0 };
  mood: Mood = { fear: 0, scare: 0, memory: false };
  /** Exposure with Sora's lamp open at arm's length, and the most the eye ever reaches. */
  baseExposure = 1.5;
  /**
   * A darkening on top of the eye's own exposure (1: none), for a scare. The dark falls at once
   * and lifts slowly, as it does to the eye, however suddenly this is set.
   */
  dim = 1;
  private dimmed = 1;
  maxExposure = 4.5;
  private lut: RawTexture3D;
  private readonly curves: ColorCurves | null;
  private mode: GradeMode = "lut";
  /**
   * Night sight: a faint, unshadowed light that grows as Sora's eyes adjust to the
   * dark, so shapes within a few metres show (Art Bible's darkness rule) while the
   * rest stays black. It hangs a little above and behind her eyes, so what it shows
   * is shaded the way the night sky shades things (tops catch it, undersides stay
   * dark) rather than flat-lit like a torch held at the face. The colour, the lost
   * detail and the grain of seeing in the dark come from {@link DarkVision}.
   */
  readonly nightSight: PointLight;
  /** How far above Sora's eyes the night sight hangs, and how far behind them (m). */
  nightSightLift = 0.6;
  nightSightBack = 0.35;
  private readonly follow: Observer<Scene>;
  /** Night sight at full adjustment in total darkness. */
  nightSightIntensity = 5;
  /** Minimum night-sight share (0–1) retained even with a lamp lit, for peripheral night vision. */
  nightSightFloor = 0;

  constructor(
    private readonly scene: Scene,
    private readonly main: DefaultRenderingPipeline,
    grade: GradeParams,
    camera: Camera,
    /** The rods' view of low light (colour drained, softer, faint grain). */
    readonly dark: DarkVision | null = null,
  ) {
    this.eye = new EyeAdaptation(this.baseExposure);
    this.nightSight = new PointLight("night_sight", camera.globalPosition.clone(), scene);
    // Near-neutral: the cold cast of night vision is the rods', added in DarkVision.
    this.nightSight.diffuse = new Color3(0.64, 0.68, 0.74);
    this.nightSight.specular = Color3.Black();
    this.nightSight.range = 2.5;
    this.nightSight.intensity = 0;
    this.nightSight.renderPriority = 6;
    this.nightSight.shadowEnabled = false;
    // Up in the world, not in the view: looking down must not swing it into the floor.
    const forward = new Vector3();
    const ahead = Vector3.Forward();
    this.follow = scene.onBeforeRenderObservable.add(() => {
      const at = camera.globalPosition;
      camera.getDirectionToRef(ahead, forward);
      forward.y = 0;
      const flat = forward.length();
      const back = flat > 1e-3 ? this.nightSightBack / flat : 0;
      this.nightSight.position.set(
        at.x - forward.x * back,
        at.y + this.nightSightLift,
        at.z - forward.z * back,
      );
    });
    this.curves = main.imageProcessing.colorCurves;
    this.lut = this.makeLut(grade);
    this.gradeMode = "lut";
  }

  get gradeMode(): GradeMode {
    return this.mode;
  }

  set gradeMode(mode: GradeMode) {
    this.mode = mode;
    const ip = this.main.imageProcessing;
    ip.colorGradingEnabled = mode === "lut";
    ip.colorGradingTexture = mode === "lut" ? this.lut : null;
    ip.colorCurvesEnabled = mode === "curves" && this.curves !== null;
  }

  /** Swaps the episode grade (a new lookup table). */
  setGrade(grade: GradeParams): void {
    this.lut.dispose();
    this.lut = this.makeLut(grade);
    this.gradeMode = this.mode;
    this.blend = null;
  }

  private blend: { from: GradeParams; to: GradeParams; at: number } | null = null;

  /**
   * The grade part-way from `from` to `to` (0-1), as Sora walks from one light into
   * another. The table is rebaked in place, and only in twentieths: a smaller step
   * than the eye sees, and at most twenty bakes over a crossing.
   */
  blendGrade(from: GradeParams, to: GradeParams, t: number): void {
    const at = Math.round(Math.min(1, Math.max(0, t)) * 20) / 20;
    const b = this.blend;
    if (b && b.from === from && b.to === to && b.at === at) return;
    this.blend = { from, to, at };
    this.lut.update(buildLut(lerpGrade(from, to, at), LUT_SIZE));
  }

  /** A scare: the aberration jolts, then fades in about a second. */
  scare(): void {
    this.mood.scare = 1;
  }

  /**
   * @param dt seconds since the last frame, not capped for hitches: eyes adapt in real time
   * @param light light reaching Sora's eyes, 1 = her open lamp at arm's length
   */
  update(dt: number, light: number): void {
    const exposure = this.eye.update(
      dt,
      targetExposure(light, this.baseExposure, this.maxExposure),
    );
    const ip = this.main.imageProcessing;
    this.dimmed = easeDim(this.dimmed, this.dim, dt);
    const nextExposure = exposure * Math.pow(2, this.settings.brightness) * this.dimmed;
    // ImageProcessingConfiguration setters fire onUpdateParameters on every distinct float;
    // skip sub-perceptual jitter so steady frames don't re-evaluate post-process defines.
    if (Math.abs(ip.exposure - nextExposure) > 5e-4) {
      ip.exposure = nextExposure;
      // Keep DefaultRenderingPipeline's bloom downscale synced when postConfig is isolated from scene.
      const bloomDownscale = (
        this.main as unknown as { _bloom?: { _downscale?: { _exposure: number } } }
      )._bloom?._downscale;
      if (bloomDownscale) bloomDownscale._exposure = nextExposure;
    }
    // How far the eye has adjusted towards the dark (0 at the base exposure, 1 at the cap).
    const adjusted = Math.max(
      0,
      Math.log(exposure / this.baseExposure) / Math.log(this.maxExposure / this.baseExposure),
    );
    const darkness = Math.max(0, 1 - light);
    const sightWeight = Math.max(this.nightSightFloor, adjusted * darkness);
    this.nightSight.intensity = this.nightSightIntensity * sightWeight;
    if (this.dark) {
      this.dark.exposure = nextExposure;
      this.dark.adapted = adjusted * darkness;
      this.dark.noise = this.settings.grain ? DARK_VISION.noise : 0;
    }

    const look = lookValues(this.mood, this.settings);
    if (Math.abs(ip.vignetteWeight - look.vignetteWeight) > 5e-4)
      ip.vignetteWeight = look.vignetteWeight;
    // Turning an effect on or off rebuilds post-processes: only on change.
    if (this.main.grainEnabled !== look.grain > 0) this.main.grainEnabled = look.grain > 0;
    if (look.grain > 0 && Math.abs(this.main.grain.intensity - look.grain) > 5e-4)
      this.main.grain.intensity = look.grain;
    const aberration = look.aberration > 0;
    if (this.main.chromaticAberrationEnabled !== aberration)
      this.main.chromaticAberrationEnabled = aberration;
    if (
      aberration &&
      Math.abs(this.main.chromaticAberration.aberrationAmount - look.aberration) > 5e-4
    )
      this.main.chromaticAberration.aberrationAmount = look.aberration;
    // Fade the scare after showing it, so its frame always gets the full jolt.
    this.mood.scare = decayScare(this.mood.scare, dt);
  }

  dispose(): void {
    this.scene.onBeforeRenderObservable.remove(this.follow);
    this.nightSight.dispose();
    this.lut.dispose();
  }

  private makeLut(grade: GradeParams): RawTexture3D {
    const lut = new RawTexture3D(
      buildLut(grade, LUT_SIZE),
      LUT_SIZE,
      LUT_SIZE,
      LUT_SIZE,
      Constants.TEXTUREFORMAT_RGBA,
      this.scene,
      false,
      false,
      Texture.BILINEAR_SAMPLINGMODE,
    );
    lut.wrapU = Texture.CLAMP_ADDRESSMODE;
    lut.wrapV = Texture.CLAMP_ADDRESSMODE;
    lut.wrapR = Texture.CLAMP_ADDRESSMODE;
    return lut;
  }
}
