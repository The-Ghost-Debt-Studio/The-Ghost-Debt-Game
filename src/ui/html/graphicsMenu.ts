import "./settings.css";
import { t, type StringKey } from "@/data/strings";
import type { DeviceProfile } from "@/render/DeviceProfile";
import {
  autoFrameRate,
  EFFECT_KEYS,
  needsReload,
  RENDER_SCALES,
  resolveGraphics,
  type EffectKey,
  type FrameCap,
  type GraphicsSettings,
  type PresetChoice,
} from "@/render/graphicsSettings";
import { QUALITY_ORDER, type QualityName } from "@/render/qualityPresets";

type Device = Pick<DeviceProfile, "quality" | "formFactor">;

export interface GraphicsMenuOptions {
  settings: GraphicsSettings;
  /** Null until the device check finishes (the title screen asks it in parallel). */
  device: Device | null;
  /**
   * In the pause menu: the settings the game loaded with. Quality and effects
   * shape loading itself, so a change to them says it applies on the next load.
   */
  loaded?: GraphicsSettings;
  onChange(next: GraphicsSettings): void;
}

export interface GraphicsMenu {
  /** Fills in "Auto" once the device is known. */
  setDevice(device: Device): void;
}

const name = (quality: QualityName) => t(`gfx.quality.${quality}`);

/** Fallback while the device is unknown: what "Auto" would mean on a laptop. */
const UNKNOWN_DEVICE: Device = { quality: "low", formFactor: "desktop" };

/**
 * The graphics controls, shared by the title screen's settings and the pause
 * menu. Quality presets set the effects; changing an effect afterwards keeps
 * the player's choice until the preset changes.
 */
export function mountGraphicsMenu(
  container: HTMLElement,
  options: GraphicsMenuOptions,
): GraphicsMenu {
  let settings: GraphicsSettings = structuredClone(options.settings);
  let device = options.device;
  const section = document.createElement("section");
  section.className = "settings-graphics";
  section.setAttribute("aria-labelledby", "settings-graphics-title");
  container.append(section);

  const render = () => {
    const known = device ?? UNKNOWN_DEVICE;
    const resolved = resolveGraphics(settings, known).preset;
    const autoName = device ? name(known.quality) : t("gfx.detecting");
    const autoFps = autoFrameRate(known.formFactor);
    const chosen = settings.preset === "auto" ? known.quality : settings.preset;
    const reload = options.loaded && needsReload(options.loaded, settings);

    section.innerHTML = `
      <h3 id="settings-graphics-title" class="settings-heading">${t("gfx.title")}</h3>
      <div class="settings-row">
        <label for="gfx-preset">${t("gfx.quality")}</label>
        <select id="gfx-preset" name="gfx-preset">
          ${option("auto", t("gfx.auto", { quality: autoName }), settings.preset)}
          ${QUALITY_ORDER.map((quality) => option(quality, name(quality), settings.preset)).join("")}
        </select>
      </div>
      <p class="settings-note">${escapeHtml(qualityNote(settings.preset, known, chosen))}</p>
      <div class="settings-row">
        <label for="gfx-scale">${t("gfx.resolution")}</label>
        <select id="gfx-scale" name="gfx-scale">
          ${RENDER_SCALES.map((scale) =>
            option(String(scale), `${Math.round(scale * 100)}%`, String(settings.renderScale)),
          ).join("")}
        </select>
      </div>
      <p class="settings-note">${t("gfx.resolution.note", { height: resolved.maxRenderHeight })}</p>
      ${checkbox("gfx-dynamic", t("gfx.dynamic"), settings.dynamicResolution)}
      <p class="settings-note">${t("gfx.dynamic.note")}</p>
      <div class="settings-row">
        <label for="gfx-fps">${t("gfx.fps")}</label>
        <select id="gfx-fps" name="gfx-fps">
          ${option("auto", t("gfx.fps.auto", { fps: autoFps }), settings.frameCap)}
          ${option("30", t("gfx.fps.30"), settings.frameCap)}
          ${option("60", t("gfx.fps.60"), settings.frameCap)}
          ${option("max", t("gfx.fps.max"), settings.frameCap)}
        </select>
      </div>
      ${EFFECT_KEYS.map(
        (key) =>
          checkbox(`gfx-${key}`, t(`gfx.${key}`), resolved[key]) +
          `<p class="settings-note">${t(`gfx.${key}.note` as StringKey)}</p>`,
      ).join("")}
      <h3 class="settings-heading">${t("gfx.camera")}</h3>
      ${checkbox("gfx-headBob", t("gfx.headBob"), settings.headBob)}
      ${checkbox("gfx-cameraShake", t("gfx.cameraShake"), settings.cameraShake)}
      ${checkbox("gfx-showFps", t("gfx.showFps"), settings.showFps)}
      <p class="settings-reload" role="status" ${reload ? "" : "hidden"}>${t("gfx.reload")}</p>`;
  };

  const commit = (next: GraphicsSettings) => {
    settings = next;
    options.onChange(structuredClone(settings));
    const focused = document.activeElement?.id;
    render();
    if (focused) section.querySelector<HTMLElement>(`#${focused}`)?.focus({ preventScroll: true });
  };

  section.addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    const next = structuredClone(settings);
    const name = input.name.replace(/^gfx-/, "");
    const checked = input instanceof HTMLInputElement ? input.checked : false;
    switch (name) {
      case "preset":
        next.preset = input.value as PresetChoice;
        next.effects = {}; // a preset brings its own effects
        break;
      case "scale":
        next.renderScale = Number(input.value);
        break;
      case "dynamic":
        next.dynamicResolution = checked;
        break;
      case "fps":
        next.frameCap = input.value as FrameCap;
        break;
      case "headBob":
      case "cameraShake":
      case "showFps":
        next[name] = checked;
        break;
      default:
        if ((EFFECT_KEYS as readonly string[]).includes(name))
          next.effects[name as EffectKey] = checked;
        else return;
    }
    event.stopPropagation();
    commit(next);
  });

  render();
  return {
    setDevice(known) {
      device = known;
      render();
    },
  };
}

/** What the chosen quality is for; on Auto on a phone or tablet, what Auto did. */
function qualityNote(preset: PresetChoice, device: Device, chosen: QualityName): string {
  if (preset === "auto" && device.formFactor !== "desktop")
    return t("gfx.tuned", { device: t(`gfx.device.${device.formFactor}`), quality: name(chosen) });
  return t(`gfx.target.${chosen}`);
}

function option(value: string, label: string, current: string): string {
  return `<option value="${value}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function checkbox(id: string, label: string, checked: boolean): string {
  return `<label class="settings-row settings-check" for="${id}">${escapeHtml(label)}<input id="${id}" name="${id}" type="checkbox"${checked ? " checked" : ""}></label>`;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}
