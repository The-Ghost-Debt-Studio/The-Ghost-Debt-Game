import { inHall } from "./funeral";

/** Clear south aisle: CP4 always restores in the hall facing the altar. */
export const CP4_FEET = inHall(0, 0, -2);
export const CP4_YAW = Math.PI;

/** Episode 1 script, required journal page B (A2-07) in clear English & Khmer. */
export const JOURNAL_B = [
  {
    title: "The First Seal",
    paper: "journal_desk",
    art: "chest",
    titleKm: "ត្រាទីមួយ",
    text: "The first seal is the bronze token Grandfather Chea brought back from the forest shrine. I locked it inside the iron chest hidden under the loose floor boards of this study.",
    textKm:
      "ត្រាទីមួយគឺត្រាសំរឹទ្ធដែលជីតាជាយកមកពីខ្ទមអ្នកតាក្នុងព្រៃ។ ពូបានចាក់សោទុកវានៅក្នុងហិបដែក ដែលលាក់ក្រោមក្ដារជាន់រលុងក្នុងបន្ទប់សិក្សានេះ។",
  },
  {
    title: "The Key & The Burning Ritual",
    paper: "journal_desk",
    art: "jars",
    titleKm: "កូនសោហិប និងពិធីដុតបំបែកត្រា",
    text: "I broke the chest key into three pieces and hid them inside our family’s water jars — two under the house and one out in the rice barn — where only family would think to look.\n\nUnlock the iron chest, take the bronze token, and burn it in the bronze bowl on the table in front of my coffin. Use the blessed matches from our upstairs altar. Do it before 3:00 AM.\n\nKeep looking at the fire while it burns. No matter what steps behind your back, never turn around.",
    textKm:
      "ពូបានបំបែកកូនសោហិបជាបីបំណែក រួចលាក់ទុកក្នុងពាងទឹករបស់គ្រួសារ — ពីរពាងនៅក្រោមផ្ទះ និងមួយពាងទៀតនៅក្នុងជង្រុកស្រូវ — ជាកន្លែងដែលមានតែមនុស្សក្នុងផ្ទះទើបដឹង។\n\nបើកហិបដែក យកត្រាសំរឹទ្ធនោះទៅដុតក្នុងចានលង្ហិនលើតុសែនមុខក្ដារមឈូសរបស់ពូ ដោយប្រើឈើគូសប្រសិទ្ធីពីអាសនៈជាន់លើ។ ត្រូវធ្វើឱ្យហើយមុនម៉ោង ៣ ទៀបភ្លឺ។\n\nត្រូវសម្លឹងមើលភ្លើងជានិច្ចពេលវាកំពុងឆេះ។ ទោះមានអ្វីដើរមកឈរក្រោយខ្នងក្មួយ ក៏ហាមងាកក្រោយដាច់ខាត។",
  },
  {
    title: "Next: The Village Pagoda",
    paper: "journal_torn",
    titleKm: "បន្ទាប់មក៖ វត្តភូមិ",
    text: "Inside the iron chest you will also find my river map and a folded list of names. When the first seal breaks at dawn, follow the river map to the Village Pagoda — the second seal is there.\n\nI tried to burn the token myself, and the fire would not take. One more thing you must know: the token will burn only for one of us —\n\n[The rest of the page is torn away.]",
    textKm:
      "នៅក្នុងហិបដែកនោះ ក៏មានផែនទីដងទន្លេ និងក្រដាសបត់បញ្ជីឈ្មោះផងដែរ។ ពេលត្រាទីមួយបែកនៅពេលព្រលឹម យកផែនទីទៅតាមរកត្រាទីពីរនៅ «វត្តភូមិ»។\n\nពូបានសាកដុតត្រានេះដោយខ្លួនឯងដែរ តែភ្លើងមិនព្រមឆេះទេ។ មានរឿងមួយទៀតដែលត្រូវដឹង៖ ត្រានេះនឹងឆេះសម្រាប់តែម្នាក់ប៉ុណ្ណោះ ក្នុងចំណោមយើង —\n\n[ផ្នែកដែលនៅសល់ត្រូវគេហែកចោល។]",
  },
] as const;

/** Remaining practical lamps; the pavilion lamps were already snuffed in A2-01. */
export const FAILING_LAMPS = [
  { light: "veranda", mesh: /^(veranda_lantern_flame|veranda_lamp_flame)(\.|$)/ },
  { light: "hall", mesh: /^hall_altar_lamp_flame(\.|$)/ },
  { light: "kitchen", mesh: /^kitchen_lamp_flame(\.|$)/ },
] as const;
