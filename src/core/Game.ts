import { t, type StringKey } from "@/data/strings";
import { itemMeta, type ItemCategory } from "@/ui/html/satchelCatalog";
import {
  notebookContent as buildNotebookContent,
  type NotebookSnapshot,
} from "@/ui/notebook/notebookContent";
import { FirstPersonHands } from "@/player/FirstPersonHands";
import type { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { keepSurfaceDetail } from "@/render/surfaceDetail";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { EventBus } from "./EventBus";
import { Flags } from "./Flags";
import type { GameEvents } from "./events";
import { enablePhysics } from "./physics";
import { setAreaLoadProgressListener } from "./areaLoader";
import {
  cancelBackgroundPrefetch,
  formatMegabytes,
  nextPrefetchGroups,
  startBackgroundPrefetch,
  type PrefetchStage,
} from "./assetCache";
import type { DeviceProfile } from "@/render/DeviceProfile";
import type { QualityPreset } from "@/render/qualityPresets";
import {
  DEFAULT_GRAPHICS,
  resolveGraphics,
  writeGraphicsSettings,
  type GraphicsSettings,
} from "@/render/graphicsSettings";
import { createPostPipeline, type PostPipeline } from "@/render/renderSetup";
import { ReadingOverlay } from "@/render/ReadingOverlay";
import { DynamicResolution, gpuFrameTimer } from "@/render/DynamicResolution";
import { FramePacer, runRenderLoop } from "@/render/renderLoop";
import { TouchControls } from "@/ui/html/TouchControls";
import { FpsCounter } from "@/ui/html/FpsCounter";
import { readWelcomeSettings, writeWelcomeSettings } from "@/ui/html/welcomeScreen";
import { keepLightBudgets } from "@/render/lightBudget";
import { installClusteredSheenFix } from "@/render/clusteredSheenFix";
import { installSoftLampFalloff } from "@/render/softLampFalloff";
import { renderStallNotice } from "@/ui/html/renderStallNotice";
import { Atmosphere } from "@/render/Atmosphere";
import { WindState } from "@/render/wind";
import { GatedInput, KeyboardMouseInput } from "@/player/InputSource";
import { PlayerController } from "@/player/PlayerController";
import { FallGuard } from "@/player/FallGuard";
import { AudioSystem } from "@/audio/AudioSystem";
import { Footsteps } from "@/audio/Footsteps";
import { PaperSounds, type PaperCue } from "@/audio/PaperSounds";
import { Inventory } from "@/systems/inventory/Inventory";
import { Interaction } from "@/systems/interaction/Interaction";
import { SaveStore } from "@/systems/saves/SaveStore";
import { Sketchbook } from "@/ui/diegetic/Sketchbook";
import { HeldLetter } from "@/ui/diegetic/HeldLetter";
import { loadSketchbookFonts } from "@/ui/diegetic/fonts";
import { SECTIONS } from "@/ui/diegetic/sketchbookContent";
import {
  Hints,
  SatchelPanel,
  SaveIndicator,
  ScreenFade,
  Subtitles,
  type EntrySceneTheme,
  type SatchelAction,
  type SatchelEntry,
} from "@/ui/html/StoryUi";
import { NIGHT_GRADE } from "@/render/nightGrade";
import { ARRIVAL_NOTE } from "@/episodes/ep1/data/arrival";
import { HOUSEHOLD_TALLY_DOC, TAILOR_SLIP_DOC } from "@/episodes/ep1/data/chanthouPuzzle";
import { JOURNAL_B } from "@/episodes/ep1/data/desk";
import { JOURNAL_A } from "@/episodes/ep1/data/investigation";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import { ITEMS } from "@/episodes/ep1/data/items";
import type { ItemInfo } from "@/systems/inventory/Inventory";
import type { SaveData } from "@/systems/saves/SaveData";
import { Checkpoints, checkpointName } from "@/systems/saves/Checkpoints";
import { DocumentReader, type DocumentLabel, type DocumentPage } from "@/ui/html/DocumentReader";
import { NotebookReader } from "@/ui/html/NotebookReader";
import { PauseMenu } from "@/ui/html/PauseMenu";
import { storyClock } from "@/ui/html/StoryUi";
import { PagodaProgress, enterPagoda } from "@/episodes/ep2/PagodaProgress";
import { EP2_SKETCHBOOK, pagodaNotebook } from "@/episodes/ep2/data/notebook";
import { EP2_ITEMS } from "@/episodes/ep2/data/pagoda";
import { VillageProgress, enterVillage } from "@/episodes/ep3/VillageProgress";
import { EP3_SKETCHBOOK, villageNotebook } from "@/episodes/ep3/data/notebook";
import { EP3_ITEMS } from "@/episodes/ep3/data/village";

/** A part of an episode with its own area and script (the prologue, an act). */
interface Section {
  load(): Promise<void>;
  begin(): Promise<void>;
  warmup?(): Promise<void>;
  readonly debugStatus?: string;
}

interface ChosenSection {
  section: Section;
  prefetchStage: PrefetchStage | null;
  scene: EntrySceneTheme;
}

/**
 * Owns the engine, the scene, the shared event bus and flags, the camera and
 * player, the post-processing and the render loop, then hands over to the
 * current episode section. Phase 2: boots straight into the Episode 1 prologue.
 */
export class Game {
  readonly bus = new EventBus<GameEvents>();
  readonly flags = new Flags(this.bus);
  readonly scene: Scene;
  readonly camera: UniversalCamera;
  readonly hands: FirstPersonHands;
  readonly preset: QualityPreset;
  readonly input: KeyboardMouseInput;
  /** What the player controller reads: the keyboard and mouse, as the story allows. */
  readonly gated: GatedInput;
  readonly inventory = new Inventory(this.bus);
  readonly interaction: Interaction;
  readonly notebook: NotebookReader;
  readonly hints = new Hints();
  readonly subtitles = new Subtitles();
  readonly fade = new ScreenFade();
  readonly satchel = new SatchelPanel();
  private readonly satchelItemActions = new Map<string, () => SatchelAction | null>();
  private readonly satchelItemNotes = new Map<string, () => string | null>();
  private readonly satchelReaders = new Map<string, DocumentReader>();
  private readonly saveIndicator = new SaveIndicator();
  readonly saves: SaveStore;
  readonly checkpoints = new Checkpoints(() => this.saves);
  /** Null if the browser refused to create audio. */
  audio: AudioSystem | null = null;
  /** Sora's footsteps; null without audio. */
  footsteps: Footsteps | null = null;
  /** The letter's and the sketchbook's paper; null without audio. */
  paperSounds: PaperSounds | null = null;
  /** Exists once the game has started. */
  sketchbook: Sketchbook | null = null;
  heldLetter: HeldLetter | null = null;
  /** Draws whatever is being read outside the world's post-processing (crisp text). */
  private readingOverlay: ReadingOverlay | null = null;
  private readingLight: PointLight | null = null;
  /** Rendering at the reading resolution (see update). */
  private readingSharp = false;
  private readingAge = 0;
  /** The lamp from the save being resumed, if any (the act restores it). */
  savedLamp: SaveData["lamp"] | null = null;
  resumedSave: SaveData | null = null;
  /** Escape has frozen the game under the pause menu. */
  paused = false;
  /** See showCloseUp. */
  private closeUp: Scene | null = null;
  private itemInspect: { close(returnToSatchel?: boolean): void } | null = null;
  private itemInspectOpening = false;
  private readonly pauseMenu = new PauseMenu();
  private started = false;
  /** A scripted moment has Sora's hands: nothing can be used, opened or read. */
  cutscene = false;
  handsHidden = false;
  episode = 1;
  /** The live threat keeps notebook / inventory menus out of the encounter. */
  threatActive = false;
  hiding = false;
  pipeline!: PostPipeline;
  atmosphere!: Atmosphere;
  player!: PlayerController;
  /** The outdoor wind: sections set its strength, the story its calm and tension. */
  readonly wind = new WindState();
  /** Puts Sora back on solid ground if she ever leaves the world (the area may set walls). */
  readonly fallGuard = new FallGuard();
  private readonly feetNow = new Vector3();
  private resolution!: DynamicResolution;
  private pacer: FramePacer | null = null;
  private touch: TouchControls | null = null;
  private fps: FpsCounter | null = null;
  /** The player's graphics settings now, and as the game loaded (quality and effects need a reload). */
  private graphics: GraphicsSettings;
  private readonly loadedGraphics: GraphicsSettings;
  private readonly targetFps: number;
  private inspection: Vector3 | null = null;
  private inspectionRadius = 0.31;
  private inspectionNarrowest = 0.4;
  private readonly normalFov = (75 * Math.PI) / 180;
  private debugKey = "none";
  private debugHandledKey = "none";
  private debugUse = "none";

  get inspecting(): boolean {
    return this.inspection !== null;
  }

  /** Lean in optically to a small object (no narrower a view than `narrowest`, rad); mouse look and E still work. */
  inspectObject(at: Vector3, radius = 0.31, narrowest = 0.4): void {
    this.inspection = at.clone();
    this.inspectionRadius = radius;
    this.inspectionNarrowest = narrowest;
    this.gated.inspecting = true;
    const from = this.camera.globalPosition;
    const dx = at.x - from.x,
      dz = at.z - from.z;
    this.player.yaw = Math.atan2(dx, dz);
    this.player.pitch = Math.atan2(from.y - at.y, Math.hypot(dx, dz));
  }

  /** Freezes play for a scripted moment: closes the books and satchel, hides hints, releases the mouse. */
  enterCutscene(): void {
    this.cutscene = true;
    this.gated.holdStill = true;
    this.input.clear();
    this.stopInspecting();
    this.itemInspect?.close(false);
    this.closeSketchbook();
    this.satchel.close();
    this.hints.hide();
    document.exitPointerLock();
  }

  stopInspecting(): void {
    this.inspection = null;
    this.gated.inspecting = false;
  }

  constructor(
    private readonly engine: WebGPUEngine,
    readonly device: DeviceProfile,
    saveDatabase?: string,
    options: {
      /** The player's graphics settings; review fixtures leave them at the defaults. */
      graphics?: GraphicsSettings;
      /** On-screen touch controls (phones and tablets). */
      touch?: boolean;
    } = {},
  ) {
    this.saves = new SaveStore(
      (saving, result) => this.saveIndicator.set(saving, result),
      saveDatabase,
    );
    this.graphics = structuredClone(options.graphics ?? DEFAULT_GRAPHICS);
    this.loadedGraphics = structuredClone(this.graphics);
    const resolved = resolveGraphics(this.graphics, device);
    this.preset = resolved.preset;
    // ?fps=max renders every refresh, whatever the setting.
    this.targetFps =
      new URLSearchParams(location.search).get("fps") === "max" ? 0 : resolved.targetFps;
    console.info(
      `[Game] ${this.preset.name} preset · ${device.formFactor} · ${this.targetFps || "display"} fps target`,
    );
    // Before any material compiles: patch clustered sheen WGSL/GLSL and install the lamp's soft falloff.
    installClusteredSheenFix();
    installSoftLampFalloff();
    this.scene = new Scene(engine);
    keepSurfaceDetail(this.scene, this.preset.name);
    this.scene.clearColor = new Color4(0.01, 0.01, 0.012, 1);
    this.scene.skipPointerMovePicking = true;
    keepLightBudgets(this.scene);
    this.camera = new UniversalCamera("eye", new Vector3(0, 1.6, 0), this.scene);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    // Art Bible section 4: 75° by default.
    this.camera.fov = (75 * Math.PI) / 180;
    this.camera.minZ = 0.05;
    this.camera.maxZ = 60;
    this.scene.activeCamera = this.camera;
    this.hands = new FirstPersonHands(this.scene, this.camera);
    const canvas = engine.getRenderingCanvas() as HTMLCanvasElement;
    canvas.tabIndex = 0;
    this.input = new KeyboardMouseInput(canvas, 0.0022);
    if (options.touch) {
      this.input.enableTouch();
      this.hints.touch = true;
    }
    this.gated = new GatedInput(this.input);
    this.interaction = new Interaction(this.scene, this.camera, this.bus);
    this.interaction.announce = (id, emit) =>
      this.hints.prompts(() => this.interaction.focus === id, emit);
    this.notebook = new NotebookReader(this);
    // Ahead of every other key handler: while paused nothing else hears the keyboard,
    // and Escape is weighed before a reader or the wardrobe can take it.
    window.addEventListener("keydown", (e) => this.pauseKey(e), { capture: true });
    window.addEventListener("keydown", (e) => this.press(e));
    // Escape while the mouse is captured releases it before the page sees the key:
    // losing the pointer with nothing open on screen pauses too (and so does alt-tab).
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement || !this.started || this.paused) return;
      setTimeout(() => {
        if (!document.pointerLockElement && !this.paused && !this.cutscene && this.nothingOpen())
          this.pause();
      }, 120);
    });
    // Touch has no pointer lock to lose: switching apps or locking the phone pauses instead.
    document.addEventListener("visibilitychange", () => {
      if (
        document.hidden &&
        this.input.touchEnabled &&
        this.started &&
        !this.paused &&
        (!this.cutscene || !this.gated.holdLook) &&
        this.nothingOpen()
      )
        this.pause();
    });
    // Rotating a phone or tablet to portrait pauses play behind the landscape gate.
    const portraitQuery = window.matchMedia?.("(orientation: portrait)");
    portraitQuery?.addEventListener?.("change", (e) => {
      if (
        e.matches &&
        this.input.touchEnabled &&
        this.started &&
        !this.paused &&
        (!this.cutscene || !this.gated.holdLook) &&
        this.nothingOpen()
      )
        this.pause();
    });
    if (import.meta.env.DEV)
      window.addEventListener(
        "keydown",
        (e) => {
          this.debugKey = `${e.code || "no code"} / ${e.key} repeat=${e.repeat}`;
        },
        { capture: true },
      );
    this.bus.on("interact:use", ({ id }) => {
      this.debugUse = id;
      if (!this.cutscene && !this.hiding) this.hands.animate("reach");
    });
    this.satchel.setCallbacks(
      () => this.finishSatchelClose(true),
      () => this.toggleSatchel(),
    );
    this.bus.on("inventory:changed", ({ count }) => {
      if (this.satchel.isOpen) this.satchel.open(this.satchelEntries());
      this.syncSatchelBadge(count > 0);
    });
  }

  /** Registers a live per-item action shown inside the Satchel inspector (e.g. pour lamp oil). */
  registerSatchelItemAction(itemId: string, resolver: () => SatchelAction | null): () => void {
    this.satchelItemActions.set(itemId, resolver);
    if (this.satchel.isOpen) this.satchel.open(this.satchelEntries());
    return () => {
      if (this.satchelItemActions.get(itemId) === resolver) {
        this.satchelItemActions.delete(itemId);
      }
    };
  }

  /** Registers a live dynamic note for an item in the Satchel inspector (e.g. lamp tank %). */
  registerSatchelItemNote(itemId: string, resolver: () => string | null): () => void {
    this.satchelItemNotes.set(itemId, resolver);
    if (this.satchel.isOpen) this.satchel.open(this.satchelEntries());
    return () => {
      if (this.satchelItemNotes.get(itemId) === resolver) {
        this.satchelItemNotes.delete(itemId);
      }
    };
  }

  /** Refreshes the open Satchel panel when a live item state (like lamp oil) changes. */
  refreshSatchel(): void {
    if (this.satchel.isOpen) this.satchel.open(this.satchelEntries());
  }

  /** Seconds since the last frame, capped so a stall never jumps the world. */
  get deltaSeconds(): number {
    return Math.min(this.engine.getDeltaTime() / 1000, 0.1);
  }

  /** Visual review fixtures can omit audio initialization; normal play enables it. */
  async start({ audio = true }: { audio?: boolean } = {}): Promise<void> {
    this.fade.setLoading(t("loading.engine"), {
      ratio: 0.14,
      detail: t("loading.engine.detail"),
      stage: "engine",
    });
    const [, , , createdAudio] = await Promise.all([
      enablePhysics(this.scene),
      loadSketchbookFonts(),
      this.hands.load(),
      audio
        ? AudioSystem.create(undefined, { hideUnmuteButton: true }).catch((error: unknown) => {
            console.warn("[Game] no audio", error);
            return null;
          })
        : Promise.resolve(null),
    ]);
    this.audio = createdAudio;
    this.audio?.attachListener(this.camera);
    const footstepsPromise = this.audio
      ? Footsteps.load(this.audio, this.bus)
      : Promise.resolve(null);
    if (this.audio)
      void PaperSounds.load(this.audio).then((paper) => {
        this.paperSounds = paper;
      });
    this.resolution = new DynamicResolution(this.engine, this.preset, {
      enabled: this.graphics.dynamicResolution,
      gpuMs: gpuFrameTimer(this.engine),
      targetMs: 1000 / (this.targetFps || 60),
      maxScale: this.graphics.renderScale,
    });
    const { section, prefetchStage, scene } = await this.chooseSection();
    const place = this.resumedSave ? checkpointName(this.resumedSave) : undefined;
    this.fade.setLoading(t("loading.download"), {
      ratio: 0.18,
      stage: "area",
      scene,
      place,
    });
    // Cancel unrelated passive prefetches so the active area gets full bandwidth;
    // in-flight fetches for the active area are promoted to foreground automatically.
    cancelBackgroundPrefetch();
    let lastProgressUpdate = 0;
    setAreaLoadProgressListener((p) => {
      if (p.stage === "downloading") {
        if (p.cached) {
          this.fade.setLoading(t("loading.cached"), {
            ratio: 0.78,
            detail: t("loading.cached.detail", { size: formatMegabytes(p.loaded) }),
            stage: "area",
            scene,
            place,
          });
        } else {
          const now = performance.now();
          const complete = p.total !== null && p.loaded >= p.total;
          if (!complete && now - lastProgressUpdate < 80) return;
          lastProgressUpdate = now;
          if (p.total) {
            const ratio = Math.min(0.78, 0.18 + (p.loaded / p.total) * 0.6);
            const pct = Math.round((p.loaded / p.total) * 100);
            this.fade.setLoading(t("loading.download"), {
              ratio,
              detail: `${formatMegabytes(p.loaded)} / ${formatMegabytes(p.total)} · ${pct}%`,
              stage: "area",
              scene,
              place,
            });
          } else {
            this.fade.setLoading(t("loading.download"), {
              ratio: null,
              detail: t("loading.downloaded", { size: formatMegabytes(p.loaded) }),
              stage: "area",
              scene,
              place,
            });
          }
        }
      } else {
        this.fade.setLoading(t("loading.scene"), {
          ratio: 0.86,
          detail: t("loading.scene.detail"),
          stage: "scene",
          scene,
          place,
        });
      }
    });
    try {
      const [, loadedFootsteps] = await Promise.all([section.load(), footstepsPromise]);
      this.footsteps = loadedFootsteps;
      this.pipeline = createPostPipeline(this.scene, this.camera, this.preset);
      this.atmosphere = new Atmosphere(this.scene, this.pipeline.main, NIGHT_GRADE, this.camera);
      this.createSketchbook();
      if (section.warmup) {
        this.fade.setLoading(t("loading.shaders"), {
          ratio: 0.94,
          detail: t("loading.shaders.detail"),
          stage: "shaders",
          scene,
          place,
        });
        await this.fade.to(1, 0);
        try {
          await this.interaction.beginOutlineWarmup();
          await section.warmup();
        } finally {
          this.interaction.endOutlineWarmup();
        }
      }
      this.releaseStaticCpuMemory();
    } finally {
      setAreaLoadProgressListener(null);
    }
    this.warmReading();
    // Shader compiles during loading and warm-up are not the scene's real cost.
    this.resolution.restart();
    this.fade.setLoading(null);
    if (import.meta.env.DEV) {
      const { PerfOverlay } = await import("@/debug/PerfOverlay");
      new PerfOverlay(this.engine, this.scene, document.body, () => [
        `input diagnostic v1`,
        `key received: ${this.debugKey}`,
        `key handled: ${this.debugHandledKey}`,
        `last use: ${this.debugUse}`,
        `target: ${this.interaction.focus ?? "none"} active=${this.interaction.active}`,
        `page focused=${document.hasFocus()} pointer=${this.input.pointerLocked}`,
        `cutscene=${this.cutscene} reading=${this.gated.reading} satchel=${this.satchel.isOpen}`,
        ...(typeof section.debugStatus === "string" ? [section.debugStatus] : []),
      ]);
    }
    this.scene.onBeforeRenderObservable.add(() => this.update());
    if (this.input.touchEnabled) this.touch = new TouchControls(this.input);
    this.applyGraphics(this.graphics, false);
    void section.begin();
    this.started = true;
    this.scheduleNextChapterPrefetch(prefetchStage);
    // Tear down WebGPU buffers, scene textures, and AudioContext immediately when navigating
    // between chapters so the outgoing chapter's memory never piles up in the renderer process.
    window.addEventListener(
      "pagehide",
      () => {
        cancelBackgroundPrefetch();
        try {
          void (this.audio?.context as AudioContext | undefined)?.close?.();
        } catch {
          /* ignore */
        }
        try {
          if (!this.scene.isDisposed) this.scene.dispose();
        } catch {
          /* ignore */
        }
        try {
          this.engine.dispose();
        } catch {
          /* ignore */
        }
      },
      { once: true },
    );
    // An even frame rate on 120 Hz displays and the frame-rate cap (see FramePacer).
    this.pacer = new FramePacer(this.targetFps);
    this.engine.customAnimationFrameRequester = this.pacer;
    // Paused, the last frame stays on screen and the world stops (scripts run on frame time).
    runRenderLoop(
      this.engine,
      () => {
        if (!this.paused) (this.closeUp ?? this.scene).render();
      },
      renderStallNotice,
    );
  }

  /**
   * Releases redundant CPU-side shadow copies of already-uploaded WebGPU textures (`_buffer`)
   * and frozen non-pickable static geometries (`clearCachedData`) after warmup. Slashes JS heap
   * by ~450–500 MB in large scenes like the Village, eliminating 200 ms V8 Major GC pauses.
   */
  private releaseStaticCpuMemory(): void {
    if (!this.engine.isWebGPU) return;
    let freedTex = 0;
    for (const tex of this.scene.textures) {
      if (
        tex instanceof Texture &&
        !(tex instanceof DynamicTexture) &&
        !(tex instanceof RenderTargetTexture) &&
        tex.isReady()
      ) {
        const internal = tex as unknown as { _buffer?: unknown };
        if (internal._buffer !== null && internal._buffer !== undefined) {
          internal._buffer = null;
          freedTex++;
        }
      }
    }
    let freedGeom = 0;
    for (const geom of this.scene.geometries) {
      if (geom.isDisposed()) continue;
      const meshes = (geom as unknown as { _meshes?: AbstractMesh[] })._meshes;
      if (!meshes || meshes.length === 0) continue;
      let safe = true;
      for (const m of meshes) {
        if (
          m.isDisposed() ||
          m.isPickable ||
          m.skeleton ||
          m.morphTargetManager ||
          !m.isWorldMatrixFrozen ||
          !m.doNotSyncBoundingInfo
        ) {
          safe = false;
          break;
        }
      }
      if (!safe) continue;
      const vbs = geom.getVertexBuffers();
      if (!vbs) continue;
      let allGpu = true;
      for (const vb of Object.values(vbs)) {
        if (!vb || vb.isUpdatable() || !vb.getBuffer()) {
          allGpu = false;
          break;
        }
      }
      const idxBuf = (geom as unknown as { _indexBuffer?: unknown })._indexBuffer;
      if (!allGpu || (geom.getTotalIndices() > 0 && !idxBuf)) continue;
      geom.clearCachedData();
      freedGeom++;
    }
    if (freedTex || freedGeom) {
      console.info(
        `[Game] Released CPU shadow copies: ${freedTex} ready textures, ${freedGeom} static geometries`,
      );
    }
  }

  /** Prefetches the next chapter's packs silently after gameplay settles. */
  private scheduleNextChapterPrefetch(stage: PrefetchStage | null): void {
    if (!stage) return;
    window.setTimeout(() => {
      if (!this.scene.isDisposed) startBackgroundPrefetch(nextPrefetchGroups(stage));
    }, 18000);
  }

  /**
   * Where to start: `?continue` resumes the autosave (the prologue reloads into
   * it at CP1), `?start=act1` jumps there with the starting kit for testing.
   * Each episode section is imported lazily so players only download the JS
   * for the chapter they are actually entering.
   */
  private async chooseSection(): Promise<ChosenSection> {
    const loadPrologue = async (): Promise<ChosenSection> => {
      const { Prologue } = await import("@/episodes/ep1/prologue/Prologue");
      return { section: new Prologue(this), prefetchStage: "ep1-studio", scene: "studio" };
    };
    const loadTaxiRide = async (): Promise<ChosenSection> => {
      const { TaxiRide } = await import("@/episodes/ep1/travel/TaxiRide");
      return { section: new TaxiRide(this), prefetchStage: "ep1-taxi", scene: "taxi" };
    };
    const loadActOne = async (): Promise<ChosenSection> => {
      const { ActOne } = await import("@/episodes/ep1/act1/ActOne");
      return { section: new ActOne(this), prefetchStage: "ep1-village", scene: "village" };
    };
    const loadPagoda = async (): Promise<ChosenSection> => {
      const { WhisperingPagoda } = await import("@/episodes/ep2/WhisperingPagoda");
      return { section: new WhisperingPagoda(this), prefetchStage: "ep2", scene: "pagoda" };
    };
    const loadDrownedVillage = async (): Promise<ChosenSection> => {
      const { DrownedVillage } = await import("@/episodes/ep3/DrownedVillage");
      return { section: new DrownedVillage(this), prefetchStage: null, scene: "drowned" };
    };

    const params = new URLSearchParams(location.search);
    if (params.get("start") === "ep3" || params.get("episode") === "3") {
      const current = (await this.saves.load("autosave")).save;
      if (current?.episode === 3) {
        this.restore(current);
        await this.checkpoints.load(current);
        return loadDrownedVillage();
      }
      const previous =
        current?.episode === 2 && current.flags["ep2.complete"] === true
          ? current
          : (await this.saves.load("episode2")).save;
      if (previous?.episode === 2 && previous.flags["ep2.complete"] === true) {
        await this.saves.save("episode2", previous);
        this.restore(enterVillage(previous));
        return loadDrownedVillage();
      }
      if (import.meta.env.DEV && params.get("start") === "ep3") {
        this.episode = 3;
        this.flags.set("ep3.preview", true);
        this.flags.set("ep3.checkpoint", "CP0");
        for (const [item, n] of Object.entries({
          satchel: 1,
          sketchbook: 1,
          lamp: 1,
          matches: 12,
          oil: 3,
        }))
          this.inventory.add(item, n);
        return loadDrownedVillage();
      }
      throw new Error("Complete Episode 2 before entering The Drowned Village.");
    }
    // Production handoff requires a real completed Episode 1 save.
    if (params.get("start") === "ep2" || params.get("episode") === "2") {
      const current = (await this.saves.load("autosave")).save;
      if (current?.episode === 2) {
        this.restore(current);
        await this.checkpoints.load(current);
        return loadPagoda();
      }
      const previous =
        current?.episode === 1 && current.flags["ep1.complete"] === true
          ? current
          : (await this.saves.load("episode1")).save;
      if (previous?.episode === 1 && previous.flags["ep1.complete"] === true) {
        // Archive the completion before the pagoda writes its own first checkpoint.
        await this.saves.save("episode1", previous);
        this.restore(enterPagoda(previous));
        return loadPagoda();
      }
      if (import.meta.env.DEV && params.get("start") === "ep2") {
        this.episode = 2;
        this.flags.set("ep2.preview", true);
        this.flags.set("ep2.checkpoint", "CP0");
        for (const [item, n] of Object.entries({
          satchel: 1,
          sketchbook: 1,
          lamp: 1,
          matches: 10,
          oil: 2,
        }))
          this.inventory.add(item, n);
        return loadPagoda();
      }
      throw new Error("Complete Episode 1 before entering The Whispering Pagoda.");
    }
    const resumed = params.has("continue") ? (await this.saves.load("autosave")).save : null;
    if (resumed) {
      this.restore(resumed);
      await this.checkpoints.load(resumed);
      if (resumed.episode === 3) return loadDrownedVillage();
      if (resumed.episode === 2) return loadPagoda();
      if (resumed.flags["ep1.travel.pending"] === true) return loadTaxiRide();
      if (resumed.checkpoint === "CP0") return loadPrologue();
      // Recover saves created by an earlier direct `?start=taxi` test that lacked the studio kit.
      if (!this.inventory.has("lamp")) this.seedActOneKit();
    } else if (params.get("start") === "taxi") {
      // Straight into the taxi ride from its first second, as the studio hands over to it
      // (testing the drive without playing the prologue; a reload starts it again).
      this.seedActOneKit();
      this.flags.set("ep1.travel.pending", true);
      this.flags.set("ep1.travel.elapsed", 0);
      return loadTaxiRide();
    } else if (params.get("start") === "act1") {
      this.flags.set("ep1.checkpoint", "CP1");
      this.seedActOneKit();
    } else return loadPrologue();
    return loadActOne();
  }

  /** Gives Sora the studio packing kit for direct `?start=taxi` / `?start=act1` testing. */
  private seedActOneKit(): void {
    for (const [item, n] of Object.entries({
      satchel: 1,
      sketchbook: 1,
      matches: 10,
      lamp: 1,
      letters: 1,
    })) {
      const missing = n - this.inventory.count(item);
      if (missing > 0) this.inventory.add(item, missing);
    }
    if (!this.flags.get<string>("sketchbook.written", "")) {
      this.flags.set("sketchbook.written", "SB-01");
    }
  }

  /** Optional scene-level instant checkpoint retry handler (avoids full page/GLB reload). */
  retryHandler: ((saved: SaveData) => Promise<boolean>) | null = null;
  /** Puts a save's story state back (the area and position come from its checkpoint). */
  private restore(save: SaveData): void {
    this.resumedSave = save;
    this.episode = save.episode;
    this.flags.load(save.flags);
    this.flags.set(`ep${save.episode}.checkpoint`, save.checkpoint);
    this.flags.set(`ep${save.episode}.clock`, save.clock);
    this.inventory.load(save.inventory);
    this.savedLamp = save.lamp;
  }

  /** Death retries restore the last safe snapshot, not the state at the catch. */
  async retryFromCheckpoint(): Promise<void> {
    this.cutscene = true;
    this.threatActive = false;
    this.gated.holdStill = true;
    this.gated.holdLook = true;
    this.stopInspecting();
    this.sketchbook?.close();
    this.satchel.close();
    this.hints.hide();
    document.exitPointerLock();
    await this.fade.to(1, 0.5);
    const last = this.checkpoints.last;
    let failed = false;
    let restoredSave: SaveData | undefined;
    while (true) {
      await this.fade.show({
        title: t(failed ? "caught.retryFailed" : "caught.title"),
        body: failed
          ? t("caught.retryFailed.body")
          : last
            ? t("caught.body", { place: checkpointName(last) })
            : t("caught.body.none"),
        button: t("caught.retry"),
      });
      try {
        restoredSave = await this.checkpoints.prepareRetry();
        break;
      } catch {
        failed = true;
      }
    }
    if (this.retryHandler) {
      try {
        if (await this.retryHandler(restoredSave)) return;
      } catch (err) {
        console.warn("[Game] In-place checkpoint retry failed, falling back to reload:", err);
      }
    }
    const url = new URL(location.href);
    url.searchParams.set("continue", "");
    url.searchParams.delete("start");
    url.searchParams.delete("episode");
    location.replace(url.toString());
  }

  /** Puts Sora at `feet`, facing `yaw`. */
  spawnPlayer(feet = Vector3.Zero(), yaw = 0): void {
    this.player = new PlayerController(this.scene, this.camera, this.gated, feet, this.bus);
    this.player.yaw = yaw;
    this.player.headBobEnabled = this.graphics.headBob;
    this.player.scareShake = this.graphics.scareShake;
    this.fallGuard.reset(feet);
  }

  /**
   * Applies the graphics settings that can change while playing: resolution,
   * dynamic resolution, frame rate, camera motion and the frame-rate readout.
   * Quality and effects are saved for the next load (they shape loading itself).
   * `save` is off at start: fixtures and `?quality=` must not overwrite the player's choices.
   */
  applyGraphics(next: GraphicsSettings, save = true): void {
    this.graphics = structuredClone(next);
    if (save) writeGraphicsSettings(this.graphics);
    const resolved = resolveGraphics(this.graphics, this.device);
    const fps = new URLSearchParams(location.search).get("fps") === "max" ? 0 : resolved.targetFps;
    if (this.resolution) {
      this.resolution.maxScale = resolved.maxScale;
      this.resolution.enabled = resolved.dynamicResolution;
      this.resolution.targetMs = 1000 / (fps || 60);
    }
    if (this.pacer) this.pacer.targetFps = fps;
    if (this.player) {
      this.player.headBobEnabled = this.graphics.headBob;
      this.player.scareShake = this.graphics.scareShake;
    }
    if (this.graphics.showFps && !this.fps) this.fps = new FpsCounter(this.engine);
    if (!this.graphics.showFps && this.fps) {
      this.fps.dispose();
      this.fps = null;
    }
  }

  /**
   * Raises the letter and opens the sketchbook for a few frames behind the loading
   * screen, at the reading resolution. The first time each is read otherwise builds
   * the reading layer's GPU pipelines (~60 ms) and paints into fresh page canvases and
   * textures (~35 ms) in the middle of play. Unheard, and put away at once after.
   */
  private warmReading(): void {
    const overlay = this.readingOverlay;
    const letter = this.heldLetter;
    const book = this.sketchbook;
    if (!overlay || !letter || !book) return;
    const sound = [letter.onPaper, book.onPaper] as const;
    letter.onPaper = book.onPaper = null;
    this.resolution.holdAtLeast(1);
    this.resolution.readingBoost = true;
    overlay.setActive(true);
    const frames = (count: number, update: () => void) => {
      for (let i = 0; i < count; i++) {
        update();
        overlay.update();
        this.scene.render();
      }
    };
    try {
      letter.show({
        label: t("letter.label"),
        title: t("letter.title"),
        text: t("letter.text"),
        page: 0,
        total: 1,
        continued: false,
        more: false,
      });
      // Sora's hands hold both, and are drawn into the reading layer with them.
      frames(6, () => {
        letter.update(1);
        this.hands.update(0.25, false, null, 0, null, letter.root);
      });
      letter.hide(true);
      book.open();
      frames(6, () => {
        book.update(1);
        this.hands.update(0.25, false, book.book.root, 0, null, null);
      });
      book.close(true);
      frames(4, () => this.hands.update(0.25, false, null, 0, null, null));
    } finally {
      overlay.setActive(false);
      this.resolution.readingBoost = false;
      this.resolution.holdAtLeast(null);
      [letter.onPaper, book.onPaper] = sound;
    }
  }

  /**
   * The sketchbook in Sora's hands (S5), lit evenly. Its pages start at 1024px and are
   * re-fitted to their size on screen when the book opens (see textureFit).
   */
  private createSketchbook(): void {
    const height = 1024;
    const sketchbook = new Sketchbook(
      this.scene,
      this.episode === 3 ? EP3_SKETCHBOOK : this.episode === 2 ? EP2_SKETCHBOOK : EP1_SKETCHBOOK,
      height,
      this.camera,
      (written) => this.notebookContent(written),
    );
    this.sketchbook = sketchbook;
    const written = this.flags.get<string>("sketchbook.written", "");
    if (written) sketchbook.restore(written.split(","));
    const heldLetter = new HeldLetter(this.scene, this.camera);
    this.heldLetter = heldLetter;
    const paper = (cue: PaperCue) => this.paperSounds?.play(cue);
    sketchbook.onPaper = paper;
    heldLetter.onPaper = paper;
    const readingHeight = () => this.resolution.readingSize.height;
    sketchbook.readingHeight = readingHeight;
    heldLetter.readingHeight = readingHeight;
    DocumentReader.setPresenter(heldLetter);
    this.scene.onDisposeObservable.addOnce(() => {
      DocumentReader.setPresenter(null);
      heldLetter.dispose();
    });
    const diegeticMeshes = [...sketchbook.book.meshes, ...heldLetter.meshes];
    const overlay = new ReadingOverlay(this.scene, this.camera, this.pipeline.main);
    overlay.readingSize = () => this.resolution.readingSize;
    overlay.own([
      ...new Set([
        ...diegeticMeshes,
        ...sketchbook.book.root.getChildMeshes(false),
        ...heldLetter.root.getChildMeshes(false),
      ]),
    ]);
    this.readingOverlay = overlay;
    this.scene.onDisposeObservable.addOnce(() => {
      overlay.dispose();
      if (this.readingOverlay === overlay) this.readingOverlay = null;
    });
    // Drawn after the room with its own depth, so the book and held letter never sink into a wall.
    sketchbook.book.setRenderingGroup(1);
    this.scene.setRenderingAutoClearDepthStencil(1, true, true, true);
    // Distant camera-parented warm key + soft ambient fill keep both leaves evenly lit
    // and razor-sharp without close-range circular white hotspots washing out the ink.
    const reading = new PointLight("reading_light", new Vector3(-0.42, 0.58, -0.82), this.scene);
    reading.parent = this.camera;
    reading.diffuse = new Color3(1, 0.89, 0.74);
    reading.intensity = 1.48;
    reading.range = 6;
    reading.includedOnlyMeshes = diegeticMeshes;
    this.readingLight = reading;
    const ambient = new HemisphericLight(
      "reading_ambient",
      new Vector3(0.15, 0.8, -0.5),
      this.scene,
    );
    ambient.diffuse = new Color3(0.95, 0.88, 0.76);
    ambient.groundColor = new Color3(0.28, 0.22, 0.16);
    ambient.intensity = 0.28;
    ambient.includedOnlyMeshes = diegeticMeshes;
    for (const light of this.scene.lights)
      if (light !== reading && light !== ambient) light.excludedMeshes.push(...diegeticMeshes);
  }

  private update(): void {
    this.guardFall();
    const eye = this.camera.globalPosition;
    this.wind.update(this.deltaSeconds, eye.x, eye.z);
    if (this.wind.push && this.player) {
      this.wind.push.x = this.feetNow.x;
      this.wind.push.z = this.feetNow.z;
    }
    if (
      this.notebook.isOpen &&
      (this.cutscene || this.threatActive || this.hiding || this.satchel.isOpen)
    )
      this.notebook.close();
    const book = this.sketchbook;
    if ((this.threatActive || this.hiding || this.satchel.isOpen) && book?.isRaised)
      this.closeSketchbook();
    // Reading resolution, from the moment the page has settled in Sora's hands until it
    // is put away. Changing the render size reallocates every full-screen target and the
    // canvas (~100-150 ms once the GPU has let go of the old ones), so it happens on a
    // still frame, never while the page is still rising. The pages are already painted
    // for it (readingHeight), so it costs no repaint.
    const settled = (book?.isOpen ?? false) || (this.heldLetter?.isSettled ?? false);
    const visible = (book?.isVisible ?? false) || (this.heldLetter?.isVisible ?? false);
    this.readingSharp = visible && (settled || this.readingSharp);
    this.holdResolution(this.readingSharp || this.inspecting ? 1.0 : null);
    this.resolution.readingBoost = this.readingSharp;
    book?.update(this.deltaSeconds);
    this.heldLetter?.update(this.deltaSeconds);
    if (this.readingLight && (book?.isVisible || this.heldLetter?.isVisible)) {
      this.readingAge += this.deltaSeconds;
      const flicker =
        1 +
        0.018 * Math.sin(this.readingAge * 8.7) * Math.sin(this.readingAge * 3.3) +
        0.01 * Math.sin(this.readingAge * 14.3);
      this.readingLight.intensity = 1.48 * flicker;
    }
    this.notebook.update(this.deltaSeconds);
    if (book?.isOpen || book?.isBusy) this.stopInspecting();
    const reading = (book?.isVisible ?? false) || (this.heldLetter?.isVisible ?? false);
    this.readingOverlay?.setActive(reading);
    this.readingOverlay?.update();
    const distance = this.inspection
      ? Vector3.Distance(this.camera.globalPosition, this.inspection)
      : 0;
    const fov = this.inspection
      ? Math.max(
          this.inspectionNarrowest,
          Math.min(
            1.2,
            2 *
              Math.atan(
                (this.inspectionRadius *
                  Math.max(1, this.engine.getRenderWidth() / this.engine.getRenderHeight())) /
                  distance,
              ),
          ),
        )
      : this.normalFov;
    // Lands exactly on the target, so the projection stops being rebuilt every frame.
    const nextFov =
      this.camera.fov + (fov - this.camera.fov) * (1 - Math.exp(-this.deltaSeconds * 8));
    this.camera.fov = Math.abs(fov - nextFov) < 1e-5 ? fov : nextFov;
    this.gated.reading = this.notebook.isOpen || ((book?.isVisible || book?.isBusy) ?? false);
    this.interaction.active =
      !this.cutscene && !this.hiding && !this.gated.reading && !this.satchel.isOpen;
    this.interaction.update();
    const documentOpen = DocumentReader.anyOpen;
    const letterRoot = this.heldLetter?.isVisible ? this.heldLetter.root : null;
    this.hands.update(
      this.deltaSeconds,
      this.cutscene ||
        this.handsHidden ||
        this.hiding ||
        this.satchel.isOpen ||
        (documentOpen && !letterRoot) ||
        this.notebook.isOpen,
      book?.book.root ?? null,
      this.player?.speed ?? 0,
      book?.turnState ?? null,
      letterRoot,
    );
    this.touch?.update({
      playing: !this.cutscene && !this.paused,
      lookOnly: this.cutscene && !this.gated.holdLook && !this.paused,
      bookRaised: book?.isRaised ?? false,
      episode: this.episode,
      hasTarget: this.interaction.focus !== null && !this.cutscene && !this.paused,
      canRefill: this.episode === 1 && this.inventory.has("oil"),
    });
    this.syncSatchelBadge(false);
  }

  /** Back to the last solid footing, behind a brief black, if Sora has dropped out of the world. */
  private guardFall(): void {
    if (!this.player) return;
    const feet = this.player.feetToRef(this.feetNow);
    const respawn = this.fallGuard.update(this.deltaSeconds, feet, this.player.supported);
    if (!respawn) return;
    console.warn(
      `[Game] fell out of the world at ${feet.toString()}; back to ${respawn.toString()}`,
    );
    this.player.teleport(respawn, this.player.yaw);
    void this.fade.to(1, 0).then(() => this.fade.to(0, 0.8));
  }

  /** No book, satchel, reader, title card or entry screen is open over the game. */
  private nothingOpen(): boolean {
    const book = this.sketchbook;
    return (
      !(book?.isVisible || book?.isBusy) &&
      !this.notebook.isOpen &&
      !this.satchel.isOpen &&
      !this.itemInspect &&
      !this.itemInspectOpening &&
      !document.querySelector(
        ".document-reader:not([hidden]), .story-fade.waiting, .story-card.shown, .resolution:not([hidden]), .vp-overlay:not([hidden]), .gl-screen, .gp-screen",
      )
    );
  }

  private pauseKey(e: KeyboardEvent): void {
    if (this.paused) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === "Escape" && !e.repeat) this.pauseMenu.back();
      return;
    }
    if (e.code !== "Escape" || e.repeat || !this.started) return;
    // Escape first steps back out of whatever has Sora's attention.
    if (this.inspecting || this.hiding || !this.nothingOpen()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.pause();
  }

  /** Freezes the world, its sound and its story timing under the pause menu. */
  pause(): void {
    if (this.paused || !this.started) return;
    this.paused = true;
    storyClock.paused = true;
    this.input.clear();
    this.stopInspecting();
    void (this.audio?.context as AudioContext | undefined)?.suspend?.();
    document.exitPointerLock();
    const last = this.checkpoints.last;
    const ep1Clock = this.episode === 1 ? this.flags.get<string>("ep1.clock", "") : "";
    this.pauseMenu.open({
      resume: () => this.resume(),
      restart: last
        ? () => {
            void this.checkpoints
              .prepareRetry()
              .then(async (saved) => {
                if (this.retryHandler) {
                  this.paused = false;
                  storyClock.paused = false;
                  this.pauseMenu.close();
                  void (this.audio?.context as AudioContext | undefined)?.resume?.();
                  await this.fade.to(1, 0.35);
                  if (await this.retryHandler(saved)) return;
                }
                this.reload(true);
              })
              .catch(() => this.reload(true));
          }
        : null,
      quit: () => this.reload(false),
      clock: ep1Clock ? t("pause.clock", { time: ep1Clock }) : undefined,
      settings: {
        graphics: structuredClone(this.graphics),
        loaded: this.loadedGraphics,
        device: this.device,
        sensitivity: this.input.sensitivity,
        invertY: this.input.invertY,
        touch: this.input.touchEnabled,
        onGraphics: (graphics) => this.applyGraphics(graphics),
        onLook: (sensitivity, invertY) => {
          this.input.sensitivity = sensitivity;
          this.input.invertY = invertY;
          writeWelcomeSettings({ ...readWelcomeSettings(), sensitivity, invertY });
        },
      },
    });
  }

  resume(): void {
    if (!this.paused) return;
    this.pauseMenu.close();
    this.paused = false;
    storyClock.paused = false;
    this.input.clear();
    void (this.audio?.context as AudioContext | undefined)?.resume?.();
    this.engine.getRenderingCanvas()?.focus({ preventScroll: true });
    // The Resume click or key is a fresh gesture: take the mouse back at once.
    if (!this.cutscene || !this.gated.holdLook) void this.input.lockPointer();
  }

  /** Back to the last checkpoint (`?continue`), or to the title screen. */
  private reload(toCheckpoint: boolean): void {
    const url = new URL(location.href);
    url.searchParams.delete("start");
    if (toCheckpoint) url.searchParams.set("continue", "");
    else url.searchParams.delete("continue");
    location.replace(url.toString());
  }

  /** E uses, Tab / I opens the satchel, Q the sketchbook; A/D and 1–5 turn its pages. */
  private press(e: KeyboardEvent): void {
    if (import.meta.env.DEV) this.debugHandledKey = `${e.code || "no code"} / ${e.key}`;
    if (e.code === "Tab") e.preventDefault();
    if (e.repeat) return;
    if (["Escape", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyI", "Tab"].includes(e.code))
      this.stopInspecting();
    const book = this.sketchbook;
    if (e.code === "KeyE" && this.interaction.use()) this.hints.performed("hint.use");
    if (this.itemInspect || this.itemInspectOpening) return;
    if (e.code === "Tab" || e.code === "KeyI") {
      if (e.code === "KeyI" && (this.cutscene || this.gated.reading || DocumentReader.anyOpen))
        return;
      e.preventDefault();
      this.toggleSatchel();
      return;
    }
    if (e.code === "Escape" && this.satchel.isOpen) {
      e.preventDefault();
      this.closeSatchel(true);
      return;
    }
    if (e.code === "KeyQ") {
      e.preventDefault();
      this.toggleSketchbook();
      return;
    }
    if (e.code === "Escape" && book?.isVisible) {
      e.preventDefault();
      this.closeSketchbook(true);
      return;
    }
    if (e.code === "KeyR" && book?.isRaised) {
      e.preventDefault();
      this.notebook.show();
      return;
    }
    if (!book?.isRaised) return;
    if (e.code === "KeyA" || e.code === "ArrowLeft") book.turn(-1);
    if (e.code === "KeyD" || e.code === "ArrowRight") book.turn(1);
    const digit = Number(e.code.replace("Digit", ""));
    if (e.code.startsWith("Digit") && digit >= 1 && digit <= SECTIONS.length)
      book.goToSection(SECTIONS[digit - 1].id);
  }

  toggleSatchel(): void {
    if (
      this.cutscene ||
      this.threatActive ||
      this.hiding ||
      this.itemInspect ||
      this.itemInspectOpening ||
      DocumentReader.anyOpen ||
      !this.inventory.has("satchel")
    )
      return;
    this.hints.performed("hint.satchel");
    this.closeSketchbook();
    if (this.satchel.isOpen) return this.closeSatchel(true);
    this.input.clear();
    document.exitPointerLock();
    this.satchel.open(this.satchelEntries());
  }

  closeSatchel(relock = false): void {
    if (!this.satchel.isOpen) return;
    this.satchel.close();
    this.finishSatchelClose(relock);
  }

  private finishSatchelClose(relock: boolean): void {
    this.input.clear();
    const canvas = this.engine.getRenderingCanvas();
    canvas?.focus({ preventScroll: true });
    this.syncSatchelBadge(false);
    if (
      relock &&
      !this.cutscene &&
      !this.hiding &&
      !this.threatActive &&
      !DocumentReader.anyOpen &&
      !this.notebook.isOpen &&
      !this.sketchbook?.isVisible
    ) {
      void this.input.lockPointer();
    }
  }

  private syncSatchelBadge(pulse: boolean): void {
    const visible =
      this.started &&
      !this.paused &&
      !this.cutscene &&
      !this.threatActive &&
      !this.hiding &&
      !this.input.touchEnabled &&
      this.inventory.has("satchel") &&
      this.nothingOpen();
    const itemCount = visible ? this.satchelEntryCount() : 0;
    this.satchel.updateBadge(itemCount, visible, pulse);
  }

  private satchelEntryCount(): number {
    const items: Record<string, ItemInfo> = { ...ITEMS, ...EP2_ITEMS, ...EP3_ITEMS };
    return this.inventory.list().filter(([id]) => Boolean(items[id])).length;
  }

  private openSatchelDocument(
    key: string,
    pages: readonly DocumentPage[],
    label: DocumentLabel,
  ): void {
    this.satchel.close();
    let reader = this.satchelReaders.get(key);
    if (!reader) {
      reader = new DocumentReader(pages, label);
      this.satchelReaders.set(key, reader);
    }
    reader.show(0, () => this.finishSatchelClose(true));
  }

  private resolveSatchelItemAction(id: string): SatchelAction | undefined {
    const custom = this.satchelItemActions.get(id)?.();
    if (custom) return custom;
    if (id === "sketchbook" && this.sketchbook) {
      return {
        label: t("satchel.action.openBook"),
        enabled: !this.threatActive && !this.hiding && !this.cutscene,
        perform: () => {
          this.satchel.close();
          this.toggleSketchbook();
        },
      };
    }
    if (id === "sok_journal") {
      return {
        label: t("satchel.action.read"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument("sok_journal", JOURNAL_A, {
            en: "Uncle Sok’s Hidden Journal",
            km: "សៀវភៅកំណត់ហេតុពូសុខ",
          }),
      };
    }
    if (id === "sok_journal_b") {
      return {
        label: t("satchel.action.read"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument("sok_journal_b", JOURNAL_B, {
            en: "Uncle Sok’s Final Instructions",
            km: "កំណត់ត្រាចុងក្រោយរបស់ពូសុខ",
          }),
      };
    }
    if (id === "tailor_slip") {
      return {
        label: t("satchel.action.read"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument("tailor_slip", TAILOR_SLIP_DOC, {
            en: "Tailor’s Receipt · 1920",
            km: "បង្កាន់ដៃហាងកាត់ដេរ · ១៩២០",
          }),
      };
    }
    if (id === "household_tally") {
      return {
        label: t("satchel.action.read"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument("household_tally", HOUSEHOLD_TALLY_DOC, {
            en: "Household Account Book · 1920",
            km: "សៀវភៅបញ្ជីផ្ទះ · ១៩២០",
          }),
      };
    }
    if (id === "torn_drawing_half") {
      return {
        label: t("satchel.action.inspect"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument(
            "torn_drawing_half",
            [
              {
                title: t("satchel.tornDrawing.title"),
                text: t("satchel.tornDrawing.text"),
              },
            ],
            () => t("satchel.tornDrawing.title"),
          ),
      };
    }
    if (id === "letters" && this.flags.get("ep1.arrival.noteRead", false)) {
      return {
        label: t("satchel.action.read"),
        enabled: true,
        perform: () =>
          this.openSatchelDocument("arrival_note", ARRIVAL_NOTE, {
            en: "Yay Mey’s Instructions",
            km: "ពាក្យផ្ដាំរបស់យាយម៉ី",
          }),
      };
    }
    return undefined;
  }

  toggleSketchbook(): void {
    if (this.sketchbook?.isRaised || this.notebook.isOpen) {
      this.closeSketchbook(true);
      return;
    }
    if (
      this.cutscene ||
      this.threatActive ||
      this.hiding ||
      !this.sketchbook ||
      !this.inventory.has("sketchbook")
    )
      return;
    this.hints.performed("hint.sketchbook");
    this.satchel.close();
    this.input.clear();
    this.sketchbook.open("now");
    document.exitPointerLock();
  }

  closeSketchbook(relock = false): void {
    this.notebook.back();
    this.sketchbook?.close(this.threatActive || this.hiding || this.cutscene);
    this.input.clear();
    this.gated.notebook = false;
    const canvas = this.engine.getRenderingCanvas();
    canvas?.focus({ preventScroll: true });
    if (relock && !this.cutscene && !this.hiding && !this.threatActive && !this.satchel.isOpen)
      void this.input.lockPointer();
  }

  notebookContent(
    written: ReadonlySet<string> = this.sketchbook?.written ?? new Set<string>(),
  ): NotebookSnapshot {
    const last = this.checkpoints.last;
    const checkpoint = last
      ? `Last checkpoint: ${String(last.flags["checkpoint.location"] ?? last.checkpoint)} · ${last.clock}`
      : this.flags.get("ep1.checkpoint", "CP0") === "CP0"
        ? "Your first checkpoint will be recorded at the writing desk."
        : "Save at the spirit house beyond the front-right corner of the compound fence. Reach it from the front gate.";
    if (this.episode === 3)
      return villageNotebook(
        new VillageProgress(this.flags, this.inventory),
        this.player?.feet ?? Vector3.Zero(),
        last?.episode === 3 ? checkpoint : "The next checkpoint is at Pa Lok’s raft.",
      );
    if (this.episode === 2)
      return pagodaNotebook(
        new PagodaProgress(this.flags, this.inventory),
        this.player?.feet ?? Vector3.Zero(),
        last?.episode === 2 ? checkpoint : "The next checkpoint is at Sophal’s kuti.",
      );
    return buildNotebookContent(
      this.flags,
      this.inventory,
      written,
      this.player?.feet ?? Vector3.Zero(),
      checkpoint,
    );
  }

  private async openSatchelItem3d(id: string): Promise<void> {
    if (
      this.cutscene ||
      this.threatActive ||
      this.hiding ||
      this.itemInspect ||
      this.itemInspectOpening
    )
      return;
    const items: Record<string, ItemInfo> = { ...ITEMS, ...EP2_ITEMS, ...EP3_ITEMS };
    const info = items[id];
    if (!info) return;
    const count = this.inventory.count(id);
    const meta = itemMeta(id);
    const categoryKeys: Record<ItemCategory, StringKey> = {
      supplies: "satchel.cat.supplies",
      keys: "satchel.cat.keys",
      offerings: "satchel.cat.offerings",
      notes: "satchel.cat.notes",
    };
    this.itemInspectOpening = true;
    this.satchel.close();
    this.input.clear();
    document.exitPointerLock();
    try {
      const { ItemInspectScreen } = await import("@/ui/inspect/ItemInspectScreen");
      if (this.cutscene || this.threatActive || this.hiding || this.scene.isDisposed) return;
      this.itemInspect = new ItemInspectScreen(this.engine, {
        itemId: id,
        name: info.name,
        categoryLabel: t(categoryKeys[meta.category]),
        count,
        note: this.satchelItemNotes.get(id)?.() ?? info.note?.replace("{n}", String(count)),
        usage: meta.usage,
        show: (scene) => this.showCloseUp(scene),
        onClose: (returnToSatchel) => {
          this.itemInspect = null;
          if (
            returnToSatchel &&
            !this.cutscene &&
            !this.threatActive &&
            !this.hiding &&
            this.inventory.has("satchel")
          ) {
            this.satchel.open(this.satchelEntries(), true);
          } else {
            this.finishSatchelClose(true);
          }
        },
      });
    } finally {
      this.itemInspectOpening = false;
    }
  }

  private satchelEntries(): SatchelEntry[] {
    const items: Record<string, ItemInfo> = { ...ITEMS, ...EP2_ITEMS, ...EP3_ITEMS };
    return this.inventory
      .list()
      .filter(([id]) => items[id])
      .map(([id, n]) => ({
        id,
        name: items[id].name,
        count: n,
        note: this.satchelItemNotes.get(id)?.() ?? items[id].note?.replace("{n}", String(n)),
        action: this.resolveSatchelItemAction(id),
        inspect3d: () => void this.openSatchelItem3d(id),
      }));
  }

  /** Lights the volumetric fog should glow around. */
  addFlameLights(...lights: PointLight[]): void {
    this.pipeline.fog?.lights.push(...lights);
  }

  /**
   * Draws something held close to the eyes (the gate's lock) in place of the world, as sharp as
   * the display allows. The world waits, as it does under the pause menu; null brings it back.
   */
  showCloseUp(scene: Scene | null): void {
    this.closeUp = scene;
    this.holdResolution(scene ? 1 : null);
    this.resolution.readingBoost = scene !== null;
  }

  /** While text must stay sharp (the sketchbook), hold the render scale up (S5). */
  holdResolution(scale: number | null): void {
    this.resolution.holdAtLeast(scale);
  }
}
