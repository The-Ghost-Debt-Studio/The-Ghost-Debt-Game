import layout from "./garden-layout.json";
/** Episode 2 layout. Babylon X east / Y up / Z south, in metres. */
export type Point = { x: number; z: number };
export const ENTRY = { x: 0, y: 0.08, z: 33, yaw: Math.PI };
export const KUTI = { x: -18, y: 0.22, z: 15, yaw: Math.PI };
export const LIBRARY = { x: 0, y: 1.4, z: -29, yaw: Math.PI };
export const DAWN = { x: -12, y: 0.08, z: 8.5, yaw: Math.PI };
export const MEMORY = { x: 80, y: 0.08, z: 10, yaw: Math.PI };
/** The compound, the clearing of the reclining Buddha and the lost garden round them. */
export const BOUNDS = { minX: -82, maxX: 64, minZ: -98, maxZ: 41 };

/** One zone of the lost garden, runtime X east, Z south. */
export type GardenZone = { id: string; minX: number; maxX: number; minZ: number; maxZ: number };
/** The layout file is authored in Blender's X east, Y north, so its Y is the runtime's -Z. */
export const LOST_GARDEN: GardenZone[] = layout.zones.map((zone) => ({
  id: zone.id,
  minX: zone.minX,
  maxX: zone.maxX,
  minZ: -zone.maxY,
  maxZ: -zone.minY,
}));
/** The Sunken Tank's stepped basin, which the far forest's floor has to leave open. */
export const TANK_BASIN = { minX: -69, maxX: -41, minZ: -60, maxZ: -32 };

export const ANCESTORS = [
  {
    id: "chea",
    name: "Chea",
    item: "rice",
    offering: "Rice balls",
    x: -12,
    z: 6.5,
    inscription:
      "Chea · 1840–1910. Even when there was no food, Father saved a little rice for his children.",
  },
  {
    id: "wife",
    name: "Chea’s wife",
    item: "lotus",
    offering: "Lotus flower",
    x: 12,
    z: 3,
    inscription:
      "Next to Chea rests his wife. She cared for the lotus pond, and her hands always smelled of flowers.",
  },
  {
    id: "chhun",
    name: "Chhun",
    item: "water",
    offering: "Blessed water",
    x: -12,
    z: -7.5,
    inscription:
      "Chhun · 1867–1911. The boatman brought clean water to people too weak to walk to the river.",
  },
  {
    id: "kanha",
    name: "Kanha",
    item: "rice",
    offering: "Rice balls",
    x: 12,
    z: -11,
    inscription:
      "Kanha · 1896–1925. She fed the sick before she ate. A bowl of rice waited beside every bed.",
  },
] as const;
export type AncestorId = (typeof ANCESTORS)[number]["id"];
export type Offering = "rice" | "lotus" | "water";
/** Deep, small, middle: the verse's three bell sizes. */
export const BELL_ORDER = [2, 0, 1] as const;
/** Four 90-degree detents per mirror; engraved clue points to these orientations. */
export const MIRROR_TARGETS = [1, 3, 2] as const;
export const MIRROR_CLUES = [
  "First: face the open doorway.",
  "Second: face the river wall.",
  "Third: face the family cabinet.",
];
export const NOTES = {
  monk: {
    title: "Sophal’s letter · 1912",
    text: "Yay Mey brought Chea’s silver betel box today. It was full of dirt when the spirit gave it back. She asked me to keep it here until the person whose name is written comes for it. Sok came last year, and I said no. A young man in a city suit asked about it tonight.",
  },
  hall_0: {
    title: "A villager’s story",
    text: "Chea said he wanted to save his children. But he also asked for land, so he would never have to bow to a rich man again. We heard both wishes under that tree. His family remembers the first wish. The village remembers the second.",
  },
  hall_1: {
    title: "Pchum Ben wall painting",
    text: "The painted people give food to the hungry dead. Nobody laughs at them or takes their food. The living remember the names of those who died. Under the painting, someone drew four flowers like the ones on the family stupas.",
  },
  library_0: {
    title: "Chea’s confession",
    text: "I asked for my children to live, and for our family never to be poor again. I told myself the second wish was just to help the first. But I knew how heavy that silver box was before I gave it.",
  },
  library_1: {
    title: "Note about Sok’s visit",
    text: "1931. Sok asked to take his grandfather’s box. He knew about the seal, but he could not open it. Only the named person can break a seal. Before he left, he asked if a doctor could change a name in a birth book. The monk did not answer.",
  },
} as const;
export type NoteId = keyof typeof NOTES;

export const EP2_ITEMS = {
  blessed_thread: {
    name: "Blessed white thread",
    note: "From Monk Sophal. Keep it safe for the last night.",
  },
  rice: { name: "Rice balls", note: "{n} portions. For the family stupas." },
  lotus: { name: "Lotus flower", note: "For Chea’s wife." },
  water: { name: "Blessed water", note: "For Chhun." },
  clay_bowl: {
    name: "Empty clay bowls",
    note: "{n} bowls · Press G to throw. Save the rice for the dead.",
  },
  family_record: { name: "Family paper", note: "Chea’s wish and the real price of the land." },
  silver_betel_box: {
    name: "Silver Betel Box",
    note: "The second seal. Still full of old dirt.",
  },
  silver_inlay: {
    name: "Silver piece",
    note: "Left from the second broken seal. Keep it for the last night.",
  },
  clinic_photo: {
    name: "Tonle Sap clinic · 1920",
    note: "Uncle Sok and my mother. She is having a baby.",
  },
};

/** Shared with Blender authoring; X east / Z south in this manifest. */
export const STUPAS: Point[] = layout.stupas;
export const GARDEN_TREES: Point[] = layout.trees;
export const GARDEN_OBSTACLES: Point[] = [...STUPAS, ...GARDEN_TREES];
export const PATROLS: Point[][] = [
  [
    { x: -14, z: 12 },
    { x: 14, z: 12 },
    { x: 14, z: -14 },
    { x: -14, z: -14 },
  ],
  [
    { x: -10, z: 12 },
    { x: -10, z: -14 },
    { x: 10, z: -14 },
    { x: 10, z: 12 },
  ],
  [
    { x: -14, z: 5 },
    { x: 14, z: 5 },
    { x: 14, z: -5 },
    { x: -14, z: -5 },
  ],
  [
    { x: -6, z: 12 },
    { x: -6, z: -14 },
    { x: 6, z: -14 },
    { x: 6, z: 12 },
  ],
  [
    { x: -14, z: -12 },
    { x: 14, z: -12 },
    { x: 14, z: 9 },
    { x: -14, z: 9 },
  ],
];

/**
 * The dead out in the lost garden, one walking each zone where an offering or a clue waits
 * (runtime X east, Z south). They wake only while Sora is near their zone.
 */
/** One of the dead in each zone; `crawl`: it comes on hands and knees. */
export const ZONE_PATROLS: { zone: string; route: Point[]; crawl?: boolean }[] = [
  {
    zone: "court",
    route: [
      { x: -37, z: 21.7 },
      { x: -76, z: 21.7 },
      { x: -53.9, z: 21.7 },
      { x: -53.9, z: -17 },
    ],
  },
  {
    zone: "tank",
    crawl: true,
    route: [
      { x: -72.5, z: -29 },
      { x: -37.5, z: -29.5 },
      { x: -37, z: -63.5 },
      { x: -73, z: -63 },
    ],
  },
  {
    zone: "grove",
    route: [
      { x: 23.3, z: -44 },
      { x: 20, z: -52 },
      { x: 6, z: -58 },
      { x: -10, z: -56 },
      { x: -26, z: -54.3 },
    ],
  },
  {
    zone: "gallery",
    crawl: true,
    route: [
      { x: 39, z: -12 },
      { x: 39, z: -62 },
      { x: 54, z: -53 },
      { x: 54, z: -30 },
    ],
  },
];
