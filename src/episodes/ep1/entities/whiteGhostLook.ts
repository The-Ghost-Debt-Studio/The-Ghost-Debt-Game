import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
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
  material.maxSimultaneousLights = 8;
  // Black hair is black: at a lamp's full shine it turns to grey, flat as painted wood.
  material.metallicF0Factor = 0.12;
  if (material.name.includes("hair")) {
    // Ribbons of loose strands, seen from either side, lit as part of the head they lie on.
    material.albedoColor = Color3.White();
    material.backFaceCulling = false;
    material.twoSidedLighting = false;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    // Lower than the sheet was drawn for: the small mips average strands away.
    material.alphaCutOff = 0.3;
    // Wet hair shines in a band across the strands, not in a spot.
    material.anisotropy.isEnabled = true;
    material.anisotropy.intensity = 0.75;
    material.anisotropy.direction.set(0, 1);
    return;
  }
  material.backFaceCulling = true;
  // Short of white, or the lamp at arm's length burns the weave off her chest.
  material.albedoColor = new Color3(0.62, 0.63, 0.63);
  // Her locks and folds are carved in this map: a little more of it than the bake measured.
  if (material.bumpTexture) material.bumpTexture.level = 1.15;
  if (material.name.includes("face")) {
    material.metallicF0Factor = 0.65;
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
