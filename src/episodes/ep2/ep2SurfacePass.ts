import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import {
  dressWithDetail,
  LOOKS,
  shopMaterialKind,
  uvPerMetre,
  type Kind,
  type Look,
} from "@/episodes/ep1/village/ShopDetailPass";

/**
 * Episode 2's surfaces as Episode 1's village has them (the user, Dec 15, 2026: "Every props,
 * items texture must be realistic and detail. Make sure everything do not looks like cartoon",
 * "I want it to be consistent with episode 1"). The road, the pagoda and the scripture house
 * each run this on their loaded area before batching:
 *
 * - Every solid surface takes Episode 1's detail map for what it is made of (ShopDetailPass):
 *   the pores and sand of old lime on the stupas, the grain of the teak, the threads of the
 *   cloths, at each material's own real size. Up close a 1K map, or a flat colour, then keeps
 *   the grain a camera at arm's length expects.
 * - A few surfaces are retouched where their maps read as paint rather than as the thing:
 *   the stupas' limewash too white and its mould in hard black spots, the coffin shop's
 *   render and dado with blotches a metre wide, the coffins dark blobs.
 *
 * Light, water, sky, ground scans, plants, labels and the hands keep their own looks.
 */

/** Left as they are: what is not a solid surface, the ground and plants' leaf cards (scans that hold up), labels and printed faces, the branded bottles, Sora's own hands and things. Tree bark & stumps pass through to get crisp close-up wood/bark micro-detail. */
const AS_IS =
  /^(ep2_road_brand_|ep2_vault_brand_|ep2real_|M_ep2_brand_|M_ep2_painted_|M_ep2_ritual_packs|M_ep2_roadblock_beam|M_ep2_shop_pbr_|M_ep2_road_real_|M_ep2_road_(floor|road|ditch|yard|ground_blend)$|sora_|chea_|M_held_letter|M_sketchbook|pagoda_moon|vault_moonbeam)|puddle|pond_surface|pond_scum|_void$|_wick$|flame|glow|bulb|glass|water|M_ep2_bottle|Pret_hair|funeral_photo$|yantra|sign_face|label|_lbl_|grass|dandelion|celandine|leaves|leaf_|fern|moss|litter|ground|earth|_mud|soil|_path$|vault_yard|vault_floor$|_tea$|vault_egg|rice|buddha_reclining_baked|_skin$|lotus_(petal|calyx|stem)|foliage|flora_.*(leaf|leaves|frond|needle|vine|petal|flower|branch_card|foliage|canopy)/i;

/** Episode 2's own names: what each is made of, ahead of Episode 1's rules (the first that matches). */
const MADE_OF: readonly [RegExp, Kind][] = [
  [/lacquer|porcelain|bucket_yellow/i, "glaze"],
  [
    /silver|gilt$|_galv$|_burner$|coffin_gold|joss_gold|joss_silver|temple_gilt|roadblock_(drum|wire)/i,
    "metal",
  ],
  [
    /^stupa_|_stone$|^Finial_Mats|^stone_\d+$|^M_ep2_(stone|carved|column|chalk|plaster|soot|termite|tiles|sala_tiles|terracotta|red$|gate_|vault_(plaster|tiles|clay|memory$|ash)|temple_(laterite|sandstone|limewash|brick|floor|tiles)|stupa_wall_|roadblock_(masonry|laterite))|^M_ep2_road_(render|dado|laterite|plaster_warm|shrine_tile)|^M_ep2_(shop|home)_.*(stucco|plaster|brick|tile|plinth|footing|sandstone)|colonial_(plinth|terracotta)/i,
    "stone",
  ],
  [
    /^M_ep2_(bark|post|boards|teak|monk_seat|sala_timber|memory_teak|vault_(teak|bark|floorboards|shutter)|temple_(soot_teak|roots))|^M_memory_teak|^M_ep2_(shop|home)_.*(planks|posts|shutter|deck|timber|valance|boards|wood|stilt|bamboo)|road_(pole|bark|coffin_(pine|white|wood)|coil_brown|incense_stick|shrine_wood|shrine_planks)|colonial_(trim|shutter|weatherboard|room_boards)|dead_tree_trunk|tree_stump|root_cluster|^M_flora_.*(bark|trunk|stem|wood|root)/i,
    "wood",
  ],
  [
    /^harvest_.*(wrap|shirt|cloth)|curtain|mosquito_net|sarong|krama|_linen$|white_cloth|_rag$|cotton|doll_cloth|image_cloth|dusty_silk|road_(joss|saffron|maroon_robe|tape|croc_flag|khmer_tribute)|temple_(altar_red|cord)|manuscript_cloth/i,
    "cloth",
  ],
  [/_mat$|garland|palm_leaf|bamboo_easel/i, "weave"],
  [/bone_old|beeswax|candle_red|temple_wax|marigold|jasmine|lotus_pink|banana_leaf/i, "skin"],
];

/** What a material is made of, or null where it keeps its look as it is. */
export function ep2MaterialKind(name: string, metallic = 0): Kind | null {
  if (AS_IS.test(name)) return null;
  for (const [test, kind] of MADE_OF) if (test.test(name)) return kind;
  return shopMaterialKind(name, metallic);
}

/** Where Episode 2 asks a little more of a kind than Episode 1's shops do. */
function lookFor(material: PBRMaterial, kind: Kind): Look {
  const look = LOOKS[kind];
  // Episode 1-style sculpted 2K Khmer stupas: crisp limestone pores & weathered limewash grain up close!
  if (/^stupa_/.test(material.name)) return { size: 0.34, albedo: 0.76, rough: 0.84, bump: 1.0 };
  // Piers and carved images: broader lime grain.
  if (/_stone$|^Finial_Mats/.test(material.name))
    return { size: 0.6, albedo: 0.9, rough: 0.75, bump: 1 };
  // Bark & forest trunks: deep close-up relief so night lantern light reads every fissure.
  if (/bark|trunk|stump|root/i.test(material.name))
    return { ...look, size: 0.36, albedo: 0.72, rough: 0.78, bump: 1 };
  return look;
}

interface Retouch {
  /** Multiplies the material's colour. */
  tint?: readonly [number, number, number];
  /** Sets its roughness. */
  rough?: number;
  /** Metres one repeat of its own maps covers, whatever its UVs. */
  tile?: number;
  /** A lacquer's or a glaze's thin wet coat over the colour (its strength, 0–1). */
  coat?: number;
  /** How much of its maps' light-and-dark to keep (0–1), drawn in toward a mid lime grey. */
  soften?: number;
}

const RETOUCH: readonly [RegExp, Retouch][] = [
  // Episode 1 sculpted 2K stupas keep their crisp high-contrast lichen, moss & weathered limewash (balanced under close lantern!).
  [/^stupa_/, { tint: [0.88, 0.86, 0.81] }],
  [/^gallery_pier|^sema_stone|^Finial_Mats/, { tint: [0.8, 0.77, 0.7], soften: 0.55 }],
  [
    /^(spirit_house_.*_stone|guardian_.*_stone|image_(whole|worn|headless)_stone)$/,
    { soften: 0.65 },
  ],
  [/^M_ep2_(stone_mould_|gate_mould_|stone_burnt|vault_plaster)/, { soften: 0.6 }],
  // The coffin shop's render and dado: blotches a hand wide, not a metre.
  [/^M_ep2_road_render$/, { tile: 1.5, soften: 0.7 }],
  [/^M_ep2_road_dado$/, { tile: 1.2, tint: [1, 0.86, 0.84], soften: 0.7 }],
  // Old bone left on the stupas' terraces: ivory gone brown, dry and porous, not brown plastic.
  [/^M_ep2_bone_old$/, { tint: [1.45, 1.4, 1.3], rough: 0.86 }],
  // The black lacquer chests: worn to brown at the edges, not a void.
  [/^M_ep2_vault_lacquer_black$/, { tint: [2.4, 2.1, 1.9], rough: 0.42, coat: 0.35 }],
  // Sok Heng's Khmer coffins: varnished Beng/Thnong hardwood & painted white-and-gold Khmer wood,
  // with subtle satin sheen that catches the lantern without reading as glossy plastic.
  [/^M_ep2_road_coffin_lacquer$/, { tint: [1.55, 1.35, 1.28], rough: 0.46, coat: 0.45 }],
  [/^M_ep2_road_coffin_wood$/, { tint: [1.28, 1.16, 1.08], rough: 0.52, coat: 0.32 }],
  [/^M_ep2_road_coffin_white$/, { tint: [0.84, 0.81, 0.76], rough: 0.68 }],
  [/^M_ep2_road_plaster_warm$/, { tile: 1.5, soften: 0.72 }],
  // The stilt houses' limewash peeled in flakes a hand or two wide, not in camouflage.
  [/^M_ep2_colonial_weatherboard$/, { tile: 1.5, soften: 0.65 }],
  // The banyans' aerial roots: the scan's bark is near white, birch under the moon; weathered
  // grey-brown, as the fig's roots are where they hang in the wet.
  [/^M_flora_forest_banyan_BanyanTreeBark$/, { tint: [0.62, 0.58, 0.52] }],
];

/** Linear luminance the softened maps are drawn in toward (a weathered lime grey). */
const LIME_MID = 0.15;

/**
 * Draws a material's light and dark in toward a mid grey after its maps and detail are laid,
 * keeping each pixel's hue: black mould crust lifts to a damp grey, bare lime settles to an
 * old one. `keep` is how much of the contrast is left.
 */
class SoftenedSurface extends MaterialPluginBase {
  constructor(
    material: PBRMaterial,
    private readonly keep: number,
  ) {
    super(material, "Ep2SoftenedSurface", 170, {});
    this.doNotSerialize = true;
    this._enable(true);
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "Ep2SoftenedSurface";
  }

  override getCustomCode(type: string, language: ShaderLanguage) {
    if (type !== "fragment") return null;
    // Babylon first asks from inside the base constructor, for the hook names only, before
    // `keep` is set; the code itself is read again when the shader is built.
    const keep = (this.keep ?? 1).toFixed(3);
    const mid = LIME_MID.toFixed(3);
    return {
      CUSTOM_FRAGMENT_UPDATE_ALPHA:
        language === ShaderLanguage.WGSL
          ? `
          let softL = dot(surfaceAlbedo, vec3f(0.2126, 0.7152, 0.0722));
          let softT = ${mid} + (softL - ${mid}) * ${keep};
          surfaceAlbedo = clamp(surfaceAlbedo * (softT / max(softL, 0.004)), vec3f(0.0), vec3f(1.0));
          `
          : `
          float softL = dot(surfaceAlbedo, vec3(0.2126, 0.7152, 0.0722));
          float softT = ${mid} + (softL - ${mid}) * ${keep};
          surfaceAlbedo = clamp(surfaceAlbedo * (softT / max(softL, 0.004)), vec3(0.0), vec3(1.0));
          `,
    };
  }
}

/** The materials the container's meshes wear, each with the meshes that wear it. */
function materialsOf(container: AssetContainer): Map<PBRMaterial, AbstractMesh[]> {
  const found = new Map<PBRMaterial, AbstractMesh[]>();
  for (const mesh of container.meshes) {
    const material = mesh.material;
    if (!(material instanceof PBRMaterial) || !mesh.getTotalVertices()) continue;
    const list = found.get(material);
    if (list) list.push(mesh);
    else found.set(material, [mesh]);
  }
  return found;
}

/** The material's own maps, read on the first UV set. */
function ownMaps(material: PBRMaterial): Texture[] {
  const maps: (BaseTexture | null)[] = [
    material.albedoTexture,
    material.bumpTexture,
    material.metallicTexture,
    material.ambientTexture,
  ];
  return maps.filter((map): map is Texture => map instanceof Texture);
}

/** Lays `tile` metres a repeat on `maps` (each a copy, so no other material shares the change). */
function retile(material: PBRMaterial, density: number, tile: number): void {
  const repeat = 1 / (density * tile);
  const swap = (map: Texture | null): Texture | null => {
    if (!map) return null;
    const own = map.clone();
    own.uScale = own.vScale = repeat;
    own.wrapU = own.wrapV = Texture.WRAP_ADDRESSMODE;
    return own;
  };
  if (material.albedoTexture instanceof Texture)
    material.albedoTexture = swap(material.albedoTexture);
  if (material.bumpTexture instanceof Texture) material.bumpTexture = swap(material.bumpTexture);
  if (material.metallicTexture instanceof Texture)
    material.metallicTexture = swap(material.metallicTexture);
}

function retouch(materials: ReadonlyMap<PBRMaterial, readonly AbstractMesh[]>): number {
  let done = 0;
  for (const [material, meshes] of materials) {
    const fix = RETOUCH.find(([test]) => test.test(material.name))?.[1];
    if (!fix) continue;
    done++;
    if (fix.tile && ownMaps(material).length) {
      const density = uvPerMetre(meshes);
      if (density) retile(material, density, fix.tile);
    }
    if (fix.tint) material.albedoColor.multiplyInPlace(Color3.FromArray(fix.tint));
    if (fix.rough !== undefined) material.roughness = fix.rough;
    if (fix.soften !== undefined && !material.pluginManager?.getPlugin("Ep2SoftenedSurface"))
      new SoftenedSurface(material, fix.soften);
    if (fix.coat) {
      material.clearCoat.isEnabled = true;
      material.clearCoat.intensity = fix.coat;
      material.clearCoat.roughness = 0.28;
    }
  }
  return done;
}

/** Dresses a loaded Episode 2 area's surfaces (call before batching). Returns how many materials it touched. */
export function applyEp2SurfacePass(scene: Scene, container: AssetContainer): number {
  const materials = materialsOf(container);
  const retouched = retouch(materials);
  // Balance baked 2K roadside grass materials for moody night-lit tropical tones (not glowing!).
  for (const material of materials.keys()) {
    if (!/^M_flora_grass_/i.test(material.name)) continue;
    material.albedoColor.set(0.76, 0.84, 0.7);
    if (material.albedoTexture) material.albedoTexture.level = 1.12;
    material.directIntensity = 1.35;
    material.environmentIntensity = 0.55;
    material.roughness = 0.56;
  }
  const dressed = dressWithDetail(
    scene,
    materials,
    (material) =>
      ep2MaterialKind(material.name, material.metallicTexture ? 0 : (material.metallic ?? 0)),
    lookFor,
  );
  if (import.meta.env.DEV)
    console.info(`[Ep2Surface] ${dressed} materials given their detail, ${retouched} retouched`);
  return dressed + retouched;
}
