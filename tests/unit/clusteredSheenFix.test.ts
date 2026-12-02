import { describe, expect, it } from "vitest";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { installClusteredSheenFix } from "@/render/clusteredSheenFix";

describe("clustered sheen shader fix", () => {
  it("replaces undeclared normalW with N in both WGSL and GLSL clustered PBR includes", () => {
    installClusteredSheenFix();
    // Idempotent when called more than once (e.g., across scenes or reloads).
    installClusteredSheenFix();

    const wgsl = ShaderStore.IncludesShadersStoreWGSL["pbrClusteredLightingFunctions"];
    const glsl = ShaderStore.IncludesShadersStore["pbrClusteredLightingFunctions"];

    for (const source of [wgsl, glsl]) {
      expect(source).toContain("computeSheenLighting(preInfo,N,");
      expect(source).not.toMatch(/\bnormalW\b/);
    }
  });
});
