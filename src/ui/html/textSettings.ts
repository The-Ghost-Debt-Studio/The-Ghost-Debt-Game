import "./settings.css";
import { t, type StringKey } from "@/data/strings";

/**
 * How words are set on screen (title screen and pause menu), saved in the browser: their size,
 * and how dark the smoke behind them is. Both are CSS variables on the root that every screen
 * follows (design-system.css), so a change shows at once.
 */

export const TEXT_SIZES = { small: 0.875, medium: 1, large: 1.25 } as const;
/** Times each surface's own smoke (about 0.7): none, the design's own, nearly solid. */
export const SMOKE_STRENGTHS = { off: 0, soft: 1, solid: 1.3 } as const;

export type TextSize = keyof typeof TEXT_SIZES;
export type SmokeStrength = keyof typeof SMOKE_STRENGTHS;

export interface TextSettings {
  size: TextSize;
  smoke: SmokeStrength;
}

export const DEFAULT_TEXT: Readonly<TextSettings> = Object.freeze({
  size: "medium",
  smoke: "soft",
});

const STORAGE_KEY = "boon-sop.text";

const pick = <T extends string>(options: Record<T, number>, value: unknown, fallback: T): T =>
  typeof value === "string" && Object.hasOwn(options, value) ? (value as T) : fallback;

/** Settings from saved JSON, with anything missing or invalid back at its default. */
export function parseText(raw: unknown): TextSettings {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    size: pick(TEXT_SIZES, saved.size, DEFAULT_TEXT.size),
    smoke: pick(SMOKE_STRENGTHS, saved.smoke, DEFAULT_TEXT.smoke),
  };
}

export function readTextSettings(): TextSettings {
  try {
    return parseText(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return parseText(null);
  }
}

export function writeTextSettings(settings: TextSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage is blocked: the choice lasts until the page closes.
  }
}

export function applyTextSettings(settings: TextSettings): void {
  const { style } = document.documentElement;
  style.setProperty("--ui-text-scale", String(TEXT_SIZES[settings.size]));
  style.setProperty("--ui-smoke-strength", String(SMOKE_STRENGTHS[settings.smoke]));
}

/** "Words on screen", shared by the title screen's settings and the pause menu. */
export function mountTextMenu(container: HTMLElement): void {
  const settings = readTextSettings();
  const section = document.createElement("section");
  section.className = "settings-text";
  const row = (key: keyof TextSettings, options: object) => `
    <div class="settings-row"><label for="text-${key}">${t(`text.${key}`)}</label>
      <select id="text-${key}" name="${key}">${Object.keys(options)
        .map(
          (value) =>
            `<option value="${value}"${value === settings[key] ? " selected" : ""}>${t(`text.${key}.${value}` as StringKey)}</option>`,
        )
        .join("")}</select></div>`;
  section.innerHTML = `
    <h3 class="settings-heading">${t("text.title")}</h3>
    ${row("size", TEXT_SIZES)}
    ${row("smoke", SMOKE_STRENGTHS)}
    <p class="settings-note">${t("text.smoke.note")}</p>`;
  section.addEventListener("change", (event) => {
    event.stopPropagation();
    const value = (name: keyof TextSettings) =>
      section.querySelector<HTMLSelectElement>(`#text-${name}`)!.value;
    const next = parseText({ size: value("size"), smoke: value("smoke") });
    writeTextSettings(next);
    applyTextSettings(next);
  });
  container.append(section);
}
