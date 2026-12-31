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
    text: "The first seal is the old Bronze Token that Great-grandfather Chea brought back from the deep-forest shrine in 1910. I carried it home wrapped in cloth so no one would touch it by mistake, then locked it inside an iron chest hidden beneath the loose floor boards right here in this room.",
    textKm:
      "ត្រាទីមួយ គឺបន្ទះសំរឹទ្ធចាស់ដែលតាទួត «ជា» យកមកពីខ្ទមអ្នកតាក្នុងព្រៃជ្រៅកាលពីឆ្នាំ ១៩១០។ ពូបានខ្ចប់ក្រណាត់យកវាមកផ្ទះដើម្បីកុំឱ្យអ្នកណាប៉ះដោយចៃដន្យ រួចដាក់ចាក់សោទុកក្នុងហិបដែក ដែលពូលាក់នៅក្រោមក្ដារកម្រាលរលុងក្នុងបន្ទប់នេះផ្ទាល់។",
  },
  {
    title: "The Broken Key & Burning the Seal",
    paper: "journal_desk",
    art: "jars",
    titleKm: "កូនសោបីបំណែក និងរបៀបដុតបំបែកត្រា",
    text: "Afraid the wrong hands would open the chest, I snapped its brass key into three pieces and hid them inside our family’s big water jars — two under the stilt house, and the third out in the rice barn — where only family would ever think to search.\n\nFind all three pieces, join them back together, and unlock the iron chest. Take out the Bronze Token and burn it in the bronze burner on the offering table in front of my coffin, using the blessed matches from the upstairs altar. You must finish before 3:00 AM.\n\nKeep your eyes fixed straight on the fire the whole time it burns. No matter what steps behind your back, no matter what breathes on your neck, never turn around.",
    textKm:
      "ដោយខ្លាចមានអ្នកក្រៅមកលួចបើក ពូបានបំបែកកូនសោលង្ហិនរបស់ហិបជា ៣ បំណែក រួចលាក់ទុកក្នុងពាងទឹកធំៗរបស់ផ្ទះយើង — ២ បំណែកនៅក្នុងពាងក្រោមផ្ទះ និង ១ បំណែកទៀតនៅក្នុងពាងក្នុងជង្រុកស្រូវខាងកើត — ជាកន្លែងដែលមានតែមនុស្សក្នុងផ្ទះទើបនឹកឃើញទៅរក។\n\nពេលរកបានគ្រប់ ៣ បំណែកហើយ ផ្គុំវាជាកូនសោវិញ រួចបើកហិបដែកយកបន្ទះសំរឹទ្ធចេញមក។ យកវាទៅដុតក្នុងជើងធូបលង្ហិនលើតុសែនមុខក្ដារមឈូសរបស់ពូ ដោយប្រើឈើគូសសូត្រប្រោះពីអាសនៈជាន់លើ។ ត្រូវដុតឱ្យហើយមុនម៉ោង ៣ ទៀបភ្លឺណាក្មួយ។\n\nពេលភ្លើងកំពុងឆេះ ត្រូវសម្លឹងមើលភ្លើងឱ្យជាប់ជានិច្ច។ ទោះឮសំឡេងជើងដើរមកឈរក្រោយខ្នង ឬមានខ្យល់ត្រជាក់ដង្ហើមប៉ះកញ្ចឹងក ក៏ហាមងាកក្រោយមើលជាដាច់ខាត។",
  },
  {
    title: "Next: The Village Pagoda",
    paper: "journal_torn",
    titleKm: "កន្លែងបន្ទាប់៖ វត្តភូមិ",
    text: "Inside the iron chest I also left my folded river map and a wax-sealed note with a list of names. Leave the note sealed until the first seal breaks. At dawn, follow the river map to the Village Pagoda — the second seal is waiting there.\n\nI tried to burn the Bronze Token myself, over and over, and the fire refused to catch. There is one last secret you have to know: the token will burn only for one of us —\n\n[The rest of the page is torn away.]",
    textKm:
      "នៅក្នុងហិបដែកនោះ ពូក៏បានទុកផែនទីដងទន្លេ និងក្រដាសបត់បិទត្រាក្រមួនដែលមានបញ្ជីឈ្មោះផងដែរ។ ទុកក្រដាសបិទត្រានោះសិន កុំទាន់បើករហូតដល់ត្រាទីមួយបែក។ ព្រឹកឡើង យកផែនទីដើរតាមដងទន្លេទៅ «វត្តភូមិ» — ត្រាទីពីរនៅចាំនៅទីនោះ។\n\nអាទិត្យមុន ពូបានព្យាយាមដុតបន្ទះសំរឹទ្ធនេះដោយដៃខ្លួនឯងដែរ ដុតម្ដងហើយម្ដងទៀត តែភ្លើងមិនព្រមឆេះសោះ។ នៅមានការពិតមួយទៀតដែលត្រូវដឹង៖ បន្ទះសំរឹទ្ធនេះនឹងព្រមឆេះសម្រាប់តែមនុស្សម្នាក់គត់ក្នុងចំណោមយើង —\n\n[ផ្នែកខាងក្រោមនៃទំព័រត្រូវគេហែកដាច់បាត់ហើយ…]",
  },
] as const;

/** Remaining practical lamps; the pavilion lamps were already snuffed in A2-01. */
export const FAILING_LAMPS = [
  { light: "veranda", mesh: /^(veranda_lantern_flame|veranda_lamp_flame)(\.|$)/ },
  { light: "hall", mesh: /^hall_altar_lamp_flame(\.|$)/ },
  { light: "kitchen", mesh: /^kitchen_lamp_flame(\.|$)/ },
] as const;
