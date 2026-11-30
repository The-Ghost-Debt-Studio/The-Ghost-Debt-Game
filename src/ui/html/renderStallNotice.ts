import { t, type StringKey } from "@/data/strings/index";
import type { RenderLoopOptions } from "@/render/renderLoop";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";

let notice: HTMLElement | null = null;

function show(title: StringKey, body: StringKey): HTMLElement {
  if (!notice) {
    notice = document.createElement("section");
    notice.className = "render-stall";
    notice.setAttribute("role", "alert");
    document.body.appendChild(notice);
  }
  notice.innerHTML = `
      <h1>${t(title)}</h1>
      <p>${t(body)}</p>`;
  notice.hidden = false;
  return notice;
}

/**
 * When the browser takes the GPU away (phones do, under memory pressure or in the
 * background), the picture goes black while Babylon rebuilds the device. Say so instead
 * of leaving a silent black screen, and clear it once the device is back.
 */
export function showGpuLoss(engine: AbstractEngine): void {
  engine.onContextLostObservable.add(() => show("render.lost.title", "render.lost.body"));
  engine.onContextRestoredObservable.add(() => {
    if (notice) notice.hidden = true;
  });
}

/**
 * Pass to runRenderLoop: while frames keep failing, say so over the canvas
 * instead of leaving a silent black screen, and take it away when they render
 * again. Development builds also show the error.
 */
export const renderStallNotice: RenderLoopOptions = {
  onStall(error) {
    const shown = show("render.stall.title", "render.stall.body");
    if (import.meta.env.DEV) {
      const detail = document.createElement("pre");
      detail.textContent = error instanceof Error ? error.message : String(error);
      shown.appendChild(detail);
    }
  },
  onRecover() {
    if (notice) notice.hidden = true;
  },
};
