/** What a prop rests on: its height is read from the level's own cloths and mats. */
export type FuneralRest = "table" | "monks" | "floor";

/**
 * One of the funeral's props in its place (Babylon metres). `prop` is its node in
 * tools/areas/build-funeral-offerings.py or build-funeral-flowers.py, `half` its half width and
 * half depth before it is turned, `turn` its turn about the vertical (rad).
 */
export interface FuneralPlace {
  prop: string;
  x: number;
  z: number;
  on: FuneralRest;
  half: readonly [number, number];
  turn?: number;
  scale?: number;
  /** Above what it rests on (m). */
  lift?: number;
}

const p = (
  prop: string,
  x: number,
  z: number,
  on: FuneralRest,
  half: readonly [number, number],
  more: Pick<FuneralPlace, "turn" | "scale" | "lift"> = {},
): FuneralPlace => ({ prop, x, z, on, half, ...more });

/** The two candles on each table, under the level's own flames. */
export const TABLE_CANDLES = [-1.78, -1.22] as const;
const SLATHOR_Z = -16.12;

/**
 * Everything set out for Uncle Sok, as a village family in 1932 would set it out and then leave
 * it for days. The offering table's right front corner stays bare: Sora tries her offering on
 * it (COFFIN_BURNER), and so does the front right of the monks' table, where their note lies.
 * Nothing lies on the cloth before the coffin either: the user had it cleared (December 2026).
 */
export const FUNERAL_PLACES: readonly FuneralPlace[] = [
  // The offering table, its top 1.2 by 0.7 m about (-1.5, -15), in two rows. At the back the
  // joss sticks, a candle either side of them, then his water and his rice; before them the fruit.
  p("fo_incense_pot", -1.5, -15.2, "table", [0.105, 0.105], { scale: 0.78, turn: 0.6 }),
  p("fo_candle_cup", TABLE_CANDLES[0], -15.2, "table", [0.04, 0.04], { turn: 2.2 }),
  p("fo_candle_cup", TABLE_CANDLES[1], -15.2, "table", [0.04, 0.04], { turn: 0.4 }),
  p("fo_water_bowl", -1.02, -15.2, "table", [0.08, 0.08]),
  p("fu_petals_bowl", -1.02, -15.2, "table", [0.06, 0.06], { lift: 0.05 }),
  p("fo_rice_bowl", -1.98, -15.2, "table", [0.064, 0.064], { turn: -0.3 }),
  p("fo_fruit_tray", -1.5, -14.93, "table", [0.157, 0.157]),
  // What he carried, before his picture.
  p("fo_sok_things", -1.9, -14.85, "table", [0.135, 0.095], { turn: 0.08 }),

  // Before the monks' empty places, between the vases and behind their note.
  p("fo_betel_set", 1.5, -16.02, "monks", [0.095, 0.095], { turn: 0.5 }),
  p("fo_candle_cup", 1.42, -15.78, "monks", [0.04, 0.04], { turn: 1.1 }),
  p("fo_candle_cup", 1.58, -15.78, "monks", [0.04, 0.04], { turn: 4.0 }),
  p("fu_petals_monks", 1.5, -15.95, "monks", [0.4, 0.12]),
  // Their new robes were never handed over.
  p("fo_robes", 2.24, -15.93, "floor", [0.18, 0.135], { turn: -0.12 }),

  // On the mats, close in against the offering table's cloth: two dishes at either end of it.
  p("fo_rice_cakes", -2.47, -15.17, "floor", [0.17, 0.11], { turn: Math.PI / 2 + 0.06 }),
  p("fo_bananas", -2.46, -14.8, "floor", [0.15, 0.115], { turn: Math.PI / 2 - 0.1 }),
  p("fo_fish_plate", -0.52, -15.17, "floor", [0.11, 0.11], { turn: -0.2 }),
  p("fo_tea_set", -0.5, -14.83, "floor", [0.145, 0.145], { turn: 0.4 }),

  // The wreath's foot: the pots of joss sticks either side, the pair of slathor beyond them.
  p("fo_incense_pot", -0.95, -15.85, "floor", [0.105, 0.105], { turn: 1.9 }),
  p("fo_incense_pot", -2.05, -15.85, "floor", [0.105, 0.105], { turn: 4.1 }),
  p("fu_slathor", -0.64, SLATHOR_Z, "floor", [0.12, 0.12], { turn: 0.4 }),
  p("fo_slathor_top", -0.64, SLATHOR_Z, "floor", [0.04, 0.04], { turn: 1.0, lift: 0.288 }),
  p("fu_slathor", -2.36, SLATHOR_Z, "floor", [0.12, 0.12], { turn: 2.7 }),
  p("fo_slathor_top", -2.36, SLATHOR_Z, "floor", [0.04, 0.04], { turn: 3.4, lift: 0.288 }),
  p("fu_petals_wreath", -1.5, -16.2, "floor", [0.46, 0.3], { lift: 0.004 }),

  // The four pots Sora keeps alight, at the coffin's corners (Vigil.ts).
  p("fo_incense_pot", -0.25, -16.95, "floor", [0.105, 0.105], { turn: 0.2 }),
  p("fo_incense_pot", -2.75, -16.95, "floor", [0.105, 0.105], { turn: 2.9 }),
  p("fo_incense_pot", -2.75, -18.45, "floor", [0.105, 0.105], { turn: 5.0 }),
  p("fo_incense_pot", -0.25, -18.45, "floor", [0.105, 0.105], { turn: 3.7 }),

  // Paper money by the fire pot.
  p("fo_joss_paper", -4.02, -15.32, "floor", [0.22, 0.17], { turn: 0.5 }),
];

/** Sok's wreath, the knot of its ribbon, and the mouths of the monks' two jars. */
export const WREATH = { x: -1.5, y: 1.4288, z: -16.105 } as const;
export const WREATH_BOW = { x: -1.5, y: 1.078, z: -16.052 } as const;
export const WREATH_LEAN = -0.08;
export const MONKS_VASES = { x: [1.25, 1.75], z: -15.95, mouth: 0.363 } as const;

/** Flies on what has spoiled. They lift off as Sora comes close, and settle once she is still. */
export const FLIES = {
  /** What they sit on, and how many on each. */
  on: {
    fo_fish_plate: 6,
    fo_fruit_tray: 4,
    fo_rice_bowl: 2,
    fo_rice_cakes: 2,
    fo_bananas: 3,
  } as Readonly<Record<string, number>>,
  /** How close she comes (m), and how fast she must be moving (m/s), before they lift. */
  near: 1.45,
  stir: 0.35,
  /** They are only drawn this close (m). */
  seen: 5,
} as const;
