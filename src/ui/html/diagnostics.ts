import type { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";

/** How many lines the panel keeps: the first errors matter most, so later ones are dropped. */
const MAX_LINES = 160;

export interface Diagnostics {
  /** Adds a line of its own (the device check, a stage reached). */
  note(text: string): void;
  /** Reports the GPU adapter and watches the engine for a lost device. */
  attach(engine: WebGPUEngine): void;
}

/**
 * `?debug` in any build, for devices without a console (phones and tablets): errors,
 * warnings (Babylon prints WebGPU validation errors as warnings) and a lost GPU device
 * appear in a panel over the game, ready to screenshot. Nothing changes without `?debug`.
 */
export function installDiagnostics(): Diagnostics {
  const lines: string[] = [];
  const panel = document.createElement("pre");
  panel.className = "diagnostics";
  panel.setAttribute("aria-label", "Diagnostics");
  Object.assign(panel.style, {
    position: "fixed",
    zIndex: "100000",
    left: "0",
    right: "0",
    bottom: "0",
    maxHeight: "28dvh",
    margin: "0",
    padding: "6px 8px calc(6px + env(safe-area-inset-bottom))",
    overflow: "auto",
    background: "rgb(0 0 0 / 0.82)",
    color: "#e6dfcf",
    font: "11px/1.35 ui-monospace, Menlo, monospace",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    // Taps go through to the game; the panel keeps its newest lines in view by itself.
    pointerEvents: "none",
  });
  const start = performance.now();
  const add = (kind: string, text: string) => {
    if (lines.length >= MAX_LINES) return;
    const seconds = ((performance.now() - start) / 1000).toFixed(1).padStart(5);
    lines.push(`${seconds}s ${kind} ${text}`);
    panel.textContent = lines.join("\n");
    if (!panel.isConnected) document.body.append(panel);
    // The newest line in view: a phone screenshot then shows where things stopped.
    panel.scrollTop = panel.scrollHeight;
  };
  const describe = (value: unknown): string =>
    value instanceof Error
      ? `${value.name}: ${value.message}`
      : typeof value === "string"
        ? value
        : (() => {
            try {
              return JSON.stringify(value);
            } catch {
              return String(value);
            }
          })();

  for (const level of ["error", "warn", "info"] as const) {
    // eslint-disable-next-line no-console -- copying the console's own methods to wrap them
    const original = console[level].bind(console);
    // eslint-disable-next-line no-console -- the wrapper still writes to the console
    console[level] = (...args: unknown[]) => {
      add(
        level === "error" ? "ERROR" : level === "warn" ? "warn " : "info ",
        args.map(describe).join(" "),
      );
      original(...args);
    };
  }
  window.addEventListener("error", (event) =>
    add("ERROR", `${event.message} (${event.filename}:${event.lineno})`),
  );
  window.addEventListener("unhandledrejection", (event) =>
    add("ERROR", `unhandled: ${describe(event.reason)}`),
  );
  document.addEventListener("visibilitychange", () =>
    add("info ", `page ${document.hidden ? "hidden" : "visible"}`),
  );

  add(
    "info ",
    `${navigator.userAgent} · ${screen.width}×${screen.height} @${devicePixelRatio}x · ${location.search}`,
  );

  return {
    note: (text) => add("info ", text),
    attach(engine) {
      const adapter = (
        engine as unknown as {
          _adapter?: { features?: Set<string>; limits?: Record<string, number> };
        }
      )._adapter;
      if (adapter) {
        add("info ", `GPU features: ${[...(adapter.features ?? [])].sort().join(", ")}`);
        const limits = adapter.limits ?? {};
        add(
          "info ",
          `GPU limits: texture2D ${limits.maxTextureDimension2D}, buffer ${limits.maxBufferSize}, ` +
            `colour bytes/sample ${limits.maxColorAttachmentBytesPerSample}, ` +
            `storage buffer ${limits.maxStorageBufferBindingSize}`,
        );
      }
      engine.onContextLostObservable.add(() => add("ERROR", "WebGPU device lost"));
      engine.onContextRestoredObservable.add(() => add("info ", "WebGPU device restored"));
      // Every five seconds: is the game still drawing, how big, and what covers the screen.
      // Frames climbing on a black screen means it draws black; frames stuck means it stopped.
      setInterval(() => {
        const canvas = engine.getRenderingCanvas();
        const covering = [...document.querySelectorAll<HTMLElement>("body > *")]
          .filter((node) => {
            const style = getComputedStyle(node);
            return (
              !node.hidden &&
              style.display !== "none" &&
              Number(style.opacity) > 0.5 &&
              node !== panel &&
              node.getBoundingClientRect().height > innerHeight / 2
            );
          })
          .map(
            (node) =>
              `${node.tagName.toLowerCase()}${node.className ? `.${String(node.className).split(" ")[0]}` : ""}`,
          )
          .join(" ");
        add(
          "tick ",
          `frame ${engine.frameId} · ${engine.getFps().toFixed(0)} fps · render ` +
            `${engine.getRenderWidth()}×${engine.getRenderHeight()} · canvas ` +
            `${canvas?.clientWidth}×${canvas?.clientHeight} · on top: ${covering}`,
        );
      }, 5000);
    },
  };
}
