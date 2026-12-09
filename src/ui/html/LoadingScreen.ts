import "./loading.css";
import { WELCOME_SETTINGS_KEY, t, type StringKey } from "@/data/strings";
import { LoadingAmbience } from "@/audio/LoadingAmbience";
import {
  LAMP_RING_CIRCUMFERENCE,
  LOADING_SCENES,
  hurricaneLampSvg,
  selectLoadingNotes,
  type LoadingFieldNote,
  type LoadingSceneTheme,
  type LoadingStage,
} from "./loadingContent";
import { ATMOSPHERE_HEIGHT, ATMOSPHERE_WIDTH, LoadingAtmosphere } from "./loadingAtmosphere";
import type { AtmosphereMessage } from "./loadingCanvas.worker";

export type { LoadingSceneTheme, LoadingStage };

export interface LoadingScreenContext {
  scene?: LoadingSceneTheme;
  /** Optional custom location subtitle (e.g. checkpoint name when continuing a save). */
  place?: string;
  stage?: LoadingStage;
}

export interface LoadingScreenProgress {
  ratio: number | null;
  detail?: string;
  stage?: LoadingStage;
  scene?: LoadingSceneTheme;
  place?: string;
}

const STAGE_ORDER: readonly LoadingStage[] = ["engine", "area", "scene", "shaders"];
const NOTE_INTERVAL_MS = 7200;
const CANVAS_FRAME_MS = 40; // Main-thread fallback only: ~25 fps of soft light and smoke.
/** Seconds without any sign of progress before the screen says it is still working. */
const STALL_HINT_AFTER = 5;

/** Computes a monotonic 0..1 visual progress value so multi-file loads never snap backward. */
export function resolveMonotonicRatio(
  current: number,
  incoming: number | null,
  stage?: LoadingStage,
): number {
  if (incoming !== null && Number.isFinite(incoming)) {
    const clamped = Math.max(0, Math.min(1, incoming));
    return Math.max(current, clamped);
  }
  const floorByStage: Record<LoadingStage, number> = {
    engine: 0.08,
    area: 0.18,
    scene: 0.84,
    shaders: 0.94,
  };
  return stage ? Math.max(current, floorByStage[stage]) : current;
}

/**
 * How far the shown percentage may drift ahead of the last real report during a long, silent
 * stage. Each ceiling stays under the next stage's first report, so the number never has to
 * wait for reality to catch up, and a known-size download only ever leads its bytes slightly.
 */
export function creepCeiling(stage: LoadingStage, target: number, indeterminate: boolean): number {
  const ceiling: Record<LoadingStage, number> = {
    engine: 0.17,
    area: indeterminate ? 0.6 : Math.min(0.78, target + 0.03),
    scene: 0.925,
    shaders: 0.985,
  };
  return Math.max(target, ceiling[stage]);
}

/**
 * Moves the shown percentage one frame: it glides quickly up to each real report, then keeps
 * inching, ever more slowly, towards `ceiling`, so a stage that reports nothing for twenty
 * seconds still visibly moves. It never goes backwards.
 */
export function stepDisplayedRatio(
  display: number,
  target: number,
  ceiling: number,
  dt: number,
): number {
  let next = display;
  if (next < target) {
    next += (target - next) * (1 - Math.exp(-dt * 7));
    if (target - next < 0.0005) next = target;
  } else if (next < ceiling) {
    next += (ceiling - next) * (1 - Math.exp(-dt / 14));
  }
  return Math.max(display, Math.min(1, next));
}

/** Formats seconds into a 90s VHS camcorder counter (e.g. "SP 0:00:08"). */
export function formatTapeCounter(elapsedSeconds: number): string {
  const s = Math.max(0, Math.floor(elapsedSeconds));
  const hours = Math.floor(s / 3600);
  const mins = String(Math.floor(s / 60) % 60).padStart(2, "0");
  const secs = String(s % 60).padStart(2, "0");
  return `SP ${hours}:${mins}:${secs}`;
}

/** The reassurance shown when a stage has gone quiet for a while. */
export function stallHintKey(stage: LoadingStage): StringKey {
  if (stage === "shaders") return "loading.stall.shaders";
  if (stage === "area") return "loading.stall.download";
  if (stage === "scene") return "loading.stall.scene";
  return "loading.stall.generic";
}

function soundWanted(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(WELCOME_SETTINGS_KEY) ?? "null") as {
      sound?: unknown;
    } | null;
    return saved?.sound !== false;
  } catch {
    return true;
  }
}

/** The backdrop's controls, whether it is drawn by the worker or on this thread. */
interface Backdrop {
  send(message: AtmosphereMessage): void;
  /** Main-thread fallback only: draws a frame when due. */
  tick?(now: number): void;
  stop(): void;
}

/**
 * Clean, minimalist atmospheric loading screen tailored to The Ghost Debt's 1932 Cambodian
 * survival horror and 90s VHS aesthetic. Zero Babylon.js imports so it mounts instantaneously
 * before engine chunks finish downloading.
 *
 * It is built never to look frozen: the smoke, rain and lamplight are drawn on a worker
 * thread that keeps moving while the main thread is blocked; fog, the progress shimmer and
 * the tape blink are compositor-only CSS animations; the percentage glides between reports
 * and inches on through silent stages; and after a few quiet seconds it says it is still
 * working. A slow dread bed ("The Long Wait") plays under it.
 */
export class LoadingScreen {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private chapterEl: HTMLElement | null = null;
  private counterEl: HTMLElement | null = null;
  private labelEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
  private stallEl: HTMLElement | null = null;
  private pctEl: HTMLElement | null = null;
  private trackEl: HTMLElement | null = null;
  private fillEl: HTMLElement | null = null;
  private lampBtn: HTMLButtonElement | null = null;
  private lampArcEl: SVGCircleElement | null = null;
  private flameGroupEl: SVGGElement | null = null;
  private lampGlowEl: SVGCircleElement | null = null;
  private noteWrapEl: HTMLElement | null = null;
  private noteTitleEl: HTMLElement | null = null;
  private noteBodyEl: HTMLElement | null = null;
  private noteCountEl: HTMLElement | null = null;

  private scene: LoadingSceneTheme = "studio";
  private customPlace: string | undefined;
  private stage: LoadingStage = "engine";
  /** The latest real progress (monotonic). */
  private ratio = 0;
  /** What the bar and percentage show: eased towards `ratio`, creeping during silences. */
  private displayRatio = 0;
  private indeterminate = true;
  private notes: LoadingFieldNote[] = selectLoadingNotes("studio");
  private noteIndex = 0;
  private notePaused = false;
  private reducedMotion = false;
  private visible = false;

  private shownAt = 0;
  private lastActivityAt = 0;
  private lastSignature = "";
  private lastFrameAt = 0;
  private shownPct = -1;
  private shownSecond = -1;
  private stallShown: StringKey | null = null;

  private backdrop: Backdrop | null = null;
  private ambience: LoadingAmbience | null = null;
  private abort: AbortController | null = null;
  private raf = 0;
  private noteTimer: ReturnType<typeof setTimeout> | undefined;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private sparkTimer: ReturnType<typeof setTimeout> | undefined;

  get isVisible(): boolean {
    return this.visible;
  }

  get currentScene(): LoadingSceneTheme {
    return this.scene;
  }

  get currentNoteIndex(): number {
    return this.noteIndex;
  }

  get totalNotes(): number {
    return this.notes.length;
  }

  /** Mounts and displays the loading screen (reusing the existing instance if already shown). */
  show(context: LoadingScreenContext = {}): void {
    clearTimeout(this.hideTimer);
    this.reducedMotion = prefersReducedMotion();

    if (!this.root) {
      this.scene = context.scene ?? "studio";
      this.customPlace = context.place;
      this.stage = context.stage ?? "engine";
      this.ratio = 0;
      this.displayRatio = 0;
      this.indeterminate = true;
      this.notes = selectLoadingNotes(this.scene);
      this.noteIndex = 0;
      this.visible = true;
      this.mount();
    } else {
      this.revive();
      this.setContext(context);
    }
    this.renderSceneMeta();
    this.renderProgress();
  }

  /** Updates the chapter/scene theme or location subtitle without interrupting progress. */
  setContext(context: LoadingScreenContext): void {
    let sceneChanged = false;
    if (context.scene && context.scene !== this.scene) {
      this.scene = context.scene;
      sceneChanged = true;
    }
    if (context.place !== undefined) {
      this.customPlace = context.place;
    }
    if (context.stage) {
      this.advanceStage(context.stage);
    }
    if (!this.root) return;
    if (sceneChanged) {
      this.root.dataset.scene = this.scene;
      const previousId = this.notes[this.noteIndex]?.id;
      this.notes = selectLoadingNotes(this.scene);
      const preserved = previousId ? this.notes.findIndex((n) => n.id === previousId) : -1;
      this.noteIndex = preserved >= 0 ? preserved : 0;
      this.backdrop?.send({ type: "scene", scene: this.scene });
      this.renderNote(false);
    }
    this.renderSceneMeta();
  }

  /** Updates the status text, detail telemetry, progress percentage, and optional scene context. */
  update(message: string, progress?: LoadingScreenProgress): void {
    const incomingStage = progress?.stage;
    const hasProgress = progress !== undefined;
    const rawRatio = progress?.ratio ?? null;

    if (!this.root) {
      this.scene = progress?.scene ?? "studio";
      this.customPlace = progress?.place;
      this.stage = incomingStage ?? "engine";
      this.indeterminate = !hasProgress || rawRatio === null;
      this.ratio = resolveMonotonicRatio(0, rawRatio, this.stage);
      this.displayRatio = 0;
      this.reducedMotion = prefersReducedMotion();
      this.notes = selectLoadingNotes(this.scene);
      this.noteIndex = 0;
      this.visible = true;
      clearTimeout(this.hideTimer);
      this.mount();
    } else {
      this.revive();
      if (progress?.scene || progress?.place !== undefined || incomingStage) {
        this.setContext({
          scene: progress?.scene,
          place: progress?.place,
          stage: incomingStage,
        });
      }
      if (incomingStage) this.advanceStage(incomingStage);
      this.indeterminate = !hasProgress || rawRatio === null;
      this.ratio = resolveMonotonicRatio(this.ratio, rawRatio, this.stage);
    }

    if (this.labelEl) this.labelEl.textContent = message;

    // Strip redundant trailing "· XX%" from detail text since the dedicated percentage sits prominently on the right.
    const cleanDetail = (progress?.detail ?? "").replace(/\s*·\s*\d+%$/, "").trim();
    if (this.detailEl) {
      this.detailEl.textContent = cleanDetail;
      this.detailEl.hidden = !cleanDetail;
    }

    // Any change at all (a new step, more megabytes, a higher ratio) counts as a sign of life.
    const signature = `${message}|${cleanDetail}|${this.ratio.toFixed(3)}|${this.stage}`;
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      this.lastActivityAt = performance.now();
    }

    this.renderSceneMeta();
    this.renderProgress();
  }

  /** Switches to the next or previous survival/folklore note. */
  stepNote(delta: number): void {
    if (!this.notes.length) return;
    this.noteIndex = (this.noteIndex + delta + this.notes.length) % this.notes.length;
    this.renderNote(true);
    this.restartNoteAutoAdvance();
  }

  /** Jumps directly to a specific field note index. */
  selectNote(index: number): void {
    if (!this.notes.length) return;
    const clamped = ((index % this.notes.length) + this.notes.length) % this.notes.length;
    if (clamped === this.noteIndex) return;
    this.noteIndex = clamped;
    this.renderNote(true);
    this.restartNoteAutoAdvance();
  }

  /** Triggers a subtle match-strike spark burst on the centerpiece hurricane lamp. */
  sparkLamp(): void {
    if (this.lampBtn) {
      this.lampBtn.classList.remove("sparking");
      void this.lampBtn.offsetWidth;
      this.lampBtn.classList.add("sparking");
      clearTimeout(this.sparkTimer);
      this.sparkTimer = setTimeout(() => this.lampBtn?.classList.remove("sparking"), 580);
    }
    if (!this.reducedMotion) {
      const origin = this.lampScreenPoint();
      this.backdrop?.send({ type: "spark", x: origin.x, y: origin.y });
    }
    this.ambience?.strike();
  }

  /** Smoothly fades out and removes the loading screen, cleaning up all timers and listeners. */
  hide(immediate = false): void {
    if (!this.root) return;
    this.visible = false;
    this.ambience?.dispose(immediate ? 0.35 : undefined);
    this.ambience = null;
    this.stopEffects();
    const node = this.root;
    node.classList.add("loading-leaving");
    const delay = immediate || this.reducedMotion ? 0 : 340;
    clearTimeout(this.hideTimer);
    if (delay === 0) {
      this.teardown();
    } else {
      this.hideTimer = setTimeout(() => this.teardown(), delay);
    }
  }

  /** Brings back a screen that was asked to hide but has not finished fading out. */
  private revive(): void {
    clearTimeout(this.hideTimer);
    this.root?.classList.remove("loading-leaving");
    if (this.visible) return;
    this.visible = true;
    this.bindInteractions();
    this.startAudio();
    this.startEffects();
  }

  private advanceStage(next: LoadingStage): void {
    const currentIdx = STAGE_ORDER.indexOf(this.stage);
    const nextIdx = STAGE_ORDER.indexOf(next);
    if (nextIdx > currentIdx) this.stage = next;
  }

  private mount(): void {
    const root = document.createElement("div");
    root.className = "loading-screen";
    root.dataset.scene = this.scene;
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "polite");
    root.setAttribute("aria-busy", "true");

    root.innerHTML = `
      <div class="loading-stage-bg" aria-hidden="true">
        <div class="loading-backdrop"></div>
        <div class="loading-scene-tint"></div>
        <div class="loading-fog loading-fog-far"></div>
        <canvas class="loading-canvas" width="${ATMOSPHERE_WIDTH}" height="${ATMOSPHERE_HEIGHT}"></canvas>
        <div class="loading-fog loading-fog-near"></div>
        <div class="loading-vignette"></div>
        <div class="ui-tape"></div>
      </div>

      <div class="loading-shell">
        <header class="loading-header">
          <p class="loading-chapter"></p>
          <p class="loading-osd" aria-hidden="true"><span class="loading-osd-dot">●</span> ${t("osd.loading")} <span class="loading-osd-counter">${formatTapeCounter(0)}</span></p>
        </header>

        <main class="loading-center">
          <button type="button" class="loading-lamp-button" aria-label="${t("loading.lamp.spark")}">
            ${hurricaneLampSvg()}
          </button>

          <section class="loading-note" aria-label="${t("loading.notes.label")}">
            <div class="loading-note-rule" aria-hidden="true"></div>
            <div class="loading-note-body">
              <h2 class="loading-note-title"></h2>
              <p class="loading-note-text"></p>
            </div>
            <div class="loading-note-nav">
              <button type="button" class="loading-note-arrow" data-dir="-1" aria-label="${t("loading.notes.prev")}">‹</button>
              <span class="loading-note-count"></span>
              <button type="button" class="loading-note-arrow" data-dir="1" aria-label="${t("loading.notes.next")}">›</button>
            </div>
          </section>
        </main>

        <footer class="loading-footer">
          <div class="loading-status-row">
            <div class="loading-status-meta">
              <p class="loading-label">${t("loading.engine")}</p>
              <p class="loading-detail" hidden></p>
            </div>
            <p class="loading-pct" aria-hidden="true"></p>
          </div>
          <div class="loading-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100">
            <div class="loading-progress-fill indeterminate">
              <span class="loading-progress-head" aria-hidden="true"></span>
            </div>
          </div>
          <p class="loading-stall" aria-live="off"></p>
        </footer>
      </div>`;

    document.body.appendChild(root);
    this.root = root;
    this.canvas = root.querySelector<HTMLCanvasElement>(".loading-canvas");
    this.chapterEl = root.querySelector<HTMLElement>(".loading-chapter");
    this.counterEl = root.querySelector<HTMLElement>(".loading-osd-counter");
    this.labelEl = root.querySelector<HTMLElement>(".loading-label");
    this.detailEl = root.querySelector<HTMLElement>(".loading-detail");
    this.stallEl = root.querySelector<HTMLElement>(".loading-stall");
    this.pctEl = root.querySelector<HTMLElement>(".loading-pct");
    this.trackEl = root.querySelector<HTMLElement>(".loading-progress");
    this.fillEl = root.querySelector<HTMLElement>(".loading-progress-fill");
    this.lampBtn = root.querySelector<HTMLButtonElement>(".loading-lamp-button");
    this.lampArcEl = root.querySelector<SVGCircleElement>(".loading-lamp-arc");
    this.flameGroupEl = root.querySelector<SVGGElement>(".loading-flame-group");
    this.lampGlowEl = root.querySelector<SVGCircleElement>(".loading-lamp-glow");
    this.noteWrapEl = root.querySelector<HTMLElement>(".loading-note");
    this.noteTitleEl = root.querySelector<HTMLElement>(".loading-note-title");
    this.noteBodyEl = root.querySelector<HTMLElement>(".loading-note-text");
    this.noteCountEl = root.querySelector<HTMLElement>(".loading-note-count");

    const now = performance.now();
    this.shownAt = now;
    this.lastActivityAt = now;
    this.lastSignature = "";
    this.shownPct = -1;
    this.shownSecond = -1;
    this.stallShown = null;

    this.bindInteractions();
    this.renderSceneMeta();
    this.renderProgress();
    this.renderNote(false);
    this.startBackdrop();
    this.startAudio();
    this.startEffects();
  }

  /** Starts the dread bed; mount usually runs inside the Start click, which lets it play. */
  private startAudio(): void {
    this.ambience?.dispose(0.2);
    const ambience = new LoadingAmbience(soundWanted());
    this.ambience = ambience;
    ambience.setVisible(!document.hidden);
    void ambience.unlock();
  }

  /** Hands the canvas to a worker so it keeps animating through main-thread stalls. */
  private startBackdrop(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    if (
      !this.reducedMotion &&
      typeof Worker !== "undefined" &&
      typeof canvas.transferControlToOffscreen === "function"
    ) {
      try {
        const offscreen = canvas.transferControlToOffscreen();
        const worker = new Worker(new URL("./loadingCanvas.worker.ts", import.meta.url), {
          type: "module",
        });
        const init: AtmosphereMessage = { type: "init", canvas: offscreen, scene: this.scene };
        worker.postMessage(init, [offscreen]);
        const stop = () => {
          worker.postMessage({ type: "stop" } satisfies AtmosphereMessage);
          setTimeout(() => worker.terminate(), 100);
        };
        worker.addEventListener("error", () => {
          // The worker could not start (blocked or failed to load): draw here instead, on a
          // fresh canvas, since the old one now belongs to the dead worker.
          if (this.backdrop?.stop !== stop) return;
          worker.terminate();
          const fresh = canvas.cloneNode() as HTMLCanvasElement;
          canvas.replaceWith(fresh);
          this.canvas = fresh;
          this.backdrop = this.mainThreadBackdrop(fresh);
        });
        this.backdrop = { send: (message) => worker.postMessage(message), stop };
        return;
      } catch {
        // Fall through to drawing on this thread.
      }
    }
    this.backdrop = this.mainThreadBackdrop(canvas);
  }

  private mainThreadBackdrop(canvas: HTMLCanvasElement): Backdrop {
    const atmosphere = new LoadingAtmosphere();
    atmosphere.setScene(this.scene);
    const ctx = canvas.getContext("2d");
    let visible = true;
    let last = performance.now();
    if (ctx && this.reducedMotion) atmosphere.frame(ctx, 0.016);
    return {
      send: (message) => {
        switch (message.type) {
          case "scene":
            atmosphere.setScene(message.scene);
            break;
          case "pointer":
            atmosphere.setPointer(message.x, message.y);
            break;
          case "spark":
            atmosphere.spark(message.x, message.y);
            break;
          case "progress":
            atmosphere.setProgress(message.ratio);
            break;
          case "visible":
            visible = message.visible;
            last = performance.now();
            break;
          default:
            break;
        }
      },
      tick: (now) => {
        if (!ctx || !visible || this.reducedMotion || now - last < CANVAS_FRAME_MS) return;
        const dt = Math.min(0.08, (now - last) / 1000);
        last = now;
        atmosphere.frame(ctx, dt);
      },
      stop: () => undefined,
    };
  }

  private bindInteractions(): void {
    if (!this.root) return;
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    const listen = { signal: abort.signal };

    this.lampBtn?.addEventListener("click", () => this.sparkLamp(), listen);

    this.root.addEventListener(
      "click",
      (event) => {
        const target = event.target as HTMLElement;
        const navBtn = target.closest<HTMLButtonElement>(".loading-note-arrow");
        if (navBtn) {
          this.stepNote(Number(navBtn.dataset.dir) || 1);
          return;
        }
        if (target.closest(".loading-note-body")) {
          this.stepNote(1);
        }
      },
      listen,
    );

    const setPaused = (paused: boolean) => {
      this.notePaused = paused;
      if (paused) {
        clearTimeout(this.noteTimer);
      } else {
        this.restartNoteAutoAdvance();
      }
    };
    this.noteWrapEl?.addEventListener("pointerenter", () => setPaused(true), listen);
    this.noteWrapEl?.addEventListener("pointerleave", () => setPaused(false), listen);
    this.noteWrapEl?.addEventListener("focusin", () => setPaused(true), listen);
    this.noteWrapEl?.addEventListener(
      "focusout",
      (e) => {
        const related = e.relatedTarget as Node | null;
        if (!related || !this.noteWrapEl?.contains(related)) setPaused(false);
      },
      listen,
    );

    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.visible || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === "ArrowRight") {
          event.preventDefault();
          this.stepNote(1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          this.stepNote(-1);
        }
      },
      listen,
    );

    // Browsers that held the music back get another try at each press.
    const retryAudio = () => {
      if (this.visible && this.ambience && !this.ambience.started) void this.ambience.unlock();
    };
    window.addEventListener("pointerdown", retryAudio, listen);
    window.addEventListener("keydown", retryAudio, listen);

    document.addEventListener(
      "visibilitychange",
      () => {
        const shown = !document.hidden;
        this.backdrop?.send({ type: "visible", visible: shown });
        this.ambience?.setVisible(shown);
        if (shown) retryAudio();
      },
      listen,
    );

    if (!this.reducedMotion) {
      const trackPointer = (event: PointerEvent) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        this.backdrop?.send({ type: "pointer", x: event.clientX / w, y: event.clientY / h });
      };
      this.root.addEventListener("pointermove", trackPointer, { passive: true, ...listen });
      this.root.addEventListener("pointerdown", trackPointer, { passive: true, ...listen });
      this.root.addEventListener(
        "pointerleave",
        () => this.backdrop?.send({ type: "pointer", x: null, y: 0 }),
        listen,
      );
    }
  }

  private renderSceneMeta(): void {
    if (!this.chapterEl) return;
    const meta = LOADING_SCENES[this.scene];
    this.chapterEl.textContent = this.customPlace || t(meta.placeKey);
  }

  private renderProgress(): void {
    if (this.reducedMotion) this.displayRatio = Math.max(this.displayRatio, this.ratio);
    const shown = Math.max(0, Math.min(1, this.displayRatio));
    const pct = Math.round(shown * 100);
    const waiting = this.indeterminate && shown <= 0.08;

    if (this.trackEl && this.fillEl) {
      if (waiting) {
        this.trackEl.removeAttribute("aria-valuenow");
        this.fillEl.classList.add("indeterminate");
        this.fillEl.style.transform = "";
      } else {
        this.trackEl.setAttribute("aria-valuenow", String(Math.round(this.ratio * 100)));
        this.fillEl.classList.remove("indeterminate");
        this.fillEl.style.transform = `translate3d(${(shown * 100 - 100).toFixed(2)}%, 0, 0)`;
      }
    }

    const pctKey = waiting ? -2 : pct;
    if (this.pctEl && pctKey !== this.shownPct) {
      this.shownPct = pctKey;
      this.pctEl.textContent = waiting ? "…" : `${pct}%`;
    }

    if (this.lampArcEl) {
      const visualArc = this.indeterminate ? Math.max(0.08, shown) : shown;
      const offset = LAMP_RING_CIRCUMFERENCE * (1 - visualArc);
      this.lampArcEl.setAttribute("stroke-dashoffset", offset.toFixed(2));
    }

    if (this.flameGroupEl) {
      const scale = 0.58 + shown * 0.48;
      this.flameGroupEl.style.setProperty("--flame-scale", scale.toFixed(3));
    }
    if (this.lampGlowEl) {
      const opacity = 0.34 + shown * 0.56;
      this.lampGlowEl.style.opacity = opacity.toFixed(2);
    }
  }

  private renderNote(animate: boolean): void {
    const note = this.notes[this.noteIndex];
    if (!note) return;

    if (animate && this.noteWrapEl && !this.reducedMotion) {
      this.noteWrapEl.classList.remove("note-swap");
      void this.noteWrapEl.offsetWidth;
      this.noteWrapEl.classList.add("note-swap");
    }

    if (this.noteTitleEl) this.noteTitleEl.textContent = t(note.titleKey);
    if (this.noteBodyEl) this.noteBodyEl.textContent = t(note.bodyKey);
    if (this.noteCountEl) {
      const cur = String(this.noteIndex + 1).padStart(2, "0");
      const total = String(this.notes.length).padStart(2, "0");
      this.noteCountEl.textContent = `${cur} / ${total}`;
    }
  }

  private restartNoteAutoAdvance(): void {
    clearTimeout(this.noteTimer);
    if (this.reducedMotion || this.notePaused || this.notes.length <= 1) return;
    this.noteTimer = setTimeout(() => {
      if (this.visible && !this.notePaused && !document.hidden) {
        this.stepNote(1);
      } else {
        this.restartNoteAutoAdvance();
      }
    }, NOTE_INTERVAL_MS);
  }

  /** The main-thread heartbeat: eases the percentage, ticks the tape counter, spots stalls. */
  private startEffects(): void {
    this.restartNoteAutoAdvance();
    this.lastFrameAt = performance.now();
    const tick = (now: number) => {
      if (!this.visible) return;
      const dt = Math.min(0.25, (now - this.lastFrameAt) / 1000);
      this.lastFrameAt = now;
      this.stepFrame(now, dt);
      this.backdrop?.tick?.(now);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stepFrame(now: number, dt: number): void {
    const before = this.displayRatio;
    const ceiling = creepCeiling(this.stage, this.ratio, this.indeterminate);
    this.displayRatio = this.reducedMotion
      ? Math.max(this.displayRatio, this.ratio)
      : stepDisplayedRatio(this.displayRatio, this.ratio, ceiling, dt);
    if (this.displayRatio !== before) {
      this.renderProgress();
      if (Math.abs(this.displayRatio - before) > 0.002 || this.displayRatio === this.ratio) {
        this.backdrop?.send({ type: "progress", ratio: this.displayRatio });
      }
    }

    const second = Math.floor((now - this.shownAt) / 1000);
    if (second !== this.shownSecond && this.counterEl) {
      this.shownSecond = second;
      this.counterEl.textContent = formatTapeCounter(second);
    }

    const quiet = (now - this.lastActivityAt) / 1000;
    const hint = quiet >= STALL_HINT_AFTER ? stallHintKey(this.stage) : null;
    if (hint !== this.stallShown && this.stallEl) {
      this.stallShown = hint;
      if (hint) this.stallEl.textContent = t(hint);
      this.stallEl.classList.toggle("shown", hint !== null);
    }
  }

  private lampScreenPoint(): { x: number; y: number } {
    if (this.lampBtn) {
      const rect = this.lampBtn.getBoundingClientRect();
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      return {
        x: (rect.left + rect.width * 0.5) / vw,
        y: (rect.top + rect.height * 0.48) / vh,
      };
    }
    return { x: 0.5, y: 0.4 };
  }

  private stopEffects(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    clearTimeout(this.noteTimer);
    clearTimeout(this.sparkTimer);
    this.abort?.abort();
    this.abort = null;
  }

  private teardown(): void {
    this.stopEffects();
    this.backdrop?.stop();
    this.backdrop = null;
    this.root?.remove();
    this.root = null;
    this.canvas = null;
    this.chapterEl = null;
    this.counterEl = null;
    this.labelEl = null;
    this.detailEl = null;
    this.stallEl = null;
    this.pctEl = null;
    this.trackEl = null;
    this.fillEl = null;
    this.lampBtn = null;
    this.lampArcEl = null;
    this.flameGroupEl = null;
    this.lampGlowEl = null;
    this.noteWrapEl = null;
    this.noteTitleEl = null;
    this.noteBodyEl = null;
    this.noteCountEl = null;
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}

/** Shared loading screen instance coordinated across boot (`main.ts`) and `ScreenFade`. */
export const sharedLoadingScreen = new LoadingScreen();
