import type { SaveData } from "@/systems/saves/SaveData";
import { SaveStore } from "@/systems/saves/SaveStore";
import type { LoadingScreenContext, LoadingSceneTheme } from "./LoadingScreen";
import {
  KHMER_AVAILABLE,
  LANGUAGE_NAMES,
  WELCOME_SETTINGS_KEY,
  language,
  logoImg,
  switchLanguage,
  t,
  type Language,
  type StringKey,
} from "@/data/strings";
import { checkpointName } from "@/systems/saves/Checkpoints";
import { WelcomeAmbience } from "@/audio/WelcomeAmbience";
import { playTape } from "./welcomeTape";
import "./welcome.css";
import { setControlText } from "./controlText";
import { mountGraphicsMenu } from "./graphicsMenu";
import { mountTextMenu } from "./textSettings";
import { mountOfflineMenu, type OfflineMenu } from "./offlineMenu";
import {
  cancelBackgroundPrefetch,
  nextPrefetchGroups,
  startBackgroundPrefetch,
} from "@/core/assetCache";
import type { DeviceProfile } from "@/render/DeviceProfile";
import { readGraphicsSettings, writeGraphicsSettings } from "@/render/graphicsSettings";

/** Third-party scans, adapted for the game. CC BY 4.0 requires this credit wherever they ship. */
const modelCredits = () =>
  `<p class="welcome-note">${t("credits.scans")} ${[
    ["Monk", "Obi.Moz", "monk-c0348e63db6647e991d63f8aeb1e6cc5"],
    ["Buddha", "Francesco Coldesina", "buddha-22d11b87097644f3a9bb6f6a8015176f"],
    [
      "Burmese Buddha in National Museum Ireland",
      "sofiarudi",
      "burmese-buddha-in-national-museum-ireland-658fab5464e94f118947c2384121104a",
    ],
    ["Thai Monk", "manusainz", "thai-monk-59840b1ce83e40c291ffb6d5d730be74"],
    ["Pocong (Scary)", "fdhlan21", "pocong-scary-d67d45b786cb4b69b345aef43ea4f59b"],
    [
      "Kuntilanak Merah (Scary)",
      "fdhlan21",
      "kuntilanak-merah-scary-f403d41cda214c06ab6044d780463b7e",
    ],
    ["Tree GN", "TechArtBGN", "tree-gn-40da979cb23f492583ec89c4196cff4e"],
    [
      "Chinese Banyan (Ficus Microcarpa)",
      "Valery.Li",
      "chinese-banyan-ficus-microcarpa-2a0dbcdf8f5d48f5ad79987c7a8170ce",
    ],
    [
      "Washingtonia Robusta Palm_01",
      "andre.arq.89",
      "washingtonia-robusta-palm-01-e59d8c7f054248fbbf32cfe4851b8911",
    ],
    [
      "Smartinius Scarecrow Complete Mesh",
      "smartinius",
      "smartinius-scarecrow-complete-mesh-451f6d6c41cb47e5aee8aae4ec082d64",
    ],
  ]
    .map(([title, author, slug]) =>
      t("credits.scanBy", {
        title: `<a href="https://sketchfab.com/3d-models/${slug}" target="_blank" rel="noopener">${title}</a>`,
        author,
      }),
    )
    .join(
      "; ",
    )} (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">${t("credits.licence")}</a>). ${t("credits.cc0")}</p><p class="welcome-note">${t("credits.mocap")}</p>`;

/** The keys How to play lists, and what each does. */
const HOW_TO_PLAY: [string, StringKey][] = [
  ["W A S D", "control.move"],
  [t("key.mouse"), "control.look"],
  ["E", "control.use"],
  ["Shift", "control.hurry"],
  ["C / Ctrl", "control.crouchHold"],
  ["F", "control.lamp"],
  ["X", "control.shutter"],
  ["Space", "control.breath"],
  ["G", "control.throw"],
  ["R", "control.refill"],
  ["Q", "control.notebook"],
  ["Tab / I", "control.satchel"],
];

/** English or ខ្មែរ, each named in its own language; only where Khmer may be chosen. */
function languageSetting(): string {
  if (!KHMER_AVAILABLE) return "";
  const options = (Object.keys(LANGUAGE_NAMES) as Language[])
    .map(
      (code) =>
        `<option value="${code}" lang="${code}"${code === language ? " selected" : ""}>${LANGUAGE_NAMES[code]}</option>`,
    )
    .join("");
  return `<label class="welcome-setting" for="welcome-language">${t("settings.language")}
              <select id="welcome-language" name="language" class="welcome-select">${options}</select></label>
            <p class="welcome-note">${t("settings.language.note")}</p>`;
}

/** On-screen touch controls: "auto" shows them on phones and tablets. */
export type TouchChoice = "auto" | "on" | "off";

export interface WelcomeSettings {
  sound: boolean;
  sensitivity: number;
  invertY: boolean;
  touchControls: TouchChoice;
  /** The player's choice; none yet follows the browser (see chooseLanguage). */
  language: Language | null;
}

const defaults: WelcomeSettings = {
  sound: true,
  sensitivity: 0.0022,
  invertY: false,
  touchControls: "auto",
  language: null,
};
const settingsKey = WELCOME_SETTINGS_KEY;

export function writeWelcomeSettings(settings: WelcomeSettings): void {
  try {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
  } catch {
    /* Session settings still apply. */
  }
}

/** Whether touch controls drive the game, from the setting and the device. */
export function wantsTouch(
  choice: TouchChoice,
  device: Pick<DeviceProfile, "formFactor">,
): boolean {
  return choice === "on" || (choice === "auto" && device.formFactor !== "desktop");
}

export function readWelcomeSettings(): WelcomeSettings {
  try {
    const saved = JSON.parse(
      localStorage.getItem(settingsKey) ?? "null",
    ) as Partial<WelcomeSettings> | null;
    return {
      sound: typeof saved?.sound === "boolean" ? saved.sound : defaults.sound,
      invertY: typeof saved?.invertY === "boolean" ? saved.invertY : defaults.invertY,
      sensitivity:
        typeof saved?.sensitivity === "number" && Number.isFinite(saved.sensitivity)
          ? Math.min(0.005, Math.max(0.0005, saved.sensitivity))
          : defaults.sensitivity,
      touchControls:
        saved?.touchControls === "on" || saved?.touchControls === "off"
          ? saved.touchControls
          : defaults.touchControls,
      language:
        saved?.language === "en" || saved?.language === "km" ? saved.language : defaults.language,
    };
  } catch {
    return { ...defaults };
  }
}

function sceneForSave(save: SaveData): LoadingSceneTheme {
  if (save.episode === 3) return "drowned";
  if (save.episode === 2) return "pagoda";
  if (save.flags["ep1.travel.pending"] === true) return "taxi";
  if (save.checkpoint === "CP0") return "studio";
  return "village";
}

/** A lightweight title screen: no engine, input capture or game audio until Start. */
export async function showWelcomeScreen(
  root: HTMLElement,
  saves: Pick<SaveStore, "load"> = new SaveStore(),
  /** The device check, run alongside: "Auto" quality names its pick once it is known. */
  detecting: Promise<DeviceProfile> | null = null,
  /** Called immediately when the player commits to New Game or Continue, carrying chapter context. */
  onStart?: (context: LoadingScreenContext) => void,
): Promise<WelcomeSettings> {
  const settings = readWelcomeSettings();
  const ui = `${import.meta.env.BASE_URL}assets/ui/`;
  /** One plate as the tape shows it: red split from green and blue, a hair apart. */
  const tapePlate = (name: string) =>
    `<img class="welcome-cyan" src="${ui}welcome-${name}.webp" alt=""><img class="welcome-red" src="${ui}welcome-${name}.webp" alt="">`;
  let device: DeviceProfile | null = null;
  void detecting?.then((profile) => (device = profile)).catch(() => undefined);
  root.hidden = false;
  root.innerHTML = `
    <main class="welcome" aria-label="${t("welcome.label")}">
      <div class="welcome-stage" aria-hidden="true">
        <svg class="welcome-filters" width="0" height="0">
          <filter id="welcome-red"><feColorMatrix values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/></filter>
          <filter id="welcome-cyan"><feColorMatrix values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0"/></filter>
        </svg>
        <div class="welcome-frame"><div class="welcome-drift">
          <div class="welcome-picture">
            ${tapePlate("room")}
            <div class="welcome-dim">${tapePlate("dim")}</div>
            <video class="welcome-sweep" src="${ui}welcome-sweep.mp4" muted playsinline preload="auto" disablepictureinpicture></video>
          </div>
          <canvas class="welcome-dust" width="640" height="360"></canvas>
        </div></div>
        <div class="welcome-shade"></div>
        <div class="welcome-scan"></div>
        <canvas class="welcome-noise" width="320" height="180"></canvas>
        <div class="welcome-band"></div>
      </div>
      <div class="welcome-osd" aria-hidden="true">
        <p>${t("osd.play")} <span>▶</span></p>
        <p class="welcome-counter">SP 0:00:00</p>
      </div>
      <section class="welcome-content">
        <header class="welcome-brand">
          <h1>${logoImg("welcome-logo")}</h1>
          <p class="welcome-chapter">${t("episode.1")}</p>
        </header>
        <nav class="welcome-menu" aria-label="${t("welcome.menu")}">
          <button type="button" data-action="continue" aria-describedby="welcome-status" disabled><span>${t("welcome.continue")}</span></button>
          <button type="button" data-action="new"><span>${t("welcome.new")}</span></button>
          <button type="button" data-action="settings"><span>${t("welcome.settings")}</span></button>
          <button type="button" data-action="controls"><span>${t("welcome.howToPlay")}</span></button>
          <button type="button" data-action="credits"><span>${t("welcome.credits")}</span></button>
        </nav>
        <p id="welcome-status" class="welcome-status" role="status">${t("welcome.status.checking")}</p>
      </section>
      <footer class="welcome-footer">
        <p class="welcome-listening">${t("brand.name")} <span aria-hidden="true">·</span> ${t("start.note")}</p>
        <div class="welcome-footer-actions">
          <button type="button" data-action="ambience" aria-pressed="false">${t(settings.sound ? "welcome.sound.waiting" : "welcome.sound.enable")}</button>
          <button type="button" data-action="fullscreen">${t("welcome.fullscreen")}</button>
        </div>
      </footer>
      <dialog class="welcome-dialog" aria-labelledby="welcome-dialog-title"></dialog>
    </main>`;
  const menu = root.querySelector<HTMLElement>(".welcome-menu")!;
  const status = root.querySelector<HTMLElement>(".welcome-status")!;
  const resume = menu.querySelector<HTMLButtonElement>('[data-action="continue"]')!;
  const dialog = root.querySelector<HTMLDialogElement>("dialog")!;
  const ambience = new WelcomeAmbience(settings.sound);
  const soundButton = root.querySelector<HTMLButtonElement>('[data-action="ambience"]')!;
  const updateSoundButton = () => {
    const active = settings.sound && ambience.started;
    soundButton.textContent = t(
      active
        ? "welcome.sound.on"
        : settings.sound
          ? "welcome.sound.waiting"
          : "welcome.sound.enable",
    );
    soundButton.setAttribute("aria-pressed", String(active));
  };
  const unlockAmbience = () => {
    void ambience.unlock().then(updateSoundButton);
  };
  const abort = new AbortController();
  const listen = { signal: abort.signal };
  soundButton.addEventListener(
    "click",
    () => {
      settings.sound = !(settings.sound && ambience.started);
      ambience.setEnabled(settings.sound);
      if (settings.sound) unlockAmbience();
      updateSoundButton();
      writeWelcomeSettings(settings);
    },
    listen,
  );
  const visibility = () => {
    const visible = !document.hidden;
    ambience.setVisible(visible);
    root.querySelector(".welcome")?.classList.toggle("welcome-paused", !visible);
    if (visible) unlockAmbience();
    else updateSoundButton();
  };
  document.addEventListener("visibilitychange", visibility, listen);
  window.addEventListener(
    "pagehide",
    (event) => {
      if (event.persisted) ambience.setVisible(false);
      else ambience.dispose();
    },
    listen,
  );
  window.addEventListener("pageshow", visibility, listen);
  const gesture = (event: Event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-action="ambience"], input[name="sound"]')) return;
    unlockAmbience();
  };
  // Start with the title itself, before save storage can delay playback or miss a gesture.
  // Browsers that block autoplay start at the first click, tap or key press instead.
  for (const type of ["pointerdown", "pointerup", "click", "keydown"])
    root.addEventListener(type, gesture, listen);
  visibility();
  let hasSave = false;
  let savedGame: SaveData | null = null;
  try {
    const result = await saves.load("autosave");
    savedGame = result.save;
    hasSave = savedGame !== null;
    if (result.save?.episode === 3)
      root.querySelector<HTMLElement>(".welcome-chapter")!.textContent = t("episode.3");
    else if (result.save?.episode === 2)
      root.querySelector<HTMLElement>(".welcome-chapter")!.textContent = t("episode.2");
    resume.disabled = !hasSave;
    status.textContent = result.problem
      ? t("welcome.status.unreadable")
      : hasSave
        ? t("welcome.status.continue", {
            place: checkpointName(result.save!),
            clock: result.save!.clock,
          })
        : t("welcome.status.none");
    if (!hasSave) {
      startBackgroundPrefetch(nextPrefetchGroups("welcome-new"));
    } else if (result.save?.episode === 3) {
      startBackgroundPrefetch(nextPrefetchGroups("welcome-ep3"));
    } else if (result.save?.episode === 2) {
      startBackgroundPrefetch(nextPrefetchGroups("welcome-ep2"));
    } else if (result.save?.flags["ep1.travel.pending"] === true) {
      startBackgroundPrefetch(["ep1-taxi", "shared"]);
    } else if (result.save?.checkpoint === "CP0") {
      startBackgroundPrefetch(nextPrefetchGroups("welcome-new"));
    } else {
      startBackgroundPrefetch(nextPrefetchGroups("welcome-ep1"));
    }
  } catch {
    status.textContent = t("welcome.status.noStorage");
    startBackgroundPrefetch(nextPrefetchGroups("welcome-new"));
  }
  root.querySelector<HTMLElement>(".welcome")!.dataset.resume = String(hasSave);
  /** The red bar marks one choice at a time: the focused one, which the pointer also moves. */
  const select = (choice: HTMLButtonElement) => {
    for (const button of menu.querySelectorAll("button"))
      button.toggleAttribute("data-selected", button === choice);
  };
  const first = menu.querySelector<HTMLButtonElement>("button:not(:disabled)");
  if (first) select(first);
  first?.focus({ preventScroll: true });

  return new Promise((resolve) => {
    playTape(
      root.querySelector<HTMLElement>(".welcome-stage")!,
      root.querySelector<HTMLElement>(".welcome-counter")!,
      abort.signal,
    );
    menu.addEventListener(
      "focusin",
      (event) => {
        const button = (event.target as HTMLElement).closest("button");
        if (button) select(button);
      },
      listen,
    );
    menu.addEventListener(
      "pointerover",
      (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button:enabled");
        if (button && button !== document.activeElement) button.focus({ preventScroll: true });
      },
      listen,
    );
    const start = (continuing: boolean) => {
      if (!continuing && hasSave) cancelBackgroundPrefetch();
      // Phones and tablets play best full screen and sideways; the press is the gesture that allows it.
      if (device && wantsTouch(settings.touchControls, device)) enterFullscreenLandscape();
      abort.abort();
      ambience.dispose();
      soundButton.disabled = true;
      dialog.close();
      const url = new URL(location.href);
      url.searchParams.delete("continue");
      if (continuing) url.searchParams.set("continue", "");
      history.replaceState(null, "", url);
      menu.hidden = true;
      status.textContent = t(continuing ? "welcome.status.returning" : "welcome.status.entering");
      root.querySelector(".welcome")?.classList.add("welcome-loading");
      root.querySelector<HTMLButtonElement>('[data-action="fullscreen"]')!.disabled = true;
      onStart?.(
        continuing && savedGame
          ? {
              scene: sceneForSave(savedGame),
              place: checkpointName(savedGame),
              stage: "engine",
            }
          : { scene: "studio", stage: "engine" },
      );
      resolve({ ...settings });
    };
    const open = (title: string, body: string, confirmation = false) => {
      dialog.innerHTML = `<div class="welcome-dialog-content" tabindex="0"><h2 id="welcome-dialog-title">${title}</h2>${body}</div><form method="dialog" class="welcome-dialog-actions"><button class="ui-button welcome-back" autofocus></button>${confirmation ? `<button type="button" class="ui-button ui-button-primary" data-action="confirm-new">${t("welcome.beginAgain.confirm")}</button>` : ""}</form>`;
      setControlText(dialog.querySelector(".welcome-back")!, t("ui.back"));
      for (const control of dialog.querySelectorAll<HTMLElement>(".welcome-controls dt")) {
        setControlText(control, control.textContent ?? "");
      }
      dialog.showModal();
      dialog.querySelector<HTMLElement>(".welcome-dialog-content")!.scrollTop = 0;
    };
    root.addEventListener(
      "click",
      (event) => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>(
          "button[data-action]",
        );
        if (!button || button.disabled) return;
        switch (button.dataset.action) {
          case "continue":
            start(true);
            break;
          case "new":
            if (!hasSave) start(false);
            else open(t("welcome.beginAgain"), `<p>${t("welcome.beginAgain.body")}</p>`, true);
            break;
          case "confirm-new":
            start(false);
            break;
          case "settings":
            open(
              t("welcome.settings"),
              `${languageSetting()}
            <label class="welcome-setting">${t("settings.sound")} <input name="sound" type="checkbox" ${settings.sound ? "checked" : ""}></label>
            <p class="welcome-note">${t("settings.sound.note")}</p>
            <label class="welcome-setting" for="welcome-sensitivity">${t("settings.sensitivity")}</label>
            <input id="welcome-sensitivity" name="sensitivity" aria-label="${t("settings.sensitivity")}" type="range" min="0.0005" max="0.005" step="0.0001" value="${settings.sensitivity}">
            <label class="welcome-setting">${t("pause.invertY")} <input name="invertY" type="checkbox" ${settings.invertY ? "checked" : ""}></label>
            <label class="welcome-setting" for="welcome-touch">${t("settings.touch")}
              <select id="welcome-touch" name="touchControls" class="welcome-select">
                <option value="auto"${settings.touchControls === "auto" ? " selected" : ""}>${t("settings.touch.auto")}</option>
                <option value="on"${settings.touchControls === "on" ? " selected" : ""}>${t("settings.on")}</option>
                <option value="off"${settings.touchControls === "off" ? " selected" : ""}>${t("settings.off")}</option>
              </select></label>`,
            );
            {
              const content = dialog.querySelector<HTMLElement>(".welcome-dialog-content")!;
              mountTextMenu(content);
              const menu = mountGraphicsMenu(content, {
                settings: readGraphicsSettings(),
                device,
                onChange: writeGraphicsSettings,
              });
              if (!device) void detecting?.then((profile) => menu.setDevice(profile));
              const offline: OfflineMenu = mountOfflineMenu(content);
              dialog.addEventListener("close", () => offline.dispose(), { once: true });
            }
            break;
          case "controls":
            open(
              t("welcome.howToPlay"),
              `<p>${t("howto.intro")}</p><dl class="welcome-controls">${HOW_TO_PLAY.map(([key, what]) => `<dt>${key}</dt><dd>${t(what)}</dd>`).join("")}</dl><p class="welcome-note">${t("howto.saves")}</p><p class="welcome-note">${t("howto.touch")}</p>`,
            );
            break;
          case "credits":
            open(
              t("welcome.credits"),
              `${logoImg("welcome-credits-logo")}<p>${t("credits.by")}</p><p class="welcome-note">${t("credits.built")}</p><p class="welcome-note">${t("credits.library")}</p>${modelCredits()}<p class="welcome-note">${t("credits.title")}</p>`,
            );
            break;
          case "fullscreen":
            void (
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            ).catch(() => {
              status.textContent = t("welcome.status.noFullscreen");
            });
            break;
        }
      },
      listen,
    );
    dialog.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Tab") return;
        const content = dialog.querySelector<HTMLElement>(".welcome-dialog-content")!;
        const focusable: HTMLElement[] = [
          ...(content.scrollHeight > content.clientHeight ? [content] : []),
          ...dialog.querySelectorAll<HTMLElement>(
            "input:not(:disabled), select:not(:disabled), button:not(:disabled)",
          ),
        ];
        event.preventDefault();
        const current = focusable.indexOf(document.activeElement as HTMLElement);
        const index =
          current < 0
            ? event.shiftKey
              ? focusable.length - 1
              : 0
            : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
        focusable[index].focus();
      },
      listen,
    );
    dialog.addEventListener(
      "change",
      (event) => {
        const input = event.target as HTMLInputElement;
        if (input.name === "touchControls")
          settings.touchControls = input.value as WelcomeSettings["touchControls"];
        if (input.name === "sound") {
          settings.sound = input.checked;
          ambience.setEnabled(settings.sound);
          if (settings.sound) unlockAmbience();
          updateSoundButton();
        }
        if (input.name === "invertY") settings.invertY = input.checked;
        if (input.name === "sensitivity") settings.sensitivity = Number(input.value);
        writeWelcomeSettings(settings);
        if (input.name === "language" && input.value !== language) {
          settings.language = input.value as Language;
          writeWelcomeSettings(settings);
          switchLanguage(settings.language);
        }
      },
      listen,
    );
    menu.addEventListener(
      "keydown",
      (event) => {
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const buttons = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      },
      listen,
    );
  });
}

/** Best effort: iPhone Safari has no page fullscreen, and orientation lock needs fullscreen. */
function enterFullscreenLandscape(): void {
  const page = document.documentElement;
  if (document.fullscreenElement || typeof page.requestFullscreen !== "function") return;
  void page
    .requestFullscreen({ navigationUI: "hide" })
    .then(() => {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      return orientation.lock?.("landscape");
    })
    .catch(() => undefined);
}

export function showBootError(root: HTMLElement): void {
  root.hidden = false;
  root.innerHTML = `<main class="welcome welcome-error"><section role="alert"><h1>${t("boot.title")}</h1><p>${t("boot.body")}</p><button class="ui-button ui-button-primary" type="button">${t("boot.button")}</button></section></main>`;
  const button = root.querySelector("button")!;
  button.addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.delete("continue");
    location.assign(url);
  });
  button.focus();
}
