import type { NotebookSnapshot } from "@/ui/notebook/notebookContent";
import type { NotebookMap, MapShape } from "@/ui/notebook/NotebookMap";
import type { SketchbookData, SketchEntry, NightMark } from "@/ui/diegetic/sketchbookContent";
import type { VillageProgress, VillageStage } from "../VillageProgress";
import { VILLAGE, NOTES, KHMER_DIGITS } from "./village";

export const EP3_SKETCHBOOK: SketchbookData = { entries: [], mapLabels: [], loreCount: 5 };
export const OBJECTIVES: Record<VillageStage, readonly [string, string]> = {
  market: [
    "The last afternoon",
    "Ask the noodle seller about Pa Lok. Talk to Vuthy on the main walkway, then find Pa Lok on his raft to the south-west. Borrow his boat.",
  ],
  crossing: [
    "Row to the clinic",
    "Press A and D back and forth to row. The clinic’s yellow lamp is ahead. Keep rowing across the dark water.",
  ],
  clinic: [
    "Stay above the water",
    "Cover both broken windows, find three dry fuses, and start the water pump in the north-east room. Follow the child’s footsteps upstairs to a dry fuse. Wall lamps and the attic stove will warm you up.",
  ],
  vault: [
    "The letter in the safe",
    "The pump drained the cellar. Go down the ramp in the north-east corner. Match the safe’s four dials to the Khmer numbers in the patient book or calendar chart.",
  ],
  memory: [
    "Sok · 1931",
    "I am in his hands. Scrape Vuthy’s name off the wet dirt on the low table, then take the pen and write the name he chose instead.",
  ],
  purification: [
    "Call her by her name",
    "Go up the west stairs to the covered upper deck. Pour Pa Lok’s blessed water over the jar. Light the three candles, then choose whether to stay for Kanha and Pich.",
  ],
  escape: [
    "The boat rope was cut",
    "The boat is gone! Follow the sloping boards from the north end of the upper west porch across three roof bridges to the last post. Ring the hanging rescue bell.",
  ],
  dawn: [
    "Pa Lok’s raft",
    "The lake is calm. Pa Lok came back. Hear what he knows about the man who asked about your boat.",
  ],
  complete: [
    "Two nights left",
    "Third seal broken. Pa Lok’s compass points east. The burnt rubber has the stamp of the Kampong Cham rubber farm, 1928.",
  ],
};
export function villageNotebook(
  p: VillageProgress,
  at: { x: number; z: number },
  checkpoint: string,
): NotebookSnapshot {
  const [heading, text] = OBJECTIVES[p.stage];
  const entries: SketchEntry[] = [
    { id: "live:objective", beat: "live", section: "now", heading, text },
    { id: "live:checkpoint", beat: "live", section: "now", smallText: checkpoint },
  ];
  if (["clinic", "vault"].includes(p.stage))
    entries.push({
      id: "ep3:checklist",
      beat: "live",
      section: "now",
      heading: "The flooded clinic",
      text: `Windows covered: ${p.sealed} / 2\nDry fuses found: ${p.fuses} / 3\nPump: ${p.flags.get("ep3.pump.running", false) ? "running" : "off"}`,
      pageBreakBefore: true,
    });
  entries.push({
    id: "ep3:rules",
    beat: "live",
    section: "notes",
    heading: "Pa Lok’s warning",
    text: "She moves through the water. Stay on raised boards, beds, and upper walkways. Listen for wet breathing and watch for water rings before she rises. Wall lamps keep her away. Warm up at the attic stove; dry matches and oil are there. Press F to turn the lamp on or off, X to close its cover, R to refill it.",
  });
  entries.push({
    id: "ep3:numerals",
    beat: "live",
    section: "notes",
    heading: "Safe number guide",
    text: `${[...KHMER_DIGITS].map((n, i) => `${n} = ${i}`).join("   ")}\nRead the four numbers from left to right. The same chart is pinned to the front desk.`,
  });
  if (p.flags.get("lore.ep3.admission", false) || p.flags.get("lore.ep3.calendar", false))
    entries.push({
      id: "ep3:combination",
      beat: "live",
      section: "notes",
      heading: "Sok’s safe numbers",
      text: "១ · ៥ · ០ · ៧. Each dial turns through all ten numbers.",
    });
  if (p.flags.get("ep3.memory.written", false))
    entries.push({
      id: "ep3:revelation",
      beat: "live",
      section: "notes",
      heading: "The fourth name",
      text: "Sok erased Vuthy’s name and wrote mine into the debt. Kanha is my mother. Pich is my little brother. His journal was both an apology and a trap.",
    });
  for (const [id, name, role, description, emblem] of [
    [
      "lok",
      "Pa Lok",
      "Boatman · Tonle Sap",
      "He rowed Kanha here in 1920. His raft is south-west of the market.",
      "emblem:palok",
    ],
    [
      "vuthy",
      "Vuthy",
      "Cousin · Family",
      "Grandmother told him whose name was written first. He wants me to stop breaking the seals.",
      "emblem:vuthy",
    ],
    [
      "pich",
      "Pich",
      "Little boy · The flooded clinic",
      "Small footsteps on dry boards. He is guiding me away from the water.",
      "emblem:pich",
    ],
  ])
    entries.push({
      id: "ep3:person:" + id,
      beat: "live",
      section: "people",
      heading: name,
      subtitle: role,
      text: description,
      drawing: { id: emblem, height: 56 },
      pageBreakBefore: true,
    });
  for (const id of p.lore)
    entries.push({
      id: "ep3:lore:" + id,
      beat: "live",
      section: "lore",
      heading: NOTES[id].title,
      text: NOTES[id].text,
      pageBreakBefore: true,
    });
  if (!p.lore.length)
    entries.push({
      id: "ep3:no-lore",
      beat: "live",
      section: "lore",
      text: "Five notes are hidden in the clinic rooms, doctor’s room, and cellar.",
    });
  const market = at.x < -40;
  const shapes: MapShape[] = market
    ? [
        { kind: "rect", x: -67.5, y: -9, w: 7, h: 22, walls: true },
        { kind: "rect", x: -75, y: 10.5, w: 6, h: 5 },
        { kind: "label", x: -75, y: 16.5, text: "Pa Lok" },
        { kind: "label", x: -63, y: -3, text: "Vuthy" },
        { kind: "label", x: -76, y: 4, text: "Noodle seller" },
      ]
    : [
        { kind: "rect", x: -12, y: -11, w: 24, h: 21, walls: true },
        { kind: "rect", x: -14, y: -4.5, w: 4, h: 15 },
        { kind: "rect", x: -7, y: -27.5, w: 14, h: 9, walls: true },
        { kind: "rect", x: -11.8, y: -10.8, w: 9.4, h: 13.8 },
        { kind: "path", points: VILLAGE.escape.map((p) => [p[0], p[2]]) },
        { kind: "label", x: -10, y: 8, text: "West stair ↑" },
        { kind: "label", x: -9, y: -8, text: "Doctor / stove" },
        { kind: "label", x: 3, y: -8, text: "Generator" },
        { kind: "label", x: -4, y: -25, text: "Safe / cellar ↓" },
        { kind: "label", x: -22, y: -18, text: "Last stilt" },
        { kind: "label", x: -14, y: 5, text: "Upper deck" },
        { kind: "label", x: -2, y: 13, text: "Landing" },
      ];
  shapes.push({ kind: "you", x: at.x, y: at.z, r: 0.7 });
  const map: NotebookMap = {
    title: market ? "Tonle Sap · Market" : "The clinic · dry routes",
    bounds: market ? [-82, -18, -48, 20] : [-27, -30, 18, 19],
    labelSize: 0.9,
    bindingOffset: 0,
    shapes,
    description:
      "Copied from Sok’s notes. Upper paths stay above the water. The cellar is down the north-east ramp.",
  };
  entries.push({
    id: "live:map",
    beat: "live",
    section: "map",
    heading: map.title,
    text: map.description,
  });
  const nights: NightMark[] = [
    "ink",
    "ink",
    "ink",
    "ink",
    p.stage === "complete" ? "ink" : "pencil",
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
