import { describe, expect, it } from "vitest";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Scene } from "@babylonjs/core/scene";
import { applyTaxiCabinDetailPass } from "@/episodes/ep1/travel/TaxiCabinDetailPass";
import {
  DriverSkinCraftPlugin,
  driverSkinCraftCode,
  styleTaxiDriverMaterial,
} from "@/episodes/ep1/travel/TaxiVisuals";
import { enhanceTaxiMaterials } from "@/episodes/ep1/shared/NightLookCraft";

function makeStubTex(scene: Scene, name: string): RawTexture {
  const tex = RawTexture.CreateRGBATexture(new Uint8Array([128, 128, 255, 255]), 1, 1, scene);
  tex.name = name;
  return tex;
}

describe("taxi driver runtime PBR materials", () => {
  it("styles all 4 driver hero materials with calibrated PBR, non-aliasing detail maps and zero NightLookCraft clobbering", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);

    const skin = new PBRMaterial("M_taxi_driver_skin", scene);
    skin.bumpTexture = makeStubTex(scene, "T_taxi_driver_skin_N");
    skin.ambientTexture = makeStubTex(scene, "T_taxi_driver_skin_R");

    const cloth = new PBRMaterial("M_taxi_driver_cloth", scene);
    cloth.bumpTexture = makeStubTex(scene, "T_taxi_driver_cloth_N");
    cloth.ambientTexture = makeStubTex(scene, "T_taxi_driver_cloth_R");

    const cap = new PBRMaterial("M_taxi_driver_cap", scene);
    cap.bumpTexture = makeStubTex(scene, "T_taxi_driver_cap_N");
    cap.ambientTexture = makeStubTex(scene, "T_taxi_driver_cap_R");

    const leather = new PBRMaterial("M_taxi_driver_leather", scene);
    leather.bumpTexture = makeStubTex(scene, "T_taxi_driver_leather_N");
    leather.ambientTexture = makeStubTex(scene, "T_taxi_driver_leather_R");

    const leatherLegacy = new PBRMaterial("M_taxi_driver_leather", scene);
    leatherLegacy.bumpTexture = makeStubTex(scene, "T_taxi_driver_leather_legacy_N");

    expect(styleTaxiDriverMaterial(skin, scene)).toBe(true);
    expect(styleTaxiDriverMaterial(cloth, scene)).toBe(true);
    expect(styleTaxiDriverMaterial(cap, scene)).toBe(true);
    expect(styleTaxiDriverMaterial(leather, scene)).toBe(true);
    expect(styleTaxiDriverMaterial(leatherLegacy, scene)).toBe(true);

    // Calling enhanceTaxiMaterials afterwards must never clobber bespoke hero driver tuning.
    enhanceTaxiMaterials(scene, 8);

    // Skin: living dermal scatter + pore detailMap with neutral roughness + DriverSkinCraft plugin.
    expect(skin.metallic).toBe(0);
    expect(skin.roughness).toBe(1);
    expect(skin.metallicF0Factor).toBeCloseTo(0.56, 3);
    expect(skin.specularIntensity).toBeCloseTo(0.44, 3);
    expect(skin.environmentIntensity).toBeCloseTo(0.28, 3);
    expect(skin.ambientTextureImpactOnAnalyticalLights).toBeGreaterThanOrEqual(0.8);
    expect(skin.clearCoat.isEnabled).toBe(false);
    expect(skin.subSurface.isTranslucencyEnabled).toBe(true);
    expect(skin.subSurface.useAlbedoToTintTranslucency).toBe(true);
    expect(skin.subSurface.translucencyIntensity).toBeLessThanOrEqual(0.1);
    expect(skin.detailMap.isEnabled).toBe(true);
    expect(skin.detailMap.texture?.name).toBe("taxi_driver_skin_pore_detail");
    expect(skin.detailMap.roughnessBlendLevel).toBe(0);
    expect(skin.detailMap.bumpLevel).toBeLessThanOrEqual(0.12);
    expect(skin.bumpTexture.level).toBeCloseTo(0.85, 3);
    expect(skin.pluginManager?.getPlugin("DriverSkinCraft")).toBeInstanceOf(DriverSkinCraftPlugin);

    // Cloth & cap: albedo-linked energy-conserving sheen, non-aliasing smooth-yarn weave, controlled IBL.
    for (const mat of [cloth, cap]) {
      expect(mat.metallic).toBe(0);
      expect(mat.roughness).toBe(1);
      expect(mat.clearCoat.isEnabled).toBe(false);
      expect(mat.sheen.isEnabled).toBe(true);
      expect(mat.sheen.linkSheenWithAlbedo).toBe(true);
      expect(mat.sheen.albedoScaling).toBe(true);
      expect(mat.detailMap.isEnabled).toBe(true);
      expect(mat.detailMap.bumpLevel).toBeLessThanOrEqual(0.16);
      expect(mat.environmentIntensity).toBeLessThanOrEqual(0.4);
      expect(mat.ambientTextureImpactOnAnalyticalLights).toBeGreaterThanOrEqual(0.85);
    }
    expect(cloth.bumpTexture.level).toBeCloseTo(0.88, 3);
    expect(cap.bumpTexture.level).toBeCloseTo(0.9, 3);

    // Leather: ORM buckle metalness active when occlusionTexture is present; dielectric fallback otherwise.
    expect(leather.metallic).toBe(1);
    expect(leather.useMetallnessFromMetallicTextureBlue).toBe(true);
    expect(leatherLegacy.metallic).toBe(0);
    expect(leather.clearCoat.isEnabled).toBe(false);
    expect(leather.sheen.isEnabled).toBe(true);
    expect(leather.sheen.linkSheenWithAlbedo).toBe(true);
    expect(leather.environmentIntensity).toBeCloseTo(0.42, 3);
    expect(leather.bumpTexture.level).toBeCloseTo(0.9, 3);

    engine.dispose();
  });

  it("emits valid GLSL and WGSL shader blocks for DriverSkinCraftPlugin without cross-language syntax leaks", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const skin = new PBRMaterial("M_taxi_driver_skin", scene);
    const plugin = new DriverSkinCraftPlugin(skin);

    const glsl = plugin.getCustomCode(
      "fragment",
      ShaderLanguage.GLSL,
    )?.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION;
    const wgsl = plugin.getCustomCode(
      "fragment",
      ShaderLanguage.WGSL,
    )?.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION;

    expect(glsl).toBe(driverSkinCraftCode(false));
    expect(wgsl).toBe(driverSkinCraftCode(true));
    expect(plugin.getCustomCode("vertex", ShaderLanguage.WGSL)).toBeNull();

    // GLSL invariants
    expect(glsl).toContain("vLightingIntensity.x");
    expect(glsl).not.toContain("uniforms.");
    expect(glsl).not.toContain("vec3f");
    expect(glsl).not.toContain(": f32");

    // WGSL invariants
    expect(wgsl).toContain("uniforms.vLightingIntensity.x");
    expect(wgsl).toContain("vec3f(");
    expect(wgsl).toContain(": f32");
    expect(wgsl).not.toMatch(/\bvec3\(/);
    expect(wgsl).not.toMatch(/^\s*(float|vec3)\s+\w+\s*=/m);

    // Balanced preprocessor blocks in both languages
    for (const src of [glsl!, wgsl!]) {
      const opens = (src.match(/^#(ifdef|ifndef)\b/gm) ?? []).length;
      const closes = (src.match(/^#endif\b/gm) ?? []).length;
      expect(opens).toBe(closes);
      expect(opens).toBeGreaterThanOrEqual(4);
    }

    engine.dispose();
  });

  it("enables specular AA, softens chrome/bakelite relief & clearcoat, and preserves authored steering-wheel UVs", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const container = new AssetContainer(scene);

    const chrome = new PBRMaterial("M_cab_aged_chrome", scene);
    const nickel = new PBRMaterial("M_taxi_aged_nickel", scene);
    const bakelite = new PBRMaterial("M_cab_bakelite", scene);
    const taxiBakelite = new PBRMaterial("M_taxi_bakelite", scene);
    const bakeliteMatte = new PBRMaterial("M_cab_bakelite_matte", scene);
    container.materials.push(chrome, nickel, bakelite, taxiBakelite, bakeliteMatte);

    // Authored toroidal/cylindrical UVs on steering wheel meshes must survive applyTaxiCabinDetailPass.
    const wheelRim = CreateBox("taxi_steering_wheel_rim", { size: 0.4 }, scene);
    wheelRim.material = bakelite;
    const authoredUvs = Float32Array.from(wheelRim.getVerticesData(VertexBuffer.UVKind)!, (v, i) =>
      i % 2 === 0 ? v * 3.25 + 0.17 : v * 1.75 + 0.09,
    );
    wheelRim.setVerticesData(VertexBuffer.UVKind, authoredUvs, false, 2);

    const wheelSpokes = CreateBox("taxi_steering_wheel_spokes", { size: 0.3 }, scene);
    wheelSpokes.material = bakeliteMatte;
    const spokeUvs = Float32Array.from(
      wheelSpokes.getVerticesData(VertexBuffer.UVKind)!,
      (v) => v * 2.5 + 0.11,
    );
    wheelSpokes.setVerticesData(VertexBuffer.UVKind, spokeUvs, false, 2);

    const wheelChrome = CreateBox("taxi_steering_wheel_chrome", { size: 0.2 }, scene);
    wheelChrome.material = chrome;
    const chromeUvs = Float32Array.from(
      wheelChrome.getVerticesData(VertexBuffer.UVKind)!,
      (v) => v * 1.9 + 0.05,
    );
    wheelChrome.setVerticesData(VertexBuffer.UVKind, chromeUvs, false, 2);

    // An untextured non-wheel mesh without UVs still receives world-scale boxUvs.
    const trimKnob = CreateBox("taxi_dash_knob", { size: 0.06 }, scene);
    trimKnob.material = bakelite;
    trimKnob.removeVerticesData(VertexBuffer.UVKind);

    container.meshes.push(wheelRim, wheelSpokes, wheelChrome, trimKnob);

    applyTaxiCabinDetailPass(scene, container);
    // NightLookCraft runs afterwards in TaxiVisuals and must never re-crush chrome/bakelite roughness or clearCoat.
    enhanceTaxiMaterials(scene, 8);

    for (const mat of [chrome, nickel, bakelite, taxiBakelite, bakeliteMatte]) {
      expect(mat.enableSpecularAntiAliasing, mat.name).toBe(true);
      expect(mat.bumpTexture?.level ?? 0, mat.name).toBeLessThanOrEqual(0.24);
      expect(mat.bumpTexture?.level ?? 0, mat.name).toBeGreaterThanOrEqual(0.18);
    }

    // Brushed aged chrome/nickel stays at cohesive scalar ~0.42-0.44 (no 0.34 * 0.26 = 0.088 mirror dots).
    expect(chrome.metallicTexture).toBeNull();
    expect(chrome.roughness).toBeCloseTo(0.44, 3);
    expect(nickel.metallicTexture).toBeNull();
    expect(nickel.roughness).toBeCloseTo(0.42, 3);

    // Matte phenolic hub/spokes stay satin-matte (0.54, no low-roughness map crush or glazed clearcoat).
    expect(bakeliteMatte.metallicTexture).toBeNull();
    expect(bakeliteMatte.roughness).toBeCloseTo(0.54, 3);
    expect(bakeliteMatte.clearCoat.isEnabled).toBe(false);

    // Glossy Bakelite rim multiplies 1.0 * tc_bakelite_r.g (~0.24..0.40) with gentle satin clearCoat.
    for (const mat of [bakelite, taxiBakelite]) {
      expect(mat.roughness, mat.name).toBeCloseTo(1.0, 3);
      expect(mat.metallicTexture, mat.name).not.toBeNull();
      expect(mat.clearCoat.isEnabled, mat.name).toBe(true);
      expect(mat.clearCoat.intensity, mat.name).toBeCloseTo(0.22, 3);
      expect(mat.clearCoat.roughness, mat.name).toBeCloseTo(0.34, 3);
    }

    expect(Array.from(wheelRim.getVerticesData(VertexBuffer.UVKind)!)).toEqual(
      Array.from(authoredUvs),
    );
    expect(Array.from(wheelSpokes.getVerticesData(VertexBuffer.UVKind)!)).toEqual(
      Array.from(spokeUvs),
    );
    expect(Array.from(wheelChrome.getVerticesData(VertexBuffer.UVKind)!)).toEqual(
      Array.from(chromeUvs),
    );
    expect(trimKnob.isVerticesDataPresent(VertexBuffer.UVKind)).toBe(true);

    engine.dispose();
  });
});
