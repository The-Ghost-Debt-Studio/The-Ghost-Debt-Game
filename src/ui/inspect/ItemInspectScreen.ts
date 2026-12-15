import "@/ui/html/gateLock.css";
import "@/ui/html/itemInspect.css";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";
import { t } from "@/data/strings";
import { button, el } from "@/episodes/ep1/village/closeUpDom";
import { ItemInspectCloseUp } from "./ItemInspectCloseUp";

export interface ItemInspectOptions {
  itemId: string;
  name: string;
  categoryLabel: string;
  count?: number;
  note?: string;
  usage?: string;
  /** Draws this scene in place of the world until called again with null. */
  show: (scene: Scene | null) => void;
  /** Called once when exiting inspection (`returnToSatchel = true` on Back / Esc). */
  onClose: (returnToSatchel: boolean) => void;
}

interface PointerTrack {
  x: number;
  y: number;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastTime: number;
  startYaw: number;
  startPitch: number;
  yawSpeed: number;
  pitchSpeed: number;
}

/**
 * Full-screen borderless 3D item examination overlay opened from Sora's Satchel:
 * drag to orbit 360° in lamplight, scroll or pinch to zoom, R to reset, Esc to return.
 */
export class ItemInspectScreen {
  private readonly root = el("div", "gl-screen item-inspect-screen");
  private readonly closeUp: ItemInspectCloseUp;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private readonly pointers = new Map<number, PointerTrack>();
  private drag: DragState | null = null;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private closed = false;

  constructor(
    engine: AbstractEngine,
    private readonly options: ItemInspectOptions,
  ) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.closeUp = new ItemInspectCloseUp(engine, options.itemId, still);

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", options.name);

    const head = el("div", "gl-head gl-words");
    const eyebrow =
      options.count && options.count > 1
        ? `${options.categoryLabel} · ×${options.count}`
        : options.categoryLabel;
    head.append(el("p", "gl-place", eyebrow), el("h2", "gl-title", options.name));

    const foot = el("div", "gl-foot gl-words item-inspect-foot");
    if (options.note) foot.append(el("p", "item-inspect-note", options.note));
    if (options.usage) foot.append(el("p", "item-inspect-usage", options.usage));

    const actions = el("div", "gl-actions item-inspect-actions");
    const zoomOut = button("ui-button item-inspect-zoom", "−", () => this.closeUp.nudgeZoom(-0.25));
    zoomOut.setAttribute("aria-label", t("inspect.zoomOut"));
    const reset = button("ui-button", t("inspect.reset"), () => this.closeUp.resetView());
    const zoomIn = button("ui-button item-inspect-zoom", "+", () => this.closeUp.nudgeZoom(0.25));
    zoomIn.setAttribute("aria-label", t("inspect.zoomIn"));
    const back = button("ui-button ui-button-primary", t("inspect.back"), () => this.close(true));
    actions.append(zoomOut, reset, zoomIn, back);

    foot.append(
      actions,
      el("p", "gl-how", t("inspect.how")),
      el("p", "gl-keys", t("inspect.keys")),
    );

    this.root.append(head, foot);
    document.body.append(this.root);

    this.listen();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.root);
    this.layout();
    back.focus({ preventScroll: true });

    // Stay black until all PBR textures and shaders are warm so the prop appears crisply lit.
    void this.closeUp.ready.then(() => {
      if (this.closed) return;
      options.show(this.closeUp.scene);
      requestAnimationFrame(() => this.root.classList.add("gl-ready"));
    });
  }

  close(returnToSatchel = true): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.resize.disconnect();
    this.root.remove();
    this.options.show(null);
    this.closeUp.dispose();
    this.options.onClose(returnToSatchel);
  }

  private layout(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    this.closeUp.frame(w / h);
  }

  private listen(): void {
    const { signal } = this.abort;
    const { root } = this;
    root.addEventListener("pointerdown", (e) => this.onDown(e), { signal });
    root.addEventListener("pointermove", (e) => this.onMove(e), { signal });
    root.addEventListener("pointerup", (e) => this.onUp(e), { signal });
    root.addEventListener("pointercancel", (e) => this.onUp(e), { signal });
    root.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const step = -Math.sign(e.deltaY) * Math.min(0.24, Math.abs(e.deltaY) * 0.0022);
        this.closeUp.nudgeZoom(step);
      },
      { signal, passive: false },
    );
    window.addEventListener("keydown", (e) => this.onKey(e), { signal, capture: true });
  }

  private onKey(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close(true);
      return;
    }
    if (e.code === "Tab" || e.code === "KeyI") {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close(false);
      return;
    }
    if (e.code === "KeyR") {
      e.preventDefault();
      this.closeUp.resetView();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      e.preventDefault();
      this.closeUp.nudgeRotate(0.18, 0);
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      e.preventDefault();
      this.closeUp.nudgeRotate(-0.18, 0);
    } else if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      this.closeUp.nudgeRotate(0, 0.14);
    } else if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      this.closeUp.nudgeRotate(0, -0.14);
    } else if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") {
      e.preventDefault();
      this.closeUp.nudgeZoom(0.22);
    } else if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") {
      e.preventDefault();
      this.closeUp.nudgeZoom(-0.22);
    }
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    this.root.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.pointers.size === 2) {
      this.drag = null;
      this.closeUp.endDrag(false);
      this.pinchStartDist = this.pinchDistance();
      this.pinchStartZoom = this.closeUp.currentZoom;
      return;
    }

    const { yaw, pitch } = this.closeUp.angles;
    this.closeUp.beginDrag();
    this.root.style.cursor = "grabbing";
    this.drag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: e.timeStamp,
      startYaw: yaw,
      startPitch: pitch,
      yawSpeed: 0,
      pitchSpeed: 0,
    };
  }

  private onMove(e: PointerEvent): void {
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.pointers.size === 2 && this.pinchStartDist > 8) {
      const ratio = this.pinchDistance() / this.pinchStartDist;
      this.closeUp.setZoom(this.pinchStartZoom * ratio);
      return;
    }
    const drag = this.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dt = Math.max(0.008, (e.timeStamp - drag.lastTime) / 1000);
    const stepX = e.clientX - drag.lastX;
    const stepY = e.clientY - drag.lastY;
    drag.yawSpeed = (-stepX * 0.009) / dt;
    drag.pitchSpeed = (-stepY * 0.0075) / dt;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastTime = e.timeStamp;

    const totalDx = e.clientX - drag.startX;
    const totalDy = e.clientY - drag.startY;
    this.closeUp.dragTo(
      drag.startYaw - totalDx * 0.009,
      drag.startPitch - totalDy * 0.0075,
      drag.yawSpeed,
      drag.pitchSpeed,
    );
  }

  private onUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStartDist = 0;
    if (!this.drag || this.drag.pointerId !== e.pointerId) return;
    const recent = e.timeStamp - this.drag.lastTime < 65;
    this.drag = null;
    this.root.style.cursor = "";
    this.closeUp.endDrag(recent);
  }

  private pinchDistance(): number {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
}
