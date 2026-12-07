import { scotopicGrade, type NightVisionProfile, type SightZone } from "@/render/NightVision";
import { PAGODA_GRADE, PAGODA_LOOK } from "./pagodaLook";

/**
 * Episode 2's night vision (render/NightVision.ts). Out under open sky the starlight carries
 * shapes some way once the eyes have adjusted; under the forest canopy far less; indoors,
 * behind shutters, only what is nearly in reach. Shutting the lamp lets the eyes adapt over
 * about twenty seconds; lighting it bleaches them again in about a second and a half.
 */
export const EP2_SIGHT: NightVisionProfile = {
  open: {
    range: 4.2,
    intensity: 2.0,
    baseExposure: PAGODA_LOOK.baseExposure,
    maxExposure: PAGODA_LOOK.maxExposure + 0.35,
    tint: [0.62, 0.68, 0.8],
  },
  canopy: {
    range: 3.0,
    intensity: 1.7,
    baseExposure: PAGODA_LOOK.baseExposure,
    maxExposure: PAGODA_LOOK.maxExposure + 0.15,
    tint: [0.56, 0.64, 0.72],
  },
  indoor: {
    range: 2.2,
    intensity: 1.45,
    baseExposure: PAGODA_LOOK.baseExposure + 0.1,
    maxExposure: PAGODA_LOOK.maxExposure + 0.45,
    tint: [0.7, 0.66, 0.6],
  },
  grade: PAGODA_GRADE,
  scotopic: scotopicGrade(PAGODA_GRADE),
  coneSeconds: 4,
  rodSeconds: 22,
  bleachSeconds: 1.4,
  adaptedRange: 2.6,
  adaptedIntensity: 1.9,
};

export const PAGODA_SIGHT = EP2_SIGHT;

/** Scene 2's spaces (runtime X east, Z south). The default is the forest canopy. */
export const PAGODA_SIGHT_ZONES: SightZone[] = [
  // The stupa garden and the pond lie open to the sky.
  { minX: -17, maxX: 17, minZ: -40, maxZ: 16, space: "open" },
  { minX: -8, maxX: 8, minZ: 16, maxZ: 40, space: "open" },
  // Sophal's kuti, the prayer hall, the ruined cloister.
  { minX: -21.5, maxX: -14.5, minZ: 8.5, maxZ: 15.5, space: "indoor" },
  { minX: 17.6, maxX: 26.4, minZ: -8.4, maxZ: 6.4, space: "indoor" },
  { minX: -27, maxX: -22, minZ: -13.5, maxZ: 3.5, space: "indoor" },
];
