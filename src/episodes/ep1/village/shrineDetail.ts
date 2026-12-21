import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { LoadImage } from "@babylonjs/core/Misc/fileTools";
import type { Scene } from "@babylonjs/core/scene";
import { villageBrandTextureUrl, type VillageBrandId } from "@/shared/brandTextures";
import { uvPerMetre } from "./ShopDetailPass";

/**
 * The old shrine's roots, the forest's trunks and the straw people's clothes each have one baked picture for the
 * whole of them, which runs out at arm's length. Over it goes a scan's own grain at its real
 * size (tools/build-old-shrine-textures.mjs): bark, hand-woven cloth, pitted stone.
 */
interface Grain {
  readonly of: RegExp;
  readonly map: VillageBrandId;
  /** How often it repeats (m). */
  readonly size: number;
  /** How far it darkens and lightens the colour, and how deep its relief (0–1). */
  readonly tone: number;
  readonly relief: number;
}

const GRAINS: readonly Grain[] = [
  { of: /^M_flora_forest_tree_gn_(BarkB|CortexB)$/, map: "os_bark", size: 0.7, tone: 1, relief: 1 },
  // The roots before the doors have twice the paint of those behind, and half this size.
  { of: /^M_old_shrine_roots$/, map: "os_bark", size: 0.8, tone: 0.9, relief: 0.95 },
  { of: /^M_ting_mong_\w+_body$/, map: "os_cloth", size: 0.135, tone: 0.75, relief: 0.8 },
  { of: /^M_old_shrine_platform$/, map: "os_stone", size: 0.3, tone: 0.7, relief: 0.7 },
  { of: /^M_old_shrine_votive_\d$/, map: "os_stone", size: 0.11, tone: 0.6, relief: 0.6 },
];

/** What lies over a material, if anything does. */
export function shrineGrain(material: string): Grain | null {
  return GRAINS.find(({ of }) => of.test(material)) ?? null;
}

/** Red the colour, green the normal's x, blue its y: into Babylon's red, alpha and green. */
function packed(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    out[i] = rgba[i];
    out[i + 1] = rgba[i + 2];
    out[i + 2] = 128;
    out[i + 3] = rgba[i + 1];
  }
  return out;
}

function grainTexture(scene: Scene, map: VillageBrandId): Promise<RawTexture> {
  return new Promise((resolve, reject) => {
    LoadImage(
      villageBrandTextureUrl(map),
      (image) => {
        const size = image.width;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return reject(new Error("no 2d canvas"));
        context.drawImage(image, 0, 0);
        const texture = new RawTexture(
          packed(context.getImageData(0, 0, size, size).data),
          size,
          size,
          Constants.TEXTUREFORMAT_RGBA,
          scene,
          true,
          false,
          Texture.TRILINEAR_SAMPLINGMODE,
        );
        texture.name = `T_${map}`;
        texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
        texture.anisotropicFilteringLevel = 8;
        resolve(texture);
      },
      (message) => reject(new Error(message ?? map)),
      null,
    );
  });
}

/** Lays the grain over everything in `meshes` that has one. */
export async function layShrineGrain(scene: Scene, meshes: readonly AbstractMesh[]): Promise<void> {
  const worn = new Map<PBRMaterial, AbstractMesh>();
  for (const mesh of meshes)
    if (mesh.material instanceof PBRMaterial && !worn.has(mesh.material))
      worn.set(mesh.material, mesh);
  const shared = new Map<VillageBrandId, Promise<RawTexture>>();
  const views: Texture[] = [];
  scene.onDisposeObservable.addOnce(() => {
    for (const view of views) view.dispose();
    for (const texture of shared.values()) texture.then((t) => t.dispose()).catch(() => undefined);
  });
  await Promise.all(
    [...worn].map(async ([material, mesh]) => {
      const grain = shrineGrain(material.name);
      const density = grain && uvPerMetre([mesh]);
      if (!grain || !density) return;
      let pending = shared.get(grain.map);
      if (!pending) shared.set(grain.map, (pending = grainTexture(scene, grain.map)));
      const { _texture: picture } = await pending;
      if (!picture || scene.isDisposed) return;
      // A view of the one picture at this material's own repeat.
      const view = new Texture(null, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
      view._texture = picture;
      picture.incrementReferences();
      view.name = `T_${grain.map}_${material.name}`;
      view.wrapU = view.wrapV = Texture.WRAP_ADDRESSMODE;
      view.anisotropicFilteringLevel = 8;
      view.uScale = view.vScale = 1 / (density * grain.size);
      views.push(view);
      material.detailMap.texture = view;
      material.detailMap.diffuseBlendLevel = grain.tone;
      material.detailMap.roughnessBlendLevel = 0;
      material.detailMap.bumpLevel = grain.relief;
      material.detailMap.isEnabled = true;
    }),
  );
}
