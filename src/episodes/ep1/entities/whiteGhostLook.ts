import { Constants } from "@babylonjs/core/Engines/constants";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";

const WEAVE_TEXTURE = "white_ghost_weave";
const WEAVE_SIZE = 256;
/** Threads across one tile, each way. */
const WEAVE_THREADS = 16;
/** Tiles across her body's sheet: coarse homespun, its threads about a millimetre. */
const WEAVE_TILES = 140;

const MIST_TEXTURE = "T_white_ghost_shadow_mist";
const MIST_SIZE = 128;

/** Deep forest shadow charcoal mixed into her albedo as darkness swallows her silhouette. */
export const GHOST_SHADOW_CHARCOAL = new Color3(0.08, 0.09, 0.11);

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** C2-continuous quintic ease (zero velocity & acceleration at both ends) for silky fades. */
export function ghostSmootherstep(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export interface GhostDissolveCurves {
  readonly alpha: number;
  readonly fadeEase: number;
  /** Blend factor from `GHOST_SHADOW_CHARCOAL` (0) to `baseAlbedo` (1). */
  readonly tone: number;
  /** Multiplier for wet clear-coat & eye catchlight intensity. */
  readonly coatScale: number;
  /** Organic dark forest shadow-mist veil envelope (peaks mid-fade, 0 at 0 and 1). */
  readonly mist: number;
}

/**
 * Pure C2-continuous dissolve curves matching `ShrineGirlPresence`:
 * strictly monotonic opacity & tone melt into forest shadow with an organic mid-fade mist veil.
 */
export function ghostDissolveCurves(presence: number): GhostDissolveCurves {
  const a = clamp01(presence);
  if (a <= 0.002) return { alpha: 0, fadeEase: 0, tone: 0.16, coatScale: 0, mist: 0 };
  if (a >= 0.999) return { alpha: 1, fadeEase: 1, tone: 1, coatScale: 1, mist: 0 };
  const fadeEase = ghostSmootherstep(a);
  const tone = 0.16 + 0.84 * fadeEase;
  const coatScale = fadeEase * fadeEase;
  const mist = Math.pow(Math.sin(Math.PI * a), 1.15) * 0.85;
  return { alpha: a, fadeEase, tone, coatScale, mist };
}

/**
 * Restores solid `1.0` alpha to alpha-tested hair strands AFTER `pbrBlockAlbedoOpacity` discards
 * transparent margins (`alphaCutOff = 0.30`) and BEFORE `pbrBlockImageProcessing` multiplies by
 * `mesh.visibility`. Matches `ShrineHairSolidFadePlugin` so hair stays 100% solid jet-black at
 * `visibility = 1.0` AND dissolves 1:1 with her face & dress at `visibility < 1.0` with zero
 * runtime pipeline flips or shader recompiles.
 */
export class GhostHairSolidFadePlugin extends MaterialPluginBase {
  constructor(material: PBRMaterial) {
    super(material, "GhostHairSolidFade", 200, {}, true, true);
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "GhostHairSolidFadePlugin";
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor = vec4f(finalColor.rgb, 1.0);",
      };
    }
    return {
      CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor.a = 1.0;",
    };
  }
}

/**
 * Procedural multi-lobed dark forest shadow-smoke texture (`RawTexture`, zero DOM dependency so
 * it works identically in WebGPU browsers and headless Vitest `NullEngine`).
 */
export function ghostShadowMistTexture(scene: Scene): RawTexture {
  const existing = scene.textures.find((t) => t.name === MIST_TEXTURE);
  if (existing instanceof RawTexture) return existing;
  const size = MIST_SIZE;
  const data = new Uint8Array(size * size * 4);
  const lobes: readonly (readonly [number, number, number, number])[] = [
    [0.5, 0.52, 0.45, 0.62],
    [0.36, 0.44, 0.3, 0.42],
    [0.64, 0.46, 0.28, 0.38],
    [0.48, 0.68, 0.34, 0.48],
    [0.55, 0.34, 0.24, 0.3],
  ];
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      // Soft radial outer feather ensures zero visible quad boundary from any angle.
      const edgeDist = Math.hypot(u - 0.5, v - 0.5);
      const edgeFade = edgeDist >= 0.49 ? 0 : 1 - Math.max(0, (edgeDist - 0.3) / 0.19) ** 2;
      let alpha = 0;
      if (edgeFade > 0) {
        for (const [cx, cy, r, peak] of lobes) {
          const d = Math.hypot(u - cx, v - cy) / r;
          if (d >= 1) continue;
          const w = 1 - d;
          const contrib = peak * w * w * (3 - 2 * w);
          alpha = 1 - (1 - alpha) * (1 - contrib);
        }
        // Subtle organic wisp curl so smoke never reads like flat radial circles.
        const curl = 0.86 + 0.14 * Math.sin(u * 14.0 + Math.cos(v * 11.0) * 1.4);
        alpha = clamp01(alpha * edgeFade * curl);
      }
      const o = (y * size + x) * 4;
      const shade = 0.48 + 0.52 * alpha;
      data[o] = Math.round(134 * shade);
      data[o + 1] = Math.round(144 * shade);
      data[o + 2] = Math.round(158 * shade);
      data[o + 3] = Math.round(alpha * 255);
    }
  }
  const tex = RawTexture.CreateRGBATexture(
    data,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  tex.name = MIST_TEXTURE;
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/**
 * Plain cotton, thread over thread, laid over the dress as Babylon's detail map (red: shade,
 * green and alpha: normal, blue: roughness). Her sheet holds half a millimetre a texel, where a
 * thread painted in it turns to fur.
 */
function cottonWeave(scene: Scene): RawTexture {
  const ready = scene.textures.find((t) => t.name === WEAVE_TEXTURE);
  if (ready instanceof RawTexture) return ready;
  const size = WEAVE_SIZE;
  const height = new Float32Array(size * size);
  const pitch = size / WEAVE_THREADS;
  // Every thread a little thicker or thinner than the next.
  const body = (k: number, across: number) =>
    0.82 + 0.18 * Math.sin(((k % WEAVE_THREADS) + 1) * 12.9898 + across * 78.233);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / pitch;
      const v = (y + 0.5) / pitch;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const warp = Math.sin(Math.PI * (u - i)) * body(i, 0);
      const weft = Math.sin(Math.PI * (v - j)) * body(j, 1);
      const over = (i + j) % 2 === 0;
      height[y * size + x] = over
        ? Math.max(warp * (0.6 + 0.4 * Math.sin(Math.PI * (v - j))), weft * 0.45)
        : Math.max(weft * (0.6 + 0.4 * Math.sin(Math.PI * (u - i))), warp * 0.45);
    }
  }
  const at = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  const data = new Uint8Array(size * size * 4);
  const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 1.6;
      const ny = (at(x, y - 1) - at(x, y + 1)) * 1.6;
      const length = Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      data[o] = byte(0.36 + 0.2 * at(x, y));
      data[o + 1] = byte((ny / length) * 0.5 + 0.5);
      data[o + 2] = 128;
      data[o + 3] = byte((nx / length) * 0.5 + 0.5);
    }
  }
  const weave = RawTexture.CreateRGBATexture(
    data,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  weave.name = WEAVE_TEXTURE;
  weave.wrapU = Texture.WRAP_ADDRESSMODE;
  weave.wrapV = Texture.WRAP_ADDRESSMODE;
  weave.anisotropicFilteringLevel = 8;
  weave.uScale = WEAVE_TILES;
  weave.vScale = WEAVE_TILES;
  return weave;
}

/**
 * The white-dress woman's own surface (`white_ghost.glb`): the stained cloth, the cracked
 * white face and the combed black hair are all in her baked maps, so the material only passes
 * them through. She gives off no light of her own, and takes very little from the sky: she is
 * a shape in the dark until a lamp or lightning finds her.
 *
 * Her materials: `_hair` the loose strands, `_face` her skin, `_dress` the cloth, and the locks
 * carved in the sculpt with her feet (`_locks` round the face, the plain name elsewhere).
 */
export function wearWhiteGhostLook(material: PBRMaterial, sky = 0.22): void {
  material.emissiveColor = Color3.Black();
  material.metallic = 0;
  material.roughness = 1;
  material.environmentIntensity = sky;
  material.enableSpecularAntiAliasing = true;
  // Pre-set upfront for zero-recompile silky dissolves (matching `ShrineGirlPresence`):
  // no glassy specular halo at low alpha, and constant depth pre-pass culling interior cavities.
  material.useRadianceOverAlpha = false;
  material.useSpecularOverAlpha = false;
  material.needDepthPrePass = true;
  material.maxSimultaneousLights = 8;
  // Black hair is black: at a lamp's full shine it turns to grey, flat as painted wood.
  material.metallicF0Factor = 0.12;
  if (material.name.includes("hair")) {
    // Ribbons of loose strands: `PBRMATERIAL_ALPHATESTANDBLEND` + `GhostHairSolidFadePlugin`
    // keeps surviving strands 100% solid jet-black at `visibility = 1` AND fades 1:1 with
    // her face & dress at `visibility < 1` with zero runtime shader recompiles.
    material.albedoColor = Color3.White();
    material.backFaceCulling = false;
    material.twoSidedLighting = false;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATESTANDBLEND;
    material.useAlphaFromAlbedoTexture = true;
    // Lower than the sheet was drawn for: the small mips average strands away.
    material.alphaCutOff = 0.3;
    // Wet hair shines in a band across the strands, not in a spot.
    material.anisotropy.isEnabled = true;
    material.anisotropy.intensity = 0.75;
    material.anisotropy.direction.set(0, 1);
    if (!material.pluginManager?.getPlugin("GhostHairSolidFade")) {
      new GhostHairSolidFadePlugin(material);
    }
    return;
  }
  // Clear explicit opaque mode so Babylon automatically engages hardware alpha blending when
  // `mesh.visibility < 1.0`, while remaining in `_opaqueSubMeshes` at `visibility === 1.0`.
  material.transparencyMode = null;
  material.useAlphaFromAlbedoTexture = false;
  material.backFaceCulling = true;
  // Short of white, or the lamp at arm's length burns the weave off her chest.
  material.albedoColor = new Color3(0.62, 0.63, 0.63);
  // Her locks and folds are carved in this map: a little more of it than the bake measured.
  if (material.bumpTexture) material.bumpTexture.level = 1.15;
  if (material.name.includes("face")) {
    material.metallicF0Factor = 0.65;
    // Clammy nocturnal sweat & wet-eye clearCoat sheen catching subtle pinpoint glints in shadow.
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = 0.34;
    material.clearCoat.roughness = 0.16;
    material.clearCoat.indexOfRefraction = 1.5;
    // The far side of her open mouth is seen from within.
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
  } else if (material.name.includes("dress")) {
    material.metallicF0Factor = 0.4;
    material.detailMap.texture = cottonWeave(material.getScene());
    material.detailMap.isEnabled = true;
    material.detailMap.diffuseBlendLevel = 0.5;
    material.detailMap.bumpLevel = 0.5;
    material.detailMap.roughnessBlendLevel = 0;
  }
}
