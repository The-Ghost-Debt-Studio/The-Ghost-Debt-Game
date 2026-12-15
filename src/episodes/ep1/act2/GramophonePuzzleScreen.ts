import "@/ui/html/gramophonePuzzle.css";
import { t } from "@/data/strings";
import { GRAMOPHONE_CODE } from "../data/investigation";

export interface GramophonePuzzleOptions {
  getRpm: () => number;
  getSolved: () => boolean;
  onSetRpm: (rpm: number) => void;
  onSolve: () => void;
  onStepBack: () => void;
  playClick?: (kind: "crank" | "tick" | "needle" | "lock" | "error") => void;
}

/**
 * Clean, easy-to-play 3-step click calibration screen for Uncle Sok's 1928 gramophone:
 * 1. Click the brass crank **4 times** (one turn for each life in the pact)
 * 2. Pick **78 RPM** on the stepped brass speed dial (straightens the live audio immediately)
 * 3. Lower the brass needle onto **Groove 2**
 * Then press **Play Clear Recording** — zero draining timers, zero slider drag bugs.
 */
export class GramophonePuzzleScreen {
  private readonly root: HTMLDivElement;
  private readonly windCountEl: HTMLSpanElement;
  private readonly windPips: HTMLSpanElement[] = [];
  private readonly crankIcon: HTMLSpanElement;
  private readonly rpmButtons = new Map<number, HTMLButtonElement>();
  private readonly grooveButtons = new Map<number, HTMLButtonElement>();
  private readonly waveEl: HTMLDivElement;
  private readonly waveBars: HTMLDivElement[] = [];
  private readonly playBtn: HTMLButtonElement;
  private readonly statusEl: HTMLParagraphElement;
  private readonly abort = new AbortController();

  private winds = 0;
  private rpm: number;
  private groove = 1;
  private crankSpin = 0;
  private waveClock = 0;
  private feedback: { text: string; tone: "neutral" | "warn" | "ok" } | null = null;
  private closed = false;

  constructor(private readonly options: GramophonePuzzleOptions) {
    // Snap initial RPM to the closest clean stop so one button is always visibly active
    const cur = options.getRpm();
    this.rpm = GRAMOPHONE_CODE.rpmStops.reduce((best, stop) =>
      Math.abs(stop - cur) < Math.abs(best - cur) ? stop : best,
    );

    this.root = document.createElement("div");
    this.root.className = "gp-screen";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.gramophone.title"));

    // Header + Sok's journal clue card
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

    // Parchment clue note from Sok's journal so the player always has a clear hint
    const noteCard = document.createElement("div");
    noteCard.className = "gp-note";
    noteCard.textContent = t("puzzle.gramophone.journalHint");

    // Step 1: Wind the brass crank (click N times)
    const step1 = document.createElement("div");
    step1.className = "gp-step-card";
    const step1Head = document.createElement("div");
    step1Head.className = "gp-card-label";
    const step1Name = document.createElement("span");
    step1Name.textContent = t("puzzle.gramophone.step1");
    this.windCountEl = document.createElement("span");
    this.windCountEl.className = "gp-readout";
    step1Head.append(step1Name, this.windCountEl);

    const crankRow = document.createElement("div");
    crankRow.className = "gp-crank-row";

    const crankBtn = document.createElement("button");
    crankBtn.type = "button";
    crankBtn.className = "gp-crank-btn";
    this.crankIcon = document.createElement("span");
    this.crankIcon.className = "gp-crank-icon";
    this.crankIcon.textContent = "↻";
    const crankTxt = document.createElement("span");
    crankTxt.textContent = t("puzzle.gramophone.windBtn");
    crankBtn.append(this.crankIcon, crankTxt);
    crankBtn.addEventListener("click", () => this.windCrank());

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "gp-reset-btn";
    resetBtn.textContent = t("puzzle.gramophone.resetWinds");
    resetBtn.addEventListener("click", () => this.resetWinds());

    crankRow.append(crankBtn, resetBtn);

    const pipsRow = document.createElement("div");
    pipsRow.className = "gp-pips";
    for (let i = 1; i <= GRAMOPHONE_CODE.maxWinds; i++) {
      const pip = document.createElement("span");
      pip.className = "gp-pip";
      pip.textContent = String(i);
      this.windPips.push(pip);
      pipsRow.append(pip);
    }
    step1.append(step1Head, crankRow, pipsRow);

    // Step 2: Speed selector (click exact RPM notch)
    const step2 = document.createElement("div");
    step2.className = "gp-step-card";
    const step2Head = document.createElement("div");
    step2Head.className = "gp-card-label";
    const step2Name = document.createElement("span");
    step2Name.textContent = t("puzzle.gramophone.step2");
    step2Head.append(step2Name);

    const rpmRow = document.createElement("div");
    rpmRow.className = "gp-choice-row";
    for (const stop of GRAMOPHONE_CODE.rpmStops) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gp-choice-btn";
      btn.textContent = `${stop} RPM`;
      btn.addEventListener("click", () => this.selectRpm(stop));
      this.rpmButtons.set(stop, btn);
      rpmRow.append(btn);
    }
    step2.append(step2Head, rpmRow);

    // Step 3: Needle groove selector
    const step3 = document.createElement("div");
    step3.className = "gp-step-card";
    const step3Head = document.createElement("div");
    step3Head.className = "gp-card-label";
    const step3Name = document.createElement("span");
    step3Name.textContent = t("puzzle.gramophone.step3");
    step3Head.append(step3Name);

    const grooveRow = document.createElement("div");
    grooveRow.className = "gp-choice-row gp-choice-row-3";
    for (const g of GRAMOPHONE_CODE.grooves) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "gp-choice-btn";
      btn.textContent = t("puzzle.gramophone.grooveOption", { n: g });
      btn.addEventListener("click", () => this.selectGroove(g));
      this.grooveButtons.set(g, btn);
      grooveRow.append(btn);
    }
    step3.append(step3Head, grooveRow);

    // Live clarity waveform + status + big Play button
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

    this.playBtn = document.createElement("button");
    this.playBtn.type = "button";
    this.playBtn.className = "gp-play-btn";
    this.playBtn.textContent = t("puzzle.gramophone.playBtn");
    this.playBtn.addEventListener("click", () => this.tryPlay());

    // Footer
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

    consoleBox.append(
      noteCard,
      step1,
      step2,
      step3,
      this.waveEl,
      this.statusEl,
      this.playBtn,
      foot,
    );
    this.root.append(head, consoleBox);
    document.body.append(this.root);

    this.listen();
    this.renderControls();
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  /** Number of the 3 calibration settings currently matching Uncle Sok's code (0..3). */
  get matchedCount(): number {
    let n = 0;
    if (this.winds === GRAMOPHONE_CODE.winds) n++;
    if (this.rpm === GRAMOPHONE_CODE.rpm) n++;
    if (this.groove === GRAMOPHONE_CODE.groove) n++;
    return n;
  }

  /** Normalized audio clarity (0..1) driven by the 3 calibration controls. */
  get clarity(): number {
    if (this.options.getSolved()) return 1;
    const speedScore = Math.max(0, 1 - Math.abs(this.rpm - GRAMOPHONE_CODE.rpm) / 14);
    const windScore = this.winds === GRAMOPHONE_CODE.winds ? 1 : this.winds > 0 ? 0.45 : 0.15;
    const grooveScore = this.groove === GRAMOPHONE_CODE.groove ? 1 : 0.35;
    return Math.max(0, Math.min(1, speedScore * 0.55 + windScore * 0.25 + grooveScore * 0.2));
  }

  get allMatched(): boolean {
    return this.matchedCount === 3;
  }

  windCrank(): void {
    if (this.closed || this.options.getSolved()) return;
    // Wrap cleanly after maxWinds back to 1 so a player can never get stuck
    this.winds = this.winds >= GRAMOPHONE_CODE.maxWinds ? 1 : this.winds + 1;
    this.crankSpin++;
    this.crankIcon.style.transform = `rotate(${this.crankSpin * 180}deg)`;
    this.feedback = null;
    this.options.playClick?.("crank");
    this.renderControls();
  }

  resetWinds(): void {
    if (this.closed || this.options.getSolved()) return;
    this.winds = 0;
    this.feedback = null;
    this.options.playClick?.("tick");
    this.renderControls();
  }

  selectRpm(stop: number): void {
    if (this.closed || this.options.getSolved()) return;
    this.rpm = stop;
    this.feedback = null;
    this.options.onSetRpm(stop);
    this.options.playClick?.("tick");
    this.renderControls();
  }

  selectGroove(g: number): void {
    if (this.closed || this.options.getSolved()) return;
    this.groove = g;
    this.feedback = null;
    this.options.playClick?.("needle");
    this.renderControls();
  }

  tryPlay(): void {
    if (this.closed || this.options.getSolved()) return;
    if (this.allMatched) {
      this.feedback = { text: t("puzzle.gramophone.locked"), tone: "ok" };
      this.options.playClick?.("lock");
      this.renderControls();
      this.options.onSolve();
      return;
    }
    this.options.playClick?.("error");
    if (this.winds !== GRAMOPHONE_CODE.winds) {
      this.feedback = {
        text:
          this.winds < GRAMOPHONE_CODE.winds
            ? t("puzzle.gramophone.needMoreWinds")
            : t("puzzle.gramophone.tooManyWinds"),
        tone: "warn",
      };
    } else if (this.rpm !== GRAMOPHONE_CODE.rpm) {
      this.feedback = {
        text:
          this.rpm < GRAMOPHONE_CODE.rpm
            ? t("puzzle.gramophone.tooSlow")
            : t("puzzle.gramophone.tooFast"),
        tone: "warn",
      };
    } else {
      this.feedback = { text: t("puzzle.gramophone.wrongGroove"), tone: "warn" };
    }
    this.renderControls();
  }

  /** Lightweight waveform animation only — never mutates buttons or focus at 60 fps. */
  update(dt: number): void {
    if (this.closed) return;
    this.waveClock += dt;
    const c = this.clarity;
    const ready = this.allMatched || this.options.getSolved();
    this.waveEl.classList.toggle("gp-clear", ready);
    this.waveEl.classList.toggle("gp-warm", !ready && c >= 0.55);
    const tNow = this.waveClock;
    for (let i = 0; i < this.waveBars.length; i++) {
      const center = 1 - Math.abs(i - 7.5) / 8.5;
      const harmonic = ready
        ? 0.55 + 0.45 * Math.sin(tNow * 6.2 - i * 0.42)
        : 0.25 + 0.75 * Math.abs(Math.sin(tNow * (10 + i * 1.5) + i * 1.9));
      const amp = 0.25 + 0.75 * c;
      const px = Math.max(3, Math.round(4 + 17 * center * harmonic * amp));
      this.waveBars[i].style.height = `${px}px`;
    }
  }

  notifySolved(): void {
    if (this.closed) return;
    this.feedback = { text: t("puzzle.gramophone.locked"), tone: "ok" };
    this.renderControls();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.root.remove();
  }

  private listen(): void {
    const { signal } = this.abort;
    window.addEventListener(
      "keydown",
      (e) => {
        if (this.closed) return;
        if (e.code === "Escape") {
          e.preventDefault();
          this.options.onStepBack();
        } else if (e.code === "KeyW") {
          e.preventDefault();
          this.windCrank();
        } else if (e.code === "Enter" || e.code === "Space") {
          e.preventDefault();
          this.tryPlay();
        }
      },
      { signal },
    );
  }

  private renderControls(): void {
    const solved = this.options.getSolved();
    this.windCountEl.textContent = t("puzzle.gramophone.windCount", { n: this.winds });

    for (let i = 0; i < this.windPips.length; i++) {
      const idx = i + 1;
      const pip = this.windPips[i];
      pip.classList.toggle("gp-pip-on", idx <= this.winds);
      pip.classList.toggle("gp-pip-over", this.winds > GRAMOPHONE_CODE.winds && idx <= this.winds);
    }

    for (const [stop, btn] of this.rpmButtons) {
      const selected = stop === this.rpm;
      btn.classList.toggle("gp-choice-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    }

    for (const [g, btn] of this.grooveButtons) {
      const selected = g === this.groove;
      btn.classList.toggle("gp-choice-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    }

    this.playBtn.classList.toggle("gp-play-ready", this.allMatched || solved);

    this.statusEl.classList.remove("gp-status-warn", "gp-status-ok");
    if (this.feedback) {
      if (this.feedback.tone === "warn") this.statusEl.classList.add("gp-status-warn");
      if (this.feedback.tone === "ok") this.statusEl.classList.add("gp-status-ok");
      this.statusEl.textContent = this.feedback.text;
    } else if (solved) {
      this.statusEl.classList.add("gp-status-ok");
      this.statusEl.textContent = t("puzzle.gramophone.locked");
    } else if (this.allMatched) {
      this.statusEl.classList.add("gp-status-ok");
      this.statusEl.textContent = t("puzzle.gramophone.readyToPlay");
    } else {
      this.statusEl.textContent = t("puzzle.gramophone.progress", { n: this.matchedCount });
    }
  }
}
