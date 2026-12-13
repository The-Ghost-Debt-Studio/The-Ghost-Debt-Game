import "@/ui/html/gateLock.css";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";
import { t } from "@/data/strings";
import { wheelX } from "./BarrelLock";
import { arrow, button, el, place, shareOf } from "./closeUpDom";
import { LockCloseUp, type LockPart } from "./LockCloseUp";

export interface LockClue {
  shop: string;
  found: boolean;
  text: string;
}

export interface GateLockOptions {
  digits: readonly [number, number, number];
  clues: readonly LockClue[];
  /** Draws this scene in place of the world until called again with null. */
  show: (scene: Scene | null) => void;
  onClick: () => void;
  onTry: (digits: [number, number, number]) => { ok: boolean; message: string };
  /** Once, when the screen goes: the numbers the wheels were left at. */
  onClose: (digits: [number, number, number]) => void;
}

/** Pixels the shackle is dragged up for a full pull. */
const PULL_PX = 70;
/** How long the open lock hangs there before the gate takes over, in milliseconds. */
const OPEN_HOLD_MS = 700;
const WHEEL_NAMES = [
  "puzzle.padlock.wheel1",
  "puzzle.padlock.wheel2",
  "puzzle.padlock.wheel3",
] as const;

interface Grab {
  part: LockPart;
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
 * The gate lock's close-up: drag a wheel to turn it, drag the lock to look round it, pull the
 * shackle up to try it. Everything also works from the keyboard and from the buttons.
 */
export class GateLockScreen {
  private readonly root = el("div", "gl-screen");
  private readonly clues: HTMLElement[];
  private readonly up = arrow("M3 11 13 3l10 8", t("puzzle.padlock.up"), () =>
    this.turn(this.chosen, 1),
  );
  private readonly down = arrow("m3 3 10 8L23 3", t("puzzle.padlock.down"), () =>
    this.turn(this.chosen, -1),
  );
  private readonly status = el("p", "gl-status");
  private readonly reading = el("p", "gl-reading");
  private readonly lock: LockCloseUp;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private marks: { top: [number, number]; bottom: [number, number] }[] = [];
  private chosen = 0;
  private grab: Grab | null = null;
  private scrolled = 0;
  private closed = false;

  constructor(
    engine: AbstractEngine,
    private readonly options: GateLockOptions,
  ) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.lock = new LockCloseUp(
      engine,
      options.digits,
      {
        onClick: () => {
          options.onClick();
          this.read();
        },
        onTurned: (away) => this.root.classList.toggle("gl-turned", away),
        onOpened: () => window.setTimeout(() => this.close(), OPEN_HOLD_MS),
      },
      still,
    );

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.padlock.title"));
    const head = el("div", "gl-head gl-words");
    head.append(
      el("p", "gl-place", t("puzzle.padlock.eyebrow")),
      el("h2", "gl-title", t("puzzle.padlock.title")),
    );
    this.clues = options.clues.map((clue) => {
      const node = el("div", `gl-clue gl-words${clue.found ? "" : " gl-missing"}`);
      node.append(
        el("b", "", clue.shop),
        el("span", "", clue.found ? clue.text : t("puzzle.padlock.notInspected")),
      );
      return node;
    });
    this.status.setAttribute("role", "status");
    this.reading.setAttribute("aria-live", "polite");
    const back = button("ui-button", t("puzzle.stepBack"), () => this.close());
    const pull = button("ui-button ui-button-primary", t("puzzle.padlock.pull"), () => this.pull());
    const actions = el("div", "gl-actions");
    actions.append(back, pull);
    const foot = el("div", "gl-foot gl-words");
    foot.append(
      this.status,
      actions,
      el("p", "gl-how", t("puzzle.padlock.how")),
      el("p", "gl-keys", t("puzzle.padlock.keys")),
    );
    this.root.append(head, ...this.clues, this.up, this.down, foot, this.reading);
    document.body.append(this.root);

    this.listen();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.root);
    this.layout();
    this.choose(0);
    pull.focus({ preventScroll: true });
    // Black until every texture and shader is in: the lock must not assemble itself on screen.
    void this.lock.ready.then(() => {
      if (this.closed) return;
      options.show(this.lock.scene);
      requestAnimationFrame(() => this.root.classList.add("gl-ready"));
    });
  }

  /** Steps back from the lock. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.resize.disconnect();
    this.root.remove();
    this.options.show(null);
    const digits = this.lock.digits;
    this.lock.dispose();
    this.options.onClose(digits);
  }

  private choose(wheel: number): void {
    this.chosen = wheel;
    this.lock.choose(wheel);
    this.clues.forEach((clue, i) => clue.classList.toggle("gl-on", i === wheel));
    const { top, bottom } = this.marks[wheel];
    place(this.up, top[0], top[1] - 16);
    place(this.down, bottom[0], bottom[1] + 10);
    this.read();
  }

  private read(): void {
    this.reading.textContent = `${t(WHEEL_NAMES[this.chosen])}: ${this.lock.wheels[this.chosen].digit}`;
  }

  private turn(wheel: number, steps: number): void {
    if (this.lock.isOpen) return;
    this.lock.faceFront();
    this.lock.wheels[wheel].turn(steps);
    this.say("");
    this.choose(wheel);
  }

  private say(text: string): void {
    this.status.textContent = text;
  }

  private pull(): void {
    if (this.lock.isOpen) return;
    this.lock.faceFront();
    const result = this.options.onTry(this.lock.digits);
    this.say(result.ok ? t("puzzle.padlock.opened") : result.message);
    if (!result.ok) {
      this.lock.jam();
      return;
    }
    this.root.classList.add("gl-opened");
    this.lock.open();
  }

  private layout(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    const short = h < 480;
    const narrow = w < 760 && !short;
    this.root.classList.toggle("gl-one", narrow || short);
    this.root.classList.toggle("gl-tall", narrow);
    this.lock.frame(
      aspect,
      narrow ? { width: 4.75, height: 6.3, aimY: 0.1 } : { width: 6.6, height: 5.95, aimY: 0.02 },
    );
    const at = (x: number, y: number): [number, number] => {
      const [u, v] = this.lock.project(x, y, aspect);
      return [u * w, v * h];
    };
    const unit = at(1, 0)[0] - at(0, 0)[0];
    this.clues.forEach((clue, i) => {
      const [x, y] = at(wheelX(i), -0.98);
      if (short) place(clue, w * 0.16, h * 0.4);
      else if (narrow) place(clue, w / 2, y + 50);
      else place(clue, x, y + 26);
      clue.style.width = short ? "26vw" : narrow ? "min(20rem, 86vw)" : `${unit - 6}px`;
    });
    this.marks = [0, 1, 2].map((i) => ({
      top: at(wheelX(i), 0.87),
      bottom: at(wheelX(i), -0.87),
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
    window.addEventListener("keydown", (e) => this.key(e), { signal });
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape") this.close();
    else if (e.code === "ArrowLeft") this.choose((this.chosen + 2) % 3);
    else if (e.code === "ArrowRight") this.choose((this.chosen + 1) % 3);
    else if (e.code === "ArrowUp") this.turn(this.chosen, 1);
    else if (e.code === "ArrowDown") this.turn(this.chosen, -1);
    else if (/^\d$/.test(e.key) && !this.lock.isOpen) {
      this.lock.faceFront();
      this.lock.wheels[this.chosen].setDigit(Number(e.key));
      this.say("");
      this.choose(Math.min(2, this.chosen + 1));
    } else if (e.code === "Enter" && !(e.target instanceof HTMLButtonElement)) this.pull();
    else return;
    e.preventDefault();
  }

  private partAt(e: MouseEvent): LockPart {
    return this.lock.partAt(...shareOf(this.root, e));
  }

  private take(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as Element).closest("button")) return;
    const part = this.partAt(e);
    if (this.lock.isOpen && part.kind !== "lock") return;
    this.root.setPointerCapture(e.pointerId);
    this.root.style.cursor = "grabbing";
    if (part.kind === "wheel") this.choose(part.wheel);
    this.grab = {
      part,
      x: e.clientX,
      y: e.clientY,
      ...this.lock.turn,
      angle: part.kind === "wheel" ? this.lock.wheels[part.wheel].heldAt : 0,
      speed: 0,
      time: e.timeStamp,
      moved: false,
    };
  }

  private move(e: PointerEvent): void {
    const { grab } = this;
    if (!grab) {
      if (e.pointerType !== "mouse") return;
      this.root.style.cursor = this.partAt(e).kind === "lock" ? "grab" : "ns-resize";
      return;
    }
    const dx = e.clientX - grab.x;
    const dy = e.clientY - grab.y;
    if (Math.hypot(dx, dy) > 4) grab.moved = true;
    if (grab.part.kind === "wheel") {
      const wheel = this.lock.wheels[grab.part.wheel];
      const next = grab.angle - this.lock.wheelTurn(dy, this.root.clientHeight);
      grab.speed = ((next - wheel.heldAt) * 1000) / Math.max(1, e.timeStamp - grab.time);
      grab.time = e.timeStamp;
      wheel.hold(next);
      if (grab.moved) this.say("");
    } else if (grab.part.kind === "shackle") this.lock.pullShackle(-dy / PULL_PX);
    else this.lock.turnLock(grab.yaw - dx * 0.0085, grab.pitch - dy * 0.004);
  }

  private release(): void {
    const { grab } = this;
    if (!grab) return;
    this.grab = null;
    this.root.style.cursor = "";
    if (grab.part.kind === "wheel") {
      // A finger that stopped before letting go gives no flick.
      const flick = performance.now() - grab.time < 60 ? grab.speed : 0;
      this.lock.wheels[grab.part.wheel].release(flick);
      this.read();
    } else if (grab.part.kind === "shackle") {
      const pulled = this.lock.pull > 0.55;
      this.lock.pullShackle(0);
      if (pulled || !grab.moved) this.pull();
    } else this.lock.releaseLock();
  }
}
