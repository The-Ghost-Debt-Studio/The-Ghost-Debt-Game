import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import "@babylonjs/core/Shaders/ShadersInclude/pbrClusteredLightingFunctions";
import "@babylonjs/core/ShadersWGSL/ShadersInclude/pbrClusteredLightingFunctions";

const INCLUDE = "pbrClusteredLightingFunctions";
const BROKEN_SHEEN_CALL = /computeSheenLighting\(\s*preInfo\s*,\s*normalW\s*,/g;
const FIXED_SHEEN_CALL = "computeSheenLighting(preInfo,N,";

/**
 * Babylon 9.31's `pbrClusteredLightingFunctions` (both WGSL and GLSL) passes `normalW`
 * to `computeSheenLighting` inside `computeClusteredLighting{X}`, where the normal
 * parameter is named `N`. Any PBR material with `sheen.isEnabled` lit by a
 * `ClusteredLightContainer` (such as Sora's hands and sleeves when lighting the lamp in
 * the village) fails WGSL compilation (`unresolved value 'normalW'`), invalidating the
 * WebGPU render pass and turning the screen black.
 * Call before any PBR material compiles; safe to call more than once.
 */
export function installClusteredSheenFix(): void {
  const patch = (store: Record<string, string>, language: string): void => {
    const source = store[INCLUDE];
    if (!source) {
      throw new Error(`[clusteredSheenFix] ${language} clustered lighting include not found`);
    }
    const patched = source.replace(BROKEN_SHEEN_CALL, FIXED_SHEEN_CALL);
    if (patched !== source) {
      store[INCLUDE] = patched;
      return;
    }
    if (!source.includes(FIXED_SHEEN_CALL)) {
      throw new Error(`[clusteredSheenFix] ${language} sheen lighting call not found`);
    }
  };
  patch(ShaderStore.IncludesShadersStoreWGSL, "WGSL");
  patch(ShaderStore.IncludesShadersStore, "GLSL");
}
