import { NIGHT_LOOK, type Look } from "@/render/nightLook";
import { NIGHT_GRADE } from "@/render/nightGrade";
import { tintFromHex, type GradeParams } from "@/render/grade";

/**
 * Episode 1's farmstead night (the user, Nov 21, 2026, after the playtest: "the whole
 * scene is too bright ... darker"): darker than the Nov 19 village's, a step brighter
 * than the forest's NIGHT_LOOK. Past the lamp's pool the yard is black until the
 * lightning (every 8-20 s here) shows it all at once; the mist stands a grey-blue bank
 * 20-30 m out; the funeral's candles under the house and the kitchen's embers carry the
 * scene. Other episodes keep the shared NIGHT_LOOK.
 */
export const VILLAGE_NIGHT: Look = {
  ...NIGHT_LOOK,
  baseExposure: 1.66,
  maxExposure: 2.62,
  fogDensity: 0.028,
  // Balanced monsoon indigo-slate mist: readable paths and silhouettes without washing out the night.
  fogAmbient: [0.018, 0.025, 0.039],
  clearColor: [0.009, 0.013, 0.02],
  // Barely there: the sky's light casts no shadows, so any more turns the leaves daylight
  // green and washes out the blue night vision. The night was judged while most meshes had
  // no light slot left for the sky; at the 0.42 set then, now that it reaches them all, the
  // paths were 1.5 to 2.5 times as bright (December 2026).
  skyIntensity: 0.04,
  moonIntensity: 0.24,
  nightSightRange: 6.3,
  nightSightIntensity: 1.75,
};

/** Shut in a wardrobe, looking out between its slats: the room before her, dim but whole. */
export const SLATS = { sightRange: 7.5, sight: 2.6, exposure: 1.35 } as const;

/**
 * With her lamp out (the user, December 2026: "user can even play without lamp"). Her eyes
 * used to open as the lamp went out, until the dark was easier to see in than the lamplight.
 * Now they find only what is close enough to touch: enough to hide, to creep along a wall
 * and to reach for the matches, never enough to search a room or cross the yard by.
 */
export const LAMP_OUT = {
  /** How far (m) shapes still show about her. */
  sightRange: 3.15,
  /** Of the night sight's strength, the share left. */
  sight: 0.46,
  /** The eye's exposure against the lamplit one. */
  exposure: 0.83,
} as const;

/**
 * The night grade with warm shadows: candlelit browns where the night has blue-teal.
 * Under the house the approved previews are all candle orange and black.
 */
export const FUNERAL_GRADE: GradeParams = {
  ...NIGHT_GRADE,
  saturation: 0.05,
  shadows: { tint: tintFromHex("#8A5A3A"), strength: 0.3 },
};

/**
 * Under the house at the funeral, as the approved Cycles previews (funeral_wide,
 * funeral_close, coffin_close; measured region by region against the game, Nov 24,
 * 2026): candlelight only, warm, black between the stilts. The cool mist and night
 * sight fall away, the shadows warm, and the eye stays near 1.1 rather than opening
 * to the village's 2.4 (which doubled the mats and lit the jungle beyond).
 */
export const FUNERAL_LOOK = {
  baseExposure: 1.08,
  maxExposure: 1.44,
  /**
   * Subtle floor under the funeral so turning the lamp off never leaves the player blind;
   * ActOne expands dark-adaptation further whenever Sora's lamp is off.
   */
  nightSight: 0.34,
  /** Of the village's blue-grey mist light, the share left (the lightning's stays). */
  mist: 0.14,
  grade: FUNERAL_GRADE,
} as const;

/**
 * In the house's rooms: moody cool shadows against the lamps' amber without crushing
 * unlit walls, stairs, and furniture into unreadable pitch black.
 */
export const HOUSE_GRADE: GradeParams = {
  ...NIGHT_GRADE,
  saturation: -0.18,
  shadows: { tint: tintFromHex("#657582"), strength: 0.3 },
  blackPoint: 0.004,
};

/**
 * Up in the rooms the eye stays darker than outside when the lamp burns, while leaving
 * enough dark-adaptation range and night sight so rooms stay navigable with the lamp off.
 */
export const HOUSE_LOOK = {
  baseExposure: 1.18,
  maxExposure: 1.6,
  /** Of the village's night sight, the share left in the rooms with the lamp lit. */
  nightSight: 0.56,
  /** Of the village's blue-grey mist light, the share left (the lightning's stays). */
  mist: 0.38,
  grade: HOUSE_GRADE,
} as const;
