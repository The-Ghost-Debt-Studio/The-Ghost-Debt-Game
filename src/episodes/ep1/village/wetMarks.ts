import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";

interface WetFootprintMaps {
  readonly albedo: Texture;
  readonly normal: Texture;
  readonly orm: Texture;
}

const wetFootprintCache = new WeakMap<Scene, WetFootprintMaps>();

/**
 * Loads and caches the shared photorealistic wet muddy bare footprint PBR texture set
 * (`512x1024` RGBA albedo + Sobel tangent-space normal map + ORM roughness/AO map) once per Scene.
 */
export function getWetFootprintTextures(scene: Scene): WetFootprintMaps | null {
  if (typeof document === "undefined") return null;
  const cached = wetFootprintCache.get(scene);
  if (cached) return cached;

  const base = import.meta.env.BASE_URL;
  const load = (file: string, hasAlpha = false): Texture => {
    const tex = new Texture(
      `${base}assets/ep1/${file}`,
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    if (hasAlpha) tex.hasAlpha = true;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 8;
    return tex;
  };

  const albedo = load("T_ep1_wet_footprint_BC.webp", true);
  const normal = load("T_ep1_wet_footprint_N.webp");
  const orm = load("T_ep1_wet_footprint_ORM.webp");

  const maps: WetFootprintMaps = { albedo, normal, orm };
  wetFootprintCache.set(scene, maps);
  scene.onDisposeObservable.addOnce(() => {
    wetFootprintCache.delete(scene);
    albedo.dispose();
    normal.dispose();
    orm.dispose();
  });
  return maps;
}

/** Photorealistic wet muddy bare footprint PBR material shared across Episode 1 haunts & clues. */
export function wetFootprintMaterial(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  const maps = getWetFootprintTextures(scene);
  // Real damp Cambodian mud with per-pixel ORM wet sheen and micro-bumped grit/skin-ridge relief.
  mat.albedoColor = Color3.White();
  if (maps) {
    mat.albedoTexture = maps.albedo;
    mat.useAlphaFromAlbedoTexture = true;
    mat.bumpTexture = maps.normal;
    mat.bumpTexture.level = 1.45;
    mat.metallicTexture = maps.orm;
    mat.useAmbientOcclusionFromMetallicTextureRed = true;
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useMetallnessFromMetallicTextureBlue = true;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.ambientTextureStrength = 0.65;
    mat.roughness = 1;
  } else {
    mat.roughness = 0.42;
  }
  mat.emissiveColor = Color3.Black();
  mat.metallic = 0;
  mat.directIntensity = 1.05;
  mat.specularIntensity = 0.56;
  mat.environmentIntensity = 0.4;
  mat.clearCoat.isEnabled = true;
  mat.clearCoat.intensity = 0.16;
  mat.clearCoat.roughness = 0.3;
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.useSpecularOverAlpha = false;
  mat.useRadianceOverAlpha = false;
  mat.backFaceCulling = false;
  mat.zOffset = -3;
  mat.alpha = 0.94;
  mat.maxSimultaneousLights = 8;
  return mat;
}

/** The ragged edge of water soaked into brick and laterite: dark in, broken at the edge. */
export function wetPatch(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture("T_well_wet_patch", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  const rand = seededRandom(19331);
  for (let i = 0; i < 70; i++) {
    const r = size * (0.05 + rand() * 0.14);
    const a = rand() * Math.PI * 2;
    const dist = rand() ** 0.7 * size * 0.32;
    const x = size / 2 + Math.cos(a) * dist * 1.2;
    const y = size / 2 + Math.sin(a) * dist * 0.85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.35 + rand() * 0.4})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = true;
  tex.update();
  return tex;
}
