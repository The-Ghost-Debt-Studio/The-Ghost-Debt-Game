/**
 * What Sora reads along the road and inside the ruined wayside temple (Preah Vihear Chas,
 * Scene 1). Each is an `interact_<id>` node in ep2_area_road (`ep2_area_road.py` & `ep2_old_temple.py`).
 */
export const ROAD_NOTES = {
  road_sign: {
    title: "A signboard at the roadside",
    text: [
      "Tin, painted blue once, nailed to a weathered timber post: វត្តព្រៃស្រែ · Wat Prey Sre · 1 km, and an arrow up the road.",
      "Past it the old laterite gateway arch has collapsed across the whole road and taken a power pole with it. Rusted oil drums and warning planks seal the way. On foot, there is a path behind the old temple.",
    ],
  },
  spirit_house: {
    title: "The roadside spirit house",
    text: [
      "A little wooden house on a post, its paint peeled to the grain. Someone has been here tonight: a fresh banana, a can of Coca-Cola opened and left for the guardian of this stretch of road, three sticks of incense burnt down to the red.",
      "Whoever keeps this road still asks permission to pass.",
    ],
  },
  shop_ledger: {
    title: "The caretaker’s temple register",
    text: [
      "A damp offering register left open on a blackened wooden lectern beneath the peeling murals. Offerings, lamp-oil tallies, and Pchum Ben merit names fill its pages in an unsteady old hand.",
      "The final entry: ‘Sok, the doctor, Chea’s grandson. Came at dusk asking again for the key to the pagoda’s back gate. Again I refused. Whoever enters by the rear wall wakes what sleeps beneath the stupas. The key stays with the altar.’",
    ],
  },
  shop_calendar: {
    title: "A weathered Pchum Ben calendar",
    text: [
      "A Khmer lunar calendar pinned to the blackened lacquer column, still open to the month of Phatrabot. Fifteen days are circled in red ballpoint, the nights the gates between the living and the dead stand open. The last circle is tonight.",
    ],
  },
  family_photo: {
    title: "A faded consecration photograph",
    text: [
      "A photograph in a tarnished gilt frame leaning beside the ancient Buddha altar: a young novice standing rigid in his saffron robe before the old hall of Wat Prey Sre, long before the fig roots split its roof.",
      "On the back, in faded pencil: ‘Wat Prey Sre, the year the rear wall was closed. Keep the back gate locked after dark.’",
    ],
  },
} as const satisfies Record<string, { title: string; text: readonly string[]; button?: string }>;

export type RoadNoteId = keyof typeof ROAD_NOTES;
