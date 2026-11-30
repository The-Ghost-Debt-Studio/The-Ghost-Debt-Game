import en from "./en.json";
import km from "./km.json";

export type StringKey = keyof typeof en;
export type Language = "en" | "km";
export type StringVars = Record<string, string | number>;

/** The title screen's settings, where the language choice is kept with sound and look. */
export const WELCOME_SETTINGS_KEY = "boon-sop.welcome-settings";

/**
 * Whether players can choose Khmer. Since 30 November 2026 it ships in every build as a draft
 * (the setting says so) while the native-speaker review goes on in
 * docs/production/khmer-strings-review.csv; set it to false to take Khmer out of a release.
 */
export const KHMER_AVAILABLE: boolean = true;

const TABLES: Record<Language, Partial<Record<StringKey, string>>> = {
  en,
  km: KHMER_AVAILABLE ? km : {},
};

/** Each language's name, written in that language, for the Language setting. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", km: "ខ្មែរ" };

export interface LanguageSources {
  /** The page's query string: `?lang=km` or `?lang=en` overrides everything else. */
  search: string;
  /** Whether Khmer may be chosen at all (see KHMER_AVAILABLE). */
  available: boolean;
  /** The player's saved choice, if any. */
  saved: unknown;
  /** The browser's preferred languages, most preferred first. */
  browser: readonly string[];
}

/** English, unless Khmer is available and the URL, the saved setting or the browser asks for it. */
export function chooseLanguage({ search, available, saved, browser }: LanguageSources): Language {
  if (!available) return "en";
  const asked = new URLSearchParams(search).get("lang");
  if (asked === "en" || asked === "km") return asked;
  if (saved === "en" || saved === "km") return saved;
  return browser[0]?.toLowerCase().startsWith("km") ? "km" : "en";
}

function readSavedLanguage(): unknown {
  // Outside a page (unit tests run in Node) there is no saved choice to read.
  if (!globalThis.document) return undefined;
  try {
    const saved = JSON.parse(localStorage.getItem(WELCOME_SETTINGS_KEY) ?? "null") as {
      language?: unknown;
    } | null;
    return saved?.language;
  } catch {
    return undefined;
  }
}

/** The language this page shows; changing it reloads the page. */
export const language: Language = chooseLanguage({
  search: globalThis.location?.search ?? "",
  available: KHMER_AVAILABLE,
  saved: readSavedLanguage(),
  browser: globalThis.navigator?.languages ?? [],
});
if (globalThis.document) document.documentElement.lang = language;

/** The string in a table; missing entries fall back to English. */
export function lookup(table: Partial<Record<StringKey, string>>, key: StringKey): string {
  return table[key] ?? en[key];
}

/** Fills `{name}` placeholders. */
export function format(text: string, vars?: StringVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

/** The string in the current language, with its `{name}` placeholders filled. */
export const t = (key: StringKey, vars?: StringVars): string =>
  format(lookup(TABLES[language], key), vars);

/**
 * The logo in the current language: the English marquee with the Khmer badge, or the Khmer
 * lockup with the English badge (art-source/ui/welcome/logo.html and logo-km.html).
 */
export const LOGO: { src: string; width: number; height: number; alt: string } =
  language === "km"
    ? {
        src: `${import.meta.env.BASE_URL}assets/ui/welcome-title-km.webp`,
        width: 1100,
        height: 1141,
        alt: "បំណុលខ្មោច · The Ghost Debt",
      }
    : {
        src: `${import.meta.env.BASE_URL}assets/ui/welcome-title.webp`,
        width: 1100,
        height: 1039,
        alt: "The Ghost Debt",
      };

/** The logo as an `<img>` tag, for markup built as text. */
export const logoImg = (className: string, alt = LOGO.alt): string =>
  `<img class="${className}" src="${LOGO.src}" alt="${alt}" width="${LOGO.width}" height="${LOGO.height}">`;

/**
 * Keeps the choice beside the other title settings and reloads into it. `url` is where the
 * page goes next (the title screen keeps its own; the game returns to the last save).
 */
export function switchLanguage(next: Language, url = new URL(location.href)): void {
  try {
    const saved = (JSON.parse(localStorage.getItem(WELCOME_SETTINGS_KEY) ?? "null") ??
      {}) as Record<string, unknown>;
    saved.language = next;
    localStorage.setItem(WELCOME_SETTINGS_KEY, JSON.stringify(saved));
    url.searchParams.delete("lang");
  } catch {
    // Without storage, the choice can still ride in the address for this visit.
    url.searchParams.set("lang", next);
  }
  location.replace(url);
}
