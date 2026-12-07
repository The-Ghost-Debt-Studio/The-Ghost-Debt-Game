/**
 * What Sora reads in the scripture house and on the old cremation ground (Scene 3). Each is an
 * `interact_<id>` node in ep2_area_vault (tools/areas/ep2_area_vault.py).
 */
export const VAULT_NOTES = {
  palm_leaf: {
    title: "Palm-leaf manuscripts",
    text: [
      "Bundles of satra, the old palm-leaf books, wrapped in faded cloth and tied between lacquered boards. The letters are scratched into the leaf with a stylus and blackened with soot and oil.",
      "One bundle has a paper label in a monk’s hand: ‘Chbab Srey, Chbab Pros, the vows of Wat Prey Sre. Copied again in 1980. The first copies burned.’",
    ],
  },
  abbot_ledger: {
    title: "The abbot’s register of the dead",
    text: [
      "A heavy register with a marbled cover, the kind sold in Phnom Penh stationery shops. Each line: a name, a village, the day of the cremation, which stupa holds the ashes.",
      "Under 1911 the same family name runs down half a page. Beside it, in red: ‘The year of the hunger. Chea’s line. Their ashes are kept together, by the old tower.’",
    ],
  },
  funeral_sala: {
    title: "The funeral sala",
    text: [
      "An open pavilion on brick piers where the coffin rests before the fire. A folded bamboo bier leans against a post. A Coleman pressure lamp hangs from the beam, its mantle long since broken.",
      "On the floor, a ring of melted candle wax and grains of rice, from the last cremation held here. Nobody swept them away.",
    ],
  },
  cremation_tower: {
    title: "The old cremation tower",
    text: [
      "A square brick tower, its chimney cracked to the sky, soot running down its inner walls like old tears. Grass grows from its firebox now; the village has burned its dead at the new pagoda since 1979.",
      "A tin of Caltex kerosene, rusted through, still sits on the step. Someone has stood a single incense stick in the soot.",
    ],
  },
  ash_stupas: {
    title: "The rows of ash stupas",
    text: [
      "Small whitewashed stupas, a family to each, their names painted on enamel plates or pressed into the cement while it was wet. Photographs behind glass, faded to blue.",
      "Rice, a boiled egg and a cup of tea on every step: the last night of Pchum Ben. Every stupa but one. Chea’s, near the tower, has nothing.",
    ],
  },
} as const satisfies Record<string, { title: string; text: readonly string[] }>;

export type VaultNoteId = keyof typeof VAULT_NOTES;
