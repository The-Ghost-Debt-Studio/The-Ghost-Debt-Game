import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { studioBrandTextureUrl, type StudioBrandId } from "../prologue/StudioKhmerLabels";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";

/**
 * 2048×2048 replacement shop goods atlas matching tools/areas/shop_goods.py
 * (32 WRAP + 32 FACE cells), populated with real 1990s–2000s Cambodian and
 * non-Thai regional product packaging.
 */
export const VILLAGE_SHOP_GOODS_ATLAS_URL =
  "assets/ep1/village-brands/T_village_shop_goods_real.webp";

/**
 * Individual real 1990s–2000s Cambodian & non-Thai brand textures exported by
 * tools/build-village-taxi-brands.mjs into public/assets/ep1/village-brands/.
 *
 * STRICT ZERO-THAILAND POLICY: every brand here is Cambodian or non-Thai
 * (Singapore, Malaysia, Vietnam, Indonesia, Hong Kong, China, Japan, UK, France).
 */
export const VILLAGE_BRAND_IDS = [
  "cambodia_1997_map",
  "cambodia_real_calendar",
  "cambodia_calendar_noodle",
  "cambodia_calendar_ep3_torn",
  "angkor_beer_label",
  "vital_water_label",
  "state_express_555",
  "marlboro_red",
  "tdk_cassette",
  "yeos_chrysanthemum",
  "brylcreem_label",
  "nivea_tin_lid",
  "nin_jiom_box",
  "nin_jiom_bottle",
  "panadol_box",
  "milo_tin_label",
  "knife_oil_label",
  "chinsu_chili_label",
  "coca_cola_label",
  "fanta_orange_label",
  "pearl_river_vinegar",
  "erguotou_rice_wine",
  "florida_water_label",
  "clinic_apothecary_a",
  "clinic_apothecary_b",
  "indomie_pack",
  "khong_guan_tin",
  "eveready_battery",
  "castrol_2t_tin",
  "khmer_books_atlas",
  "real_books_atlas_a",
  "real_books_atlas_b",
  "real_book_pages",
  "peang_glaze_bc",
  "peang_glaze_n",
  "lotus_petal_bc",
  "lotus_petal_n",
  "enamel_pot_clean",
  "krama_check_red",
  "paper_fiber_n",
  "kanha_drawing_real",
  "kanha_torn_half_real",
  "mak_yey_note_real",
  "old_document_real",
  "jar_martaban_bc",
  "jar_martaban_n",
  "jar_martaban_orm",
  "jar_ochre_bc",
  "jar_ochre_n",
  "jar_ochre_orm",
  "jar_stone_bc",
  "jar_stone_n",
  "jar_stone_orm",
  "kanha_photo_real",
  "doorway_photo_bc",
  "comb_wood_bc",
  "comb_wood_n",
  "shower_jar_real_bc",
  "shower_jar_real_n",
  "aged_cotton_linen_bc",
  "aged_cotton_linen_n",
  "khmer_hol_silk_bc",
  "khmer_hol_silk_n",
  "khmer_terracotta_bc",
  "khmer_terracotta_n",
  "aged_brass_patina_bc",
  "aged_brass_patina_n",
  "khmer_lacquer_bc",
  "khmer_lacquer_n",
  "woven_rattan_bc",
  "woven_rattan_n",
  "hearth_ash_bc",
  "hearth_ash_n",
  "forged_iron_bc",
  "forged_iron_n",
  "carved_granite_bc",
  "carved_granite_n",
  "hemp_rope_bc",
  "hemp_rope_n",
  "stoneware_bowl_bc",
  "stoneware_bowl_n",
  "weathered_terracotta_bc",
  "weathered_terracotta_n",
  "weathered_sandstone_bc",
  "weathered_sandstone_n",
  "gate_concrete_plaster_bc",
  "gate_concrete_plaster_n",
  "gate_ochre_brick_bc",
  "gate_ochre_brick_n",
  "gate_clay_tiles_bc",
  "gate_clay_tiles_n",
  "gate_aged_hardwood_bc",
  "gate_aged_hardwood_n",
  "gate_painted_iron_bc",
  "gate_painted_iron_n",
  "moto_red_metal_bc",
  "moto_red_metal_n",
  "moto_blue_metal_bc",
  "moto_blue_metal_n",
  "noodle_pack_indomie_bc",
  "noodle_pack_haohao_bc",
  "noodle_pack_n",
  "indomie_carton_box",
  "haohao_carton_box",
  "kuyteav_broth_bc",
  "kuyteav_broth_n",
  "sign_angkor_beer",
  "sign_coca_cola",
  "sign_castrol_2t",
  "sign_shell_ngk",
  "sign_indomie_haohao",
  "sign_colgate_panadol",
  "sign_tiger_eagle",
  "sign_milo_nescafe",
  "prop_rosewood_lacquer_bc",
  "prop_rosewood_lacquer_n",
  "prop_teak_aged_bc",
  "prop_teak_aged_n",
  "prop_leather_ledger_bc",
  "prop_leather_ledger_n",
  "prop_radio_grille_bc",
  "prop_radio_grille_n",
  "prop_laterite_rock_bc",
  "prop_laterite_rock_n",
  "prop_cotton_skein_bc",
  "prop_cotton_skein_n",
  "prop_paper_fiber_n",
  "prop_dark_iron_bc",
  "prop_dark_iron_n",
  "prop_antique_brass_bc",
  "prop_antique_brass_n",
  "prop_betel_leaf_bc",
  "prop_betel_leaf_n",
  "prop_marigold_petal_bc",
  "prop_marigold_petal_n",
  "barrel_lock_wheel_bc",
  "barrel_lock_wheel_n",
  "barrel_lock_wheel_orm",
  "barrel_lock_guard_bc",
  "barrel_lock_guard_n",
  "barrel_lock_guard_orm",
  "radio_national_dial_bc",
  "radio_national_badge_bc",
  "radio_backpanel_bc",
  "caltex_kerosene_tin_bc",
  "caltex_kerosene_tin_n",
  "pencil_staedtler_bc",
  "ledger_kerosene_spread_bc",
  "hall_clock_dial_bc",
  "hall_clock_dial_n",
  "hall_clock_dial_orm",
  "hall_clock_sky_bc",
  "hall_clock_glass_bc",
  "gramophone_hmv_plaque_bc",
  "gramophone_record_bc",
  "gramophone_record_n",
  "gramophone_governor_bc",
  "gramophone_governor_n",
  "sok_journal_a_bc",
  "sok_journal_b_bc",
  "khmer_bronze_token_bc",
  "khmer_bronze_token_n",
  "sok_seal_map_bc",
  "sok_seal_map_n",
  "sok_seal_map_r",
  "incense_collar_khmer_bc",
  "caltex_oil_bottle_label_bc",
  "bamboo_culm_bc",
  "bamboo_culm_n",
  "banana_leaf_bc",
  "banana_leaf_n",
  "brushed_steel_bc",
  "brushed_steel_n",
  "haunt_ward_post_bark_bc",
  "haunt_ward_post_bark_n",
  "haunt_thorny_bamboo_culm_bc",
  "haunt_thorny_bamboo_culm_n",
  "haunt_bamboo_sprig_bc",
  "haunt_bamboo_sprig_n",
  "haunt_shattered_glass_bc",
  "haunt_brass_chased_bc",
  "haunt_brass_chased_n",
  "fu_kantel_bc",
  "fu_kantel_n",
  "fu_cotton_bc",
  "fu_cotton_n",
  "fu_brocade_bc",
  "fu_brocade_n",
  "fu_wax_bc",
  "fu_wax_n",
  "fu_fringe_bc",
  "fu_fringe_n",
  "fu_marigold_bc",
  "fu_marigold_n",
  "fu_ash_bc",
  "fu_ash_n",
  "fu_lace_bc",
  "fu_lace_n",
  "fu_pennant_bc",
  "fu_pennant_n",
  "fu_joss_bc",
  "fu_joss_n",
  "fu_joss_e",
  "fu_smoke_bc",
  "fu_puff_bc",
  "al_ash_bc",
  "al_ash_n",
  "al_banana_bc",
  "al_brass_bc",
  "al_brass_n",
  "al_brass_r",
  "al_chased_bc",
  "al_chased_n",
  "al_chased_r",
  "al_clay_bc",
  "al_clay_n",
  "al_clay_r",
  "al_glass_bc",
  "al_lacquer_bc",
  "al_lacquer_n",
  "al_lacquer_r",
  "al_leaf_bc",
  "al_leaf_n",
  "al_leaf_r",
  "al_marks_bc",
  "al_orange_bc",
  "al_orange_n",
  "al_orange_r",
  "al_petal_bc",
  "al_petal_n",
  "al_petal_r",
  "al_photo_bc",
  "al_photo_n",
  "ruin_banana_peel_bc",
  "ruin_banana_peel_n",
  "ruin_banana_peel_r",
  "chanthou_tailor_slip_bc",
  "chanthou_tailor_slip_n",
  "chanthou_tailor_slip_r",
  "chanthou_silk_sash_bc",
  "chanthou_silk_sash_n",
  "chanthou_silk_sash_r",
  "chanthou_tally_ledger_bc",
  "chanthou_tally_ledger_n",
  "chanthou_tally_ledger_r",
  "chanthou_lacquer_box_bc",
  "chanthou_lacquer_box_n",
  "chanthou_lacquer_box_r",
  "chanthou_attic_tag_bc",
  "chanthou_attic_tag_n",
  "chanthou_attic_tag_r",
  "chanthou_trunk_note_bc",
  "chanthou_trunk_note_n",
  "chanthou_trunk_note_r",
  "chanthou_dummy_linen_bc",
  "chanthou_dummy_linen_n",
  "chanthou_dummy_linen_r",
  "chanthou_hol_silk_bc",
  "chanthou_hol_silk_n",
  "chanthou_hol_silk_r",
  "chanthou_wound_silk_bc",
  "chanthou_wound_silk_n",
  "chanthou_wound_silk_r",
  "chanthou_red_cord_bc",
  "chanthou_red_cord_n",
  "chanthou_red_cord_r",
  "chanthou_cursed_cloth_bc",
  "chanthou_cursed_cloth_n",
  "chanthou_cursed_cloth_r",
  "chanthou_ward_slip_bc",
  "chanthou_ward_slip_n",
  "chanthou_ward_slip_r",
  "al_porcelain_bc",
  "al_porcelain_n",
  "al_porcelain_r",
  "al_rice_bc",
  "al_rice_n",
  "al_rice_r",
  "al_rosewood_bc",
  "al_rosewood_n",
  "al_rosewood_r",
  "al_satin_bc",
  "al_satin_n",
  "al_satin_r",
  "al_stalk_bc",
  "al_stalk_n",
  "al_stalk_r",
  "sh_bamboo_bc",
  "sh_bamboo_n",
  "sh_bamboo_r",
  "sh_betel_bc",
  "sh_betel_n",
  "sh_betel_r",
  "sh_brick_bc",
  "sh_brick_n",
  "sh_brick_r",
  "sh_coconut_bc",
  "sh_coconut_n",
  "sh_coconut_r",
  "sh_doll_bc",
  "sh_doll_n",
  "sh_doll_r",
  "sh_dryleaf_bc",
  "sh_dryleaf_n",
  "sh_dryleaf_r",
  "sh_feather_bc",
  "sh_feather_n",
  "sh_feather_r",
  "sh_gilt_bc",
  "sh_gilt_n",
  "sh_gilt_r",
  "sh_grey_bc",
  "sh_grey_n",
  "sh_grey_r",
  "sh_laterite_bc",
  "sh_laterite_n",
  "sh_laterite_r",
  "sh_lime_bc",
  "sh_lime_n",
  "sh_lime_r",
  "sh_marigold_bc",
  "sh_marigold_n",
  "sh_moss_bc",
  "sh_moss_n",
  "sh_moss_r",
  "sh_paver_bc",
  "sh_paver_n",
  "sh_paver_r",
  "sh_rag_bc",
  "sh_rag_n",
  "sh_red_bc",
  "sh_red_n",
  "sh_red_r",
  "sh_rust_bc",
  "sh_rust_n",
  "sh_rust_r",
  "sh_stem_bc",
  "sh_stem_n",
  "sh_stem_r",
  "sh_stemcut_bc",
  "sh_stemcut_n",
  "sh_stemcut_r",
  "sh_wax_bc",
  "sh_wax_n",
  "sh_wax_r",
  "al_tray_bc",
  "al_tray_n",
  "al_teak_bc",
  "al_teak_n",
  "al_teak_r",
  "vd_pole_bc",
  "vd_pole_n",
  "vd_pole_r",
  "vd_hardware_bc",
  "vd_hardware_n",
  "vd_hardware_r",
  "vd_tank_bc",
  "vd_tank_n",
  "vd_tank_r",
  "vd_glaze_bc",
  "vd_glaze_n",
  "vd_glaze_r",
  "vd_enamel_bc",
  "vd_enamel_n",
  "vd_enamel_r",
  "vd_whitewash_bc",
  "vd_whitewash_n",
  "vd_whitewash_r",
  "vd_concrete_bc",
  "vd_concrete_n",
  "vd_concrete_r",
  "vd_gatesteel_bc",
  "vd_gatesteel_n",
  "vd_gatesteel_r",
  "vd_render_bc",
  "vd_render_n",
  "vd_render_r",
  "vd_plank_bc",
  "vd_plank_n",
  "vd_plank_r",
  "vd_cord_bc",
  "vd_cord_n",
  "vd_cord_r",
  "vd_rope_bc",
  "vd_rope_n",
  "vd_rope_r",
  "vd_peel_bc",
  "vd_peel_n",
  "vd_peel_r",
  "vd_card_bc",
  "vd_card_n",
  "vd_card_r",
  "vd_plastic_bc",
  "vd_plastic_n",
  "vd_plastic_r",
  "vd_tin_bc",
  "vd_tin_n",
  "vd_tin_r",
  "vd_lacquer_bc",
  "vd_lacquer_n",
  "vd_lacquer_r",
  "vd_gilt_bc",
  "vd_gilt_n",
  "vd_gilt_r",
  "vd_post_bc",
  "vd_post_n",
  "vd_post_r",
  "vd_beam_bc",
  "vd_beam_n",
  "vd_beam_r",
  "vd_thatch_bc",
  "vd_thatch_n",
  "vd_thatch_r",
  "vp_board_bc",
  "vp_board_n",
  "vp_board_r",
  "vp_towel_bc",
  "vp_towel_n",
  "vp_towel_r",
  "vp_krama_bc",
  "vp_krama_n",
  "vp_krama_r",
  "vp_bowl_bc",
  "vp_bowl_n",
  "vp_bowl_r",
  "vp_lacquer_bc",
  "vp_lacquer_n",
  "vp_lacquer_r",
  "vp_velvet_bc",
  "vp_velvet_n",
  "vp_velvet_r",
  "vp_thread_bc",
  "vp_thread_n",
  "vp_thread_r",
  "vp_paint_bc",
  "vp_paint_n",
  "vp_paint_r",
  "vp_chrome_bc",
  "vp_chrome_n",
  "vp_chrome_r",
  "vp_china_bc",
  "vp_china_n",
  "vp_china_r",
  "vp_stave_bc",
  "vp_stave_n",
  "vp_stave_r",
  "vp_drum_red_bc",
  "vp_drum_red_n",
  "vp_drum_red_r",
  "vp_drum_blue_bc",
  "vp_drum_blue_n",
  "vp_drum_blue_r",
  "vd_bamboo_bc",
  "vd_bamboo_n",
  "vd_bamboo_r",
  "vd_hessian_bc",
  "vd_hessian_n",
  "vd_hessian_r",
  "vd_husk_bc",
  "vd_husk_n",
  "vd_husk_r",
  "vd_weave_bc",
  "vd_weave_n",
  "vd_weave_r",
  "vd_paddy_bc",
  "vd_paddy_n",
  "vd_paddy_r",
  "sd_wood",
  "sd_metal",
  "sd_weave",
  "sd_cloth",
  "sd_stone",
  "sd_glaze",
  "sd_paper",
  "sd_skin",
] as const;

export type VillageBrandId = (typeof VILLAGE_BRAND_IDS)[number];

export type Ep1BrandKey = VillageBrandId | StudioBrandId;

const VILLAGE_SET = new Set<string>(VILLAGE_BRAND_IDS);

export function villageBrandTextureUrl(id: VillageBrandId): string {
  return `assets/ep1/village-brands/${id}.webp`;
}

export function resolveEp1BrandUrl(id: Ep1BrandKey): string {
  return VILLAGE_SET.has(id)
    ? villageBrandTextureUrl(id as VillageBrandId)
    : studioBrandTextureUrl(id as StudioBrandId);
}

/**
 * Shared cache of PBRMaterials & Textures for real-branded 1990s–2000s props
 * across the Driving (Taxi) and Village scenes.
 */
export class Ep1BrandLibrary {
  private readonly textures = new Map<string, Texture>();
  private readonly materials = new Map<string, PBRMaterial>();
  private readonly plainMaterials = new Map<string, PBRMaterial>();

  constructor(
    private readonly scene: Scene,
    private readonly prefix: string,
    private readonly maxLights = 8,
  ) {}

  texture(id: Ep1BrandKey, invertY = true): Texture {
    const cacheKey = `${id}_${invertY ? "iy" : "ny"}`;
    const cached = this.textures.get(cacheKey);
    if (cached) return cached;
    const tex = new Texture(
      resolveEp1BrandUrl(id),
      this.scene,
      false,
      invertY,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.name = `${this.prefix}_tex_${id}`;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 4;
    this.textures.set(cacheKey, tex);
    return tex;
  }

  labelMaterial(
    id: Ep1BrandKey,
    opts?: {
      roughness?: number;
      metallic?: number;
      albedoScale?: number;
      clearCoat?: number;
      doubleSided?: boolean;
      invertY?: boolean;
    },
  ): PBRMaterial {
    const key = `${id}_${opts?.roughness ?? 0.45}_${opts?.metallic ?? 0}_${opts?.albedoScale ?? 0.92}_${opts?.doubleSided ? 1 : 0}_${(opts?.invertY ?? true) ? 1 : 0}`;
    const cached = this.materials.get(key);
    if (cached) return cached;
    const mat = new PBRMaterial(`${this.prefix}_mat_${id}`, this.scene);
    const scale = opts?.albedoScale ?? 0.92;
    mat.albedoTexture = this.texture(id, opts?.invertY ?? true);
    mat.albedoColor = new Color3(scale, scale, scale);
    mat.roughness = opts?.roughness ?? 0.46;
    mat.metallic = opts?.metallic ?? 0;
    mat.maxSimultaneousLights = this.maxLights;
    if (opts?.clearCoat && opts.clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = opts.clearCoat;
      mat.clearCoat.roughness = 0.25;
    }
    if (opts?.doubleSided) mat.backFaceCulling = false;
    this.materials.set(key, mat);
    return mat;
  }

  solid(name: string, hex: string, roughness: number, metallic = 0, alpha = 1): PBRMaterial {
    const key = `${hex.toLowerCase()}_${roughness}_${metallic}_${alpha}`;
    const cached = this.plainMaterials.get(key);
    if (cached) return cached;
    const mat = new PBRMaterial(`${this.prefix}_solid_${name}`, this.scene);
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.maxSimultaneousLights = this.maxLights;
    if (alpha < 1) {
      mat.alpha = alpha;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.backFaceCulling = false;
    }
    this.plainMaterials.set(key, mat);
    return mat;
  }

  dispose(): void {
    for (const m of this.materials.values()) m.dispose(false, false);
    for (const m of this.plainMaterials.values()) m.dispose(false, false);
    for (const t of this.textures.values()) t.dispose();
    this.materials.clear();
    this.plainMaterials.clear();
    this.textures.clear();
  }
}

/**
 * Replaces an authored PBRMaterial's albedo texture with a real .webp brand image
 * while preserving the material's existing UV `invertY` convention (glTF textures
 * use `invertY = false`). Returns true if the material was found and updated.
 */
export function swapMaterialAlbedoTexture(
  scene: Scene,
  materialName: string,
  textureUrl: string,
  opts?: {
    albedoColor?: Color3;
    roughness?: number;
    clearCoat?: number;
    anisotropy?: number;
    defaultInvertY?: boolean;
  },
): Texture | null {
  const mat = scene.getMaterialByName(materialName);
  if (!(mat instanceof PBRMaterial)) return null;
  const existing = mat.albedoTexture;
  const invertY = existing instanceof Texture ? existing.invertY : (opts?.defaultInvertY ?? false);
  const tex = new Texture(textureUrl, scene, false, invertY, Texture.TRILINEAR_SAMPLINGMODE);
  tex.name = `${materialName}_real_brand`;
  tex.anisotropicFilteringLevel = opts?.anisotropy ?? 4;
  if (existing instanceof Texture) {
    tex.wrapU = existing.wrapU;
    tex.wrapV = existing.wrapV;
    tex.uScale = existing.uScale;
    tex.vScale = existing.vScale;
    tex.uOffset = existing.uOffset;
    tex.vOffset = existing.vOffset;
  }
  mat.albedoTexture = tex;
  if (opts?.albedoColor) mat.albedoColor.copyFrom(opts.albedoColor);
  if (opts?.roughness !== undefined) mat.roughness = opts.roughness;
  if (opts?.clearCoat !== undefined) {
    mat.clearCoat.isEnabled = opts.clearCoat > 0;
    mat.clearCoat.intensity = opts.clearCoat;
    mat.clearCoat.roughness = 0.28;
  }
  return tex;
}

export interface PropBuilderContext {
  scene: Scene;
  lib: Ep1BrandLibrary;
  parent: TransformNode;
  meshes: Mesh[];
}

/**
 * Builds a realistic rectangular packaged box (e.g. cigarette pack, matchbox,
 * detergent box, medicine box, soap carton, tea carton) with solid box body and
 * crisp front + back (and optional top) real-brand graphic panels.
 */
export function addBrandedBoxProp(
  ctx: PropBuilderContext,
  opts: {
    name: string;
    brand: Ep1BrandKey;
    bodyHex: string;
    width: number;
    height: number;
    depth: number;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    rotX?: number;
    rotZ?: number;
    roughness?: number;
    topBrand?: Ep1BrandKey;
    sides?: "frontBack" | "top" | "allVertical";
  },
): Mesh[] {
  const created: Mesh[] = [];
  const { scene, lib, parent } = ctx;
  const body = CreateBox(
    opts.name,
    { width: opts.width, height: opts.height, depth: opts.depth },
    scene,
  );
  body.position.set(opts.x, opts.y + opts.height / 2, opts.z);
  if (opts.rotX) body.rotation.x = opts.rotX;
  if (opts.rotY) body.rotation.y = opts.rotY;
  if (opts.rotZ) body.rotation.z = opts.rotZ;
  body.material = lib.solid(`${opts.name}_body`, opts.bodyHex, opts.roughness ?? 0.56);
  body.parent = parent;
  body.isPickable = false;
  created.push(body);

  const labelMat = lib.labelMaterial(opts.brand, {
    roughness: opts.roughness ?? 0.48,
    albedoScale: 0.94,
  });
  const eps = 0.0006;
  const sides = opts.sides ?? "frontBack";

  if (sides === "frontBack" || sides === "allVertical") {
    for (const sign of [-1, 1]) {
      const face = CreatePlane(
        `${opts.name}_face_${sign > 0 ? "b" : "f"}`,
        { width: opts.width * 0.96, height: opts.height * 0.96 },
        scene,
      );
      face.parent = body;
      face.position.set(0, 0, sign * (opts.depth / 2 + eps));
      if (sign > 0) face.rotation.y = Math.PI;
      face.material = labelMat;
      face.isPickable = false;
      created.push(face);
    }
  }
  if (sides === "top" || opts.topBrand) {
    const topMat = opts.topBrand
      ? lib.labelMaterial(opts.topBrand, { roughness: opts.roughness ?? 0.48 })
      : labelMat;
    const top = CreatePlane(
      `${opts.name}_top`,
      { width: opts.width * 0.96, height: opts.depth * 0.96 },
      scene,
    );
    top.parent = body;
    top.position.set(0, opts.height / 2 + eps, 0);
    top.rotation.x = Math.PI / 2;
    top.material = topMat;
    top.isPickable = false;
    created.push(top);
  }
  ctx.meshes.push(...created);
  return created;
}

/**
 * Builds a realistic multi-part cylindrical bottle, jar, or metal tin with body,
 * tapered neck/shoulder, screw/crown cap, and upright outward-facing real-brand
 * wrap sleeve (`createLabelSleeve`).
 */
export function addBrandedBottleProp(
  ctx: PropBuilderContext,
  opts: {
    name: string;
    brand: Ep1BrandKey;
    bodyHex: string;
    capHex: string;
    radius: number;
    bodyHeight: number;
    neckHeight?: number;
    neckRadius?: number;
    capHeight?: number;
    capRadius?: number;
    labelFrac?: number;
    labelYFrac?: number;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    rotX?: number;
    rotZ?: number;
    bodyRoughness?: number;
    bodyMetallic?: number;
    bodyAlpha?: number;
    capMetallic?: number;
    lidBrand?: Ep1BrandKey;
  },
): Mesh[] {
  const created: Mesh[] = [];
  const { scene, lib, parent } = ctx;
  const body = CreateCylinder(
    opts.name,
    {
      diameter: opts.radius * 2,
      height: opts.bodyHeight,
      tessellation: 16,
    },
    scene,
  );
  body.position.set(opts.x, opts.y + opts.bodyHeight / 2, opts.z);
  if (opts.rotX) body.rotation.x = opts.rotX;
  if (opts.rotY) body.rotation.y = opts.rotY;
  if (opts.rotZ) body.rotation.z = opts.rotZ;
  body.material = lib.solid(
    `${opts.name}_body`,
    opts.bodyHex,
    opts.bodyRoughness ?? 0.24,
    opts.bodyMetallic ?? 0,
    opts.bodyAlpha ?? 1,
  );
  body.parent = parent;
  body.isPickable = false;
  created.push(body);

  const labelH = opts.bodyHeight * (opts.labelFrac ?? 0.62);
  const labelY = (opts.labelYFrac ?? 0) * opts.bodyHeight;
  const rSleeve = opts.radius + 0.0008;
  const sleeve = createLabelSleeve(`${opts.name}_label`, rSleeve, rSleeve, labelH, 18, scene);
  sleeve.parent = body;
  sleeve.position.y = labelY;
  sleeve.material = lib.labelMaterial(opts.brand, {
    roughness: 0.44,
    albedoScale: 0.94,
  });
  sleeve.isPickable = false;
  created.push(sleeve);

  let topY = opts.bodyHeight / 2;
  if (opts.neckHeight && opts.neckHeight > 0) {
    const neckR = opts.neckRadius ?? opts.radius * 0.42;
    const shoulder = CreateCylinder(
      `${opts.name}_shoulder`,
      {
        diameterBottom: opts.radius * 2,
        diameterTop: neckR * 2,
        height: opts.neckHeight * 0.55,
        tessellation: 16,
      },
      scene,
    );
    shoulder.parent = body;
    shoulder.position.y = topY + (opts.neckHeight * 0.55) / 2;
    shoulder.material = body.material;
    shoulder.isPickable = false;
    created.push(shoulder);
    topY += opts.neckHeight * 0.55;

    const neck = CreateCylinder(
      `${opts.name}_neck`,
      {
        diameter: neckR * 2,
        height: opts.neckHeight * 0.45,
        tessellation: 14,
      },
      scene,
    );
    neck.parent = body;
    neck.position.y = topY + (opts.neckHeight * 0.45) / 2;
    neck.material = body.material;
    neck.isPickable = false;
    created.push(neck);
    topY += opts.neckHeight * 0.45;
  }

  const capH = opts.capHeight ?? 0.014;
  const capR = opts.capRadius ?? (opts.neckRadius ?? opts.radius * 0.92) * 1.06;
  const cap = CreateCylinder(
    `${opts.name}_cap`,
    {
      diameter: capR * 2,
      height: capH,
      tessellation: 16,
    },
    scene,
  );
  cap.parent = body;
  cap.position.y = topY + capH / 2;
  cap.material = lib.solid(
    `${opts.name}_cap`,
    opts.capHex,
    opts.capMetallic ? 0.28 : 0.42,
    opts.capMetallic ?? 0,
  );
  cap.isPickable = false;
  created.push(cap);

  if (opts.lidBrand) {
    const lid = CreateCylinder(
      `${opts.name}_lid_art`,
      {
        diameter: capR * 1.92,
        height: 0.001,
        tessellation: 16,
        faceUV: [new Vector4(0, 0, 1, 1), new Vector4(0, 0, 1, 1), new Vector4(0, 0, 1, 1)],
      },
      scene,
    );
    lid.parent = cap;
    lid.position.y = capH / 2 + 0.0006;
    lid.material = lib.labelMaterial(opts.lidBrand, {
      roughness: 0.36,
      metallic: 0.15,
    });
    lid.isPickable = false;
    created.push(lid);
  }

  ctx.meshes.push(...created);
  return created;
}

/**
 * Builds a flat printed paper item (folded newspaper, stamped airmail envelope,
 * audio cassette case, instant noodle packet) resting cleanly on a surface.
 */
export function addFlatPrintedProp(
  ctx: PropBuilderContext,
  opts: {
    name: string;
    brand: Ep1BrandKey;
    edgeHex: string;
    width: number;
    thickness: number;
    depth: number;
    x: number;
    y: number;
    z: number;
    rotY?: number;
    rotX?: number;
    rotZ?: number;
    roughness?: number;
  },
): Mesh[] {
  return addBrandedBoxProp(ctx, {
    name: opts.name,
    brand: opts.brand,
    bodyHex: opts.edgeHex,
    width: opts.width,
    height: opts.thickness,
    depth: opts.depth,
    x: opts.x,
    y: opts.y,
    z: opts.z,
    rotY: opts.rotY,
    rotX: opts.rotX,
    rotZ: opts.rotZ,
    roughness: opts.roughness ?? 0.78,
    sides: "top",
  });
}
