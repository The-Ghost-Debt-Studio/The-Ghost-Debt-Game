import "./story.css";
import { setControlText } from "./controlText";
import { itemMeta, renderItemSvg, renderItemVisual, type SatchelCategory } from "./satchelCatalog";
import "./entry.css";
import { LOGO, t, type StringKey } from "@/data/strings";
import { WelcomeAmbience } from "@/audio/WelcomeAmbience";
import { readWelcomeSettings } from "./welcomeScreen";
import { sharedLoadingScreen, type LoadingStage } from "./LoadingScreen";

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

/** Resolves after `seconds` of unpaused story time. */
export const waitStory = (seconds: number): Promise<void> =>
  seconds <= 0
    ? Promise.resolve()
    : new Promise<void>((done) => {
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

const after = waitStory;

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
  "hint.wardrobeExit": "touch.hint.wardrobeExit",
  "hint.walkerHide": "touch.hint.walkerHide",
};

/** Seconds a note or H hint keeps the screen before an "E · …" prompt may replace it. */
const NOTE_HOLD_SECONDS = 4;

export class Hints {
  /** Playing with the touch controls: hints about the mouse and keys read for touch. */
  touch = false;
  private readonly node = element("div", "story-hint");
  private readonly performedKeys = new Set<string>();
  private current: StringKey | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Until when (ms) the note on screen may not be replaced by a focus prompt. */
  private noteUntil = 0;
  private waiting: ReturnType<typeof setTimeout> | undefined;
  /** While a thing comes into focus: is it still what Sora looks at? */
  private prompting: (() => boolean) | null = null;

  /**
   * What `show` is given during `announce` is only a prompt for the thing that came into
   * focus. After a pickup the empty jar is at once in focus, and its prompt used to wipe
   * the note saying what was found; now it waits for the note, and is dropped if she has
   * looked away.
   */
  prompts(stillFocused: () => boolean, announce: () => void): void {
    this.prompting = stillFocused;
    try {
      announce();
    } finally {
      this.prompting = null;
    }
  }

  /** True while an on-demand `H` guide hint is currently visible. */
  get showingGuide(): boolean {
    return !!this.current && this.current.startsWith("guide.");
  }

  show(key: StringKey, seconds = 7, params?: Record<string, string | number>): void {
    if (this.performedKeys.has(key)) return;
    clearTimeout(this.waiting);
    const now = performance.now();
    const focused = this.prompting;
    if (focused) {
      const wait = this.noteUntil - now;
      if (wait > 0) {
        this.waiting = setTimeout(() => {
          if (focused()) this.show(key, seconds, params);
        }, wait);
        return;
      }
    }
    this.noteUntil =
      !focused && /^(note|guide)\./.test(key)
        ? now + Math.min(seconds, NOTE_HOLD_SECONDS) * 1000
        : 0;
    this.current = key;
    const mapped = this.touch ? TOUCH_HINTS[key] : undefined;
    const raw = t(mapped ?? key, params);
    const display = key.startsWith("guide.") ? raw.replace(/^(?:Hint:\s*|ជំនួយ៖\s*)/i, "") : raw;
    if (key.startsWith("guide.")) this.node.classList.add("is-guide");
    else this.node.classList.remove("is-guide");
    setControlText(this.node, display, this.touch && !mapped);
    this.node.classList.add("shown");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fade(), seconds * 1000);
  }

  /** The player has done it: hide the hint and never show it again. */
  performed(key: StringKey): void {
    this.performedKeys.add(key);
    if (this.current === key) this.hide();
  }

  hide(): void {
    clearTimeout(this.waiting);
    this.fade();
  }

  /** Off the screen, its time up: a prompt that waits for it still comes. */
  private fade(): void {
    this.current = null;
    this.noteUntil = 0;
    this.node.classList.remove("shown");
    this.node.classList.remove("is-guide");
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
  /** A standing quest title: always shown, even in the minimal checklist. */
  quest?: boolean;
}

export interface ObjectivesOptions {
  /** Optional 0..1 journey/phase hairline tape bar rendered beneath the checklist. */
  progress?: number;
  /** Compact minimal corner checklist: removes redundant group header title when sub-tasks exist. */
  minimal?: boolean;
  /** Optional subtle keyboard cue label (e.g. "Hint") rendered beneath with an H keycap. */
  hintCue?: string;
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
  private readonly hintCueEl = document.createElement("div");
  private expanded =
    typeof window !== "undefined" && window.innerWidth > 820 && window.innerHeight > 520;
  private lastSignature = "";
  private lastProgressHidden = true;
  private lastProgressWidth = "";
  private lastHintCue = "";
  private isShown = false;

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
    this.hintCueEl.className = "story-objectives-hint-cue";
    this.hintCueEl.hidden = true;
    this.panel.append(this.list, this.progressTrack, this.hintCueEl);
    this.node.append(this.toggle, this.panel);
  }

  show(lines: readonly Objective[], options?: ObjectivesOptions): void {
    const minimal = !!options?.minimal;
    this.node.classList.toggle("minimal", minimal);
    const hasSubs = lines.some((l) => l.sub);
    const visible = minimal && hasSubs ? lines.filter((l) => l.sub || l.quest) : lines;
    const signature =
      `${minimal ? "m" : "f"}|` +
      visible
        .map(
          (l) =>
            `${l.text}|${l.done ? 1 : 0}|${l.sub ? 1 : 0}|${l.urgent ? 1 : 0}|${l.quest ? 1 : 0}`,
        )
        .join("\n");
    if (signature !== this.lastSignature) {
      this.lastSignature = signature;
      const items: HTMLLIElement[] = [];
      let remaining = 0;
      for (const line of visible) {
        const item = document.createElement("li");
        item.textContent = line.text;
        item.classList.toggle("done", !!line.done);
        item.classList.toggle("sub", !!line.sub);
        item.classList.toggle("urgent", !!line.urgent);
        item.classList.toggle("quest", !!line.quest);
        if (!line.done && !line.quest && (line.sub || visible.length === 1)) remaining++;
        items.push(item);
      }
      this.list.replaceChildren(...items);
      const label = t("objective.toggle");
      this.toggle.textContent = remaining > 0 ? `${label} · ${remaining}` : label;
      this.toggle.classList.toggle(
        "has-urgent",
        visible.some((l) => l.urgent && !l.done),
      );
    }
    const hintCue = options?.hintCue ?? "";
    if (hintCue !== this.lastHintCue) {
      this.lastHintCue = hintCue;
      if (hintCue) {
        const key = document.createElement("kbd");
        key.textContent = "H";
        this.hintCueEl.replaceChildren(key, ` ${hintCue}`);
        this.hintCueEl.hidden = false;
      } else {
        this.hintCueEl.hidden = true;
        this.hintCueEl.replaceChildren();
      }
    }
    if (typeof options?.progress === "number" && Number.isFinite(options.progress)) {
      const width = `${(Math.max(0, Math.min(1, options.progress)) * 100).toFixed(1)}%`;
      if (this.lastProgressHidden) {
        this.lastProgressHidden = false;
        this.progressTrack.hidden = false;
      }
      if (width !== this.lastProgressWidth) {
        this.lastProgressWidth = width;
        this.progressFill.style.width = width;
      }
    } else if (!this.lastProgressHidden) {
      this.lastProgressHidden = true;
      this.progressTrack.hidden = true;
    }
    if (!this.isShown) {
      this.isShown = true;
      this.node.classList.add("shown");
    }
  }

  hide(): void {
    const compact =
      typeof window !== "undefined" && (window.innerWidth <= 820 || window.innerHeight <= 520);
    if (compact) {
      this.expanded = false;
      this.node.classList.remove("expanded");
      this.toggle.setAttribute("aria-expanded", "false");
    }
    if (this.isShown) {
      this.isShown = false;
      this.node.classList.remove("shown");
    }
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
  stage?: LoadingStage;
  scene?: EntrySceneTheme;
  place?: string;
}

/** Black fades, the keyboard entry screen, and title cards. */
export class ScreenFade {
  private readonly node = element("div", "story-fade");
  private readonly card = document.createElement("div");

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
    sharedLoadingScreen.hide(true);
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
    sharedLoadingScreen.hide();
    this.card.classList.remove("shown");
  }

  /** Shows or clears the atmospheric loading experience over the black fade. */
  setLoading(message: string | null, progress?: LoadingProgress): void {
    if (!message) {
      sharedLoadingScreen.hide();
      this.card.classList.remove("shown");
      this.card.replaceChildren();
      return;
    }
    this.node.style.transitionDuration = "0s";
    this.node.style.opacity = "1";
    this.card.classList.remove("story-entry", "shown");
    this.card.replaceChildren();
    sharedLoadingScreen.update(message, progress);
  }

  /** Keep audio unlock and pointer capture in the player's activation gesture. */
  async waitForEnter(onEnter: () => void, options: EntryScreenOptions = {}): Promise<void> {
    sharedLoadingScreen.hide();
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
  id?: string;
  name: string;
  note?: string;
  count?: number;
  usage?: string;
  action?: SatchelAction;
  inspect3d?: () => void;
}

export interface SatchelAction {
  label: string;
  enabled: boolean;
  perform: () => void;
}

const SATCHEL_CATEGORIES: readonly { id: SatchelCategory; key: StringKey }[] = [
  { id: "all", key: "satchel.cat.all" },
  { id: "supplies", key: "satchel.cat.supplies" },
  { id: "keys", key: "satchel.cat.keys" },
  { id: "offerings", key: "satchel.cat.offerings" },
  { id: "notes", key: "satchel.cat.notes" },
];

const CATEGORY_LABELS: Record<Exclude<SatchelCategory, "all">, StringKey> = {
  supplies: "satchel.cat.supplies",
  keys: "satchel.cat.keys",
  offerings: "satchel.cat.offerings",
  notes: "satchel.cat.notes",
};

/**
 * Atmospheric Khmer-horror Satchel inventory overlay (`Tab` / `I`):
 * categorized item grid with bespoke archival icons, count badges, click-to-inspect
 * details & usage guidance, direct per-item actions, contextual recipe bar (Act III key),
 * and a subtle bottom-left desktop HUD reminder badge.
 */
export class SatchelPanel {
  private readonly backdrop = element("div", "story-satchel-backdrop");
  private readonly node = element("div", "story-satchel");
  private readonly badge = element("div", "satchel-hud-badge");
  private action: SatchelAction | null = null;
  private entries: SatchelEntry[] = [];
  private category: SatchelCategory = "all";
  private selectedKey: string | null = null;
  private onCloseCb: (() => void) | null = null;
  private onBadgeClickCb: (() => void) | null = null;
  private badgePulseTimer: ReturnType<typeof setTimeout> | undefined;
  private lastBadgeCount = -1;
  private lastBadgeVisible: boolean | null = null;

  setAction(action: SatchelAction | null): void {
    this.action = action;
    this.node.classList.toggle("has-action", !!action);
    this.backdrop.classList.toggle("has-action", !!action);
    if (this.isOpen) this.render();
  }

  /** Registers lifecycle callbacks so Game can manage pointer lock and badge clicks cleanly. */
  setCallbacks(onClose: () => void, onBadgeClick?: () => void): void {
    this.onCloseCb = onClose;
    this.onBadgeClickCb = onBadgeClick ?? null;
  }

  /** Updates the subtle bottom-left desktop HUD badge (`Tab / I · Satchel (N)`). */
  updateBadge(count: number, visible: boolean, pulse = false): void {
    const show = visible && !this.isOpen;
    if (show === this.lastBadgeVisible && count === this.lastBadgeCount && !pulse) return;
    const grew = this.lastBadgeCount >= 0 && count > this.lastBadgeCount;
    this.lastBadgeVisible = show;
    this.lastBadgeCount = count;
    this.badge.hidden = !show;
    if (!show) return;
    setControlText(this.badge, t("satchel.badge", { n: count }));
    if (pulse || grew) {
      this.badge.classList.remove("pulse");
      void this.badge.offsetWidth;
      this.badge.classList.add("pulse");
      clearTimeout(this.badgePulseTimer);
      this.badgePulseTimer = setTimeout(() => this.badge.classList.remove("pulse"), 900);
    }
  }

  constructor() {
    this.backdrop.hidden = true;
    this.node.hidden = true;
    this.node.setAttribute("role", "dialog");
    this.node.setAttribute("aria-label", t("satchel.title"));
    this.badge.hidden = true;
    this.badge.setAttribute("role", "status");

    this.backdrop.addEventListener("click", () => this.requestClose());
    this.badge.addEventListener("click", () => this.onBadgeClickCb?.());

    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.isOpen) return;
        if (this.action && ["KeyE", "Enter"].includes(event.code)) {
          const target = event.target as HTMLElement | null;
          const insideControl =
            target?.closest(".satchel-item-action, .satchel-tab, .satchel-close") !== null;
          if (!insideControl) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!event.repeat && this.action.enabled) this.action.perform();
            return;
          }
        }
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.code)) {
          const list = this.visibleEntries();
          if (!list.length) return;
          event.preventDefault();
          const idx = Math.max(
            0,
            list.findIndex((e) => this.entryKey(e) === this.selectedKey),
          );
          const step =
            event.code === "ArrowRight"
              ? 1
              : event.code === "ArrowLeft"
                ? -1
                : event.code === "ArrowDown"
                  ? 3
                  : -3;
          const next = (idx + step + list.length) % list.length;
          this.selectedKey = this.entryKey(list[next]);
          this.render();
        }
      },
      true,
    );
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  open(entries: SatchelEntry[], preserveState = false): void {
    const wasOpen = this.isOpen;
    this.entries = entries;
    if (!wasOpen && !preserveState) {
      this.category = "all";
    }
    this.ensureValidSelection();
    this.backdrop.hidden = false;
    this.node.hidden = false;
    this.badge.hidden = true;
    this.lastBadgeVisible = false;
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.backdrop.hidden = true;
    this.node.hidden = true;
  }

  private requestClose(): void {
    this.close();
    this.onCloseCb?.();
  }

  private entryKey(entry: SatchelEntry): string {
    return entry.id ?? entry.name;
  }

  private visibleEntries(): SatchelEntry[] {
    if (this.category === "all") return this.entries;
    return this.entries.filter((e) => itemMeta(e.id).category === this.category);
  }

  private ensureValidSelection(): void {
    const visible = this.visibleEntries();
    if (!visible.length) {
      this.selectedKey = null;
      return;
    }
    if (!this.selectedKey || !visible.some((e) => this.entryKey(e) === this.selectedKey)) {
      this.selectedKey = this.entryKey(visible[0]);
    }
  }

  private render(): void {
    this.ensureValidSelection();
    this.node.innerHTML = "";

    // 1. Header
    const header = document.createElement("header");
    header.className = "satchel-header";
    const titleWrap = document.createElement("div");
    titleWrap.className = "satchel-title-wrap";
    const title = document.createElement("h2");
    title.textContent = t("satchel.title");
    const countPill = document.createElement("span");
    countPill.className = "satchel-count";
    countPill.textContent = t("satchel.count", { n: this.entries.length });
    titleWrap.append(title, countPill);

    const closeControl = document.createElement("div");
    closeControl.className = "satchel-close";
    closeControl.setAttribute("role", "button");
    closeControl.tabIndex = 0;
    setControlText(closeControl, t("satchel.close"));
    closeControl.onclick = () => this.requestClose();
    closeControl.onkeydown = (ev) => {
      if (ev.code === "Enter" || ev.code === "Space") {
        ev.preventDefault();
        this.requestClose();
      }
    };
    header.append(titleWrap, closeControl);

    // 2. Category filter tabs (non-<button> role="tab" keeps .story-satchel button for primary recipe action)
    const tabs = document.createElement("div");
    tabs.className = "satchel-tabs";
    tabs.setAttribute("role", "tablist");
    for (const cat of SATCHEL_CATEGORIES) {
      const catCount =
        cat.id === "all"
          ? this.entries.length
          : this.entries.filter((e) => itemMeta(e.id).category === cat.id).length;
      const tab = document.createElement("div");
      tab.className = "satchel-tab";
      if (this.category === cat.id) tab.classList.add("active");
      if (catCount === 0 && cat.id !== "all") tab.classList.add("empty");
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(this.category === cat.id));
      tab.tabIndex = 0;
      const lbl = document.createElement("span");
      lbl.textContent = t(cat.key);
      tab.append(lbl);
      if (catCount > 0) {
        const badge = document.createElement("em");
        badge.textContent = String(catCount);
        tab.append(badge);
      }
      const activate = () => {
        if (this.category === cat.id) return;
        this.category = cat.id;
        this.render();
      };
      tab.onclick = activate;
      tab.onkeydown = (ev) => {
        if (ev.code === "Enter" || ev.code === "Space") {
          ev.preventDefault();
          activate();
        }
      };
      tabs.append(tab);
    }

    // 3. Two-column body: Grid (left) + Archival Inspector (right)
    const body = document.createElement("div");
    body.className = "satchel-body";

    const visible = this.visibleEntries();
    const grid = document.createElement("ul");
    grid.className = "satchel-grid";
    grid.setAttribute("role", "listbox");

    if (!visible.length) {
      const empty = document.createElement("li");
      empty.className = "satchel-empty";
      empty.textContent = this.entries.length ? t("satchel.emptyCategory") : t("satchel.empty");
      grid.append(empty);
    } else {
      for (const entry of visible) {
        const key = this.entryKey(entry);
        const meta = itemMeta(entry.id);
        const selected = key === this.selectedKey;
        const li = document.createElement("li");
        li.className = "satchel-card";
        if (selected) li.classList.add("selected");
        if (entry.action?.enabled) li.classList.add("usable");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(selected));
        li.tabIndex = 0;

        const iconBox = document.createElement("div");
        iconBox.className = "satchel-icon";
        iconBox.innerHTML = renderItemVisual(entry.id);
        const iconImg = iconBox.querySelector("img");
        if (iconImg) {
          iconImg.onerror = () => {
            iconBox.innerHTML = renderItemSvg(meta.icon);
          };
        }

        const nameEl = document.createElement("div");
        nameEl.className = "satchel-card-name";
        nameEl.textContent = entry.name;

        li.append(iconBox, nameEl);

        const qty = entry.count ?? 1;
        if (qty > 1 || (meta.stackable && entry.count !== undefined)) {
          const qtyBadge = document.createElement("span");
          qtyBadge.className = "satchel-qty-badge";
          qtyBadge.textContent = `×${qty}`;
          li.append(qtyBadge);
        }

        const selectItem = () => {
          if (this.selectedKey === key) return;
          this.selectedKey = key;
          this.render();
        };
        li.onclick = selectItem;
        li.onkeydown = (ev) => {
          if (ev.code === "Enter" || ev.code === "Space") {
            ev.preventDefault();
            if (this.selectedKey === key && entry.action?.enabled) {
              entry.action.perform();
            } else {
              selectItem();
            }
          }
        };
        grid.append(li);
      }
    }

    // Inspector pane
    const inspector = document.createElement("aside");
    inspector.className = "satchel-inspector";
    const selected = visible.find((e) => this.entryKey(e) === this.selectedKey) ?? visible[0];
    if (selected) {
      const meta = itemMeta(selected.id);
      const preview = document.createElement("div");
      preview.className = "satchel-preview";
      preview.innerHTML = renderItemVisual(selected.id);
      const previewImg = preview.querySelector("img");
      if (previewImg) {
        previewImg.onerror = () => {
          previewImg.replaceWith(
            document.createRange().createContextualFragment(renderItemSvg(meta.icon)),
          );
        };
      }
      if (selected.inspect3d) {
        const open3d = selected.inspect3d;
        preview.classList.add("can-inspect");
        preview.setAttribute("role", "button");
        preview.setAttribute("aria-label", t("satchel.action.examine3d"));
        preview.tabIndex = 0;
        const tag = document.createElement("span");
        tag.className = "satchel-preview-badge";
        tag.textContent = "3D";
        preview.append(tag);
        preview.onclick = open3d;
        preview.onkeydown = (ev) => {
          if (ev.code === "Enter" || ev.code === "Space") {
            ev.preventDefault();
            open3d();
          }
        };
      }

      const catTag = document.createElement("div");
      catTag.className = "satchel-inspector-cat";
      catTag.textContent = t(CATEGORY_LABELS[meta.category]);

      const heading = document.createElement("h3");
      heading.className = "satchel-inspector-name";
      heading.textContent = selected.name;

      inspector.append(preview, catTag, heading);

      const qty = selected.count ?? 1;
      if (qty > 1 || (meta.stackable && selected.count !== undefined)) {
        const qtyLine = document.createElement("div");
        qtyLine.className = "satchel-inspector-qty";
        qtyLine.textContent = t("satchel.qty", { n: qty });
        inspector.append(qtyLine);
      }

      if (selected.note) {
        const note = document.createElement("p");
        note.className = "satchel-inspector-note";
        note.textContent = selected.note;
        inspector.append(note);
      }

      const usageText = selected.usage ?? meta.usage;
      if (usageText) {
        const usageBox = document.createElement("div");
        usageBox.className = "satchel-usage";
        const usageTitle = document.createElement("span");
        usageTitle.className = "satchel-usage-title";
        usageTitle.textContent = t("satchel.usageLabel");
        const usageBody = document.createElement("p");
        usageBody.textContent = usageText;
        usageBox.append(usageTitle, usageBody);
        inspector.append(usageBox);
      }

      if (selected.action || selected.inspect3d) {
        const actionsWrap = document.createElement("div");
        actionsWrap.className = "satchel-inspector-actions";
        if (selected.action) {
          const act = selected.action;
          const btn = document.createElement("div");
          btn.className = "ui-button ui-button-secondary satchel-item-action";
          if (!act.enabled) btn.classList.add("disabled");
          btn.setAttribute("role", "button");
          btn.setAttribute("aria-disabled", String(!act.enabled));
          btn.tabIndex = act.enabled ? 0 : -1;
          setControlText(btn, act.label);
          const runAction = () => {
            if (act.enabled) act.perform();
          };
          btn.onclick = runAction;
          btn.onkeydown = (ev) => {
            if (ev.code === "Enter" || ev.code === "Space") {
              ev.preventDefault();
              runAction();
            }
          };
          actionsWrap.append(btn);
        }
        if (selected.inspect3d) {
          const open3d = selected.inspect3d;
          const btn3d = document.createElement("div");
          btn3d.className = "ui-button ui-button-secondary satchel-item-action satchel-inspect-3d";
          btn3d.setAttribute("role", "button");
          btn3d.tabIndex = 0;
          setControlText(btn3d, t("satchel.action.examine3d"));
          btn3d.onclick = open3d;
          btn3d.onkeydown = (ev) => {
            if (ev.code === "Enter" || ev.code === "Space") {
              ev.preventDefault();
              open3d();
            }
          };
          actionsWrap.append(btn3d);
        }
        inspector.append(actionsWrap);
      }
    } else {
      const emptyNote = document.createElement("p");
      emptyNote.className = "satchel-inspector-note";
      emptyNote.textContent = t("satchel.empty");
      inspector.append(emptyNote);
    }

    body.append(grid, inspector);
    this.node.append(header, tabs, body);

    // 4. Footer / Contextual Global Recipe Action (sole <button> inside .story-satchel for test stability)
    if (this.action) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ui-button ui-button-primary satchel-primary-action";
      setControlText(button, this.action.label);
      button.disabled = !this.action.enabled;
      button.onclick = () => this.action?.enabled && this.action.perform();
      this.node.append(button);
    } else {
      const footer = document.createElement("small");
      footer.className = "satchel-footer";
      setControlText(footer, t("satchel.placeholder"));
      this.node.append(footer);
    }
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
