/**
 * Visual metadata, categories, usage hints, and bespoke archival line-art SVG icons
 * for every item Sora can carry across Episodes 1–3.
 */

export type SatchelCategory = "all" | "supplies" | "keys" | "offerings" | "notes";
export type ItemCategory = Exclude<SatchelCategory, "all">;

export interface SatchelItemMeta {
  category: ItemCategory;
  icon: string;
  /** Practical guidance shown in the inspector so players know where/how an item is used. */
  usage: string;
  /** Show count badge even at 1 when true (consumables/ammo), or whenever count > 1. */
  stackable?: boolean;
}

const ICONS = {
  lamp: `<path d="M10 6h8M11 6V4.5a3 3 0 0 1 6 0V6M9 9h10l-1 10H10L9 9Z"/><path d="M8 19h12v2.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 21.5V19Z"/><path d="M14 11.5c1.1 1.4 1.6 2.3 1.6 3.2a1.6 1.6 0 0 1-3.2 0c0-.9.5-1.8 1.6-3.2Z"/><path d="M9 9c-2 2-2 7 0 10M19 9c2 2 2 7 0 10"/>`,
  matches: `<rect x="6" y="8" width="12" height="15" rx="1.2"/><path d="M6 12h12"/><path d="M14 5l3 3M17.5 3.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Z"/><path d="M10 15.5l4 4M14 15.5l-4 4"/>`,
  blessedMatches: `<rect x="6" y="8" width="12" height="15" rx="1.2"/><path d="M6 13.5h12M12 8v15" stroke="#d84232"/><circle cx="12" cy="13.5" r="2.2" stroke="#d84232"/><path d="M18 4.5l2.5 2.5"/>`,
  oil: `<path d="M12 4h4v3l3 4.5V22a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 9 22V11.5L12 7V4Z"/><path d="M9 15h10M11 4h6"/><path d="M14 17.5c.8 1 1.2 1.7 1.2 2.3a1.2 1.2 0 0 1-2.4 0c0-.6.4-1.3 1.2-2.3Z"/>`,
  sketchbook: `<path d="M7 4.5h12a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7V4.5Z"/><path d="M10 4.5v19M5.5 8h2M5.5 12h2M5.5 16h2M5.5 20h2"/><path d="M13 10h4.5M13 13.5h4.5M13 17h3"/>`,
  crowbar: `<path d="M6 21L18.5 8.5c1.3-1.3 3-1.2 3.8.1.5.8.2 2-.6 2.8"/><path d="M5 22l2.5-1M18 5.5l2.5 2.5"/>`,
  bamboo: `<path d="M8 23L20 5"/><path d="M10.5 19.2l2.6 1.7M13.5 14.8l2.6 1.7M16.5 10.3l2.6 1.7"/><path d="M11 16l-3.5-1M14 11.5l3.5.8M15 17.5l3 .6M9 12.5l-3 .6"/>`,
  key: `<circle cx="9.5" cy="14" r="4"/><circle cx="9.5" cy="14" r="1.4"/><path d="M13.5 14H23M19 14v3.2M22 14v2.5"/>`,
  keyBow: `<circle cx="12" cy="14" r="4.5"/><circle cx="12" cy="14" r="1.6"/><path d="M16.5 14h2.5l1-1.5 1 2"/>`,
  keyShaft: `<path d="M6 14h16M8 12l-2 2 2 2M20 12l2 2-2 2M12 11.5v5"/>`,
  keyBit: `<path d="M7 14l2-2 2 2h10M15 14v4M18 14v3M21 14v4.5"/>`,
  stone: `<path d="M6.5 18.5L5.5 12l4-5.5h8.5l4.5 5-1.5 7-6.5 3-8-3Z"/><path d="M9.5 6.5l2 6.5 8-1.5M11.5 13l-2 6"/>`,
  hook: `<path d="M14 4v11.5a4 4 0 1 1-7.5-1.9"/><path d="M14 15.5a4 4 0 1 0 7.5-1.9"/><circle cx="14" cy="5.5" r="1.5"/>`,
  pendulum: `<path d="M14 4v13"/><circle cx="14" cy="20" r="3.5"/><circle cx="14" cy="20" r="1.2"/><path d="M11.5 4h5"/>`,
  incense: `<path d="M9 22h10l1-4H8l1 4Z"/><path d="M11.5 18L10 7M14 18V5.5M16.5 18L18 7"/><path d="M10 5c.6-.8 0-1.6.6-2.4M14 4c.6-.8 0-1.6.6-2.4M18 5c.6-.8 0-1.6.6-2.4"/>`,
  tray: `<path d="M4.5 14.5h19l-2.5 3.5H7l-2.5-3.5Z"/><path d="M10.5 18l-1.5 4h10l-1.5-4"/><path d="M6.5 14.5c2-1.8 13-1.8 15 0"/>`,
  leaf: `<path d="M7 21C7 12.5 12 6.5 21 5.5c-.8 9-5.5 14.5-14 15.5Z"/><path d="M6 22l11-11M11 17h4.5M13.5 14.5v-4"/>`,
  areca: `<ellipse cx="11" cy="15.5" rx="4" ry="5.5" transform="rotate(-15 11 15.5)"/><ellipse cx="17.5" cy="14" rx="3.8" ry="5.2" transform="rotate(18 17.5 14)"/><path d="M11 10v11"/>`,
  limePot: `<path d="M9 9h10l1.5 4.5c.6 4.5-1.2 8.5-6.5 8.5s-7.1-4-6.5-8.5L9 9Z"/><path d="M8 9h12M11 6.5h6M10 13.5h8"/>`,
  candle: `<rect x="10.5" y="11" width="7" height="12" rx="1"/><path d="M10.5 14c1.2.8 2.2 0 3.5.7 1.2.7 2.2-.2 3.5.3"/><path d="M14 4.5c1.4 1.9 2 3.1 2 4.2a2 2 0 0 1-4 0c0-1.1.6-2.3 2-4.2Z"/>`,
  bowl: `<path d="M5 12.5h18c0 5.5-3.6 9-9 9s-9-3.5-9-9Z"/><path d="M10 21.5h8"/><path d="M8 10.5c1.5-1 3.5-1 5 0s3.5 1 5 0"/>`,
  thread: `<circle cx="14" cy="14" r="7.5"/><circle cx="14" cy="14" r="3.5"/><path d="M14 6.5c3 2.5 3 12.5 0 15M6.5 14c2.5-3 12.5-3 15 0"/>`,
  flower: `<circle cx="14" cy="14" r="2.6"/><path d="M14 6c2 2.5 2 5 0 5.4-2-.4-2-2.9 0-5.4ZM14 22c2-2.5 2-5 0-5.4-2 .4-2 2.9 0 5.4ZM6 14c2.5-2 5-2 5.4 0-.4 2-2.9 2-5.4 0ZM22 14c-2.5-2-5-2-5.4 0 .4 2 2.9 2 5.4 0Z"/><path d="M8.5 8.5c2.2.8 3.6 2.2 3.6 3.6M19.5 19.5c-2.2-.8-3.6-2.2-3.6-3.6M19.5 8.5c-.8 2.2-2.2 3.6-3.6 3.6M8.5 19.5c.8-2.2 2.2-3.6 3.6-3.6"/>`,
  token: `<circle cx="14" cy="15" r="7.5"/><circle cx="14" cy="15" r="4.8"/><path d="M12 7.5V5h4v2.5M14 11.5l2.5 3.5-2.5 3.5-2.5-3.5 2.5-3.5Z"/>`,
  letter: `<rect x="4.5" y="7" width="19" height="14" rx="1.2"/><path d="M4.5 8.5L14 15l9.5-6.5"/><path d="M14 7v14" stroke="#d84232"/>`,
  pages: `<path d="M7 4.5h10.5L21 8v15.5H7V4.5Z"/><path d="M17.5 4.5V8H21"/><path d="M10 11.5h8M10 15h8M10 18.5h5.5"/>`,
  map: `<path d="M4.5 7l6-2 7 2 6-2v15l-6 2-7-2-6 2V7Z"/><path d="M10.5 5v15M17.5 7v15"/><circle cx="14" cy="13" r="1.4" stroke="#d84232"/>`,
  photo: `<rect x="5" y="6" width="18" height="16" rx="1.2"/><circle cx="11.5" cy="12" r="2.2"/><path d="M7.5 19.5c1-2.8 3-4.2 5.5-4.2 1.8 0 3.2.7 4.5 2.2"/><path d="M16.5 12.5a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z"/>`,
  jar: `<path d="M10.5 5.5h7l-.8 3c3 1.5 4.3 4.3 4.3 7.8 0 3.4-2.2 6.2-7 6.2s-7-2.8-7-6.2c0-3.5 1.3-6.3 4.3-7.8l-.8-3Z"/><path d="M9.5 5.5h9M8 14.5h12"/>`,
  compass: `<circle cx="14" cy="14" r="8.5"/><path d="M14 8.5l2.2 5.5-2.2 5.5-2.2-5.5 2.2-5.5Z"/><circle cx="14" cy="14" r="1"/>`,
  fuse: `<rect x="9.5" y="6" width="9" height="16" rx="1.5"/><path d="M9.5 10h9M9.5 18h9M14 10v8"/>`,
  box: `<path d="M5 11.5L14 7l9 4.5v8L14 24l-9-4.5v-8Z"/><path d="M5 11.5l9 4.5 9-4.5M14 16v8"/>`,
  lotus: `<path d="M14 6c2.5 3.5 3.2 7.5 0 12-3.2-4.5-2.5-8.5 0-12Z"/><path d="M14 18c-4.5-.5-7.5-3.5-8-8 3.5.5 6 2.5 8 8ZM14 18c4.5-.5 7.5-3.5 8-8-3.5.5-6 2.5-8 8Z"/><path d="M9 21h10"/>`,
  planks: `<rect x="5" y="7" width="18" height="4" rx=".6"/><rect x="5" y="13" width="18" height="4" rx=".6"/><path d="M9 7v4M19 13v4M7 20.5h14"/>`,
} as const;

export const SATCHEL_CATALOG: Record<string, SatchelItemMeta> = {
  // Episode 1 — Tools & Supplies
  lamp: {
    category: "supplies",
    icon: ICONS.lamp,
    usage: "Press F to turn on or off. Hold right mouse to lift it and check the oil.",
  },
  matches: {
    category: "supplies",
    icon: ICONS.matches,
    usage: "Used automatically when you light the lamp (F) or relight corner incense.",
    stackable: true,
  },
  blessed_matches: {
    category: "supplies",
    icon: ICONS.blessedMatches,
    usage: "Save these for lighting the final burner once you place Sok’s Bronze Token.",
    stackable: true,
  },
  oil: {
    category: "supplies",
    icon: ICONS.oil,
    usage: "Refill your oil lamp here, with Left Click (Ep. 1), or with R (Ep. 2–3).",
    stackable: true,
  },
  sketchbook: {
    category: "supplies",
    icon: ICONS.sketchbook,
    usage: "Press Q anytime to check Sora’s drawings, goals, clues, and maps.",
  },
  iron_crowbar: {
    category: "supplies",
    icon: ICONS.crowbar,
    usage: "Press E on the nailed side-fence boards beside the chained farm gate.",
  },
  thorny_bamboo: {
    category: "supplies",
    icon: ICONS.bamboo,
    usage: "Press E on an empty wooden post in the yard or by the barn to block the Krasue.",
  },

  // Episode 1 — Keys & Puzzle Items
  shed_key: {
    category: "keys",
    icon: ICONS.key,
    usage: "Unlocks the wooden storage shed in the farm yard.",
  },
  barn_gate_key: {
    category: "keys",
    icon: ICONS.key,
    usage: "Unlocks the iron padlock on the rice barn gate in the east yard.",
  },
  sok_study_key: {
    category: "keys",
    icon: ICONS.key,
    usage:
      "Found inside the hall clock. Opens Uncle Sok’s study on the left of the long back hallway.",
  },
  drawer_key: {
    category: "keys",
    icon: ICONS.key,
    usage: "Unlocks the desk drawer in Uncle Sok’s upstairs study.",
  },
  brass_key_bow: {
    category: "keys",
    icon: ICONS.keyBow,
    usage:
      "Find all 3 brass key pieces under the house and in the barn, then join them in a safe spot.",
  },
  brass_key_shaft: {
    category: "keys",
    icon: ICONS.keyShaft,
    usage:
      "Find all 3 brass key pieces under the house and in the barn, then join them in a safe spot.",
  },
  brass_key_bit: {
    category: "keys",
    icon: ICONS.keyBit,
    usage:
      "Find all 3 brass key pieces under the house and in the barn, then join them in a safe spot.",
  },
  brass_key: {
    category: "keys",
    icon: ICONS.key,
    usage: "Unlocks the hidden iron chest under the loose floor boards in Sok’s room.",
  },
  well_weight: {
    category: "keys",
    icon: ICONS.stone,
    usage: "Tie this heavy stone to the back end of the yard well pole.",
  },
  well_hook: {
    category: "keys",
    icon: ICONS.hook,
    usage: "Tie this iron hook to the well rope to pull up what fell inside.",
  },
  clock_pendulum: {
    category: "keys",
    icon: ICONS.pendulum,
    usage: "Put inside the stopped wall clock in the upstairs front room.",
  },

  // Episode 1 — Offerings & Relics
  incense: {
    category: "offerings",
    icon: ICONS.incense,
    usage: "Put in a dying corner burner (E) or place on the upstairs betel tray.",
  },
  betel_tray: {
    category: "offerings",
    icon: ICONS.tray,
    usage: "Bring to the upstairs family altar to set up Mother’s betel offering.",
  },
  betel: {
    category: "offerings",
    icon: ICONS.leaf,
    usage: "Place on the betel tray at the upstairs altar using Mother’s drawing.",
  },
  areca: {
    category: "offerings",
    icon: ICONS.areca,
    usage: "Place on the betel tray at the upstairs altar using Mother’s drawing.",
  },
  lime: {
    category: "offerings",
    icon: ICONS.limePot,
    usage: "Place on the betel tray at the upstairs altar using Mother’s drawing.",
  },
  candle: {
    category: "offerings",
    icon: ICONS.candle,
    usage: "Place on the betel tray at the upstairs altar using Mother’s drawing.",
  },
  well_water: {
    category: "offerings",
    icon: ICONS.bowl,
    usage: "Cool water from the brick well. Check the monks’ note to see which shrine needs it.",
  },
  sacred_thread: {
    category: "offerings",
    icon: ICONS.thread,
    usage:
      "Plain white sai sin cotton thread from the kitchen house. Check the monks’ note to see which shrine needs it.",
  },
  ward_marigold: {
    category: "offerings",
    icon: ICONS.flower,
    usage:
      "Fresh yellow flowers from the front yard. Check the monks’ note to see which shrine needs them.",
  },
  bronze_token: {
    category: "offerings",
    icon: ICONS.token,
    usage: "Put this in the main burner by the coffin under the house, then light a blessed match.",
  },

  // Episode 1 — Papers & Keepsakes
  letters: {
    category: "notes",
    icon: ICONS.letter,
    usage:
      "Yay Mey’s unopened letters from Kampong Speu, warning Sora about Uncle Sok and the 1910 promise.",
  },
  sok_journal: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Read again anytime to check Sok’s 1910 promise and the five seals.",
  },
  sok_journal_b: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Read again anytime for clues about the three brass key pieces.",
  },
  sok_shrine_page: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Read again anytime: what Sok asked for at the forest shrine.",
  },
  torn_drawing_half: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Half of Mother’s betel tray sketch: Right — areca nuts · Front — incense.",
  },
  seal_map: {
    category: "notes",
    icon: ICONS.map,
    usage: "Shows the river places for the other seals on the next nights.",
  },
  folded_slip: {
    category: "notes",
    icon: ICONS.letter,
    usage: "Tied shut with red thread and wax until the first seal breaks at dawn.",
  },
  tailor_slip: {
    category: "notes",
    icon: ICONS.pages,
    usage:
      "August 1920 receipt from the roadside tailor: Yay Mey paid in a rush to make Mother’s white silk dress smaller before dark. Who was it for?",
  },
  white_silk_sash: {
    category: "offerings",
    icon: ICONS.thread,
    usage:
      "After the first seal breaks before dawn, leave this wet white sash by the brick well and call her real name.",
  },
  yaymey_cabinet_key: {
    category: "keys",
    icon: ICONS.key,
    usage: "Unlocks the small red wooden box on the cabinet in Yay Mey’s upstairs room.",
  },
  household_tally: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Read anytime: Yay Mey’s diary, eleven years of what she never told anyone.",
  },
  servant_hairpin: {
    category: "offerings",
    icon: ICONS.token,
    usage:
      "After the first seal breaks before dawn, leave this hairpin with her wet sash by the brick well and call her real name.",
  },
  wooden_comb: {
    category: "offerings",
    icon: ICONS.planks,
    usage:
      "Her carved wooden comb marked «ច». Leave it by the brick well with her silk sash before dawn and call her real name.",
  },

  // Episode 2 — Whispering Pagoda
  blessed_thread: {
    category: "offerings",
    icon: ICONS.thread,
    usage: "Monk Sophal’s blessed white thread. Keep it safe for the final night.",
  },
  rice: {
    category: "offerings",
    icon: ICONS.bowl,
    usage: "Leave rice at the family stupas inside the pagoda yard.",
    stackable: true,
  },
  lotus: {
    category: "offerings",
    icon: ICONS.lotus,
    usage: "Leave this flower at Grandfather Chea’s wife’s stupa.",
  },
  water: {
    category: "offerings",
    icon: ICONS.bowl,
    usage: "Pour this water as an offering at Chhun’s stupa.",
  },
  clay_bowl: {
    category: "supplies",
    icon: ICONS.bowl,
    usage: "Press G to throw a bowl and lead the blind ghosts away from you.",
    stackable: true,
  },
  family_record: {
    category: "notes",
    icon: ICONS.pages,
    usage: "Tells Grandfather Chea’s story and the real price of the family land.",
  },
  silver_betel_box: {
    category: "offerings",
    icon: ICONS.box,
    usage: "The second seal. Bring it to the altar to break its power.",
  },
  silver_inlay: {
    category: "offerings",
    icon: ICONS.token,
    usage: "Left behind after breaking the second seal. Keep it for the last night.",
  },
  clinic_photo: {
    category: "notes",
    icon: ICONS.photo,
    usage: "A 1920 photo of Uncle Sok and Sora’s mother outside the Tonle Sap clinic.",
  },

  // Episode 3 — Drowned Village
  clinic_supplies: {
    category: "supplies",
    icon: ICONS.planks,
    usage: "Nail boards and cloth over the two broken windows inside the flooded clinic.",
  },
  brass_fuse: {
    category: "supplies",
    icon: ICONS.fuse,
    usage: "Put into the water pump box to drain the floodwater.",
    stackable: true,
  },
  terracotta_jar: {
    category: "offerings",
    icon: ICONS.jar,
    usage: "The third seal, filled with dirt from the 1910 shrine.",
  },
  shrine_soil: {
    category: "offerings",
    icon: ICONS.jar,
    usage: "Dirt freed from the third seal. Keep it for the final night.",
  },
  brass_compass: {
    category: "supplies",
    icon: ICONS.compass,
    usage: "Pa Lok’s brass compass pointing east toward Kampong Cham.",
  },
  burnt_rubber: {
    category: "supplies",
    icon: ICONS.box,
    usage: "Wrapped piece of burnt rubber linked to the 1928 rubber farm.",
  },
  yellow_candle: {
    category: "supplies",
    icon: ICONS.candle,
    usage: "Dry yellow ritual candles wrapped by Pa Lok.",
    stackable: true,
  },
  crowbar: {
    category: "supplies",
    icon: ICONS.crowbar,
    usage: "Pull off nailed boards and break rusty locks on clinic doors.",
  },
};

const FALLBACK_META: SatchelItemMeta = {
  category: "supplies",
  icon: ICONS.box,
  usage: "Carried inside Sora’s leather bag.",
};

export function itemMeta(id?: string): SatchelItemMeta {
  return (id && SATCHEL_CATALOG[id]) || FALLBACK_META;
}

/** Local 3D-rendered portrait URL for any catalog item across Episodes 1–3. */
export function itemImageUrl(id?: string): string | null {
  if (!id || !(id in SATCHEL_CATALOG)) return null;
  return `${import.meta.env.BASE_URL}assets/ui/satchel/${id}.webp`;
}

export function renderItemSvg(iconPaths: string): string {
  return `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths}</svg>`;
}

/** Renders the actual-look 3D item portrait when available, falling back to archival SVG. */
export function renderItemVisual(id?: string): string {
  const url = itemImageUrl(id);
  if (url) {
    return `<img class="satchel-item-img" src="${url}" alt="" aria-hidden="true" decoding="async" draggable="false" />`;
  }
  return renderItemSvg(itemMeta(id).icon);
}
