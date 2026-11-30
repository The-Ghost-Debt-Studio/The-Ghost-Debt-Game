import { SaveStore } from "@/systems/saves/SaveStore";
import { checkpointName } from "@/systems/saves/Checkpoints";
import { WelcomeAmbience } from "@/audio/WelcomeAmbience";
import { STINGER_HIT, type Stinger } from "@/audio/welcomeDread";
import { animateCords, type CordLayer } from "./welcomeCords";
import "./welcome.css";
import { setControlText } from "./controlText";
import { mountGraphicsMenu } from "./graphicsMenu";
import { mountOfflineMenu, type OfflineMenu } from "./offlineMenu";
import {
  cancelBackgroundPrefetch,
  nextPrefetchGroups,
  startBackgroundPrefetch,
} from "@/core/assetCache";
import type { DeviceProfile } from "@/render/DeviceProfile";
import { readGraphicsSettings, writeGraphicsSettings } from "@/render/graphicsSettings";

/** Third-party scans, adapted for the game. CC BY 4.0 requires this credit wherever they ship. */
const MODEL_CREDITS = `<p class="welcome-note">3D scans, adapted for this game (decimated, weathered, re-rigged or partly reused). CC BY 4.0: ${[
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
  .map(
    ([title, author, slug]) =>
      `<a href="https://sketchfab.com/3d-models/${slug}" target="_blank" rel="noopener">${title}</a> by ${author}`,
  )
  .join(
    "; ",
  )} (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">licence</a>). CC0: Prajnaparamita, Minneapolis Institute of Art; 1987.14.2 Naga Finial, Cleveland Museum of Art.</p><p class="welcome-note">The motion capture data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.</p>`;

/** On-screen touch controls: "auto" shows them on phones and tablets. */
export type TouchChoice = "auto" | "on" | "off";

export interface WelcomeSettings {
  sound: boolean;
  sensitivity: number;
  invertY: boolean;
  touchControls: TouchChoice;
}

const defaults: WelcomeSettings = {
  sound: true,
  sensitivity: 0.0022,
  invertY: false,
  touchControls: "auto",
};
const settingsKey = "boon-sop.welcome-settings";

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
    };
  } catch {
    return { ...defaults };
  }
}

/** A lightweight title screen: no engine, input capture or game audio until Start. */
export async function showWelcomeScreen(
  root: HTMLElement,
  saves: Pick<SaveStore, "load"> = new SaveStore(),
  /** The device check, run alongside: "Auto" quality names its pick once it is known. */
  detecting: Promise<DeviceProfile> | null = null,
): Promise<WelcomeSettings> {
  const settings = readWelcomeSettings();
  let device: DeviceProfile | null = null;
  void detecting?.then((profile) => (device = profile)).catch(() => undefined);
  root.hidden = false;
  root.innerHTML = `
    <main class="welcome" aria-label="The Ghost Debt main menu">
      <div class="welcome-stage" aria-hidden="true" data-presence="far">
        <div class="welcome-shake"><div class="welcome-frame">
          <div class="welcome-plate"></div>
          <div class="welcome-plate welcome-far"></div>
          <div class="welcome-plate welcome-near"></div>
          <div class="welcome-plate welcome-cords"></div>
          <div class="welcome-dust"></div>
        </div></div>
        <div class="welcome-blood"></div>
        <div class="welcome-dark"></div>
        <div class="welcome-grain"></div>
      </div>
      <section class="welcome-content">
        <header class="welcome-brand">
          <p class="welcome-khmer" lang="km">បំណុលខ្មោច</p>
          <h1><img class="welcome-logo" src="${import.meta.env.BASE_URL}assets/ui/welcome-title.webp" alt="The Ghost Debt" width="1439" height="1134"></h1>
          <p class="welcome-chapter">Episode I <span aria-hidden="true">·</span> The House of Mourning</p>
        </header>
        <nav class="welcome-menu" aria-label="Main menu">
          <button type="button" data-action="continue" aria-describedby="welcome-status" disabled><span>Continue</span></button>
          <button type="button" data-action="new"><span>New game</span></button>
          <button type="button" data-action="settings"><span>Settings</span></button>
          <button type="button" data-action="controls"><span>How to play</span></button>
          <button type="button" data-action="credits"><span>Credits</span></button>
        </nav>
        <p id="welcome-status" class="welcome-status" role="status">Checking for a saved game…</p>
      </section>
      <footer class="welcome-footer">
        <p class="welcome-listening">The Ghost Debt <span aria-hidden="true">·</span> Headphones recommended</p>
        <div class="welcome-footer-actions">
          <button type="button" data-action="ambience" aria-pressed="false">Enable sound</button>
          <button type="button" data-action="fullscreen">Fullscreen</button>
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
    soundButton.textContent = active ? "Sound on · Mute" : "Enable sound";
    soundButton.setAttribute("aria-pressed", String(active));
  };
  const unlockAmbience = () => {
    void ambience.unlock().then(updateSoundButton);
  };
  let hasSave = false;
  try {
    const result = await saves.load("autosave");
    hasSave = result.save !== null;
    if (result.save?.episode === 3)
      root.querySelector<HTMLElement>(".welcome-chapter")!.textContent =
        "Episode III · The Drowned Village";
    else if (result.save?.episode === 2)
      root.querySelector<HTMLElement>(".welcome-chapter")!.textContent =
        "Episode II · The Whispering Pagoda";
    resume.disabled = !hasSave;
    status.textContent = result.problem
      ? "Your saved game could not be read. You can begin a new game."
      : hasSave
        ? `Continue: ${checkpointName(result.save!)} · ${result.save!.clock}`
        : "No saved game. Begin a new story.";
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
    status.textContent = "Browser saves are unavailable. Progress may not be saved.";
    startBackgroundPrefetch(nextPrefetchGroups("welcome-new"));
  }
  root.querySelector<HTMLElement>(".welcome")!.dataset.resume = String(hasSave);
  menu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });

  return new Promise((resolve) => {
    const abort = new AbortController();
    const listen = { signal: abort.signal };
    const visibility = () => {
      const visible = !document.hidden;
      ambience.setVisible(visible);
      root.querySelector(".welcome")?.classList.toggle("welcome-paused", !visible);
    };
    // Decode the Neak Ta's plates now, so neither arrives a beat late when it is revealed.
    for (const name of ["hall-far", "hall-near"]) {
      const image = new Image();
      image.src = `${import.meta.env.BASE_URL}assets/ui/welcome-${name}.webp`;
      void image.decode().catch(() => undefined);
    }
    const cords = animateCords(root.querySelector<HTMLElement>(".welcome-frame")!, abort.signal);
    haunt(
      root.querySelector<HTMLElement>(".welcome-stage")!,
      abort.signal,
      (kind) => ambience.cue(kind),
      cords,
    );
    document.addEventListener("visibilitychange", visibility, listen);
    visibility();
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
    root.addEventListener("pointerdown", gesture, listen);
    root.addEventListener("keydown", gesture, listen);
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
      status.textContent = continuing ? "Returning to your saved place…" : "Entering the darkness…";
      root.querySelector(".welcome")?.classList.add("welcome-loading");
      root.querySelector<HTMLButtonElement>('[data-action="fullscreen"]')!.disabled = true;
      resolve({ ...settings });
    };
    const open = (title: string, body: string, confirmation = false) => {
      dialog.innerHTML = `<div class="welcome-dialog-content" tabindex="0"><h2 id="welcome-dialog-title">${title}</h2>${body}</div><form method="dialog" class="welcome-dialog-actions"><button class="ui-button welcome-back" autofocus>Back · Esc</button>${confirmation ? '<button type="button" class="ui-button ui-button-primary" data-action="confirm-new">Begin new game</button>' : ""}</form>`;
      setControlText(dialog.querySelector(".welcome-back")!, "Back · Esc");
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
            else
              open(
                "Begin again?",
                `<p>Starting a new game will replace your autosave when you reach a checkpoint.</p>`,
                true,
              );
            break;
          case "confirm-new":
            start(false);
            break;
          case "settings":
            open(
              "Settings",
              `
            <label class="welcome-setting">Sound <input name="sound" type="checkbox" ${settings.sound ? "checked" : ""}></label>
            <p class="welcome-note">Controls the title theme, ambience and game sound. Headphones recommended.</p>
            <label class="welcome-setting" for="welcome-sensitivity">Mouse sensitivity</label>
            <input id="welcome-sensitivity" name="sensitivity" aria-label="Mouse sensitivity" type="range" min="0.0005" max="0.005" step="0.0001" value="${settings.sensitivity}">
            <label class="welcome-setting">Invert vertical look <input name="invertY" type="checkbox" ${settings.invertY ? "checked" : ""}></label>
            <label class="welcome-setting" for="welcome-touch">Touch controls
              <select id="welcome-touch" name="touchControls" class="welcome-select">
                <option value="auto"${settings.touchControls === "auto" ? " selected" : ""}>Auto (phones and tablets)</option>
                <option value="on"${settings.touchControls === "on" ? " selected" : ""}>On</option>
                <option value="off"${settings.touchControls === "off" ? " selected" : ""}>Off</option>
              </select></label>`,
            );
            {
              const content = dialog.querySelector<HTMLElement>(".welcome-dialog-content")!;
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
              "How to play",
              `<p>Return to the house. Listen closely. Keep your lamp near.</p><dl class="welcome-controls"><dt>W A S D</dt><dd>Move</dd><dt>Mouse</dt><dd>Look</dd><dt>E</dt><dd>Interact / save at a spirit house or writing desk</dd><dt>Shift</dt><dd>Hurry</dd><dt>C / Ctrl</dt><dd>Hold to crouch</dd><dt>F</dt><dd>Light or put out the lamp</dd><dt>X</dt><dd>Episode 2: slide lamp shutter</dd><dt>Space</dt><dd>Episode 2: hold breath (six seconds)</dd><dt>G</dt><dd>Episode 2: throw empty clay bowl</dd><dt>R</dt><dd>Episode 2: refill lamp</dd><dt>Q</dt><dd>Notebook: objective, map, clues and people</dd><dt>Tab</dt><dd>Satchel</dd></dl><p class="welcome-note">Progress saves at checkpoints. Being caught returns you to your last safe checkpoint. Click inside the game to capture your mouse. Escape pauses the game.</p><p class="welcome-note">On a phone or tablet: drag on the left of the screen to walk (push to the rim to hurry), drag anywhere else to look, and use the buttons in the corners. Each button shows the key it stands for. Keys, top left, opens every other key.</p>`,
            );
            break;
          case "credits":
            open(
              "Credits",
              `<p>The Ghost Debt</p><p>A game by Rithy Bondeth.</p><p class="welcome-note">Built with Babylon.js and Havok. Ubuntu font by Canonical; Preah Vihear by Danh Hong. Patrick Hand and Freehand are used in Sora’s sketchbook.</p><p class="welcome-note">Library assets from Poly Haven, character bases from the MakeHuman Community and sounds from Kenney (all CC0). Archive photographs by Léon Busy, 1921, Albert Kahn Museum (CC0).</p>${MODEL_CREDITS}<p class="welcome-note">Title scene rendered from the game’s own house in Blender Cycles; title lettering painted procedurally for this game. Original title music synthesized for this game.</p>`,
            );
            break;
          case "fullscreen":
            void (
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            ).catch(() => {
              status.textContent = "Fullscreen is unavailable in this browser window.";
            });
            break;
          case "ambience":
            settings.sound = !(settings.sound && ambience.started);
            ambience.setEnabled(settings.sound);
            if (settings.sound) unlockAmbience();
            updateSoundButton();
            writeWelcomeSettings(settings);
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

type Presence = "far" | "none" | "near";

/**
 * Each step: how long the room holds, what comes next, and the stinger that
 * lands as it changes. The Neak Ta stands by the altar, is gone when the lamps
 * gutter, returns for a moment beside the open coffin, then is gone again.
 */
const hauntSteps: Record<Presence, { hold: [number, number]; next: Presence; cue: Stinger }> = {
  far: { hold: [9000, 14000], next: "none", cue: "vanish" },
  none: { hold: [5000, 9000], next: "near", cue: "near" },
  near: { hold: [1800, 2600], next: "none", cue: "vanish" },
};

/** Swaps the plates during the darkest frame of a flicker, timed to the stinger's hit. */
function haunt(
  stage: HTMLElement,
  signal: AbortSignal,
  cue: (kind: Stinger) => void,
  cords: CordLayer,
): void {
  stage.dataset.presence = "far";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let timer = 0;
  let afterNear = false;
  const schedule = (state: Presence) => {
    const step = hauntSteps[state];
    // After the near visit the room empties, then the figure is back by the altar.
    const next = state === "none" && afterNear ? "far" : step.next;
    const [min, max] = step.hold;
    timer = window.setTimeout(
      () => {
        if (document.hidden) return schedule(state);
        cue(state === "none" && next === "far" ? "appear" : step.cue);
        timer = window.setTimeout(
          () => {
            stage.classList.remove("welcome-flicker");
            void stage.offsetWidth;
            stage.classList.add("welcome-flicker");
            timer = window.setTimeout(() => {
              stage.dataset.presence = next;
              cords.setPresence(next);
              afterNear = next === "near" ? true : next === "far" ? false : afterNear;
              schedule(next);
            }, 300);
          },
          STINGER_HIT * 1000 - 300,
        );
      },
      min + Math.random() * (max - min),
    );
  };
  schedule("far");
  signal.addEventListener("abort", () => clearTimeout(timer));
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
  root.innerHTML = `<main class="welcome welcome-error"><section role="alert"><h1>The house could not be reached.</h1><p>The game could not finish loading. Reload to try again.</p><button class="ui-button ui-button-primary" type="button">Return to title</button></section></main>`;
  const button = root.querySelector("button")!;
  button.addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.delete("continue");
    location.assign(url);
  });
  button.focus();
}
