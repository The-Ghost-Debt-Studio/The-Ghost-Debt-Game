import "./story.css";
import { setControlText } from "./controlText";
import "./entry.css";
import { LOGO, t, type StringKey } from "@/data/strings";
import { WelcomeAmbience } from "@/audio/WelcomeAmbience";
import { readWelcomeSettings } from "./welcomeScreen";

export type { StringKey };

/** Upcoming chapter/scene identifier used to tailor the Listen Carefully screen's live backdrop. */
export type EntrySceneTheme = "studio" | "taxi" | "village" | "pagoda" | "drowned";

export interface EntryScreenOptions {
  /** Upcoming scene theme for dynamic backdrop grading. */
  scene?: EntrySceneTheme;
  /** Show the live rendered 3D upcoming scene behind a blurred VHS veil (defaults to true when `scene` is set). */
  liveBackdrop?: boolean;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  document.body.appendChild(node);
  return node;
}

/** While the game is paused, story timing (subtitles, fades) holds where it is. */
export const storyClock = { paused: false };

/** Resolves after `seconds` of unpaused time. */
const after = (seconds: number) =>
  new Promise<void>((done) => {
    let left = seconds * 1000;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      if (!storyClock.paused) left -= now - last;
      last = now;
      if (left <= 0) done();
      else setTimeout(tick, Math.min(left, 100));
    };
    setTimeout(tick, Math.min(left, 100));
  });

/**
 * Control hints with shared type and keycaps that fade: shown the first time an action
 * is needed, never again once the player has done it (Controls and Interface, 6.3).
 */
/** Hints that name the mouse or W A S D, as they read with the touch controls. */
const TOUCH_HINTS: Partial<Record<StringKey, StringKey>> = {
  "hint.look": "touch.hint.look",
  "hint.taxiLook": "touch.hint.taxiLook",
  "hint.move": "touch.hint.move",
  "hint.use": "touch.hint.use",
  "hint.lamp": "touch.hint.lamp",
  "hint.lightLamp": "touch.hint.lamp",
  "hint.refill": "touch.hint.refill",
  "hint.raise": "touch.hint.raise",
  "hint.underHouse": "touch.hint.underHouse",
  "hint.wardrobeLamp": "touch.hint.wardrobeLamp",
  "hint.walkerHide": "touch.hint.walkerHide",
};

export class Hints {
  /** Playing with the touch controls: hints about the mouse and keys read for touch. */
  touch = false;
  private readonly node = element("div", "story-hint");
  private readonly performedKeys = new Set<string>();
  private current: StringKey | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(key: StringKey, seconds = 7): void {
    if (this.performedKeys.has(key)) return;
    this.current = key;
    const mapped = this.touch ? TOUCH_HINTS[key] : undefined;
    setControlText(this.node, t(mapped ?? key), this.touch && !mapped);
    this.node.classList.add("shown");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), seconds * 1000);
  }

  /** The player has done it: hide the hint and never show it again. */
  performed(key: StringKey): void {
    this.performedKeys.add(key);
    if (this.current === key) this.hide();
  }

  hide(): void {
    this.current = null;
    this.node.classList.remove("shown");
  }
}

/** Characters that fit two subtitle lines on a small laptop screen. */
const SUBTITLE_CHARS = 60;

/** Splits a line after sentences or pauses (". ", "… ", "? ", "។ ") into pieces of two lines at most. */
export function subtitleChunks(text: string, max = SUBTITLE_CHARS): string[] {
  const parts = text.match(/[.?!…—។]*[^.?!…—។]+[.?!…—។]+\s*|[.?!…—។]*[^.?!…—។]+$/g) ?? [text];
  const chunks: string[] = [];
  for (const part of parts) {
    const last = chunks.at(-1);
    if (last !== undefined && (last + part).trim().length <= max)
      chunks[chunks.length - 1] = last + part;
    else chunks.push(part);
  }
  return chunks.map((c) => c.trim()).filter(Boolean);
}

export interface Objective {
  text: string;
  /** Ticked off: shown struck through. */
  done?: boolean;
  /** An item under the line above it. */
  sub?: boolean;
  /** Quiet warning emphasis (e.g. dying incense or low kerosene). */
  urgent?: boolean;
}

export interface ObjectivesOptions {
  /** Optional 0..1 journey/phase hairline tape bar rendered beneath the checklist. */
  progress?: number;
}

/**
 * What to do now, in the top-left corner: one line, or a short checklist that
 * ticks itself off, so the next step is never a guess. On mobile / compact screens
 * the checklist collapses into a small tap-to-expand badge so it never blocks play.
 */
export class Objectives {
  private readonly node = element("div", "story-objectives");
  private readonly toggle = document.createElement("button");
  private readonly panel = document.createElement("div");
  private readonly list = document.createElement("ul");
  private readonly progressTrack = document.createElement("div");
  private readonly progressFill = document.createElement("div");
  private expanded =
    typeof window !== "undefined" && window.innerWidth > 820 && window.innerHeight > 520;
  private lastSignature = "";

  constructor() {
    this.node.setAttribute("role", "status");
    this.node.setAttribute("aria-live", "polite");
    this.toggle.type = "button";
    this.toggle.className = "story-objectives-toggle";
    this.toggle.tabIndex = -1;
    this.node.classList.toggle("expanded", this.expanded);
    this.toggle.setAttribute("aria-expanded", String(this.expanded));
    this.toggle.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
    this.toggle.addEventListener("pointerdown", (e) => e.stopPropagation());
    this.toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      this.expanded = !this.expanded;
      this.node.classList.toggle("expanded", this.expanded);
      this.toggle.setAttribute("aria-expanded", String(this.expanded));
    });
    this.panel.className = "story-objectives-list";
    this.progressTrack.className = "story-objectives-progress";
    this.progressTrack.setAttribute("aria-hidden", "true");
    this.progressTrack.hidden = true;
    this.progressFill.className = "story-objectives-progress-fill";
    this.progressTrack.appendChild(this.progressFill);
    this.panel.append(this.list, this.progressTrack);
    this.node.append(this.toggle, this.panel);
  }

  show(lines: readonly Objective[], options?: ObjectivesOptions): void {
    const signature = lines
      .map((l) => `${l.text}|${l.done ? 1 : 0}|${l.sub ? 1 : 0}|${l.urgent ? 1 : 0}`)
      .join("\n");
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      const items: HTMLLIElement[] = [];
      let remaining = 0;
      for (const line of lines) {
        const item = document.createElement("li");
        item.textContent = line.text;
        item.classList.toggle("done", !!line.done);
        item.classList.toggle("sub", !!line.sub);
        item.classList.toggle("urgent", !!line.urgent);
        if (!line.done && (line.sub || lines.length === 1)) remaining++;
        items.push(item);
      }
      this.list.replaceChildren(...items);
      const label = t("objective.toggle");
      this.toggle.textContent = remaining > 0 ? `${label} · ${remaining}` : label;
      this.toggle.classList.toggle(
        "has-urgent",
        lines.some((l) => l.urgent && !l.done),
      );
    }
    if (typeof options?.progress === "number" && Number.isFinite(options.progress)) {
      const pct = Math.max(0, Math.min(1, options.progress)) * 100;
      this.progressTrack.hidden = false;
      this.progressFill.style.width = `${pct.toFixed(1)}%`;
    } else {
      this.progressTrack.hidden = true;
    }
    this.node.classList.add("shown");
  }

  hide(): void {
    const compact =
      typeof window !== "undefined" && (window.innerWidth <= 820 || window.innerHeight <= 520);
    if (compact) {
      this.expanded = false;
      this.node.classList.remove("expanded");
      this.toggle.setAttribute("aria-expanded", "false");
    }
    this.node.classList.remove("shown");
  }

  dispose(): void {
    this.node.remove();
  }
}

/** Optional audio-locked chunk schedule so multi-sentence subtitles stay in sync with voice playback. */
export interface SubtitleSyncOptions {
  /** Explicit timed chunks (each shown starting at `at` seconds into playback). */
  chunks?: readonly { text: string; at: number }[];
  /** Live playback clock in seconds since speech started; null falls back to unpaused wall time. */
  elapsed?: () => number | null;
}

/** Bottom centre, at most two lines, with the speaker's name (section 6.3). */
export class Subtitles {
  private readonly node = element("div", "story-subtitles");
  private sequence = 0;
  private wakeWaiter: (() => void) | null = null;

  /** Environmental cues yield while a story line is being presented. */
  get active(): boolean {
    return !this.node.hidden;
  }

  constructor() {
    this.node.hidden = true;
    this.node.setAttribute("aria-live", "polite");
    this.node.setAttribute("aria-atomic", "true");
  }

  private render(speaker: string, text: string): void {
    this.node.innerHTML = "";
    const name = document.createElement("b");
    name.textContent = `${speaker}: `;
    this.node.append(name, text);
    this.node.hidden = false;
  }

  private bump(): number {
    this.sequence++;
    const wake = this.wakeWaiter;
    this.wakeWaiter = null;
    wake?.();
    return this.sequence;
  }

  /** A timeline owns visibility; stale timed subtitles cannot overwrite it. */
  show(speaker: string, text: string): void {
    this.bump();
    this.render(speaker, text);
  }

  hide(): void {
    this.bump();
    this.node.hidden = true;
  }

  /** Shows a line; a long one is split at sentence breaks and shown in turn. */
  async say(
    speaker: string,
    text: string,
    seconds: number,
    sync?: SubtitleSyncOptions,
  ): Promise<void> {
    const sequence = this.bump();
    const compact =
      typeof window !== "undefined" && (window.innerWidth <= 680 || window.innerHeight <= 480);

    if (sync && (sync.chunks?.length || sync.elapsed)) {
      const maxChars = compact ? 44 : SUBTITLE_CHARS;
      const baseChunks: { text: string; at: number }[] = sync.chunks?.length
        ? sync.chunks.map((c) => ({ text: c.text.trim(), at: Math.max(0, c.at) }))
        : (() => {
            const parts = subtitleChunks(text, maxChars);
            const totalChars = Math.max(
              1,
              parts.reduce((sum, p) => sum + p.length, 0),
            );
            let cursor = 0;
            return parts.map((p) => {
              const at = cursor;
              cursor += (seconds * p.length) / totalChars;
              return { text: p, at };
            });
          })();

      // Keep compact mobile subtitles legible by sub-splitting any long timed chunk inside its own slot.
      const scheduled: { text: string; at: number; end: number }[] = [];
      for (let i = 0; i < baseChunks.length; i++) {
        const cur = baseChunks[i];
        const end = Math.max(cur.at + 0.35, baseChunks[i + 1]?.at ?? seconds);
        const subParts =
          compact && cur.text.length > maxChars ? subtitleChunks(cur.text, maxChars) : [cur.text];
        const subChars = Math.max(
          1,
          subParts.reduce((sum, p) => sum + p.length, 0),
        );
        let subCursor = cur.at;
        for (let j = 0; j < subParts.length; j++) {
          const part = subParts[j];
          const subEnd =
            j === subParts.length - 1 ? end : subCursor + ((end - cur.at) * part.length) / subChars;
          scheduled.push({ text: part, at: subCursor, end: subEnd });
          subCursor = subEnd;
        }
      }

      let fallbackElapsed = 0;
      let lastNow = performance.now();
      const waitUntil = (targetSeconds: number) =>
        new Promise<void>((done) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          const finish = () => {
            if (timer !== undefined) clearTimeout(timer);
            if (this.wakeWaiter === finish) this.wakeWaiter = null;
            done();
          };
          this.wakeWaiter = finish;
          const step = () => {
            if (sequence !== this.sequence) return finish();
            const now = performance.now();
            if (!storyClock.paused) fallbackElapsed += (now - lastNow) / 1000;
            lastNow = now;
            if (storyClock.paused) {
              timer = setTimeout(step, 50);
              return;
            }
            const live = sync.elapsed?.() ?? null;
            if (live !== null && Number.isFinite(live)) {
              fallbackElapsed = Math.max(fallbackElapsed, live);
            }
            const current = live !== null && Number.isFinite(live) ? live : fallbackElapsed;
            if (current >= targetSeconds) return finish();
            const remainingMs = Math.max(16, Math.min(45, (targetSeconds - current) * 1000));
            timer = setTimeout(step, remainingMs);
          };
          step();
        });

      for (const item of scheduled) {
        if (sequence !== this.sequence) return;
        if (item.at > 0.01) await waitUntil(item.at);
        if (sequence !== this.sequence) return;
        this.render(speaker, item.text);
        await waitUntil(item.end);
      }
      if (sequence === this.sequence) this.node.hidden = true;
      return;
    }

    const chunks = subtitleChunks(text, compact ? 44 : SUBTITLE_CHARS);
    for (const chunk of chunks) {
      if (sequence !== this.sequence) return;
      this.render(speaker, chunk);
      await after((seconds * chunk.length) / text.length);
    }
    if (sequence === this.sequence) this.node.hidden = true;
  }
}

export interface LoadingProgress {
  ratio: number | null;
  detail?: string;
}

/** Black fades, the keyboard entry screen, and title cards. */
export class ScreenFade {
  private readonly node = element("div", "story-fade");
  private readonly card = document.createElement("div");
  private loadingLabel: HTMLElement | null = null;
  private loadingTrack: HTMLElement | null = null;
  private loadingFill: HTMLElement | null = null;
  private loadingDetail: HTMLElement | null = null;

  constructor() {
    this.card.className = "story-card";
    this.node.appendChild(this.card);
  }

  /** Fades the black to `opacity` (1 = black) over `seconds`. */
  async to(opacity: number, seconds: number): Promise<void> {
    this.node.style.transitionDuration = `${seconds}s`;
    this.node.style.opacity = String(opacity);
    await after(seconds);
  }

  /** A card on the black; `button` resolves the promise when clicked. */
  async show(parts: {
    title: string;
    khmer?: string;
    body?: string;
    button?: string;
  }): Promise<void> {
    this.clearLoadingRefs();
    this.card.innerHTML = "";
    const title = document.createElement("h1");
    title.textContent = parts.title;
    this.card.appendChild(title);
    for (const [text, className] of [
      [parts.khmer, "khmer"],
      [parts.body, ""],
    ] as const) {
      if (!text) continue;
      const p = document.createElement("p");
      p.textContent = text;
      if (className) p.className = className;
      this.card.appendChild(p);
    }
    this.card.classList.add("shown");
    if (!parts.button) return;
    const button = document.createElement("button");
    button.className = "ui-button ui-button-primary";
    setControlText(button, parts.button);
    this.card.appendChild(button);
    button.focus({ preventScroll: true });
    await new Promise<void>((done) =>
      button.addEventListener("click", () => done(), { once: true }),
    );
  }

  hideCard(): void {
    this.clearLoadingRefs();
    this.card.classList.remove("shown");
  }

  private clearLoadingRefs(): void {
    this.loadingLabel = null;
    this.loadingTrack = null;
    this.loadingFill = null;
    this.loadingDetail = null;
  }

  /** Shows or clears a quiet loading notice (with optional progress bar) on the black fade. */
  setLoading(message: string | null, progress?: LoadingProgress): void {
    if (!message) {
      this.clearLoadingRefs();
      this.card.classList.remove("shown");
      this.card.replaceChildren();
      return;
    }
    this.node.style.transitionDuration = "0s";
    this.node.style.opacity = "1";
    this.card.classList.remove("story-entry");
    if (!this.loadingLabel) {
      this.card.replaceChildren();
      const wrap = document.createElement("div");
      wrap.className = "story-loading";
      const label = document.createElement("p");
      label.className = "story-loading-label";
      const track = document.createElement("div");
      track.className = "story-progress";
      track.setAttribute("role", "progressbar");
      track.setAttribute("aria-valuemin", "0");
      track.setAttribute("aria-valuemax", "100");
      const fill = document.createElement("div");
      fill.className = "story-progress-fill";
      track.appendChild(fill);
      const detail = document.createElement("p");
      detail.className = "story-loading-detail";
      wrap.append(label, track, detail);
      this.card.appendChild(wrap);
      this.loadingLabel = label;
      this.loadingTrack = track;
      this.loadingFill = fill;
      this.loadingDetail = detail;
    }
    this.loadingLabel.textContent = message;
    if (progress) {
      this.loadingTrack!.hidden = false;
      if (progress.ratio !== null) {
        const clamped = Math.max(0, Math.min(1, progress.ratio));
        const pct = Math.round(clamped * 100);
        this.loadingTrack!.setAttribute("aria-valuenow", String(pct));
        this.loadingFill!.classList.remove("indeterminate");
        this.loadingFill!.style.width = `${(clamped * 100).toFixed(1)}%`;
      } else {
        this.loadingTrack!.removeAttribute("aria-valuenow");
        this.loadingFill!.classList.add("indeterminate");
        this.loadingFill!.style.width = "";
      }
      this.loadingDetail!.textContent = progress.detail ?? "";
      this.loadingDetail!.hidden = !progress.detail;
    } else {
      this.loadingTrack!.hidden = true;
      this.loadingDetail!.hidden = true;
    }
    this.card.classList.add("shown");
  }

  /** Keep audio unlock and pointer capture in the player's activation gesture. */
  async waitForEnter(onEnter: () => void, options: EntryScreenOptions = {}): Promise<void> {
    this.clearLoadingRefs();
    const previousFocus = document.activeElement as HTMLElement | null;
    this.card.replaceChildren();
    this.card.classList.add("story-entry");
    const sceneTheme = options.scene;
    const liveBackdrop = options.liveBackdrop ?? Boolean(sceneTheme);
    // Live blurred preview of the upcoming 3D scene (or fallback studio still when standalone).
    const atmosphere = document.createElement("div");
    atmosphere.className = "entry-atmosphere";
    atmosphere.setAttribute("aria-hidden", "true");
    if (sceneTheme) atmosphere.dataset.scene = sceneTheme;
    const backdropMarkup = liveBackdrop
      ? `<div class="entry-live-veil"></div><div class="entry-scene-tint"></div>`
      : `<div class="entry-room"></div>`;
    atmosphere.innerHTML = `${backdropMarkup}<div class="ui-tape"></div><p class="ui-osd">${t("osd.play")} <span>▶</span></p><div class="entry-shroud"></div>`;
    this.node.prepend(atmosphere);
    const label = document.createElement("img");
    label.className = "entry-logo";
    label.src = LOGO.src;
    label.alt = LOGO.alt;
    label.width = LOGO.width;
    label.height = LOGO.height;
    const title = document.createElement("h1");
    title.id = "entry-title";
    title.textContent = t("start.listen");
    const recommendation = document.createElement("p");
    recommendation.className = "entry-recommendation";
    recommendation.textContent = t("start.note");
    const detail = document.createElement("p");
    detail.className = "entry-detail";
    detail.id = "entry-detail";
    detail.textContent = t("start.detail");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "entry-begin";
    button.setAttribute("aria-keyshortcuts", "Enter");
    button.textContent = t("start.enter");
    // Quiet visual L/R headphone motif matching the listening prompt.
    const ears = document.createElement("div");
    ears.className = "entry-ears";
    ears.setAttribute("aria-hidden", "true");
    ears.innerHTML = "<i></i><span>L</span><b></b><span>R</span><i></i>";
    this.card.append(label, title, recommendation, detail, button, ears);
    this.card.setAttribute("role", "region");
    this.card.setAttribute("aria-labelledby", title.id);
    this.card.setAttribute("aria-describedby", detail.id);
    this.node.classList.add("waiting");
    this.node.classList.toggle("entry-live", liveBackdrop);
    this.card.classList.add("shown");
    button.focus({ preventScroll: true });
    const abort = new AbortController();
    const sound = new WelcomeAmbience(readWelcomeSettings().sound, undefined, undefined, {
      level: 0.58,
      fadeIn: 0.85,
      fadeOut: 0.65,
    });
    sound.setVisible(!document.hidden);
    void sound.unlock();
    const retryUnlock = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === "Enter") return;
      if (!sound.started) void sound.unlock();
    };
    this.node.addEventListener("pointerdown", retryUnlock, { signal: abort.signal });
    window.addEventListener("keydown", retryUnlock, { signal: abort.signal });
    document.addEventListener("visibilitychange", () => sound.setVisible(!document.hidden), {
      signal: abort.signal,
    });
    let entering = false;
    await new Promise<void>((done) => {
      const begin = () => {
        if (entering) return;
        entering = true;
        button.disabled = true;
        onEnter();
        sound.dispose();
        this.node.classList.add("entering");
        this.hideCard();
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setTimeout(done, reducedMotion ? 0 : 650);
      };
      window.addEventListener(
        "keydown",
        (event) => {
          if (
            event.key !== "Enter" ||
            event.isComposing ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey
          )
            return;
          event.preventDefault();
          event.stopImmediatePropagation();
          if (!event.repeat) begin();
        },
        { capture: true, signal: abort.signal },
      );
      button.addEventListener("click", begin, { signal: abort.signal });
    });
    abort.abort();
    sound.dispose();
    this.node.classList.remove("waiting");
    this.node.classList.remove("entry-live");
    this.node.classList.remove("entering");
    atmosphere.remove();
    this.card.classList.remove("story-entry");
    this.card.removeAttribute("role");
    this.card.removeAttribute("aria-labelledby");
    this.card.removeAttribute("aria-describedby");
    this.card.replaceChildren();
    const canvas = document.getElementById("game");
    (canvas ?? previousFocus)?.focus({ preventScroll: true });
  }
}

export interface SatchelEntry {
  name: string;
  note?: string;
}

export interface SatchelAction {
  label: string;
  enabled: boolean;
  perform: () => void;
}

/** Carried items and contextual actions beside the held 3D workspace. */
export class SatchelPanel {
  private readonly node = element("div", "story-satchel");
  private action: SatchelAction | null = null;
  private entries: SatchelEntry[] = [];

  setAction(action: SatchelAction | null): void {
    this.action = action;
    this.node.classList.toggle("has-action", !!action);
    if (this.isOpen) this.open(this.entries);
  }

  constructor() {
    this.node.hidden = true;
    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.isOpen || !this.action || !["KeyE", "Enter"].includes(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat && this.action.enabled) this.action.perform();
      },
      true,
    );
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  open(entries: SatchelEntry[]): void {
    this.entries = entries;
    this.node.innerHTML = "";
    const title = document.createElement("h2");
    title.textContent = t("satchel.title");
    const list = document.createElement("ul");
    for (const entry of entries) {
      const item = document.createElement("li");
      item.textContent = entry.name;
      if (entry.note) {
        const note = document.createElement("span");
        note.textContent = entry.note;
        item.appendChild(note);
      }
      list.appendChild(item);
    }
    if (!entries.length) list.textContent = t("satchel.empty");
    const placeholder = document.createElement("small");
    placeholder.textContent = t("satchel.placeholder");
    this.node.append(title, list);
    if (this.action) {
      const button = document.createElement("button");
      button.className = "ui-button ui-button-primary";
      setControlText(button, this.action.label);
      button.disabled = !this.action.enabled;
      button.onclick = () => this.action?.enabled && this.action.perform();
      this.node.append(button);
    } else this.node.append(placeholder);
    this.node.hidden = false;
  }

  close(): void {
    this.node.hidden = true;
  }
}

/** The small save indicator while a checkpoint is written (section 6.3). */
export class SaveIndicator {
  private readonly node = element("div", "story-saving");
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.node.textContent = t("save.saving");
  }

  set(saving: boolean, result?: "saved" | "failed"): void {
    clearTimeout(this.timer);
    this.node.textContent = saving
      ? t("save.saving")
      : result === "saved"
        ? t("save.saved")
        : t("save.failed");
    this.node.setAttribute("role", "status");
    this.node.classList.toggle("shown", saving || result !== undefined);
    if (!saving) this.timer = setTimeout(() => this.node.classList.remove("shown"), 3500);
  }
}
