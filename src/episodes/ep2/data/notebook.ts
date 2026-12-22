import type { NotebookSnapshot } from "@/ui/notebook/notebookContent";
import type { NotebookMap, MapShape } from "@/ui/notebook/NotebookMap";
import type { SketchbookData, SketchEntry, NightMark } from "@/ui/diegetic/sketchbookContent";
import type { PagodaProgress } from "../PagodaProgress";
import { ANCESTORS, NOTES, MIRROR_CLUES, STUPAS, GARDEN_TREES, LOST_GARDEN } from "./pagoda";
import { ROAD, sceneForStage } from "./scenes";

export const EP2_SKETCHBOOK: SketchbookData = { entries: [], mapLabels: [], loreCount: 5 };
export function pagodaNotebook(
  p: PagodaProgress,
  at: { x: number; z: number },
  checkpoint: string,
): NotebookSnapshot {
  const stage = p.stage;
  const titles = {
    road: "The road to Wat Prey Sre",
    arrival: "The gates of Pchum Ben",
    garden: "The hungry garden",
    library: "Moonlight in the archive",
    memory: "Chea · 1910",
    escape: "Leave the library",
    dawn: "The dawn offering",
    complete: "Three nights remain.",
  };
  const details = {
    road: p.flags.get("ep2.road.key", false)
      ? "I have the achar’s brass key. The footpath behind his shophouse leads through the forest to the pagoda’s back gate."
      : "A tamarind has come down across the road. Ta Saing, the pagoda’s achar, kept a shop here. Sok’s map says the back gate is behind it.",
    arrival:
      "Find Venerable Sophal in the warm wooden kuti, west of the processional path. Sok’s map led me here.",
    garden:
      "Four family stupas bear a silver five-petalled flower. Read their inscriptions, then fetch the offerings from the lost garden: rice at the old spirit house in the grove (north), a lotus from the sunken tank (west), sanctified water at the end of the ruined gallery (east). Then open the bronze lock at the pond. A verse for the hall's bells is said to stand somewhere in the Court's lanes.",
    library:
      "Guide the roof’s moonbeam across three bronze mirrors into the family cabinet. E turns a mirror one quarter turn. The silver line on its rim marks its direction.",
    memory:
      "I am walking in Chea’s memory. The forest shrine is ahead. What did he ask for, beneath that tree?",
    escape:
      "Leave the scripture house for the cremation ground. Chea’s stupa stands near the old tower.",
    dawn: "On the cremation ground, at Chea’s stupa: return the earth, light incense and remember the four ancestors in the order written here.",
    complete:
      "The second seal is broken. The photograph points to the floating clinic on Tonle Sap. Uncle Sok stands beside my mother. She is pregnant.",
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
  const scene = sceneForStage(stage);
  const map = scene === "road" ? roadMap(at) : scene === "vault" ? vaultMap(at) : pagodaMap(p, at);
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
    text: "Let the eyes rest: with the shutter closed the dark slowly opens, out under the sky first, last in a closed room. A lit lamp undoes it in a breath. X closes the lamp shutter; it still burns oil. F extinguishes or lights the wick. R refills it. The rice on the stupas belongs to the dead.",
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
        heading: "The bell verse, in the Court",
        text: "First the deepest voice calls the earth. Then the smallest voice calls the sky. Last the middle voice carries us home. Large → small → middle. The bells carry far.",
      });
    entries.push({
      id: "ep2:mirrors",
      beat: "live",
      section: "notes",
      heading: "The bronze mirrors",
      text: `The silver lines must follow the engraved directions. ${MIRROR_CLUES.join(" ")}\n\nDetents: First 1 quarter turn, second 3, third 2, clockwise from their resting marks.`,
    });
  }
  entries.push({
    id: "ep2:people",
    beat: "live",
    section: "people",
    heading: "Venerable Sophal",
    subtitle: "Head monk · The Whispering Pagoda",
    text: "The blind head monk. Yay Mey entrusted Chea’s box to him in 1912. Only the named may break a seal; the guardian weighs the truth above everything.",
    drawing: { id: "emblem:sophal", height: 56 },
    pageBreakBefore: true,
  });
  entries.push({
    id: "ep2:sora",
    beat: "live",
    section: "people",
    heading: "Sora",
    subtitle: "Illustrator · Phnom Penh · 1932",
    text: "An illustrator from Phnom Penh. My name was the fourth on Sok’s list. I kept the first seal’s map and his journal.",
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
      text: "Five records remain in the kuti, prayer hall and library.",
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

function pagodaMap(p: PagodaProgress, at: { x: number; z: number }): NotebookMap {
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
    { kind: "label", x: -23, y: 19, text: "Kuti · Sophal" },
    { kind: "label", x: 16, y: 10, text: "Prayer hall" },
    { kind: "label", x: -6, y: -39, text: "Scripture library" },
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
  return {
    title: "The Whispering Pagoda",
    bounds: [minX, minZ, maxX, maxZ],
    labelSize: 1.1,
    bindingOffset: 0,
    shapes,
    description:
      "The kuti is west of the gate. Four family stupas stand at the outer edges of the ash garden. Beyond them, the library rises over the lotus pond.",
  };
}

/** Scene 1: the road north, the fallen tamarind, the achar's shophouse and the forest path. */
function roadMap(at: { x: number; z: number }): NotebookMap {
  const h = ROAD.house;
  const shapes: MapShape[] = [
    {
      kind: "path",
      points: [
        [0, 40],
        [0, -42],
      ],
    },
    { kind: "rect", x: h.minX, y: h.minZ, w: h.maxX - h.minX, h: h.maxZ - h.minZ, walls: true },
    { kind: "rect", x: -5, y: -9, w: 10, h: 2 },
    {
      kind: "path",
      points: [
        [-11, -6],
        [-14, -14],
        [-22, -20],
        [-19, -28],
        [ROAD.gate.x, ROAD.gate.z],
      ],
    },
    { kind: "rect", x: -34, y: ROAD.gate.z - 1.5, w: 30, h: 1.5, walls: true },
    { kind: "label", x: -17, y: 7, text: "Old temple" },
    { kind: "label", x: 2, y: -11, text: "Collapsed gateway" },
    { kind: "label", x: 4, y: 10, text: "Spirit house" },
    { kind: "label", x: -30, y: -39, text: "Pagoda back gate" },
    { kind: "label", x: 2, y: 36, text: "From the bridge" },
  ];
  shapes.push({ kind: "you", x: at.x, y: at.z, r: 1.2 });
  return {
    title: "The road to Wat Prey Sre",
    bounds: [-40, -44, 26, 42],
    labelSize: 1.1,
    bindingOffset: 0,
    shapes,
    description:
      "The road runs north to the pagoda. A collapsed ancient gateway and barricade block it past the old temple. Behind the sanctuary a footpath winds west through the forest to the pagoda’s back gate.",
  };
}

/** Scene 3: the scripture house on its plinth, the cremation ground and Chea's stupa. */
function vaultMap(at: { x: number; z: number }): NotebookMap {
  const shapes: MapShape[] = [
    { kind: "rect", x: -5.5, y: -38, w: 11, h: 17, walls: true },
    { kind: "rect", x: -3, y: -21, w: 6, h: 3 },
    { kind: "rect", x: 7, y: 3, w: 10, h: 10, walls: true },
    { kind: "rect", x: -14, y: 4, w: 4, h: 4 },
    {
      kind: "path",
      points: [
        [0, -18],
        [0, -8],
        [-12, 0],
        [-12, 6],
      ],
    },
    {
      kind: "path",
      points: [
        [0, -8],
        [12, 2],
      ],
    },
    { kind: "label", x: -10, y: -40, text: "Scripture house" },
    { kind: "label", x: 8, y: 15, text: "Funeral sala" },
    { kind: "label", x: -24, y: 10, text: "Chea’s stupa" },
    { kind: "label", x: -22, y: -4, text: "Cremation tower" },
  ];
  if (at.x < 60) shapes.push({ kind: "you", x: at.x, y: at.z, r: 1.2 });
  return {
    title: "The scripture house",
    bounds: [-30, -42, 26, 20],
    labelSize: 1.1,
    bindingOffset: 0,
    shapes,
    description:
      "The scripture house stands on its laterite plinth north of the cremation ground. The ash stupas run in rows towards the old tower; Chea’s is the last before it.",
  };
}
