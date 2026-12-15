import "@/ui/html/gateLock.css";
import "@/ui/html/hallClock.css";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { t } from "@/data/strings";
import { arrow, button, el, shareOf } from "./closeUpDom";
import type { ClockHand } from "./clockTrain";
import { HallClockCloseUp } from "./HallClockCloseUp";

export interface HallClockOptions {
  hour: number;
  minute: number;
  clues: readonly string[];
  /** The material of the wall behind it. */
  wall: PBRMaterial | null;
  /** Draws this scene in place of the world until called again with null. */
  show: (scene: Scene | null) => void;
  /** A minute ticked past under her hand. */
  onTick: () => void;
  /** The chime is struck: "done" steps back by itself, "dark" does too, and the lamp sinks. */
  onStrike: (hour: number, minute: number) => { then: "stay" | "done" | "dark"; message: string };
  /** Once, when the screen goes: the time the hands were left at. */
  onClose: (hour: number, minute: number) => void;
}

const TAU = Math.PI * 2;
/** How long the struck clock stays before the house takes over, in milliseconds. */
const STRUCK_HOLD_MS = 1500;
/** Spinning a hand ticks no faster than this, in milliseconds. */
const TICK_GAP_MS = 45;
const twoDigits = (n: number) => String(n).padStart(2, "0");

const period = (hour: number): string => {
  if (hour === 0) return t("puzzle.clock.midnight");
  if (hour < 5) return t("puzzle.clock.night");
  if (hour < 12) return t("puzzle.clock.morning");
  return hour < 18 ? t("puzzle.clock.afternoon") : t("puzzle.clock.evening");
};

/**
 * The hall clock's close-up: take a hand and turn it, round and round if need be; the moon and
 * sun in the dial show which half of the day it is. Then strike the chime. Everything also works
 * from the keyboard and from the buttons.
 */
export class HallClockScreen {
  private readonly root = el("div", "gl-screen hc-screen");
  private readonly status = el("p", "gl-status");
  private readonly time = el("p", "hc-time");
  private readonly period = el("p", "hc-period");
  private readonly clock: HallClockCloseUp;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private grab: { hand: ClockHand; from: number; last: number; turned: number } | null = null;
  private scrolled = 0;
  private lastTick = 0;
  private struck = false;
  private closed = false;

  constructor(
    engine: AbstractEngine,
    private readonly options: HallClockOptions,
  ) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.clock = new HallClockCloseUp(
      engine,
      options.hour,
      options.minute,
      () => this.tick(),
      still,
      options.wall,
    );

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.clock.title"));
    const known = el("div", "hc-known gl-words");
    const clues = el("ul", "hc-clues");
    clues.append(...options.clues.map((clue) => el("li", "", clue)));
    known.append(
      el("p", "gl-place", t("puzzle.clock.eyebrow")),
      el("h2", "gl-title", t("puzzle.clock.title")),
      clues,
    );

    this.status.setAttribute("role", "status");
    const set = el("div", "hc-set gl-words");
    const reading = el("div", "hc-reading");
    reading.append(
      arrow("M15 1 8 7l7 6", t("puzzle.clock.back"), () => this.turn(-1)),
      this.time,
      arrow("m11 1 7 6-7 6", t("puzzle.clock.forward"), () => this.turn(1)),
    );
    const strike = button("ui-button ui-button-primary", t("puzzle.clock.strike"), () =>
      this.strike(),
    );
    const actions = el("div", "gl-actions");
    actions.append(
      button("ui-button", t("puzzle.stepBack"), () => this.close()),
      strike,
    );
    set.append(
      this.period,
      reading,
      this.status,
      actions,
      el("p", "gl-how", t("puzzle.clock.how")),
      el("p", "gl-keys", t("puzzle.clock.keys")),
    );
    this.root.append(known, set);
    document.body.append(this.root);

    this.listen();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.root);
    this.layout();
    this.read();
    strike.focus({ preventScroll: true });
    // Black until every texture and shader is in: the clock must not assemble itself on screen.
    void this.clock.ready.then(() => {
      if (this.closed) return;
      options.show(this.clock.scene);
      requestAnimationFrame(() => this.root.classList.add("gl-ready"));
    });
  }

  /** Steps back from the clock. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.resize.disconnect();
    this.root.remove();
    this.options.show(null);
    const { hour, minute } = this.clock.train;
    this.clock.dispose();
    this.options.onClose(hour, minute);
  }

  private tick(): void {
    this.read();
    const now = performance.now();
    if (now - this.lastTick < TICK_GAP_MS) return;
    this.lastTick = now;
    this.options.onTick();
  }

  private read(): void {
    const { hour, minute } = this.clock.train;
    this.time.textContent = `${twoDigits(hour)}:${twoDigits(minute)}`;
    this.period.textContent = period(hour);
  }

  private turn(minutes: number): void {
    if (this.struck || this.grab) return;
    this.status.textContent = "";
    this.clock.choose(Math.abs(minutes) === 60 ? "hour" : "minute");
    this.clock.train.turn(minutes);
    this.read();
  }

  private strike(): void {
    if (this.struck) return;
    this.release();
    const { hour, minute } = this.clock.train;
    const { then, message } = this.options.onStrike(hour, minute);
    this.status.textContent = message;
    if (then === "stay") return;
    this.struck = true;
    this.clock.choose(null);
    if (then === "dark") this.clock.darken();
    this.root.classList.add("gl-opened");
    this.root.classList.toggle("hc-dark", then === "dark");
    window.setTimeout(() => this.close(), STRUCK_HOLD_MS);
  }

  private layout(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    const tall = w < h * 1.15;
    this.root.classList.toggle("hc-tall", tall);
    const view = tall
      ? { width: 3.4, height: 5.6, dialV: 0.44 }
      : { width: 5.6, height: 5.75, dialV: 0.335 };
    this.clock.frame(w / h, view);
    // The words keep clear of the case, wherever the window puts it.
    const half = (1.75 * h) / Math.max(view.height, (view.width * h) / w);
    this.root.style.setProperty("--hc-half", `${half}px`);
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
        const touch = this.clock.touch(...shareOf(root, e));
        if (!touch) return;
        this.scrolled += e.deltaY;
        if (Math.abs(this.scrolled) <= 20) return;
        this.turn(Math.sign(this.scrolled) * (touch.hand === "hour" ? 60 : 1));
        this.scrolled = 0;
      },
      { signal, passive: false },
    );
    window.addEventListener("keydown", (e) => this.key(e), { signal });
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Escape") this.close();
    else if (e.code === "ArrowLeft") this.turn(-1);
    else if (e.code === "ArrowRight") this.turn(1);
    else if (e.code === "ArrowUp") this.turn(60);
    else if (e.code === "ArrowDown") this.turn(-60);
    else if (e.code === "Enter" && !(e.target instanceof HTMLButtonElement)) this.strike();
    else return;
    e.preventDefault();
  }

  private take(e: PointerEvent): void {
    if (this.struck || e.button !== 0 || (e.target as Element).closest("button")) return;
    const touch = this.clock.touch(...shareOf(this.root, e));
    if (!touch) return;
    this.root.setPointerCapture(e.pointerId);
    this.root.style.cursor = "grabbing";
    this.clock.choose(touch.hand);
    this.grab = {
      hand: touch.hand,
      from: this.clock.train.heldAt,
      last: touch.angle,
      turned: 0,
    };
  }

  private move(e: PointerEvent): void {
    const { grab } = this;
    const at = shareOf(this.root, e);
    if (!grab) {
      if (e.pointerType !== "mouse" || this.struck) return;
      const touch = this.clock.touch(...at);
      this.root.style.cursor = touch ? "grab" : "";
      this.clock.choose(touch?.hand ?? null);
      return;
    }
    // Summed from one move to the next, so a hand can be wound round and round.
    const angle = this.clock.angleAt(...at);
    const moved = angle - grab.last;
    grab.turned += moved - Math.round(moved / TAU) * TAU;
    grab.last = angle;
    this.clock.train.drag(grab.hand, grab.from, grab.turned);
    this.status.textContent = "";
  }

  private release(): void {
    if (!this.grab) return;
    this.grab = null;
    this.root.style.cursor = "";
    this.clock.choose(null);
    this.clock.train.release();
    this.read();
  }
}
