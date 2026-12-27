import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { OLD_SHRINE } from "./oldForest";
import { forestHeight } from "./oldForestPath";

/**
 * The funeral offering table's bronze burner under the house (`fu_table_top` cloth
 * surface y = 0.562), ~37 cm clear of the red glass candle cup (`x = -1.22, z = -15.20`)
 * and ~36 cm clear of the fruit platter (`x = -1.50, z = -14.87`). Sora tries this burner
 * first after the Act III escape; the house flame refuses the bronze seal and sends her out
 * along the red-thread trail to the abandoned forest shrine.
 */
export const COFFIN_FEET = new Vector3(-1.14, 0, -14.05);
export const COFFIN_YAW = Math.PI;
export const COFFIN_BURNER = new Vector3(-1.14, 0.562, -14.84);

const SIN_SHRINE = Math.sin(OLD_SHRINE.yaw);
const COS_SHRINE = Math.cos(OLD_SHRINE.yaw);

/** Converts `(lx, ly, lz)` in the old forest shrine's frame (+z out of the doors) into world metres. */
export function shrineWorld(lx: number, ly: number, lz: number, groundAt = forestHeight): Vector3 {
  const x = OLD_SHRINE.x + lx * COS_SHRINE + lz * SIN_SHRINE;
  const z = OLD_SHRINE.z - lx * SIN_SHRINE + lz * COS_SHRINE;
  return new Vector3(x, groundAt(x, z) + ly, z);
}

/**
 * World offset relative to `CP6_FEET` in Sora's facing frame at the old forest shrine:
 * `+right` to her right, `+up` upward, `+behind` directly behind her back.
 */
export function shrineBackOffset(right: number, up: number, behind: number): Vector3 {
  return new Vector3(
    -right * COS_SHRINE + behind * SIN_SHRINE,
    up,
    right * SIN_SHRINE + behind * COS_SHRINE,
  );
}

/**
 * The final ritual in the old forest clearing: Sora kneels before the laterite hearth stone
 * and cast-bronze brazier centered in front of the open shrine doors, surrounded by the ring
 * of straw *ting mong* watchers, facing straight into the open doorway and carved gable.
 */
export const RITUAL_BURNER_LOCAL = { x: 0, y: 0.5, z: 2.5 } as const;
export const CP6_LOCAL = { x: 0, z: 3.45 } as const;
export const RITUAL_SPARE_LOCAL = { x: 1.02, y: 0.3, z: 2.86 } as const;
export const RITUAL_SHADOW_LOCAL = { x: 0, z: 1.05 } as const;

export const RITUAL_BURNER = shrineWorld(
  RITUAL_BURNER_LOCAL.x,
  RITUAL_BURNER_LOCAL.y,
  RITUAL_BURNER_LOCAL.z,
);
export const CP6_FEET = shrineWorld(CP6_LOCAL.x, 0, CP6_LOCAL.z);
export const CP6_YAW = Math.atan2(OLD_SHRINE.x - CP6_FEET.x, OLD_SHRINE.z - CP6_FEET.z);
export const RITUAL_SPARE_AT = shrineWorld(
  RITUAL_SPARE_LOCAL.x,
  RITUAL_SPARE_LOCAL.y,
  RITUAL_SPARE_LOCAL.z,
);
export const RITUAL_SHADOW_AT = shrineWorld(RITUAL_SHADOW_LOCAL.x, 0, RITUAL_SHADOW_LOCAL.z);
