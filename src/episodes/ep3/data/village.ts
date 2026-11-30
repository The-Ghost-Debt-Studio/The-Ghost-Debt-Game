import layout from "./village-layout.json";
import type { ItemInfo } from "@/systems/inventory/Inventory";

/** Feet planted on the upper veranda, drawn towards the fourth candle. */
export const RITUAL_FIGURES = {
  mother: [-13.4, 3.35, 2.7],
  child: [-12.7, 3.35, 3.1],
} as const;

export const VILLAGE = layout;

type Rect = {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
};
const rect = (minX: number, maxX: number, minZ: number, maxZ: number, top = 99) =>
  ({ minX, maxX, minZ, maxZ, top }) as const;
/** Whether a point (game x, z) lies inside a footprint. */
export const inside = (r: Rect, p: { x: number; z: number }): boolean =>
  p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ;

/**
 * The redesigned clinic compound (tools/ep3/clinic/plan.py), in game axes: x east,
 * z = minus the plan's north. `top` is the height under which a roof keeps the rain off.
 */
export const CLINIC = {
  /** The main block: its sealed ground floor floods above the lake; the upper floor is dry. */
  main: rect(-12, 12, -16, 10),
  /** The cellar under the masonry pump house (below its floor). */
  cellar: rect(-7.8, 7.8, -28, -16.4),
  /** The ramp's pit from the back hall down into the cellar. */
  pit: rect(2.2, 4.2, -16.6, -12.6),
  roofs: [
    rect(-12.6, 12.6, -16.2, 12.7, 11.5), // the clinic, its verandas and the back lean-to
    rect(-14.3, -12, -4.7, 10.1, 5.6), // the ritual veranda
    rect(-26.2, -14.8, -4.2, 8.2, 5.0), // the maternity annex
    rect(-15, -12, 0, 2, 3.2), // the gallery under the veranda
    rect(14, 21.2, -6.2, 4.2, 4.0), // kitchen and laundry
    rect(15.8, 26.2, -22.2, -11.8, 4.8), // isolation pavilion
    rect(-23.2, -15.8, 10.8, 17.2, 3.9), // dead house
    rect(13, 15.4, 11.2, 13.8, 3.0), // latrine
    rect(8.3, 12.7, -22.2, -17.8, 3.6), // generator shed
    rect(-8.4, 8.4, -28.4, -16.2, 6.5), // pump house
  ],
} as const;
export const FUSE_IDS = ["reception", "ward", "attic"] as const;
export type FuseId = (typeof FUSE_IDS)[number];
export const LEAK_IDS = ["west", "east"] as const;
export type LeakId = (typeof LEAK_IDS)[number];
export const SAFE_CODE = [1, 5, 0, 7] as const;
export const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";
/**
 * The floating market's roofs (tools/ep3/market/market_plan.py), game axes, each with
 * its eaves; `top` is the height under which the roof keeps the rain off.
 */
export const MARKET = {
  roofs: [
    rect(-73.6, -64.9, 1.6, 9.6, 4.4), // noodle shop
    rect(-72.6, -64.9, -11.6, -4.1, 4.5), // tea shop
    rect(-71.6, -64.9, -18.6, -10.6, 4.6), // herbalist
    rect(-63.1, -55.4, 9.4, 16.6, 4.5), // rice and dry goods
    rect(-63.1, -54.4, 1.6, 8.6, 4.3), // potter
    rect(-63.1, -55.4, -2.4, 2.6, 4.2), // fish market
    rect(-63.1, -54.4, -11.6, -4.1, 4.4), // barber and tailor
    rect(-63.1, -53.4, -18.6, -10.6, 4.7), // boat builder
    rect(-82.6, -74.4, -2.2, 4.6, 4.3), // laundry
    rect(-82.6, -75.4, -9.6, -4.3, 3.8), // pig pens
    rect(-84.6, -76.4, -16.6, -10.4, 4.4), // net-mender
    rect(-53.6, -45.4, -11.6, -4.3, 4.4), // family home
    rect(-77.6, -69.4, 8.9, 14.1, 4.1), // Pa Lok's raft
    rect(-68.6, -59.4, -29.6, -22.4, 4.8), // sala
  ],
} as const;

export const BOUNDS = { minX: -85, maxX: 29, minZ: -36, maxZ: 25 };
export const NOTES = {
  admission: {
    title: "Admission register · 1920",
    text: "Kanha. Admitted by boat during the flood. An infant boy delivered alive; both lost before morning. The last line is in another hand: do not send a second name to the water.\n\nA later pencil annotation gives the safe’s four marks: ១ · ៥ · ០ · ៧. The torn calendar key is pinned above the register.",
  },
  mother: {
    title: "Kanha’s folded note",
    text: "Sora, if your uncle brings this home, there is a little brother for you. I have called him Pich. Your grandfather says the lake will be kind this year.\n\nThe ink ends in a line of pale water. On the back is a verse: Kanha, I know your name. Pich, take your mother’s hand. The water has held you long enough.",
  },
  calendar: {
    title: "The doctor’s calendar key",
    text: "A torn printed calendar, its margins covered in Sok’s notes. The copied safe marks read ១ · ៥ · ០ · ៧.\n\nNumeral key: ០ ១ ២ ៣ ៤ ៥ ៦ ៧ ៨ ៩ = 0 1 2 3 4 5 6 7 8 9. Read the copied marks from left to right. The lunar-date annotation is too damaged to read.",
  },
  letter: {
    title: "Unsent letter to Vuthy · 1931",
    text: "My son. Yours was the fourth name. I scraped it from the earth and wrote Sora’s. She was Kanha’s child. She had no one left to ask why.\n\nI told myself that saving you was enough. Then I learned that only the named debtor can undo the seals. I have left her the way out that I denied her mother.",
  },
  return: {
    title: "Sok’s last return",
    text: "The jar still holds earth from the shrine of 1910. The third payment has not left the clinic. At night a child walks above the flooded boards. Wherever he goes, there is still a dry way through.\n\nWhen the jar is clean, call her by her own name. Give her one more light. A seal can break without a soul being freed.",
  },
} as const;
export type NoteId = keyof typeof NOTES;
export const EP3_ITEMS: Record<string, ItemInfo> = {
  clinic_supplies: {
    name: "Planks and folded tarpaulin",
    note: "For the two broken ward windows.",
  },
  brass_fuse: { name: "Dry brass fuse", note: "{n} sealed fuse(s) for the drainage pump." },
  terracotta_jar: {
    name: "Terracotta Water Jar",
    note: "The third seal. Earth from the shrine of 1910.",
  },
  shrine_soil: { name: "Earth from the third seal", note: "Keep it for the last night." },
  brass_compass: { name: "Pa Lok’s brass compass", note: "East, toward Kampong Cham." },
  burnt_rubber: {
    name: "Oilcloth-wrapped rubber",
    note: "Compagnie des Caoutchoucs de Kampong Cham · 1928.",
  },
  yellow_candle: { name: "Yellow candles", note: "{n} candle(s), wrapped dry by Pa Lok." },
  crowbar: {
    name: "Crowbar",
    note: "Left on a coffin in the dead house. It opens nailed boards and rusted hasps.",
  },
};

/**
 * The clinic's locked doors (tools/ep3/clinic/plan.py, DOOR_IDS). "boarded": nailed shut
 * from the side Sora reaches first, the crowbar levers the boards off; "chained": the
 * chain hangs on the far side and lifts off by hand from there; "padlocked": the hasp is
 * outside, the crowbar breaks it.
 */
export const DOORS = {
  consulting: { kind: "boarded", room: "the consulting room" },
  records: { kind: "boarded", room: "the records room" },
  sterile: { kind: "chained", room: "the back hall" },
  isolation: { kind: "padlocked", room: "the isolation ward" },
} as const;
export type DoorId = keyof typeof DOORS;
export type DoorKind = (typeof DOORS)[DoorId]["kind"];
