import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * The ritual at the burner on the offering table under the house (marker_main_burner at
 * Blender (1.25, 15.1)): Sora kneels a metre in front of it, between the candle rows,
 * facing north to the coffin (Babylon's north is negative Z).
 */
export const CP6_FEET = new Vector3(-1.14, 0, -14.05);
export const CP6_YAW = Math.PI;
/**
 * Seated flat on the open front corner of the funeral offering table (`fu_table_top` cloth
 * surface y = 0.562), aligned with `CP6_FEET.x`, ~37 cm clear of the red glass candle cup
 * (`x = -1.22, z = -15.20`) and ~36 cm clear of the fruit platter (`x = -1.50, z = -14.87`).
 */
export const RITUAL_BURNER = new Vector3(-1.14, 0.562, -14.84);
