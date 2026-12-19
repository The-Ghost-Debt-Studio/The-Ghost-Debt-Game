import type { NotebookSnapshot } from "@/ui/notebook/notebookContent";
import type { NotebookMap, MapShape } from "@/ui/notebook/NotebookMap";
import type { SketchbookData, SketchEntry, NightMark } from "@/ui/diegetic/sketchbookContent";
import type { PagodaProgress } from "../PagodaProgress";
import { ANCESTORS, NOTES, MIRROR_CLUES, STUPAS, GARDEN_TREES, LOST_GARDEN } from "./pagoda";

export const EP2_SKETCHBOOK: SketchbookData = { entries: [], mapLabels: [], loreCount: 5 };
export function pagodaNotebook(
  p: PagodaProgress,
  at: { x: number; z: number },
  checkpoint: string,
): NotebookSnapshot {
  const stage = p.stage;
  const titles = {
    arrival: "The gates of Pchum Ben",
    garden: "The hungry garden",
    library: "Moonlight in the library",
    memory: "Chea · 1910",
    escape: "Run out of the library",
    dawn: "The dawn offering",
    complete: "Three nights left.",
  };
  const details = {
    arrival:
      "Find Monk Sophal in the warm wooden house, west of the main path. Sok’s map led me here.",
    garden:
      "Four family stupas have a silver five-petal flower. Read the stone writing, then get the offerings from the lost garden: rice at the old spirit house in the grove (north), a lotus flower from the sunken pool (west), and blessed water at the end of the broken hallway (east). Then open the bronze lock by the pond. A rhyme for the hall bells is somewhere in the Court’s paths.",
    library:
      "Bounce the moonlight across three bronze mirrors onto the family cabinet. Press E to turn a mirror one quarter turn. The silver line on the edge shows which way it points.",
    memory:
      "I am inside Chea’s memory. The forest shrine is ahead. What did he wish for under that tree?",
    escape:
      "The spirit is tearing the library apart! Run across the bridge to Chea’s stupa on the west side of the garden. Do not stop.",
    dawn: "At Chea’s stupa: pour back the dirt, light incense, and say the four family names in the right order.",
    complete:
      "The second seal is broken. The photo shows the floating clinic on Tonle Sap. Uncle Sok stands beside my mother. She is having a baby.",
  };
  const entries: SketchEntry[] = [
    {
      id: "live:objective",
      beat: "live",
      section: "now",
      heading: titles[stage],
      text: details[stage],
    },
    { id: "live:checkpoint", beat: "live", section: "now", smallText: checkpoint },
  ];
  if (stage === "garden")
    for (const [i, a] of ANCESTORS.entries())
      entries.push({
        id: "live:family:" + a.id,
        beat: "live",
        section: "now",
        heading: i === 0 ? "Family offerings" : undefined,
        text: `${p.offered(a.id) ? "✓" : "○"} ${a.name} · ${a.offering}`,
        pageBreakBefore: i === 0,
      });
  const shapes: MapShape[] = [
    { kind: "rect", x: -28, y: -38, w: 56, h: 65, walls: true },
    { kind: "rect", x: -21.5, y: 8.5, w: 7, h: 7, walls: true },
    { kind: "rect", x: 17.5, y: -8.5, w: 9, h: 15, walls: true },
    { kind: "rect", x: -17.5, y: -38.5, w: 35, h: 21 },
    { kind: "rect", x: -4.5, y: -36, w: 9, h: 8, walls: true },
    {
      kind: "path",
      points: [
        [0, 27],
        [0, 17],
        [-18, 17],
        [0, 17],
        [0, -18],
        [0, -28],
      ],
    },
    { kind: "label", x: -23, y: 19, text: "Sophal’s room" },
    { kind: "label", x: 16, y: 10, text: "Prayer hall" },
    { kind: "label", x: -6, y: -39, text: "Old library" },
    { kind: "label", x: -22, y: 30, text: "Temple gate" },
    { kind: "label", x: 6, y: -23, text: "Lotus pond" },
  ];
  // The lost garden, drawn in as Sora finds each part of it.
  const ZONE_NAMES: Record<string, string> = {
    court: "Court of the Forgotten",
    tank: "Sunken Tank",
    grove: "Spirit Grove",
    gallery: "Root Gallery",
    terrace: "Bone Terrace",
  };
  for (const zone of LOST_GARDEN) {
    if (!p.flags.get("ep2.visited." + zone.id, false)) continue;
    shapes.push({
      kind: "rect",
      x: zone.minX,
      y: zone.minZ,
      w: zone.maxX - zone.minX,
      h: zone.maxZ - zone.minZ,
      walls: true,
    });
    shapes.push({
      kind: "label",
      x: (zone.minX + zone.maxX) / 2 - 8,
      y: (zone.minZ + zone.maxZ) / 2,
      text: ZONE_NAMES[zone.id] ?? zone.id,
    });
  }
  for (const stupa of STUPAS)
    shapes.push({
      kind: "rect",
      x: stupa.x - 0.6,
      y: stupa.z - 0.6,
      w: 1.2,
      h: 1.2,
    });
  for (const tree of GARDEN_TREES)
    shapes.push({ kind: "rect", x: tree.x - 0.7, y: tree.z - 0.7, w: 1.4, h: 1.4 });
  for (const a of ANCESTORS) {
    shapes.push({
      kind: "label",
      x: a.x < 0 ? -24 : 15,
      y: a.z,
      text: `${p.offered(a.id) ? "✓ " : ""}${a.name}`,
    });
  }
  if (at.x < 70) shapes.push({ kind: "you", x: at.x, y: at.z, r: 1.2 });
  // The map opens out to take in whatever of the lost garden has been found.
  const seen = LOST_GARDEN.filter((z) => p.flags.get("ep2.visited." + z.id, false));
  const minX = Math.min(-30, ...seen.map((z) => z.minX)),
    minZ = Math.min(-42, ...seen.map((z) => z.minZ)),
    maxX = Math.max(30, ...seen.map((z) => z.maxX)),
    maxZ = Math.max(35, ...seen.map((z) => z.maxZ));
  const map: NotebookMap = {
    title: "The Whispering Pagoda",
    bounds: [minX, minZ, maxX, maxZ],
    labelSize: 1.1,
    bindingOffset: 0,
    shapes,
    description:
      "Sophal’s room is west of the gate. Four family stupas stand around the ash garden. Past them, the library stands over the lotus pond.",
  };
  entries.push({
    id: "live:map",
    beat: "live",
    section: "map",
    heading: map.title,
    text: map.description,
  });
  entries.push({
    id: "ep2:rules",
    beat: "live",
    section: "notes",
    heading: "Sophal’s rules",
    text: "The ghosts in white cloth are blind. Dry leaves make loud crunching sounds; moss and dirt are quiet. Press C to crouch. Hold Space to hold your breath for up to six seconds — holding too long makes you gasp. Press G to throw an empty bowl. Save the rice for the dead. Press X to close the lamp cover (it still uses oil). Press F to turn the lamp on or off. Press R to refill it.",
  });
  if (p.flags.get("ep2.monk.met", false)) {
    entries.push({
      id: "ep2:family",
      beat: "live",
      section: "notes",
      heading: "The family flower",
      text: ANCESTORS.map((a) => `${a.name}: ${a.offering}. ${a.inscription}`).join("\n\n"),
    });
    if (p.flags.get("ep2.verse.read", false))
      entries.push({
        id: "ep2:bells",
        beat: "live",
        section: "notes",
        heading: "The bell clue",
        text: "First the biggest bell calls the earth. Then the smallest bell calls the sky. Last the middle bell brings us home. Large → small → middle. The bells are loud.",
      });
    entries.push({
      id: "ep2:mirrors",
      beat: "live",
      section: "notes",
      heading: "The bronze mirrors",
      text: `The silver lines must match the carved clues. ${MIRROR_CLUES.join(" ")}\n\nTurns: First mirror 1 turn, second 3 turns, third 2 turns clockwise from start.`,
    });
  }
  entries.push({
    id: "ep2:people",
    beat: "live",
    section: "people",
    heading: "Monk Sophal",
    subtitle: "Head monk · The Whispering Pagoda",
    text: "The blind head monk. Yay Mey left Chea’s box with him in 1912. Only the named person can break a seal. The spirit cares about the truth most of all.",
    drawing: { id: "emblem:sophal", height: 56 },
    pageBreakBefore: true,
  });
  entries.push({
    id: "ep2:sora",
    beat: "live",
    section: "people",
    heading: "Sora",
    subtitle: "Artist · Phnom Penh · 1932",
    text: "A young artist from Phnom Penh. My name was fourth on Sok’s list. I kept his map and journal.",
    khmer: "សូរ៉ា",
    drawing: { id: "emblem:sora", height: 56 },
    pageBreakBefore: true,
  });
  for (const id of p.lore)
    entries.push({
      id: "ep2:lore:" + id,
      beat: "live",
      section: "lore",
      heading: NOTES[id].title,
      text: NOTES[id].text,
      pageBreakBefore: true,
    });
  if (!p.lore.length)
    entries.push({
      id: "ep2:no-lore",
      beat: "live",
      section: "lore",
      text: "Five notes are hidden in Sophal’s room, the prayer hall, and the library.",
    });
  const nights: NightMark[] = [
    "ink",
    "ink",
    "ink",
    p.stage === "complete" ? "ink" : "pencil",
    "empty",
    "empty",
    "empty",
  ];
  return {
    signature: JSON.stringify([entries, map, checkpoint]),
    entries,
    map,
    checkpoint,
    loreFound: p.lore.length,
    loreTotal: 5,
    nights,
  };
}
