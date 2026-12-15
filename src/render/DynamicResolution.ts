import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { QualityPreset } from "./qualityPresets";
import { ResolutionGovernor } from "./ResolutionGovernor";

/** Highest render height while reading (see `readingBoost`). */
const READING_MAX_HEIGHT = 2160;
/** The boost's own resize settles within this long; frames are judged after it (ms). */
const BOOST_SETTLE_MS = 700;
/** Frames judged at a time while boosted, and how many of them may miss the budget. */
const BOOST_WINDOW = 60;
const BOOST_SLOW_LIMIT = 3;

export interface DynamicResolutionOptions {
  /** Scale the resolution to hold the frame rate (otherwise it stays at `maxScale`). */
  enabled?: boolean;
  /** GPU time of the last measured frame in ms, or null when the browser can't measure it. */
  gpuMs?: () => number | null;
  /** Frame budget in ms: 16.7 at 60 fps, 33.3 under a 30 fps cap. */
  targetMs?: number;
  /** The player's resolution setting: the highest share of the preset's height to render. */
  maxScale?: number;
}

/**
 * Sets the internal render resolution: capped at the preset's height (a
 * Retina laptop's native 3024×1964 is far more than the game needs) and, when
 * enabled, scaled down and up to hold the frame rate. The image is upscaled to
 * the canvas; TAA hides most of the softness.
 *
 * The canvas size comes from a ResizeObserver rather than from reading
 * `clientHeight` each frame: that read forced the browser to lay out the page
 * whenever a hint or subtitle had changed it, in the middle of a frame.
 */
export class DynamicResolution {
  readonly governor: ResolutionGovernor;
  private _enabled: boolean;
  private fixedScale: number;
  private floor = 0;
  private readonly observer: Observer<AbstractEngine>;
  private readonly resizeObserver: ResizeObserver | null = null;
  private cssHeight = 0;
  private level = 0;
  private boost = false;
  /** False once boosted reading missed the frame budget: it stays off this session. */
  private boostFits = true;
  private boostAge = 0;
  private boostFrames = 0;
  private boostSlow = 0;

  constructor(
    private readonly engine: AbstractEngine,
    private readonly preset: QualityPreset,
    options: DynamicResolutionOptions = {},
  ) {
    this._enabled = options.enabled ?? true;
    this.fixedScale = clampScale(options.maxScale ?? 1);
    this.governor = new ResolutionGovernor({
      targetMs: options.targetMs ?? 1000 / 60,
      minScale: Math.min(preset.minRenderScale, this.fixedScale),
      maxScale: this.fixedScale,
    });
    const gpuMs = options.gpuMs ?? (() => null);
    this.observer = engine.onEndFrameObservable.add(() => {
      if (this._enabled) this.governor.update(engine.getDeltaTime(), gpuMs());
      if (this.boost && this.boostFits) this.judgeBoost(engine.getDeltaTime());
      this.apply();
    });

    const canvas = engine.getRenderingCanvas();
    if (canvas) {
      this.cssHeight = canvas.clientHeight;
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver((entries) => {
          const box = entries[entries.length - 1]?.contentRect;
          this.cssHeight = box ? box.height : canvas.clientHeight;
          this.apply();
        });
        this.resizeObserver.observe(canvas);
      }
    }
    this.apply();
  }

  /**
   * While a letter or the sketchbook is read, lift the preset's height cap up
   * to the display's own (at most 2160p): a Medium preset on a Retina screen
   * otherwise upscales handwriting 2x. Reading is a calm moment, so the world
   * behind the page may cost a little more, but only while the frame rate holds:
   * a GPU that misses its budget at the boosted size reads at the preset's
   * (see judgeBoost).
   */
  set readingBoost(on: boolean) {
    if (on === this.boost) return;
    this.boost = on;
    this.boostAge = 0;
    this.boostFrames = 0;
    this.boostSlow = 0;
    this.apply();
  }

  /**
   * The render size while reading: the boosted cap at full scale (see `readingBoost`
   * and `holdAtLeast`). Page and letter textures and the reading layer are sized for
   * it from the start, so the boost itself never makes them repaint or reallocate.
   */
  get readingSize(): { width: number; height: number } {
    const engine = this.engine;
    const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
    if (this.cssHeight === 0)
      return { width: engine.getRenderWidth(), height: engine.getRenderHeight() };
    const native = this.cssHeight * window.devicePixelRatio;
    const cap = this.boostFits
      ? Math.max(this.preset.maxRenderHeight, READING_MAX_HEIGHT)
      : this.preset.maxRenderHeight;
    const height = Math.round(Math.min(native, cap));
    return { width: Math.round(height * aspect), height };
  }

  /** Current render scale relative to the preset's capped height (1 = full). */
  get scale(): number {
    return this._enabled ? this.governor.scale : Math.max(this.fixedScale, this.floor);
  }

  get enabled(): boolean {
    return this._enabled;
  }

  set enabled(value: boolean) {
    this._enabled = value;
    this.apply();
  }

  /** Changes the frame budget (the frame-rate setting) while playing. */
  set targetMs(ms: number) {
    this.governor.targetMs = ms;
  }

  /** Changes the player's resolution setting while playing. */
  set maxScale(scale: number) {
    this.fixedScale = clampScale(scale);
    this.governor.setMaxScale(this.fixedScale);
    // New settings get a new chance at sharp reading.
    this.boostFits = true;
    this.apply();
  }

  /** Starts measuring afresh at the top scale (after loading and warm-up). */
  restart(): void {
    this.governor.reset();
    this.apply();
  }

  /**
   * While text must stay sharp (the sketchbook is open), never drop below this
   * share of the preset's height; `null` releases it. Spike S5: 0.85.
   */
  holdAtLeast(scale: number | null): void {
    const floor = scale ?? 0;
    if (floor === this.floor) return;
    this.floor = floor;
    this.governor.setFloor(scale);
    this.apply();
  }

  dispose(): void {
    this.observer.remove();
    this.resizeObserver?.disconnect();
  }

  /**
   * Counts frames that miss the budget while boosted; past a few in a second, the
   * boost doesn't fit this GPU and is dropped for the session (one resize down on a
   * still page, rather than reading at a stuttering frame rate).
   */
  private judgeBoost(frameMs: number): void {
    // A hidden tab or a debugger pause, not rendering load.
    if (frameMs > 250) return;
    this.boostAge += frameMs;
    if (this.boostAge < BOOST_SETTLE_MS) return;
    this.boostFrames++;
    if (frameMs > this.governor.targetMs * 1.5) this.boostSlow++;
    if (this.boostFrames < BOOST_WINDOW) return;
    if (this.boostSlow > BOOST_SLOW_LIMIT) this.boostFits = false;
    this.boostFrames = 0;
    this.boostSlow = 0;
  }

  private apply(): void {
    const cssHeight = this.cssHeight;
    if (cssHeight === 0) return;
    const nativeHeight = cssHeight * window.devicePixelRatio;
    const cap =
      this.boost && this.boostFits
        ? Math.max(this.preset.maxRenderHeight, READING_MAX_HEIGHT)
        : this.preset.maxRenderHeight;
    const renderHeight = Math.min(nativeHeight, cap) * this.scale;
    // Hardware scaling level = CSS pixels per rendered pixel.
    const level = cssHeight / renderHeight;
    if (Math.abs(level - this.level) > 0.001) {
      this.level = level;
      this.engine.setHardwareScalingLevel(level);
    }
  }
}

function clampScale(scale: number): number {
  return Math.min(1, Math.max(0.5, scale));
}

/**
 * GPU frame time from the engine's timestamp queries, where the browser offers
 * them (Chromium); null elsewhere (Safari), and the governor falls back to frame time.
 */
export function gpuFrameTimer(engine: AbstractEngine): () => number | null {
  const timed = engine as AbstractEngine & {
    captureGPUFrameTime?: (value: boolean) => void;
    getGPUFrameTimeCounter?: () => { current: number };
  };
  if (!engine.getCaps().timerQuery || !timed.captureGPUFrameTime || !timed.getGPUFrameTimeCounter)
    return () => null;
  timed.captureGPUFrameTime(true);
  const counter = timed.getGPUFrameTimeCounter();
  return () => {
    const ns = counter.current;
    return ns > 0 ? ns * 1e-6 : null;
  };
}
