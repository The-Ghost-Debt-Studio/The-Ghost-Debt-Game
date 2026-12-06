"""Photorealistic 3D asset integration, cloth simulation, and vertex AO helpers for
Episode 1 Village rebuilds (`export-village-round6-patch.py`).

Uses real CC0 Poly Haven 3D models (`art-source/library/models/`), real photogrammetry
scans (`art-source/library/scans/`), real 2K photographic PBR scans
(`art-source/library/materials/` & `public/assets/ep1/village-brands/`), real Blender
Cloth physics simulation, and BVH raycast ambient occlusion baking.
"""
import glob
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
MODELS_DIR = os.path.join(ROOT, "art-source", "library", "models")
SCANS_DIR = os.path.join(ROOT, "art-source", "library", "scans")
MATS_DIR = os.path.join(ROOT, "art-source", "library", "materials")
BRANDS_DIR = os.path.join(ROOT, "public", "assets", "ep1", "village-brands")
ART_TEX_DIR = os.path.join(ROOT, "art-source", "textures", "ep1")


# ------------------------------------------------------------------ image & PBR materials


def load_image(path, colorspace="sRGB"):
    path = os.path.abspath(path)
    if not os.path.exists(path):
        raise FileNotFoundError(f"Missing texture image: {path}")
    key = os.path.basename(path)
    for img in bpy.data.images:
        if os.path.abspath(bpy.path.abspath(img.filepath)) == path:
            try:
                img.colorspace_settings.name = colorspace
            except Exception:
                pass
            return img
    img = bpy.data.images.load(path)
    img.name = key
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def make_photo_pbr(
    name,
    bc_path,
    n_path=None,
    orm_path=None,
    roughness=0.85,
    metallic=0.0,
    normal_strength=1.0,
    tint=(1.0, 1.0, 1.0),
    uv_scale=(1.0, 1.0),
    use_vcol_ao=True,
    double_sided=False,
):
    """Creates a clean glTF-ready Principled BSDF material backed by real photographic textures.
    When `use_vcol_ao=True`, multiplies a `Color` vertex-color attribute into Base Color so
    BVH-baked crevice AO renders identically in Cycles AND exports as glTF `COLOR_0`."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    # Base Color
    bc_node = nt.nodes.new("ShaderNodeTexImage")
    bc_node.image = load_image(bc_path, "sRGB")
    nt.links.new(mapping.outputs["Vector"], bc_node.inputs["Vector"])
    col_out = bc_node.outputs["Color"]

    if any(abs(c - 1.0) > 1e-3 for c in tint):
        mix_t = nt.nodes.new("ShaderNodeMix")
        mix_t.data_type = "RGBA"
        mix_t.blend_type = "MULTIPLY"
        mix_t.inputs["Factor"].default_value = 1.0
        mix_t.inputs[7].default_value = (tint[0], tint[1], tint[2], 1.0)
        nt.links.new(col_out, mix_t.inputs[6])
        col_out = mix_t.outputs[2]

    if use_vcol_ao:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 1.0
        nt.links.new(col_out, mix_ao.inputs[6])
        nt.links.new(vc.outputs["Color"], mix_ao.inputs[7])
        col_out = mix_ao.outputs[2]

    nt.links.new(col_out, bsdf.inputs["Base Color"])

    # Normal Map
    if n_path and os.path.exists(n_path):
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = load_image(n_path, "Non-Color")
        nt.links.new(mapping.outputs["Vector"], n_tex.inputs["Vector"])
        n_map = nt.nodes.new("ShaderNodeNormalMap")
        n_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(n_tex.outputs["Color"], n_map.inputs["Color"])
        nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])

    # ORM (R=Occlusion, G=Roughness, B=Metallic)
    if orm_path and os.path.exists(orm_path):
        orm_tex = nt.nodes.new("ShaderNodeTexImage")
        orm_tex.image = load_image(orm_path, "Non-Color")
        nt.links.new(mapping.outputs["Vector"], orm_tex.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(orm_tex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        if metallic > 0.01:
            nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    return mat


def ph_mat_path(mat_id, suffix):
    return os.path.join(MATS_DIR, mat_id, f"{mat_id}_{suffix}.jpg")


def brand_path(fname):
    return os.path.join(BRANDS_DIR, fname)


def build_shared_photo_materials():
    """Creates our shared photographic PBR material palette backed by real 2K CC0 scans."""
    return {
        "krama": make_photo_pbr(
            "M_r7_krama_real",
            brand_path("krama_check_red.webp"),
            ph_mat_path("fabric_pattern_07", "N"),
            ph_mat_path("fabric_pattern_07", "ORM"),
            roughness=0.94,
            normal_strength=1.1,
            tint=(0.94, 0.90, 0.86),
            double_sided=True,
        ),
        "hol_silk": make_photo_pbr(
            "M_r7_hol_silk_real",
            brand_path("khmer_hol_silk_bc.webp"),
            brand_path("khmer_hol_silk_n.webp"),
            roughness=0.58,
            normal_strength=0.9,
            tint=(0.92, 0.88, 0.84),
            double_sided=True,
        ),
        "cotton_cloth": make_photo_pbr(
            "M_r7_cotton_real",
            brand_path("aged_cotton_linen_bc.webp"),
            brand_path("aged_cotton_linen_n.webp"),
            roughness=0.94,
            normal_strength=1.0,
            tint=(0.86, 0.82, 0.74),
            double_sided=True,
        ),
        "sandstone": make_photo_pbr(
            "M_r7_ward_sandstone",
            brand_path("weathered_sandstone_bc.webp"),
            brand_path("weathered_sandstone_n.webp"),
            ph_mat_path("rock_face_03", "ORM"),
            roughness=0.92,
            normal_strength=1.35,
            tint=(0.95, 0.94, 0.90),
        ),
        "granite": make_photo_pbr(
            "M_r7_dark_granite",
            brand_path("carved_granite_bc.webp"),
            brand_path("carved_granite_n.webp"),
            ph_mat_path("dark_rock", "ORM"),
            roughness=0.88,
            normal_strength=1.25,
            tint=(0.86, 0.85, 0.83),
        ),
        "hearth_ash": make_photo_pbr(
            "M_r7_hearth_ash",
            brand_path("hearth_ash_bc.webp"),
            brand_path("hearth_ash_n.webp"),
            ph_mat_path("coast_sand_01", "ORM"),
            roughness=0.98,
            normal_strength=1.3,
        ),
        "charcoal": make_photo_pbr(
            "M_r7_charcoal",
            ph_mat_path("dark_rock", "BC"),
            ph_mat_path("dark_rock", "N"),
            roughness=0.96,
            normal_strength=1.4,
            tint=(0.14, 0.13, 0.12),
        ),
        "forged_iron": make_photo_pbr(
            "M_r7_forged_iron",
            brand_path("forged_iron_bc.webp"),
            brand_path("forged_iron_n.webp"),
            roughness=0.52,
            metallic=0.82,
            normal_strength=1.1,
        ),
        "honed_steel": make_photo_pbr(
            "M_r7_honed_steel",
            brand_path("forged_iron_bc.webp"),
            brand_path("forged_iron_n.webp"),
            roughness=0.28,
            metallic=0.92,
            normal_strength=0.45,
            tint=(2.4, 2.45, 2.5),
        ),
        "brass": make_photo_pbr(
            "M_r7_antique_brass",
            brand_path("aged_brass_patina_bc.webp"),
            brand_path("aged_brass_patina_n.webp"),
            roughness=0.42,
            metallic=0.78,
            normal_strength=0.9,
        ),
        "dark_teak": make_photo_pbr(
            "M_r7_dark_teak",
            ph_mat_path("dark_wood", "BC"),
            ph_mat_path("dark_wood", "N"),
            ph_mat_path("dark_wood", "ORM"),
            roughness=0.68,
            normal_strength=1.05,
            tint=(0.72, 0.64, 0.56),
        ),
        "aged_planks": make_photo_pbr(
            "M_r7_aged_planks",
            ph_mat_path("old_planks_02", "BC"),
            ph_mat_path("old_planks_02", "N"),
            ph_mat_path("old_planks_02", "ORM"),
            roughness=0.86,
            normal_strength=1.15,
            tint=(0.76, 0.70, 0.64),
        ),
        "bamboo": make_photo_pbr(
            "M_r7_bamboo",
            brand_path("bamboo_culm_bc.webp"),
            brand_path("bamboo_culm_n.webp"),
            roughness=0.72,
            normal_strength=1.05,
            tint=(0.94, 0.90, 0.84),
        ),
        "rattan": make_photo_pbr(
            "M_r7_rattan",
            brand_path("woven_rattan_bc.webp"),
            brand_path("woven_rattan_n.webp"),
            ph_mat_path("tatami_mat_borderless", "ORM"),
            roughness=0.88,
            normal_strength=1.3,
        ),
        "hemp_rope": make_photo_pbr(
            "M_r7_hemp_rope",
            brand_path("hemp_rope_bc.webp"),
            brand_path("hemp_rope_n.webp"),
            ph_mat_path("hessian_230", "ORM"),
            roughness=0.95,
            normal_strength=1.4,
        ),
        "bark": make_photo_pbr(
            "M_r7_bark",
            ph_mat_path("bark_brown_02", "BC"),
            ph_mat_path("bark_brown_02", "N"),
            ph_mat_path("bark_brown_02", "ORM"),
            roughness=0.92,
            normal_strength=1.25,
            tint=(0.74, 0.68, 0.62),
        ),
        "banana_leaf": make_photo_pbr(
            "M_r7_banana_leaf",
            brand_path("banana_leaf_bc.webp"),
            brand_path("banana_leaf_n.webp"),
            roughness=0.36,
            normal_strength=1.15,
            tint=(1.0, 1.0, 1.0),
            double_sided=True,
        ),
        "beeswax": make_photo_pbr(
            "M_r7_beeswax",
            ph_mat_path("clay_plaster", "BC"),
            ph_mat_path("clay_plaster", "N"),
            roughness=0.38,
            normal_strength=0.38,
            tint=(1.14, 0.96, 0.58),
        ),
        "incense_stick": make_photo_pbr(
            "M_r7_incense_stick",
            ph_mat_path("bark_brown_02", "BC"),
            ph_mat_path("bark_brown_02", "N"),
            roughness=0.94,
            normal_strength=0.6,
            tint=(0.56, 0.36, 0.22),
        ),
        "incense_red": make_photo_pbr(
            "M_r7_incense_red",
            ph_mat_path("clay_plaster", "BC"),
            roughness=0.86,
            tint=(0.58, 0.12, 0.08),
        ),
        "marigold": make_photo_pbr(
            "M_r7_marigold",
            ph_mat_path("rough_linen", "BC"),
            ph_mat_path("rough_linen", "N"),
            roughness=0.62,
            normal_strength=0.75,
            tint=(1.25, 0.66, 0.08),
            double_sided=True,
        ),
        "enamel_clean": make_photo_pbr(
            "M_r7_enamel_clean",
            brand_path("enamel_pot_clean.webp"),
            os.path.join(MODELS_DIR, "pot_enamel_01", "textures", "pot_enamel_01_nor_gl_1k.jpg"),
            os.path.join(MODELS_DIR, "pot_enamel_01", "textures", "pot_enamel_01_arm_1k.jpg"),
            roughness=0.28,
            metallic=0.14,
            normal_strength=0.85,
            tint=(0.95, 0.96, 1.0),
            uv_scale=(2.2, 2.2),
            use_vcol_ao=False,
        ),
        "smoked_fish": make_photo_pbr(
            "M_r7_smoked_fish",
            ph_mat_path("bark_brown_02", "BC"),
            ph_mat_path("bark_brown_02", "N"),
            roughness=0.48,
            normal_strength=0.95,
            tint=(0.48, 0.28, 0.14),
        ),
        "water_dark": make_photo_pbr(
            "M_r7_bowl_water",
            ph_mat_path("dark_rock", "BC"),
            ph_mat_path("clay_plaster", "N"),
            roughness=0.05,
            metallic=0.12,
            normal_strength=0.15,
            tint=(0.14, 0.24, 0.25),
            use_vcol_ao=False,
        ),
        "caltex_tin": make_photo_pbr(
            "M_r7_caltex_oil_tin",
            os.path.join(ART_TEX_DIR, "caltex_oil_tin_diff_1k.jpg"),
            os.path.join(MODELS_DIR, "oil_tin", "textures", "oil_tin_nor_gl_1k.jpg"),
            os.path.join(MODELS_DIR, "oil_tin", "textures", "oil_tin_arm_1k.jpg"),
            roughness=0.48,
            metallic=0.42,
            normal_strength=1.1,
            use_vcol_ao=False,
        ),
        "hearth_rock": make_photo_pbr(
            "M_r7_hearth_rock",
            brand_path("carved_granite_bc.webp"),
            brand_path("carved_granite_n.webp"),
            ph_mat_path("dark_rock", "ORM"),
            roughness=0.94,
            normal_strength=1.35,
            tint=(0.42, 0.40, 0.38),
            use_vcol_ao=False,
        ),
        "soot_stump_top": make_photo_pbr(
            "M_r7_butcher_top",
            ph_mat_path("old_planks_02", "BC"),
            ph_mat_path("old_planks_02", "N"),
            ph_mat_path("old_planks_02", "ORM"),
            roughness=0.82,
            normal_strength=1.2,
            tint=(0.68, 0.56, 0.42),
            uv_scale=(2.0, 2.0),
        ),
        "oxblood_leather": make_photo_pbr(
            "M_r7_oxblood_leather",
            ph_mat_path("brown_leather", "BC"),
            ph_mat_path("brown_leather", "N"),
            ph_mat_path("brown_leather", "ORM"),
            roughness=0.48,
            normal_strength=1.15,
            tint=(0.48, 0.14, 0.12),
            uv_scale=(2.4, 2.4),
        ),
        "stoneware_bowl": make_photo_pbr(
            "M_r7_stoneware_bowl",
            brand_path("stoneware_bowl_bc.webp"),
            brand_path("stoneware_bowl_n.webp"),
            roughness=0.28,
            normal_strength=0.9,
            tint=(0.86, 0.84, 0.78),
        ),
        "roast_meat": make_photo_pbr(
            "M_r7_roast_meat",
            ph_mat_path("bark_brown_02", "BC"),
            ph_mat_path("bark_brown_02", "N"),
            roughness=0.26,
            normal_strength=1.15,
            tint=(0.56, 0.20, 0.08),
            uv_scale=(2.6, 2.6),
        ),
        "moto_red_metal": make_photo_pbr(
            "M_r7_moto_red_metal",
            brand_path("moto_red_metal_bc.webp"),
            brand_path("moto_red_metal_n.webp"),
            ph_mat_path("metal_plate_02", "ORM"),
            roughness=0.42,
            metallic=0.68,
            normal_strength=1.15,
            uv_scale=(1.6, 1.6),
        ),
        "moto_blue_metal": make_photo_pbr(
            "M_r7_moto_blue_metal",
            brand_path("moto_blue_metal_bc.webp"),
            brand_path("moto_blue_metal_n.webp"),
            ph_mat_path("metal_plate_02", "ORM"),
            roughness=0.46,
            metallic=0.62,
            normal_strength=1.15,
            uv_scale=(1.6, 1.6),
        ),
        "noodle_indomie": make_photo_pbr(
            "M_r7_noodle_indomie",
            brand_path("noodle_pack_indomie_bc.webp"),
            brand_path("noodle_pack_n.webp"),
            roughness=0.58,
            metallic=0.0,
            normal_strength=0.65,
            tint=(0.80, 0.78, 0.75),
        ),
        "noodle_haohao": make_photo_pbr(
            "M_r7_noodle_haohao",
            brand_path("noodle_pack_haohao_bc.webp"),
            brand_path("noodle_pack_n.webp"),
            roughness=0.58,
            metallic=0.0,
            normal_strength=0.65,
            tint=(0.80, 0.78, 0.75),
        ),
        "indomie_carton": make_photo_pbr(
            "M_r7_indomie_carton",
            brand_path("indomie_carton_box.webp"),
            ph_mat_path("old_planks_02", "N"),
            roughness=0.86,
            normal_strength=0.22,
        ),
        "haohao_carton": make_photo_pbr(
            "M_r7_haohao_carton",
            brand_path("haohao_carton_box.webp"),
            ph_mat_path("old_planks_02", "N"),
            roughness=0.86,
            normal_strength=0.22,
        ),
        "kuyteav_broth": make_photo_pbr(
            "M_r7_kuyteav_broth",
            brand_path("kuyteav_broth_bc.webp"),
            brand_path("kuyteav_broth_n.webp"),
            roughness=0.14,
            metallic=0.02,
            normal_strength=0.85,
            use_vcol_ao=False,
        ),
        "tissue_paper": make_photo_pbr(
            "M_r7_tissue_paper",
            brand_path("aged_cotton_linen_bc.webp"),
            brand_path("aged_cotton_linen_n.webp"),
            roughness=0.92,
            normal_strength=0.55,
            tint=(0.95, 0.92, 0.87),
        ),
        "tire_rubber": make_photo_pbr(
            "M_r7_tire_rubber",
            ph_mat_path("dark_rock", "BC"),
            ph_mat_path("dark_rock", "N"),
            roughness=0.88,
            normal_strength=0.90,
            tint=(0.14, 0.14, 0.15),
        ),
        "oily_cloth": make_photo_pbr(
            "M_r7_oily_cloth",
            brand_path("aged_cotton_linen_bc.webp"),
            brand_path("aged_cotton_linen_n.webp"),
            roughness=0.86,
            normal_strength=1.0,
            tint=(0.34, 0.28, 0.22),
            double_sided=True,
        ),
        "sign_angkor_beer": make_photo_pbr(
            "M_r7_sign_angkor_beer",
            brand_path("sign_angkor_beer.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.28,
            normal_strength=0.32,
        ),
        "sign_coca_cola": make_photo_pbr(
            "M_r7_sign_coca_cola",
            brand_path("sign_coca_cola.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.28,
            normal_strength=0.32,
        ),
        "sign_castrol_2t": make_photo_pbr(
            "M_r7_sign_castrol_2t",
            brand_path("sign_castrol_2t.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.46,
            metallic=0.30,
            normal_strength=0.35,
        ),
        "sign_shell_ngk": make_photo_pbr(
            "M_r7_sign_shell_ngk",
            brand_path("sign_shell_ngk.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.46,
            metallic=0.30,
            normal_strength=0.35,
        ),
        "sign_indomie_haohao": make_photo_pbr(
            "M_r7_sign_indomie_haohao",
            brand_path("sign_indomie_haohao.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.26,
            normal_strength=0.32,
        ),
        "sign_colgate_panadol": make_photo_pbr(
            "M_r7_sign_colgate_panadol",
            brand_path("sign_colgate_panadol.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.26,
            normal_strength=0.32,
        ),
        "sign_tiger_eagle": make_photo_pbr(
            "M_r7_sign_tiger_eagle",
            brand_path("sign_tiger_eagle.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.26,
            normal_strength=0.32,
        ),
        "sign_milo_nescafe": make_photo_pbr(
            "M_r7_sign_milo_nescafe",
            brand_path("sign_milo_nescafe.webp"),
            brand_path("gate_painted_iron_n.webp"),
            roughness=0.44,
            metallic=0.26,
            normal_strength=0.32,
        ),
        "barber_towel": make_photo_pbr(
            "M_r7_barber_towel",
            brand_path("barber_towel_bc.webp"),
            brand_path("barber_towel_n.webp"),
            roughness=0.95,
            metallic=0.0,
            normal_strength=1.45,
            double_sided=True,
        ),
        "brushed_steel": make_photo_pbr(
            "M_r7_brushed_steel",
            brand_path("brushed_steel_bc.webp"),
            brand_path("brushed_steel_n.webp"),
            roughness=0.26,
            metallic=0.92,
            normal_strength=0.75,
        ),
        "sewing_japanned": make_photo_pbr(
            "M_r7_sewing_japanned",
            brand_path("sewing_japanned_bc.webp"),
            brand_path("sewing_japanned_n.webp"),
            roughness=0.25,
            metallic=0.38,
            normal_strength=0.72,
        ),
        "kitchen_thatch_under": make_photo_pbr(
            "M_r7_kitchen_thatch_under",
            brand_path("kitchen_thatch_under_bc.webp"),
            brand_path("kitchen_thatch_under_n.webp"),
            roughness=0.96,
            metallic=0.0,
            normal_strength=1.55,
            double_sided=True,
        ),
    }


# ------------------------------------------------------------------ BVH Vertex Ambient Occlusion


def bake_vertex_ao(obj, floor_z=None, wall_planes=None, samples=24, max_dist=0.38, min_ao=0.42):
    """Computes fast, physically grounded hemisphere raycast Ambient Occlusion directly into
    each vertex's `Color` attribute (`COLOR_0` in glTF). Darkens crevices, cloth folds, basket
    interiors, mortar bowls, and floor/wall contact shadows without UV lightmap artifacts."""
    me = obj.data
    if not me or len(me.vertices) == 0:
        return
    bpy.context.view_layer.update()
    mw = obj.matrix_world
    mw_inv = mw.inverted()
    nmat = mw.to_3x3().inverted().transposed()

    # Build BVH in world space
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.transform(mw)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()

    # Deterministic Fibonacci hemisphere ray directions in local tangent frame
    golden = math.pi * (3.0 - math.sqrt(5.0))
    hemi_dirs = []
    for i in range(samples):
        z = (i + 0.5) / samples  # cosine-like distribution up hemisphere
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden * i
        hemi_dirs.append((math.cos(theta) * r, math.sin(theta) * r, z))

    # Ensure ByteColor/FloatColor attribute named "Color" on CORNER domain (glTF COLOR_0)
    attr = me.color_attributes.get("Color")
    if attr is None:
        attr = me.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    me.color_attributes.active_color = attr

    vert_ao = [1.0] * len(me.vertices)
    for vi, v in enumerate(me.vertices):
        wp = mw @ v.co
        wn = (nmat @ v.normal).normalized()
        if wn.length < 1e-4:
            wn = Vector((0.0, 0.0, 1.0))
        ref = Vector((0.0, 0.0, 1.0)) if abs(wn.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        t1 = wn.cross(ref).normalized()
        t2 = wn.cross(t1).normalized()

        origin = wp + wn * 0.0025
        occ = 0.0
        for dx, dy, dz in hemi_dirs:
            d = (t1 * dx + t2 * dy + wn * dz).normalized()
            hit = bvh.ray_cast(origin, d, max_dist)
            dist = hit[3] if hit[0] is not None else max_dist
            # Check analytical floor plane occlusion for crisp grounded contact shadow!
            if floor_z is not None and d.z < -1e-4:
                t_fl = (floor_z - origin.z) / d.z
                if 0.0 < t_fl < dist:
                    dist = t_fl
            if wall_planes:
                for p0, pn in wall_planes:
                    denom = d.dot(pn)
                    if denom < -1e-4:
                        t_w = (p0 - origin).dot(pn) / denom
                        if 0.0 < t_w < dist:
                            dist = t_w
            if dist < max_dist:
                occ += (1.0 - dist / max_dist) ** 1.35

        ao = 1.0 - (occ / samples) * (1.0 - min_ao)
        vert_ao[vi] = max(min_ao, min(1.0, ao))

    # Write per-corner vertex color
    loops = me.loops
    col_data = [0.0] * (len(loops) * 4)
    for li, lp in enumerate(loops):
        a = vert_ao[lp.vertex_index]
        # Warm subtle dirt tint in deepest crevices
        col_data[li * 4 + 0] = a
        col_data[li * 4 + 1] = a * (0.97 + 0.03 * a)
        col_data[li * 4 + 2] = a * (0.93 + 0.07 * a)
        col_data[li * 4 + 3] = 1.0
    attr.data.foreach_set("color", col_data)


# ------------------------------------------------------------------ Real Model / Scan Importer


class AssetLibrary:
    """Loads Poly Haven `.gltf` and Sketchfab photogrammetry `.glb` assets once,
    decimates cleanly if above `max_tris`, normalizes origin to bottom-center, and
    places grounded copies with exact dimensions/rotation into the export collection."""

    def __init__(self):
        self.cache = {}
        self.mat_cache = {}
        self.cache_coll = bpy.data.collections.new("_PH_CACHE")
        bpy.context.scene.collection.children.link(self.cache_coll)
        self.cache_coll.hide_viewport = True
        self.cache_coll.hide_render = True

    def _resolve_path(self, asset_id):
        scan = os.path.join(SCANS_DIR, asset_id)
        if os.path.exists(scan):
            return scan
        if os.path.exists(scan + ".glb"):
            return scan + ".glb"
        mdir = os.path.join(MODELS_DIR, asset_id)
        if os.path.isdir(mdir):
            cands = sorted(glob.glob(os.path.join(mdir, "*.gltf")) + glob.glob(os.path.join(mdir, "*.glb")))
            if cands:
                return cands[0]
        raise FileNotFoundError(f"Asset not found in models/ or scans/: {asset_id}")

    def _load_template(self, asset_id, submeshes=None, max_tris=4000):
        key = (asset_id, tuple(sorted(submeshes)) if submeshes else None, max_tris)
        if key in self.cache:
            return self.cache[key]

        path = self._resolve_path(asset_id)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        imported = [o for o in bpy.data.objects if o not in before]
        bpy.context.view_layer.update()

        meshes = [o for o in imported if o.type == "MESH"]
        if submeshes:
            wanted = set(submeshes)
            selected = [o for o in meshes if any(o.name == w or o.name.startswith(w + ".") for w in wanted)]
            if not selected:
                raise RuntimeError(f"{asset_id}: none of submeshes {submeshes} matched {[o.name for o in meshes]}")
        else:
            selected = meshes

        # Bake world transforms into a single joined normalized template mesh (origin at bottom-center!)
        copies = []
        for o in selected:
            me = o.data.copy()
            # Apply full world transform into mesh vertices
            me.transform(o.matrix_world)
            c = bpy.data.objects.new(f"_tpl_{asset_id}_{o.name}", me)
            self.cache_coll.objects.link(c)
            copies.append(c)

        # Clean up raw imported objects
        for o in imported:
            bpy.data.objects.remove(o, do_unlink=True)

        # Unhide cache collection BEFORE joining & applying modifiers (Blender skips hidden objects in join()!)
        self.cache_coll.hide_viewport = False
        try:
            # Join copies into one clean mesh object (preserves lids on crates, enamel pots, teapots!)
            if len(copies) > 1:
                bpy.ops.object.select_all(action="DESELECT")
                for c in copies:
                    c.select_set(True)
                bpy.context.view_layer.objects.active = copies[0]
                bpy.ops.object.join()
                tpl = copies[0]
            else:
                tpl = copies[0]

            tpl.name = f"_tpl_{asset_id}"

            # Weld disconnected triangle-soup vertices in photogrammetry scans (e.g. `clay_stove.glb`)
            # BEFORE Decimate so Decimate collapses edges evenly instead of deleting bottom triangles!
            tris = sum(len(p.vertices) - 2 for p in tpl.data.polygons)
            if max_tris and tris > max_tris:
                bm_w = bmesh.new()
                bm_w.from_mesh(tpl.data)
                bmesh.ops.remove_doubles(bm_w, verts=bm_w.verts, dist=1e-4)
                bm_w.to_mesh(tpl.data)
                bm_w.free()
                tpl.data.update()

                ratio = max(0.03, min(0.95, max_tris / float(tris)))
                mod = tpl.modifiers.new("Decimate", "DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = ratio
                mod.delimit = {"UV"}
                bpy.context.view_layer.objects.active = tpl
                bpy.ops.object.modifier_apply(modifier=mod.name)

            # Strip any orphaned loose vertices & normalize pivot to EXACT bottom-center of polygon vertices!
            bm_c = bmesh.new()
            bm_c.from_mesh(tpl.data)
            loose = [v for v in bm_c.verts if len(v.link_faces) == 0]
            if loose:
                bmesh.ops.delete(bm_c, geom=loose, context="VERTS")
            bm_c.to_mesh(tpl.data)
            bm_c.free()
            tpl.data.update()

            xs = [v.co.x for v in tpl.data.vertices]
            ys = [v.co.y for v in tpl.data.vertices]
            zs = [v.co.z for v in tpl.data.vertices]
            cx = 0.5 * (min(xs) + max(xs))
            cy = 0.5 * (min(ys) + max(ys))
            z0 = min(zs)
            tpl.data.transform(Matrix.Translation((-cx, -cy, -z0)))
            tpl.data.update()
            bpy.context.view_layer.update()
        finally:
            self.cache_coll.hide_viewport = True

        # Deduplicate imported materials by (asset_id, canonical base name) so multi-submesh
        # Poly Haven packs (`rock_moss_set_01/02`, `tea_set_01`, `wicker_basket_02`, etc.)
        # share ONE single material & ONE texture set instead of bloating VRAM!
        for slot_i, mat in enumerate(list(tpl.data.materials)):
            if not mat or not mat.use_nodes:
                continue
            base_name = mat.name.split(".")[0]
            mkey = (asset_id, base_name)
            if mkey in self.mat_cache:
                tpl.data.materials[slot_i] = self.mat_cache[mkey]
                continue
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    # Avoid black-chrome specular on scans lacking roughness map
                    if not n.inputs["Metallic"].is_linked and n.inputs["Metallic"].default_value > 0.9:
                        n.inputs["Metallic"].default_value = 0.85
            self.mat_cache[mkey] = mat

        self.cache[key] = tpl
        return tpl

    def place(
        self,
        coll,
        name,
        asset_id,
        loc,
        rot=(0.0, 0.0, 0.0),
        scale=1.0,
        target_height=None,
        target_max_dim=None,
        target_size=None,
        submeshes=None,
        max_tris=4000,
        mat_override=None,
        ground_after_rot=True,
    ):
        """Places a real 3D model/scan cleanly at `loc = (x, y, z_bottom)` with optional
        uniform/non-uniform scaling, rotation, and material override."""
        tpl = self._load_template(asset_id, submeshes=submeshes, max_tris=max_tris)
        obj = tpl.copy()
        obj.data = tpl.data.copy()
        obj.name = name
        coll.objects.link(obj)

        # Compute exact vertex dimensions directly (never stale `tpl.dimensions` from hidden collection!)
        txs = [v.co.x for v in tpl.data.vertices]
        tys = [v.co.y for v in tpl.data.vertices]
        tzs = [v.co.z for v in tpl.data.vertices]
        dims = Vector((max(txs) - min(txs), max(tys) - min(tys), max(tzs) - min(tzs)))
        if target_size is not None:
            sx = target_size[0] / max(dims.x, 1e-4)
            sy = target_size[1] / max(dims.y, 1e-4)
            sz = target_size[2] / max(dims.z, 1e-4)
            sc = Vector((sx, sy, sz))
        elif target_height is not None:
            f = target_height / max(dims.z, 1e-4)
            sc = Vector((f, f, f))
        elif target_max_dim is not None:
            f = target_max_dim / max(dims.x, dims.y, dims.z, 1e-4)
            sc = Vector((f, f, f))
        elif isinstance(scale, (tuple, list)):
            sc = Vector(scale)
        else:
            sc = Vector((scale, scale, scale))

        # Bake scale + rotation directly into vertices so glTF nodes have clean unit scale & exact Z grounding!
        xf = Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sc.x, sc.y, sc.z, 1.0))
        obj.data.transform(xf)
        if ground_after_rot:
            min_z = min(v.co.z for v in obj.data.vertices)
            obj.data.transform(Matrix.Translation((0.0, 0.0, -min_z)))
        obj.data.transform(Matrix.Translation(loc))
        obj.matrix_world = Matrix.Identity(4)

        if mat_override is not None:
            obj.data.materials.clear()
            obj.data.materials.append(mat_override)

        return obj

    def cleanup(self):
        for o in list(self.cache_coll.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(self.cache_coll)


# ------------------------------------------------------------------ Real Blender Cloth Simulation


def simulate_draped_cloth(
    coll,
    name,
    mat,
    rail_center,
    width,
    drop_front,
    drop_back,
    axis="x",
    rail_r=0.016,
    wall_offset=None,
    frames=38,
    seed=11,
    u_tile=1.35,
    v_tile=1.65,
    add_fringe=True,
):
    """Runs REAL Blender Cloth Physics simulation over a physical bamboo rail / peg cylinder
    (plus optional wall collision plane) so hanging kramas, Hol silk shawls, and peg cloths
    exhibit true gravity pleats, asymmetrical gathering, and realistic fold depth — then bakes
    BVH Ambient Occlusion right into the cloth folds!

    `axis="x"`: rail runs along Y; cloth hangs off the +X side (away from west wall).
    `axis="y"`: rail runs along X; cloth hangs off the +Y side (away from south wall).
    `axis="-y"`: rail runs along X; cloth hangs off the -Y side (away from north wall).
    """
    rng = np.random.default_rng(seed)
    rc = Vector(rail_center)
    nx_u = 34
    ny_v = 44
    total_len = drop_back + math.pi * (rail_r + 0.008) + drop_front

    # Build initial draped cloth mesh wrapped cleanly over the top half of the rail
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    grid = []
    # Top grip curve subtly gathered inward slightly for natural cloth bunching
    bunch_phase = rng.uniform(0, math.tau)
    bunch_phase2 = rng.uniform(0, math.tau)

    # Local basis: `along` along rail, `out` toward room front (+X, +Y, or -Y), `up` = +Z
    if axis == "x":
        along_dir = Vector((0.0, 1.0, 0.0))
        out_dir = Vector((1.0, 0.0, 0.0))
    elif axis == "y":
        along_dir = Vector((1.0, 0.0, 0.0))
        out_dir = Vector((0.0, 1.0, 0.0))
    else:  # "-y"
        along_dir = Vector((1.0, 0.0, 0.0))
        out_dir = Vector((0.0, -1.0, 0.0))
    up_dir = Vector((0.0, 0.0, 1.0))

    r_wrap = rail_r + 0.009
    arc_len = math.pi * r_wrap

    pin_indices = []
    for j in range(ny_v + 1):
        v = j / float(ny_v)
        s = v * total_len
        row = []
        for i in range(nx_u + 1):
            u = i / float(nx_u)
            # Subtle organic pleat perturbation along rail so cloth folds asymmetrically in sim!
            pleat = 0.007 * math.sin(u * math.tau * 3.0 + bunch_phase) + 0.004 * math.cos(
                u * math.tau * 5.0 + bunch_phase2
            )
            # Slight natural gather across width as cloth hangs
            along_pos = (u - 0.5) * width
            if s < drop_back:
                t = 1.0 - s / max(drop_back, 1e-4)  # 1 at back hem -> 0 at rail back
                p = rc - out_dir * (r_wrap + 0.004 + pleat * t) - up_dir * (drop_back * t) + along_dir * along_pos
            elif s <= drop_back + arc_len:
                f = (s - drop_back) / max(arc_len, 1e-4)  # 0 (back) -> 1 (front) over top
                ang = math.pi * (1.0 - f)
                p = (
                    rc
                    + out_dir * (math.cos(ang) * r_wrap)
                    + up_dir * (math.sin(ang) * r_wrap + 0.0015 * math.sin(u * math.tau * 4.0 + bunch_phase))
                    + along_dir * along_pos
                )
                if 0.35 <= f <= 0.65:
                    pin_indices.append(j * (nx_u + 1) + i)
            else:
                t = (s - drop_back - arc_len) / max(drop_front, 1e-4)  # 0 at rail front -> 1 at front hem
                skew = 0.015 * math.sin(u * math.pi + 0.3) * t
                p = (
                    rc
                    + out_dir * (r_wrap + 0.005 + pleat * (0.4 + 1.4 * t) + 0.008 * t)
                    - up_dir * (drop_front * t)
                    + along_dir * (along_pos + skew)
                )
            row.append(bm.verts.new(p))
        grid.append(row)

    for j in range(ny_v):
        v0 = (j / float(ny_v)) * v_tile
        v1 = ((j + 1) / float(ny_v)) * v_tile
        for i in range(nx_u):
            u0 = (i / float(nx_u)) * u_tile
            u1 = ((i + 1) / float(nx_u)) * u_tile
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            f.smooth = True
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)

    # Pin top ridge vertices resting on pole so gravity drapes both flaps organically!
    vg = obj.vertex_groups.new(name="Pin")
    # Pin only sparse friction grip points along the top center ridge so even the rail crest gathers gently!
    for vi in pin_indices:
        vg.add([vi], 0.92, "REPLACE")

    # Add temporary collision rail cylinder (+ optional wall blocker) in a temp collection
    tmp_objs = []
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=rail_r, depth=width + 0.30, location=rc)
    col_rail = bpy.context.active_object
    if axis == "x":
        col_rail.rotation_euler = (math.pi / 2, 0.0, 0.0)
    else:
        col_rail.rotation_euler = (0.0, math.pi / 2, 0.0)
    col_rail.modifiers.new("Collision", "COLLISION")
    col_rail.collision.thickness_outer = 0.005
    col_rail.collision.damping = 0.45
    col_rail.collision.cloth_friction = 12.0
    tmp_objs.append(col_rail)

    if wall_offset is not None:
        wall_p = rc - out_dir * wall_offset - up_dir * (max(drop_front, drop_back) * 0.45)
        bpy.ops.mesh.primitive_plane_add(size=max(width, drop_front, drop_back) * 2.2, location=wall_p)
        col_wall = bpy.context.active_object
        if axis == "x":
            col_wall.rotation_euler = (0.0, math.pi / 2, 0.0)
        else:
            col_wall.rotation_euler = (math.pi / 2, 0.0, 0.0)
        col_wall.modifiers.new("Collision", "COLLISION")
        col_wall.collision.thickness_outer = 0.006
        col_wall.collision.cloth_friction = 8.0
        tmp_objs.append(col_wall)

    # Configure real Blender Cloth Simulation
    cloth_mod = obj.modifiers.new("Cloth", "CLOTH")
    cs = cloth_mod.settings
    cs.quality = 6
    cs.mass = 0.24
    cs.tension_stiffness = 14.0
    cs.compression_stiffness = 12.0
    cs.shear_stiffness = 10.0
    cs.bending_stiffness = 0.45
    cs.air_damping = 1.6
    cs.vertex_group_mass = "Pin"
    cs.pin_stiffness = 1.0
    cloth_mod.collision_settings.use_collision = True
    cloth_mod.collision_settings.distance_min = 0.005
    cloth_mod.collision_settings.use_self_collision = True
    cloth_mod.collision_settings.self_distance_min = 0.004

    # Run real physics frames!
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = frames
    for fr in range(1, frames + 1):
        scene.frame_set(fr)

    # Bake evaluated cloth geometry cleanly into a static mesh
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(deps)
    baked_me = bpy.data.meshes.new_from_object(eval_obj)
    obj.modifiers.clear()
    obj.vertex_groups.clear()
    old_me = obj.data
    obj.data = baked_me
    bpy.data.meshes.remove(old_me)

    # Remove temporary collision helpers & reset frame
    for to in tmp_objs:
        bpy.data.objects.remove(to, do_unlink=True)
    scene.frame_set(1)

    # Add subtle real cloth thickness (2 mm) so grazing edges catch lantern rim-light cleanly
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0024
    sol.offset = 0.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sol.name)

    # Smooth shading + optional knotted fringe hem along bottom of front flap
    for p in obj.data.polygons:
        p.use_smooth = True

    if add_fringe:
        bm_f = bmesh.new()
        bm_f.from_mesh(obj.data)
        uv_f = bm_f.loops.layers.uv.active
        # Find bottom-most vertices of front flap (lowest Z per U column)
        v_sorted = sorted(bm_f.verts, key=lambda v: v.co.z)
        hem_verts = v_sorted[: max(12, nx_u)]
        step = max(1, len(hem_verts) // 14)
        for k, hv in enumerate(hem_verts[::step][:14]):
            p0 = hv.co.copy()
            sway = 0.005 * math.sin(k * 1.9 + seed)
            p1 = p0 + out_dir * sway - up_dir * 0.024
            r_t = 0.0022
            # 4-sided tiny cotton fringe tassel
            ring0 = [
                bm_f.verts.new(p0 + along_dir * (r_t * math.cos(a)) + out_dir * (r_t * math.sin(a)))
                for a in (0, math.pi * 0.5, math.pi, math.pi * 1.5)
            ]
            ring1 = [
                bm_f.verts.new(p1 + along_dir * (r_t * 0.6 * math.cos(a)) + out_dir * (r_t * 0.6 * math.sin(a)))
                for a in (0, math.pi * 0.5, math.pi, math.pi * 1.5)
            ]
            for s_i in range(4):
                s_j = (s_i + 1) % 4
                fc = bm_f.faces.new((ring0[s_i], ring0[s_j], ring1[s_j], ring1[s_i]))
                for lp in fc.loops:
                    lp[uv_f].uv = (0.05, 0.05)
        bm_f.to_mesh(obj.data)
        bm_f.free()

    obj.data.materials.clear()
    obj.data.materials.append(mat)
    # Bake real crevice AO into the simulated folds!
    wall_pl = [(rc - out_dir * wall_offset, out_dir)] if wall_offset is not None else None
    bake_vertex_ao(obj, wall_planes=wall_pl, samples=20, max_dist=0.18, min_ao=0.52)
    return obj


# ------------------------------------------------------------------ Exact Stilt Post Measurement


def measure_post_at_z(bark_obj, approx_x, approx_y, z, z_tol=0.22):
    """Measures the ACTUAL gnarled stilt post center `(cx, cy)` and outer radius `r_max`
    at height `z` directly from `fs_*_rk_bark` vertices so diagonal braces and braided
    lashings hug every post with ZERO floating halo rings!"""
    if bark_obj is None:
        return (approx_x, approx_y, 0.115)
    mw = bark_obj.matrix_world
    pts = []
    for v in bark_obj.data.vertices:
        wp = mw @ v.co
        if abs(wp.z - z) <= z_tol and (wp.x - approx_x) ** 2 + (wp.y - approx_y) ** 2 < 0.28 ** 2:
            pts.append(wp)
    if len(pts) < 4:
        # Wider Z fallback
        for v in bark_obj.data.vertices:
            wp = mw @ v.co
            if abs(wp.z - z) <= 0.65 and (wp.x - approx_x) ** 2 + (wp.y - approx_y) ** 2 < 0.28 ** 2:
                pts.append(wp)
    if len(pts) < 4:
        return (approx_x, approx_y, 0.115)
    cx = sum(p.x for p in pts) / len(pts)
    cy = sum(p.y for p in pts) / len(pts)
    rs = sorted(math.hypot(p.x - cx, p.y - cy) for p in pts)
    # Use 85th percentile radius so lashings bite snugly into bark ridges without floating!
    r_eff = rs[int(len(rs) * 0.85)]
    return (cx, cy, max(0.085, min(0.165, r_eff)))


def add_stadium_lashing(bm, uv_layer, p_post, r_post, p_brace, r_brace, z, n_turns=3, rope_r=0.0085, tile=0.09):
    """Wraps `n_turns` tight oval/stadium braided rope coils around the EXACT convex perimeter
    enclosing both the circular stilt post `(p_post, r_post)` AND the tangent diagonal brace
    `(p_brace, r_brace)` — mathematically impossible to float!"""
    c1 = Vector((p_post[0], p_post[1], 0.0))
    c2 = Vector((p_brace[0], p_brace[1], 0.0))
    d = c2 - c1
    dist = d.length
    if dist < 1e-4:
        d_dir = Vector((1.0, 0.0, 0.0))
    else:
        d_dir = d / dist
    perp = Vector((-d_dir.y, d_dir.x, 0.0))

    # Build 2D convex hull loop of the two circles (post + brace)
    loop_2d = []
    n_seg = 24
    for k in range(n_seg):
        a = k * math.tau / n_seg
        dir_a = d_dir * math.cos(a) + perp * math.sin(a)
        # Support point on union of circle 1 and circle 2 along direction `dir_a`
        s1 = c1 + dir_a * (r_post + rope_r * 0.65)
        s2 = c2 + dir_a * (r_brace + rope_r * 0.75)
        p_best = s1 if s1.dot(dir_a) >= s2.dot(dir_a) else s2
        loop_2d.append(p_best)

    # Smooth support polygon slightly so rope bends naturally
    smooth_2d = []
    for k in range(n_seg):
        p_prev = loop_2d[(k - 1) % n_seg]
        p_curr = loop_2d[k]
        p_next = loop_2d[(k + 1) % n_seg]
        smooth_2d.append(p_prev * 0.2 + p_curr * 0.6 + p_next * 0.2)

    m_sides = 6
    for turn in range(n_turns):
        z_off = (turn - (n_turns - 1) * 0.5) * (rope_r * 1.9)
        tilt = (turn - (n_turns - 1) * 0.5) * 0.012
        rings = []
        perim = 0.0
        us = []
        for k in range(n_seg):
            p = smooth_2d[k]
            p_next = smooth_2d[(k + 1) % n_seg]
            p_prev = smooth_2d[(k - 1) % n_seg]
            tang = (p_next - p_prev).normalized()
            out_n = Vector((tang.y, -tang.x, 0.0)).normalized()
            # Ensure out_n points away from centroid
            mid_c = (c1 + c2) * 0.5
            if out_n.dot(p - mid_c) < 0:
                out_n = -out_n
            pz = z + z_off + tilt * math.sin(k * math.tau / n_seg)
            center3 = Vector((p.x, p.y, pz))
            ring_v = []
            for s in range(m_sides):
                phi = s * math.tau / m_sides
                off = out_n * (math.cos(phi) * rope_r) + Vector((0.0, 0.0, math.sin(phi) * rope_r))
                ring_v.append(bm.verts.new(center3 + off))
            rings.append(ring_v)
            us.append(perim / tile)
            perim += (p_next - p).length

        for k in range(n_seg):
            kn = (k + 1) % n_seg
            u0 = us[k]
            u1 = perim / tile if kn == 0 else us[kn]
            for s in range(m_sides):
                sn = (s + 1) % m_sides
                v0 = s / float(m_sides)
                v1 = (s + 1) / float(m_sides)
                f = bm.faces.new((rings[k][s], rings[kn][s], rings[kn][sn], rings[k][sn]))
                f.smooth = True
                f.loops[0][uv_layer].uv = (u0, v0)
                f.loops[1][uv_layer].uv = (u1, v0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
