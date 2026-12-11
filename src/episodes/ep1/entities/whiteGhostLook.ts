import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

/**
 * The white-dress woman's own surface (`white_ghost.glb`): the stained cloth, the cracked
 * white face and the combed black hair are all in her baked maps, so the material only passes
 * them through. She gives off no light of her own, and takes very little from the sky: she is
 * a shape in the dark until a lamp or lightning finds her.
 */
export function wearWhiteGhostLook(material: PBRMaterial, sky = 0.22): void {
  material.emissiveColor = Color3.Black();
  material.metallic = 0;
  material.roughness = 1;
  material.environmentIntensity = sky;
  material.enableSpecularAntiAliasing = true;
  material.maxSimultaneousLights = 8;
  // Water shine on hair this black turns it grey at full strength.
  material.metallicF0Factor = 0.65;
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
  // Short of white, or the lamp at arm's length burns the weave off her chest.
  material.albedoColor = new Color3(0.62, 0.63, 0.63);
  material.backFaceCulling = true;
  // Her locks and folds are carved in this map: a little more of it than the bake measured.
  if (material.bumpTexture) material.bumpTexture.level = 1.15;
}
