/**
 * What Sora reads along the road and in Ta Saing's shophouse (Scene 1). Each is an
 * `interact_<id>` node in ep2_area_road (tools/areas/ep2_area_road.py).
 */
export const ROAD_NOTES = {
  road_sign: {
    title: "A signboard at the roadside",
    text: [
      "Tin, painted blue once, nailed to a sugar-palm post: វត្តព្រៃស្រែ · Wat Prey Sre · 1 km, and an arrow up the road.",
      "Past it a tamarind has come down across the whole road, roots and all, and taken a power pole with it. The wires lie in the puddles. No car will get through. On foot, there is a path somewhere.",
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
    title: "Ta Saing’s credit ledger",
    text: [
      "A school exercise book, its cover gone soft with damp. Names down the left, what they owed down the right, in a careful old hand: kerosene by the litre, Angkor beer, Ajinomoto, batteries, rice by the kilo. Most lines are crossed through, paid.",
      "The last page: ‘Sok, the doctor, Chea’s grandson. 2 L kerosene, matches. Asked again for the key to the pagoda’s back gate. Again I said no. The key stays with the ancestors.’ The line is not crossed through.",
    ],
  },
  shop_calendar: {
    title: "A shop calendar",
    text: [
      "A Khmer calendar from a noodle company, still on the month of Pchum Ben. Fifteen days are circled in red ballpoint, the days the gates between the living and the dead stand open. The last circle is tonight.",
    ],
  },
  family_photo: {
    title: "A photograph upstairs",
    text: [
      "A photograph in a carved frame by the altar: a novice monk, no more than fifteen, standing very straight in his saffron robe before the old sala of Wat Prey Sre. Ta Saing, before he left the robes to marry.",
      "On the back, in pencil: ‘Wat Prey Sre, the year the sala was raised. Keep the back gate for them.’",
    ],
  },
} as const satisfies Record<string, { title: string; text: readonly string[]; button?: string }>;

export type RoadNoteId = keyof typeof ROAD_NOTES;
