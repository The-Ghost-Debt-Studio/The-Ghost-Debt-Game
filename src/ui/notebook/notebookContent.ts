import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";
import { currentObjective, notebookClues } from "@/episodes/ep1/data/notebook";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import {
  CHANTHOU_FLAGS,
  chanthouStoryThreads,
  hasAnyChanthouDiscovery,
} from "@/episodes/ep1/data/chanthouPuzzle";
import type { NightMark, SectionId, SketchEntry } from "../diegetic/sketchbookContent";
import { notebookMap, type NotebookMap } from "./NotebookMap";

export interface NotebookSnapshot {
  signature: string;
  entries: SketchEntry[];
  map: NotebookMap;
  checkpoint: string;
  loreFound: number;
  loreTotal: number;
  nights: NightMark[];
}

/** Read-only projection of durable state; live pages never become saved discoveries. */
export function notebookContent(
  flags: Flags,
  inventory: Inventory,
  written: ReadonlySet<string>,
  at: { x: number; y: number; z: number },
  checkpoint: string,
): NotebookSnapshot {
  const objective = currentObjective(flags, inventory);
  const clues = new Map(notebookClues(written).map((c) => [c.id, c.text]));
  const entries: SketchEntry[] = [];
  const live = (
    id: string,
    section: SectionId,
    heading?: string,
    text?: string,
    smallText?: string,
  ) => entries.push({ id: `live:${id}`, beat: "live", section, heading, text, smallText });
  live("objective", "now", objective.title, objective.detail);
  live("checkpoint", "now", undefined, undefined, checkpoint);
  for (const [i, task] of objective.tasks.entries()) {
    live(
      `task:${i}`,
      "now",
      i === 0 ? "Checklist" : undefined,
      `${task.done ? "✓" : "○"} ${task.text}`,
    );
    if (i === 0) entries[entries.length - 1].pageBreakBefore = true;
  }
  const map = notebookMap(
    flags.get("ep1.checkpoint", "CP0") === "CP0",
    { x: Math.round(at.x * 10) / 10, y: at.y, z: Math.round(at.z * 10) / 10 },
    flags.get("ep1.act2.started", false),
  );
  live("map", "map", map.title, map.description);
  const inVillage = flags.get("ep1.checkpoint", "CP0") !== "CP0";
  let hasNotesGroup = false;

  // Group 1 — Monks' Offering Note (always saved in Notes once read on the funeral monks' table)
  const hasMonkNote = flags.get("ep1.clue.wardGuideRead", false) || written.has("SB-W1");
  if (hasMonkNote) {
    const wardStations = [
      {
        id: "neakta",
        done: flags.get("ep1.puzzle.ward.neakta", false),
        text: "Neak Ta Shrine — Well Water · 3 incense sticks",
      },
      {
        id: "stupas",
        done: flags.get("ep1.puzzle.ward.stupas", false),
        text: "Family Stupas — White Thread · 3 incense sticks",
      },
      {
        id: "ruin",
        done: flags.get("ep1.puzzle.ward.ruin", false),
        text: "Old Burnt Stove — Marigold Flowers · 1 incense stick",
      },
    ];
    const doneCount = wardStations.filter((w) => w.done).length;
    entries.push({
      id: "live:ward:head",
      beat: "live",
      section: "notes",
      heading: "Monks’ Offering Note · Yard Shrines",
      subtitle: `${doneCount} of 3 shrines calmed`,
      text: "Match the right offering and incense count at each yard shrine (never light 2 sticks).",
    });
    for (const w of wardStations) {
      entries.push({
        id: `live:ward:${w.id}`,
        beat: "live",
        section: "notes",
        text: `${w.done ? "✓" : "○"} ${w.text}`,
      });
    }
    hasNotesGroup = true;
  }

  // Group 2 — The Woman in White / Chanthou Mystery Tracker
  const showChanthouSpread =
    inVillage && (flags.get("ep1.village.puzzlesActive", false) || hasAnyChanthouDiscovery(flags));
  if (showChanthouSpread) {
    const threads = chanthouStoryThreads(flags);
    const foundCount = threads.filter((item) => item.found).length;
    const appeased = flags.get(CHANTHOU_FLAGS.appeased, false);
    const named = flags.get(CHANTHOU_FLAGS.nameDiscovered, false) || appeased;
    const partialChan = flags.get(CHANTHOU_FLAGS.washSashTaken, false);
    const headingName = named
      ? "Chanthou · ចាន់ធូ"
      : partialChan
        ? "The Woman in White · «ចាន់…»"
        : "The Woman in White · «ច»";
    const khmerTag = named ? "ចាន់ធូ" : partialChan ? "ចាន់…" : "ច";
    const summaryText = appeased
      ? "I know her name now: Chanthou (ចាន់ធូ). In 1920, Yay Mey dressed her in Kanha’s white silk and sent her to the Neak Ta shrine. The spirit rejected her, and she fell into the deep brick well at 01:12 with no funeral. Before dawn, I laid her sash and hairpin beside the well, lit one incense stick, and spoke her name so she could finally rest."
      : named
        ? "Her name is Chanthou (ចាន់ធូ) — «ចាន់» from the half-burnt funeral slip by Sok’s coffin, and «ធូ» stitched inside the attic dress collar. She combed Mother’s hair and looked after me when I was little. After the first seal breaks, I will bring her things to the brick well and speak her name."
        : foundCount === threads.length
          ? "All five clues are clear. In 1920, Yay Mey shortened Kanha’s silk dress and sent the servant girl to the Neak Ta shrine. The spirit rejected her. She ran into the dark and fell into the well at 01:12. She got no funeral, and her name was erased."
          : "The woman in white following me tonight is not a stranger. Every clue in the shops, the funeral room, the shrine, and the deep well leads back to one night in 1920.";
    entries.push({
      id: "live:servant:head",
      beat: "live",
      section: "notes",
      heading: headingName,
      subtitle: `${foundCount} of ${threads.length} clues found`,
      text: summaryText,
      khmer: khmerTag,
      pageBreakBefore: hasNotesGroup,
    });
    for (const thread of threads) {
      entries.push({
        id: `live:servant:${thread.id}`,
        beat: "live",
        section: "notes",
        text: `${thread.found ? "✓" : "○"} ${thread.num} · ${thread.title} — ${thread.text}`,
      });
    }
    hasNotesGroup = true;
  }

  // Group 3..5 — Organize discovered notes cleanly by topic instead of one flat ungrouped list
  const RITUAL_IDS = new Set([
    "SB-A2-07",
    "SB-A3-01",
    "SB-A3-04",
    "SB-A3-05",
    "SB-CHEST-MAP",
    "SB-CHEST-SLIP",
    "SB-07",
  ]);
  const LORE_HEADINGS: Record<string, string> = {
    L2: "Sok’s Hidden Jar Pages",
    L4: "1911 Land Paper",
    L5: "Mother’s Photograph",
  };
  const houseNotes: SketchEntry[] = [];
  const ritualNotes: SketchEntry[] = [];
  const witnessNotes: SketchEntry[] = [];
  const otherEntries: SketchEntry[] = [];

  for (const entry of EP1_SKETCHBOOK.entries) {
    if (!written.has(entry.id) || entry.section === "people") continue;
    // Rendered in structured form by Group 1 above once read.
    if (entry.id === "SB-W1" && hasMonkNote) continue;
    const targetSection = entry.section === "now" ? "notes" : entry.section;
    const projected: SketchEntry = {
      ...entry,
      section: targetSection,
      heading:
        targetSection === "lore" ? (LORE_HEADINGS[entry.id] ?? entry.heading) : entry.heading,
      text: clues.get(entry.id) ?? entry.text,
    };
    if (targetSection !== "notes") {
      otherEntries.push(projected);
    } else if (entry.id.startsWith("SB-C")) {
      witnessNotes.push(projected);
    } else if (RITUAL_IDS.has(entry.id)) {
      ritualNotes.push(projected);
    } else {
      houseNotes.push(projected);
    }
  }

  const appendNoteGroup = (
    groupId: string,
    heading: string,
    subtitle: string,
    list: SketchEntry[],
  ) => {
    if (!list.length) return;
    entries.push({
      id: `live:group:${groupId}`,
      beat: "live",
      section: "notes",
      heading,
      subtitle,
      pageBreakBefore: hasNotesGroup,
    });
    entries.push(...list);
    hasNotesGroup = true;
  };

  appendNoteGroup(
    "house",
    "House & Funeral Notes",
    "Rules, altar layout, and upstairs clues",
    houseNotes,
  );
  appendNoteGroup(
    "ritual",
    "Keys, Chest & Final Ritual",
    "Jar key pieces, iron chest, and burning the seal",
    ritualNotes,
  );
  appendNoteGroup("witness", "Clue Details", "Full notes from each discovery", witnessNotes);
  entries.push(...otherEntries);
  const people: [string, string, string, string, string][] = [
    [
      "P-SORA",
      "Sora",
      "Artist · Phnom Penh · 1932",
      "A young artist going back to her family village after a sudden phone call at 20:12.",
      "emblem:sora",
    ],
    [
      "P-YAYMEY",
      "Yay Mey",
      "Grandmother · Family elder",
      flags.get("ep1.arrival.callComplete", false)
        ? "My grandmother. Vuthy took her to rest at our relatives’ house. She left funeral notes and three blessed matches."
        : "My grandmother, back in our family village.",
      "emblem:yaymey",
    ],
    [
      "P-SOK",
      "Uncle Sok",
      "Passed away · Seventh night",
      "His death brought me home. His house and locked study are at the center of tonight’s mystery.",
      "emblem:sok",
    ],
  ];
  if (
    flags.get("ep1.phone.answered", false) ||
    flags.get("ep1.arrival.callComplete", false) ||
    written.has("P-VUTHY")
  )
    people.push([
      "P-VUTHY",
      "Vuthy",
      "Cousin · Family",
      flags.get("ep1.arrival.callComplete", false)
        ? "My cousin. He took Yay Mey to our relatives’ house to rest and promised to come back at dawn."
        : "My cousin. He called from the village in fear when something started banging on the door.",
      "emblem:vuthy",
    ]);
  if (inVillage && hasAnyChanthouDiscovery(flags)) {
    const threads = chanthouStoryThreads(flags);
    const found = new Map(threads.map((item) => [item.id, item.found]));
    const appeased = flags.get(CHANTHOU_FLAGS.appeased, false);
    const named = flags.get(CHANTHOU_FLAGS.nameDiscovered, false) || appeased;
    const partialChan = flags.get(CHANTHOU_FLAGS.washSashTaken, false);
    const parts: string[] = [];
    if (named) {
      parts.push(
        "Chanthou (ចាន់ធូ) — the young servant girl who lived in our house, combed Mother’s hair, and wore Kanha’s shortened white silk dress.",
      );
    } else if (found.get("dress")) {
      parts.push(
        "A young servant girl who lived in our house and wore Kanha’s shortened white silk dress.",
      );
    } else {
      parts.push(
        "The woman in white seen around the farm tonight. Only the first letter «ច» is left of her name.",
      );
    }
    if (found.get("deception")) {
      parts.push(
        "In 1920, Yay Mey sent her to the Neak Ta shrine in Kanha’s place, but the spirit rejected her.",
      );
    }
    if (found.get("well")) {
      parts.push(
        "Running back in the dark, she hit her head on the brick well edge and fell into the deep water at 01:12.",
      );
    }
    if (found.get("erasure")) {
      parts.push(
        named
          ? "She got no funeral, and Yay Mey erased her name from the books — until I pieced «ចាន់» and «ធូ» back together."
          : "She got no funeral. Her things were hidden in the attic, and her name was erased from the books.",
      );
    }
    if (found.get("fear")) {
      parts.push("Even in death, she is afraid of the Neak Ta who turned her away.");
    }
    if (appeased) {
      parts.push(
        "Before dawn, I laid her sash and hairpin beside the well, lit one incense stick, and spoke her true name so she could rest in peace.",
      );
    }
    people.push([
      "P-SERVANT",
      named
        ? "Chanthou · ចាន់ធូ"
        : partialChan
          ? "The Woman in White · «ចាន់…»"
          : "The Woman in White · «ច»",
      appeased
        ? "Laid to rest by the well · 1920"
        : named
          ? "House servant · 1920 · Remembered"
          : partialChan
            ? "House servant · 1920 · Name: «ចាន់…»"
            : "House servant · 1920 · Name scratched past «ច»",
      parts.join(" "),
      "wellMemorial",
    ]);
  }
  const servantKhmer =
    flags.get(CHANTHOU_FLAGS.nameDiscovered, false) || flags.get(CHANTHOU_FLAGS.appeased, false)
      ? "ចាន់ធូ"
      : flags.get(CHANTHOU_FLAGS.washSashTaken, false)
        ? "ចាន់…"
        : "ច";
  for (const [id, name, role, description, emblem] of people) {
    const source = EP1_SKETCHBOOK.entries.find((e) => e.id === id);
    entries.push({
      id,
      beat: "live",
      section: "people",
      heading: name,
      subtitle: role,
      text: description,
      khmer: source?.khmer ?? (id === "P-SERVANT" ? servantKhmer : undefined),
      drawing: { id: emblem, height: 56 },
      pageBreakBefore: true,
    });
  }
  if (!entries.some((e) => e.section === "notes"))
    live(
      "empty-notes",
      "notes",
      undefined,
      "No clues yet. Notes will appear here when you find them.",
    );
  const loreFound = entries.filter((e) => e.section === "lore").length;
  const loreTotal = EP1_SKETCHBOOK.loreCount;
  if (!loreFound)
    live(
      "empty-lore",
      "lore",
      undefined,
      "No papers found yet. Look for letters, books, and hidden notes as you explore.",
    );
  live("lore-count", "lore", undefined, undefined, `${loreFound} of ${loreTotal} papers found.`);
  let nights: NightMark[] = Array<NightMark>(7).fill("empty");
  for (const entry of entries) if (entry.nights) nights = [...entry.nights];
  return {
    nights,
    signature: JSON.stringify([entries, map, checkpoint]),
    entries,
    map,
    checkpoint,
    loreFound,
    loreTotal,
  };
}
