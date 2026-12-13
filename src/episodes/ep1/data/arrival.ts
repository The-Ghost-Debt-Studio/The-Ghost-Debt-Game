import { VILLAGE_DIALOGUE, type VillageLine } from "./villageDialogue";

/** Natural conversational arrival lines (A1-03 through A1-05) with Khmer voice & bilingual subtitles. */
export const ARRIVAL: Record<"road" | "greeting" | "vuthy" | "duties", VillageLine[]> = {
  // TaxiRide already covers the driver's drop-off and departure; Sora arrives alone at the sealed road.
  road: [],
  greeting: [
    VILLAGE_DIALOGUE["E1-A1-03-1"],
    VILLAGE_DIALOGUE["E1-A1-03-1b"],
    VILLAGE_DIALOGUE["E1-A1-03-2"],
    VILLAGE_DIALOGUE["E1-A1-03-3"],
  ],
  vuthy: [
    VILLAGE_DIALOGUE["E1-A1-04-1"],
    VILLAGE_DIALOGUE["E1-A1-04-1b"],
    VILLAGE_DIALOGUE["E1-A1-04-2"],
    VILLAGE_DIALOGUE["E1-A1-04-3"],
  ],
  duties: [
    VILLAGE_DIALOGUE["E1-A1-05-1"],
    VILLAGE_DIALOGUE["E1-A1-05-2"],
    VILLAGE_DIALOGUE["E1-A1-05-3"],
    VILLAGE_DIALOGUE["E1-A1-05-4"],
  ],
};

/** Sora's reply before hanging up the hall telephone. */
export const ARRIVAL_CLOSING_REPLY: VillageLine = VILLAGE_DIALOGUE["E1-A1-06-1b"];

/** Vuthy's closing line on the hall telephone after explaining the betel offering for Grandma. */
export const ARRIVAL_CLOSING: VillageLine = VILLAGE_DIALOGUE["E1-A1-06-2"];

/** A2-01: insects die away, the gust snuffs the flames, then weight crosses the hall. */
export const ACT_TWO_OPENING = {
  quietSeconds: 4,
  snuffSeconds: 1.2,
  stepTimes: [6, 7.15, 8.35, 9.6, 10.9],
  endSeconds: 13,
};

/**
 * The funeral's flames must remain separate from static batches so they can go out: the
 * old pavilion's, and the candles' under the house (fu_flame_, Nov 22, 2026).
 */
export const TENT_FLAME_MESH =
  /^(lantern_flame_\d+|altar_candle_\d+_flame|altar_globe_\d+|coffin_lamp_flame|step_candle_\d+_flame|fu_flame_\d+)$/;

export const ARRIVAL_NOTE = [
  {
    title: "Sora — from Mak Yey",
    text: "Vuthy has taken me to our relatives’ house to rest because I am too weak to stay awake. Answer the telephone in the upstairs hall; Vuthy will call and pass along everything I told him. He will return at dawn.\n\nEven the old hall clock stopped at twelve minutes past eight the night your uncle passed. I blessed three matches and tied the box with red thread—it is beside the upstairs altar. Keep them for when you need them most. Arrange the ancestors’ offering as your mother did; her drawing is beside the tray. Keep your lamp burning, tend the four corner incense sticks, and keep the thread around the coffin whole. Whatever you hear, do not break it.",
  },
];
