import type { StringKey } from "@/data/strings";

/** Chapter / destination environment themes shared with the Listen Closely threshold. */
export type LoadingSceneTheme = "studio" | "taxi" | "village" | "pagoda" | "drowned";

/** Ordered milestones displayed along the bottom loading track. */
export type LoadingStage = "engine" | "area" | "scene" | "shaders";

export const LOADING_STAGES: readonly { id: LoadingStage; number: string; labelKey: StringKey }[] =
  [
    { id: "engine", number: "01", labelKey: "loading.stage.engine" },
    { id: "area", number: "02", labelKey: "loading.stage.area" },
    { id: "scene", number: "03", labelKey: "loading.stage.scene" },
    { id: "shaders", number: "04", labelKey: "loading.stage.shaders" },
  ];

export interface LoadingSceneMeta {
  readonly episode: 1 | 2 | 3;
  readonly episodeKey: StringKey;
  readonly placeKey: StringKey;
  readonly tapeKey: StringKey;
  /** Number of nights already marked on Sora's 7-night debt circle for this chapter. */
  readonly nightsMarked: number;
}

export const LOADING_SCENES: Record<LoadingSceneTheme, LoadingSceneMeta> = {
  studio: {
    episode: 1,
    episodeKey: "episode.1",
    placeKey: "loading.place.studio",
    tapeKey: "loading.tape.studio",
    nightsMarked: 1,
  },
  taxi: {
    episode: 1,
    episodeKey: "episode.1",
    placeKey: "loading.place.taxi",
    tapeKey: "loading.tape.taxi",
    nightsMarked: 2,
  },
  village: {
    episode: 1,
    episodeKey: "episode.1",
    placeKey: "loading.place.village",
    tapeKey: "loading.tape.village",
    nightsMarked: 3,
  },
  pagoda: {
    episode: 2,
    episodeKey: "episode.2",
    placeKey: "loading.place.pagoda",
    tapeKey: "loading.tape.pagoda",
    nightsMarked: 4,
  },
  drowned: {
    episode: 3,
    episodeKey: "episode.3",
    placeKey: "loading.place.drowned",
    tapeKey: "loading.tape.drowned",
    nightsMarked: 5,
  },
};

export type LoadingRelicId =
  | "lamp"
  | "sound"
  | "incense"
  | "thread"
  | "wardrobe"
  | "sketchbook"
  | "shrine"
  | "betel"
  | "voice"
  | "jars"
  | "pagoda"
  | "water";

export type LoadingNoteCategory = "survival" | "folklore" | "archive";

export interface LoadingFieldNote {
  readonly id: string;
  readonly category: LoadingNoteCategory;
  readonly categoryKey: StringKey;
  readonly titleKey: StringKey;
  readonly bodyKey: StringKey;
  readonly relic: LoadingRelicId;
  /** Chapters where this note is prioritized (empty = universal across all chapters). */
  readonly primaryScenes: readonly LoadingSceneTheme[];
  /** Minimum episode before showing this note, avoiding spoilers for later chapters. */
  readonly minEpisode: 1 | 2 | 3;
}

export const LOADING_NOTES: readonly LoadingFieldNote[] = [
  {
    id: "lamp",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.lamp.title",
    bodyKey: "loading.note.lamp.body",
    relic: "lamp",
    primaryScenes: ["studio", "village", "pagoda", "drowned"],
    minEpisode: 1,
  },
  {
    id: "sound",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.sound.title",
    bodyKey: "loading.note.sound.body",
    relic: "sound",
    primaryScenes: ["studio", "taxi", "village", "pagoda", "drowned"],
    minEpisode: 1,
  },
  {
    id: "sketchbook",
    category: "archive",
    categoryKey: "loading.category.archive",
    titleKey: "loading.note.sketchbook.title",
    bodyKey: "loading.note.sketchbook.body",
    relic: "sketchbook",
    primaryScenes: ["studio", "taxi", "village"],
    minEpisode: 1,
  },
  {
    id: "voice",
    category: "folklore",
    categoryKey: "loading.category.folklore",
    titleKey: "loading.note.voice.title",
    bodyKey: "loading.note.voice.body",
    relic: "voice",
    primaryScenes: ["studio", "taxi", "village"],
    minEpisode: 1,
  },
  {
    id: "shrine",
    category: "folklore",
    categoryKey: "loading.category.folklore",
    titleKey: "loading.note.shrine.title",
    bodyKey: "loading.note.shrine.body",
    relic: "shrine",
    primaryScenes: ["taxi", "village", "pagoda"],
    minEpisode: 1,
  },
  {
    id: "incense",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.incense.title",
    bodyKey: "loading.note.incense.body",
    relic: "incense",
    primaryScenes: ["village"],
    minEpisode: 1,
  },
  {
    id: "thread",
    category: "folklore",
    categoryKey: "loading.category.folklore",
    titleKey: "loading.note.thread.title",
    bodyKey: "loading.note.thread.body",
    relic: "thread",
    primaryScenes: ["taxi", "village"],
    minEpisode: 1,
  },
  {
    id: "betel",
    category: "archive",
    categoryKey: "loading.category.archive",
    titleKey: "loading.note.betel.title",
    bodyKey: "loading.note.betel.body",
    relic: "betel",
    primaryScenes: ["village"],
    minEpisode: 1,
  },
  {
    id: "wardrobe",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.wardrobe.title",
    bodyKey: "loading.note.wardrobe.body",
    relic: "wardrobe",
    primaryScenes: ["village"],
    minEpisode: 1,
  },
  {
    id: "jars",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.jars.title",
    bodyKey: "loading.note.jars.body",
    relic: "jars",
    primaryScenes: ["village"],
    minEpisode: 1,
  },
  {
    id: "pagoda",
    category: "folklore",
    categoryKey: "loading.category.folklore",
    titleKey: "loading.note.pagoda.title",
    bodyKey: "loading.note.pagoda.body",
    relic: "pagoda",
    primaryScenes: ["pagoda"],
    minEpisode: 2,
  },
  {
    id: "water",
    category: "survival",
    categoryKey: "loading.category.survival",
    titleKey: "loading.note.water.title",
    bodyKey: "loading.note.water.body",
    relic: "water",
    primaryScenes: ["drowned"],
    minEpisode: 3,
  },
];

/**
 * Selects spoiler-safe, chapter-prioritized field notes for the given destination scene.
 * Prioritized notes for the active chapter come first, followed by supporting Episode-appropriate notes.
 */
export function selectLoadingNotes(scene: LoadingSceneTheme = "studio"): LoadingFieldNote[] {
  const episode = LOADING_SCENES[scene].episode;
  const eligible = LOADING_NOTES.filter((note) => note.minEpisode <= episode);
  const primary = eligible
    .filter((note) => note.primaryScenes.includes(scene))
    .sort((a, b) => a.primaryScenes.length - b.primaryScenes.length);
  const secondary = eligible.filter((note) => !note.primaryScenes.includes(scene));
  return [...primary, ...secondary];
}

/** Hand-inked archival SVG icons paired with each field note card. */
const RELIC_PATHS: Record<LoadingRelicId, string> = {
  lamp: `<path d="M24 6v4M17 12h14l-1.5 3h-11zM16 15c-2.8 4.8-2.8 11.4 0 16h16c2.8-4.6 2.8-11.2 0-16M15 31h18l1.5 5.5c0 1.4-4.7 2.5-10.5 2.5s-10.5-1.1-10.5-2.5zM13 17c-2.5 2.5-2.5 10.5 0 13M35 17c2.5 2.5 2.5 10.5 0 13"/><path class="relic-accent" d="M24 18.5c2.2 2.9 2.7 5.2 1.6 7.3-.9 1.6-3.2 1.6-4.1-.2-.9-1.9.4-4.5 2.5-7.1z"/>`,
  sound: `<path d="M12 24a12 12 0 0 1 24 0M12 24v9a3 3 0 0 0 3 3h2V24h-2a3 3 0 0 0-3 3M36 24v9a3 3 0 0 1-3 3h-2V24h2a3 3 0 0 1 3 3"/><path class="relic-accent" d="M20.5 23.5c1-2.2 2.2-3.5 3.5-3.5s2.5 1.3 3.5 3.5M21.5 28.5c.8 1.5 1.6 2.3 2.5 2.3s1.7-.8 2.5-2.3M24 25.5h.01"/>`,
  incense: `<path d="M12 31h24l-2.5 7.5c-.4 1-1.4 1.5-2.5 1.5H17c-1.1 0-2.1-.5-2.5-1.5zM19 31l-2.5-13M24 31V15M29 31l2.5-12"/><path class="relic-accent" d="M16.5 14c0-2.5 2-3.5 2-6M24 11.5c0-2.5-2-3.5-1.5-6M31.5 15c.5-2.5-1.5-3.5-1-6"/>`,
  thread: `<path d="M9 19c5-4 10 4 15 0s10-4 15 0M9 28c5 4 10-4 15 0s10 4 15 0"/><circle cx="24" cy="23.5" r="7.5"/><path class="relic-accent" d="M18 17.5l12 12M30 17.5l-12 12"/>`,
  wardrobe: `<rect x="11" y="8" width="26" height="32" rx="1"/><path d="M24 8v32M11 35h26M14 40v2M34 40v2"/><path class="relic-accent" d="M21 22v4M27 22v4"/>`,
  sketchbook: `<path d="M10 11h12a3 3 0 0 1 3 3v24a2.5 2.5 0 0 0-2.5-2.5H10zM38 11H26a3 3 0 0 0-3 3v24a2.5 2.5 0 0 1 2.5-2.5H38zM14 17h6M14 22h6M14 27h4"/><circle class="relic-accent" cx="31.5" cy="21" r="3.5"/><path class="relic-accent" d="M28.5 29h6"/>`,
  shrine: `<path d="M24 7l-11 9h22zM16 16v11h16V16M13 27h22M21 27v13h6V27M17 40h14"/><path class="relic-accent" d="M24 19.5c1.2 1.6 1.2 3.4 0 4.5-1.2-1.1-1.2-2.9 0-4.5z"/>`,
  betel: `<path d="M10 29h28l-4 7H14zM20 36l-2 4h12l-2-4"/><path d="M16 29c0-5 4-9 8-9s8 4 8 9"/><path class="relic-accent" d="M24 11c3.5 3 4.5 6.8 2 10.5M24 11c-3.5 3-4.5 6.8-2 10.5M24 14v8"/>`,
  voice: `<path d="M24 11c-6.5 0-11 4.8-11 11 0 4.2 2.2 7.8 5.5 9.6V37l5-3h.5c6.5 0 11-4.8 11-12s-4.5-11-11-11z"/><path class="relic-accent" d="M19 22c1.5-2 3.5-2 5 0s3.5 2 5 0M24 27.5h.01"/>`,
  jars: `<path d="M18 11h12M19 11l-1 4c-4.5 3.5-6 9.5-4.5 16.5.9 4.2 3.8 6.5 10.5 6.5s9.6-2.3 10.5-6.5C36 24.5 34.5 18.5 30 15l-1-4M14 23c6 2 14 2 20 0"/><path class="relic-accent" d="M21 18c1.5 1 4.5 1 6 0"/>`,
  pagoda: `<path d="M24 6l-2 7h4zM19 13h10l2 6H17zM15 19h18l3 7H12zM13 26h22v12H13zM21 38v-7a3 3 0 0 1 6 0v7"/><circle class="relic-accent" cx="35" cy="12" r="3.2"/>`,
  water: `<path d="M9 28c3-2.5 6-2.5 9 0s6 2.5 9 0 6-2.5 9 0 3 1.5 3 1.5M9 35c3-2.5 6-2.5 9 0s6 2.5 9 0 6-2.5 9 0M15 22l9-5 9 5-2 4H17z"/><path class="relic-accent" d="M24 10v7M24 10l4 3-4 2"/>`,
};

export function relicIconSvg(relic: LoadingRelicId): string {
  return `<svg class="loading-relic-svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RELIC_PATHS[relic]}</svg>`;
}

/**
 * Generates a refined, minimalist 1932 Brass Hurricane Lamp SVG with a clean hairline
 * progress ring (`pathLength="100"` maps stroke-dashoffset cleanly from 100 at 0% to 0 at 100%).
 */
export const LAMP_RING_CIRCUMFERENCE = 100;

export function hurricaneLampSvg(): string {
  return `<svg class="loading-lamp-svg" viewBox="0 0 180 180" fill="none" aria-hidden="true">
    <defs>
      <radialGradient id="loading-lamp-aura" cx="50%" cy="52%" r="50%">
        <stop offset="0%" stop-color="#ffbd68" stop-opacity="0.58"/>
        <stop offset="42%" stop-color="#d85b28" stop-opacity="0.18"/>
        <stop offset="76%" stop-color="#b3231a" stop-opacity="0.04"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="loading-flame-grad" cx="50%" cy="62%" r="55%">
        <stop offset="0%" stop-color="#fff9e2"/>
        <stop offset="46%" stop-color="#ffb54c"/>
        <stop offset="84%" stop-color="#d84222"/>
        <stop offset="100%" stop-color="#b3231a" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="loading-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffd280"/>
        <stop offset="52%" stop-color="#e36d30"/>
        <stop offset="100%" stop-color="#b3231a"/>
      </linearGradient>
    </defs>

    <!-- Soft breathing warm lamplight halo -->
    <circle class="loading-lamp-glow" cx="90" cy="92" r="64" fill="url(#loading-lamp-aura)"/>

    <!-- Hairline progress ring -->
    <circle cx="90" cy="90" r="78" stroke="rgba(230,223,207,0.11)" stroke-width="1"/>
    <circle
      class="loading-lamp-arc"
      cx="90"
      cy="90"
      r="78"
      pathLength="100"
      stroke="url(#loading-ring-grad)"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-dasharray="100"
      stroke-dashoffset="100"
      transform="rotate(-90 90 90)"
    />

    <!-- Minimal 1932 Brass Hurricane Lantern silhouette -->
    <g class="loading-lantern-body" stroke="#e6dfcf" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
      <path d="M75 52c0-9.5 6.7-16.5 15-16.5s15 7 15 16.5" stroke-opacity="0.45"/>
      <circle cx="90" cy="34.5" r="2.6" stroke-opacity="0.62"/>
      <path d="M82 52h16l2 4.5H80z" fill="rgba(230,223,207,0.05)"/>
      <path d="M77 56.5h26l-2.5 4.2h-21z" fill="rgba(230,223,207,0.07)"/>
      <path d="M77 59c-9.5 6-13 20.5-13 35.5 0 9.5 3.5 18 7.5 21.5" stroke-opacity="0.52"/>
      <path d="M103 59c9.5 6 13 20.5 13 35.5 0 9.5-3.5 18-7.5 21.5" stroke-opacity="0.52"/>
      <path d="M78 61c-8.5 9.5-9.5 28.5-3.5 42.5h31c6-14 5-33-3.5-42.5z" fill="rgba(255,196,120,0.035)" stroke-opacity="0.82"/>
      <path d="M78.5 69c-3.2 7.5-3.2 18-.8 26.5" stroke="rgba(255,244,220,0.3)" stroke-width="1"/>
      <path d="M83.5 103.5l1.6-6h9.8l1.6 6" fill="rgba(230,223,207,0.08)"/>
      <path d="M72 103.5h36l5 14.5c.8 2.6-2.8 6-23 6s-23.8-3.4-23-6z" fill="rgba(230,223,207,0.05)"/>
      <path d="M70.5 115c7.5 3 31.5 3 39 0" stroke-opacity="0.34"/>
      <path d="M68 124c10 3 34 3 44 0" stroke-opacity="0.62"/>
    </g>

    <!-- Reactive Flame inside the glass globe -->
    <g class="loading-flame-group" transform-origin="90px 97px">
      <ellipse class="loading-flame-outer" cx="90" cy="89" rx="9.5" ry="13.5" fill="url(#loading-flame-grad)"/>
      <path class="loading-flame-tongue" d="M90 74.5c4.6 6.4 6 12.2 4.5 17.2-1.1 3.6-7.9 3.6-9 0-1.5-5-.1-10.8 4.5-17.2z" fill="#ffb146"/>
      <path class="loading-flame-core" d="M90 81.5c2.3 3.5 3 7.2 2 10.2-.7 1.9-3.3 1.9-4 0-1-3-.3-6.7 2-10.2z" fill="#fff8de"/>
    </g>

    <!-- Match-spark particles (subtle burst on click/tap) -->
    <g class="loading-sparks" stroke="#ffd27d" stroke-width="1.2" stroke-linecap="round">
      <line x1="90" y1="79" x2="90" y2="68"/>
      <line x1="95" y1="82" x2="104" y2="73"/>
      <line x1="85" y1="82" x2="76" y2="73"/>
      <line x1="98" y1="89" x2="109" y2="86"/>
      <line x1="82" y1="89" x2="71" y2="86"/>
    </g>
  </svg>`;
}
