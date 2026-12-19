import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { describe, expect, it } from "vitest";
import { TaxiHeadlightBeamPlugin } from "@/episodes/ep1/travel/TaxiMist";
import { resolveTaxiPerfBudget } from "@/episodes/ep1/travel/taxiPerfBudget";

describe("resolveTaxiPerfBudget", () => {
  it("gives iOS and Android phones lean RTTs, staggered rain uploads, and low shadow cost", () => {
    const iosPhone = resolveTaxiPerfBudget(
      { formFactor: "phone", hardwareTier: "mid", os: "ios" },
      "low",
    );
    const androidLow = resolveTaxiPerfBudget(
      { formFactor: "phone", hardwareTier: "low", os: "android" },
      "low",
    );

    expect(iosPhone.tier).toBe("phone");
    expect(iosPhone.rainAlternate).toBe(true);
    expect(iosPhone.rainWidth).toBeLessThanOrEqual(512);
    expect(iosPhone.mirrorWidth).toBeLessThanOrEqual(256);
    expect(iosPhone.roadReflectionSize).toBeLessThanOrEqual(128);
    expect(iosPhone.roadReflectionBlur).toBe(0);
    expect(iosPhone.shadowSize).toBe(512);
    expect(iosPhone.shadowLowQuality).toBe(true);
    expect(iosPhone.consolidateCabinFill).toBe(true);
    expect(iosPhone.skipUnderstoreyClones).toBe(true);
    expect(iosPhone.shopPoolSize).toBe(2);
    expect(iosPhone.maxLightsRoad).toBeLessThanOrEqual(5);

    // Low-tier Android phones scale drops & weather further down than mid-tier iPhones.
    expect(androidLow.rainDrops).toBeLessThan(iosPhone.rainDrops);
    expect(androidLow.weatherNearCount).toBeLessThan(iosPhone.weatherNearCount);
    expect(androidLow.rainHz).toBeLessThan(iosPhone.rainHz);
  });

  it("gives tablets (iPad / Android) a balanced medium profile between phone and desktop", () => {
    const ipad = resolveTaxiPerfBudget(
      { formFactor: "tablet", hardwareTier: "mid", os: "ios" },
      "medium",
    );
    const phone = resolveTaxiPerfBudget(
      { formFactor: "phone", hardwareTier: "mid", os: "ios" },
      "low",
    );
    const desktop = resolveTaxiPerfBudget(
      { formFactor: "desktop", hardwareTier: "high", os: "other" },
      "high",
    );

    expect(ipad.tier).toBe("tablet");
    expect(ipad.rainAlternate).toBe(true);
    expect(ipad.mirrorWidth).toBeGreaterThan(phone.mirrorWidth);
    expect(ipad.mirrorWidth).toBeLessThan(desktop.mirrorWidth);
    expect(ipad.weatherNearCount).toBeGreaterThan(phone.weatherNearCount);
    expect(ipad.weatherNearCount).toBeLessThan(desktop.weatherNearCount);
    expect(ipad.grassReceiveShadows).toBe(false);
    expect(ipad.shopPoolSize).toBe(2);
  });

  it("scales desktop between low integrated GPUs and high discrete GPUs with pooled shop lights", () => {
    const lowDesktop = resolveTaxiPerfBudget(
      { formFactor: "desktop", hardwareTier: "low", os: "other" },
      "low",
    );
    const highDesktop = resolveTaxiPerfBudget(
      { formFactor: "desktop", hardwareTier: "high", os: "other" },
      "high",
    );

    expect(lowDesktop.tier).toBe("desktop");
    expect(highDesktop.tier).toBe("desktop");
    expect(lowDesktop.shadowSize).toBe(512);
    expect(highDesktop.shadowSize).toBe(1024);
    expect(lowDesktop.rainAlternate).toBe(true);
    expect(highDesktop.rainAlternate).toBe(false);
    expect(highDesktop.grassReceiveShadows).toBe(true);
    expect(highDesktop.shopPoolSize).toBe(3);
    expect(highDesktop.maxLightsCabin).toBeLessThanOrEqual(8);
  });

  it("provides soft-edge WGSL and GLSL volumetric headlight cone shaders for Low preset", () => {
    const fakeMat = {} as unknown as PBRMaterial;
    const wgsl = TaxiHeadlightBeamPlugin.prototype.getCustomCode.call(
      fakeMat,
      "fragment",
      ShaderLanguage.WGSL,
    );
    const glsl = TaxiHeadlightBeamPlugin.prototype.getCustomCode.call(
      fakeMat,
      "fragment",
      ShaderLanguage.GLSL,
    );
    expect(wgsl?.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn taxiBeamShade");
    expect(wgsl?.CUSTOM_FRAGMENT_BEFORE_FOG).toContain("scene.vEyePosition.xyz");
    expect(glsl?.CUSTOM_FRAGMENT_DEFINITIONS).toContain("vec4 taxiBeamShade");
    expect(glsl?.CUSTOM_FRAGMENT_BEFORE_FOG).toContain("vEyePosition.xyz");
    expect(
      TaxiHeadlightBeamPlugin.prototype.getCustomCode.call(fakeMat, "vertex", ShaderLanguage.WGSL),
    ).toBeNull();
  });
});
