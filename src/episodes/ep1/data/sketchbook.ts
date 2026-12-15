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
      text: "20:12 · Phnom Penh studio. Ink spread across the illustration without my touching it. The candle went out and the clock stopped. Then the telephone rang.",
    },
    {
      id: "SB-02",
      beat: "A1-05",
      section: "now",
      text: "Vuthy called from our relatives’ house—Yay Mey is too worn out to speak, so he passed on her instructions. I’m alone until he returns at dawn. Keep the lamp burning, the incense alight, and the thread whole.",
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
      section: "lore",
      text: "Monks’ ritual note (left on the funeral monks’ table): Neak Ta shrine — well water, 3 sticks; Ancestral stupas — white cotton thread from the kitchen, 3 sticks; Ruined hearth — golden marigolds from the front yard, 1 stick only (never 3, never 2).",
    },
    {
      id: "SB-A2-01",
      beat: "A2-01",
      section: "now",
      text: "The lamps went out. Footsteps upstairs. Sok's door is open.",
    },
    {
      id: "L4",
      beat: "A1-11",
      section: "lore",
      text: "Résidence de Kampong Speu, March 1911. Certificate of ownership: Chea and his descendants, rice land east of the village. A fortune, a year after the famine.",
    },
    {
      id: "L5",
      beat: "A1-11",
      section: "lore",
      text: "Mother, at the village house. Her hands are stained with ink. She drew too. I had forgotten her hands.",
    },
    {
      id: "SB-C1",
      beat: "A1-11",
      section: "notes",
      text: "A woman's comb, lying in wet hair beside the village well. A name was cut into it. One letter is left.",
      khmer: "ច",
    },
    {
      id: "SB-C2",
      beat: "A2-06",
      section: "notes",
      text: "A photograph on Sok's desk. Mother sits in front. Behind her, in the doorway, our servant girl. Nobody told her to come closer. Sok has circled her and written one letter.",
      khmer: "ច",
    },
    {
      id: "SB-C3",
      beat: "A2-06",
      section: "notes",
      text: "Mother's wardrobe. Everything of hers still hangs there, except the white dress.",
    },
    {
      id: "SB-C4",
      beat: "A2-06",
      section: "notes",
      text: "The comb by the village well. The girl circled in the doorway. Mother's missing white dress. The spirit in the house isn't Mother—she was our servant girl, wearing Kanha's white silk. Her name starts with one letter… I still don't know the rest of it.",
      khmer: "ច",
    },
    {
      id: "SB-C5",
      beat: "A1-04",
      section: "notes",
      text: "Tailor's slip from 1920: Mother's white silk dress was cut down for a smaller girl. The name is scratched out past one letter.",
      khmer: "ច",
    },
    {
      id: "SB-C6",
      beat: "A1-11",
      section: "notes",
      text: "Behind the altar, the wash bucket went still only after I put out my lamp. Knotted inside her damp white silk sash was a tiny brass key.",
      khmer: "ច",
    },
    {
      id: "SB-C7",
      beat: "A1-11",
      section: "notes",
      text: "In the loom room, a teak shuttle wound with white silk pulled taut toward the attic stairs.",
    },
    {
      id: "SB-C8",
      beat: "A1-11",
      section: "notes",
      text: "Yay Mey's 1920 ledger: one August entry blotted down to a single letter. In the margin—the attic dress form, and 01:12 when the well went quiet.",
      khmer: "ច",
    },
    {
      id: "SB-C9",
      beat: "A1-11",
      section: "notes",
      text: "On the attic dress form: a 1920 tag and a silver lotus hairpin. A charcoal note on the trunk says one stick of incense beside the water, with what is hers.",
      khmer: "ច",
    },
    {
      id: "SB-C10",
      beat: "A1-11",
      section: "notes",
      text: "Beside the brick well, I laid her sash and keepsakes on a banana leaf with a single stick of incense. The dark water stilled.",
      khmer: "ច",
      drawing: { id: "wellMemorial", height: 58 },
    },
    {
      id: "SB-04",
      beat: "A2-03",
      section: "notes",
      text: "1910. Great-grandfather Chea. A bargain. Four lives. Five seals.",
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
      id: "SB-A2-05",
      beat: "A2-05",
      section: "now",
      text: "Sok’s desk key: ‘where the ancestors keep watch.’ The front of the hall altar, above the offering tray.",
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
      text: "It passed. Quiet, a closed wardrobe, and the lamp put out. Now, Sok’s desk key: the front of the hall altar, above the offering tray.",
    },
    {
      id: "SB-A2-07",
      beat: "A2-07",
      section: "notes",
      text: "The bronze token is in the iron chest beneath Sok’s floor planks. Its key is broken into three pieces: two in the water jars below the house, one in the rice barn. Burn the token at the coffin with the blessed matches before three. Do not turn around.",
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
      text: "Pages hidden in a jar: ‘He follows the wick. A foot in the mud. Wood scraping clay. Leave the light behind the posts. Wait for the dragging to pass.’",
    },
    {
      id: "SB-A3-04",
      beat: "A3-04",
      section: "now",
      text: "Three broken brass pieces. Get clear of the house, then fit them together in the satchel.",
    },
    {
      id: "SB-A3-05",
      beat: "A3-04",
      section: "now",
      text: "The chest key is whole. Sok hid the iron chest behind the loose planks in his room.",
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
      text: "A small sealed slip from the chest. Leave it folded until this is over.",
    },
    {
      id: "SB-07",
      beat: "A3-06",
      section: "now",
      text: "Before three. The burner. The blessed matches. Don’t turn around.",
      drawing: { id: "burner", height: 60 },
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
  // The barn jar’s pages, the land deed and the photograph: what there is to find.
  loreCount: 3,
};
