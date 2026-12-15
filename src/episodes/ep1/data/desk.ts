import { inHall } from "./funeral";

/** Clear south aisle: CP4 always restores in the hall facing the altar. */
export const CP4_FEET = inHall(0, 0, -2);
export const CP4_YAW = Math.PI;

/** Episode 1 script, required journal page B (A2-07) in clear English & Khmer. */
export const JOURNAL_B = [
  {
    title: "The First Seal",
    titleKm: "ត្រាទីមួយ",
    text: "The first seal is the bronze seal token Grandfather Chea carried from the forest shrine. I locked it inside the iron chest hidden beneath the loose floorboards of this study.",
    textKm:
      "ត្រាទីមួយគឺត្រាសំរឹទ្ធដែលជីតាជាយកមកពីខ្ទមអ្នកតាក្នុងព្រៃ។ ពូបានចាក់សោទុកវានៅក្នុងហិបដែក ដែលលាក់ក្រោមក្ដារជាន់រលុងក្នុងបន្ទប់សិក្សានេះ។",
  },
  {
    title: "The Key & The Burning Ritual",
    titleKm: "កូនសោហិប និងពិធីដុតបំបែកត្រា",
    text: "I split the chest key into three pieces and hid them inside our family’s water jars — two beneath the house and one out in the rice barn — where only family would think to look.\n\nUnlock the iron chest, take the bronze token, and burn it in the bronze dish on the offering table in front of my coffin using the matches blessed at our upstairs altar. Do it before 3:00 AM.\n\nKeep facing the fire while it burns. Whatever steps up behind your back, never turn around.",
    textKm:
      "ពូបានបំបែកកូនសោហិបជាបីបំណែក រួចលាក់ទុកក្នុងពាងទឹករបស់គ្រួសារ — ពីរពាងនៅក្រោមផ្ទះ និងមួយពាងទៀតនៅក្នុងជង្រុកស្រូវ — ជាកន្លែងដែលមានតែមនុស្សក្នុងផ្ទះទើបដឹង។\n\nបើកហិបដែក យកត្រាសំរឹទ្ធនោះទៅដុតក្នុងចានលង្ហិនលើតុសែនមុខក្ដារមឈូសរបស់ពូ ដោយប្រើឈើគូសប្រសិទ្ធីពីអាសនៈជាន់លើ។ ត្រូវធ្វើឱ្យហើយមុនម៉ោង ៣ ទៀបភ្លឺ។\n\nត្រូវសម្លឹងមើលភ្លើងជានិច្ចពេលវាកំពុងឆេះ។ ទោះមានអ្វីដើរមកឈរក្រោយខ្នងក្មួយ ក៏ហាមងាកក្រោយដាច់ខាត។",
  },
  {
    title: "Next: The Village Pagoda",
    titleKm: "បន្ទាប់មក៖ វត្តភូមិ",
    text: "Inside the iron chest you will also find my river map and the folded name slip. Once the first seal breaks at dawn, follow the river map to the Village Pagoda — the second seal waits there.\n\nI am sorry this burden falls on you, Sora. Please finish what I could not.",
    textKm:
      "នៅក្នុងហិបដែកនោះ ក៏មានផែនទីដងទន្លេ និងក្រដាសបត់បញ្ជីឈ្មោះផងដែរ។ ពេលត្រាទីមួយបែកនៅពេលព្រលឹម យកផែនទីទៅតាមរកត្រាទីពីរនៅ «វត្តភូមិ»។\n\nពូសុំទោសដែលបន្ទុកនេះធ្លាក់លើក្មួយណាសូរ៉ា។ សូមជួយបញ្ចប់រឿងដែលពូធ្វើមិនទាន់ចប់ផង។",
  },
] as const;

/** Remaining practical lamps; the pavilion lamps were already snuffed in A2-01. */
export const FAILING_LAMPS = [
  { light: "veranda", mesh: /^(veranda_lantern_flame|veranda_lamp_flame)(\.|$)/ },
  { light: "hall", mesh: /^hall_altar_lamp_flame(\.|$)/ },
  { light: "kitchen", mesh: /^kitchen_lamp_flame(\.|$)/ },
] as const;
