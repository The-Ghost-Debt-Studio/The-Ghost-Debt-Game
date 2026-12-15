import "@/ui/html/gramophonePuzzle.css";
import { t } from "@/data/strings";
import {
  GRAMOPHONE_PASSWORD,
  SOK_WALL_CLUES,
  checkGramophonePassword,
} from "../data/investigation";

export interface GramophonePuzzleOptions {
  getSolved: () => boolean;
  /** Which of the 4 wall marks (`1..4`) Sora has already inspected up close. */
  getFoundWallClues?: () => readonly boolean[];
  onSolve: () => void;
  onStepBack: () => void;
  playClick?: (kind: "crank" | "tick" | "needle" | "lock" | "error") => void;
}

/**
 * Clean 4-digit brass cipher keypad for Uncle Sok's 1928 gramophone:
 * Enter the 4-digit password chalked as marks I · II · III · IV across the walls
 * of Uncle Sok's study (`4715`) to unlock clear playback of his recording.
 * Works via keyboard (`0–9`, `Backspace`, `Enter`, `Esc`) or mouse/touch keypad.
 */
export class GramophonePuzzleScreen {
  private readonly root: HTMLDivElement;
  private readonly slotEls: HTMLDivElement[] = [];
  private readonly slotHintEls: HTMLSpanElement[] = [];
  private readonly waveEl: HTMLDivElement;
  private readonly waveBars: HTMLDivElement[] = [];
  private readonly statusEl: HTMLParagraphElement;
  private readonly unlockBtn: HTMLButtonElement;
  private readonly abort = new AbortController();

  private digits = "";
  private waveClock = 0;
  private feedback: { text: string; tone: "neutral" | "warn" | "ok" } | null = null;
  private closed = false;

  constructor(private readonly options: GramophonePuzzleOptions) {
    this.root = document.createElement("div");
    this.root.className = "gp-screen";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.gramophone.title"));

    const head = document.createElement("div");
    head.className = "gp-head";
    const eyebrow = document.createElement("p");
    eyebrow.className = "gp-eyebrow";
    eyebrow.textContent = t("puzzle.gramophone.eyebrow");
    const title = document.createElement("h2");
    title.className = "gp-title";
    title.textContent = t("puzzle.gramophone.title");
    const clue = document.createElement("p");
    clue.className = "gp-clue";
    clue.textContent = t("puzzle.gramophone.clue");
    head.append(eyebrow, title, clue);

    const consoleBox = document.createElement("div");
    consoleBox.className = "gp-console";

    const noteCard = document.createElement("div");
    noteCard.className = "gp-note";
    noteCard.textContent = t("puzzle.gramophone.journalHint");

    // 4 engraved brass digit slots (I · II · III · IV)
    const slotsRow = document.createElement("div");
    slotsRow.className = "gp-code-slots";
    const found = options.getFoundWallClues?.() ?? [];
    for (let i = 0; i < GRAMOPHONE_PASSWORD.length; i++) {
      const spec = SOK_WALL_CLUES[i];
      const cell = document.createElement("div");
      cell.className = "gp-code-cell";
      const roman = document.createElement("span");
      roman.className = "gp-code-roman";
      roman.textContent = spec.roman;
      const val = document.createElement("div");
      val.className = "gp-code-digit";
      val.textContent = "—";
      const hint = document.createElement("span");
      hint.className = "gp-code-found";
      hint.textContent = found[i] ? `${spec.roman} = ${spec.digit}` : "?";
      hint.classList.toggle("gp-code-found-known", !!found[i]);
      cell.append(roman, val, hint);
      this.slotEls.push(val);
      this.slotHintEls.push(hint);
      slotsRow.append(cell);
    }

    // Compact 3x4 tactile brass keypad (works on mouse, touch, or keyboard)
    const keypad = document.createElement("div");
    keypad.className = "gp-keypad";
    const layout: readonly string[] = [
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
      "9",
      "clear",
      "0",
      "back",
    ];
    for (const key of layout) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = key === "clear" || key === "back" ? "gp-key-btn gp-key-action" : "gp-key-btn";
      btn.textContent = key === "clear" ? t("puzzle.gramophone.clear") : key === "back" ? "⌫" : key;
      btn.addEventListener("click", () => {
        if (key === "clear") this.clearDigits();
        else if (key === "back") this.backspace();
        else this.pressDigit(key);
      });
      keypad.append(btn);
    }

    // Live clarity waveform + status + Unlock button
    this.waveEl = document.createElement("div");
    this.waveEl.className = "gp-wave";
    for (let i = 0; i < 16; i++) {
      const bar = document.createElement("div");
      bar.className = "gp-wave-bar";
      bar.style.height = "5px";
      this.waveBars.push(bar);
      this.waveEl.append(bar);
    }

    this.statusEl = document.createElement("p");
    this.statusEl.className = "gp-status";
    this.statusEl.setAttribute("role", "status");

    this.unlockBtn = document.createElement("button");
    this.unlockBtn.type = "button";
    this.unlockBtn.className = "gp-play-btn";
    this.unlockBtn.textContent = t("puzzle.gramophone.playBtn");
    this.unlockBtn.addEventListener("click", () => this.trySubmit());

    const foot = document.createElement("div");
    foot.className = "gp-foot";
    const keys = document.createElement("p");
    keys.className = "gp-keys";
    keys.textContent = t("puzzle.gramophone.keys");
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "ui-button";
    backBtn.textContent = t("puzzle.stepBack");
    backBtn.addEventListener("click", () => this.options.onStepBack());
    foot.append(keys, backBtn);

    consoleBox.append(noteCard, slotsRow, keypad, this.waveEl, this.statusEl, this.unlockBtn, foot);
    this.root.append(head, consoleBox);
    document.body.append(this.root);

    this.listen();
    this.render();
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  /** Normalized audio clarity (0..1) rising as matching password digits are entered. */
  get clarity(): number {
    if (this.options.getSolved()) return 1;
    const { matchedCount } = checkGramophonePassword(this.digits);
    return 0.16 + (matchedCount / GRAMOPHONE_PASSWORD.length) * 0.72;
  }

  pressDigit(digit: string): void {
    if (this.closed || this.options.getSolved()) return;
    if (!/^\d$/.test(digit) || this.digits.length >= GRAMOPHONE_PASSWORD.length) return;
    this.digits += digit;
    this.feedback = null;
    this.options.playClick?.("tick");
    this.render();
  }

  backspace(): void {
    if (this.closed || this.options.getSolved() || !this.digits.length) return;
    this.digits = this.digits.slice(0, -1);
    this.feedback = null;
    this.options.playClick?.("tick");
    this.render();
  }

  clearDigits(): void {
    if (this.closed || this.options.getSolved() || !this.digits.length) return;
    this.digits = "";
    this.feedback = null;
    this.options.playClick?.("tick");
    this.render();
  }

  trySubmit(): void {
    if (this.closed || this.options.getSolved()) return;
    if (this.digits.length < GRAMOPHONE_PASSWORD.length) {
      this.feedback = { text: t("puzzle.gramophone.needFour"), tone: "warn" };
      this.options.playClick?.("error");
      this.render();
      return;
    }
    const { solved, matchedCount } = checkGramophonePassword(this.digits);
    if (solved) {
      this.feedback = { text: t("puzzle.gramophone.locked"), tone: "ok" };
      this.options.playClick?.("lock");
      this.render();
      this.options.onSolve();
      return;
    }
    this.feedback = {
      text: t("puzzle.gramophone.wrongCode", { n: matchedCount }),
      tone: "warn",
    };
    this.options.playClick?.("error");
    this.render();
  }

  notifySolved(): void {
    this.feedback = { text: t("puzzle.gramophone.locked"), tone: "ok" };
    this.render();
  }

  update(dt: number): void {
    if (this.closed) return;
    this.waveClock += dt;
    const c = this.clarity;
    const solved = this.options.getSolved();
    this.waveEl.classList.toggle("gp-clear", solved || c >= 0.82);
    this.waveEl.classList.toggle("gp-warm", !solved && c >= 0.45 && c < 0.82);
    for (let i = 0; i < this.waveBars.length; i++) {
      const jitter = Math.sin(this.waveClock * (11 - c * 6) + i * 1.9);
      const harmonic = Math.sin(this.waveClock * 5.2 + i * 0.55);
      const amp = 0.25 + 0.75 * Math.abs(harmonic * c + jitter * (1 - c));
      this.waveBars[i].style.height = `${Math.round(4 + amp * 18)}px`;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.root.remove();
  }

  private render(): void {
    const solved = this.options.getSolved();
    for (let i = 0; i < this.slotEls.length; i++) {
      const ch = this.digits[i];
      this.slotEls[i].textContent = ch ?? "—";
      this.slotEls[i].classList.toggle("gp-code-filled", !!ch);
      this.slotEls[i].classList.toggle(
        "gp-code-active",
        !solved && i === this.digits.length && this.digits.length < GRAMOPHONE_PASSWORD.length,
      );
    }

    const ready = this.digits.length === GRAMOPHONE_PASSWORD.length;
    this.unlockBtn.classList.toggle("gp-play-ready", !solved && ready);

    if (this.feedback) {
      this.statusEl.textContent = this.feedback.text;
      this.statusEl.className = `gp-status gp-status-${this.feedback.tone}`;
    } else if (solved) {
      this.statusEl.textContent = t("puzzle.gramophone.locked");
      this.statusEl.className = "gp-status gp-status-ok";
    } else if (ready) {
      this.statusEl.textContent = t("puzzle.gramophone.readyToPlay");
      this.statusEl.className = "gp-status gp-status-ok";
    } else {
      this.statusEl.textContent = t("puzzle.gramophone.progress", {
        n: this.digits.length,
      });
      this.statusEl.className = "gp-status";
    }
  }

  private listen(): void {
    window.addEventListener(
      "keydown",
      (event) => {
        if (this.closed) return;
        if (event.code === "Escape") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.options.onStepBack();
          return;
        }
        if (event.code === "Enter" || event.code === "NumpadEnter") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.trySubmit();
          return;
        }
        if (event.code === "Backspace" || event.code === "Delete") {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.backspace();
          return;
        }
        if (/^[0-9]$/.test(event.key)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          this.pressDigit(event.key);
        }
      },
      { capture: true, signal: this.abort.signal },
    );
  }
}
