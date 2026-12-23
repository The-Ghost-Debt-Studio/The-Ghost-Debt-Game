import type { ItemInfo } from "@/systems/inventory/Inventory";

/** Items in the satchel. The satchel itself holds the rest, so it is not listed. */
export const ITEMS: Record<string, ItemInfo> = {
  letters: { name: "Yay Mey's letters", note: "Tied with red string. Still closed." },
  matches: { name: "Matchbox", note: "{n} matches" },
  sketchbook: { name: "Sketchbook" },
  lamp: { name: "Oil lamp", note: "Hold right mouse to check the oil." },
  oil: { name: "Lamp oil", note: "{n} bottles of oil" },
  incense: { name: "Incense", note: "A bundle of four sticks" },
  shed_key: { name: "Storage shed key", note: "From Yay Mey's sewing box." },
  barn_gate_key: {
    name: "Barn gate key",
    note: "Rusty iron key from a jar under the house. Fits the rice barn gate.",
  },
  sok_journal: { name: "Sok’s journal pages", note: "A 1910 promise. Four lives. Five seals." },
  sok_study_key: {
    name: "Sok’s study key",
    note: "From inside the hall clock. Only he knew the hour.",
  },
  drawer_key: {
    name: "Sok’s desk key",
    note: "A small brass key from the upstairs altar.",
  },
  sok_journal_b: {
    name: "Sok’s last notes",
    note: "Three key pieces. Two in the jars under the house, one in the rice barn. Do not turn around.",
  },
  sok_shrine_page: {
    name: "Sok’s page from the shrine",
    note: "He went out to the forest shrine to ask for help, and it said no.",
  },
  brass_key_bow: { name: "Brass key · ring end", note: "The broken top ring of an old key." },
  brass_key_shaft: {
    name: "Brass key · middle piece",
    note: "Broken on both ends. It fits between the other two.",
  },
  brass_key_bit: {
    name: "Brass key · tip piece",
    note: "The broken tip of an old chest key.",
  },
  brass_key: {
    name: "Sok’s chest key",
    note: "All three pieces joined together. Fits the chest under his floor.",
  },
  bronze_token: {
    name: "Bronze Token",
    note: "Grandfather’s bronze charm. The first seal. Burn it in the main burner.",
  },
  seal_map: {
    name: "Sok’s folded map",
    note: "A river with five faint marks. Keep it for after the ritual.",
  },
  folded_slip: {
    name: "Sok’s sealed note",
    note: "Tied with red thread and wax. In his hand: “Open after the first seal.”",
  },
  // The betel offering (A1-08).
  betel_tray: { name: "Betel tray", note: "A wooden tray. It is empty." },
  betel: { name: "Betel leaves", note: "Fresh green leaves." },
  areca: { name: "Areca nuts" },
  lime: { name: "Lime pot", note: "White lime paste." },
  candle: { name: "Candle" },
  blessed_matches: {
    name: "Blessed matches",
    note: "{n} matches blessed by Yay Mey. Save them for when you need them most.",
  },
  // Redesigned Village Puzzles & Obstacles
  iron_crowbar: {
    name: "Rusty iron crowbar",
    note: "From the roadside moto shop. Strong enough to pull off nailed boards.",
  },
  well_weight: {
    name: "Heavy well stone",
    note: "A heavy stone from near the cow shed to balance the well pole.",
  },
  well_hook: {
    name: "Iron hook & rope",
    note: "From the servants’ hut past the kitchen fence gap. Ties to the well pole.",
  },
  clock_pendulum: {
    name: "Sok’s brass clock pendulum",
    note: "Pulled from the well with wet black hair and white silk thread. Fits the stopped clock in the front room.",
  },
  well_water: {
    name: "Bowl of cold well water",
    note: "Cool water from the brick well. Check the monks’ note to see which shrine needs it.",
  },
  sacred_thread: {
    name: "White cotton thread",
    note: "Plain white sai sin thread from the kitchen house. Check the monks’ note to see which shrine needs it.",
  },
  ward_marigold: {
    name: "Marigold flower dish",
    note: "Fresh yellow flowers in a brass dish. Check the monks’ note to see which shrine needs them.",
  },
  torn_drawing_half: {
    name: "Torn half of Mother’s drawing",
    note: "Found in the servants’ hut: Right — areca nuts. Front — incense. A small «ច» is written in pencil on the corner.",
  },
  thorny_bamboo: {
    name: "Thorny bamboo branches",
    note: "Sharp thorny bamboo (បន្លាឫស្សី). Tie it across a path or post to block the Krasue.",
  },
  // Episode 1 Chanthou mystery & wellside farewell items
  tailor_slip: {
    name: "1920 tailor’s receipt",
    note: "August 1920 receipt paid in a rush by Yay Mey: Mother’s white silk dress was taken in and shortened by 11 cm before dark. Why?",
  },
  white_silk_sash: {
    name: "Wet white silk sash",
    note: "Left on the funeral mat beside Uncle Sok’s coffin, wrapped around the funeral he wrote for her in 1920: «ចាន់…» (Chan…).",
  },
  yaymey_cabinet_key: {
    name: "Small brass box key",
    note: "Kept with Uncle Sok’s funeral slip so he would never forget. Opens Yay Mey’s red wooden box.",
  },
  household_tally: {
    name: "Yay Mey’s diary",
    note: "Yay Mey’s diary, 1920 to 1931. She never writes the girl’s name.",
  },
  servant_hairpin: {
    name: "Old silver lotus hairpin",
    note: "Pinned to the 1920 dress collar in the attic, where «…ធូ» (-thou) is still stitched inside the hem. Leave it by the well before dawn.",
  },
  wooden_comb: {
    name: "Carved wooden hair comb",
    note: "Found in Yay Mey’s camphor chest in the attic. The letter «ច» is carved into the wood.",
  },
};
