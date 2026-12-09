import { LoadingAtmosphere, type AtmosphereContext } from "./loadingAtmosphere";
import type { LoadingSceneTheme } from "./loadingContent";

/** Messages from the loading screen to its backdrop worker. */
export type AtmosphereMessage =
  | { type: "init"; canvas: OffscreenCanvas; scene: LoadingSceneTheme }
  | { type: "scene"; scene: LoadingSceneTheme }
  | { type: "pointer"; x: number | null; y: number }
  | { type: "spark"; x: number; y: number }
  | { type: "progress"; ratio: number }
  | { type: "visible"; visible: boolean }
  | { type: "stop" };

/**
 * Draws the loading screen's backdrop on its own thread. While the page is parsing GLBs,
 * building colliders or compiling shaders its main thread can freeze for seconds at a time;
 * this keeps the smoke, rain and lamplight moving through it, so the screen never looks hung.
 */
const FRAME_MS = 33; // ~30 fps is plenty for soft light and smoke.
const atmosphere = new LoadingAtmosphere();
let ctx: AtmosphereContext | null = null;
let visible = true;
let running = false;
let last = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const schedule = (fn: () => void) => {
  // Workers get requestAnimationFrame in Chromium and Firefox; Safari falls back to a timer.
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(fn);
  else timer = setTimeout(fn, FRAME_MS);
};

function tick(): void {
  if (!running) return;
  const now = performance.now();
  if (visible && ctx && now - last >= FRAME_MS - 2) {
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    atmosphere.frame(ctx, dt);
  }
  schedule(tick);
}

addEventListener("message", (event: MessageEvent<AtmosphereMessage>) => {
  const message = event.data;
  switch (message.type) {
    case "init":
      ctx = message.canvas.getContext("2d");
      atmosphere.setScene(message.scene);
      if (!running) {
        running = true;
        last = performance.now();
        schedule(tick);
      }
      break;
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
    case "stop":
      running = false;
      clearTimeout(timer);
      close();
      break;
  }
});
