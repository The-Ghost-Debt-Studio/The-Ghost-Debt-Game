import "@/ui/html/gateLock.css";
import "@/ui/html/gramophonePuzzle.css";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { t } from "@/data/strings";
import { GRAMOPHONE_PASSWORD, checkGramophonePassword } from "../data/investigation";
import { arrow, button, el, place, shareOf } from "../village/closeUpDom";
import { GramophoneCloseUp, type GramophonePart } from "./GramophoneCloseUp";
import { gramWheelX } from "./GramophoneLock";

export interface GramophoneWallClue {
  roman: string;
  found: boolean;
  text: string;
}

export interface GramophonePuzzleOptions {
  digits: readonly [number, number, number, number];
  clues: readonly GramophoneWallClue[];
  /** The study wall boards behind the gramophone. */
  wall: PBRMaterial | null;
  /** Draws this close-up scene in place of the world until called again with null. */
  show: (scene: Scene | null) => void;
  onClick: () => void;
  onTry: (digits: [number, number, number, number]) => { ok: boolean; message: string };
  /** Once, when stepping back or finishing: the four digits the wheels were left at. */
  onClose: (digits: [number, number, number, number]) => void;
}

/** Pixels the right-hand brass release lever is dragged downward for a full throw. */
const PULL_PX = 76;
/** How long the unlocked gramophone holds after the tonearm lands before stepping back (ms). */
const OPEN_HOLD_MS = 650;
const WHEEL_NAMES = [
  "puzzle.gramophone.wheel1",
  "puzzle.gramophone.wheel2",
  "puzzle.gramophone.wheel3",
  "puzzle.gramophone.wheel4",
] as const;

interface Grab {
  part: GramophonePart;
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  angle: number;
  speed: number;
  time: number;
  moved: boolean;
}

/**
 * Uncle Sok's 1928 gramophone cipher close-up: drag any of the four antique brass wheels
 * (`I · II · III · IV`) to dial the code scratched into the study's wooden wall boards, then
 * pull down the brass release lever (`LOCK` -> `PLAY`). Everything also works by mouse wheel,
 * keyboard (`←/→`, `↑/↓`, `0–9`, `Enter`, `Esc`), and touch buttons.
 */
export class GramophonePuzzleScreen {
  private readonly root = el("div", "gl-screen gp-screen");
  private readonly clues: HTMLElement[];
  private readonly up = arrow("M3 11 13 3l10 8", t("puzzle.padlock.up"), () =>
    this.turn(this.chosen, 1),
  );
  private readonly down = arrow("m3 3 10 8L23 3", t("puzzle.padlock.down"), () =>
    this.turn(this.chosen, -1),
  );
  private readonly status = el("p", "gl-status");
  private readonly reading = el("p", "gl-reading");
  private readonly closeUp: GramophoneCloseUp;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private marks: { top: [number, number]; bottom: [number, number] }[] = [];
  private chosen = 0;
  private grab: Grab | null = null;
  private scrolled = 0;
  private closed = false;
  private closeTimer: number | null = null;

  constructor(
    engine: AbstractEngine,
    private readonly options: GramophonePuzzleOptions,
  ) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.closeUp = new GramophoneCloseUp(
      engine,
      options.digits,
      {
        onClick: () => {
          options.onClick();
          this.syncClarity();
          this.read();
        },
        onOpened: () => {
          this.closeTimer = window.setTimeout(() => this.close(), OPEN_HOLD_MS);
        },
      },
      still,
      options.wall,
    );

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.gramophone.title"));

    const head = el("div", "gl-head gl-words");
    head.append(
      el("p", "gl-place", t("puzzle.gramophone.eyebrow")),
      el("h2", "gl-title", t("puzzle.gramophone.title")),
    );

    this.clues = options.clues.map((clue) => {
      const node = el("div", `gl-clue gl-words${clue.found ? "" : " gl-missing"}`);
      node.append(
        el("b", "", clue.roman),
        el("span", "", clue.found ? clue.text : t("puzzle.gramophone.notInspected")),
      );
      return node;
    });

    this.status.setAttribute("role", "status");
    this.reading.setAttribute("aria-live", "polite");

    const back = button("ui-button", t("puzzle.stepBack"), () => this.close());
    const pull = button("ui-button ui-button-primary", t("puzzle.gramophone.pull"), () =>
      this.pull(),
    );
    const actions = el("div", "gl-actions");
    actions.append(back, pull);

    const foot = el("div", "gl-foot gl-words");
    foot.append(
      this.status,
      actions,
      el("p", "gl-how", t("puzzle.gramophone.how")),
      el("p", "gl-keys", t("puzzle.gramophone.keys")),
    );

    this.root.append(head, ...this.clues, this.up, this.down, foot, this.reading);
    document.body.append(this.root);

    this.listen();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.root);
    this.layout();
    this.choose(0);
    this.syncClarity();
    pull.focus({ preventScroll: true });

    // Hold black until every texture & shader is warm so the brass lock never pops in mid-build.
    void this.closeUp.ready.then(() => {
      if (this.closed) return;
      options.show(this.closeUp.scene);
      requestAnimationFrame(() => this.root.classList.add("gl-ready"));
    });
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  /** Normalized audio clarity (0..1) rising live as the four brass wheels match `4715`. */
  get clarity(): number {
    if (this.closeUp.isOpen) return 1;
    const dialed = this.closeUp.wheels.map((w) => w.passing).join("");
    const { matchedCount } = checkGramophonePassword(dialed);
    return 0.16 + (matchedCount / GRAMOPHONE_PASSWORD.length) * 0.72;
  }

  update(_dt: number): void {
    if (this.closed) return;
    this.syncClarity();
  }

  /** Steps back from the gramophone cipher lock, saving the dialed wheel positions. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.closeTimer !== null) {
      window.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
    this.abort.abort();
    this.resize.disconnect();
    this.root.remove();
    this.options.show(null);
    const digits = this.closeUp.digits;
    this.closeUp.dispose();
    this.options.onClose(digits);
  }

  private syncClarity(): void {
    this.closeUp.setClarity(this.clarity);
  }

  private choose(wheel: number): void {
    this.chosen = wheel;
    this.closeUp.choose(wheel);
    this.clues.forEach((clue, i) => clue.classList.toggle("gl-on", i === wheel));
    const mark = this.marks[wheel];
    if (mark) {
      place(this.up, mark.top[0], mark.top[1] - 18);
      place(this.down, mark.bottom[0], mark.bottom[1] + 14);
    }
    this.read();
  }

  private read(): void {
    this.reading.textContent = `${t(WHEEL_NAMES[this.chosen])}: ${this.closeUp.wheels[this.chosen].digit}`;
  }

  private turn(wheel: number, steps: number): void {
    if (this.closeUp.isOpen) return;
    this.closeUp.faceFront();
    this.closeUp.wheels[wheel].turn(steps);
    this.say("");
    this.choose(wheel);
    this.syncClarity();
  }

  private say(text: string): void {
    this.status.textContent = text;
  }

  private pull(): void {
    if (this.closeUp.isOpen) return;
    this.closeUp.faceFront();
    const result = this.options.onTry(this.closeUp.digits);
    this.say(result.ok ? t("puzzle.gramophone.locked") : result.message);
    if (!result.ok) {
      this.closeUp.jam();
      return;
    }
    this.root.classList.add("gl-opened");
    this.closeUp.open();
  }

  private layout(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    const short = h < 480;
    const narrow = w < 820 && !short;
    this.root.classList.toggle("gl-one", narrow || short);
    this.root.classList.toggle("gl-tall", narrow);
    this.closeUp.frame(
      aspect,
      narrow
        ? { width: 6.45, height: 7.45, aimY: 0.24 }
        : { width: 8.65, height: 6.55, aimY: 0.22 },
    );
    const at = (x: number, y: number): [number, number] => {
      const [u, v] = this.closeUp.project(x, y, aspect);
      return [u * w, v * h];
    };
    const pitchPx = Math.max(96, at(gramWheelX(1), 0)[0] - at(gramWheelX(0), 0)[0]);
    this.clues.forEach((clue, i) => {
      const [x, y] = at(gramWheelX(i), -1.42);
      if (short) place(clue, w * 0.16, h * 0.42);
      else if (narrow) place(clue, w / 2, y + 36);
      else place(clue, x, y + 18);
      clue.style.width = short ? "26vw" : narrow ? "min(20rem, 86vw)" : `${pitchPx - 8}px`;
    });
    this.marks = [0, 1, 2, 3].map((i) => ({
      top: at(gramWheelX(i), 0.78),
      bottom: at(gramWheelX(i), -0.78),
    }));
    this.choose(this.chosen);
  }

  private listen(): void {
    const { signal } = this.abort;
    const { root } = this;
    root.addEventListener("pointerdown", (e) => this.take(e), { signal });
    root.addEventListener("pointermove", (e) => this.move(e), { signal });
    root.addEventListener("pointerup", () => this.release(), { signal });
    root.addEventListener("pointercancel", () => this.release(), { signal });
    root.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const part = this.partAt(e);
        if (part.kind !== "wheel") return;
        this.scrolled += e.deltaY;
        if (Math.abs(this.scrolled) <= 30) return;
        this.turn(part.wheel, this.scrolled > 0 ? 1 : -1);
        this.scrolled = 0;
      },
      { signal, passive: false },
    );
    window.addEventListener("keydown", (e) => this.key(e), { capture: true, signal });
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape") this.close();
    else if (e.code === "ArrowLeft") this.choose((this.chosen + 3) % 4);
    else if (e.code === "ArrowRight") this.choose((this.chosen + 1) % 4);
    else if (e.code === "ArrowUp") this.turn(this.chosen, 1);
    else if (e.code === "ArrowDown") this.turn(this.chosen, -1);
    else if (/^\d$/.test(e.key) && !this.closeUp.isOpen) {
      this.closeUp.faceFront();
      this.closeUp.wheels[this.chosen].setDigit(Number(e.key));
      this.say("");
      this.choose(Math.min(3, this.chosen + 1));
      this.syncClarity();
    } else if (
      (e.code === "Enter" || e.code === "NumpadEnter") &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      this.pull();
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  private partAt(e: MouseEvent): GramophonePart {
    return this.closeUp.partAt(...shareOf(this.root, e));
  }

  private take(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    const part = this.partAt(e);
    if (this.closeUp.isOpen && part.kind !== "cabinet") return;
    this.root.setPointerCapture(e.pointerId);
    this.root.style.cursor = "grabbing";
    if (part.kind === "wheel") this.choose(part.wheel);
    this.grab = {
      part,
      x: e.clientX,
      y: e.clientY,
      ...this.closeUp.tilt,
      angle: part.kind === "wheel" ? this.closeUp.wheels[part.wheel].heldAt : 0,
      speed: 0,
      time: e.timeStamp,
      moved: false,
    };
  }

  private move(e: PointerEvent): void {
    const { grab } = this;
    if (!grab) {
      if (e.pointerType !== "mouse") return;
      const part = this.partAt(e);
      this.root.style.cursor = part.kind === "cabinet" ? "grab" : "ns-resize";
      return;
    }
    const dx = e.clientX - grab.x;
    const dy = e.clientY - grab.y;
    if (Math.hypot(dx, dy) > 4) grab.moved = true;
    if (grab.part.kind === "wheel") {
      const wheel = this.closeUp.wheels[grab.part.wheel];
      const next = grab.angle - this.closeUp.wheelTurn(dy, this.root.clientHeight);
      grab.speed = ((next - wheel.heldAt) * 1000) / Math.max(1, e.timeStamp - grab.time);
      grab.time = e.timeStamp;
      wheel.hold(next);
      if (grab.moved) this.say("");
    } else if (grab.part.kind === "lever") {
      // Drag down from LOCK (top) toward PLAY (bottom)
      this.closeUp.pullLever(dy / PULL_PX);
    } else {
      this.closeUp.tiltCabinet(grab.yaw - dx * 0.0045, grab.pitch - dy * 0.003);
    }
  }

  private release(): void {
    const { grab } = this;
    if (!grab) return;
    this.grab = null;
    this.root.style.cursor = "";
    if (grab.part.kind === "wheel") {
      const flick = performance.now() - grab.time < 60 ? grab.speed : 0;
      this.closeUp.wheels[grab.part.wheel].release(flick);
      this.syncClarity();
      this.read();
    } else if (grab.part.kind === "lever") {
      const pulled = this.closeUp.pull > 0.5;
      this.closeUp.pullLever(0);
      if (pulled || !grab.moved) this.pull();
    } else {
      this.closeUp.releaseCabinet();
    }
  }
}
