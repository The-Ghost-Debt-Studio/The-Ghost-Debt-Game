import type { DeviceProfile } from "@/render/DeviceProfile";
import type { QualityName } from "@/render/qualityPresets";

export type TaxiPerfTier = "desktop" | "tablet" | "phone";

/**
 * Hardware-scaled rendering, physics-free VFX, RTT and light budgets for the
 * Episode 1 taxi drive across desktop, tablet, and phone (iOS Safari & Android Chrome).
 */
export interface TaxiPerfBudget {
  readonly tier: TaxiPerfTier;
  /** Windscreen & side-window dynamic raindrop canvases. */
  readonly rainWidth: number;
  readonly rainSideSize: number;
  readonly rainDrops: number;
  readonly rainSideDrops: number;
  readonly rainHz: number;
  /** Alternate windscreen vs side-glass uploads across ticks to halve per-frame texture copies. */
  readonly rainAlternate: boolean;
  /** Outside monsoon streak particle counts & emit rates. */
  readonly weatherNearCount: number;
  readonly weatherNearRate: number;
  readonly weatherFarCount: number;
  readonly weatherFarRate: number;
  /** Roadside tropical sword-grass clump geometry & draw distance. */
  readonly grassBlades: number;
  readonly grassSegments: number;
  readonly grassStepZ: number;
  readonly grassForestRows: number;
  readonly grassCullAhead: number;
  readonly grassReceiveShadows: boolean;
  /** How closely the paddies' rice is planted, 1 as a farmer would. */
  readonly riceDensity: number;
  /** Rear-view mirror RTT resolution and refresh cadence (frames). */
  readonly mirrorWidth: number;
  readonly mirrorHeight: number;
  readonly mirrorRateIdle: number;
  readonly mirrorRateScare: number;
  /** Standing-water and flooded-paddy planar reflections. */
  readonly roadReflectionSize: number;
  readonly roadReflectionBlur: number;
  readonly roadReflectionRate: number;
  readonly paddyReflectionSize: number;
  readonly paddyReflectionBlur: number;
  readonly paddyReflectionRate: number;
  /** Headlamp shadow map size, refresh cadence, and filter quality. */
  readonly shadowSize: number;
  readonly shadowRate: number;
  readonly shadowLowQuality: boolean;
  /** Light caps and pooled roadside shop practicals (zero mid-drive setEnabled shader hitches). */
  readonly maxLightsCabin: number;
  readonly maxLightsRoad: number;
  readonly shopPoolSize: number;
  readonly consolidateCabinFill: boolean;
  /** Geometry & culling budgets. */
  readonly skipUnderstoreyClones: boolean;
  readonly cameraMaxZ: number;
  readonly paddyCullAhead: number;
  readonly forestCullAhead: number;
  readonly dialWidth: number;
  readonly dialHeight: number;
}

/**
 * Picks the driving-scene budget from the detected device profile and quality preset.
 * Phones (iOS/Android) get lean RTTs, lower particle overdraw, staggered rain uploads,
 * and tight culling so frame pacing matches Studio without thermal throttling; tablets
 * get a balanced medium profile; desktops keep full visual fidelity with pooled lights
 * and cached shadow readiness.
 */
export function resolveTaxiPerfBudget(
  device: Pick<DeviceProfile, "formFactor" | "hardwareTier" | "os">,
  preset: QualityName,
): TaxiPerfBudget {
  const isPhone = device.formFactor === "phone";
  const isTablet = device.formFactor === "tablet";
  const lowTier = preset === "low" || device.hardwareTier === "low";

  if (isPhone) {
    const lowPhone = device.hardwareTier === "low";
    return {
      tier: "phone",
      rainWidth: 512,
      rainSideSize: 256,
      rainDrops: lowPhone ? 200 : 260,
      rainSideDrops: lowPhone ? 100 : 130,
      rainHz: lowPhone ? 12 : 15,
      rainAlternate: true,
      weatherNearCount: lowPhone ? 1300 : 1700,
      weatherNearRate: lowPhone ? 1800 : 2300,
      weatherFarCount: lowPhone ? 700 : 950,
      weatherFarRate: lowPhone ? 950 : 1300,
      grassBlades: 9,
      grassSegments: 3,
      grassStepZ: 1.38,
      grassForestRows: 2,
      grassCullAhead: 46,
      grassReceiveShadows: false,
      riceDensity: lowPhone ? 0.3 : 0.4,
      mirrorWidth: 256,
      mirrorHeight: 106,
      mirrorRateIdle: 5,
      mirrorRateScare: 2,
      roadReflectionSize: 128,
      roadReflectionBlur: 0,
      roadReflectionRate: 7,
      paddyReflectionSize: 128,
      paddyReflectionBlur: 0,
      paddyReflectionRate: 11,
      shadowSize: 512,
      shadowRate: 2,
      shadowLowQuality: true,
      maxLightsCabin: 6,
      maxLightsRoad: 5,
      shopPoolSize: 2,
      consolidateCabinFill: true,
      skipUnderstoreyClones: true,
      cameraMaxZ: 102,
      paddyCullAhead: 122,
      forestCullAhead: 58,
      dialWidth: 512,
      dialHeight: 128,
    };
  }

  if (isTablet) {
    const lowTab = device.hardwareTier === "low";
    return {
      tier: "tablet",
      rainWidth: 640,
      rainSideSize: 320,
      rainDrops: lowTab ? 320 : 420,
      rainSideDrops: lowTab ? 160 : 210,
      rainHz: lowTab ? 15 : 18,
      rainAlternate: true,
      weatherNearCount: lowTab ? 2100 : 2800,
      weatherNearRate: lowTab ? 2900 : 3800,
      weatherFarCount: lowTab ? 1200 : 1600,
      weatherFarRate: lowTab ? 1600 : 2100,
      grassBlades: 12,
      grassSegments: 3,
      grassStepZ: 1.08,
      grassForestRows: 2,
      grassCullAhead: 56,
      grassReceiveShadows: false,
      riceDensity: lowTab ? 0.45 : 0.6,
      mirrorWidth: 384,
      mirrorHeight: 160,
      mirrorRateIdle: 4,
      mirrorRateScare: 2,
      roadReflectionSize: 128,
      roadReflectionBlur: lowTab ? 0 : 2,
      roadReflectionRate: 5,
      paddyReflectionSize: 128,
      paddyReflectionBlur: lowTab ? 0 : 3,
      paddyReflectionRate: 7,
      shadowSize: 512,
      shadowRate: lowTab ? 2 : 1,
      shadowLowQuality: lowTab,
      maxLightsCabin: 6,
      maxLightsRoad: 6,
      shopPoolSize: 2,
      consolidateCabinFill: lowTab,
      skipUnderstoreyClones: lowTab,
      cameraMaxZ: 118,
      paddyCullAhead: 140,
      forestCullAhead: 68,
      dialWidth: 512,
      dialHeight: 128,
    };
  }

  // Desktop (low integrated GPU vs medium/high discrete GPU)
  const isHigh = preset === "high" && !lowTier;
  return {
    tier: "desktop",
    rainWidth: lowTier ? 768 : 1024,
    rainSideSize: lowTier ? 384 : 512,
    rainDrops: lowTier ? 480 : 720,
    rainSideDrops: lowTier ? 240 : 360,
    rainHz: lowTier ? 18 : 24,
    rainAlternate: !isHigh,
    weatherNearCount: lowTier ? 3000 : isHigh ? 4000 : 3200,
    weatherNearRate: lowTier ? 4000 : isHigh ? 5200 : 4200,
    weatherFarCount: lowTier ? 1700 : isHigh ? 2000 : 1600,
    weatherFarRate: lowTier ? 2200 : isHigh ? 2600 : 2100,
    grassBlades: lowTier ? 12 : 16,
    grassSegments: lowTier ? 3 : 4,
    grassStepZ: lowTier ? 1.05 : 0.78,
    grassForestRows: lowTier ? 2 : 3,
    grassCullAhead: lowTier ? 58 : 68,
    grassReceiveShadows: !lowTier,
    riceDensity: lowTier ? 0.6 : isHigh ? 1 : 0.85,
    mirrorWidth: lowTier ? 384 : 512,
    mirrorHeight: lowTier ? 160 : 212,
    mirrorRateIdle: lowTier ? 4 : 3,
    mirrorRateScare: 2,
    roadReflectionSize: lowTier ? 128 : 256,
    roadReflectionBlur: lowTier ? 2 : 3,
    roadReflectionRate: isHigh ? 5 : 6,
    paddyReflectionSize: lowTier ? 128 : 256,
    paddyReflectionBlur: lowTier ? 3 : 3,
    paddyReflectionRate: isHigh ? 8 : 9,
    shadowSize: lowTier ? 512 : 1024,
    shadowRate: isHigh ? 1 : 2,
    shadowLowQuality: lowTier,
    maxLightsCabin: 8,
    maxLightsRoad: 7,
    shopPoolSize: 3,
    consolidateCabinFill: false,
    skipUnderstoreyClones: false,
    cameraMaxZ: 138,
    paddyCullAhead: isHigh ? 170 : 138,
    forestCullAhead: isHigh ? 80 : 72,
    dialWidth: lowTier ? 512 : 1024,
    dialHeight: lowTier ? 128 : 256,
  };
}
