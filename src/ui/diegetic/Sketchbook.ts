import { bookTurnFrame, readingFrame, type BookTurnState } from "./bookMotion";
import type { NotebookSnapshot } from "../notebook/notebookContent";
import type { Scene } from "@babylonjs/core/scene";
import type { Node } from "@babylonjs/core/node";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BookModel, type PageSlot } from "./BookModel";
import { PagePainter } from "./PagePainter";
import type { SectionId, SketchbookData } from "./sketchbookContent";

export type BookHit = { kind: "tab"; section: SectionId } | { kind: "turn"; direction: -1 | 1 };

const OPEN_SECONDS = 0.6;
const FLIP_SECONDS = 1.05;
const WRITE_SECONDS = 1.6;

/** Held pose relative to the camera: lowered at the hip (closed) and raised to read (open). */
const POSE = {
  closed: { position: new Vector3(0.07, -0.42, 0.34), tilt: 1.1 },
  open: { position: new Vector3(-0.006, -0.045, 0.33), tilt: 0.2 },
};

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

interface Flip {
  from: number;
  to: number;
  t: number;
}

/**
 * Sora's sketchbook in her hands (Controls and Interface, section 5): opens at
 * the newest entry, turns pages, jumps to a section by its ribbon tab, and
 * writes new entries in as the player watches. The game keeps running.
 */
export class Sketchbook {
  readonly book: BookModel;
  readonly painter: PagePainter;
  readonly written = new Set<string>();
  spread = 0;
  /** Milliseconds spent painting each page texture (for the spike's budget check). */
  readonly paintMs: number[] = [];
  /** Painting cost of the last page turn, all textures together. */
  lastTurnMs = 0;

  private opening = 0;
  private age = 0;
  private insets = { top: 64, bottom: 80 };
  private wantOpen = false;
  private flip: Flip | null = null;
  private readonly queue: number[] = [];
  private writing: { entryId: string; t: number } | null = null;
  private newest: string | null = null;
  private snapshot: NotebookSnapshot | null = null;
  private presentationHidden = false;
  private spreadDirty = false;
  private pointerTarget = { x: 0, y: 0 };
  private pointerTilt = { x: 0, y: 0 };
  private cssHeight = 0;
  private resizeObserver: ResizeObserver | null = null;
  private writePaintTimer = 0;

  constructor(
    scene: Scene,
    private readonly data: SketchbookData,
    textureHeight: number,
    holder: Node,
    private readonly content?: (written: ReadonlySet<string>) => NotebookSnapshot,
  ) {
    this.painter = new PagePainter(data, textureHeight);
    this.book = new BookModel(scene, this.painter.textureWidth, textureHeight);
    this.book.root.parent = holder;
    const canvas = scene.getEngine().getRenderingCanvas();
    if (canvas) {
      this.cssHeight = canvas.clientHeight;
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver((entries) => {
          const box = entries[entries.length - 1]?.contentRect;
          this.cssHeight = box ? box.height : canvas.clientHeight;
        });
        this.resizeObserver.observe(canvas);
        scene.onDisposeObservable.addOnce(() => {
          this.resizeObserver?.disconnect();
          this.resizeObserver = null;
        });
      }
    }
    this.syncContent();
    this.painter.layout(this.written);
    this.applyPose();
  }

  get turnState(): BookTurnState | null {
    return this.flip
      ? { progress: this.flip.t, direction: this.flip.to > this.flip.from ? 1 : -1 }
      : null;
  }

  setViewportInsets(top: number, bottom: number): void {
    this.insets = { top, bottom };
  }

  get isOpen(): boolean {
    return this.wantOpen && this.opening >= 1;
  }

  get isBusy(): boolean {
    return this.flip !== null || this.writing !== null || (this.opening > 0 && this.opening < 1);
  }

  get activeSpread(): number {
    return this.queue.at(-1) ?? this.flip?.to ?? this.spread;
  }

  get section(): SectionId {
    return this.painter.pages[this.activeSpread * 2]?.section ?? "map";
  }

  canTurn(direction: -1 | 1): boolean {
    const current = this.queue.at(-1) ?? this.flip?.to ?? this.spread;
    return direction < 0 ? current > 0 : current < this.painter.spreadCount - 1;
  }

  /** Subtle damped reading-angle parallax (-1..1 normalized viewport cursor coords). */
  setPointerTilt(nx: number, ny: number): void {
    this.pointerTarget.x = Math.max(-1, Math.min(1, nx));
    this.pointerTarget.y = Math.max(-1, Math.min(1, ny));
  }

  setHoveredSection(section: SectionId | null): void {
    this.book.setHoveredSection(section);
  }

  setCanvasCursor(cursor: string): void {
    const canvas = this.book.root.getScene().getEngine().getRenderingCanvas();
    if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  }

  /**
   * Direct ray test against the 3D physical ribbon tabs and outer page edges
   * without making book meshes pickable by world interaction raycasts.
   */
  pickInteractive(clientX: number, clientY: number): BookHit | null {
    if (!this.isOpen || this.presentationHidden) return null;
    const scene = this.book.root.getScene();
    const engine = scene.getEngine();
    const canvas = engine.getRenderingCanvas();
    const camera = scene.activeCamera;
    if (!canvas || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = engine.getRenderWidth() / rect.width;
    const scaleY = engine.getRenderHeight() / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const ray = scene.createPickingRay(x, y, Matrix.Identity(), camera, false);

    // 1. Prioritize physical right-edge ribbon tabs.
    let bestTab: SectionId | null = null;
    let bestDist = Infinity;
    for (const [id, mesh] of this.book.tabMeshes) {
      mesh.computeWorldMatrix(true);
      const hit = ray.intersectsMesh(mesh, false);
      if (hit.hit && hit.distance < bestDist) {
        bestDist = hit.distance;
        bestTab = id;
      }
    }
    if (bestTab) return { kind: "tab", section: bestTab };

    // 2. Clicking the outer 28% margin of the left or right page turns backward/forward.
    for (const [mesh, direction] of [
      [this.book.leftPageMesh, -1] as const,
      [this.book.rightPageMesh, 1] as const,
    ]) {
      mesh.computeWorldMatrix(true);
      const hit = ray.intersectsMesh(mesh, false);
      if (hit.hit && hit.pickedPoint) {
        const inv = mesh.getWorldMatrix().clone().invert();
        const local = Vector3.TransformCoordinates(hit.pickedPoint, inv);
        const outerRatio = Math.abs(local.x) / 0.148;
        if (outerRatio >= 0.72 && this.canTurn(direction)) return { kind: "turn", direction };
      }
    }
    return null;
  }

  /** Forgets paint timings, e.g. after the first paints that make the paper and load fonts. */
  resetStats(): void {
    this.paintMs.length = 0;
    this.lastTurnMs = 0;
  }

  /** Writes entries without animation (state at load or a checkpoint). */
  restore(ids: readonly string[]): void {
    for (const id of ids) this.written.add(id);
    this.newest = ids.at(-1) ?? null;
    this.syncContent();
    this.painter.layout(this.written);
    this.spread = this.painter.spreadOf(this.newest);
    // Defer heavy 2D canvas page repaints while the book is closed to prevent mid-play hitches.
    if (this.isVisible) this.paintSpread();
    else this.spreadDirty = true;
  }

  /** Whether the notebook is requested open, including its raising animation. */
  get isRaised(): boolean {
    return this.wantOpen;
  }
  get isVisible(): boolean {
    return this.wantOpen || this.opening > 0;
  }

  setPresentationHidden(hidden: boolean): void {
    this.presentationHidden = hidden;
    this.applyPose();
  }

  open(section?: SectionId): void {
    this.refreshContent();
    if (this.wantOpen) {
      if (section) this.goToSection(section);
      else if (this.spreadDirty) this.paintSpread();
      return;
    }
    this.wantOpen = true;
    this.spread = section
      ? this.painter.sectionSpread(section)
      : this.painter.spreadOf(this.newest);
    this.paintSpread();
  }

  /** Standalone fixtures retain newest-entry opening; gameplay opens the objective. */
  toggle(): void {
    if (this.wantOpen) this.close();
    else this.open();
  }

  /** Closing during a turn or discovery never leaves an invisible input gate. */
  close(immediate = false): void {
    this.wantOpen = false;
    this.presentationHidden = false;
    this.pointerTarget.x = 0;
    this.pointerTarget.y = 0;
    this.book.setHoveredSection(null);
    if (this.writing || this.flip || this.queue.length) {
      this.writing = null;
      this.flip = null;
      this.queue.length = 0;
      this.book.setFlip(null);
      this.spread = this.painter.spreadOf(this.newest);
      this.paintSpread();
    }
    if (immediate) {
      this.opening = 0;
      this.applyPose();
    }
  }

  /** Live changes preserve the current entry/section, and wait for page animations. */
  refreshContent(): boolean {
    if (!this.content || this.flip || this.writing || this.queue.length) return false;
    const next = this.content(this.written);
    if (next.signature === this.snapshot?.signature) return false;
    const section = this.section;
    const anchor = this.painter.pages[this.spread * 2]?.layout.blocks[0]?.entryId;
    this.snapshot = next;
    this.painter.setNotebook(next);
    this.painter.layout(this.written);
    this.spread =
      anchor && this.painter.pages.some((p) => p.layout.blocks.some((b) => b.entryId === anchor))
        ? this.painter.spreadOf(anchor)
        : this.painter.sectionSpread(section);
    if (this.isVisible) this.paintSpread();
    else this.spreadDirty = true;
    return true;
  }

  private syncContent(): void {
    if (!this.content) return;
    this.snapshot = this.content(this.written);
    this.painter.setNotebook(this.snapshot);
  }

  /** A / D: one spread back or forward. */
  turn(direction: -1 | 1): void {
    const last = this.queue.at(-1) ?? this.flip?.to ?? this.spread;
    const to = Math.min(this.painter.spreadCount - 1, Math.max(0, last + direction));
    if (to !== last) this.queue.push(to);
  }

  /** A ribbon tab: straight to the first spread of a section. */
  goToSection(section: SectionId): void {
    const to = this.painter.sectionSpread(section);
    if (to !== (this.queue.at(-1) ?? this.flip?.to ?? this.spread)) this.queue.push(to);
  }

  /** Return from the clear reader to the chosen section without stale queued turns. */
  showSection(section: SectionId): void {
    this.flip = null;
    this.queue.length = 0;
    this.writing = null;
    this.book.setFlip(null);
    this.syncContent();
    this.painter.layout(this.written);
    this.spread = this.painter.sectionSpread(section);
    this.paintSpread();
  }

  /** Writes a new entry: the book turns to it and Sora's hand writes it in. */
  write(entryId: string): void {
    if (this.written.has(entryId)) return;
    this.written.add(entryId);
    this.newest = entryId;
    this.flip = null;
    this.queue.length = 0;
    this.book.setFlip(null);
    this.relayout();
    this.wantOpen = true;
    const to = this.painter.spreadOf(entryId);
    if (to !== this.spread) this.queue.push(to);
    this.writing = { entryId, t: -1 };
  }

  /** The "large text" setting: lays the pages out again at a bigger size. */
  setTextScale(scale: number): void {
    const section = this.section;
    this.painter.textScale = scale;
    this.relayout();
    this.spread = this.painter.sectionSpread(section);
    this.paintSpread();
  }

  /** Next entry from the episode data that is not written yet. */
  nextUnwritten(): string | null {
    return this.data.entries.find((e) => !this.written.has(e.id))?.id ?? null;
  }

  update(dt: number): void {
    // Fast-path when the sketchbook is stowed: zero per-frame pose math, tab updates, or layout reads.
    if (!this.wantOpen && this.opening <= 0 && !this.flip && !this.writing) {
      if (this.book.root.isEnabled()) this.book.root.setEnabled(false);
      return;
    }
    this.age += dt;
    this.opening = Math.min(
      1,
      Math.max(0, this.opening + (this.wantOpen ? dt : -dt) / OPEN_SECONDS),
    );
    const tiltLerp = 1 - Math.exp(-Math.min(0.1, Math.max(0, dt)) * 7);
    const targetX = this.wantOpen && !this.presentationHidden ? this.pointerTarget.x : 0;
    const targetY = this.wantOpen && !this.presentationHidden ? this.pointerTarget.y : 0;
    this.pointerTilt.x += (targetX - this.pointerTilt.x) * tiltLerp;
    this.pointerTilt.y += (targetY - this.pointerTilt.y) * tiltLerp;
    this.book.setActiveSection(this.section);
    this.book.updateTabs(dt);
    this.applyPose();

    if (!this.flip && this.queue.length > 0 && this.opening >= 1)
      this.startFlip(this.queue.shift() as number);
    if (this.flip) {
      this.flip.t = Math.min(1, this.flip.t + dt / FLIP_SECONDS);
      this.book.setFlip(bookTurnFrame(this.turnState!).pageProgress);
      if (this.flip.t >= 1) {
        this.spread = this.flip.to;
        this.flip = null;
        this.book.setFlip(null);
        this.paintSpread();
      }
    }

    // Writing starts once the book is open on the right spread.
    if (this.writing && !this.flip && this.queue.length === 0 && this.opening >= 1) {
      const firstFrame = this.writing.t < 0;
      if (firstFrame) {
        this.writing.t = 0;
        this.writePaintTimer = 0;
      }
      this.writing.t = Math.min(1, this.writing.t + dt / WRITE_SECONDS);
      this.writePaintTimer += dt;
      // Throttle 2048px page canvas uploads to ~18 Hz during writing reveals (always paint start & finish).
      if (firstFrame || this.writing.t >= 1 || this.writePaintTimer >= 1 / 18) {
        this.writePaintTimer = 0;
        const page = this.painter.pages.findIndex((p) =>
          p.layout.blocks.some((b) => b.entryId === this.writing?.entryId),
        );
        this.paint(page % 2 === 0 ? "left" : "right", page, {
          entryId: this.writing.entryId,
          progress: this.writing.t,
        });
      }
      if (this.writing.t >= 1) this.writing = null;
    }
  }

  private relayout(): void {
    const section = this.section;
    this.syncContent();
    this.painter.layout(this.written);
    this.spread = Math.min(this.painter.sectionSpread(section), this.painter.spreadCount - 1);
    this.paintSpread();
  }

  private startFlip(to: number): void {
    const from = this.spread;
    const started = performance.now();
    if (to > from) {
      // The right page lifts and lands as the new left page.
      this.paint("leafFront", from * 2 + 1);
      this.paint("leafBack", to * 2);
      this.paint("right", to * 2 + 1);
    } else {
      this.paint("leafBack", from * 2);
      this.paint("leafFront", to * 2 + 1);
      this.paint("left", to * 2);
    }
    this.lastTurnMs = performance.now() - started;
    this.flip = { from, to, t: 0 };
    this.book.setFlip(to > from ? 0 : 1);
  }

  private paintSpread(): void {
    this.spreadDirty = false;
    this.paint("left", this.spread * 2);
    this.paint("right", this.spread * 2 + 1);
  }

  private paint(
    slot: PageSlot,
    page: number,
    reveal: { entryId: string; progress: number } | null = null,
  ): void {
    const started = performance.now();
    const texture = this.book.textures[slot];
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    this.painter.paint(ctx, page >= 0 && page < this.painter.pages.length ? page : null, reveal);
    texture.update();
    this.paintMs.push(performance.now() - started);
    if (this.paintMs.length > 200) this.paintMs.shift();
  }

  private applyPose(): void {
    const raise = smooth(this.opening / 0.55);
    const hinge = smooth((this.opening - 0.2) / 0.6);
    const root = this.book.root;
    Vector3.LerpToRef(POSE.closed.position, POSE.open.position, raise, root.position);
    // Leave the bottom lines clear of the unified notebook's control strip.
    if (this.content) root.position.y += 0.04 * raise;
    // A narrow game pane needs the book closer; landscape framing keeps the S5 pose.
    const engine = root.getScene().getEngine();
    const aspect = engine.getRenderWidth() / engine.getRenderHeight();
    let readingZ = POSE.open.position.z * Math.max(0.78, Math.min(1, aspect / 1.4));
    if (this.content) {
      const height = this.cssHeight || engine.getRenderHeight();
      const camera = root.getScene().activeCamera;
      const frame = readingFrame(
        aspect,
        camera?.fov ?? 1.309,
        camera?.fovMode === 1,
        this.insets.top / height,
        this.insets.bottom / height,
      );
      readingZ = frame.z;
      root.position.y = POSE.closed.position.y + (frame.y - POSE.closed.position.y) * raise;
      root.position.y += Math.sin(this.age * 1.4) * 0.0004 * raise;
    }
    root.position.z = POSE.closed.position.z + (readingZ - POSE.closed.position.z) * raise;
    const tilt = POSE.closed.tilt + (POSE.open.tilt - POSE.closed.tilt) * raise;
    const inspectPitch = this.pointerTilt.y * 0.022 * raise;
    const inspectYaw = -this.pointerTilt.x * 0.028 * raise;
    // Page normal (local +y) towards the eye, the top of the page tipped away.
    root.rotation.set(
      -Math.PI / 2 + tilt + inspectPitch,
      -0.025 * raise + inspectYaw,
      0.025 * raise - this.pointerTilt.x * 0.008 * raise,
    );
    if (this.turnState) {
      const motion = bookTurnFrame(this.turnState);
      root.rotation.z -= this.turnState.direction * motion.settle * 0.014;
      root.rotation.y += this.turnState.direction * motion.settle * 0.012;
      root.position.y -= motion.settle * 0.002;
    }
    this.book.setOpen(hinge);
    root.setEnabled(this.opening > 0 && !this.presentationHidden);
  }
}
