import "./pause.css";
import {
  KHMER_AVAILABLE,
  LANGUAGE_NAMES,
  LOGO,
  language,
  switchLanguage,
  t,
  type Language,
  type StringKey,
} from "@/data/strings";
import { WelcomeAmbience } from "@/audio/WelcomeAmbience";
import { readWelcomeSettings } from "./welcomeScreen";
import { mountGraphicsMenu } from "./graphicsMenu";
import type { DeviceProfile } from "@/render/DeviceProfile";
import type { GraphicsSettings } from "@/render/graphicsSettings";

/** The settings the pause menu can change while playing. */
export interface PauseSettings {
  graphics: GraphicsSettings;
  /** What the game loaded with: quality and effects only change on the next load. */
  loaded: GraphicsSettings;
  device: Pick<DeviceProfile, "quality" | "formFactor">;
  sensitivity: number;
  invertY: boolean;
  /** Touch controls are on: the Controls panel describes them. */
  touch: boolean;
  onGraphics(next: GraphicsSettings): void;
  onLook(sensitivity: number, invertY: boolean): void;
}

export interface PauseActions {
  resume(): void;
  /** Back to the last checkpoint; absent when there is none yet. */
  restart: (() => void) | null;
  quit(): void;
  /** Optional Episode 1 Night Clock string (e.g. "23:45 · The Farmstead"). */
  clock?: string;
  settings?: PauseSettings;
}

/** The keyboard and mouse, as the Controls panel lists them: keys stay as printed on them. */
const CONTROLS: [string, StringKey][] = [
  ["W A S D", "control.move"],
  ["Mouse", "control.look"],
  ["E", "control.useTake"],
  ["Shift", "control.hurry"],
  ["C / Ctrl", "control.crouch"],
  ["F", "control.lamp"],
  ["T", "control.watch"],
  ["Q", "control.notebook"],
  ["Tab", "control.satchel"],
  ["Esc", "control.pause"],
];
const KEY_NAMES: Record<string, StringKey> = { Mouse: "key.mouse" };

const TOUCH_CONTROLS: [StringKey, StringKey][] = [
  ["touch.control.leftThumb", "touch.control.leftThumb.do"],
  ["touch.control.rightThumb", "touch.control.rightThumb.do"],
  ["touch.control.use", "touch.control.use.do"],
  ["touch.control.lamp", "control.lamp"],
  ["touch.control.crouch", "touch.control.crouch.do"],
  ["touch.control.raise", "touch.control.raise.do"],
  ["touch.control.notebook", "touch.control.notebook.do"],
  ["touch.control.satchel", "touch.control.satchel.do"],
  ["touch.control.keys", "touch.control.keys.do"],
  ["control.pause", "touch.control.pause.do"],
];

const rows = (list: [string, string][]) =>
  list.map(([key, what]) => `<dt>${key}</dt><dd>${what}</dd>`).join("");

/** Lines the dark says while the game waits. */
const WHISPERS = ["pause.whisper1", "pause.whisper2", "pause.whisper3", "pause.whisper4"] as const;

/**
 * Escape freezes the night under a stained veil: the frame drained of colour
 * behind a blood-dark vignette and grain, the title menu's red smears, the
 * welcome screen's eerie music box looping softly, and now and then a pair of
 * eyes opening in the dark at the edge of the screen. Escape again, or Resume, goes back.
 */
export class PauseMenu {
  private readonly node = document.createElement("div");
  private readonly menu = document.createElement("nav");
  private readonly controls = document.createElement("dl");
  private readonly settingsPanel = document.createElement("div");
  private readonly confirm = document.createElement("div");
  private readonly whisper = document.createElement("p");
  private readonly clockLine = document.createElement("p");
  private readonly eyes = document.createElement("div");
  private sound: WelcomeAmbience | null = null;
  private soundAbort: AbortController | null = null;
  private eyeTimer: ReturnType<typeof setTimeout> | undefined;
  private actions: PauseActions | null = null;
  private returnFocus: HTMLElement | null = null;

  constructor() {
    const node = this.node;
    node.className = "pause";
    node.hidden = true;
    node.setAttribute("role", "dialog");
    node.setAttribute("aria-modal", "true");
    node.setAttribute("aria-labelledby", "pause-title");
    const veil = document.createElement("div");
    veil.className = "pause-veil";
    veil.setAttribute("aria-hidden", "true");
    // The frozen frame as a paused tape: scan lines, snow and the camcorder's PAUSE.
    veil.innerHTML = `<div class="ui-tape"></div><p class="ui-osd"><span>❚❚</span> ${t("osd.pause")}</p>`;
    this.eyes.className = "pause-eyes";
    this.eyes.setAttribute("aria-hidden", "true");
    this.eyes.innerHTML = "<i></i><i></i>";

    const panel = document.createElement("div");
    panel.className = "pause-panel";
    const logo = document.createElement("img");
    logo.className = "pause-logo";
    logo.src = LOGO.src;
    logo.alt = LOGO.alt;
    logo.width = LOGO.width;
    logo.height = LOGO.height;
    const title = document.createElement("h1");
    title.id = "pause-title";
    title.className = "pause-title";
    title.textContent = t("pause.title");
    title.dataset.text = title.textContent;
    this.whisper.className = "pause-whisper";
    this.clockLine.className = "pause-eyebrow";
    this.clockLine.style.fontVariantNumeric = "tabular-nums";
    this.clockLine.hidden = true;

    this.menu.className = "pause-menu";
    this.menu.setAttribute("aria-label", t("pause.title"));
    this.controls.className = "pause-controls";
    this.controls.hidden = true;
    this.controls.innerHTML = rows(
      CONTROLS.map(([key, what]) => [KEY_NAMES[key] ? t(KEY_NAMES[key]) : key, t(what)]),
    );
    this.settingsPanel.className = "pause-settings";
    this.settingsPanel.hidden = true;
    this.confirm.className = "pause-confirm";
    this.confirm.hidden = true;

    panel.append(
      logo,
      this.clockLine,
      title,
      this.whisper,
      this.menu,
      this.controls,
      this.settingsPanel,
      this.confirm,
    );
    const hint = document.createElement("p");
    hint.className = "pause-hint";
    hint.innerHTML = `<kbd>Esc</kbd> ${t("pause.resumeHint")}`;
    node.append(veil, this.eyes, panel, hint);
    document.body.append(node);

    // As on the title menu, the pointer moves the red bar: it focuses what it is over.
    node.addEventListener("pointerover", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button:enabled");
      if (button && button !== document.activeElement) button.focus({ preventScroll: true });
    });
    // Up and down walk the choices, as on the title menu.
    this.menu.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const buttons = [...this.menu.querySelectorAll<HTMLButtonElement>("button")];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      buttons[(at + step + buttons.length) % buttons.length]?.focus({ preventScroll: true });
    });
    node.addEventListener("keydown", (event) => {
      if (event.code !== "Tab") return;
      // Keep keyboard focus inside the menu while it is open.
      const focusable = [
        ...node.querySelectorAll<HTMLElement>(
          "button:not([hidden]), select:not([disabled]), input:not([disabled])",
        ),
      ].filter((b) => b.offsetParent !== null);
      if (!focusable.length) return;
      const at = focusable.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey
        ? (at <= 0 ? focusable.length : at) - 1
        : (at + 1) % focusable.length;
      event.preventDefault();
      focusable[next].focus();
    });
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  open(actions: PauseActions): void {
    if (this.isOpen) return;
    this.actions = actions;
    this.returnFocus = document.activeElement as HTMLElement | null;
    const key = WHISPERS[Math.floor(Math.random() * WHISPERS.length)];
    this.whisper.textContent = t(key);
    this.clockLine.textContent = actions.clock ?? "";
    this.clockLine.hidden = !actions.clock;
    this.showMenu();
    this.node.hidden = false;
    // Restart the entrance each time the menu opens.
    this.node.classList.remove("shown");
    void this.node.offsetWidth;
    this.node.classList.add("shown");
    this.menu.querySelector("button")?.focus({ preventScroll: true });
    this.soundAbort?.abort();
    const abort = new AbortController();
    this.soundAbort = abort;
    const sound = new WelcomeAmbience(readWelcomeSettings().sound, undefined, undefined, {
      level: 0.28,
      fadeIn: 0.55,
      fadeOut: 0.35,
    });
    this.sound = sound;
    sound.setVisible(!document.hidden);
    void sound.unlock();
    const retryUnlock = () => {
      if (!sound.started) void sound.unlock();
    };
    this.node.addEventListener("pointerdown", retryUnlock, { signal: abort.signal });
    this.node.addEventListener("keydown", retryUnlock, { signal: abort.signal });
    document.addEventListener("visibilitychange", () => sound.setVisible(!document.hidden), {
      signal: abort.signal,
    });
    this.scheduleEyes(2.5);
  }

  close(): void {
    if (!this.isOpen) return;
    this.node.hidden = true;
    this.node.classList.remove("shown");
    this.soundAbort?.abort();
    this.soundAbort = null;
    this.sound?.dispose();
    this.sound = null;
    clearTimeout(this.eyeTimer);
    this.eyes.classList.remove("open");
    this.actions = null;
    this.returnFocus?.focus?.({ preventScroll: true });
  }

  /** Escape inside the menu: back out of a sub-panel first, then resume. */
  back(): void {
    if (!this.controls.hidden || !this.confirm.hidden || !this.settingsPanel.hidden)
      this.showMenu();
    else this.actions?.resume();
  }

  private showMenu(): void {
    const actions = this.actions;
    this.controls.hidden = true;
    this.settingsPanel.hidden = true;
    this.node.classList.remove("pause-in-settings");
    this.confirm.hidden = true;
    this.menu.hidden = false;
    this.menu.replaceChildren();
    const item = (label: string, run: () => void) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", run);
      this.menu.append(button);
      return button;
    };
    item(t("pause.resume"), () => this.actions?.resume());
    item(t("pause.controls"), () => {
      this.menu.hidden = true;
      this.controls.hidden = false;
      this.showControls(actions?.settings?.touch ?? false);
      this.backButton(this.controls);
    });
    const settings = actions?.settings;
    if (settings) item(t("pause.settings"), () => this.showSettings(settings));
    const restart = actions?.restart;
    if (restart) item(t("pause.restart"), () => this.ask(t("pause.restartConfirm"), restart));
    item(t("pause.quit"), () => this.ask(t("pause.quitConfirm"), () => this.actions?.quit()));
    this.menu.querySelector("button")?.focus({ preventScroll: true });
  }

  private showControls(touch: boolean): void {
    if (!touch) return;
    this.controls.innerHTML = rows(TOUCH_CONTROLS.map(([key, what]) => [t(key), t(what)]));
  }

  /** Look and graphics settings; most apply at once, quality and effects on the next load. */
  private showSettings(settings: PauseSettings): void {
    this.menu.hidden = true;
    this.node.classList.add("pause-in-settings");
    const panel = this.settingsPanel;
    panel.hidden = false;
    panel.replaceChildren();
    const look = document.createElement("section");
    look.className = "settings-look";
    look.innerHTML = `
      <h3 class="settings-heading">${t("pause.look")}</h3>
      <div class="settings-row"><label for="pause-sensitivity">${t("pause.sensitivity")}</label>
        <input id="pause-sensitivity" name="sensitivity" type="range" min="0.0005" max="0.005" step="0.0001" value="${settings.sensitivity}"></div>
      <label class="settings-row settings-check" for="pause-invert">${t("pause.invertY")}<input id="pause-invert" name="invertY" type="checkbox"${settings.invertY ? " checked" : ""}></label>`;
    look.addEventListener("change", () => {
      const sensitivity = Number(look.querySelector<HTMLInputElement>("#pause-sensitivity")!.value);
      const invertY = look.querySelector<HTMLInputElement>("#pause-invert")!.checked;
      settings.sensitivity = sensitivity;
      settings.invertY = invertY;
      settings.onLook(sensitivity, invertY);
    });
    panel.append(look);
    if (KHMER_AVAILABLE) panel.append(this.languageSection());
    mountGraphicsMenu(panel, {
      settings: settings.graphics,
      device: settings.device,
      loaded: settings.loaded,
      onChange: (next) => {
        settings.graphics = next;
        settings.onGraphics(next);
      },
    });
    this.backButton(panel);
    panel.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
  }

  /** English or ខ្មែរ: switching reloads the game from the last save, so it asks first. */
  private languageSection(): HTMLElement {
    const section = document.createElement("section");
    section.className = "settings-language";
    section.innerHTML = `
      <h3 class="settings-heading">${t("settings.language")}</h3>
      <div class="settings-row"><label for="pause-language">${t("settings.language")}</label>
        <select id="pause-language" name="language">${(Object.keys(LANGUAGE_NAMES) as Language[])
          .map(
            (code) =>
              `<option value="${code}" lang="${code}"${code === language ? " selected" : ""}>${LANGUAGE_NAMES[code]}</option>`,
          )
          .join("")}</select></div>
      <p class="settings-note">${t("settings.language.pauseNote")}</p>`;
    const select = section.querySelector("select")!;
    select.addEventListener("change", (event) => {
      event.stopPropagation();
      const next = select.value as Language;
      if (next === language) return;
      select.value = language;
      this.settingsPanel.hidden = true;
      this.node.classList.remove("pause-in-settings");
      this.ask(t("settings.language.confirm", { language: LANGUAGE_NAMES[next] }), () => {
        // Back into the game at the last save, in the new language.
        const url = new URL(location.href);
        url.search = "?continue";
        switchLanguage(next, url);
      });
    });
    return section;
  }

  private backButton(panel: HTMLElement): void {
    panel.querySelector(".pause-back")?.remove();
    const back = document.createElement("button");
    back.type = "button";
    back.className = "pause-back";
    back.textContent = t("pause.back");
    back.addEventListener("click", () => this.showMenu());
    panel.append(back);
    back.focus({ preventScroll: true });
  }

  /** A second step before anything that loses progress. */
  private ask(question: string, yes: () => void): void {
    this.menu.hidden = true;
    this.confirm.hidden = false;
    this.confirm.replaceChildren();
    const text = document.createElement("p");
    text.textContent = question;
    const go = document.createElement("button");
    go.type = "button";
    go.className = "pause-danger";
    go.textContent = t("pause.confirm");
    go.addEventListener("click", yes);
    this.confirm.append(text, go);
    this.backButton(this.confirm);
    go.focus({ preventScroll: true });
  }

  /** Every so often a pair of eyes opens somewhere at the edge of the dark, and closes. */
  private scheduleEyes(delay: number): void {
    this.eyeTimer = setTimeout(() => {
      if (!this.isOpen) return;
      const left = Math.random() < 0.5;
      this.eyes.style.setProperty(
        "--x",
        `${left ? 4 + Math.random() * 14 : 82 + Math.random() * 12}%`,
      );
      this.eyes.style.setProperty("--y", `${18 + Math.random() * 62}%`);
      this.eyes.style.setProperty("--tilt", `${(Math.random() - 0.5) * 16}deg`);
      this.eyes.classList.add("open");
      this.eyeTimer = setTimeout(
        () => {
          this.eyes.classList.remove("open");
          this.scheduleEyes(5 + Math.random() * 7);
        },
        1600 + Math.random() * 1400,
      );
    }, delay * 1000);
  }
}
