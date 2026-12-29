import type { NightMark, SketchbookData } from "@/ui/diegetic/sketchbookContent";

/** Night circles from a pattern: "p" pencil, "i" ink, anything else empty. */
const night = (marks: string): NightMark[] =>
  [...marks].map((m) => (m === "i" ? "ink" : m === "p" ? "pencil" : "empty"));

/**
 * Episode 1 sketchbook entries, from the Episode 1 Script (section 8), in the
 * order the beats write them. English is the master text.
 *
 * Khmer lines are glossary terms only (Cultural Guide, section 3), still marked
 * Draft or Query there: they need the advisor's review before release.
 */
export const EP1_SKETCHBOOK: SketchbookData = {
  entries: [
    {
      id: "SB-01",
      beat: "P05",
      section: "notes",
      text: "20:12 · Phnom Penh studio. Ink bled across my drawing, the clock stopped at 8:12, and then Vuthy called in terror before the line went dead.",
    },
    {
      id: "SB-02",
      beat: "A1-05",
      section: "now",
      text: "Vuthy called from our relatives’ house. Yay Mey is too tired to talk, so he told me her rules. I am alone until he comes back at dawn. Keep the lamp lit, keep the incense burning, and do not let the white thread break.",
      drawing: { id: "duties", height: 50 },
    },
    {
      id: "SB-03",
      beat: "A1-06",
      section: "notes",
      text: "“As your mother used to.” Her drawing is by the altar, beside the three matches Yay Mey blessed before leaving.",
      drawing: { id: "altar", height: 64 },
    },
    {
      id: "SB-03b",
      beat: "A1-08",
      section: "notes",
      text: "Her tray, as she drew it.",
      drawing: { id: "betelTray", height: 62 },
    },
    {
      id: "SB-W1",
      beat: "A1-10",
      section: "notes",
      text: "Monks’ note (found on the monks’ table): Well water calms the land guardian; white cotton thread (sai sin) honors the family elders; yellow marigolds comfort the forgotten soul left outside. Light 3 sticks for land guardians and family elders, never 2, and 1 stick alone for a soul with no funeral.",
    },
    {
      id: "SB-A2-01",
      beat: "A2-01",
      section: "now",
      text: "The lamps went out. Footsteps crossed the floor upstairs, and Sok’s study door stood open — even though the only key was still in my bag.",
    },
    {
      id: "SB-KRASUE",
      beat: "A1-11",
      section: "notes",
      text: "A Krasue (អាប) haunts the paddies and roof. She has nothing to do with our family debt — she is drawn by blood and a house of death. Kill the lamp and crouch in the dark, hide under a roof, or tie thorny bamboo across her path.",
    },
    {
      id: "L4",
      beat: "A1-11",
      section: "lore",
      text: "Kampong Speu land paper, March 1911. Owner: Chea and his family, rice land east of the village. Suddenly rich, one year after the starving year.",
    },
    {
      id: "L5",
      beat: "A1-11",
      section: "lore",
      text: "Mother, at the village house. There is dark ink on her hands. She drew too. I forgot about her hands.",
    },
    {
      id: "SB-SHRINE-SQUARE",
      beat: "A1-11",
      section: "notes",
      text: "On a cloth nailed to the bamboo gate in the old forest, nine numbers in a square: 2 9 4, then 7 5 3, then 6 1 8. Every row makes fifteen. The knots are tied on our side of the gate.",
    },
    {
      id: "SB-SHRINE-PAGE",
      beat: "A1-11",
      section: "lore",
      text: "Uncle Sok’s page, from a tin at the old forest shrine. Long before 1910, another family sealed an unnamed girl in white inside those doors with her wrists bound in red cord, and set six straw ting mong facing inward to keep her in. Every candle went out when Sok asked for help—yet all nine stood burning for me, and every scarecrow turned its head to watch me.",
    },
    {
      id: "SB-C1",
      beat: "A1-11",
      section: "notes",
      text: "Her comb, kept in Yay Mey's camphor chest in the attic all these years. A name was cut into it. One letter is left.",
      khmer: "ច",
    },
    {
      id: "SB-C1b",
      beat: "A1-10",
      section: "notes",
      text: "From the dark brick well: Sok's brass clock pendulum came up tangled in long wet black hair. The stone edge beside the well is chipped and darkly stained.",
    },
    {
      id: "SB-C2",
      beat: "A2-06",
      section: "notes",
      text: "A photo on Sok's desk. Mother sits in front. Behind her, in the doorway, stands our servant girl. Sok circled her in red and wrote one letter — he must have known she never went back to her village.",
      khmer: "ច",
    },
    {
      id: "SB-C3",
      beat: "A2-06",
      section: "notes",
      text: "Mother's wardrobe. All her clothes still hang in a neat row — except the white silk dress. One empty wooden hanger.",
    },
    {
      id: "SB-C4",
      beat: "A2-06",
      section: "notes",
      text: "The comb, the doorway photo, Mother's empty hanger… The woman in white is not Mother. Someone else wore Mother's dress: the girl in the doorway, whose name starts with one letter.",
      khmer: "ច",
    },
    {
      id: "SB-C5",
      beat: "A1-04",
      section: "notes",
      text: "Tailor’s receipt from August 1920: Yay Mey paid in a rush to make Mother’s white silk dress smaller, 11 cm shorter, before dark. Why make Mother’s dress smaller — and who was it for?",
    },
    {
      id: "SB-C11",
      beat: "A1-10",
      section: "notes",
      text: "Folded in Yay Mey's diary, her burnt 1920 plea to the Neak Ta: she dressed our servant girl in Kanha's white silk and offered her at the shrine to save Mother. The spirit refused her, not family blood, and she ran back toward the house in the dark.",
      khmer: "ច",
    },
    {
      id: "SB-C6",
      beat: "A1-11",
      section: "notes",
      text: "Beside Uncle Sok’s coffin lay her wet white silk sash, wrapped around the funeral he wrote for her in 1920 and was never allowed to hold. Only the first half of her name survived: «ចាន់…» (Chan…). He kept Yay Mey’s box key with it.",
      khmer: "ចាន់…",
    },
    {
      id: "SB-C7",
      beat: "A1-11",
      section: "notes",
      text: "In the loom room, a wooden weaving shuttle with red cord pulled tight across the bottom of the attic stairs.",
    },
    {
      id: "SB-C8",
      beat: "A1-11",
      section: "notes",
      text: "Yay Mey's diary: at 01:12 the water went quiet, and she told everyone the girl went home. She told me too. Eleven years later she still whispered the name she never wrote down.",
      khmer: "ច",
    },
    {
      id: "SB-C9",
      beat: "A1-11",
      section: "notes",
      text: "In the attic: her old silver lotus hairpin pinned to the 1920 dress collar, with «…ធូ» (-thou) still stitched inside. With «ចាន់…» from Uncle Sok’s funeral slip, I have both halves of her name. She used to comb my hair.",
      khmer: "ចាន់… · …ធូ",
    },
    {
      id: "SB-C12",
      beat: "A3-06",
      section: "notes",
      text: "At the altar she snapped her head back and ran the second the Neak Ta stepped out of the dark. He is the spirit who rejected her in 1920 — and tonight he drove her away from me. Why would he save me?",
      khmer: "ច",
    },
    {
      id: "SB-C10",
      beat: "R00",
      section: "notes",
      text: "In the quiet before dawn, I laid Chanthou’s wet silk sash and hairpin beside the deep brick well, lit one incense stick, and spoke her true name. Across the well, she thanked me in a calm voice and faded peacefully into the morning mist.",
      khmer: "ចាន់ធូ",
      drawing: { id: "wellMemorial", height: 58 },
    },
    {
      id: "SB-04",
      beat: "A2-03",
      section: "notes",
      text: "1910. Great-grandfather Chea. A promise. Four lives. Five seals.",
      drawing: { id: "names", height: 50 },
    },
    {
      id: "SB-05",
      beat: "A2-05",
      section: "map",
      text: "The seventh night after his death.",
      nights: night("pp....."),
    },
    {
      id: "SB-A2-VUTHY",
      beat: "A2-05",
      section: "notes",
      text: "Four lives. Three are paid: Chea, Chhun, Mother. Only Vuthy and I are left in our generation. It wants Vuthy. Uncle Sok died trying to save his son. I will finish it for both of them.",
    },
    {
      id: "SB-A2-05",
      beat: "A2-05",
      section: "now",
      text: "Sok’s desk key: ‘where the family watches.’ The front of the hall altar, above the offering tray.",
    },
    {
      id: "SB-06",
      beat: "A2-07",
      section: "now",
      text: "Key in three pieces. The jars below.",
      drawing: { id: "jars", height: 54 },
    },
    {
      id: "SB-A2-06",
      beat: "A2-06",
      section: "notes",
      text: "She passed. Stay quiet, close the wardrobe, and turn off the lamp. Now, Sok’s desk key: the front of the hall altar, above the offering tray.",
    },
    {
      id: "SB-A2-07",
      beat: "A2-07",
      section: "notes",
      text: "The bronze token is in the iron chest under Sok’s floor boards. Its key is broken into three pieces: two in the water jars under the house, one in the rice barn. Burn the token at the coffin with the blessed matches before three. Do not turn around.",
    },
    {
      id: "SB-A3-01",
      beat: "A3-01",
      section: "now",
      text: "The thread snapped. The lamps are dying. Two key pieces are in the jars under the house, the third is in the rice barn, to the east.",
      drawing: { id: "jars", height: 54 },
    },
    {
      id: "L2",
      beat: "A3-03",
      section: "lore",
      text: "Pages hidden in a jar: ‘She follows the light. Wet bare feet in the mud. Wood scraping clay. Hide your light behind the posts. Wait for the dragging to pass.’",
    },
    {
      id: "SB-A3-04",
      beat: "A3-04",
      section: "now",
      text: "Three broken brass pieces. Go somewhere safe, then join them together in your bag.",
    },
    {
      id: "SB-A3-05",
      beat: "A3-04",
      section: "now",
      text: "The chest key is whole. Sok hid the iron chest under the loose boards in his room.",
    },
    {
      id: "SB-CHEST-MAP",
      beat: "A3-05",
      section: "notes",
      text: "A folded map in Sok’s chest. Five faint marks along a river. First, the token.",
    },
    {
      id: "SB-CHEST-SLIP",
      beat: "A3-05",
      section: "notes",
      text: "A small sealed note from the chest. Keep it closed until this is over.",
    },
    {
      id: "SB-07",
      beat: "A3-06",
      section: "now",
      text: "Before three. The burner. The blessed matches. Don’t turn around.",
      drawing: { id: "burner", height: 60 },
    },
    {
      id: "SB-R-NAME",
      beat: "R03",
      section: "notes",
      text: "I was wrong. It does not want Vuthy. It wants me. Uncle Sok scraped out the fourth name and wrote mine over it. Grandma knew, and said nothing. Vuthy only learned it tonight.",
    },
    {
      id: "SB-R-PLACE",
      beat: "R02",
      section: "notes",
      text: "In 1920 they put a servant girl in Mother's place. Now they have put me in someone else's. This family saves its own by giving away someone else's daughter.",
    },
    { id: "SB-08", beat: "R04", section: "map", text: "Four nights.", nights: night("ppi....") },
    // Spike S5 test content for the People page: names from the glossary.
    {
      id: "P-SORA",
      beat: "S5-test",
      section: "people",
      text: "Sora",
      khmer: "សូរ៉ា",
      drawing: { id: "emblem:sora", height: 42 },
    },
    {
      id: "P-YAYMEY",
      beat: "S5-test",
      section: "people",
      text: "Yay Mey",
      khmer: "យាយម៉ី",
      drawing: { id: "emblem:yaymey", height: 42 },
    },
    {
      id: "P-VUTHY",
      beat: "S5-test",
      section: "people",
      text: "Vuthy",
      khmer: "វុទ្ធី",
      drawing: { id: "emblem:vuthy", height: 42 },
    },
    {
      id: "P-SOK",
      beat: "S5-test",
      section: "people",
      text: "Uncle Sok",
      khmer: "សុខ",
      drawing: { id: "emblem:sok", height: 42 },
    },
  ],
  mapLabels: [
    { text: "House", khmer: "ផ្ទះរោងដឿង", x: 30, y: 74 },
    { text: "Under the house", khmer: "ក្រោមផ្ទះ", x: 22, y: 118 },
  ],
  // The barn jar’s pages, the land deed, the photograph, and Sok’s forest shrine page.
  loreCount: 4,
};
