import { tintFromHex, type GradeParams } from "./grade";

/**
 * Episode 1 night grade (Art Bible, sections 2 and 4): "a 1930s photograph come
 * to life" with warm sepia mid-tones, lamp-amber highlights, blue-grey shadows
 * and deep blacks at night. Baked into the episode's lookup table at load.
 */
export const NIGHT_GRADE: GradeParams = {
  saturation: -0.12,
  // Moonlit shadows in cold blue-teal against amber flames, as in the horror games
  // the night is measured against; the sepia stays in the mid-tones.
  shadows: { tint: tintFromHex("#6C8299"), strength: 0.3 },
  midtones: { tint: tintFromHex("#C2AC8D"), strength: 0.16 },
  highlights: { tint: tintFromHex("#FFD4A0"), strength: 0.16 },
  // Keep the toe above true black: the old 2% cutoff erased bark and grass detail.
  blackPoint: 0.004,
};

/**
 * Episode 1 post-monsoon golden-hour dawn grade: warm amber sunlight highlights,
 * soft honey-ochre midtones, cool misty blue shadows, and natural sunrise color richness.
 */
export const DAWN_GRADE: GradeParams = {
  saturation: 0.08,
  shadows: { tint: tintFromHex("#7B97BC"), strength: 0.22 },
  midtones: { tint: tintFromHex("#E4BE92"), strength: 0.14 },
  highlights: { tint: tintFromHex("#FFE2AA"), strength: 0.22 },
  blackPoint: 0.002,
};
