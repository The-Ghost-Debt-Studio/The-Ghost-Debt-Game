import { VILLAGE_DIALOGUE, type VillageLine } from "./villageDialogue";
import { VILLAGE_ROAD } from "./forestBorder";

/** Roadside shop fronts (Babylon world XZ) used to detect when Sora looks at the lit shops. */
export const ROAD_SHOP_SITES: readonly (readonly [number, number])[] = [
  [-0.35, 58.61], // Shop 0: Noodle stall
  [-12.71, 58.1], // Shop 1: TV / coffee shop
  [12.65, 60.16], // Shop 2: Moto shop
  [-24.81, 58.4], // Shop 3: Grocery
  [25.43, 59.0], // Shop 4: Outpost
  [11.72, 45.42], // Shop 5: Barber shop
  [-11.69, 44.48], // Shop 6: Dentist
  [24.72, 45.37], // Shop 7: Salon / tailor
];

const MIN_TURN_RAD = 0.24;
const VIEW_COS_SHOP = 0.68;
const VIEW_COS_ROAD = 0.72;
const SHOP_SIGHT_RADIUS = 38;

/** Smallest unsigned angular distance between two yaw angles (radians). */
export function yawDelta(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * True once Sora has rotated the camera away from her initial spawn gaze and is actually
 * looking at the village road or one of its lit roadside shops.
 */
export function seesVillageRoadOrShop(
  pos: { x: number; z: number },
  yaw: number,
  pitch: number,
  startYaw: number,
): boolean {
  if (yawDelta(yaw, startYaw) < MIN_TURN_RAD) return false;
  if (Math.abs(pitch) > 0.95) return false;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);

  // Looking at any lit roadside shop within sight range
  for (const [sx, sz] of ROAD_SHOP_SITES) {
    const dx = sx - pos.x;
    const dz = sz - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-3 || dist > SHOP_SIGHT_RADIUS) continue;
    if ((dx * fx + dz * fz) / dist >= VIEW_COS_SHOP) return true;
  }

  // Looking out onto the village road strip itself (z = VILLAGE_ROAD.z, x in [-26, 26])
  for (const rx of [-22, -11, 0, 11, 22]) {
    const dx = rx - pos.x;
    const dz = VILLAGE_ROAD.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1e-3 || dist > 36) continue;
    if ((dx * fx + dz * fz) / dist >= VIEW_COS_ROAD) return true;
  }
  return false;
}

/** Natural conversational arrival lines (A1-03 through A1-05) with Khmer voice & bilingual subtitles. */
export const ARRIVAL: Record<"road" | "greeting" | "vuthy" | "duties", VillageLine[]> = {
  // TaxiRide already covers the driver's drop-off and departure; Sora arrives alone at the sealed road.
  road: [],
  greeting: [
    VILLAGE_DIALOGUE["E1-A1-03-1"],
    VILLAGE_DIALOGUE["E1-A1-03-1b"],
    VILLAGE_DIALOGUE["E1-A1-03-2"],
    VILLAGE_DIALOGUE["E1-A1-03-3"],
  ],
  vuthy: [
    VILLAGE_DIALOGUE["E1-A1-04-1"],
    VILLAGE_DIALOGUE["E1-A1-04-1b"],
    VILLAGE_DIALOGUE["E1-A1-04-2"],
    VILLAGE_DIALOGUE["E1-A1-04-3"],
  ],
  duties: [
    VILLAGE_DIALOGUE["E1-A1-05-1"],
    VILLAGE_DIALOGUE["E1-A1-05-2"],
    VILLAGE_DIALOGUE["E1-A1-05-3"],
    VILLAGE_DIALOGUE["E1-A1-05-4"],
  ],
};

/** Sora's reply before hanging up the hall telephone. */
export const ARRIVAL_CLOSING_REPLY: VillageLine = VILLAGE_DIALOGUE["E1-A1-06-1b"];

/** Vuthy's closing line on the hall telephone after explaining the betel offering for Grandma. */
export const ARRIVAL_CLOSING: VillageLine = VILLAGE_DIALOGUE["E1-A1-06-2"];

/** A2-01: insects die away, the gust snuffs the flames, then weight crosses the hall. */
export const ACT_TWO_OPENING = {
  quietSeconds: 4,
  snuffSeconds: 1.2,
  stepTimes: [6, 7.15, 8.35, 9.6, 10.9],
  endSeconds: 13,
};

/**
 * The funeral's flames must remain separate from static batches so they can go out: the
 * old pavilion's, and the candles' under the house (fu_flame_, Nov 22, 2026).
 */
export const TENT_FLAME_MESH =
  /^(lantern_flame_\d+|altar_candle_\d+_flame|altar_globe_\d+|coffin_lamp_flame|step_candle_\d+_flame|fu_flame_\d+)$/;

export const ARRIVAL_NOTE = [
  {
    title: "Sora — from Yay Mey",
    paper: "arrival",
    titleKm: "សំបុត្រផ្ដាំជូនចៅសូរ៉ា — ពីយាយម៉ី",
    text: "Sora, my child, I am sorry I could not wait up for you. I grew too dizzy and weak to stay awake through your uncle’s third night, so Vuthy took me to rest at our relatives’ house before the rain flooded the road completely. Please go up the front stairs into the hall and answer the wall phone — Vuthy will call to tell you everything I asked him to pass on. He will come back for you at dawn as soon as the water goes down.\n\nBe careful tonight. Everything in this house has felt wrong since the night Uncle Sok died — even the old hall wall clock stopped dead at 8:12. I left three blessed matches tied with red thread beside the upstairs family altar. Keep them close and save them only for when you truly need them most.\n\nBefore your night watch begins, set up the betel tray for the family elders the way your mother Kanha used to — her pencil drawing is still pinned right beside the altar. Keep your oil lamp lit, keep all four corner incense burners around the coffin burning so the dark stays back, and never let the white protective thread around the coffin break. Remember what I told you: if any voice calls your name in the dark, do not answer.",
    textKm:
      "សូរ៉ាចៅ យាយសុំទោសដែលអត់អាចនៅចាំទទួលចៅបាន។ ល្ងាចមិញយាយវិលមុខខ្សោយកម្លាំងខ្លាំងពេក នៅចាំយាមសពពូសុខពេញយប់អត់កើតទេ ទើបបងវុទ្ធីប្រញាប់នាំយាយទៅសម្រាកនៅផ្ទះសាច់ញាតិសិន មុនទឹកភ្លៀងលិចផ្លូវអស់។ ពេលចៅមកដល់ ឡើងជណ្ដើរមុខទៅសាលជាន់លើ ហើយចាំលើកទូរស័ព្ទលើជញ្ជាំងផងណាចៅ — បងវុទ្ធីនឹងទូរស័ព្ទមកប្រាប់រឿងទាំងអស់ដែលយាយផ្ដាំ។ ព្រឹកឡើងទឹកស្រក គេនឹងប្រញាប់មករកចៅវិញភ្លាម។\n\nចៅប្រយ័ត្នខ្លួនផង ផ្ទះយើងតាំងពីយប់ពូសុខស្លាប់មកចម្លែកខ្លាំងណាស់ សូម្បីតែនាឡិកាប៉ោលចាស់នៅសាល ក៏គាំងឈប់ត្រឹមម៉ោង ៨:១២ ដែរ។ យាយបានយកឈើគូសបីដើមដែលសូត្រប្រោះរួច មកចងអំបោះក្រហមទុកក្បែរអាសនៈដូនតាជាន់លើ។ យកវាទុកជាប់ខ្លួនណាចៅ កុំខ្ជះខ្ជាយប្រើផ្តេសផ្តាស ទុកប្រើតែពេលអាសន្នចាំបាច់បំផុតបានហើយ។\n\nមុនចុះមកចាំយាមក្ដារមឈូស ចៅជួយរៀបពានម្លូស្លាថ្វាយដូនតានៅអាសនៈជាន់លើ ឱ្យដូចកញ្ញា ម៉ាក់របស់ចៅធ្លាប់រៀបកាលមុនផង — ក្រដាសគំនូរដែលម៉ាក់ចៅគូរទុក នៅបិទលើជញ្ជាំងក្បែរនោះស្រាប់។ ពេញមួយយប់នេះ ត្រូវរក្សាភ្លើងចង្កៀងកុំឱ្យរលត់ ឧស្សាហ៍មើលធូបទាំងបួនជ្រុងក្ដារមឈូសឱ្យឆេះជាប់ជានិច្ច ហើយមើលអំបោះសីមាពណ៌សដែលចងព័ទ្ធជុំវិញក្ដារមឈូស កុំឱ្យដាច់ឱ្យសោះ។ ហើយចាំពាក្យយាយផ្ដាំផង៖ ទោះឮសំឡេងអ្នកណាមកហៅឈ្មោះចៅក្នុងទីងងឹត ក៏ហាមឆ្លើយដាច់ខាត។",
  },
] as const;
