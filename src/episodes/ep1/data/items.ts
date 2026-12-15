import type { ItemInfo } from "@/systems/inventory/Inventory";

/** Items in the satchel. The satchel itself holds the rest, so it is not listed. */
export const ITEMS: Record<string, ItemInfo> = {
  letters: { name: "Yay Mey's letters", note: "Tied with red string. Unopened." },
  matches: { name: "Matchbox", note: "{n} matches" },
  sketchbook: { name: "Sketchbook" },
  lamp: { name: "Hurricane lamp", note: "Raise it to read the gauge." },
  oil: { name: "Lamp oil", note: "{n} bottles of kerosene" },
  incense: { name: "Incense", note: "A bundle of four sticks" },
  shed_key: { name: "Storage shed key", note: "From Yay Mey's sewing box." },
  barn_gate_key: {
    name: "Barn gate key",
    note: "Iron, from a jar beneath the house. The rice barn's padlock.",
  },
  sok_journal: { name: "Sok’s journal pages", note: "A bargain in 1910. Four lives. Five seals." },
  drawer_key: {
    name: "Sok’s desk key",
    note: "A small warded brass key from the ancestral altar.",
  },
  sok_journal_b: {
    name: "Sok’s final instructions",
    note: "Three key pieces. Two in the jars beneath the house, one in the rice barn. Do not turn around.",
  },
  brass_key_bow: { name: "Brass key · broken bow", note: "A worn ring and the first fracture." },
  brass_key_shaft: {
    name: "Brass key · broken shaft",
    note: "Two jagged ends. It fits between the others.",
  },
  brass_key_bit: {
    name: "Brass key · broken bit",
    note: "Three uneven teeth for an old chest lock.",
  },
  brass_key: {
    name: "Sok’s chest key",
    note: "The three pieces fitted together. Behind his floorboards.",
  },
  bronze_token: {
    name: "Bronze Token",
    note: "Grandfather’s pendant. The first seal; return it to the burner.",
  },
  seal_map: {
    name: "Sok’s folded map",
    note: "A river and five faint marks. Keep it for after the ritual.",
  },
  folded_slip: { name: "Sok’s folded slip", note: "Sealed with red thread and wax. Unread." },
  // The betel offering (A1-08).
  betel_tray: { name: "Betel tray", note: "Lacquered, and empty." },
  betel: { name: "Betel leaves", note: "Fresh from the vine." },
  areca: { name: "Areca nuts" },
  lime: { name: "Lime pot", note: "White lime paste." },
  candle: { name: "Candle" },
  blessed_matches: {
    name: "Blessed matches",
    note: "{n}, blessed by Yay Mey. Keep them for when I need them most.",
  },
  // Redesigned Village Puzzles & Obstacles
  iron_crowbar: {
    name: "Rusted iron pry-bar",
    note: "From the roadside moto shop. Heavy enough to force barred fence planks.",
  },
  well_weight: {
    name: "Laterite counterweight stone",
    note: "Lashed stone from the buffalo byre for balancing the brick well’s bamboo sweep.",
  },
  well_hook: {
    name: "Iron grapple hook & rope",
    note: "Found in the servants’ hut past the kitchen fence gap. Fits the well sweep.",
  },
  clock_pendulum: {
    name: "Sok’s brass clock pendulum",
    note: "Hauled from the brick well tangled in wet black hair and white silk thread. Fits the clock stopped at 20:12 in the parlour.",
  },
  well_water: {
    name: "Bowl of cold well water",
    note: "Drawn cool from the brick shaft where someone drowned. Check the monks’ ritual note to judge where it belongs.",
  },
  sacred_thread: {
    name: "White cotton thread",
    note: "Undyed sai sin cotton coil from the kitchen house. Check the monks’ ritual note to judge where it belongs.",
  },
  ward_marigold: {
    name: "Marigold offering dish",
    note: "Fresh golden blossoms in a brass saucer. Check the monks’ ritual note to judge where it belongs.",
  },
  torn_drawing_half: {
    name: "Torn half of Mother’s drawing",
    note: "Recovered from the servants’ hut: Right — areca nuts. Front — incense. Pencilled «ច» on the corner.",
  },
  thorny_bamboo: {
    name: "Thorny bamboo branches",
    note: "Spiny bamboo (បន្លាឫស្សី). Hang across a path or doorway to ward off the Krasue.",
  },
  // Expanded Episode 1 servant-girl mystery & wellside memorial items (never named in Ep 1)
  tailor_slip: {
    name: "1920 tailor’s alteration slip",
    note: "Urgent August 1920 receipt from Yay Mey: Kanha’s white silk shortened 11 cm for a slight servant girl marked «ច».",
  },
  white_silk_sash: {
    name: "Damp white silk sash",
    note: "Pulled from the dark bucket behind the altar. Mud-and-blood-stained hem stitched «ច».",
  },
  yaymey_cabinet_key: {
    name: "Small brass cabinet key",
    note: "Tiny brass key knotted inside the damp silk sash. Fits Yay Mey’s lacquer box.",
  },
  household_tally: {
    name: "1920 household account book",
    note: "Yay Mey’s 1920 ledger: «ច» gone Aug 12, weeks before Kanha died; margin confesses the well at 01:12.",
  },
  servant_hairpin: {
    name: "Tarnished silver lotus hairpin",
    note: "Tarnished silver lotus pin from the 1920 attic dress form. Lay beside the well before dawn.",
  },
  wooden_comb: {
    name: "Carved teak hair comb",
    note: "Dark with wet hair beside the village well. Cut with «ច» along the spine.",
  },
};
