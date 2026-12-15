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
  const showChanthouSpread =
    inVillage && (flags.get("ep1.village.puzzlesActive", false) || hasAnyChanthouDiscovery(flags));
  if (showChanthouSpread) {
    const threads = chanthouStoryThreads(flags);
    const foundCount = threads.filter((item) => item.found).length;
    const appeased = flags.get(CHANTHOU_FLAGS.appeased, false);
    const summaryText = appeased
      ? "Every thread holds together. In 1920, Yay Mey took in Kanha’s white silk dress and sent the servant girl to the Neak Ta shrine in Kanha’s place. The guardian refused her, she drowned at the brick well at 01:12, and her name past «ច» was scratched out. Before dawn, I laid her sash, her keepsake, and one stick of incense by the stone."
      : foundCount === threads.length
        ? "All five threads are clear: Yay Mey altered Kanha’s silk dress and sent the servant girl to the Neak Ta shrine in 1920. Refused by the guardian, she fled into the dark and drowned at the well at 01:12 — denied a funeral and erased past «ច»."
        : "The woman in white following me tonight is not a stranger. Every trace left in the shops, the house, the shrine, and the well points back to a single night in 1920.";
    entries.push({
      id: "live:servant:head",
      beat: "live",
      section: "notes",
      heading: "The Woman in White · «ច»",
      subtitle: `${foundCount} of ${threads.length} truths uncovered`,
      text: summaryText,
      khmer: "ច",
    });
    for (const thread of threads) {
      entries.push({
        id: `live:servant:${thread.id}`,
        beat: "live",
        section: "notes",
        text: `${thread.found ? "✓" : "○"} ${thread.num} · ${thread.title} — ${thread.text}`,
      });
    }
  }
  let brokeAfterChanthou = false;
  for (const entry of EP1_SKETCHBOOK.entries) {
    if (!written.has(entry.id) || entry.section === "people") continue;
    const targetSection = entry.section === "now" ? "notes" : entry.section;
    const projected: SketchEntry = {
      ...entry,
      section: targetSection,
      text: clues.get(entry.id) ?? entry.text,
    };
    if (showChanthouSpread && targetSection === "notes" && !brokeAfterChanthou) {
      projected.pageBreakBefore = true;
      brokeAfterChanthou = true;
    }
    entries.push(projected);
  }
  const people: [string, string, string, string, string][] = [
    [
      "P-SORA",
      "Sora",
      "Illustrator · Phnom Penh · 1932",
      "An illustrator returning to her family’s village after the call at 20:12.",
      "emblem:sora",
    ],
    [
      "P-YAYMEY",
      "Yay Mey",
      "Grandmother · Family elder",
      flags.get("ep1.arrival.callComplete", false)
        ? "My grandmother. Vuthy took her to rest at our relatives’ house; she left her funeral instructions and three blessed red-tied matches."
        : "My grandmother, back in our family’s village.",
      "emblem:yaymey",
    ],
    [
      "P-SOK",
      "Uncle Sok",
      "Deceased · Seventh night vigil",
      "His death brought me home. His stilt house and locked room lie at the centre of tonight’s vigil.",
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
      "Cousin · Village kin",
      flags.get("ep1.arrival.callComplete", false)
        ? "My cousin. He took Yay Mey to our relatives’ house to rest and promised to return at dawn."
        : "My cousin. He called from the village in a panic when something began banging on the door.",
      "emblem:vuthy",
    ]);
  if (inVillage && hasAnyChanthouDiscovery(flags)) {
    const threads = chanthouStoryThreads(flags);
    const found = new Map(threads.map((item) => [item.id, item.found]));
    const parts: string[] = [];
    if (found.get("dress")) {
      parts.push(
        "A younger servant girl who lived in our house and wore Kanha’s altered white silk dress.",
      );
    } else {
      parts.push(
        "The woman in white seen around the farmstead tonight; only the first letter «ច» survives of her name.",
      );
    }
    if (found.get("deception")) {
      parts.push(
        "In 1920, Yay Mey offered her at the Neak Ta shrine in Kanha’s place, but the guardian refused her.",
      );
    }
    if (found.get("well")) {
      parts.push(
        "Fleeing back in the dark, she struck her head on the brick well curb and drowned at 01:12.",
      );
    }
    if (found.get("erasure")) {
      parts.push(
        "She was denied a funeral, her belongings hidden in the attic and her name scratched out past «ច».",
      );
    }
    if (found.get("fear")) {
      parts.push("Even in death she recoils from the Neak Ta who turned her away.");
    }
    if (flags.get(CHANTHOU_FLAGS.appeased, false)) {
      parts.push(
        "Before dawn, I laid her sash, her keepsake, and one lone stick of incense beside the well.",
      );
    }
    people.push([
      "P-SERVANT",
      "The Woman in White · «ច»",
      flags.get(CHANTHOU_FLAGS.appeased, false)
        ? "Remembered by the well · 1920"
        : "Household servant · 1920 · Name scratched past «ច»",
      parts.join(" "),
      "wellMemorial",
    ]);
  }
  for (const [id, name, role, description, emblem] of people) {
    const source = EP1_SKETCHBOOK.entries.find((e) => e.id === id);
    entries.push({
      id,
      beat: "live",
      section: "people",
      heading: name,
      subtitle: role,
      text: description,
      khmer: source?.khmer ?? (id === "P-SERVANT" ? "ច" : undefined),
      drawing: { id: emblem, height: 56 },
      pageBreakBefore: true,
    });
  }
  if (!entries.some((e) => e.section === "notes"))
    live(
      "empty-notes",
      "notes",
      undefined,
      "No clues recorded yet. Discoveries will be written here when you find them.",
    );
  const loreFound = entries.filter((e) => e.section === "lore").length;
  const loreTotal = EP1_SKETCHBOOK.loreCount;
  if (!loreFound)
    live(
      "empty-lore",
      "lore",
      undefined,
      "No documents found yet. Look for letters, records and hidden pages during your journey.",
    );
  live("lore-count", "lore", undefined, undefined, `${loreFound} of ${loreTotal} documents found.`);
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
