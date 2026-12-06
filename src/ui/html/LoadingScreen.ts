import "./loading.css";
import { t } from "@/data/strings";
import {
  LAMP_RING_CIRCUMFERENCE,
  LOADING_SCENES,
  hurricaneLampSvg,
  selectLoadingNotes,
  type LoadingFieldNote,
  type LoadingSceneTheme,
  type LoadingStage,
} from "./loadingContent";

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
const CANVAS_FRAME_MS = 40; // ~25 fps: silky atmosphere without competing with GLB/WebGPU loading.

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

/** Formats seconds into a 90s VHS camcorder counter (e.g. "SP 0:00:08"). */
export function formatTapeCounter(elapsedSeconds: number): string {
  const s = Math.max(0, Math.floor(elapsedSeconds));
  const hours = Math.floor(s / 3600);
  const mins = String(Math.floor(s / 60) % 60).padStart(2, "0");
  const secs = String(s % 60).padStart(2, "0");
  return `SP ${hours}:${mins}:${secs}`;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  warm: boolean;
}

interface RainStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface SparkEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

/**
 * Clean, minimalist atmospheric loading screen tailored to The Ghost Debt's 1932 Cambodian
 * survival horror and 90s VHS aesthetic. Zero Babylon.js imports so it mounts instantaneously
 * before engine chunks finish downloading.
 */
export class LoadingScreen {
  private root: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private chapterEl: HTMLElement | null = null;
  private labelEl: HTMLElement | null = null;
  private detailEl: HTMLElement | null = null;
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
  private ratio = 0;
  private indeterminate = true;
  private notes: LoadingFieldNote[] = selectLoadingNotes("studio");
  private noteIndex = 0;
  private notePaused = false;
  private reducedMotion = false;
  private visible = false;

  // Pointer-tracked warm kerosene lamplight halo coordinates (0..1 normalized).
  private pointerActive = false;
  private targetLampX = 0.5;
  private targetLampY = 0.4;
  private lampX = 0.5;
  private lampY = 0.4;
  private sparkBoost = 0;
  private lightningFlash = 0;

  // Procedural canvas particle pools & pre-rendered soft glow sprites.
  private motes: DustMote[] = [];
  private rain: RainStreak[] = [];
  private smoke: SmokePuff[] = [];
  private sparks: SparkEmber[] = [];
  private warmSprite: HTMLCanvasElement | null = null;
  private coolSprite: HTMLCanvasElement | null = null;
  private sparkSprite: HTMLCanvasElement | null = null;

  private abort: AbortController | null = null;
  private raf = 0;
  private lastFrameAt = 0;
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
    this.reducedMotion =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

    if (!this.root) {
      this.scene = context.scene ?? "studio";
      this.customPlace = context.place;
      this.stage = context.stage ?? "engine";
      this.ratio = 0;
      this.indeterminate = true;
      this.notes = selectLoadingNotes(this.scene);
      this.noteIndex = 0;
      this.mount();
    } else {
      this.root.classList.remove("loading-leaving");
      this.setContext(context);
    }
    this.visible = true;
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
      this.seedParticles();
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
      this.reducedMotion =
        typeof window !== "undefined" &&
        Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
      this.notes = selectLoadingNotes(this.scene);
      this.noteIndex = 0;
      this.visible = true;
      clearTimeout(this.hideTimer);
      this.mount();
    } else {
      clearTimeout(this.hideTimer);
      this.root.classList.remove("loading-leaving");
      this.visible = true;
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

    if (this.detailEl) {
      // Strip redundant trailing "· XX%" from detail text since the dedicated percentage sits prominently on the right.
      const rawDetail = progress?.detail ?? "";
      const cleanDetail = rawDetail.replace(/\s*·\s*\d+%$/, "").trim();
      this.detailEl.textContent = cleanDetail;
      this.detailEl.hidden = !cleanDetail;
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
    this.sparkBoost = 1;
    if (this.lampBtn) {
      this.lampBtn.classList.remove("sparking");
      void this.lampBtn.offsetWidth;
      this.lampBtn.classList.add("sparking");
      clearTimeout(this.sparkTimer);
      this.sparkTimer = setTimeout(() => this.lampBtn?.classList.remove("sparking"), 580);
    }
    if (this.canvas && !this.reducedMotion) {
      const origin = this.lampCanvasPoint();
      for (let i = 0; i < 12; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
        const speed = 40 + Math.random() * 95;
        this.sparks.push({
          x: origin.x + (Math.random() - 0.5) * 12,
          y: origin.y + (Math.random() - 0.5) * 12,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 22,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.4,
          r: 1.1 + Math.random() * 1.8,
        });
      }
    }
  }

  /** Smoothly fades out and removes the loading screen, cleaning up all timers and listeners. */
  hide(immediate = false): void {
    if (!this.root) return;
    this.visible = false;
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
        <div class="loading-lamp-beam"></div>
        <canvas class="loading-canvas" width="768" height="432"></canvas>
        <div class="ui-tape"></div>
      </div>

      <div class="loading-shell">
        <header class="loading-header">
          <p class="loading-chapter"></p>
          <p class="loading-osd" aria-hidden="true"><span class="loading-osd-dot">●</span> ${t("osd.loading")}</p>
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
        </footer>
      </div>`;

    document.body.appendChild(root);
    this.root = root;
    this.canvas = root.querySelector<HTMLCanvasElement>(".loading-canvas");
    this.chapterEl = root.querySelector<HTMLElement>(".loading-chapter");
    this.labelEl = root.querySelector<HTMLElement>(".loading-label");
    this.detailEl = root.querySelector<HTMLElement>(".loading-detail");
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

    this.bindInteractions();
    this.renderSceneMeta();
    this.renderProgress();
    this.renderNote(false);
    this.seedParticles();
    this.startEffects();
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

    if (!this.reducedMotion) {
      const trackPointer = (event: PointerEvent) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        this.pointerActive = true;
        this.targetLampX = Math.max(0.05, Math.min(0.95, event.clientX / w));
        this.targetLampY = Math.max(0.06, Math.min(0.94, event.clientY / h));
      };
      this.root.addEventListener("pointermove", trackPointer, { passive: true, ...listen });
      this.root.addEventListener("pointerdown", trackPointer, { passive: true, ...listen });
    }
  }

  private renderSceneMeta(): void {
    if (!this.chapterEl) return;
    const meta = LOADING_SCENES[this.scene];
    this.chapterEl.textContent = this.customPlace || t(meta.placeKey);
  }

  private renderProgress(): void {
    const clamped = Math.max(0, Math.min(1, this.ratio));
    const pct = Math.round(clamped * 100);

    if (this.trackEl && this.fillEl) {
      if (this.indeterminate && clamped <= 0.08) {
        this.trackEl.removeAttribute("aria-valuenow");
        this.fillEl.classList.add("indeterminate");
        this.fillEl.style.width = "";
      } else {
        this.trackEl.setAttribute("aria-valuenow", String(pct));
        this.fillEl.classList.remove("indeterminate");
        this.fillEl.style.width = `${(clamped * 100).toFixed(1)}%`;
      }
    }

    if (this.pctEl) {
      this.pctEl.textContent = this.indeterminate && clamped <= 0.08 ? "…" : `${pct}%`;
    }

    if (this.lampArcEl) {
      const visualArc = this.indeterminate ? Math.max(0.08, clamped) : clamped;
      const offset = LAMP_RING_CIRCUMFERENCE * (1 - visualArc);
      this.lampArcEl.setAttribute("stroke-dashoffset", offset.toFixed(2));
    }

    if (this.flameGroupEl) {
      const scale = 0.58 + clamped * 0.48;
      this.flameGroupEl.style.setProperty("--flame-scale", scale.toFixed(3));
    }
    if (this.lampGlowEl) {
      const opacity = 0.34 + clamped * 0.56;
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

  private startEffects(): void {
    this.restartNoteAutoAdvance();

    if (this.reducedMotion) {
      this.drawCanvasFrame(0.016, performance.now() / 1000);
      return;
    }

    this.lastFrameAt = performance.now();
    const tick = (now: number) => {
      if (!this.visible) return;
      if (!document.hidden && now - this.lastFrameAt >= CANVAS_FRAME_MS) {
        const dt = Math.min(0.08, (now - this.lastFrameAt) / 1000);
        this.lastFrameAt = now;
        this.stepLampHalo(dt, now / 1000);
        this.drawCanvasFrame(dt, now / 1000);
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stepLampHalo(dt: number, seconds: number): void {
    if (!this.pointerActive) {
      this.targetLampX = 0.5 + Math.sin(seconds * 0.36) * 0.03;
      this.targetLampY = 0.38 + Math.cos(seconds * 0.3) * 0.025;
    }
    const ease = 1 - Math.exp(-dt * 4.2);
    this.lampX += (this.targetLampX - this.lampX) * ease;
    this.lampY += (this.targetLampY - this.lampY) * ease;
    this.sparkBoost = Math.max(0, this.sparkBoost - dt * 2);

    if (this.root) {
      const flicker =
        1 +
        0.035 * Math.sin(seconds * 7.1) * Math.sin(seconds * 2.7) +
        0.02 * Math.sin(seconds * 13.3) +
        this.sparkBoost * 0.42;
      this.root.style.setProperty("--lamp-x", `${(this.lampX * 100).toFixed(2)}%`);
      this.root.style.setProperty("--lamp-y", `${(this.lampY * 100).toFixed(2)}%`);
      this.root.style.setProperty("--lamp-flicker", flicker.toFixed(3));
    }
  }

  private seedParticles(): void {
    const w = this.canvas?.width ?? 768;
    const h = this.canvas?.height ?? 432;

    const moteCount = this.scene === "taxi" ? 20 : 32;
    this.motes = Array.from({ length: moteCount }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 7,
      vy: -(3.5 + Math.random() * 11),
      r: 0.8 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      warm:
        this.scene !== "pagoda" && this.scene !== "drowned"
          ? Math.random() < 0.78
          : Math.random() < 0.3,
    }));

    const hasRain = this.scene === "taxi" || this.scene === "village" || this.scene === "drowned";
    const rainCount = this.scene === "taxi" ? 42 : hasRain ? 26 : 0;
    this.rain = Array.from({ length: rainCount }, () => ({
      x: Math.random() * (w + 140) - 70,
      y: Math.random() * h,
      len: 14 + Math.random() * 24,
      speed: 230 + Math.random() * 190,
      alpha: 0.06 + Math.random() * 0.11,
    }));

    this.smoke = Array.from({ length: 6 }, (_, i) => ({
      x: (w / 6) * (i + 0.5) + (Math.random() - 0.5) * 55,
      y: h * (0.55 + Math.random() * 0.65),
      vx: (Math.random() - 0.5) * 7,
      vy: -(9 + Math.random() * 12),
      radius: 75 + Math.random() * 90,
      alpha: 0.03 + Math.random() * 0.04,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  private lampCanvasPoint(): { x: number; y: number } {
    const canvas = this.canvas;
    if (!canvas) return { x: 384, y: 170 };
    if (this.lampBtn) {
      const rect = this.lampBtn.getBoundingClientRect();
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      return {
        x: ((rect.left + rect.width * 0.5) / vw) * canvas.width,
        y: ((rect.top + rect.height * 0.48) / vh) * canvas.height,
      };
    }
    return { x: canvas.width * 0.5, y: canvas.height * 0.4 };
  }

  private ensureGlowSprites(): void {
    if (this.warmSprite || typeof document === "undefined") return;
    const makeSprite = (inner: string, mid: string, outer: string): HTMLCanvasElement => {
      const c = document.createElement("canvas");
      c.width = 24;
      c.height = 24;
      const sctx = c.getContext("2d");
      if (sctx) {
        const g = sctx.createRadialGradient(12, 12, 0, 12, 12, 12);
        g.addColorStop(0, inner);
        g.addColorStop(0.4, mid);
        g.addColorStop(1, outer);
        sctx.fillStyle = g;
        sctx.fillRect(0, 0, 24, 24);
      }
      return c;
    };
    this.warmSprite = makeSprite(
      "rgba(255, 226, 168, 1)",
      "rgba(255, 174, 88, 0.42)",
      "rgba(255, 150, 60, 0)",
    );
    this.coolSprite = makeSprite(
      "rgba(220, 236, 248, 0.9)",
      "rgba(176, 206, 228, 0.32)",
      "rgba(150, 188, 212, 0)",
    );
    this.sparkSprite = makeSprite(
      "rgba(255, 248, 216, 1)",
      "rgba(255, 188, 82, 0.62)",
      "rgba(216, 60, 28, 0)",
    );
  }

  private drawCanvasFrame(dt: number, seconds: number): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    this.ensureGlowSprites();

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.scene === "taxi" || this.scene === "village" || this.scene === "drowned") {
      if (this.lightningFlash <= 0 && Math.random() < dt * 0.12) {
        this.lightningFlash = 0.18 + Math.random() * 0.16;
      }
      if (this.lightningFlash > 0.005) {
        ctx.fillStyle = `rgba(180, 205, 228, ${(this.lightningFlash * 0.2).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 1.6);
      }
    }

    const smokeRgb =
      this.scene === "pagoda"
        ? "186, 198, 214"
        : this.scene === "drowned"
          ? "130, 178, 190"
          : this.scene === "taxi"
            ? "156, 174, 186"
            : "224, 196, 164";

    for (const puff of this.smoke) {
      puff.phase += dt * 0.5;
      puff.x += (puff.vx + Math.sin(puff.phase) * 8) * dt;
      puff.y += puff.vy * dt;
      if (puff.y < -puff.radius) {
        puff.y = h + puff.radius * 0.8;
        puff.x = Math.random() * w;
      }
      const grad = ctx.createRadialGradient(puff.x, puff.y, 4, puff.x, puff.y, puff.radius);
      grad.addColorStop(0, `rgba(${smokeRgb}, ${puff.alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${smokeRgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.rain.length) {
      const slant = this.scene === "taxi" ? -0.32 : -0.16;
      ctx.lineWidth = 1;
      for (const drop of this.rain) {
        drop.x += drop.speed * slant * dt;
        drop.y += drop.speed * dt;
        if (drop.y > h + 30) {
          drop.y = -30 - Math.random() * 40;
          drop.x = Math.random() * (w + 180) - 60;
        }
        ctx.strokeStyle = `rgba(210, 224, 232, ${drop.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + drop.len * slant, drop.y + drop.len);
        ctx.stroke();
      }
    }

    const lx = this.lampX * w;
    const ly = this.lampY * h;
    const lampRadius = Math.min(w, h) * 0.52;

    for (const mote of this.motes) {
      mote.phase += dt * 1.3;
      mote.x += (mote.vx + Math.sin(mote.phase) * 6) * dt;
      mote.y += mote.vy * dt;
      if (mote.y < -12) {
        mote.y = h + 12;
        mote.x = Math.random() * w;
      }
      if (mote.x < -12) mote.x = w + 12;
      if (mote.x > w + 12) mote.x = -12;

      const dist = Math.hypot(mote.x - lx, mote.y - ly);
      const proximity = Math.max(0, 1 - dist / lampRadius);
      const shimmer = 0.55 + 0.45 * Math.sin(mote.phase * 1.7 + seconds);
      const alpha = (0.12 + proximity * 0.58) * shimmer;
      const radius = mote.r * (1.7 + proximity * 1.0);
      const sprite = mote.warm ? this.warmSprite : this.coolSprite;
      if (sprite) {
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, mote.x - radius, mote.y - radius, radius * 2, radius * 2);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 110 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const tLeft = 1 - sp.life / sp.maxLife;
      const radius = sp.r * 2.2 * tLeft;
      if (this.sparkSprite) {
        ctx.globalAlpha = tLeft * 0.92;
        ctx.drawImage(this.sparkSprite, sp.x - radius, sp.y - radius, radius * 2, radius * 2);
      }
    }
    ctx.globalAlpha = 1;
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
    this.root?.remove();
    this.root = null;
    this.canvas = null;
    this.chapterEl = null;
    this.labelEl = null;
    this.detailEl = null;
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
    this.sparks = [];
  }
}

/** Shared loading screen instance coordinated across boot (`main.ts`) and `ScreenFade`. */
export const sharedLoadingScreen = new LoadingScreen();
