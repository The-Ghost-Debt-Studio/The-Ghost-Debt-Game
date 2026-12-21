/**
 * Development only: places to start Act I for testing, chosen by the URL
 * (`?start=act1&at=hall`). Game coordinates (Blender x, y → -x, -y), on the house's floor
 * (2.5 m); `yaw` faces Sora the way given.
 */
export const DEV_SPOTS: Readonly<
  Record<string, { feet: [number, number, number]; yaw: number; pitch?: number }>
> = {
  /** The front doors, looking into the hall. */
  front: { feet: [0, 2.5, -11.0], yaw: Math.PI },
  /** The hall, facing the altar and its two narrow doors. */
  hall: { feet: [0, 2.5, -13.0], yaw: Math.PI },
  /** The washing room behind the altar, facing its cord of cloths. */
  washing: { feet: [-1.4, 2.5, -18.6], yaw: 2.39 },
  /** Yay Mey's room, facing the Krasue's west window. */
  yaymey: { feet: [4.4, 2.5, -13.0], yaw: Math.PI / 2 },
  /** Yay Mey's room wide view facing the dowry cabinet, shrine shelf, tea table & silk basket. */
  yaymeyView: { feet: [3.65, 2.5, -14.7], yaw: 0.95, pitch: 0.14 },
  /** The loom room, facing the silk on its pole. */
  loom: { feet: [4.6, 2.5, -18.9], yaw: 0.62 },
  /** The loom room facing directly up the attic stairwell and steps. */
  atticStair: { feet: [3.95, 2.5, -18.8], yaw: 2.86, pitch: 0.08 },
  /** The long corridor, looking north past Sok's study to the nailed back door. */
  corridor: { feet: [0, 2.5, -24.0], yaw: Math.PI },
  /** Sok's study, facing the photograph over his cabinet. */
  study: { feet: [4.2, 2.5, -25.6], yaw: 0.47 },
  /** South compound gate, directly facing the chained 3-dial brass padlock. */
  gate: { feet: [0, 0, 41.3], yaw: Math.PI },
  /** Roadside laterite street facing the Noodle, Barber, and Moto shops. */
  shops: { feet: [0, 0.1, 52.0], yaw: 0 },
  /** Detailed brick village well inside the south gate. */
  well: { feet: [-7.9, 0, 33.4], yaw: -Math.PI / 2 },
  /** Track overlook facing west across the flooded rice paddies (Krasue flight path). */
  paddies: { feet: [4.0, 0, 30.0], yaw: 1.2 },
  /** Upstairs parlour directly facing the stopped 20:12 wall pendulum clock. */
  clock: { feet: [-4.55, 2.5, -13.5], yaw: Math.PI / 2 },
  /** The farm's north-west corner, at the gap in the fence where the old forest's trail goes in. */
  forestGap: { feet: [-40.2, 0.1, -52.6], yaw: -1.62 },
  /** On its trail, facing the bamboo gate from the farm's side. */
  shrineGate: { feet: [-53.4, 0.1, -52.05], yaw: -1.5 },
  /** Halfway along the old forest's trail. */
  forestTrail: { feet: [-71, 0.3, -61], yaw: -1.5 },
  /** The old forest's clearing, facing the abandoned shrine. */
  oldShrine: { feet: [-83.2, 0.75, -80.4], yaw: -2.8 },
  /** North garden ancestral stupas facing the grounded stone offering station. */
  stupas: { feet: [23.3, 0, -45.1], yaw: 2.37, pitch: 0.28 },
  /** Servants' hut interior facing the draped krama towel and timber tableware shelf. */
  servants: { feet: [38.3, 1.2, -37.1], yaw: 1.53, pitch: 0.15 },
  /** South of the kitchen stilt house looking under its timber bracing and stored farm tools. */
  underKitchen: { feet: [24.0, 0, -12.6], yaw: Math.PI, pitch: 0.06 },
  /** Kitchen house interior facing the ash hearth, granite stones, stove, Caltex tin & drying rack. */
  kitchen: { feet: [23.7, 2.5, -18.6], yaw: 2.33, pitch: 0.18 },
  /** Kitchen house interior looking down at the butcher stump, cleaver, granite mortar & rolled mat. */
  kitchenChop: { feet: [24.0, 2.5, -17.9], yaw: 0.84, pitch: 0.62 },
  /** Neak Ta wayside ward altar facing the mossy stone pedestal & brass censer. */
  neakta: { feet: [1.3, 0, 33.7], yaw: 0.78, pitch: 0.34 },
  /** Ruined house hearth ward altar facing the mossy stone pedestal & brass censer. */
  ruin: { feet: [5.4, 0, -44.4], yaw: 2.38, pitch: 0.34 },
  /** Servants' hut exterior looking under its stilt bracing and stored baskets/crate. */
  underServants: { feet: [38.2, 0, -42.1], yaw: 0.12, pitch: 0.08 },
  /** Rice barn exterior looking under its stilt bracing, rainwater jars, barrel & baskets. */
  underBarn: { feet: [-25.2, 0, -28.4], yaw: 0.14, pitch: 0.08 },
  /** Wide view of the 1999–2000s Cambodian concrete-pier & wrought-iron compound gate. */
  gateWide: { feet: [0, 0, 44.6], yaw: Math.PI, pitch: -0.05 },
  /** Shop 3 (Grocery) interior facing the organized produce rack, side shelf & Coca-Cola sign. */
  groceryShop: { feet: [-25.35, 0.62, 59.15], yaw: -1.35, pitch: 0.42 },
  /** Shop 6 (Teeth shop) interior corner beside the glass counter & Colgate/Panadol sign. */
  dentistShop: { feet: [-10.35, 0.6, 44.25], yaw: -2.18, pitch: 0.34 },
  /** Shop 0 (Noodle shop) veranda dining table facing the calendar, soup bowl & real noodle packs. */
  noodleTable: { feet: [-1.55, 0.84, 56.65], yaw: -0.45, pitch: 0.58 },
  /** Shop 0 (Noodle shop) veranda noodle cart display case with real Indomie & Hảo Hảo packs. */
  noodleCart: { feet: [-0.25, 0.84, 56.2], yaw: -0.15, pitch: 0.1 },
  /** Shop 2 (Motor shop) interior facing the weathered PBR air compressor, oil crate & Castrol sign. */
  motoShop: { feet: [11.65, 0.58, 59.85], yaw: -1.32, pitch: 0.44 },
  /** Kitchen house interior facing the split firewood stack, enamel pot, pantry crate & hanging krama. */
  kitchenWood: { feet: [24.2, 2.5, -19.2], yaw: Math.PI, pitch: 0.38 },
  /** West gallery outside the teal window where the removed malformed broom lay. */
  westGallery: { feet: [6.45, 2.5, -19.8], yaw: Math.PI, pitch: 0.42 },
  /** Yay Mey's room clear view of the tea table floor, dowry cabinet & closed basket. */
  yaymeyFloor: { feet: [4.75, 2.5, -14.75], yaw: 0.28, pitch: 0.46 },
  /** Kanha's room directly facing her bed (verifying broken doll removal). */
  kanhaBed: { feet: [-5.3, 2.5, -24.9], yaw: -Math.PI / 2, pitch: 0.44 },
  /** Shop 3 (Grocery) counter close-up facing the antique brass pan balance scale. */
  groceryScale: { feet: [-23.45, 0.5, 58.9], yaw: 0.51, pitch: 0.4 },
  /** Shop 5 (Barber) counter close-up facing the forged-steel barber shears. */
  barberScissors: { feet: [12.15, 0.46, 43.05], yaw: -3.08, pitch: 0.67 },
  /** Shop 5 (Barber) counter facing the second barber shears and folded cotton towel stack. */
  barberTowels: { feet: [10.85, 0.46, 43.15], yaw: -3.03, pitch: 0.6 },
  /** Shop 7 (Salon) counter facing the forged-steel shears and U-folded terry towel stack. */
  salonCounter: { feet: [24.48, 0.51, 43.05], yaw: -3.11, pitch: 0.61 },
  /** Shop 7 (Salon/Tailor) facing the cast-iron treadle sewing machine and heavy tailor shears. */
  salonSewing: { feet: [25.35, 0.51, 43.35], yaw: 1.01, pitch: 0.58 },
  /** Shop 7 (Salon) corner verifying mannequin removal. */
  salonCorner: { feet: [24.8, 0.51, 43.5], yaw: -0.87, pitch: 0.32 },
  /** Kitchen house interior tilted upward to inspect the exposed timber roof trusses and palm thatch. */
  kitchenRoof: { feet: [22.2, 2.5, -17.5], yaw: 2.32, pitch: -0.37 },
  /** Kitchen house interior facing the pantry crate lid, tableware, noodle cartons and floorboards. */
  kitchenCrate: { feet: [23.9, 2.5, -20.6], yaw: -2.79, pitch: 0.68 },
  /** Kitchen house interior facing the prep table, soap, stool and chopping area. */
  kitchenTable: { feet: [23.6, 2.5, -17.9], yaw: 0.48, pitch: 0.56 },
  /** Rooftop/attic room looking upward through the sloped south roof rafters where the Krasue glides. */
  atticRoof: { feet: [1.2, 5.27, -17.5], yaw: 0.0, pitch: -0.56 },
  /** Rooftop/attic room looking across the trunk, crate, canvas and poles. */
  atticFloor: { feet: [0.3, 5.27, -18.5], yaw: -Math.PI / 2, pitch: 0.34 },
  /** Under-house funeral area facing the woven kantel mats, offering table, and coffin. */
  funeral: { feet: [-1.14, 0, -11.9], yaw: Math.PI, pitch: 0.2 },
  /** Wall-mounted compact oil lamp on its cast-iron bracket (back bedroom / study wall). */
  sokLamp: { feet: [3.15, 2.5, -28.65], yaw: 0.46, pitch: -0.14 },
};
