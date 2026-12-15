import { Constants } from "@babylonjs/core/Engines/constants";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { LoadImage } from "@babylonjs/core/Misc/fileTools";
import type { Scene } from "@babylonjs/core/scene";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/**
 * Every prop in the road's eight shops, the shops themselves and their goods keep their own
 * textures, laid as before (the user, Dec 11, 2026: "improve all of them texture to be more
 * detail and realistic ... You don't have to relocate anything"). Over each goes a detail map
 * (tools/build-shop-detail-textures.mjs) for what it is made of: the grain and dents of wood,
 * the scratches and pitting of metal, the strips of a basket, the threads of cloth, the pores
 * of plaster and fired clay, the scuffs and dust on glaze and paint, the fibres of paper, the
 * pores of fruit and leather. Each repeats at its own real size, whatever the prop's UVs: a 1K
 * scan stretched over a crate, or a shop wall's world-metre tiling.
 */

export type Kind = "wood" | "metal" | "weave" | "cloth" | "stone" | "glaze" | "paper" | "skin";

export interface Look {
  /** How often the tile repeats, in metres. */
  size: number;
  /** How far the tile darkens and lightens the colour (0–1). */
  albedo: number;
  /** How far it roughens and polishes (0–1). */
  rough: number;
  /** How deep its relief (0–1). */
  bump: number;
}

export const LOOKS: Readonly<Record<Kind, Look>> = {
  wood: { size: 0.34, albedo: 0.85, rough: 0.8, bump: 0.9 },
  metal: { size: 0.24, albedo: 0.75, rough: 1, bump: 0.7 },
  weave: { size: 0.15, albedo: 0.75, rough: 0.6, bump: 0.9 },
  cloth: { size: 0.075, albedo: 0.6, rough: 0.5, bump: 0.8 },
  stone: { size: 0.45, albedo: 0.85, rough: 0.7, bump: 1 },
  glaze: { size: 0.22, albedo: 0.55, rough: 1, bump: 0.4 },
  paper: { size: 0.18, albedo: 0.65, rough: 0.5, bump: 0.55 },
  skin: { size: 0.06, albedo: 0.6, rough: 0.8, bump: 0.7 },
};

/** Light, glass, water, what is not a solid at all, and what the shop props pass made with its own maps: left as it is. */
const AS_IS =
  /^M_sp_|__GLTFLoader|glass|bulb|glow|fluoro|mirror|wire|_led|crt|water|broth|flame|foliage|flora|grass|banana_clump|fern|shrub|shadow|cobweb|static|screen|smoke|_fx|sky|light/i;

/** What a material is made of, by its name: the first that matches. */
const MADE_OF: readonly [RegExp, Kind][] = [
  [
    /sign_|stoneware|porcelain|enamel|glaze|plastic|rubber|tire|tyre|japanned|lacquer|goods_gloss|red_prop|noodle_|charcoal|moto_/i,
    "glaze",
  ],
  [/news|poster|label|card|carton|tissue|paper|calendar|book|ledger|goods_matte/i, "paper"],
  [
    /iron|steel|brass|bronze|copper|chrome|metal|_tin\b|tin_|oil_tin|can_rusted|oil_can|caltex|hardware|Material\.01[23]/i,
    "metal",
  ],
  [/bamboo|basket|wicker|rattan|thatch|kantel|hemp|rope|bristle|straw/i, "weave"],
  [
    /krama|towel|cotton|silk|cloth|linen|lambert1|blue_prop|hessian|sack|velvet|thread|rag/i,
    "cloth",
  ],
  [
    /leather|food_|onion|ginger|lime|apple|pear|pomegranate|meat|fish|fruit|banana|marigold|leaf|incense|beeswax|wax/i,
    "skin",
  ],
  [
    /brick|plaster|concrete|clay|tile|render|stone|rock|granite|sandstone|hearth|Scene_-_Root|Jar|Cooking_pot|terracotta|laterite/i,
    "stone",
  ],
  [
    /wood|teak|plank|post|deck|table|stool|crate|bucket|ladder|shutter|bark|board|barrel|spoon|bowl|hammer|axe|broom|bookshelf|butcher|cutting|beam|door/i,
    "wood",
  ],
];

/** The kind of stuff a material is, or null where it keeps its look as it is. */
export function shopMaterialKind(name: string, metallic = 0): Kind | null {
  if (AS_IS.test(name)) return null;
  for (const [test, kind] of MADE_OF) if (test.test(name)) return kind;
  return metallic > 0.5 ? "metal" : null;
}

/** The shops' own pieces and what is kept in them, by name. */
const SHOP_PIECE =
  /^(vroad_shop_|vroad_goods|r6_shop|r6_(noodle|barber|moto|grocery|salon|dentist|outpost|tv|coffee)|vreal_noodle)/;
/** A shop's shell, which marks out the room its loose props stand in. */
const SHELL = /^vroad_shop_(\d)_(walls|deck|posts|brick|bamboo_wall|plaster)/;

/** The materials of everything in the shops. */
function shopMaterials(container: AssetContainer): Map<PBRMaterial, AbstractMesh[]> {
  const rooms = new Map<string, { lo: Vector3; hi: Vector3 }>();
  for (const mesh of container.meshes) {
    const shell = SHELL.exec(mesh.name);
    if (!shell || !mesh.getTotalVertices()) continue;
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    const room = rooms.get(shell[1]);
    if (!room) rooms.set(shell[1], { lo: box.minimumWorld.clone(), hi: box.maximumWorld.clone() });
    else {
      room.lo.minimizeInPlace(box.minimumWorld);
      room.hi.maximizeInPlace(box.maximumWorld);
    }
  }
  const inside = (mesh: AbstractMesh): boolean => {
    mesh.computeWorldMatrix(true);
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    for (const room of rooms.values())
      if (
        lo.x >= room.lo.x - 0.5 &&
        hi.x <= room.hi.x + 0.5 &&
        lo.z >= room.lo.z - 1.5 &&
        hi.z <= room.hi.z + 1.5 &&
        lo.y >= room.lo.y - 0.3
      )
        return true;
    return false;
  };
  const found = new Map<PBRMaterial, AbstractMesh[]>();
  for (const mesh of container.meshes) {
    const material = mesh.material;
    if (!(material instanceof PBRMaterial) || !mesh.getTotalVertices()) continue;
    if (!SHOP_PIECE.test(mesh.name) && !inside(mesh)) continue;
    const list = found.get(material);
    if (list) list.push(mesh);
    else found.set(material, [mesh]);
  }
  // Whatever else in the level wears the same material wears the same detail: its UVs count.
  for (const mesh of container.meshes) {
    const list = mesh.material instanceof PBRMaterial ? found.get(mesh.material) : undefined;
    if (list && !list.includes(mesh)) list.push(mesh);
  }
  return found;
}

/** How many UV units a metre of the material's surface takes (the middle of a sample). */
export function uvPerMetre(meshes: readonly AbstractMesh[]): number | null {
  const ratios: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  for (const mesh of meshes) {
    const points = mesh.getVerticesData(VertexBuffer.PositionKind);
    const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
    const indices = mesh.getIndices();
    if (!points || !uvs || !indices || indices.length < 3) continue;
    const world = mesh.computeWorldMatrix(true);
    const triangles = indices.length / 3;
    const step = Math.max(1, Math.floor(triangles / 60));
    for (let t = 0; t < triangles; t += step) {
      for (let e = 0; e < 3; e++) {
        const i = indices[t * 3 + e];
        const j = indices[t * 3 + ((e + 1) % 3)];
        Vector3.TransformCoordinatesFromFloatsToRef(
          points[i * 3],
          points[i * 3 + 1],
          points[i * 3 + 2],
          world,
          a,
        );
        Vector3.TransformCoordinatesFromFloatsToRef(
          points[j * 3],
          points[j * 3 + 1],
          points[j * 3 + 2],
          world,
          b,
        );
        const metres = Vector3.Distance(a, b);
        const uv = Math.hypot(uvs[i * 2] - uvs[j * 2], uvs[i * 2 + 1] - uvs[j * 2 + 1]);
        if (metres > 0.002 && uv > 1e-5) ratios.push(uv / metres);
      }
    }
    if (ratios.length > 900) break;
  }
  if (ratios.length < 6) return null;
  ratios.sort((x, y) => x - y);
  return ratios[Math.floor(ratios.length / 2)];
}

/**
 * Turns a painted set (red colour, green height, blue roughness) into Babylon's detail map:
 * red colour, green the normal's y, blue roughness, alpha the normal's x.
 */
export function packDetail(rgba: Uint8ClampedArray, size: number, strength = 6): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const h = (x: number, y: number) =>
    rgba[((((y % size) + size) % size) * size + (((x % size) + size) % size)) * 4 + 1] / 255;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let nx = (h(x - 1, y) - h(x + 1, y)) * strength;
      let ny = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      nx /= l;
      ny /= l;
      out[i] = rgba[i];
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = rgba[i + 2];
      out[i + 3] = Math.round((nx * 0.5 + 0.5) * 255);
    }
  return out;
}

/** The packed detail for a kind, read once per scene. */
function detailFor(
  scene: Scene,
  kind: Kind,
  made: Map<Kind, Promise<RawTexture>>,
): Promise<RawTexture> {
  let pending = made.get(kind);
  if (pending) return pending;
  pending = new Promise<RawTexture>((resolve, reject) => {
    LoadImage(
      villageBrandTextureUrl(`sd_${kind}` as VillageBrandId),
      (image) => {
        const size = image.width;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return reject(new Error("no 2d canvas"));
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, size, size).data;
        const texture = new RawTexture(
          packDetail(pixels, size),
          size,
          size,
          Constants.TEXTUREFORMAT_RGBA,
          scene,
          true,
          false,
          Texture.TRILINEAR_SAMPLINGMODE,
        );
        texture.name = `T_shop_detail_${kind}`;
        texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
        texture.anisotropicFilteringLevel = 4;
        resolve(texture);
      },
      (message) => reject(new Error(message ?? `sd_${kind}`)),
      null,
    );
  });
  made.set(kind, pending);
  return pending;
}

/** Lays the detail over every shop material. Returns how many it dresses. */
export function applyShopDetailPass(scene: Scene, container: AssetContainer): number {
  return dressWithDetail(scene, shopMaterials(container), (material) =>
    shopMaterialKind(material.name, material.metallic ?? 0),
  );
}

/**
 * Lays Episode 1's detail maps over `materials`: each takes the tile `kindOf` names for it
 * (null leaves it as it is) at its own real size, `look` adjusting the kind's usual strength.
 * Episode 2's scenes dress their own surfaces with the same tiles (ep2SurfacePass.ts).
 * Returns how many materials it dresses.
 */
export function dressWithDetail(
  scene: Scene,
  materials: ReadonlyMap<PBRMaterial, readonly AbstractMesh[]>,
  kindOf: (material: PBRMaterial) => Kind | null,
  look: (material: PBRMaterial, kind: Kind) => Look = (_material, kind) => LOOKS[kind],
): number {
  const made = new Map<Kind, Promise<RawTexture>>();
  const kept: Texture[] = [];
  let dressed = 0;
  for (const [material, meshes] of materials) {
    const kind = kindOf(material);
    if (!kind || material.detailMap.isEnabled) continue;
    const density = uvPerMetre(meshes);
    if (!density) continue;
    const { size, albedo, rough, bump } = look(material, kind);
    const repeat = 1 / (density * size);
    dressed++;
    detailFor(scene, kind, made)
      .then((shared) => {
        if (!scene.materials.includes(material) || !shared._texture) return;
        // A view of the one GPU texture at this material's own repeat (a RawTexture's clone
        // would make a second texture and throw it away).
        const map = new Texture(null, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
        map._texture = shared._texture;
        shared._texture.incrementReferences();
        map.name = `${shared.name}_${material.name}`;
        map.wrapU = map.wrapV = Texture.WRAP_ADDRESSMODE;
        map.anisotropicFilteringLevel = 4;
        map.uScale = map.vScale = repeat;
        kept.push(map);
        material.detailMap.texture = map;
        material.detailMap.diffuseBlendLevel = albedo;
        material.detailMap.roughnessBlendLevel = rough;
        material.detailMap.bumpLevel = bump;
        material.detailMap.isEnabled = true;
      })
      .catch((error: unknown) => console.warn("[ShopDetailPass]", error));
  }
  scene.onDisposeObservable.addOnce(() => {
    for (const map of kept) map.dispose();
    for (const pending of made.values())
      pending.then((shared) => shared.dispose()).catch(() => undefined);
  });
  return dressed;
}
