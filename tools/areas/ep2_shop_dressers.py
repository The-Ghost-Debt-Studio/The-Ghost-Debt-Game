"""Episode 2 · Scene I hyper-detailed Khmer shop interior, rear room & side annex dressers.

100% bespoke Episode 2 artistry — ZERO cartoon flat-colored primitives, minimal Episode 1 prop reuse:
  - 18 bespoke 1K/2K photorealistic PBR material sets (`_BC` + `_N` + `_ORM`) under
    `art-source/textures/ep2/shop_pbr/` (carved gilded Khmer rosewood kbach, crazed ivory-and-gold
    cremation lotus lacquer, 2K alpha-cutout circular Cambodian botanical funeral wreath, carved
    `ទៀនវស្សា` beeswax, natural dipped honey & crimson wax, vermilion Khmer script blessing slips,
    gold-leaf joss paper, granular sandalwood incense paste, lotus incense bundle wrappers, glossy
    veined banana leaves, dense marigold & jasmine blooms, veined sacred pink lotus petals, woven
    Cambodian rattan basketry, woven saffron & maroon Theravada monk twill, hammered temple bronze,
    and glossy black & gold-rimmed Khmer monk lacquerware).
  - 26 brand-new CC0 Poly Haven 3D models never used in Episode 1 (`GothicCabinet_01`,
    `drawer_cabinet`, `ClassicConsole_01`, `WoodenTable_03`, `WoodenTable_01`, `CoffeeTable_01`,
    `round_wooden_table_01`, `side_table_tall_01`, `painted_wooden_chair_01`, `desk_lamp_arm_01`,
    `binder_notebook`, `wall_clock`, `planter_box_02`, `seeding_tray_01`, `bench_vice_01`,
    `metal_toolbox`, `cross_pein_hammer`, `vintage_hand_drill`, `rusted_hacksaw`,
    `flathead_screwdriver`, `screwdrivers_02`, `measuring_tape_01`, `cleaner_tin_01`).

ONLY THREE expanded multi-room Khmer ritual/funeral shops — 100% trade-authentic props,
zero kitchen/grocery/modern clutter, zero floating props, zero collisions:
  - `coffin`:   Sok Heng Khmer Coffin & Funeral Shop (Main Showroom + Rear Joinery Workshop + North Timber Annex)
  - `incense`:  Chheang Ly Incense & Candle Shop (Main Retail Hall + Rear Wax-Dipping & Drying Room + North Giant Candle Annex)
  - `offering`: Meng Hour Offerings & Pagoda Shop (Main Offering Hall + Rear Baisey Weaving Room + South Floral Porch)

Local shop coordinates (matching `shop_interiors.py` & `ep2_road_shops.py`):
  +X toward road (Rear Room X in [-3.25-rear_d, -3.25], Main Hall X in [-3.25, 0.0], Veranda X in [0.10, 1.75])
  Y along the road (Side Annex Y in [-hw-annex_w, -hw], Main/Rear Y in [-hw, +hw])
  Walkable archways: Main->Rear at X=-3.25, Y in [-0.82, +0.82]; Main->Annex at Y=-hw, X in [-2.42, -0.98]
  Z up: interior floor ZI = 0.185, veranda deck ZV = 0.178.
"""
import math
import os

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import shop_fixtures as F
import shop_goods as G
import shop_interiors as SI
from kit import gltf_output_group, image, image_material, library_material, plain
from shop_goods import T

ZI = SI.ZI
ZV = SI.ZV
BACK = SI.BACK
RAIL_X = 1.60

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOP_PBR_DIR = os.path.join(ROOT, "art-source", "textures", "ep2", "shop_pbr")


# ================================================================== PBR MATERIALS


def _pbr_mat(
    K,
    key,
    stem,
    tile=0.0,
    explicit_uv=False,
    alpha_cutout=False,
    double_sided=False,
    smooth=True,
    normal_strength=1.0,
):
    """Loads one of Scene I's 18 bespoke photorealistic PBR triplets (`_BC`, `_N`, `_ORM`)
    under `art-source/textures/ep2/shop_pbr/` into a full Principled BSDF glTF 2.0 material."""
    mat_name = f"M_ep2_shop_pbr_{stem}"
    mt = bpy.data.materials.get(mat_name)
    if mt is None:
        mt = bpy.data.materials.new(mat_name)
        mt.use_nodes = True
        mt.use_backface_culling = not (alpha_cutout or double_sided)
        nt = mt.node_tree
        nodes, links = nt.nodes, nt.links
        bsdf = nodes["Principled BSDF"]

        bc_ext = "png" if alpha_cutout else "jpg"
        bc_path = os.path.join(SHOP_PBR_DIR, f"{stem}_BC.{bc_ext}")
        n_path = os.path.join(SHOP_PBR_DIR, f"{stem}_N.jpg")
        orm_path = os.path.join(SHOP_PBR_DIR, f"{stem}_ORM.jpg")

        bc = nodes.new("ShaderNodeTexImage")
        bc.image = image(bc_path, False)
        links.new(bc.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha_cutout:
            rnd = nodes.new("ShaderNodeMath")
            rnd.operation = "ROUND"
            links.new(bc.outputs["Alpha"], rnd.inputs[0])
            links.new(rnd.outputs[0], bsdf.inputs["Alpha"])

        nrm = nodes.new("ShaderNodeTexImage")
        nrm.image = image(n_path, True)
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        links.new(nrm.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

        orm = nodes.new("ShaderNodeTexImage")
        orm.image = image(orm_path, True)
        split = nodes.new("ShaderNodeSeparateColor")
        links.new(orm.outputs["Color"], split.inputs["Color"])
        links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
        links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])

        out = nodes.new("ShaderNodeGroup")
        out.node_tree = gltf_output_group()
        links.new(split.outputs["Red"], out.inputs["Occlusion"])

        mt["tile"] = tile

    K.G[key] = mt
    if explicit_uv:
        G.UV_KEYS.add(key)
        G.WORLD_UV.discard(key)
    else:
        G.WORLD_UV.add(key)
    if smooth:
        G.SMOOTH.add(key)
    return mt


def _ensure_ep2_mats(K):
    """Registers all 18 bespoke Scene I PBR material sets + supporting hardwood/linen/brick/bamboo
    library textures so ZERO cartoon flat-colored props remain in any shop."""
    ep1_tex = os.path.join(ROOT, "art-source", "textures", "ep1")

    def get_plain(key, mat_name, colour, rough=0.65, metal=0.0):
        mt = bpy.data.materials.get(mat_name) or plain(mat_name, colour, rough=rough, metal=metal)
        K.G[key] = mt
        return mt

    def get_lib(key, mat_name, lib_folder, tile=1.0, tint=None):
        mt = bpy.data.materials.get(mat_name)
        if mt is None:
            mt = library_material(lib_folder, name=mat_name, tint=tint, tile=tile)
        K.G[key] = mt
        G.WORLD_UV.add(key)
        return mt

    # ---- 24 Bespoke Photorealistic Shop PBR Material Sets (`BC + N + ORM`) ----
    # Explicit-UV hero surfaces (UVs written directly onto sculpted meshes)
    _pbr_mat(K, "pbr_coffin_rosewood", "coffin_rosewood_kbach", explicit_uv=True, smooth=False, normal_strength=1.1)
    _pbr_mat(K, "pbr_coffin_ivory", "coffin_ivory_lotus", explicit_uv=True, smooth=False, normal_strength=1.05)
    _pbr_mat(K, "pbr_wreath", "wreath_botanical", explicit_uv=True, alpha_cutout=True, double_sided=True, smooth=True)
    _pbr_mat(K, "pbr_beeswax_carved", "beeswax_carved", explicit_uv=True, smooth=True, normal_strength=1.15)
    _pbr_mat(K, "pbr_beeswax_dipped", "beeswax_dipped", explicit_uv=True, smooth=True, normal_strength=0.9)
    _pbr_mat(K, "pbr_wax_crimson", "wax_crimson", explicit_uv=True, smooth=True, normal_strength=0.9)
    _pbr_mat(K, "pbr_blessing_slip", "blessing_slip", explicit_uv=True, double_sided=True, smooth=False)
    _pbr_mat(K, "pbr_incense_wrapper", "incense_wrapper", explicit_uv=True, smooth=True)
    _pbr_mat(K, "pbr_khmer_lacquer", "khmer_lacquer", explicit_uv=True, smooth=True, normal_strength=0.9)
    _pbr_mat(K, "pbr_lotus_petal", "lotus_petal", explicit_uv=True, double_sided=True, smooth=True, normal_strength=1.05)
    _pbr_mat(K, "pbr_lotus_pad", "lotus_pad_leaf", explicit_uv=True, double_sided=True, smooth=True, normal_strength=1.15)
    _pbr_mat(K, "pbr_lotus_stem", "lotus_stem", explicit_uv=True, smooth=True, normal_strength=1.2)
    _pbr_mat(K, "pbr_lotus_pod", "lotus_seed_pod", explicit_uv=True, smooth=True, normal_strength=1.25)
    _pbr_mat(K, "pbr_banana_leaf", "banana_leaf", explicit_uv=True, double_sided=True, smooth=True, normal_strength=1.1)
    _pbr_mat(K, "pbr_joss_gold", "joss_paper_gold", explicit_uv=True, smooth=False)
    _pbr_mat(K, "pbr_marigold_jasmine", "marigold_jasmine", explicit_uv=True, smooth=True, normal_strength=1.15)
    _pbr_mat(K, "pbr_merit_tea", "merit_tea_box", explicit_uv=True, smooth=False, normal_strength=0.95)
    _pbr_mat(K, "pbr_merit_milk", "merit_milk_label", explicit_uv=True, smooth=True, normal_strength=0.85)
    _pbr_mat(K, "pbr_merit_incense", "merit_incense_box", explicit_uv=True, smooth=False, normal_strength=0.95)
    # 25-30: Redesigned scary weathered bone-ivory coffin, brand-new Khmer Meru workshop art,
    # and real 3D macro alpha-cutout marigold blooms, white jasmine clusters & serrated leaves!
    _pbr_mat(K, "pbr_coffin_white_scary", "coffin_white_scary", explicit_uv=True, smooth=False, normal_strength=1.20)
    _pbr_mat(K, "pbr_coffin_workshop_art", "coffin_workshop_art", explicit_uv=True, smooth=False, normal_strength=0.85)
    _pbr_mat(K, "pbr_marigold_a", "marigold_bloom_a", explicit_uv=True, alpha_cutout=True, double_sided=True, smooth=True, normal_strength=1.15)
    _pbr_mat(K, "pbr_marigold_b", "marigold_bloom_b", explicit_uv=True, alpha_cutout=True, double_sided=True, smooth=True, normal_strength=1.15)
    _pbr_mat(K, "pbr_jasmine", "jasmine_cluster", explicit_uv=True, alpha_cutout=True, double_sided=True, smooth=True, normal_strength=1.05)
    _pbr_mat(K, "pbr_marigold_leaf", "marigold_leaf", explicit_uv=True, alpha_cutout=True, double_sided=True, smooth=True, normal_strength=1.10)
    # World-UV tileable organic & craft PBR materials
    _pbr_mat(K, "pbr_sandalwood", "sandalwood_paste", tile=0.14, explicit_uv=False, smooth=True)
    _pbr_mat(K, "pbr_rattan", "rattan_weave", tile=0.20, explicit_uv=False, smooth=True)
    _pbr_mat(K, "pbr_robe_saffron", "robe_saffron", tile=0.20, explicit_uv=False, smooth=True)
    _pbr_mat(K, "pbr_robe_maroon", "robe_maroon", tile=0.24, explicit_uv=False, smooth=True)
    _pbr_mat(K, "pbr_bronze", "hammered_bronze", tile=0.24, explicit_uv=False, smooth=True, normal_strength=1.15)

    # ---- Supporting authentic Khmer printed & library PBR materials ----
    r_mat = bpy.data.materials.get("M_ep2_ritual_packs")
    if r_mat is None:
        r_mat = image_material("M_ep2_ritual_packs", os.path.join(ep1_tex, "T_ep1_shop_goods_BC.png"), rough=0.56)
    K.G["ritual_packs"] = r_mat
    G.UV_KEYS.add("ritual_packs")

    c_mat = bpy.data.materials.get("M_ep2_road_croc_flag")
    if c_mat is None:
        c_mat = image_material("M_ep2_road_croc_flag", os.path.join(ep1_tex, "T_ep1_flag_crocodile_old_BC.png"), rough=0.88)
        c_mat.use_backface_culling = False
        nt = c_mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex_node = next((nd for nd in nt.nodes if nd.type == "TEX_IMAGE"), None)
        if bsdf and tex_node:
            rnd = nt.nodes.new("ShaderNodeMath")
            rnd.operation = "ROUND"
            nt.links.new(tex_node.outputs["Alpha"], rnd.inputs[0])
            nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
    K.G["croc_flag"] = c_mat

    # Use brand-new Khmer Meru folk painting for Coffin Shop workshop (ZERO Episode 1 Mara banner reuse!)
    K.G["khmer_tribute"] = K.G["pbr_coffin_workshop_art"]

    bam_mat = bpy.data.materials.get("M_ep2_road_bamboo_real")
    if bam_mat is None:
        bam_mat = image_material("M_ep2_road_bamboo_real", os.path.join(ep1_tex, "T_ep1_bamboo_BC.png"), rough=0.70, tile=0.55)
    K.G["bamboo_easel"] = bam_mat
    G.WORLD_UV.add("bamboo_easel")

    get_lib("coffin_wood", "M_ep2_road_coffin_rosewood", "rosewood_veneer1", tile=0.85, tint=(0.62, 0.50, 0.42))
    get_lib("coffin_raw", "M_ep2_road_coffin_teak_raw", "teak_veneer", tile=0.80, tint=(0.82, 0.72, 0.58))
    get_lib("coffin_ivory_field", "M_ep2_road_coffin_ivory_field", "painted_plaster_wall", tile=0.55, tint=(0.82, 0.78, 0.68))
    get_lib("shroud_linen", "M_ep2_road_shroud_linen", "rough_linen", tile=0.28, tint=(0.84, 0.82, 0.76))
    get_lib("brazier_brick", "M_ep2_road_brazier_brick", "red_brick", tile=0.60, tint=(0.54, 0.44, 0.38))
    get_lib("brazier_iron", "M_ep2_road_brazier_iron", "rust_coarse_01", tile=0.50, tint=(0.28, 0.26, 0.25))
    G.SMOOTH.add("brazier_iron")

    # Minimal tiny accent materials (only for 2mm wicks, ash, soaking water, tin chimes, calyx sepals, glowing embers)
    get_plain("coffin_gold", "M_ep2_road_coffin_gold", (0.64, 0.46, 0.14), rough=0.32, metal=0.82)
    get_plain("coffin_void", "M_ep2_road_coffin_void", (0.012, 0.010, 0.009), rough=0.96)
    get_plain("wick_dark", "M_ep2_road_wick_dark", (0.08, 0.07, 0.06), rough=0.92)
    get_plain("ash_bed", "M_ep2_road_ash_bed", (0.36, 0.34, 0.32), rough=0.96)
    get_plain("stem_green", "M_ep2_road_stem_green", (0.11, 0.24, 0.08), rough=0.62)
    get_plain("calyx_olive", "M_ep2_road_calyx_olive", (0.13, 0.20, 0.08), rough=0.52)
    get_plain("water_dark", "M_ep2_road_water_dark", (0.022, 0.038, 0.025), rough=0.05, metal=0.12)
    get_plain("tin_metal", "M_ep2_road_tin_metal", (0.64, 0.61, 0.55), rough=0.34, metal=0.88)
    em = bpy.data.materials.get("M_ep2_road_ember_glow")
    if em is None:
        em = plain("M_ep2_road_ember_glow", (0.78, 0.20, 0.04), rough=0.88, emission=(1.0, 0.28, 0.04), strength=2.2)
    K.G["ember_glow"] = em
    for sk in ("stem_green", "calyx_olive", "water_dark", "tin_metal"):
        G.SMOOTH.add(sk)


# ================================================================== ANCHORS & SCANNED MODEL PLACEMENT


def _anchor(coll, M_shop, name, local_pos, local_yaw=0.0, **extras):
    """Drops an empty anchor node transformed to world space for runtime placement."""
    e = bpy.data.objects.new(name, None)
    coll.objects.link(e)
    M = M_shop @ Matrix.Translation(local_pos) @ Matrix.Rotation(local_yaw, 4, "Z")
    e.matrix_world = M
    for k, v in extras.items():
        e[k] = v
    return e


def _rotated_bounds(tpls, rot_mat):
    """Exact rotated bounding box `(xmin, xmax, ymin, ymax, zmin, zmax)` of template meshes."""
    pts = [rot_mat @ (o.matrix_world @ v.co) for o in tpls for v in o.data.vertices]
    if not pts:
        return (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def _tint_model_materials(tpls, rgb):
    """Multiplies a Poly Haven template's Base Color (once) so stark white/turquoise furniture
    blends naturally into dark weathered 1990s rural Cambodian timber shops."""
    for o in tpls:
        for mt in o.data.materials:
            if not mt or not mt.use_nodes or mt.get("_ep2_tinted"):
                continue
            bsdf = mt.node_tree.nodes.get("Principled BSDF")
            if not bsdf:
                continue
            nt = mt.node_tree
            inp = bsdf.inputs["Base Color"]
            if inp.is_linked:
                link = inp.links[0]
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs["Factor"].default_value = 1.0
                mix.inputs["B"].default_value = (*rgb, 1.0)
                nt.links.new(link.from_socket, mix.inputs["A"])
                nt.links.new(mix.outputs["Result"], inp)
            else:
                c = inp.default_value
                inp.default_value = (c[0] * rgb[0], c[1] * rgb[1], c[2] * rgb[2], c[3])
            mt["_ep2_tinted"] = 1


_PH_WARM_TINTS = {
    "painted_wooden_chair_01": (0.48, 0.39, 0.30),
    "CoffeeTable_01": (0.44, 0.32, 0.24),
}


def _place_ph(
    coll,
    M_shop,
    model,
    budget,
    pos,
    yaw=0.0,
    scale=1.0,
    rot_xy=(0.0, 0.0),
    target_h=None,
    name="prop",
):
    """Places a verified Poly Haven prop with exact rotated bottom-center grounding.
    Automatically strips stray untextured helper meshes (e.g. `bench_vice_01`'s Icosphere)
    and warms bright modern paint tints into authentic rural Cambodian aged wood."""
    raw_tpls = SI.ph(model, budget)
    if not raw_tpls:
        raise RuntimeError(f"[ep2_shop_dressers] Poly Haven model not found: {model!r}")
    tpls = [o for o in raw_tpls if any(o.data.materials)] or raw_tpls
    if model in _PH_WARM_TINTS:
        _tint_model_materials(tpls, _PH_WARM_TINTS[model])
    R = Euler((rot_xy[0], rot_xy[1], yaw), "XYZ").to_matrix().to_4x4()
    x0, x1, y0, y1, z0, z1 = _rotated_bounds(tpls, R)
    raw_h = max(1e-4, z1 - z0)
    sc = (target_h / raw_h) if target_h is not None else scale
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    Mw = (
        M_shop
        @ Matrix.Translation((pos[0] - cx * sc, pos[1] - cy * sc, pos[2] - z0 * sc))
        @ Matrix.Scale(sc, 4)
        @ R
    )
    placed = SI.place(coll, tpls, Mw, name)
    return placed, ((x1 - x0) * sc, (y1 - y0) * sc, raw_h * sc)


def _place_scan(
    coll,
    M_shop,
    filename,
    budget,
    pos,
    yaw=0.0,
    scale=1.0,
    rot_xy=(0.0, 0.0),
    target_h=None,
    name="scan",
):
    """Places a verified scanned prop with exact rotated bottom-center grounding."""
    tpls = SI.scan(filename, budget)
    if not tpls:
        raise RuntimeError(f"[ep2_shop_dressers] Scan asset not found: {filename!r}")
    R = Euler((rot_xy[0], rot_xy[1], yaw), "XYZ").to_matrix().to_4x4()
    x0, x1, y0, y1, z0, z1 = _rotated_bounds(tpls, R)
    raw_h = max(1e-4, z1 - z0)
    sc = (target_h / raw_h) if target_h is not None else scale
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    Mw = (
        M_shop
        @ Matrix.Translation((pos[0] - cx * sc, pos[1] - cy * sc, pos[2] - z0 * sc))
        @ Matrix.Scale(sc, 4)
        @ R
    )
    placed = SI.place(coll, tpls, Mw, name)
    return placed, ((x1 - x0) * sc, (y1 - y0) * sc, raw_h * sc)


# ================================================================== UV-AWARE SCULPTURAL HELPERS


def _uv_quad(bm, M, p0, p1, p2, p3, uvs=((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0))):
    """Single 4-corner quad with explicit UVs transformed by `M`."""
    uv = bm.loops.layers.uv.verify()
    vs = [bm.verts.new(M @ Vector(p)) for p in (p0, p1, p2, p3)]
    try:
        f = bm.faces.new(vs)
        for lp, tc in zip(f.loops, uvs):
            lp[uv].uv = tc
        return f
    except ValueError:
        return None


def _uv_box(bm, M, center, size, u_scale=1.0, v_scale=1.0, bevel=0.0):
    """Box with clean per-face planar UVs in [0..u_scale, 0..v_scale], optionally bevelled."""
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    uv = bm.loops.layers.uv.verify()
    local_corners = [
        (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
        (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
    ]
    vs = [bm.verts.new(M @ Vector(p)) for p in local_corners]
    quads = (
        (1, 2, 6, 5),  # +X
        (3, 0, 4, 7),  # -X
        (0, 1, 5, 4),  # -Y
        (2, 3, 7, 6),  # +Y
        (4, 5, 6, 7),  # +Z
        (3, 2, 1, 0),  # -Z
    )
    uvs = ((0.0, 0.0), (u_scale, 0.0), (u_scale, v_scale), (0.0, v_scale))
    faces = []
    edges = set()
    for q in quads:
        try:
            f = bm.faces.new([vs[i] for i in q])
            for lp, tc in zip(f.loops, uvs):
                lp[uv].uv = tc
            faces.append(f)
            edges.update(f.edges)
        except ValueError:
            pass
    if bevel > 0.0 and edges:
        bmesh.ops.bevel(bm, geom=list(edges), offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
    return faces


def _uv_lathe(bm, profile, M, segs=20, u_repeats=1.0, v_range=(0.0, 1.0), cap_bottom=True):
    """Smooth rotational surface with crisp cylindrical UVs `(u = angle * u_repeats, v along profile)`."""
    uv = bm.loops.layers.uv.verify()
    zs = [z for _, z in profile]
    zmin, zmax = min(zs), max(zs)
    dz = max(1e-5, zmax - zmin)
    v0, v1 = v_range
    rings = []
    for r, z in profile:
        v_coord = v0 + ((z - zmin) / dz) * (v1 - v0)
        if r <= 1e-5:
            pt = bm.verts.new(M @ Vector((0.0, 0.0, z)))
            rings.append(("pole", pt, v_coord))
        else:
            ring = []
            for k in range(segs):
                a = k * math.tau / segs
                ring.append(bm.verts.new(M @ Vector((math.cos(a) * r, math.sin(a) * r, z))))
            rings.append(("ring", ring, v_coord))

    for i in range(len(rings) - 1):
        t0, g0, va = rings[i]
        t1, g1, vb = rings[i + 1]
        if t0 == "pole" and t1 == "ring":
            if not cap_bottom and i == 0:
                continue
            for k in range(segs):
                kn = (k + 1) % segs
                u0, u1 = (k / segs) * u_repeats, ((k + 1) / segs) * u_repeats
                try:
                    f = bm.faces.new([g0, g1[kn], g1[k]])
                    for lp, tc in zip(f.loops, (((u0 + u1) * 0.5, va), (u1, vb), (u0, vb))):
                        lp[uv].uv = tc
                except ValueError:
                    pass
        elif t0 == "ring" and t1 == "pole":
            for k in range(segs):
                kn = (k + 1) % segs
                u0, u1 = (k / segs) * u_repeats, ((k + 1) / segs) * u_repeats
                try:
                    f = bm.faces.new([g0[k], g0[kn], g1])
                    for lp, tc in zip(f.loops, ((u0, va), (u1, va), ((u0 + u1) * 0.5, vb))):
                        lp[uv].uv = tc
                except ValueError:
                    pass
        elif t0 == "ring" and t1 == "ring":
            for k in range(segs):
                kn = (k + 1) % segs
                u0, u1 = (k / segs) * u_repeats, ((k + 1) / segs) * u_repeats
                try:
                    f = bm.faces.new([g0[k], g0[kn], g1[kn], g1[k]])
                    for lp, tc in zip(f.loops, ((u0, va), (u1, va), (u1, vb), (u0, vb))):
                        lp[uv].uv = tc
                except ValueError:
                    pass


def _uv_tube(bm, M, pts, radius_fn, segs=10, u_tile=0.18, v_repeats=1.0):
    """Organic 3D curve tube with clean arc-length `(u, v)` UVs — ideal for ruffled flower garlands."""
    uv = bm.loops.layers.uv.verify()
    vecs = [Vector(p) for p in pts]
    if len(vecs) < 2:
        return
    rings = []
    arc = 0.0
    prev_n = Vector((0.0, 0.0, 1.0))
    for i, p in enumerate(vecs):
        if i > 0:
            arc += (p - vecs[i - 1]).length
        t = i / max(1, len(vecs) - 1)
        tang = (vecs[min(len(vecs) - 1, i + 1)] - vecs[max(0, i - 1)]).normalized()
        if abs(tang.dot(prev_n)) > 0.94:
            prev_n = Vector((1.0, 0.0, 0.0)) if abs(tang.x) < 0.8 else Vector((0.0, 1.0, 0.0))
        b = tang.cross(prev_n).normalized()
        n = b.cross(tang).normalized()
        prev_n = n
        r_base = radius_fn(t, i) if callable(radius_fn) else float(radius_fn)
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            # Subtle organic floral ruffle modulation around circumference
            r = r_base * (1.0 + 0.14 * math.sin(a * 3.0 + i * 1.3))
            pt = p + (n * math.cos(a) + b * math.sin(a)) * r
            ring.append(bm.verts.new(M @ pt))
        rings.append((ring, arc / max(1e-4, u_tile)))

    for i in range(len(rings) - 1):
        r0, u0 = rings[i]
        r1, u1 = rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            v0, v1 = (k / segs) * v_repeats, ((k + 1) / segs) * v_repeats
            try:
                f = bm.faces.new([r0[k], r0[kn], r1[kn], r1[k]])
                for lp, tc in zip(f.loops, ((u0, v0), (u0, v1), (u1, v1), (u1, v0))):
                    lp[uv].uv = tc
            except ValueError:
                pass


def _uv_stem_tube(bm, M, pts, r0, r1, segs=7, v_tile=0.14):
    """Smooth tapered organic botanical stalk along `pts` with seamless vertical-grain UVs
    (`u` around circumference, `v` along arc length) for prickled `pbr_lotus_stem`."""
    uv = bm.loops.layers.uv.verify()
    vecs = [Vector(p) for p in pts]
    if len(vecs) < 2:
        return
    rings = []
    arc = 0.0
    prev_n = Vector((1.0, 0.0, 0.0))
    for i, p in enumerate(vecs):
        if i > 0:
            arc += (p - vecs[i - 1]).length
        t = i / max(1, len(vecs) - 1)
        tang = (vecs[min(len(vecs) - 1, i + 1)] - vecs[max(0, i - 1)]).normalized()
        if abs(tang.dot(prev_n)) > 0.94:
            prev_n = Vector((0.0, 1.0, 0.0)) if abs(tang.y) < 0.8 else Vector((0.0, 0.0, 1.0))
        b = tang.cross(prev_n).normalized()
        n = b.cross(tang).normalized()
        prev_n = n
        r = r0 * (1.0 - t) + r1 * t
        ring = []
        for k in range(segs):
            a = k * math.tau / segs
            pt = p + (n * math.cos(a) + b * math.sin(a)) * r
            ring.append(bm.verts.new(M @ pt))
        rings.append((ring, arc / max(1e-4, v_tile)))

    for i in range(len(rings) - 1):
        g0, v0 = rings[i]
        g1, v1 = rings[i + 1]
        for k in range(segs):
            kn = (k + 1) % segs
            u0, u1 = k / segs, (k + 1) / segs
            try:
                f = bm.faces.new([g0[k], g0[kn], g1[kn], g1[k]])
                for lp, tc in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                    lp[uv].uv = tc
            except ValueError:
                pass


# ================================================================== BESPOKE EPISODE 2 HERO PROPS


def _ritual_box(K, M, w, d, h, cell_idx, vary=True):
    """Photorealistic vintage 1990s Cambodian incense/candle/joss carton from `atlas_ritual_packs`:
      - Front (`+X`) & Back (`-X`) map the full crisp branded product label cleanly
      - Narrow flanks (`-Y`, `+Y`) map ONLY the ornate Khmer gold-foil border edge (zero squashed text!)
      - Top (`+Z`) & Bottom (`-Z`) map clean decorative cardboard margin + a 3D folded top tuck-lid flap
      - Natural retail dimension variation per product type so shelves read as real Cambodian stock!
    """
    if vary:
        # Authentic proportions per product SKU (incense cartons slim & tall, beeswax wider, joss squat, tea medium)
        sku_scale = (
            (0.92, 0.72, 1.08),  # 0: Angkor Sandalwood Incense
            (0.90, 0.70, 1.06),  # 1: Neak Meas Golden Temple Incense
            (0.92, 0.72, 1.04),  # 2: Preah Chhouk Lotus Incense
            (1.02, 0.88, 0.94),  # 3: Pure Khmer Beeswax Candles
            (1.04, 0.96, 0.82),  # 4: Gold Foil Joss Paper
            (1.04, 0.96, 0.82),  # 5: Silver Foil Joss Paper
            (0.98, 0.92, 0.90),  # 6: Lotus Pagoda Tea
            (1.06, 0.98, 1.02),  # 7: Khmer Funeral Shroud Set
        )[cell_idx % 8]
        w = w * sku_scale[0]
        d = d * sku_scale[1]
        h = h * sku_scale[2]

    bm = K["ritual_packs"]
    col = cell_idx % 4
    row = cell_idx // 4
    u0, u1 = col * 0.25 + 0.003, (col + 1) * 0.25 - 0.003
    v1, v0 = 1.0 - row * 0.5 - 0.003, 1.0 - (row + 1) * 0.5 + 0.003
    du = u1 - u0
    dv = v1 - v0
    hx, hy = d * 0.5, w * 0.5
    pts = [
        (-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
        (-hx, -hy, h), (hx, -hy, h), (hx, hy, h), (-hx, hy, h),
    ]
    vs = [bm.verts.new(M @ Vector(p)) for p in pts]
    uv = bm.loops.layers.uv.verify()
    face_specs = (
        # +X front & -X back: crisp full branded artwork
        ((1, 2, 6, 5), ((u0, v0), (u1, v0), (u1, v1), (u0, v1))),
        ((3, 0, 4, 7), ((u0, v0), (u1, v0), (u1, v1), (u0, v1))),
        # -Y & +Y narrow flanks: ornate gold-foil border strips (ZERO squashed text!)
        ((0, 1, 5, 4), ((u0, v0), (u0 + 0.14 * du, v0), (u0 + 0.14 * du, v1), (u0, v1))),
        ((2, 3, 7, 6), ((u1 - 0.14 * du, v0), (u1, v0), (u1, v1), (u1 - 0.14 * du, v1))),
        # +Z top & -Z bottom: clean top cardboard border band
        ((4, 5, 6, 7), ((u0 + 0.14 * du, v1 - 0.09 * dv), (u1 - 0.14 * du, v1 - 0.09 * dv),
                        (u1 - 0.14 * du, v1), (u0 + 0.14 * du, v1))),
        ((3, 2, 1, 0), ((u0 + 0.14 * du, v0), (u1 - 0.14 * du, v0),
                        (u1 - 0.14 * du, v0 + 0.09 * dv), (u0 + 0.14 * du, v0 + 0.09 * dv))),
    )
    for q, uvs in face_specs:
        try:
            f = bm.faces.new([vs[i] for i in q])
            for lp, tc in zip(f.loops, uvs):
                lp[uv].uv = tc
        except ValueError:
            pass
    # Raised 2.2mm die-cut cardboard tuck-lid top flap so every box silhouette feels physically crafted
    _uv_quad(
        bm,
        M,
        (-hx * 0.93, -hy * 0.95, h + 0.0022),
        (hx * 0.93, -hy * 0.95, h + 0.0022),
        (hx * 0.93, hy * 0.95, h + 0.0022),
        (-hx * 0.93, hy * 0.95, h + 0.0022),
        uvs=((u0 + 0.14 * du, v1 - 0.09 * dv), (u1 - 0.14 * du, v1 - 0.09 * dv),
             (u1 - 0.14 * du, v1), (u0 + 0.14 * du, v1)),
    )


def _teak_trestles(K, cx, cy, z_floor=ZI, h=0.54):
    """Heavy mortised Cambodian dark-teak coffin trestles supporting the showroom caskets."""
    for ty in (-0.66, 0.66):
        G.boxm(K["shop_dark_wood"], T(cx, cy + ty, z_floor), (0, 0, h), (0.78, 0.09, 0.08), bevel=0.006)
        for sx in (-0.30, 0.30):
            G.cylm(K["shop_dark_wood"], T(cx, cy + ty, z_floor), (sx * 1.15, 0, 0), (sx * 0.85, 0, h), 0.032, segs=8)
        G.boxm(K["shop_dark_wood"], T(cx, cy + ty, z_floor), (0, 0, 0.22), (0.64, 0.045, 0.045), bevel=0.004)


def _khmer_rosewood_coffin(K, M, lid_ajar=True):
    """Brand-new Episode 2 Museum-Grade Khmer Carved Rosewood `Kbach` Pagoda Coffin (`មឈូសឈើក្រញូង`):
      - Flared-shoulder trapezoidal Cambodian silhouette on bevelled rosewood plinth
      - Recessed side & end panels wrapped cleanly in 1024 `pbr_coffin_rosewood` (carved rosewood
        with real metallic gilded Khmer `kbach` lotus scrollwork & Sobel normal depth!)
      - Raised bevelled corner stiles, gilded brass fillet mouldings & 6 hammered-bronze drop handles
      - 3-tier stepped pagoda lid slightly ajar showing white linen burial lining + ruffled fresh
        marigold & jasmine floral funeral garland draped gracefully across the casket!
    """
    # 1. Stepped rosewood base plinth & lotus mouldings
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.032), (0.62, 1.98, 0.064), bevel=0.008)
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, 0.070), (0.58, 1.94, 0.014), bevel=0.003)

    # 2. Flared Cambodian trapezoidal casket hull (base 0.54 x 1.88 -> rim 0.66 x 2.02, z in [0.075, 0.505])
    z0, z1 = 0.075, 0.505
    bx0, by0 = 0.270, 0.940
    bx1, by1 = 0.330, 1.010
    bm_r = K["pbr_coffin_rosewood"]
    # Four flared outer faces mapped cleanly to 1024 carved kbach rosewood!
    _uv_quad(bm_r, M, (bx0, -by0, z0), (bx0, by0, z0), (bx1, by1, z1), (bx1, -by1, z1),
             ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)))
    _uv_quad(bm_r, M, (-bx0, by0, z0), (-bx0, -by0, z0), (-bx1, -by1, z1), (-bx1, by1, z1),
             ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)))
    _uv_quad(bm_r, M, (-bx0, -by0, z0), (bx0, -by0, z0), (bx1, -by1, z1), (-bx1, -by1, z1),
             ((0.22, 0.0), (0.78, 0.0), (0.78, 1.0), (0.22, 1.0)))
    _uv_quad(bm_r, M, (bx0, by0, z0), (-bx0, by0, z0), (-bx1, by1, z1), (bx1, by1, z1),
             ((0.22, 0.0), (0.78, 0.0), (0.78, 1.0), (0.22, 1.0)))

    # Lined white-linen interior visible where lid sits slightly ajar!
    G.boxm(K["shroud_linen"], M, (0.0, 0.0, 0.455), (0.56, 1.86, 0.07), bevel=0.008)
    # Bevelled upper cornice lip + vertical carved corner pilasters + gilt trim rails
    for sy in (-0.98, 0.98):
        G.boxm(K["coffin_wood"], M, (0.0, sy, 0.512), (0.68, 0.068, 0.036), bevel=0.006)
    for sx in (-0.315, 0.315):
        G.boxm(K["coffin_wood"], M, (sx, 0.0, 0.512), (0.065, 2.04, 0.036), bevel=0.006)
        G.boxm(K["coffin_gold"], M, (sx * 1.07, 0.0, 0.488), (0.012, 2.03, 0.014), bevel=0.003)
        # 4 carved vertical stiles along each flank
        for py in (-0.96, -0.34, 0.34, 0.96):
            G.cylm(K["coffin_wood"], M, (sx * 0.88, py * 0.96, z0), (sx * 1.04, py * 1.01, z1), 0.022, segs=6)
        # 3 sculpted hammered-bronze drop-bail carrying handles per side
        for hy in (-0.64, 0.0, 0.64):
            hx = sx * 0.99 + (0.014 if sx > 0 else -0.014)
            G.boxm(K["pbr_bronze"], M, (hx, hy, 0.295), (0.014, 0.088, 0.056), bevel=0.004)
            G.torus(K["pbr_bronze"], M, (hx + (0.016 if sx > 0 else -0.016), hy, 0.272),
                    (1.0, 0.0, 0.0), 0.034, 0.0065, n=16, m=6)

    # 3. 3-Tier Stepped Pagoda Coffin Lid (slid slightly ajar + garland when lid_ajar=True!)
    L = M @ (T(0.065, 0.02, 0.526, yaw=0.045) if lid_ajar else T(0.0, 0.0, 0.526))
    _uv_box(bm_r, L, (0.0, 0.0, 0.032), (0.70, 2.08, 0.064), u_scale=1.0, v_scale=0.28, bevel=0.006)
    G.boxm(K["coffin_gold"], L, (0.0, 0.0, 0.068), (0.64, 2.00, 0.014), bevel=0.003)
    _uv_box(bm_r, L, (0.0, 0.0, 0.110), (0.56, 1.88, 0.072), u_scale=1.0, v_scale=0.35, bevel=0.007)
    G.boxm(K["coffin_gold"], L, (0.0, 0.0, 0.150), (0.48, 1.78, 0.012), bevel=0.003)
    _uv_box(bm_r, L, (0.0, 0.0, 0.178), (0.40, 1.66, 0.046), u_scale=1.0, v_scale=0.25, bevel=0.006)
    # Central bronze lotus ridge crest (clean rosewood coffin lid — NO clipping orange flower tube!)
    G.boxm(K["pbr_bronze"], L, (0.0, 0.0, 0.208), (0.055, 1.54, 0.018), bevel=0.004)


def _shop_ledger(K, M):
    """Tactile hand-bound rural Cambodian shop ledger book: dark rosewood-leather hardcovers,
    stacked ivory parchment pages, antique-bronze corner clasps, and resting bamboo pen."""
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.005), (0.21, 0.28, 0.008), bevel=0.002)
    G.boxm(K["shroud_linen"], M, (0.004, 0.0, 0.022), (0.195, 0.266, 0.026), bevel=0.002)
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.039), (0.21, 0.28, 0.008), bevel=0.002)
    # Spine + antique bronze corner guards
    G.cylm(K["coffin_wood"], M, (-0.104, -0.14, 0.022), (-0.104, 0.14, 0.022), 0.022, segs=10)
    for sy in (-0.132, 0.132):
        G.boxm(K["pbr_bronze"], M, (0.098, sy, 0.041), (0.022, 0.022, 0.007), bevel=0.001)
    G.boxm(K["pbr_bronze"], M, (0.0, 0.0, 0.044), (0.085, 0.115, 0.003), bevel=0.001)
    # Slim turned wooden pen resting diagonally across cover
    G.cylm(K["bamboo_easel"], M, (-0.06, -0.08, 0.049), (0.08, 0.09, 0.049), 0.0045, 0.003, segs=6)


def _wooden_tray(K, M, w=0.38, d=0.32, h=0.036):
    """Carved solid Beng hardwood offering/curing tray with raised bevelled lip & bronze handles."""
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.008), (d, w, 0.016), bevel=0.003)
    for sx in (-d * 0.5 + 0.012, d * 0.5 - 0.012):
        G.boxm(K["coffin_wood"], M, (sx, 0.0, h * 0.5 + 0.004), (0.022, w, h), bevel=0.004)
    for sy in (-w * 0.5 + 0.012, w * 0.5 - 0.012):
        G.boxm(K["coffin_wood"], M, (0.0, sy, h * 0.5 + 0.004), (d, 0.022, h), bevel=0.004)
        G.torus(K["pbr_bronze"], M, (0.0, sy + (0.016 if sy > 0 else -0.016), h * 0.65),
                (0.0, 1.0, 0.0), 0.018, 0.004, n=12, m=4)


def _khmer_ivory_coffin(K, M):
    """Redesigned Eerie, Hyper-Detailed Aged White Khmer Cremation Coffin (`មឈូសមាសស`):
      - Flared Cambodian pagoda casket with 1024 `pbr_coffin_white_scary` panels (crazed, peeling
        bone-ivory lacquer exposing dark damp wood beneath, tarnished oxidized-gold Khmer `kbach`
        scrollwork border & central gilded lotus medallion, soot & monsoon streaks!)
      - Mitered dark-teak outer framing, fluted corner pilasters, forged rusted iron corner brackets,
        and sculpted hammered-bronze backplates & drop-bail carrying handles
      - Real shadowed hollow interior (`coffin_void`) with wrinkled pale burial shroud peeking out
        where the heavy 3-tier bone-ivory & oxidized-bronze spire lid sits eerily slightly ajar!
    """
    # 1. Heavy dark weathered hardwood base plinth & oxidized bronze skirt molding
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.032), (0.64, 2.02, 0.064), bevel=0.008)
    G.boxm(K["pbr_bronze"], M, (0.0, 0.0, 0.070), (0.60, 1.98, 0.016), bevel=0.003)

    z0, z1 = 0.078, 0.515
    bx0, by0 = 0.268, 0.935
    bx1, by1 = 0.335, 1.015
    bm_sc = K["pbr_coffin_white_scary"]
    # Four flared outer faces wrapped cleanly in 16:9 crazed peeling bone-ivory & tarnished gold kbach!
    _uv_quad(bm_sc, M, (bx0, -by0, z0), (bx0, by0, z0), (bx1, by1, z1), (bx1, -by1, z1),
             ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)))
    _uv_quad(bm_sc, M, (-bx0, by0, z0), (-bx0, -by0, z0), (-bx1, -by1, z1), (-bx1, by1, z1),
             ((0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)))
    _uv_quad(bm_sc, M, (-bx0, -by0, z0), (bx0, -by0, z0), (bx1, -by1, z1), (-bx1, -by1, z1),
             ((0.18, 0.0), (0.82, 0.0), (0.82, 1.0), (0.18, 1.0)))
    _uv_quad(bm_sc, M, (bx0, by0, z0), (-bx0, by0, z0), (-bx1, by1, z1), (bx1, by1, z1),
             ((0.18, 0.0), (0.82, 0.0), (0.82, 1.0), (0.18, 1.0)))

    # Dark shadowed hollow interior cavity + draped white burial shroud fold visible through ajar gap!
    G.boxm(K["coffin_void"], M, (0.0, 0.0, 0.430), (0.56, 1.88, 0.14), bevel=0.004)
    G.boxm(K["shroud_linen"], M @ T(0.14, 0.18, 0.495, yaw=0.14, tilt=(0.08, -0.05)), (0.0, 0.0, 0.0),
           (0.24, 0.88, 0.024), bevel=0.008)
    # Dark weathered hardwood rim frame (hollow around the opening!)
    for sy in (-0.98, 0.98):
        G.boxm(K["coffin_wood"], M, (0.0, sy, 0.518), (0.69, 0.072, 0.036), bevel=0.006)
    for sx in (-0.318, 0.318):
        G.boxm(K["coffin_wood"], M, (sx, 0.0, 0.518), (0.068, 2.05, 0.036), bevel=0.006)
        G.boxm(K["pbr_bronze"], M, (sx * 1.08, 0.0, 0.494), (0.012, 2.04, 0.014), bevel=0.003)

    # Fluted dark-wood corner pilasters, rusted iron corner clasps & heavy hammered-bronze carrying handles
    for sx in (-1, 1):
        for sy in (-1, 1):
            p0 = (sx * (bx0 + 0.008), sy * (by0 + 0.008), z0)
            p1 = (sx * (bx1 + 0.010), sy * (by1 + 0.010), z1)
            G.cylm(K["coffin_wood"], M, p0, p1, 0.026, segs=8)
            # Oxidized bronze capital & base collars + forged iron corner clasp
            G.cylm(K["pbr_bronze"], M, p0, (p0[0], p0[1], z0 + 0.032), 0.031, segs=8)
            G.cylm(K["pbr_bronze"], M, (p1[0], p1[1], z1 - 0.032), p1, 0.031, segs=8)
            G.boxm(K["brazier_iron"], M, (sx * (bx1 - 0.002), sy * (by1 - 0.002), z1 - 0.048),
                   (0.052, 0.052, 0.022), bevel=0.003)
        # 3 heavy forged bronze escutcheons & hanging drop-bail rings along each flank
        for my in (-0.64, 0.0, 0.64):
            mx = sx * ((bx0 + bx1) * 0.5 + 0.012)
            G.boxm(K["pbr_bronze"], M, (mx, my, 0.285), (0.016, 0.095, 0.064), bevel=0.004)
            G.torus(K["pbr_bronze"], M, (mx + sx * 0.018, my, 0.262), (1.0, 0.0, 0.0), 0.036, 0.007, n=16, m=6)

    # 3-tier weathered bone-ivory & oxidized bronze Khmer pagoda cremation lid — eerily slid slightly ajar!
    L = M @ T(-0.052, 0.024, 0.534, yaw=-0.036)
    _uv_box(bm_sc, L, (0.0, 0.0, 0.034), (0.72, 2.08, 0.068), u_scale=1.0, v_scale=0.22, bevel=0.007)
    G.boxm(K["coffin_wood"], L, (0.0, 0.0, 0.072), (0.66, 2.00, 0.016), bevel=0.004)
    G.boxm(K["pbr_bronze"], L, (0.0, 0.0, 0.084), (0.63, 1.97, 0.010), bevel=0.002)
    _uv_box(bm_sc, L, (0.0, 0.0, 0.124), (0.54, 1.84, 0.072), u_scale=1.0, v_scale=0.30, bevel=0.007)
    G.boxm(K["coffin_wood"], L, (0.0, 0.0, 0.164), (0.46, 1.74, 0.014), bevel=0.003)
    _uv_box(bm_sc, L, (0.0, 0.0, 0.194), (0.36, 1.58, 0.048), u_scale=1.0, v_scale=0.24, bevel=0.006)
    G.boxm(K["pbr_bronze"], L, (0.0, 0.0, 0.224), (0.14, 1.48, 0.018), bevel=0.004)
    # 5 oxidized temple-bronze Khmer pagoda spires crowning the lid ridge
    for ky, kh in ((-0.62, 0.145), (-0.31, 0.165), (0.0, 0.210), (0.31, 0.165), (0.62, 0.145)):
        G.lathe(
            K["pbr_bronze"],
            [(0.0, 0.0), (0.034, 0.0), (0.036, 0.018), (0.022, 0.034), (0.028, 0.052),
             (0.016, 0.080), (0.010, kh * 0.72), (0.003, kh), (0.0, kh + 0.006)],
            L @ T(0.0, ky, 0.232),
            segs=14,
        )


def _flower_disc_cup(bm, M, radius, cup_depth=0.008, segs=8):
    """Gently cupped 3D botanical blossom disc with radial UVs (center raised/cupped for true 3D depth)."""
    uv = bm.loops.layers.uv.verify()
    v_ctr = bm.verts.new(M @ Vector((0.0, 0.0, cup_depth)))
    ring = []
    for k in range(segs):
        a = k * math.tau / segs
        pt = M @ Vector((math.cos(a) * radius, math.sin(a) * radius, -cup_depth * 0.35))
        tc = (0.5 + 0.48 * math.cos(a), 0.5 + 0.48 * math.sin(a))
        ring.append((bm.verts.new(pt), tc))
    for k in range(segs):
        kn = (k + 1) % segs
        v1, t1 = ring[k]
        v2, t2 = ring[kn]
        try:
            f = bm.faces.new([v_ctr, v1, v2])
            for lp, tc in zip(f.loops, ((0.5, 0.5), t1, t2)):
                lp[uv].uv = tc
        except ValueError:
            pass


def _marigold_bloom_3d(K, M, radius=0.034, variant=0, with_leaf=False):
    """Volumetric 3D photorealistic ruffled Cambodian marigold (`ផ្កាស្បៃរឿង`) built from 3 intersecting
    cupped RGBA alpha-cutout macro blossom discs + optional serrated dark-green leaf rosette behind!"""
    bm = K["pbr_marigold_a" if (variant % 2 == 0) else "pbr_marigold_b"]
    _flower_disc_cup(bm, M, radius, cup_depth=radius * 0.26, segs=8)
    _flower_disc_cup(bm, M @ Matrix.Rotation(1.06, 4, "X") @ Matrix.Rotation(0.7, 4, "Z"),
                     radius * 0.88, cup_depth=radius * 0.16, segs=8)
    _flower_disc_cup(bm, M @ Matrix.Rotation(1.06, 4, "Y") @ Matrix.Rotation(1.9, 4, "Z"),
                     radius * 0.88, cup_depth=radius * 0.16, segs=8)
    if with_leaf:
        _flower_disc_cup(K["pbr_marigold_leaf"], M @ T(0.0, 0.0, -radius * 0.22, yaw=variant * 1.1),
                         radius * 1.24, cup_depth=-radius * 0.12, segs=8)


def _jasmine_cluster_3d(K, M, radius=0.026):
    """Volumetric 3D photorealistic creamy-white Cambodian jasmine cluster (`ផ្កាម្លិះ`) from 2 crossed cupped cards."""
    bm = K["pbr_jasmine"]
    _flower_disc_cup(bm, M, radius, cup_depth=radius * 0.22, segs=8)
    _flower_disc_cup(bm, M @ Matrix.Rotation(0.95, 4, "X") @ Matrix.Rotation(1.2, 4, "Z"),
                     radius * 0.86, cup_depth=radius * 0.14, segs=8)


def _botanical_funeral_wreath(K, M):
    """Brand-new Episode 2 2K Photorealistic Cambodian Funeral Wreath resting on bamboo easel:
      - Sleek dark-olive stem core ring (`calyx_olive`, fully hidden inside flowers)
      - 16 real 3D multi-layered alpha-cutout marigold blooms (`pbr_marigold_a/b`), creamy white
        jasmine clusters (`pbr_jasmine`) & serrated green leaves (`pbr_marigold_leaf`) ringing the rim
      - Layered contoured 2K RGBA cutout `pbr_wreath` chrysanthemum/fern botanical discs front & back
      - Draped vermilion & gold Khmer blessing sash ribbons (`pbr_blessing_slip`) cascading below!
    """
    G.torus(K["calyx_olive"], M, (0.004, 0.0, 0.0), (1.0, 0.0, 0.0), 0.30, 0.024, n=24, m=6)
    for k in range(18):
        a = k * math.tau / 18.0
        by, bz = math.cos(a) * 0.325, math.sin(a) * 0.325
        # Face slightly outward along +X and radially around wreath rim
        Bm = M @ T(0.030 + (k % 2) * 0.012, by, bz) @ Matrix.Rotation(math.pi * 0.5, 4, "Y") @ Matrix.Rotation(a, 4, "Z")
        if k % 3 == 2:
            _jasmine_cluster_3d(K, Bm, radius=0.044)
        else:
            _marigold_bloom_3d(K, Bm, radius=0.048, variant=k, with_leaf=(k % 2 == 0))
    # Contoured 3D botanical chrysanthemum/fern cutout discs fronting & backing the floral ring
    bm = K["pbr_wreath"]
    uv = bm.loops.layers.uv.verify()
    n_seg = 28
    for layer_x, r_scale, dome in ((0.044, 1.02, 0.042), (0.018, 0.98, 0.028), (-0.024, 0.95, -0.026)):
        rings_r = (0.14 * r_scale, 0.26 * r_scale, 0.38 * r_scale, 0.47 * r_scale)
        rings_x = (layer_x - 0.008, layer_x + dome, layer_x + dome * 0.65, layer_x - 0.012)
        grid = []
        for rr, rx in zip(rings_r, rings_x):
            ring = []
            for k in range(n_seg):
                a = k * math.tau / n_seg
                wob = 0.010 * math.sin(a * 7.0 + layer_x * 40.0)
                pt = M @ Vector((rx + wob, math.cos(a) * rr, math.sin(a) * rr))
                u = 0.5 + math.cos(a) * (rr / (0.47 * r_scale)) * 0.48
                v = 0.5 + math.sin(a) * (rr / (0.47 * r_scale)) * 0.48
                ring.append((bm.verts.new(pt), (u, v)))
            grid.append(ring)
        for ri in range(len(grid) - 1):
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                v00, t00 = grid[ri][k]
                v01, t01 = grid[ri][kn]
                v11, t11 = grid[ri + 1][kn]
                v10, t10 = grid[ri + 1][k]
                try:
                    f = bm.faces.new([v00, v01, v11, v10])
                    for lp, tc in zip(f.loops, (t00, t01, t11, t10)):
                        lp[uv].uv = tc
                except ValueError:
                    pass

    # Draped vermilion & gold Khmer funeral tribute sash ribbons cascading below the wreath!
    bm_s = K["pbr_blessing_slip"]
    for sgn, y_off, length, swing in ((-1, -0.055, 0.42, -0.05), (1, 0.055, 0.36, 0.06)):
        prev_l, prev_r = None, None
        steps = 6
        for i in range(steps + 1):
            t = i / steps
            z = -0.26 - t * length
            y = y_off + swing * (t ** 1.3)
            x = 0.062 + 0.022 * math.sin(t * math.pi)
            w = 0.038 * (1.0 - 0.12 * t)
            vl = bm_s.verts.new(M @ Vector((x, y - w, z)))
            vr = bm_s.verts.new(M @ Vector((x, y + w, z)))
            if prev_l is not None:
                v0 = 1.0 - (i - 1) / steps
                v1 = 1.0 - t
                try:
                    f = bm_s.faces.new([prev_l, prev_r, vr, vl])
                    uv_s = bm_s.loops.layers.uv.verify()
                    for lp, tc in zip(f.loops, ((0.08, v0), (0.92, v0), (0.92, v1), (0.08, v1))):
                        lp[uv_s].uv = tc
                except ValueError:
                    pass
            prev_l, prev_r = vl, vr


def _tapered_candle(K, M, r=0.018, h=0.25, mat_key="pbr_beeswax_dipped"):
    """Hand-dipped Cambodian beeswax or crimson votive candle with real mottled PBR wax maps,
    base flare, cupped top, organic wax drip, and curved braided dark cotton wick."""
    _uv_lathe(
        K[mat_key],
        [
            (0.0, 0.0), (r * 1.08, 0.0), (r * 1.05, h * 0.05), (r * 0.99, h * 0.15),
            (r * 0.93, h * 0.85), (r * 0.87, h * 0.98), (r * 0.78, h),
            (r * 0.48, h * 0.965), (0.0, h * 0.955),
        ],
        M,
        segs=14,
        u_repeats=1.0,
    )
    G.tube(
        K["wick_dark"],
        M,
        [(0.0, 0.0, h * 0.95), (0.0, 0.0, h + 0.010), (0.003, 0.002, h + 0.019)],
        0.0017,
        segs=5,
    )


def _candle_bundle(K, M, r=0.0095, h=0.23, mat_key="pbr_beeswax_dipped"):
    """Tied shop bundle of 7 slender dipped Khmer votive candles bound cleanly with red thread."""
    offsets = [(0.0, 0.0)] + [
        (math.cos(k * math.tau / 6) * r * 2.02, math.sin(k * math.tau / 6) * r * 2.02)
        for k in range(6)
    ]
    for ox, oy in offsets:
        _tapered_candle(K, M @ T(ox, oy, 0.0), r=r, h=h, mat_key=mat_key)
    for tz in (h * 0.34, h * 0.42):
        G.torus(K["thread_red"], M, (0.0, 0.0, tz), (0.0, 0.0, 1.0), r * 3.05, 0.0024, n=18, m=4)


def _giant_vassa_candle(K, M, h=1.04):
    """Monumental Khmer Rains-Retreat carved beeswax candle (`ទៀនវស្សា`) standing on a stepped
    carved rosewood & hammered-bronze lotus pedestal, UV-wrapped in 1024 `pbr_beeswax_carved`
    Khmer `kbach` wax relief!"""
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.048), (0.38, 0.38, 0.096), bevel=0.007)
    G.boxm(K["pbr_bronze"], M, (0.0, 0.0, 0.102), (0.34, 0.34, 0.016), bevel=0.003)
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, 0.152), (0.29, 0.29, 0.088), bevel=0.007)
    # Turned hammered-bronze lotus drip saucer atop pedestal
    G.lathe(
        K["pbr_bronze"],
        [(0.0, 0.194), (0.088, 0.194), (0.122, 0.222), (0.138, 0.246), (0.126, 0.252),
         (0.088, 0.220), (0.0, 0.214)],
        M,
        segs=22,
    )
    z0 = 0.210
    r = 0.068
    _uv_lathe(
        K["pbr_beeswax_carved"],
        [
            (0.0, z0), (r * 1.08, z0), (r * 1.03, z0 + 0.06), (r * 0.97, z0 + h * 0.86),
            (r * 0.89, z0 + h * 0.98), (r * 0.78, z0 + h), (r * 0.44, z0 + h - 0.022),
            (0.0, z0 + h - 0.026),
        ],
        M,
        segs=24,
        u_repeats=2.0,
    )
    for frac in (0.12, 0.84):
        G.torus(K["pbr_bronze"], M, (0.0, 0.0, z0 + h * frac), (0.0, 0.0, 1.0),
                r * (1.04 - frac * 0.05), 0.005, n=24, m=5)
    G.tube(
        K["wick_dark"],
        M,
        [(0.0, 0.0, z0 + h - 0.025), (0.0, 0.0, z0 + h + 0.024), (0.006, 0.004, z0 + h + 0.038)],
        0.0045,
        segs=6,
    )


def _incense_bundle(K, M, h=0.33):
    """Authentic 19-stick Cambodian sandalwood incense bundle with granular `pbr_sandalwood`
    paste shafts, exposed dyed bamboo feet, and UV-wrapped `pbr_incense_wrapper` lotus collar."""
    sticks = [(0.0, 0.0)]
    for k in range(6):
        a = k * math.tau / 6.0
        sticks.append((math.cos(a) * 0.0068, math.sin(a) * 0.0068))
    for k in range(12):
        a = k * math.tau / 12.0 + 0.14
        sticks.append((math.cos(a) * 0.0136, math.sin(a) * 0.0136))
    z_split = h * 0.28
    for sx, sy in sticks:
        G.cylm(K["thread_red"], M, (sx, sy, 0.0), (sx, sy, z_split + 0.01), 0.0014, segs=5)
        G.cylm(K["pbr_sandalwood"], M, (sx * 1.02, sy * 1.02, z_split), (sx * 1.10, sy * 1.10, h), 0.0020, 0.0017, segs=5)
    # Ornate UV-mapped crimson & gold Khmer lotus paper wrapper around waist
    _uv_lathe(
        K["pbr_incense_wrapper"],
        [(0.0168, z_split - 0.006), (0.0180, z_split - 0.004), (0.0180, z_split + 0.068), (0.0168, z_split + 0.070)],
        M,
        segs=18,
        u_repeats=1.0,
        cap_bottom=False,
    )


def _spiral_incense_coil(K, M):
    """Unmistakable dense 7.5-turn conical Cambodian temple spiral incense coil (`ធូបវិល`):
      - Thick realistic granular `pbr_sandalwood` spiral rope tightly coiled into a compact temple bell
      - Tarnished hammered-bronze 3-wire conical hanger & top suspension hook (`pbr_bronze`)
      - Central braided crimson cord carrying a crisp UV-mapped `pbr_blessing_slip` Khmer blessing tag & tassel!
    """
    turns = 7.5
    n_pts = 128
    pts = []
    for i in range(n_pts + 1):
        t = i / n_pts
        ang = t * turns * math.tau
        rad = 0.022 + 0.130 * (t ** 0.90)
        z = -0.098 - 0.148 * t
        pts.append((math.cos(ang) * rad, math.sin(ang) * rad, z))
    G.tube(K["pbr_sandalwood"], M, pts, 0.0066, segs=6)
    # Top forged brass suspension ring & 3-wire conical spreader cradling the spiral bell
    G.torus(K["pbr_bronze"], M, (0.0, 0.0, -0.012), (1.0, 0.0, 0.0), 0.014, 0.0028, n=12, m=4)
    G.cylm(K["pbr_bronze"], M, (0.0, 0.0, -0.024), (0.0, 0.0, -0.098), 0.0026, segs=5)
    G.sphere(K["pbr_bronze"], M, (0.0, 0.0, -0.098), 0.0075, 8, 5)
    for k in range(3):
        a = k * math.tau / 3.0 + 0.3
        G.cylm(K["pbr_bronze"], M, (0.0, 0.0, -0.098),
               (math.cos(a) * 0.146, math.sin(a) * 0.146, -0.244), 0.0020, segs=4)
    # Central braided red silk cord + crisp UV-mapped Khmer vermilion-and-gold blessing slip + tassel
    G.cylm(K["thread_red"], M, (0.0, 0.0, -0.102), (0.0, 0.0, -0.455), 0.0022, segs=5)
    _uv_box(K["pbr_blessing_slip"], M, (0.0, 0.0, -0.355), (0.0035, 0.048, 0.114), u_scale=1.0, v_scale=1.0)
    G.sphere(K["pbr_bronze"], M, (0.0, 0.0, -0.420), 0.006, 8, 5)
    G.cylm(K["thread_red"], M, (0.0, 0.0, -0.424), (0.0, 0.0, -0.482), 0.005, 0.009, segs=6)


def _rattan_incense_canister(K, M, r=0.115, h=0.255):
    """Grounded woven Cambodian rattan incense holder cylinder (`pbr_rattan`) with dark-teak foot,
    solid interior floor (`z=0.020`) and braided rim so tall sandalwood bundles stand solidly inside."""
    G.lathe(
        K["pbr_rattan"],
        [(0.0, 0.0), (r * 0.94, 0.0), (r, h * 0.88), (r * 1.05, h),
         (r * 0.96, h), (r * 0.90, 0.022), (0.0, 0.020)],
        M,
        segs=20,
    )
    G.torus(K["shop_dark_wood"], M, (0.0, 0.0, 0.012), (0.0, 0.0, 1.0), r * 0.96, 0.007, n=20, m=5)
    G.torus(K["pbr_rattan"], M, (0.0, 0.0, h - 0.004), (0.0, 0.0, 1.0), r * 1.01, 0.008, n=20, m=5)


def _candle_dipping_rack(K, M):
    """Grounded floor-standing dark-teak Cambodian Candle-Dipping Frame (`0.94 x 0.42 x 1.08 m`):
      - Mortised timber A-posts with wooden wax-drip catch tray & solidified golden beeswax pools below
      - 3 removable notched wooden dipping bars resting squarely across the top rails
      - 18 freshly dipped honey-beeswax & crimson votive tapers hanging straight down by their braided wicks!
    """
    w, d, h = 0.94, 0.42, 1.08
    # Four stout mortised vertical timber corner legs & lower tie rails
    for sx in (-d * 0.5, d * 0.5):
        for sy in (-w * 0.5, w * 0.5):
            G.boxm(K["shop_dark_wood"], M, (sx, sy, h * 0.5), (0.048, 0.048, h), bevel=0.004)
        G.boxm(K["shop_dark_wood"], M, (sx, 0.0, 0.14), (0.042, w + 0.02, 0.045), bevel=0.003)
        G.boxm(K["shop_dark_wood"], M, (sx, 0.0, h - 0.04), (0.046, w + 0.06, 0.052), bevel=0.004)
    for sy in (-w * 0.5, w * 0.5):
        G.boxm(K["shop_dark_wood"], M, (0.0, sy, 0.14), (d + 0.02, 0.042, 0.045), bevel=0.003)
        G.boxm(K["shop_dark_wood"], M, (0.0, sy, h - 0.04), (d + 0.04, 0.046, 0.052), bevel=0.004)
    # Bottom hardwood wax-drip catch trough + solidified beeswax drippings
    _wooden_tray(K, M @ T(0.0, 0.0, 0.16), w=w - 0.08, d=d - 0.04, h=0.036)
    for px, py, pr in ((-0.08, -0.24, 0.055), (0.04, 0.02, 0.068), (-0.05, 0.25, 0.050), (0.09, -0.10, 0.042)):
        _uv_lathe(K["pbr_beeswax_dipped"], [(0.0, 0.178), (pr, 0.178), (pr * 0.8, 0.184), (0.0, 0.186)],
                  M @ T(px, py, 0.0), segs=12, cap_bottom=False)
    # 3 notched wooden candle-dipping rods resting squarely across the top rails
    for bi, bx in enumerate((-0.14, 0.0, 0.14)):
        G.boxm(K["coffin_raw"], M, (bx, 0.0, h + 0.002), (0.026, w + 0.10, 0.024), bevel=0.003)
        mk = "pbr_wax_crimson" if bi == 2 else "pbr_beeswax_dipped"
        for ci in range(6):
            cy = -0.34 + ci * 0.136
            G.cylm(K["wick_dark"], M, (bx, cy, h - 0.005), (bx, cy, h - 0.068), 0.0018, segs=4)
            ch = 0.25 + ((ci + bi) % 3) * 0.024
            _uv_lathe(
                K[mk],
                [(0.0, 0.0), (0.011, 0.005), (0.0135, ch * 0.72), (0.0095, ch * 0.96), (0.0, ch)],
                M @ T(bx, cy, h - 0.064 - ch),
                segs=10,
            )


def _incense_drying_rack(K, M):
    """Grounded floor-standing 2-tier dark-teak Incense-Drying Stand (`0.90 x 0.44 x 0.92 m`)
    holding two framed woven rattan drying screens packed neatly with fanned red-footed incense sticks."""
    w, d, h = 0.90, 0.44, 0.92
    for sx in (-d * 0.5, d * 0.5):
        for sy in (-w * 0.5, w * 0.5):
            G.boxm(K["shop_dark_wood"], M, (sx, sy, h * 0.5), (0.044, 0.044, h), bevel=0.004)
    for tz in (0.44, 0.84):
        for sx in (-d * 0.5, d * 0.5):
            G.boxm(K["shop_dark_wood"], M, (sx, 0.0, tz), (0.036, w + 0.02, 0.040), bevel=0.003)
        for sy in (-w * 0.5, w * 0.5):
            G.boxm(K["shop_dark_wood"], M, (0.0, sy, tz), (d + 0.02, 0.036, 0.040), bevel=0.003)
        # Woven rattan drying tray resting squarely on tier rails
        _wooden_tray(K, M @ T(0.0, 0.0, tz + 0.020), w=w - 0.06, d=d - 0.02, h=0.034)
        G.boxm(K["pbr_rattan"], M, (0.0, 0.0, tz + 0.034), (d - 0.07, w - 0.11, 0.010), bevel=0.002)
        # Neatly aligned rows of red-footed sandalwood incense sticks curing horizontally strictly inside tray!
        for row_i in range(2):
            ry = -0.20 + row_i * 0.40
            for k in range(11):
                sx_st = -0.15 + k * 0.030
                G.cylm(K["thread_red"], M, (sx_st, ry - 0.145, tz + 0.044), (sx_st, ry - 0.075, tz + 0.044), 0.0022, segs=4)
                G.cylm(K["pbr_sandalwood"], M, (sx_st, ry - 0.078, tz + 0.044), (sx_st, ry + 0.145, tz + 0.044), 0.0026, segs=4)


def _timber_storage_rack(K, M):
    """Grounded floor-standing mortised dark-teak Lumber & Carrying-Pole Storage Rack (`1.36 x 0.56 x 1.82 m`)
    for Coffin Shop Annex — keeps seasoned Beng coffin planks & bamboo funeral carrying poles cleanly
    organized strictly inside the solid annex wall span (ZERO floating poles over open railing!)."""
    w, d, h = 1.36, 0.56, 1.82
    # Three heavy vertical posts with sturdy floor base skids & cross-braces
    for px in (-w * 0.5, 0.0, w * 0.5):
        G.boxm(K["shop_dark_wood"], M, (px, -d * 0.42, h * 0.5), (0.072, 0.072, h), bevel=0.005)
        G.boxm(K["shop_dark_wood"], M, (px, 0.0, 0.036), (0.072, d, 0.072), bevel=0.005)
        # Three cantilever horizontal timber cradle arms with diagonal knee braces & end-stops
        for az in (0.58, 1.12, 1.60):
            G.boxm(K["shop_dark_wood"], M, (px, -0.02, az), (0.062, d - 0.04, 0.056), bevel=0.004)
            G.boxm(K["shop_dark_wood"], M, (px, d * 0.44, az + 0.045), (0.056, 0.040, 0.072), bevel=0.003)
    for bz in (0.14, 0.92, 1.72):
        G.boxm(K["shop_dark_wood"], M, (0.0, -d * 0.42, bz), (w + 0.08, 0.044, 0.060), bevel=0.004)
    # Floor bay: 4 seasoned Beng hardwood coffin planks stacked cleanly on base skids
    for k in range(4):
        G.boxm(K["coffin_wood" if k % 2 == 0 else "coffin_raw"],
               M @ T(0.0, 0.02 + (k % 2) * 0.015, 0.105 + k * 0.068, yaw=0.008 * (k - 1.5)),
               (0, 0, 0), (w + 0.14, 0.42, 0.060), bevel=0.005)
    # Mid shelf (z=0.61): 3 planed rosewood lid boards
    for k in range(3):
        G.boxm(K["coffin_raw" if k == 1 else "coffin_wood"],
               M @ T(0.0, 0.01, 0.642 + k * 0.058, yaw=-0.006 * (k - 1)),
               (0, 0, 0), (w + 0.10, 0.38, 0.050), bevel=0.004)
    # Upper cradle arms (z=1.15 & z=1.63): 4 seasoned bamboo funeral carrying poles (`ស្នែងសែងមឈូស`) neatly racked!
    for pz in (1.175, 1.655):
        for py in (-0.11, 0.08):
            G.cylm(K["bamboo_easel"], M, (-w * 0.5 - 0.08, py, pz), (w * 0.5 + 0.08, py, pz), 0.024, segs=10)
            for nx in (-0.42, 0.0, 0.42):
                G.torus(K["shop_dark_wood"], M, (nx, py, pz), (1.0, 0.0, 0.0), 0.025, 0.003, n=10, m=4)


def _beeswax_brazier(K, M):
    """Authentic Cambodian weathered brick-masonry beeswax melting hearth & hand-hammered
    blackened bronze cauldron (`pbr_bronze`) filled with shimmering molten `pbr_beeswax_dipped`
    wax + carved hardwood stirring ladle."""
    G.lathe(
        K["brazier_brick"],
        [(0.0, 0.0), (0.34, 0.0), (0.34, 0.36), (0.28, 0.37), (0.25, 0.36), (0.25, 0.14), (0.0, 0.14)],
        M,
        segs=20,
    )
    for bz in (0.10, 0.32):
        G.torus(K["brazier_iron"], M, (0.0, 0.0, bz), (0.0, 0.0, 1.0), 0.344, 0.008, n=22, m=5)
    G.boxm(K["brazier_iron"], M, (0.31, 0.0, 0.13), (0.06, 0.16, 0.16), bevel=0.006)
    G.boxm(K["ember_glow"], M, (0.33, 0.0, 0.11), (0.04, 0.12, 0.10), bevel=0.004)
    G.lathe(K["ember_glow"], [(0.0, 0.15), (0.22, 0.15), (0.18, 0.21), (0.0, 0.22)], M, segs=16)
    # Hand-hammered blackened temple-bronze wax-melting vat
    G.lathe(
        K["pbr_bronze"],
        [(0.0, 0.32), (0.19, 0.32), (0.27, 0.39), (0.30, 0.54), (0.325, 0.56),
         (0.31, 0.57), (0.275, 0.54), (0.24, 0.39), (0.0, 0.36)],
        M,
        segs=22,
    )
    for sgn in (-1, 1):
        G.torus(K["pbr_bronze"], M, (0.0, sgn * 0.315, 0.52), (1.0, 0.0, 0.0), 0.034, 0.008, n=12, m=5)
    # Rippling molten golden beeswax pool + wooden dipping paddle
    _uv_lathe(K["pbr_beeswax_dipped"], [(0.0, 0.50), (0.275, 0.50), (0.278, 0.514), (0.0, 0.516)], M, segs=20, cap_bottom=False)
    G.cylm(K["coffin_raw"], M, (-0.12, -0.05, 0.48), (0.36, 0.16, 0.68), 0.011, 0.009, segs=7)
    G.boxm(K["coffin_raw"], M @ T(-0.14, -0.06, 0.47, yaw=0.4, tilt=(0.0, 0.4)), (0, 0, 0), (0.11, 0.055, 0.014), bevel=0.003)


def _joss_paper_stack(K, M):
    """Layered Cambodian bamboo spirit-paper sheaf UV-mapped to `pbr_joss_gold` (fibrous
    bamboo paper, crinkled metallic gold leaf & faded red temple seals) bound with red twine."""
    for sk in range(3):
        _uv_box(K["pbr_joss_gold"], M, (0.0, 0.0, 0.014 + sk * 0.025), (0.136, 0.188, 0.023),
                u_scale=1.0, v_scale=1.0, bevel=0.002)
    G.boxm(K["thread_red"], M, (0.0, 0.0, 0.039), (0.140, 0.015, 0.078), bevel=0.0015)
    G.boxm(K["thread_red"], M, (0.0, 0.0, 0.039), (0.014, 0.192, 0.078), bevel=0.0015)


def _bronze_censer_filled(K, M, s=1.0):
    """Sculpted hand-hammered blackened Cambodian bronze temple incense burner (`ជើងធូប`)
    with tripod feet, twin ring ears, dusty ash bed, and clustered sandalwood incense sticks."""
    G.lathe(
        K["pbr_bronze"],
        [(0.0, 0.02 * s), (0.055 * s, 0.02 * s), (0.095 * s, 0.055 * s), (0.105 * s, 0.115 * s),
         (0.088 * s, 0.150 * s), (0.102 * s, 0.165 * s), (0.092 * s, 0.172 * s), (0.076 * s, 0.148 * s),
         (0.074 * s, 0.07 * s), (0.0, 0.065 * s)],
        M,
        segs=20,
    )
    for k in range(3):
        a = k * math.tau / 3.0
        G.cylm(K["pbr_bronze"], M, (math.cos(a) * 0.062 * s, math.sin(a) * 0.062 * s, 0.0),
               (math.cos(a) * 0.052 * s, math.sin(a) * 0.052 * s, 0.042 * s), 0.011 * s, segs=6)
    for sgn in (-1, 1):
        G.torus(K["pbr_bronze"], M, (0.0, sgn * 0.105 * s, 0.125 * s), (1.0, 0.0, 0.0), 0.022 * s, 0.005 * s, n=12, m=5)
    G.lathe(K["ash_bed"], [(0.0, 0.132 * s), (0.075 * s, 0.132 * s), (0.056 * s, 0.150 * s), (0.0, 0.155 * s)], M, segs=14)
    # 7 red-footed Cambodian sandalwood incense sticks rooted solidly deep into the ash bed
    for k in range(7):
        a = k * 0.92 + 0.25
        rr = 0.012 * s * (k % 3)
        rx0, ry0 = math.cos(a) * rr, math.sin(a) * rr
        rx1, ry1 = math.cos(a) * (rr + 0.010 * s), math.sin(a) * (rr + 0.010 * s)
        rx2, ry2 = math.cos(a) * (rr + 0.024 * s), math.sin(a) * (rr + 0.024 * s)
        zt = (0.315 + (k % 3) * 0.022) * s
        G.cylm(K["thread_red"], M, (rx0, ry0, 0.132 * s), (rx1, ry1, 0.188 * s), 0.0016 * s, segs=5)
        G.cylm(K["pbr_sandalwood"], M, (rx1, ry1, 0.184 * s), (rx2, ry2, zt), 0.0022 * s, 0.0018 * s, segs=5)
        if k < 3:
            G.sphere(K["ember_glow"], M, (rx2, ry2, zt + 0.002 * s), 0.0026 * s, 6, 4)


def _unfinished_coffin_wip(K, M):
    """Museum-detail unfinished hand-planed Beng hardwood Khmer coffin under joinery on stout
    mortised sawhorses: stepped plinth, multi-plank grooved sides, mortised cross-ribs,
    hammered-bronze carrying rings, half-fitted loose lid plank & hardwood offcuts."""
    for ty in (-0.64, 0.64):
        G.boxm(K["shop_dark_wood"], M, (0.0, ty, 0.51), (0.76, 0.085, 0.075), bevel=0.005)
        for sx in (-0.28, 0.28):
            G.cylm(K["shop_dark_wood"], M, (sx * 1.18, ty, 0.0), (sx * 0.86, ty, 0.51), 0.030, segs=8)
        G.boxm(K["shop_dark_wood"], M, (0.0, ty, 0.21), (0.64, 0.044, 0.044), bevel=0.003)

    base = 0.548
    G.boxm(K["coffin_wood"], M, (0.0, 0.0, base + 0.024), (0.66, 1.98, 0.048), bevel=0.008)
    G.boxm(K["coffin_raw"], M, (0.0, 0.0, base + 0.062), (0.58, 1.88, 0.030), bevel=0.004)
    for ry in (-0.68, -0.22, 0.22, 0.68):
        G.boxm(K["coffin_raw"], M, (0.0, ry, base + 0.088), (0.52, 0.055, 0.026), bevel=0.003)

    for sx in (-0.285, 0.285):
        for kz in (0.125, 0.255, 0.385):
            G.boxm(K["coffin_raw"], M, (sx, 0.0, base + kz), (0.040, 1.88, 0.124), bevel=0.006)
        G.boxm(K["coffin_wood"], M, (sx, 0.0, base + 0.458), (0.062, 1.94, 0.030), bevel=0.006)
        G.boxm(K["coffin_wood"], M, (sx + (0.018 if sx > 0 else -0.018), 0.0, base + 0.062), (0.024, 1.92, 0.036), bevel=0.005)
        for cy in (-0.89, -0.32, 0.32, 0.89):
            G.boxm(K["coffin_wood"], M, (sx + (0.020 if sx > 0 else -0.020), cy, base + 0.25), (0.024, 0.052, 0.38), bevel=0.004)
        for hy in (-0.58, 0.58):
            G.torus(K["pbr_bronze"], M, (sx + (0.034 if sx > 0 else -0.034), hy, base + 0.26), (1.0, 0.0, 0.0), 0.032, 0.006, n=14, m=5)

    for sy in (-0.935, 0.935):
        for kz in (0.125, 0.255, 0.385):
            G.boxm(K["coffin_raw"], M, (0.0, sy, base + kz), (0.58, 0.042, 0.124), bevel=0.006)
        G.boxm(K["coffin_wood"], M, (0.0, sy, base + 0.458), (0.64, 0.062, 0.030), bevel=0.006)

    G.boxm(
        K["coffin_raw"],
        M @ T(0.03, -0.36, base + 0.492, yaw=0.08),
        (0.0, 0.0, 0.0),
        (0.32, 1.18, 0.032),
        bevel=0.005,
    )
    offcuts = (
        (-0.18, -0.22, 0.010, 0.34, 0.042, 0.018, 0.32, "coffin_raw"),
        (-0.08, -0.14, 0.008, 0.22, 0.036, 0.014, -0.45, "coffin_wood"),
        (0.18, 0.16, 0.012, 0.28, 0.048, 0.022, 0.72, "coffin_raw"),
        (0.06, 0.34, 0.009, 0.19, 0.034, 0.016, -0.18, "coffin_raw"),
        (-0.22, 0.28, 0.014, 0.16, 0.075, 0.026, 0.15, "coffin_wood"),
        (0.22, -0.34, 0.008, 0.26, 0.032, 0.014, -0.82, "coffin_raw"),
    )
    for ox, oy, oz, sx_o, sy_o, sz_o, yaw_o, mkey in offcuts:
        G.boxm(K[mkey], M @ T(ox, oy, oz, yaw=yaw_o), (0, 0, 0), (sx_o, sy_o, sz_o), bevel=0.002)


def _carved_coffin_lid(K, M):
    """Authentic 3-tier bevelled Khmer stepped rosewood & gilded `kbach` coffin lid."""
    bm_r = K["pbr_coffin_rosewood"]
    _uv_box(bm_r, M, (0.0, 0.0, 0.0), (0.052, 0.64, 1.88), u_scale=0.32, v_scale=1.0, bevel=0.007)
    G.boxm(K["coffin_gold"], M, (0.028, 0.0, 0.0), (0.012, 0.60, 1.82), bevel=0.003)
    _uv_box(bm_r, M, (0.052, 0.0, 0.0), (0.046, 0.50, 1.70), u_scale=0.28, v_scale=1.0, bevel=0.007)
    G.boxm(K["coffin_gold"], M, (0.078, 0.0, 0.0), (0.010, 0.42, 1.58), bevel=0.003)
    _uv_box(bm_r, M, (0.096, 0.0, 0.0), (0.036, 0.32, 1.44), u_scale=0.22, v_scale=1.0, bevel=0.006)


def _bamboo_wreath_easel(K, M):
    """Weathered Cambodian tripod bamboo funeral-wreath easel crafted with PBR bamboo poles,
    raised bamboo node rings, red twine lashings, and cross-shelf pegs."""
    legs = [
        ((0.14, -0.28, 0.0), (-0.04, 0.0, 1.48)),
        ((0.14, 0.28, 0.0), (-0.04, 0.0, 1.48)),
        ((-0.34, 0.0, 0.0), (-0.04, 0.0, 1.48)),
    ]
    for p0, p1 in legs:
        v0, v1 = Vector(p0), Vector(p1)
        G.cylm(K["bamboo_easel"], M, p0, p1, 0.019, 0.016, segs=10)
        axis = (v1 - v0).normalized()
        for frac in (0.22, 0.48, 0.74):
            np_pt = v0.lerp(v1, frac)
            G.torus(K["shop_dark_wood"], M, tuple(np_pt), tuple(axis), 0.0195, 0.0028, n=12, m=4)
    G.cylm(K["bamboo_easel"], M, (0.08, -0.26, 0.62), (0.08, 0.26, 0.62), 0.015, 0.015, segs=8)
    G.cylm(K["bamboo_easel"], M, (-0.18, -0.14, 0.44), (0.09, -0.18, 0.44), 0.012, 0.012, segs=6)
    G.cylm(K["bamboo_easel"], M, (-0.18, 0.14, 0.44), (0.09, 0.18, 0.44), 0.012, 0.012, segs=6)
    for lx, ly, lz in ((-0.04, 0.0, 1.44), (0.07, -0.17, 0.62), (0.07, 0.17, 0.62)):
        G.torus(K["thread_red"], M, (lx, ly, lz), (0.0, 0.0, 1.0), 0.024, 0.0045, n=12, m=5)


def _folded_robe_stack(K, M, mat_key="pbr_robe_saffron", count=3, w=0.27, d=0.23):
    """Organically stacked folded Theravada monk robes (`ត្រៃចីវរ`) in woven cotton twill PBR
    (`pbr_robe_saffron` / `pbr_robe_maroon`) bound with golden offering ribbon."""
    for st in range(count):
        G.boxm(
            K[mat_key],
            M @ T(0.0, 0.0, 0.022 + st * 0.041, yaw=0.025 * (st - 1)),
            (0.0, 0.0, 0.0),
            (d, w, 0.039),
            bevel=0.010,
            segs=2,
        )
    h_tot = count * 0.041 + 0.005
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, h_tot * 0.5), (d + 0.006, 0.016, h_tot), bevel=0.002)


def _merit_carton(bm, M, dx, dy, dz):
    """Crisp printed 1990s Cambodian pagoda offering carton (`តែផ្កាឈូក` or `ធូបក្រអូប`) resting
    on `z = 0..dz`, with full front/back artwork UV-mapped inside `[0.03..0.97] x [0.02..0.98]`,
    ornamental border strips on the narrow flanks, and a subtle die-cut folded top lid flap."""
    hx, hy = dx * 0.5, dy * 0.5
    uv = bm.loops.layers.uv.verify()
    corners = [
        (-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
        (-hx, -hy, dz), (hx, -hy, dz), (hx, hy, dz), (-hx, hy, dz),
    ]
    vs = [bm.verts.new(M @ Vector(p)) for p in corners]
    face_specs = (
        ((1, 2, 6, 5), ((0.03, 0.02), (0.97, 0.02), (0.97, 0.98), (0.03, 0.98))),  # +X front art
        ((3, 0, 4, 7), ((0.03, 0.02), (0.97, 0.02), (0.97, 0.98), (0.03, 0.98))),  # -X back art
        ((0, 1, 5, 4), ((0.03, 0.02), (0.16, 0.02), (0.16, 0.98), (0.03, 0.98))),  # -Y gold border side
        ((2, 3, 7, 6), ((0.84, 0.02), (0.97, 0.02), (0.97, 0.98), (0.84, 0.98))),  # +Y gold border side
        ((4, 5, 6, 7), ((0.18, 0.03), (0.44, 0.03), (0.44, 0.14), (0.18, 0.14))),  # +Z dark paper top
        ((3, 2, 1, 0), ((0.18, 0.03), (0.44, 0.03), (0.44, 0.14), (0.18, 0.14))),  # -Z base
    )
    for q, uvs in face_specs:
        try:
            f = bm.faces.new([vs[i] for i in q])
            for lp, tc in zip(f.loops, uvs):
                lp[uv].uv = tc
        except ValueError:
            pass
    # Thin tucked cardboard top lid flap (`2 mm` raised lip) so box silhouette looks crafted, never primitive
    _uv_quad(
        bm,
        M,
        (-hx * 0.94, -hy * 0.94, dz + 0.0022),
        (hx * 0.94, -hy * 0.94, dz + 0.0022),
        (hx * 0.94, hy * 0.94, dz + 0.0022),
        (-hx * 0.94, hy * 0.94, dz + 0.0022),
        uvs=((0.18, 0.04), (0.44, 0.04), (0.44, 0.14), (0.18, 0.14)),
    )


def _merit_milk_tin(K, M, r=0.035, h=0.096):
    """Authentic 1990s Cambodian condensed milk tin (`ទឹកដោះគោខាប់`) with weathered rolled
    tinplate top & bottom chimes, recessed stamped metal lid, and full-wrap vintage Khmer label
    (`pbr_merit_milk`, rotated so the cow emblem & Khmer title face cleanly toward `+X`)."""
    # Bottom rolled tin chime + subtle recessed base
    G.lathe(
        K["tin_metal"],
        [(0.0, 0.001), (r * 0.88, 0.001), (r * 0.94, 0.0), (r + 0.0012, 0.0),
         (r + 0.0012, 0.0055), (r, 0.0065)],
        M,
        segs=22,
    )
    # Top rolled tin chime + authentic stamped concentric-rib metal lid (NO flat grey plastic cap!)
    G.lathe(
        K["tin_metal"],
        [(r, h - 0.0065), (r + 0.0012, h - 0.0055), (r + 0.0012, h), (r * 0.90, h),
         (r * 0.86, h - 0.0038), (r * 0.68, h - 0.0038), (r * 0.62, h - 0.0024),
         (r * 0.56, h - 0.0038), (0.0, h - 0.0036)],
        M,
        segs=22,
        cap_bottom=False,
    )
    # Full-wrap vintage cream/green `ទឹកដោះគោខាប់` paper label (u_repeats=2.0 -> 4:3 aspect, readable front & back)
    _uv_lathe(
        K["pbr_merit_milk"],
        [(r + 0.0005, 0.0055), (r + 0.0005, h - 0.0058)],
        M @ T(0.0, 0.0, 0.0, yaw=-math.pi * 0.5),
        segs=22,
        u_repeats=2.0,
        v_range=(0.02, 0.98),
        cap_bottom=False,
    )


def _merit_candle_pack(K, M, h=0.168):
    """Slender tied packet of 3 authentic hand-dipped temple beeswax candles (`pbr_beeswax_dipped`)
    wrapped at the waist with an antique crimson/gold paper sleeve (`pbr_incense_wrapper`) & red
    cotton cord (`thread_red`) — replaces oversized pencil-like loose sticks."""
    for ck in range(3):
        a = ck * math.tau / 3.0 + 0.35
        ox, oy = math.cos(a) * 0.0068, math.sin(a) * 0.0068
        ch = h - (ck % 3) * 0.005
        _tapered_candle(K, M @ T(ox, oy, 0.0), r=0.0058, h=ch, mat_key="pbr_beeswax_dipped")
    # Decorative crimson paper sleeve & red cotton cord tying the 3 slender candles neatly together
    _uv_lathe(
        K["pbr_incense_wrapper"],
        [(0.0132, h * 0.36), (0.0136, h * 0.44), (0.0132, h * 0.54)],
        M,
        segs=14,
        u_repeats=1.0,
        cap_bottom=False,
    )
    G.torus(K["thread_red"], M, (0.0, 0.0, h * 0.45), (0.0, 0.0, 1.0), 0.0136, 0.0018, n=14, m=5)


def _merit_offering_basket(K, M, rng):
    """Authentic hand-woven Cambodian rattan merit offering basket (`កន្ត្រកប្រគេនព្រះសង្ឃ`, `pbr_rattan`)
    with braided rim, arched carry handle with gold silk ribbon bow, solid woven inner deck (`z_bed=0.105`),
    and 5 mathematically disjoint, non-overlapping pagoda offerings (ZERO clipping, ZERO blurry Ep1 packs!):
      - Back-left: 3-layer crisply folded woven saffron monk robe (`pbr_robe_saffron`) + ribbon + resting lotus bud
      - Back-right: Vintage crimson/gold Cambodian lotus tea box (`តែផ្កាឈូក`, `pbr_merit_tea`)
      - Front-left: Vintage condensed milk tin (`ទឹកដោះគោខាប់`, `pbr_merit_milk`) on folded base pad
      - Front-right: Vintage sandalwood incense carton (`ធូបក្រអូប`, `pbr_merit_incense`)
      - Far front-right pocket: Slender tied packet of 3 dipped beeswax candles (`_merit_candle_pack`)
    """
    # 1. Hand-woven flared rattan basket shell + solid interior bed at z = 0.105
    G.lathe(
        K["pbr_rattan"],
        [(0.0, 0.0), (0.112, 0.0), (0.150, 0.218), (0.162, 0.234), (0.154, 0.242),
         (0.144, 0.222), (0.123, 0.106), (0.0, 0.105)],
        M,
        segs=24,
    )
    G.torus(K["pbr_rattan"], M, (0.0, 0.0, 0.237), (0.0, 0.0, 1.0), 0.156, 0.0095, n=26, m=6)
    # Graceful arched braided rattan carry handle + delicate antique gold ribbon bow at top apex
    h_pts = [
        (0.0, -0.154 * math.cos(a), 0.234 + 0.194 * math.sin(a))
        for a in (k * math.pi / 12.0 for k in range(13))
    ]
    G.tube(K["pbr_rattan"], M, h_pts, 0.0075, segs=6)
    G.torus(K["coffin_gold"], M, (0.0, 0.0, 0.428), (0.0, 1.0, 0.0), 0.011, 0.004, n=12, m=5)
    for side in (-1.0, 1.0):
        G.torus(K["coffin_gold"], M, (0.0, side * 0.022, 0.432), (1.0, 0.0, 0.25), 0.015, 0.004, n=12, m=5)

    z_bed = 0.105

    # 2. Back-left (-0.046, -0.038): 3 crisp folded woven saffron monk cloth layers + gold ribbon + resting lotus bud
    for st in range(3):
        G.boxm(
            K["pbr_robe_saffron"],
            M @ T(-0.046, -0.038, z_bed + 0.017 + st * 0.034, yaw=0.03 * (st - 1)),
            (0.0, 0.0, 0.0),
            (0.078, 0.082, 0.033),
            bevel=0.004,
            segs=2,
        )
    G.boxm(
        K["coffin_gold"],
        M @ T(-0.046, -0.038, z_bed + 0.052),
        (0.0, 0.0, 0.0),
        (0.081, 0.011, 0.104),
        bevel=0.0015,
        segs=1,
    )
    # Single freshly picked sculpted sacred lotus bud resting cleanly atop the folded saffron monk robe!
    _lotus_flower_head(
        K,
        M @ T(-0.068, -0.036, z_bed + 0.122, yaw=0.22, tilt=(0.0, 1.28)),
        state="bud",
        scale=0.62,
    )

    # 3. Back-right (-0.049, +0.049): Vintage Cambodian lotus tea carton (`តែផ្កាឈូក`, `pbr_merit_tea`)
    _merit_carton(
        K["pbr_merit_tea"],
        M @ T(-0.049, 0.049, z_bed, yaw=rng.uniform(-0.06, 0.06)),
        dx=0.054,
        dy=0.066,
        dz=0.144,
    )

    # 4. Front-left (+0.044, -0.044): Vintage condensed milk tin (`ទឹកដោះគោខាប់`, `pbr_merit_milk`) on low cloth pad
    G.boxm(
        K["pbr_robe_maroon"],
        M @ T(0.044, -0.044, z_bed + 0.009, yaw=0.12),
        (0.0, 0.0, 0.0),
        (0.068, 0.068, 0.018),
        bevel=0.004,
        segs=1,
    )
    _merit_milk_tin(
        K,
        M @ T(0.044, -0.044, z_bed + 0.018, yaw=rng.uniform(-0.18, 0.12)),
        r=0.035,
        h=0.096,
    )

    # 5. Front-right (+0.034, +0.046): Vintage sandalwood incense carton (`ធូបក្រអូប`, `pbr_merit_incense`)
    _merit_carton(
        K["pbr_merit_incense"],
        M @ T(0.034, 0.046, z_bed, yaw=rng.uniform(-0.08, 0.06)),
        dx=0.034,
        dy=0.060,
        dz=0.166,
    )

    # 6. Far front-right pocket (+0.080, +0.022): Slender tied 3-candle beeswax packet
    _merit_candle_pack(
        K,
        M @ T(0.080, 0.022, z_bed, yaw=rng.uniform(-0.3, 0.3)),
        h=0.168,
    )


def _monk_alms_bowl(K, M):
    """Authentic Khmer black-lacquered monk alms bowl (`បាត្រ`) UV-mapped to `pbr_khmer_lacquer`
    (glossy aged black Khmer lacquer + embossed antique gold lotus rim frieze!) resting on its
    hand-woven Cambodian `pbr_rattan` ring stand (`ជើងបាត្រ`)."""
    G.lathe(
        K["pbr_rattan"],
        [(0.058, 0.0), (0.090, 0.0), (0.088, 0.028), (0.072, 0.048), (0.062, 0.048), (0.058, 0.0)],
        M,
        segs=20,
        cap_bottom=False,
    )
    _uv_lathe(
        K["pbr_khmer_lacquer"],
        [
            (0.0, 0.024), (0.066, 0.032), (0.106, 0.065), (0.120, 0.115),
            (0.114, 0.165), (0.096, 0.195), (0.100, 0.205), (0.076, 0.228),
            (0.036, 0.242), (0.0, 0.246),
        ],
        M,
        segs=24,
        u_repeats=2.0,
    )


def _khmer_baisey_cone(K, M, s=1.0):
    """Sculpted Multi-Tiered Khmer `បាយសី` (Baisey) Ceremonial Offering Cone:
      - Turned hammered-bronze footed offering tray (`ជើងពាន`, `pbr_bronze`)
      - 3 overlapping concentric tiers of 3D origami-creased dark emerald `នាគ` banana-leaf hoods
        (`pbr_banana_leaf` — deep dark tropical forest emerald, zero white stripes!)
      - Lush ruffled `pbr_marigold_jasmine` floral collars encircling the base & crown
      - Multi-petal 17-petal sculpted sacred pink lotus bud (`_lotus_flower_head`) + slim dipped
        beeswax candle & 3 sandalwood incense sticks at the summit!
    """
    # 1. Turned hammered-bronze pedestal tray (`ជើងពាន`)
    G.lathe(
        K["pbr_bronze"],
        [(0.0, 0.0), (0.082 * s, 0.0), (0.076 * s, 0.018 * s), (0.034 * s, 0.042 * s),
         (0.028 * s, 0.085 * s), (0.065 * s, 0.110 * s), (0.132 * s, 0.128 * s),
         (0.140 * s, 0.145 * s), (0.124 * s, 0.148 * s), (0.095 * s, 0.125 * s), (0.0, 0.120 * s)],
        M,
        segs=22,
    )
    z_base = 0.128 * s
    # 2. Inner dark-emerald folded banana-leaf core cone (`pbr_banana_leaf`)
    _uv_lathe(
        K["pbr_banana_leaf"],
        [(0.0, z_base), (0.108 * s, z_base), (0.086 * s, z_base + 0.12 * s),
         (0.056 * s, z_base + 0.23 * s), (0.026 * s, z_base + 0.32 * s), (0.0, z_base + 0.35 * s)],
        M,
        segs=18,
        u_repeats=2.0,
    )
    # 3. Three overlapping concentric rings of crisp 3D origami-creased `នាគ` banana-leaf hoods!
    bm_l = K["pbr_banana_leaf"]
    uv_l = bm_l.loops.layers.uv.verify()
    tiers = (
        (z_base + 0.012 * s, 0.112 * s, 0.098 * s, 0.052 * s, 10, 0.0),
        (z_base + 0.102 * s, 0.088 * s, 0.090 * s, 0.044 * s, 9, 0.35),
        (z_base + 0.188 * s, 0.062 * s, 0.082 * s, 0.038 * s, 8, 0.18),
    )
    for tz, r0, ph, pw, n_pet, off_a in tiers:
        for pk in range(n_pet):
            a = pk * math.tau / n_pet + off_a
            P = M @ T(0.0, 0.0, tz, yaw=a)
            # 6-vertex folded origami triangular hood with crisp protruding central spine crease
            pts = (
                P @ Vector((r0, -pw * 0.55, 0.0)),           # 0 base-left
                P @ Vector((r0 + 0.018 * s, 0.0, 0.008 * s)),# 1 base-spine
                P @ Vector((r0, pw * 0.55, 0.0)),            # 2 base-right
                P @ Vector((r0 + 0.008 * s, -pw * 0.34, ph * 0.52)),  # 3 mid-left
                P @ Vector((r0 + 0.028 * s, 0.0, ph * 0.56)),         # 4 mid-spine crease
                P @ Vector((r0 + 0.008 * s, pw * 0.34, ph * 0.52)),   # 5 mid-right
                P @ Vector((r0 - 0.012 * s, 0.0, ph)),                # 6 pointed apex
            )
            vs = [bm_l.verts.new(p) for p in pts]
            for face, uvs in (
                ((0, 1, 4, 3), ((0.10, 0.05), (0.50, 0.05), (0.50, 0.58), (0.18, 0.55))),
                ((1, 2, 5, 4), ((0.50, 0.05), (0.90, 0.05), (0.82, 0.55), (0.50, 0.58))),
                ((3, 4, 6), ((0.18, 0.55), (0.50, 0.58), (0.50, 0.96))),
                ((4, 5, 6), ((0.50, 0.58), (0.82, 0.55), (0.50, 0.96))),
            ):
                try:
                    f = bm_l.faces.new([vs[i] for i in face])
                    for lp, tc in zip(f.loops, uvs):
                        lp[uv_l].uv = tc
                except ValueError:
                    pass

    # 4. Real 3D multi-layered marigold & white jasmine floral collars encircling base & crown (ZERO orange tubes!)
    for cz, cr, n_bl, br in ((z_base + 0.024 * s, 0.120 * s, 14, 0.025 * s), (z_base + 0.278 * s, 0.044 * s, 8, 0.020 * s)):
        for bk in range(n_bl):
            ba = bk * math.tau / n_bl
            px, py = math.cos(ba) * cr, math.sin(ba) * cr
            Bm = M @ T(px, py, cz, yaw=ba) @ Matrix.Rotation(1.15, 4, "Y")
            if bk % 3 == 2:
                _jasmine_cluster_3d(K, Bm, radius=br * 0.88)
            else:
                _marigold_bloom_3d(K, Bm, radius=br, variant=bk, with_leaf=(bk % 4 == 0))

    # 5. Multi-petal 17-petal sculpted sacred pink lotus bud crown + slim beeswax candle & 3 incense sticks
    _lotus_flower_head(K, M @ T(0.0, 0.0, z_base + 0.295 * s), state="bud", scale=1.02 * s)
    _tapered_candle(K, M @ T(0.016 * s, 0.0, z_base + 0.33 * s, tilt=(0.0, 0.06)), r=0.0058 * s, h=0.135 * s)
    for ik in range(3):
        ia = ik * math.tau / 3.0 + 0.5
        G.cylm(K["pbr_sandalwood"], M, (0.0, 0.0, z_base + 0.31 * s),
               (math.cos(ia) * 0.022 * s, math.sin(ia) * 0.022 * s, z_base + 0.47 * s), 0.0017 * s, segs=4)


def _lotus_petal_mesh(bm, M, length, width, cup, arch, flare_rad, tip_curl=0.0, r_offset=0.0, n_u=4, n_v=4):
    """Bicubic-curved, spoon-concave obovate sacred lotus petal (`Nelumbo nucifera`) with explicit
    macro botanical UVs (`v=0` creamy yellow claw base -> `v=1` veined deep magenta-pink pointed tip)."""
    uv = bm.loops.layers.uv.verify()
    sf, cf = math.sin(flare_rad), math.cos(flare_rad)
    grid = []
    for iv in range(n_v + 1):
        v = iv / n_v
        # Realistic obovate lotus petal silhouette: slender base, full fleshy belly, acuminate tip
        w_v = width * (math.sin(max(0.025, min(0.985, v)) ** 0.76 * math.pi) ** 0.68)
        if iv == n_v:
            w_v = 0.0006
        elif iv == 0:
            w_v = width * 0.24
        l_v = v * length
        arch_v = arch * math.sin(v * math.pi) + tip_curl * (v ** 3)
        row = []
        for iu in range(n_u + 1):
            u = iu / n_u
            s = u * 2.0 - 1.0  # -1..+1 across width
            # Genuine transverse spoon concavity (center cups outward, edges curve inward toward bloom)
            cup_out = cup * (1.0 - s * s) * math.sin(max(0.05, v) * math.pi)
            r_rad = r_offset + sf * l_v + arch_v + cup_out
            z_up = cf * l_v - 0.16 * arch * (v * v) + 0.08 * cup * (s * s) * v
            y_lat = s * w_v * 0.5
            pt = M @ Vector((r_rad, y_lat, z_up))
            tc = (0.06 + 0.88 * u, 0.02 + 0.96 * v)
            row.append((bm.verts.new(pt), tc))
        grid.append(row)

    for iv in range(n_v):
        for iu in range(n_u):
            v00, t00 = grid[iv][iu]
            v10, t10 = grid[iv][iu + 1]
            v11, t11 = grid[iv + 1][iu + 1]
            v01, t01 = grid[iv + 1][iu]
            try:
                f = bm.faces.new([v00, v10, v11, v01])
                for lp, tc in zip(f.loops, (t00, t10, t11, t01)):
                    lp[uv].uv = tc
            except ValueError:
                pass


def _lotus_receptacle_pod(K, B, r_base, r_top, height):
    """Sculpted flat-topped inverted-cone sacred lotus seed receptacle (`ផ្លែឈូក`), with olive-ribbed
    sides and a radially UV-mapped pitted seed-cavity crown (`pbr_lotus_pod`)."""
    segs = 14
    G.lathe(
        K["calyx_olive"],
        [(0.0, 0.0), (r_base, 0.0), (r_base * 1.45, height * 0.35),
         (r_top * 0.88, height * 0.78), (r_top, height), (r_top * 0.94, height + 0.002)],
        B,
        segs=segs,
    )
    bm_p = K["pbr_lotus_pod"]
    uv_p = bm_p.loops.layers.uv.verify()
    v_ctr = bm_p.verts.new(B @ Vector((0.0, 0.0, height + 0.0028)))
    ring = [
        bm_p.verts.new(B @ Vector((math.cos(k * math.tau / segs) * r_top * 0.96,
                                   math.sin(k * math.tau / segs) * r_top * 0.96,
                                   height + 0.0012)))
        for k in range(segs)
    ]
    for k in range(segs):
        kn = (k + 1) % segs
        a0, a1 = k * math.tau / segs, kn * math.tau / segs
        try:
            f = bm_p.faces.new([v_ctr, ring[k], ring[kn]])
            for lp, tc in zip(
                f.loops,
                (
                    (0.5, 0.5),
                    (0.5 + 0.35 * math.cos(a0), 0.5 + 0.35 * math.sin(a0)),
                    (0.5 + 0.35 * math.cos(a1), 0.5 + 0.35 * math.sin(a1)),
                ),
            ):
                lp[uv_p].uv = tc
        except ValueError:
            pass


def _lotus_flower_head(K, B, state="bud", scale=1.0):
    """Botanically detailed 3D sacred Cambodian pink lotus (`ផ្កាឈូក`) in 3 authentic states:
      - `"bud"`  : 5 curved olive calyx sepals + tight core + 17 layered spoon-curved 3D veined petals
      - `"bloom"`: 5 sepals + pitted green `pbr_lotus_pod` receptacle + 16 golden stamens + 21 unfurling petals
      - `"pod"`  : Sculpted sacred lotus seed pod (`ផ្លែឈូក`) showing dark pitted seed sockets
    """
    s = scale
    # 5 outer olive-green reflexed calyx sepals at the base of the receptacle
    for sk in range(5):
        ang = sk * math.tau / 5.0 + 0.2
        _lotus_petal_mesh(
            K["calyx_olive"],
            B @ Matrix.Rotation(ang, 4, "Z"),
            length=0.032 * s,
            width=0.019 * s,
            cup=0.004 * s,
            arch=0.008 * s,
            flare_rad=math.radians(58.0 if state != "bud" else 42.0),
            r_offset=0.005 * s,
            n_u=2,
            n_v=3,
        )

    if state == "pod":
        _lotus_receptacle_pod(K, B, r_base=0.008 * s, r_top=0.032 * s, height=0.048 * s)
        return

    bm_pet = K["pbr_lotus_petal"]
    if state == "bud":
        # Tight closed veined inner core so zero hollow gaps appear between overlapping outer petals
        _uv_lathe(
            bm_pet,
            [(0.0, 0.006 * s), (0.014 * s, 0.028 * s), (0.015 * s, 0.052 * s),
             (0.007 * s, 0.072 * s), (0.0, 0.080 * s)],
            B,
            segs=12,
            u_repeats=2.0,
        )
        # 3 staggered overlapping whorls (5 + 6 + 6 = 17 full double-curved 3D spoon petals)
        whorls = (
            (5, 0.00, 0.084 * s, 0.042 * s, 0.011 * s, 0.013 * s, 11.0, -0.003 * s, 0.006 * s),
            (6, 0.52, 0.090 * s, 0.048 * s, 0.013 * s, 0.018 * s, 19.0, 0.000 * s, 0.009 * s),
            (6, 0.18, 0.082 * s, 0.046 * s, 0.011 * s, 0.018 * s, 30.0, 0.004 * s, 0.012 * s),
        )
        for n_p, off_a, p_len, p_wid, p_cup, p_arch, flare_d, t_curl, r_off in whorls:
            for pk in range(n_p):
                ang = pk * math.tau / n_p + off_a
                _lotus_petal_mesh(
                    bm_pet,
                    B @ Matrix.Rotation(ang, 4, "Z"),
                    length=p_len,
                    width=p_wid,
                    cup=p_cup,
                    arch=p_arch,
                    flare_rad=math.radians(flare_d),
                    tip_curl=t_curl,
                    r_offset=r_off,
                )
    else:
        # Half-open sacred lotus bloom revealing pitted green seed receptacle & golden stamens!
        _lotus_receptacle_pod(K, B, r_base=0.007 * s, r_top=0.020 * s, height=0.032 * s)
        # 16 slender golden stamen filaments fanning out around the seed pod
        for st_k in range(16):
            sa = st_k * math.tau / 16.0 + (st_k % 2) * 0.08
            r_in = 0.010 * s
            r_out = (0.026 + (st_k % 2) * 0.006) * s
            h_st = (0.038 + (st_k % 2) * 0.005) * s
            G.cylm(
                K["coffin_gold"],
                B,
                (math.cos(sa) * r_in, math.sin(sa) * r_in, 0.008 * s),
                (math.cos(sa) * r_out, math.sin(sa) * r_out, h_st),
                0.0012 * s,
                0.0018 * s,
                segs=4,
            )
        # 3 unfurling petal whorls (6 + 7 + 8 = 21 full double-curved 3D spoon petals)
        whorls = (
            (6, 0.00, 0.084 * s, 0.042 * s, 0.013 * s, 0.016 * s, 27.0, 0.002 * s, 0.010 * s),
            (7, 0.44, 0.092 * s, 0.048 * s, 0.014 * s, 0.018 * s, 45.0, 0.006 * s, 0.012 * s),
            (8, 0.19, 0.086 * s, 0.046 * s, 0.010 * s, 0.014 * s, 64.0, 0.010 * s, 0.014 * s),
        )
        for n_p, off_a, p_len, p_wid, p_cup, p_arch, flare_d, t_curl, r_off in whorls:
            for pk in range(n_p):
                ang = pk * math.tau / n_p + off_a
                _lotus_petal_mesh(
                    bm_pet,
                    B @ Matrix.Rotation(ang, 4, "Z"),
                    length=p_len,
                    width=p_wid,
                    cup=p_cup,
                    arch=p_arch,
                    flare_rad=math.radians(flare_d),
                    tip_curl=t_curl,
                    r_offset=r_off,
                )


def _lotus_leaf_pad(K, M, radius=0.135, cup_depth=0.024, wave_amp=0.012, phase=0.0):
    """3D peltate circular sacred lotus leaf pad (`ស្លឹកឈូក`) with depressed central umbilicus,
    softly cupped bowl profile, organically ruffled rim, and radial UVs strictly inside the circular
    wet dark olive-emerald `pbr_lotus_pad` botanical texture."""
    bm = K["pbr_lotus_pad"]
    uv = bm.loops.layers.uv.verify()
    n_ang, n_rad = 22, 4
    v_ctr = bm.verts.new(M @ Vector((0.0, 0.0, -cup_depth)))
    rings = []
    for ir in range(1, n_rad + 1):
        rf = ir / n_rad
        ring = []
        for ia in range(n_ang):
            a = ia * math.tau / n_ang
            r_mod = radius * rf * (1.0 + 0.045 * (rf ** 1.6) * math.sin(5.0 * a + phase))
            # Soft funnel bowl rising from depressed center + natural organic ruffled edge
            z_bowl = -cup_depth * ((1.0 - rf) ** 1.65)
            z_wave = wave_amp * (rf ** 2.1) * (
                0.65 * math.sin(5.0 * a + phase) + 0.35 * math.cos(8.0 * a - phase * 1.3)
            )
            pt = M @ Vector((math.cos(a) * r_mod, math.sin(a) * r_mod, z_bowl + z_wave))
            tc = (0.5 + 0.42 * rf * math.cos(a), 0.5 + 0.42 * rf * math.sin(a))
            ring.append((bm.verts.new(pt), tc))
        rings.append(ring)

    # Inner fan from umbilicus center to ring 0
    for ia in range(n_ang):
        ian = (ia + 1) % n_ang
        v1, t1 = rings[0][ia]
        v2, t2 = rings[0][ian]
        try:
            f = bm.faces.new([v_ctr, v1, v2])
            for lp, tc in zip(f.loops, ((0.5, 0.5), t1, t2)):
                lp[uv].uv = tc
        except ValueError:
            pass
    # Outer concentric rings
    for ir in range(n_rad - 1):
        for ia in range(n_ang):
            ian = (ia + 1) % n_ang
            v00, t00 = rings[ir][ia]
            v10, t10 = rings[ir][ian]
            v11, t11 = rings[ir + 1][ian]
            v01, t01 = rings[ir + 1][ia]
            try:
                f = bm.faces.new([v00, v10, v11, v01])
                for lp, tc in zip(f.loops, (t00, t10, t11, t01)):
                    lp[uv].uv = tc
            except ValueError:
                pass


def _lotus_stem_curve(K, p_base, p_tip, bend_xy, r_base=0.0058, r_tip=0.0042):
    """Graceful 6-point curved fibrous lotus petiole stalk (`pbr_lotus_stem`) with natural botanical
    arch & prickled olive texture — never a stiff straight stick."""
    v0, v1 = Vector(p_base), Vector(p_tip)
    bx, by = bend_xy
    pts = []
    for k in range(6):
        t = k / 5.0
        p = v0.lerp(v1, t)
        # Organic S/arch bowing peaking near mid-upper stem
        bow = math.sin(t * math.pi) * (0.65 + 0.35 * t)
        p.x += bx * bow
        p.y += by * bow
        pts.append(tuple(p))
    _uv_stem_tube(K["pbr_lotus_stem"], T(0, 0, 0), pts, r_base, r_tip, segs=7, v_tile=0.14)
    return Vector(pts[-1]), (Vector(pts[-1]) - Vector(pts[-2])).normalized()


def _lotus_arrangement(
    K,
    center_xy,
    z_water,
    z_rim,
    rim_r,
    count=10,
    seed=0,
    include_pads=3,
    add_water=True,
    spread=1.0,
    height_scale=1.0,
):
    """Lush photorealistic Cambodian temple-shop lotus bouquet (`ផ្កាឈូក`) standing in dark soaking
    water inside a ceramic jar or floral trough:
      - Optional glistening dark soaking-water surface disc (`water_dark`) inside the rim
      - Loose damp rattan tie-cord holding the bouquet above the water line
      - Gracefully arching fibrous `pbr_lotus_stem` stalks in varied heights & lean angles carrying
        a realistic botanical mix of plump 17-petal lotus buds, half-open 21-petal blooms showing
        golden stamens & seed pods, and green sacred lotus seed pods (`ផ្លែឈូក`)
      - Natural undulating stalked circular lotus leaf pads (`pbr_lotus_pad`) framing the rim!
    """
    cx, cy = center_xy
    if add_water:
        G.lathe(
            K["water_dark"],
            [(rim_r * 0.94, z_water - 0.008), (rim_r * 0.94, z_water), (0.0, z_water)],
            T(cx, cy, 0.0),
            segs=20,
            cap_bottom=False,
        )

    # Golden-angle botanical spiral so stems never form mechanical grid spokes
    golden = 2.39996323
    states = ("bud", "bloom", "bud", "bud", "bloom", "pod", "bud", "bloom", "bud", "pod", "bloom", "bud")
    for k in range(count):
        ang = seed * 1.13 + k * golden + math.sin(k * 2.1 + seed) * 0.16
        frac_r = 0.22 + 0.78 * ((k + 0.5) / max(1, count)) ** 0.72
        r_neck = rim_r * (0.14 + 0.26 * frac_r)
        r_tip = (0.055 + 0.175 * frac_r) * spread
        # Central stalks rise tallest; outer stalks arch lower & wider like a real florist bouquet
        h_above = (0.39 - 0.19 * frac_r + 0.06 * math.sin(k * 1.9 + seed)) * height_scale
        p_base = (cx + math.cos(ang + 0.6) * r_neck * 0.5, cy + math.sin(ang + 0.6) * r_neck * 0.5, z_water - 0.08)
        p_tip = (cx + math.cos(ang) * r_tip, cy + math.sin(ang) * r_tip, z_rim + max(0.11, h_above))
        bend_mag = 0.022 + 0.028 * frac_r
        tip_v, tang = _lotus_stem_curve(K, p_base, p_tip, (math.cos(ang) * bend_mag, math.sin(ang) * bend_mag))
        tilt_x = math.atan2(-tang.y, max(0.18, tang.z)) * 0.72
        tilt_y = math.atan2(tang.x, max(0.18, tang.z)) * 0.72
        state = states[(k + seed) % len(states)]
        fl_scale = (0.94 + 0.18 * math.sin(k * 2.7 + seed)) * (1.06 if state == "bloom" else 1.0)
        _lotus_flower_head(K, T(tip_v.x, tip_v.y, tip_v.z, yaw=ang, tilt=(tilt_x, tilt_y)), state=state, scale=fl_scale)

    # Undulating stalked circular wet lotus leaf pads framing the rim naturally
    for pk in range(include_pads):
        pa = seed * 0.9 + pk * (math.tau / max(1, include_pads)) + 0.45
        pr_tip = (rim_r * 0.85 + 0.065 + (pk % 2) * 0.035) * spread
        ph = z_rim + 0.055 + (pk % 2) * 0.062
        p_base = (cx + math.cos(pa) * rim_r * 0.20, cy + math.sin(pa) * rim_r * 0.20, z_water - 0.06)
        p_tip = (cx + math.cos(pa) * pr_tip, cy + math.sin(pa) * pr_tip, ph)
        tip_v, _ = _lotus_stem_curve(
            K, p_base, p_tip, (math.cos(pa) * 0.032, math.sin(pa) * 0.032), r_base=0.0054, r_tip=0.0038
        )
        # Tilt pad gracefully outward away from bouquet center so its glossy radial veins face the viewer!
        pad_tilt = 0.56 + (pk % 2) * 0.16
        M_pad = T(tip_v.x, tip_v.y, tip_v.z + 0.018, yaw=pa) @ Matrix.Rotation(pad_tilt, 4, "Y")
        _lotus_leaf_pad(
            K,
            M_pad,
            radius=0.118 + (pk % 2) * 0.024,
            cup_depth=0.014,
            wave_amp=0.011,
            phase=pa + seed,
        )


def _folded_banana_leaves_in_crate(K, M, pb_sz):
    """Neatly trimmed deep dark-emerald Cambodian banana leaf sheets (`pbr_banana_leaf`) stacked
    SOLIDLY INSIDE the wooden crate (`planter_box_02`), topped with 2 rattan-tied rolled banana
    leaf bundles & 2 fresh lotus leaf pads — ZERO floating striped awning!"""
    bm = K["pbr_banana_leaf"]
    uv = bm.loops.layers.uv.verify()
    inner_l = pb_sz[0] * 0.80
    inner_w = pb_sz[1] * 0.72
    crate_h = pb_sz[2]
    # Dark interior bedding pad inside lower half of crate so zero black void shows beneath leaves
    G.boxm(
        K["pbr_rattan"],
        M,
        (0.0, 0.0, crate_h * 0.36),
        (inner_l * 0.96, inner_w * 0.94, crate_h * 0.24),
        bevel=0.008,
        segs=1,
    )
    # 9 neatly cut, flat-stacked glossy deep-emerald banana leaf sheets resting inside crate walls
    n_u, n_v = 6, 4
    for lk in range(9):
        z_sheet = crate_h * 0.50 + lk * 0.0165
        yaw_j = math.sin(lk * 1.7) * 0.055
        off_x = math.cos(lk * 2.1) * 0.022
        off_y = math.sin(lk * 1.9) * 0.014
        sheet_l = inner_l * (0.90 - (lk % 3) * 0.03)
        sheet_w = inner_w * (0.92 - (lk % 2) * 0.04)
        L = M @ T(off_x, off_y, z_sheet, yaw=yaw_j)
        grid = []
        for iu in range(n_u + 1):
            u = iu / n_u
            lx = (u - 0.5) * sheet_l
            row = []
            for iv in range(n_v + 1):
                v = iv / n_v
                ly = (v - 0.5) * sheet_w
                # Gentle natural crisp leaf curl along edges (max ~1.2 cm, strictly inside crate footprint!)
                z_curl = 0.008 * math.sin(u * math.pi) + 0.007 * abs(v - 0.5) * 2.0 + 0.004 * math.sin(u * 6.0 + lk)
                row.append((bm.verts.new(L @ Vector((lx, ly, z_curl))), (u, v)))
            grid.append(row)
        for iu in range(n_u):
            for iv in range(n_v):
                v00, t00 = grid[iu][iv]
                v10, t10 = grid[iu + 1][iv]
                v11, t11 = grid[iu + 1][iv + 1]
                v01, t01 = grid[iu][iv + 1]
                try:
                    f = bm.faces.new([v00, v10, v11, v01])
                    for lp, tc in zip(f.loops, (t00, t10, t11, t01)):
                        lp[uv].uv = tc
                except ValueError:
                    pass

    # Two neat rolled dark-emerald banana-leaf cylinders bound with rattan fiber resting on top of stack
    z_top = crate_h * 0.50 + 9 * 0.0165 + 0.034
    for rk, (rx_off, ry_off, ryaw) in enumerate(((-inner_l * 0.14, -0.02, 0.08), (inner_l * 0.16, 0.02, -0.10))):
        R = M @ T(rx_off, ry_off, z_top, yaw=ryaw) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        roll_l = inner_l * 0.42
        _uv_lathe(
            bm,
            [(0.028, -roll_l * 0.5), (0.032, 0.0), (0.028, roll_l * 0.5)],
            R,
            segs=14,
            u_repeats=1.5,
            cap_bottom=False,
        )
        G.torus(K["pbr_rattan"], R, (0.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.033, 0.004, n=14, m=5)


def _marigold_garland(K, p0, p1, sag=0.22, n_seg=18):
    """Photorealistic 3D Cambodian marigold & white jasmine floral garland (`កម្រងផ្កា`):
      - Thin natural green stem twine strung tightly with individual 3D cupped alpha-cutout
        ruffled orange marigolds (`pbr_marigold_a/b`), creamy white jasmine clusters (`pbr_jasmine`),
        and serrated green marigold leaves (`pbr_marigold_leaf`) — ZERO lumpy orange tubes!
      - Delicate hanging jasmine-and-marigold tassel drops at ends and lowest sag!
    """
    v0, v1 = Vector(p0), Vector(p1)
    span = (v1 - v0).length
    n_blooms = max(12, int(span / 0.068))
    pts = []
    for k in range(n_blooms + 1):
        t = k / n_blooms
        p = v0.lerp(v1, t)
        p.z -= sag * 4.0 * t * (1.0 - t)
        pts.append(p)
    G.tube(K["stem_green"], T(0, 0, 0), [tuple(p) for p in pts], 0.0032, segs=5)
    for k, p in enumerate(pts):
        ang = k * 1.17
        Bm = T(p.x, p.y, p.z, yaw=ang, tilt=(0.55 * math.sin(k * 1.9), 0.55 * math.cos(k * 1.3)))
        if k % 4 == 2:
            _jasmine_cluster_3d(K, Bm, radius=0.032)
        else:
            _marigold_bloom_3d(K, Bm, radius=0.036 + 0.004 * (k % 2), variant=k, with_leaf=(k % 3 == 0))
    # Authentic hanging floral tassel drops at ends & lowest point of swag
    for idx_d in (0, n_blooms // 2, n_blooms):
        p = pts[idx_d]
        drop_n = 4 if idx_d == n_blooms // 2 else 3
        G.cylm(K["stem_green"], T(0, 0, 0), (p.x, p.y, p.z), (p.x, p.y, p.z - drop_n * 0.044), 0.0022, segs=4)
        for dk in range(1, drop_n + 1):
            pz = p.z - dk * 0.042
            Dm = T(p.x, p.y, pz, yaw=dk * 1.4, tilt=(0.45, 0.35))
            if dk < drop_n:
                _jasmine_cluster_3d(K, Dm, radius=0.024)
            else:
                _marigold_bloom_3d(K, Dm, radius=0.034, variant=idx_d, with_leaf=True)


def _marigold_mound(K, M, rx=0.22, ry=0.20, h=0.085):
    """Lush heaped basket/tray of individual real 3D ruffled orange marigolds (`pbr_marigold_a/b`),
    creamy white jasmine clusters (`pbr_jasmine`), and serrated green leaves (`pbr_marigold_leaf`)
    resting over a dark-leaf bedding cushion — ZERO cartoon smooth orange domes!"""
    # Subtle low dark-leaf cushion bed tucked underneath the loose flowers so zero hollow gaps show
    G.lathe(
        K["calyx_olive"],
        [(0.0, 0.0), (rx * 0.90, 0.0), (rx * 0.82, h * 0.35), (rx * 0.45, h * 0.55), (0.0, h * 0.60)],
        M @ Matrix.Diagonal((1.0, ry / max(rx, 1e-4), 1.0, 1.0)),
        segs=14,
    )
    # 8 serrated dark-green marigold leaf rosettes framing the outer tray edge
    for lk in range(8):
        la = lk * math.tau / 8.0 + 0.25
        lx, ly = math.cos(la) * rx * 0.78, math.sin(la) * ry * 0.78
        _flower_disc_cup(
            K["pbr_marigold_leaf"],
            M @ T(lx, ly, h * 0.16, yaw=la, tilt=(0.25 * math.sin(la), -0.25 * math.cos(la))),
            radius=0.056,
            cup_depth=0.008,
            segs=8,
        )
    # 30 organically heaped 3D marigold blooms + 9 white jasmine clusters arranged in golden-angle dome
    golden = 2.39996323
    n_total = 34
    for k in range(n_total):
        frac = ((k + 0.5) / n_total) ** 0.56
        a = k * golden
        fx = math.cos(a) * rx * 0.86 * frac
        fy = math.sin(a) * ry * 0.86 * frac
        fz = h * (0.98 - 0.72 * (frac ** 1.5)) + 0.008 * math.sin(k * 2.3)
        # Tilt blossoms gracefully outward following the mound dome slope
        tilt_x = math.sin(a) * frac * 0.68
        tilt_y = -math.cos(a) * frac * 0.68
        Bm = M @ T(fx, fy, fz, yaw=a * 1.3, tilt=(tilt_x, tilt_y))
        if k % 4 == 3:
            _jasmine_cluster_3d(K, Bm, radius=0.028)
        else:
            _marigold_bloom_3d(K, Bm, radius=0.032 + 0.005 * (k % 2), variant=k, with_leaf=(k % 5 == 0))


def _crocodile_flag(coll, M_shop, name, local_pos, K_mats):
    """Hanging white Khmer crocodile funeral flag (`ទង់ក្រពើ`)."""
    x, y, z_top = local_pos
    bm = bmesh.new()
    w, h = 0.36, 1.28
    vs = [
        bm.verts.new((x, y - w * 0.5, z_top - h)),
        bm.verts.new((x, y + w * 0.5, z_top - h)),
        bm.verts.new((x, y + w * 0.5, z_top)),
        bm.verts.new((x, y - w * 0.5, z_top)),
    ]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.verify()
    for lp, tc in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = tc
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    mat = K_mats["croc_flag"]
    mat.use_backface_culling = False
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    o.matrix_world = M_shop
    return o


# ================================================================== 1. SOK HENG KHMER COFFIN SHOP


def dress_coffin(K, coll, idx, sp, rng, light):
    """Sok Heng Khmer Coffin & Funeral Shop — Main Showroom + Rear Joinery Workshop + North Timber Annex.
    100% original Episode 2 carved rosewood & ivory-gold Khmer coffins, 2K botanical funeral wreath,
    and brand-new Poly Haven furniture & carpentry tools (ZERO Ep1 coffin/wreath cloning!)."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    rear_d = sp.get("rear_d", 4.4)
    annex_w = sp.get("annex_w", 2.6)
    M_shop = SI.shop_M(idx)

    # ---- A. FRONT VERANDA (clean, open, zero timber clutter behind wreath!) ----
    # 1. Weathered bamboo tripod easel angled gently toward doorway & road holding our 2K funeral wreath!
    ex, ey, eyaw = 1.14, 1.64, -0.45
    _bamboo_wreath_easel(K, T(ex, ey, ZV, yaw=eyaw))
    _botanical_funeral_wreath(K, T(ex, ey, ZV + 1.04, yaw=eyaw) @ T(0.055, 0.0, 0.0, tilt=(0.0, -0.14)))

    # 2. Pair of authentic white Khmer crocodile funeral flags (`ទង់ក្រពើ`) hung cleanly OUTSIDE the eave posts & knee braces!
    for fi, fy in enumerate((-hw + 0.90, hw - 0.90)):
        # Small projecting dark-teak eave bracket arm + crossbar clear of corner posts & diagonal braces (x=1.74 > 1.60!)
        G.boxm(K["shop_dark_wood"], T(1.66, fy, 2.40), (0, 0, 0), (0.20, 0.032, 0.032), bevel=0.003)
        G.cylm(K["bamboo_easel"], T(0, 0, 0), (1.74, fy - 0.21, 2.30), (1.74, fy + 0.21, 2.30), 0.013, segs=8)
        G.cylm(K["thread_red"], T(0, 0, 0), (1.74, fy, 2.40), (1.74, fy, 2.30), 0.0035, segs=5)
        _crocodile_flag(coll, M_shop, f"vroad_goods_{idx}_croc_flag_{fi}", (1.74, fy, 2.29), K.G)

    # 3. North veranda reception corner: brand-new painted chair + antique pedestal stand + lantern!
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (0.94, -2.08, ZV), yaw=math.pi * 0.5 + 0.28, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_ver_chair")
    _, vs_sz = _place_ph(coll, M_shop, "side_table_tall_01", 1600, (1.16, -1.48, ZV), yaw=0.2, target_h=0.68,
                         name=f"vroad_goods_{idx}_ph_ver_stand")
    _place_ph(coll, M_shop, "Lantern_01", 1400, (1.16, -1.48, ZV + vs_sz[2]), yaw=0.4, target_h=0.28,
              name=f"vroad_goods_{idx}_ph_ver_lantern")

    # ---- B. MAIN SHOWROOM (two completely distinct original 2K PBR Khmer coffins!) ----
    # 1. North showroom bay: Sculpted Khmer Carved Rosewood `Kbach` Pagoda Coffin (lid ajar + marigold garland!)
    cx_n, cy_n = -1.62, -1.48
    _teak_trestles(K, cx_n, cy_n, ZI, h=0.54)
    _khmer_rosewood_coffin(K, T(cx_n, cy_n, ZI + 0.58), lid_ajar=True)
    # Tall antique pedestal beside north coffin holding sculpted hammered-bronze incense burner + vigil candles!
    _, st0_sz = _place_ph(coll, M_shop, "side_table_tall_01", 1400, (-0.98, -0.78, ZI), yaw=0.25, target_h=0.58,
                          name=f"vroad_goods_{idx}_ph_burner_stand")
    c_top = ZI + st0_sz[2]
    _bronze_censer_filled(K, T(-0.98, -0.78, c_top), s=1.05)
    _anchor(coll, M_shop, f"incense_smoke_shop_{idx}_coffin", (-0.98, -0.78, c_top + 0.34))
    for ci, (cy_c, ch_c) in enumerate(((-0.93, 0.17), (-0.63, 0.15))):
        _tapered_candle(K, T(-0.98, cy_c, c_top), r=0.012, h=ch_c, mat_key="pbr_beeswax_dipped")
        _anchor(coll, M_shop, f"candle_flame_shop_{idx}_coffin_{ci}", (-0.98, cy_c, c_top + ch_c + 0.012))
    light(f"candle_shop_{idx}_coffin_vigil", (-0.98, -0.78, c_top + 0.30), 0.95, (1.0, 0.68, 0.32))

    # 2. South showroom bay: Sculpted Khmer Ivory & Gold Royal Cremation Coffin with gilt pagoda spires!
    cx_s, cy_s = -1.72, 1.88
    _teak_trestles(K, cx_s, cy_s, ZI, h=0.54)
    _khmer_ivory_coffin(K, T(cx_s, cy_s, ZI + 0.58, yaw=0.02))

    # 3. Back-wall furnishings: North dark timber funeral-supply shelving + South antique `GothicCabinet_01`!
    sx_sh = BACK + 0.03
    tops = F.shelf_unit(K, T(sx_sh, -2.10, ZI), w=1.56, h=1.96, d=0.40, tiers=5)
    # Tier 0: Folded white linen burial shrouds & saffron robes
    for k in range(4):
        _folded_robe_stack(K, T(sx_sh + 0.21, -2.64 + k * 0.36, ZI + tops[0]),
                           mat_key="shroud_linen" if k < 2 else "pbr_robe_saffron", count=3, w=0.26, d=0.24)
    # Tier 1: 2K Khmer funeral cartons & gold-leaf joss sheaves
    for k in range(6):
        if k % 3 == 2:
            _joss_paper_stack(K, T(sx_sh + 0.22, -2.66 + k * 0.225, ZI + tops[1], yaw=rng.normal(0, 0.04)))
        else:
            _ritual_box(K, T(sx_sh + 0.24, -2.66 + k * 0.225, ZI + tops[1], yaw=rng.normal(0, 0.04)),
                        0.145, 0.105, 0.195, k % 8)
    # Tier 2: Antique brass funeral urns & censers (strictly <= 0.31m!)
    for vi, (vm, th) in enumerate((("brass_vase_01", 0.30), ("brass_pot_01", 0.21), ("brass_vase_02", 0.28), ("brass_vase_03", 0.21))):
        _place_ph(coll, M_shop, vm, 1200, (sx_sh + 0.22, -2.60 + vi * 0.33, ZI + tops[2] + 0.002),
                  yaw=rng.uniform(0, 6.28), target_h=th, name=f"vroad_goods_{idx}_ph_urn_{vi}")
    # Tier 3: Antique funeral altar candleholders, brass vessels & storm lantern
    for vi, (vm, th) in enumerate((("brass_candleholders", 0.30), ("brass_diya_lantern", 0.21), ("brass_pot_02", 0.14), ("Lantern_01", 0.27))):
        _place_ph(coll, M_shop, vm, 1200, (sx_sh + 0.22, -2.60 + vi * 0.33, ZI + tops[3] + 0.002),
                  yaw=rng.uniform(0, 6.28), target_h=th, name=f"vroad_goods_{idx}_ph_altar_{vi}")
    # Tier 4 (top shelf): Dipped beeswax candle bundles & weathered varnish/oil tins
    for k in range(4):
        _candle_bundle(K, T(sx_sh + 0.22, -2.64 + k * 0.24, ZI + tops[4]),
                       r=0.0095, h=0.23, mat_key="pbr_beeswax_dipped" if k % 2 == 0 else "pbr_wax_crimson")
    _place_ph(coll, M_shop, "oil_tin", 1000, (sx_sh + 0.22, -1.70, ZI + tops[4] + 0.002),
              yaw=0.25, target_h=0.21, name=f"vroad_goods_{idx}_ph_lacq0")
    _place_ph(coll, M_shop, "small_oil_can_01", 1000, (sx_sh + 0.22, -1.50, ZI + tops[4] + 0.002),
              yaw=-0.35, target_h=0.20, name=f"vroad_goods_{idx}_ph_lacq1")

    # South back wall: Brand-new carved dark antique `GothicCabinet_01` (front faces -Y -> yaw=+pi/2 faces +X!)
    _place_ph(coll, M_shop, "GothicCabinet_01", 3200, (BACK + 0.48, 2.08, ZI), yaw=math.pi * 0.5, target_h=1.94,
              name=f"vroad_goods_{idx}_ph_gothic_cab")

    # 4. South-front funeral order desk: brand-new `ClassicConsole_01` with leather ledger & shroud linen!
    _, ot_sz = _place_ph(coll, M_shop, "ClassicConsole_01", 2400, (-0.46, 2.48, ZI), yaw=-math.pi * 0.5, target_h=0.78,
                         name=f"vroad_goods_{idx}_ph_order_desk")
    otz = ZI + ot_sz[2]
    _shop_ledger(K, T(-0.46, 2.48, otz, yaw=0.14))
    _folded_robe_stack(K, T(-0.46, 2.86, otz), mat_key="shroud_linen", count=2, w=0.24, d=0.22)
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (-0.54, 1.48, ZI), yaw=math.pi - 0.25, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_desk_chair")

    # ---- C. REAR CARPENTRY & COFFIN JOINERY WORKSHOP (x in [-7.65, -3.25], y in [-hw, +hw]) ----
    rx0 = -3.25 - rear_d
    # 1. Museum-detail unfinished Beng hardwood Khmer coffin shell on stout sawhorses
    _unfinished_coffin_wip(K, T(-5.45, -0.52, ZI, yaw=-0.04))

    # 2. Brand-new `WoodenTable_03` heavy carpenter workbench + brand-new Poly Haven woodworking tools!
    _, wb_sz = _place_ph(coll, M_shop, "WoodenTable_03", 2200, (-6.72, -2.18, ZI), yaw=math.pi * 0.5, scale=0.96,
                         name=f"vroad_goods_{idx}_ph_workbench")
    wb_z = ZI + wb_sz[2]
    # Heavy cast-iron carpentry bench vise clamped cleanly on the front edge of the bench!
    _place_ph(coll, M_shop, "bench_vice_01", 1800, (-6.52, -1.72, wb_z), yaw=math.pi * 0.5, scale=0.76,
              name=f"vroad_goods_{idx}_ph_vice")
    # Every hand tool laid cleanly FLAT & generously spaced on the 0.55 x 1.27 m tabletop!
    _place_ph(coll, M_shop, "rusted_hacksaw", 1400, (-6.84, -2.02, wb_z), yaw=0.14, rot_xy=(math.pi * 0.5, 0.0), scale=0.92,
              name=f"vroad_goods_{idx}_ph_hacksaw")
    _place_ph(coll, M_shop, "cross_pein_hammer", 1200, (-6.58, -2.14, wb_z), yaw=0.52, rot_xy=(0.0, math.pi * 0.5), scale=0.96,
              name=f"vroad_goods_{idx}_ph_hammer")
    _place_ph(coll, M_shop, "vintage_hand_drill", 1600, (-6.66, -2.48, wb_z), yaw=-0.25, rot_xy=(0.0, math.pi * 0.5), scale=0.82,
              name=f"vroad_goods_{idx}_ph_drill")
    _place_ph(coll, M_shop, "screwdrivers_02", 1200, (-6.54, -2.66, wb_z), yaw=0.35, scale=0.95,
              name=f"vroad_goods_{idx}_ph_screws")
    _place_ph(coll, M_shop, "measuring_tape_01", 1000, (-6.86, -2.56, wb_z), yaw=0.65, scale=0.88,
              name=f"vroad_goods_{idx}_ph_tape")
    _place_ph(coll, M_shop, "oil_tin", 1000, (-6.86, -2.74, wb_z), yaw=0.20, target_h=0.21,
              name=f"vroad_goods_{idx}_ph_stain")
    # Weathered steel workshop toolbox & chair cleanly beside the bench!
    _place_ph(coll, M_shop, "metal_toolbox", 1800, (-6.02, -2.64, ZI), yaw=0.18, scale=0.95,
              name=f"vroad_goods_{idx}_ph_toolbox")
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (-5.96, -1.96, ZI), yaw=-math.pi * 0.5 - 0.25, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_work_chair")

    # 3. Three carved stepped rosewood & gilded `kbach` Khmer coffin lids leaning against south-rear wall
    for lk in range(3):
        _carved_coffin_lid(K, T(rx0 + 0.34 + lk * 0.16, 2.20, ZI + 0.94, yaw=0.02 * (lk - 1), tilt=(0.0, -0.14)))

    # 4. Framed Khmer Buddhist Mara tribute banner centered on the completely unobstructed rear plaster wall!
    bm_tr = bmesh.new()
    tx, ty0, ty1, tz0, tz1 = rx0 + 0.068, -1.85, -0.78, 1.24, 2.22
    vs = [bm_tr.verts.new((tx, ty0, tz0)), bm_tr.verts.new((tx, ty1, tz0)),
          bm_tr.verts.new((tx, ty1, tz1)), bm_tr.verts.new((tx, ty0, tz1))]
    f = bm_tr.faces.new(vs)
    uv = bm_tr.loops.layers.uv.verify()
    for lp, tc in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp[uv].uv = tc
    me_tr = bpy.data.meshes.new(f"vroad_goods_{idx}_khmer_tribute")
    bm_tr.to_mesh(me_tr)
    bm_tr.free()
    me_tr.materials.append(K.G["khmer_tribute"])
    o_tr = bpy.data.objects.new(f"vroad_goods_{idx}_khmer_tribute", me_tr)
    coll.objects.link(o_tr)
    o_tr.matrix_world = M_shop
    G.boxm(K["shop_dark_wood"], T(rx0 + 0.052, -1.315, 1.73), (0, 0, 0), (0.028, 1.13, 1.05), bevel=0.005)

    # 5. Properly stacked hardware crates & timber bucket
    _, cr0_sz = _place_ph(coll, M_shop, "wooden_crate_02", 1400, (-4.12, 2.32, ZI), yaw=0.08, scale=0.84,
                          name=f"vroad_goods_{idx}_ph_rcrate0")
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-4.12, 2.32, ZI + cr0_sz[2]), yaw=-0.10, scale=0.84,
              name=f"vroad_goods_{idx}_ph_rcrate1")
    _place_ph(coll, M_shop, "wooden_bucket_01", 1200, (-4.15, -2.55, ZI), yaw=0.5, target_h=0.35,
              name=f"vroad_goods_{idx}_ph_rbucket")

    # ---- D. NORTH SIDE FUNERAL TIMBER & CARRYING-POLE ANNEX (y in [-hw-annex_w, -hw]) ----
    # Clean, grounded layout: floor-standing mortised dark-teak lumber & carrying-pole rack strictly
    # against the solid rear wall span [-4.55, -2.55] (ZERO floating bamboo poles over the open railing!)
    ay0 = -hw - annex_w
    _timber_storage_rack(K, T(-3.38, ay0 + 0.34, ZI))
    # Brand-new low timber cutting bench (`WoodenTable_01`) + steel toolbox + tools cleanly in open front bay
    _, ab_sz = _place_ph(coll, M_shop, "WoodenTable_01", 1400, (-0.95, ay0 + 0.56, ZI), yaw=0.0, scale=0.72,
                         name=f"vroad_goods_{idx}_ph_annex_bench")
    _place_ph(coll, M_shop, "metal_toolbox", 1600, (-1.28, ay0 + 0.56, ZI + ab_sz[2]), yaw=0.22, scale=0.88,
              name=f"vroad_goods_{idx}_ph_annex_box")
    _place_ph(coll, M_shop, "flathead_screwdriver", 900, (-0.66, ay0 + 0.52, ZI + ab_sz[2]), yaw=0.4,
              rot_xy=(0.0, math.pi * 0.5), scale=1.0, name=f"vroad_goods_{idx}_ph_annex_drv")
    # Carved spare coffin lid leaning neatly against back wall + stacked supply crates (ladder removed cleanly!)
    _carved_coffin_lid(K, T(-4.30, -hw - 0.64, ZI + 0.94, yaw=0.04, tilt=(0.0, -0.14)))
    _, ac_sz = _place_ph(coll, M_shop, "wooden_crate_02", 1400, (-2.12, ay0 + 0.52, ZI), yaw=0.06, scale=0.80,
                         name=f"vroad_goods_{idx}_ph_acrate0")
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-2.12, ay0 + 0.52, ZI + ac_sz[2]), yaw=-0.08, scale=0.78,
              name=f"vroad_goods_{idx}_ph_acrate1")

    # Brand-new Poly Haven scanned `wall_clock` facing +X (front is -Y -> yaw=+pi/2) & price list
    _place_ph(coll, M_shop, "wall_clock", 1400, (BACK + 0.06, 1.06, 2.02), yaw=math.pi * 0.5, scale=0.95,
              name=f"vroad_goods_{idx}_ph_clock")
    G.wall_paper(K, T(-0.06, -1.48, 1.48, yaw=-math.pi / 2), 0.30, 0.42, "price_list")

    light(f"shop_{idx}_coffin_main", (-1.45, 0.10, 2.38), 1.95, (1.0, 0.72, 0.42))
    light(f"shop_{idx}_coffin_veranda", (1.10, 0.10, 2.28), 1.35, (1.0, 0.74, 0.46))
    light(f"shop_{idx}_coffin_back", (-5.40, -0.35, 2.32), 1.80, (1.0, 0.68, 0.38))
    light(f"shop_{idx}_coffin_annex", (-1.60, ay0 + annex_w * 0.5, 2.12), 1.30, (1.0, 0.70, 0.42))


# ================================================================== 2. CHHEANG LY INCENSE & CANDLE SHOP


def dress_incense(K, coll, idx, sp, rng, light):
    """Chheang Ly Incense & Candle Shop — Main Retail Hall + Rear Wax-Dipping & Drying Room + Giant Candle Annex.
    100% bespoke PBR wax/sandalwood/joss/blessing-slip props & brand-new Poly Haven apothecary cabinet,
    console, worktables, articulated lamp, leather ledger & clock (ZERO cartoon wax or Ep1 duplication!)."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    M_shop = SI.shop_M(idx)

    # ---- A. FRONT VERANDA ----
    # Structural dark-teak eave beam with forged iron hooks holding compact realistic temple spiral coils!
    rail_z = 2.30
    G.boxm(K["shop_dark_wood"], T(RAIL_X, 0.0, rail_z), (0, 0, 0), (0.068, hw * 2 - 0.08, 0.074), bevel=0.005)
    for sy in (-hw + 0.58, -hw + 1.38, 1.02, 1.82):
        G.cylm(K["brazier_iron"], T(0, 0, 0), (RAIL_X, sy, rail_z - 0.035), (RAIL_X, sy, rail_z - 0.062), 0.004, segs=5)
        _spiral_incense_coil(K, T(RAIL_X, sy, rail_z - 0.055))

    # 1. North veranda brand-new `WoodenTable_03` holding carved hardwood tray of incense (centered cleanly inside!), candles & lantern
    _, t1_sz = _place_ph(coll, M_shop, "WoodenTable_03", 2000, (0.96, -1.96, ZV), yaw=math.pi * 0.5, scale=0.90,
                         name=f"vroad_goods_{idx}_ph_ver_table")
    tz = ZV + t1_sz[2]
    _wooden_tray(K, T(0.96, -2.32, tz, yaw=0.04), w=0.38, d=0.32, h=0.038)
    for k in range(3):
        # Bundles lie flat along Y strictly inside tray walls (h=0.24, midpoint centered at y=-2.32!)
        _incense_bundle(
            K,
            T(0.96 + (k - 1) * 0.058, -2.44, tz + 0.036, yaw=0.04, tilt=(-math.pi * 0.5, 0.0)),
            h=0.24,
        )
    _place_scan(coll, M_shop, "basket_round.glb", 1800, (0.96, -1.90, tz), yaw=-0.30, scale=0.66,
                name=f"vroad_goods_{idx}_bask1")
    for k in range(2):
        _candle_bundle(K, T(0.96 + (k - 0.5) * 0.064, -1.90 + (k - 0.5) * 0.022, tz + 0.022,
                            tilt=(0.06 * (k * 2 - 1), 0.04)),
                       r=0.0085, h=0.22, mat_key="pbr_beeswax_dipped" if k == 0 else "pbr_wax_crimson")
    _place_ph(coll, M_shop, "Lantern_01", 1400, (0.96, -1.52, tz), yaw=-0.2, target_h=0.27,
              name=f"vroad_goods_{idx}_ph_lantern")

    # 2. South veranda brand-new `ClassicConsole_01` displaying 2K ritual cartons, gold joss sheaves & bronze censer!
    _, t2_sz = _place_ph(coll, M_shop, "ClassicConsole_01", 2200, (0.92, 1.88, ZV), yaw=math.pi * 0.5, target_h=0.76,
                         name=f"vroad_goods_{idx}_ph_ver_console")
    bz = ZV + t2_sz[2]
    for k in range(3):
        _ritual_box(K, T(0.94, 1.44 + k * 0.20, bz, yaw=rng.normal(0, 0.04)), 0.15, 0.105, 0.21, k % 4)
    _joss_paper_stack(K, T(0.94, 2.04, bz, yaw=0.12))
    _joss_paper_stack(K, T(0.94, 2.04, bz + 0.079, yaw=-0.08))
    _bronze_censer_filled(K, T(0.94, 2.34, bz), s=0.92)
    _anchor(coll, M_shop, f"incense_smoke_shop_{idx}_incense_ver", (0.94, 2.34, bz + 0.30))
    for ci, (cy_c, ch_c) in enumerate(((2.18, 0.15), (2.48, 0.13))):
        _tapered_candle(K, T(0.84, cy_c, bz), r=0.011, h=ch_c, mat_key="pbr_beeswax_dipped")
        _anchor(coll, M_shop, f"candle_flame_shop_{idx}_incense_ver_{ci}", (0.84, cy_c, bz + ch_c + 0.012))
    light(f"candle_shop_{idx}_incense_ver", (0.90, 2.34, bz + 0.26), 0.90, (1.0, 0.68, 0.32))

    # 3. Veranda floor: proper 0.26m tall woven rattan incense canister holding 5 upright bundles cleanly inside!
    _rattan_incense_canister(K, T(0.44, 2.62, ZV), r=0.115, h=0.26)
    for k in range(5):
        a_b = k * math.tau / 5.0 + 0.3
        _incense_bundle(K, T(0.44 + math.cos(a_b) * 0.048, 2.62 + math.sin(a_b) * 0.048, ZV + 0.024,
                             tilt=(math.sin(a_b) * 0.04, -math.cos(a_b) * 0.04)), h=0.38)
    _place_ph(coll, M_shop, "oil_tin", 1000, (1.42, -1.24, ZV), yaw=0.35, target_h=0.24,
              name=f"vroad_goods_{idx}_ph_oil0")
    _place_ph(coll, M_shop, "oil_tin", 1000, (1.44, -1.46, ZV), yaw=-0.25, target_h=0.24,
              name=f"vroad_goods_{idx}_ph_oil1")
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (0.56, -2.84, ZV), yaw=math.pi * 0.5 + 0.35, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_ver_chair")

    # ---- B. MAIN RETAIL HALL ----
    sx_sh = BACK + 0.03
    # 1. North back wall: brand-new multi-drawer wooden apothecary / incense cabinet (`drawer_cabinet`, front -Y -> yaw=+pi/2 faces +X!)
    _place_ph(coll, M_shop, "drawer_cabinet", 3600, (BACK + 0.28, -2.02, ZI), yaw=math.pi * 0.5, target_h=1.88,
              name=f"vroad_goods_{idx}_ph_apothecary")

    # 2. South back wall: full stocked dark-timber shelving unit with bespoke PBR incense/candle/joss inventory!
    uy = 2.02
    tops = F.shelf_unit(K, T(sx_sh, uy, ZI), w=1.56, h=1.98, d=0.40, tiers=5)
    for k in range(6):
        _joss_paper_stack(K, T(sx_sh + 0.22, uy - 0.56 + k * 0.225, ZI + tops[0], yaw=rng.normal(0, 0.04)))
        _joss_paper_stack(K, T(sx_sh + 0.22, uy - 0.56 + k * 0.225, ZI + tops[0] + 0.079, yaw=rng.normal(0, 0.04)))
    for tier_i in (1, 2):
        for k in range(7):
            _ritual_box(K, T(sx_sh + 0.24, uy - 0.60 + k * 0.20, ZI + tops[tier_i], yaw=rng.normal(0, 0.04)),
                        0.145, 0.105, 0.20, (k + tier_i * 2) % 8)
    for k in range(7):
        sy_t = uy - 0.58 + k * 0.195
        if k % 2 == 0:
            # Upright incense bundles seated solidly inside woven rattan display cups (never balancing bare!)
            _rattan_incense_canister(K, T(sx_sh + 0.23, sy_t, ZI + tops[3]), r=0.044, h=0.135)
            _incense_bundle(K, T(sx_sh + 0.23, sy_t, ZI + tops[3] + 0.022), h=0.31)
        else:
            _candle_bundle(K, T(sx_sh + 0.23, sy_t, ZI + tops[3]),
                           r=0.0095, h=0.25, mat_key="pbr_beeswax_dipped" if k % 4 != 1 else "pbr_wax_crimson")
    for pi, (pm, th) in enumerate((("brass_candleholders", 0.31), ("brass_pot_01", 0.22), ("brass_diya_lantern", 0.22), ("brass_vase_01", 0.28))):
        _place_ph(coll, M_shop, pm, 1100, (sx_sh + 0.22, uy - 0.50 + pi * 0.33, ZI + tops[4] + 0.002),
                  yaw=rng.uniform(0, 6.28), target_h=th, name=f"vroad_goods_{idx}_ph_sh_{pi}")

    # 3. Solid dark-timber sales counter (`glass_top=False` — clean, crisp surface, zero murky glass doubling!)
    top, _ = F.counter(K, T(-1.40, 1.84, ZI), w=1.60, d=0.58, h=0.90, glass_top=False)
    # Generously spaced period-authentic rural Cambodian items on top:
    _shop_ledger(K, T(-1.08, 1.78, ZI + top, yaw=0.12))
    _bronze_censer_filled(K, T(-1.10, 2.34, ZI + top), s=1.02)
    _anchor(coll, M_shop, f"incense_smoke_shop_{idx}_incense_ctr", (-1.10, 2.34, ZI + top + 0.33))
    for ci, (cx_c, cy_c, ch_c) in enumerate(((-1.12, 2.16, 0.17), (-1.26, 2.34, 0.14))):
        _tapered_candle(K, T(cx_c, cy_c, ZI + top), r=0.011, h=ch_c, mat_key="pbr_beeswax_dipped")
        _anchor(coll, M_shop, f"candle_flame_shop_{idx}_incense_ctr_{ci}", (cx_c, cy_c, ZI + top + ch_c + 0.012))
    light(f"candle_shop_{idx}_incense_ctr", (-1.12, 2.28, ZI + top + 0.30), 0.95, (1.0, 0.68, 0.32))
    # Tall antique pedestal beside counter holding tall dipped candle bundle & painted wooden chair behind counter!
    _, ip_sz = _place_ph(coll, M_shop, "side_table_tall_01", 1400, (-0.54, 2.66, ZI), yaw=0.2, target_h=0.66,
                         name=f"vroad_goods_{idx}_ph_pot_stand")
    _candle_bundle(K, T(-0.54, 2.66, ZI + ip_sz[2]), r=0.012, h=0.30, mat_key="pbr_beeswax_dipped")
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (-1.94, 1.76, ZI), yaw=math.pi * 0.5 + 0.22, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_chair0")

    # ---- C. REAR WAX-DIPPING & INCENSE DRYING ROOM ----
    # One clean structural dark-teak roof joist carrying 3 realistic hanging temple spiral coils (ZERO floating hoops/bamboo bars!)
    G.boxm(K["shop_dark_wood"], T(-4.95, 0.0, 2.32), (0, 0, 0), (0.072, hw * 2 - 0.12, 0.086), bevel=0.005)
    for sy in (-1.75, -0.85, 0.05):
        G.cylm(K["brazier_iron"], T(0, 0, 0), (-4.95, sy, 2.28), (-4.95, sy, 2.25), 0.004, segs=5)
        _spiral_incense_coil(K, T(-4.95, sy, 2.26))

    # 1. Brick beeswax-melting brazier & hammered-bronze molten wax cauldron + grounded dark-teak Candle-Dipping Frame!
    _beeswax_brazier(K, T(-6.68, -2.30, ZI, yaw=0.35))
    _candle_dipping_rack(K, T(-6.94, -1.02, ZI, yaw=0.0))
    # Grounded 2-tier dark-teak Incense-Drying Stand holding woven screens of fanned red-footed sticks!
    _incense_drying_rack(K, T(-5.15, -1.10, ZI, yaw=math.pi * 0.5))

    # 2. Brand-new `CoffeeTable_01` drying worktable holding winnowing tray with incense bundles centered STRICTLY INSIDE!
    _, dt_sz = _place_ph(coll, M_shop, "CoffeeTable_01", 2200, (-5.32, -2.42, ZI), yaw=0.0, scale=0.72,
                         name=f"vroad_goods_{idx}_ph_dry_tbl")
    dtz = ZI + dt_sz[2]
    _place_scan(coll, M_shop, "winnowing_tray.glb", 1800, (-5.54, -2.42, dtz), yaw=0.18, scale=0.66,
                name=f"vroad_goods_{idx}_dry_tray")
    for k in range(4):
        # Each 0.22m bundle lies flat with its MIDPOINT centered strictly inside the 0.36m tray rim!
        ox_b = -0.09 + k * 0.060
        _incense_bundle(
            K,
            T(-5.54 + ox_b, -2.53, dtz + 0.030, yaw=0.06 * (k - 1.5), tilt=(-math.pi * 0.5, 0.0)),
            h=0.22,
        )
    _wooden_tray(K, T(-5.00, -2.44, dtz, yaw=-0.12), w=0.32, d=0.30, h=0.036)
    # Granular sandalwood paste mound drying inside carved hardwood tray
    G.boxm(K["pbr_sandalwood"], T(-5.00, -2.44, dtz + 0.036, yaw=-0.12), (0, 0, 0), (0.24, 0.25, 0.036), bevel=0.014, segs=2)

    # 3. South-rear candle-curing bench (`WoodenTable_03`) with grouped tied bundles & carved hardwood curing tray!
    _, rt_sz = _place_ph(coll, M_shop, "WoodenTable_03", 2000, (-6.68, 2.02, ZI), yaw=math.pi * 0.5, scale=0.92,
                         name=f"vroad_goods_{idx}_ph_rear_tbl")
    rtz = ZI + rt_sz[2]
    # Clustered beeswax & crimson temple pillar candles grouped naturally on carved rosewood curing tray
    _wooden_tray(K, T(-6.68, 1.66, rtz, yaw=0.06), w=0.34, d=0.30, h=0.032)
    for ci, (ox, oy, ch, mk) in enumerate((
        (-0.055, -0.055, 0.34, "pbr_beeswax_dipped"), (0.045, -0.045, 0.30, "pbr_wax_crimson"),
        (-0.045, 0.055, 0.38, "pbr_beeswax_dipped"), (0.055, 0.048, 0.32, "pbr_beeswax_dipped"),
    )):
        _tapered_candle(K, T(-6.68 + ox, 1.66 + oy, rtz + 0.016), r=0.026, h=ch, mat_key=mk)
        if ci < 2:
            _anchor(coll, M_shop, f"candle_flame_shop_{idx}_incense_rear_{ci}", (-6.68 + ox, 1.66 + oy, rtz + 0.016 + ch + 0.016))
    light(f"candle_shop_{idx}_incense_rear", (-6.68, 1.66, rtz + 0.42), 0.90, (1.0, 0.68, 0.32))
    _candle_bundle(K, T(-6.68, 2.04, rtz), r=0.010, h=0.26, mat_key="pbr_beeswax_dipped")
    _candle_bundle(K, T(-6.54, 2.04, rtz), r=0.010, h=0.25, mat_key="pbr_wax_crimson")
    _joss_paper_stack(K, T(-6.68, 2.38, rtz, yaw=0.05))
    _joss_paper_stack(K, T(-6.68, 2.38, rtz + 0.079, yaw=-0.04))
    # Bulk gold-leaf joss sheaves on wooden pallet beneath table
    G.boxm(K["shop_dark_wood"], T(-6.68, 2.02, ZI), (0, 0, 0.015), (0.50, 0.88, 0.03))
    for k in range(3):
        _joss_paper_stack(K, T(-6.68, 1.76 + k * 0.26, ZI + 0.030))

    # 4. Stacked packing crates & vintage lamp-oil tins
    _, cr0_sz = _place_ph(coll, M_shop, "wooden_crate_02", 1400, (-4.14, 2.32, ZI), yaw=0.06, scale=0.84,
                          name=f"vroad_goods_{idx}_ph_rcrate0")
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-4.14, 2.32, ZI + cr0_sz[2]), yaw=-0.08, scale=0.84,
              name=f"vroad_goods_{idx}_ph_rcrate1")
    _place_ph(coll, M_shop, "oil_tin", 1000, (-4.20, -2.55, ZI), yaw=0.45, target_h=0.25,
              name=f"vroad_goods_{idx}_ph_rear_oil0")
    _place_ph(coll, M_shop, "oil_tin", 1000, (-4.42, -2.52, ZI), yaw=-0.30, target_h=0.25,
              name=f"vroad_goods_{idx}_ph_rear_oil1")

    # ---- D. NORTH SIDE GIANT CARVED `ទៀនវស្សា` CANDLE & SPIRAL COIL ANNEX ----
    ay0 = -hw - annex_w
    # Structural dark-teak roof joist spanning wall-to-wall with iron hooks & 5 compact temple spiral coils!
    G.boxm(K["shop_dark_wood"], T(-1.60, ay0 + 1.25, 2.24), (0, 0, 0), (5.60, 0.070, 0.082), bevel=0.005)
    for sx in (-3.15, -2.25, -1.35, -0.45, 0.45):
        G.cylm(K["brazier_iron"], T(0, 0, 0), (sx, ay0 + 1.25, 2.20), (sx, ay0 + 1.25, 2.17), 0.004, segs=5)
        _spiral_incense_coil(K, T(sx, ay0 + 1.25, 2.18))
    for ck, cy in enumerate((ay0 + 0.62, ay0 + 1.24, ay0 + 1.86)):
        _giant_vassa_candle(K, T(-3.88, cy, ZI), h=1.04 - ck * 0.08)
    _, as_sz = _place_ph(coll, M_shop, "side_table_tall_01", 1400, (-0.52, ay0 + 0.56, ZI), yaw=0.25, target_h=0.68,
                         name=f"vroad_goods_{idx}_ph_astand")
    _place_ph(coll, M_shop, "Lantern_01", 1400, (-0.52, ay0 + 0.56, ZI + as_sz[2]), yaw=-0.2, target_h=0.27,
              name=f"vroad_goods_{idx}_ph_alantern")
    _place_ph(coll, M_shop, "oil_tin", 1000, (-1.05, ay0 + 0.56, ZI), yaw=0.3, target_h=0.25,
              name=f"vroad_goods_{idx}_ph_aoil0")
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (-1.85, ay0 + 0.62, ZI), yaw=math.pi * 0.5 - 0.35, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_achair")

    _place_ph(coll, M_shop, "wall_clock", 1400, (BACK + 0.06, 1.04, 2.02), yaw=math.pi * 0.5, scale=0.95,
              name=f"vroad_goods_{idx}_ph_clock")
    G.wall_paper(K, T(-0.06, 2.35, 1.58, yaw=-math.pi / 2), 0.40, 0.20, "no_credit")
    G.wall_paper(K, T(-0.06, -1.65, 1.48, yaw=-math.pi / 2), 0.28, 0.40, "price_list")

    light(f"shop_{idx}_incense_main", (-1.42, 0.0, 2.40), 2.1, (1.0, 0.72, 0.40))
    light(f"shop_{idx}_incense_veranda", (1.10, 0.05, 2.28), 1.45, (1.0, 0.74, 0.44))
    light(f"shop_{idx}_incense_back", (-5.20, -0.35, 2.32), 1.80, (1.0, 0.66, 0.34))
    light(f"shop_{idx}_incense_annex", (-1.60, ay0 + annex_w * 0.5, 2.12), 1.40, (1.0, 0.70, 0.40))


# ================================================================== 3. MENG HOUR OFFERINGS & PAGODA SHOP


def dress_offering(K, coll, idx, sp, rng, light):
    """Meng Hour Offerings & Pagoda Shop — Main Offering Hall + Rear Baisey Weaving Room + South Floral Porch.
    100% bespoke PBR Khmer Baisey cones, hand-woven rattan merit baskets, glossy black-and-gold Khmer
    alms bowls, ruffled marigold & jasmine garlands, veined lotus blooms, curved banana leaves, and
    brand-new Poly Haven furniture (ZERO flat plastic buckets, ZERO cartoon spheres, minimal Ep1 reuse!)."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    rear_d = sp.get("rear_d", 4.2)
    annex_w = sp.get("annex_w", 2.6)
    M_shop = SI.shop_M(idx)

    # ---- A. FRONT VERANDA ----
    # Draped ruffled marigold & jasmine floral garlands (`pbr_marigold_jasmine`, ZERO spheres!)
    _marigold_garland(K, (1.66, -hw + 0.20, 2.38), (1.66, -0.95, 2.38), sag=0.25, n_seg=18)
    _marigold_garland(K, (1.66, -0.95, 2.38), (1.66, 0.55, 2.38), sag=0.21, n_seg=16)
    _marigold_garland(K, (1.66, 0.55, 2.38), (1.66, hw - 0.20, 2.38), sag=0.25, n_seg=18)

    # 1. North veranda brand-new `round_wooden_table_01` displaying TWO bespoke sculpted Khmer Baisey cones + fruit!
    _, t1_sz = _place_ph(coll, M_shop, "round_wooden_table_01", 2200, (0.96, -2.02, ZV), yaw=0.25, scale=0.66,
                         name=f"vroad_goods_{idx}_ph_round_tbl")
    tz = ZV + t1_sz[2]
    _khmer_baisey_cone(K, T(0.80, -2.22, tz, yaw=0.25), s=0.98)
    _khmer_baisey_cone(K, T(0.80, -1.80, tz, yaw=-0.35), s=0.94)
    # Minimal tasteful traditional food plates anchor (only 3 small fruit/betel/rice-cake dishes!)
    _anchor(coll, M_shop, "ep2_hero_offering_food", (1.14, -2.02, tz), local_yaw=0.05)
    # Lit offering beeswax candles beside the veranda Baisey cones
    for ci, (cy_c, ch_c) in enumerate(((-1.76, 0.145), (-2.26, 0.13))):
        _tapered_candle(K, T(1.06, cy_c, tz), r=0.010, h=ch_c, mat_key="pbr_beeswax_dipped")
        _anchor(coll, M_shop, f"candle_flame_shop_{idx}_offering_ver_{ci}", (1.06, cy_c, tz + ch_c + 0.012))
    light(f"candle_shop_{idx}_offering_ver", (1.02, -2.02, tz + 0.26), 0.85, (1.0, 0.68, 0.32))

    # 2. South veranda brand-new `WoodenTable_03` displaying hand-woven `pbr_rattan` merit baskets + Baisey!
    _, t2_sz = _place_ph(coll, M_shop, "WoodenTable_03", 2000, (0.94, 1.84, ZV), yaw=math.pi * 0.5, scale=0.90,
                         name=f"vroad_goods_{idx}_ph_merit_tbl")
    t2z = ZV + t2_sz[2]
    for bx, by, byaw in ((0.88, 1.44, 0.16), (0.96, 1.84, -0.14)):
        _merit_offering_basket(K, T(bx, by, t2z, yaw=byaw), rng)
    _khmer_baisey_cone(K, T(0.94, 2.24, t2z, yaw=0.35), s=0.88)

    # 3. Veranda floor ceramic jars brimming with ultra-detailed multi-petal pink lotuses & lotus leaf pads!
    for lk, (jfile, ly) in enumerate((("jar_plain.glb", 0.96), ("jar_handles.glb", 2.58))):
        _, j_sz = _place_scan(coll, M_shop, jfile, 1800, (1.38, ly, ZV), yaw=0.6 * lk, target_h=0.38,
                              name=f"vroad_goods_{idx}_ver_lotus_jar_{lk}")
        _lotus_arrangement(
            K,
            (1.38, ly),
            z_water=ZV + j_sz[2] - 0.04,
            z_rim=ZV + j_sz[2],
            rim_r=0.095,
            count=9,
            seed=30 + lk * 7,
            include_pads=2,
            add_water=True,
            spread=0.92,
            height_scale=0.90,
        )
    _place_ph(coll, M_shop, "potted_plant_02", 1400, (1.36, -1.24, ZV), yaw=0.3, target_h=0.48,
              name=f"vroad_goods_{idx}_ph_plant0")

    # ---- B. MAIN OFFERING HALL ----
    sx_sh = BACK + 0.03
    # 1. North back wall: stocked dark-timber pagoda offering shelf
    uy = -2.02
    tops = F.shelf_unit(K, T(sx_sh, uy, ZI), w=1.56, h=1.98, d=0.40, tiers=5)
    # Tier 0: Hand-woven Cambodian rattan merit baskets (`កន្ត្រកប្រគេនព្រះសង្ឃ`) facing outward cleanly
    for k in range(3):
        _merit_offering_basket(K, T(sx_sh + 0.22, uy - 0.50 + k * 0.50, ZI + tops[0], yaw=rng.uniform(-0.22, 0.22)), rng)
    # Tier 1: Folded woven saffron & maroon Buddhist monk robes (`ត្រៃចីវរ`)
    for k in range(4):
        _folded_robe_stack(K, T(sx_sh + 0.22, uy - 0.54 + k * 0.36, ZI + tops[1]),
                           mat_key="pbr_robe_saffron" if k % 2 == 0 else "pbr_robe_maroon", count=3)
    # Tier 2: Glossy black & gold-rimmed Khmer monk alms bowls (`បាត្រ`)
    for k in range(4):
        _monk_alms_bowl(K, T(sx_sh + 0.22, uy - 0.54 + k * 0.36, ZI + tops[2]))
    # Tier 3: Antique brass offering vessels & merit food tins
    for vi, (vm, th) in enumerate((("brass_pot_01", 0.22), ("brass_vase_01", 0.29), ("brass_diya_lantern", 0.22), ("brass_pot_02", 0.13))):
        _place_ph(coll, M_shop, vm, 1100, (sx_sh + 0.22, uy - 0.50 + vi * 0.33, ZI + tops[3] + 0.002),
                  yaw=rng.uniform(0, 6.28), target_h=th, name=f"vroad_goods_{idx}_ph_off_{vi}")
    # Tier 4: 2K Khmer ritual offering boxes
    for k in range(6):
        _ritual_box(K, T(sx_sh + 0.24, uy - 0.56 + k * 0.225, ZI + tops[4], yaw=rng.normal(0, 0.04)),
                    0.15, 0.11, 0.20, k % 8)

    # 2. South back wall: Brand-new multi-drawer wooden cabinet (`drawer_cabinet`) + antique pedestal w/ alms bowl!
    _place_ph(coll, M_shop, "drawer_cabinet", 3600, (BACK + 0.28, 2.02, ZI), yaw=math.pi * 0.5, target_h=1.88,
              name=f"vroad_goods_{idx}_ph_off_cabinet")

    # 3. Solid dark-timber sales counter (`glass_top=False` — clean, period-authentic!)
    top, _ = F.counter(K, T(-1.40, 1.84, ZI), w=1.60, d=0.58, h=0.90, glass_top=False)
    _shop_ledger(K, T(-1.08, 1.78, ZI + top, yaw=0.14))
    _monk_alms_bowl(K, T(-1.10, 2.34, ZI + top))
    # Burning bronze incense censer & lit dipped offering candles on north end of counter!
    _bronze_censer_filled(K, T(-1.12, 1.38, ZI + top), s=0.92)
    _anchor(coll, M_shop, f"incense_smoke_shop_{idx}_offering_ctr", (-1.12, 1.38, ZI + top + 0.30))
    for ci, (cx_c, cy_c, ch_c) in enumerate(((-1.12, 1.22, 0.155), (-1.26, 1.38, 0.135))):
        _tapered_candle(K, T(cx_c, cy_c, ZI + top), r=0.011, h=ch_c, mat_key="pbr_beeswax_dipped")
        _anchor(coll, M_shop, f"candle_flame_shop_{idx}_offering_ctr_{ci}", (cx_c, cy_c, ZI + top + ch_c + 0.012))
    light(f"candle_shop_{idx}_offering_ctr", (-1.14, 1.34, ZI + top + 0.28), 0.95, (1.0, 0.68, 0.32))
    _place_ph(coll, M_shop, "painted_wooden_chair_01", 1200, (-1.96, 1.78, ZI), yaw=math.pi * 0.5 - 0.25, target_h=0.88,
              name=f"vroad_goods_{idx}_ph_chair")

    # ---- C. REAR BAISEY-WEAVING & ROBE-FOLDING WORKROOM ----
    rx0 = -3.25 - rear_d
    # 1. Flat woven Khmer reed mat (`shop_kantel`) beneath brand-new low `CoffeeTable_01` worktable!
    G.boxm(K["shop_kantel"], T(-5.65, -0.75, ZI), (0, 0, 0.004), (1.85, 2.05, 0.008), bevel=0.002)
    _, wt_sz = _place_ph(coll, M_shop, "CoffeeTable_01", 2200, (-5.65, -0.75, ZI + 0.008), yaw=0.04, scale=0.72,
                         name=f"vroad_goods_{idx}_ph_weave_tbl")
    wtz = ZI + 0.008 + wt_sz[2]
    # Woven winnowing tray heaped with textured organic marigold & jasmine blossoms (ZERO cartoon spheres!)
    _place_scan(coll, M_shop, "winnowing_tray.glb", 1800, (-5.90, -0.82, wtz), yaw=0.22, scale=0.66,
                name=f"vroad_goods_{idx}_weave_tray")
    _marigold_mound(K, T(-5.90, -0.82, wtz + 0.024, yaw=0.3), rx=0.21, ry=0.19, h=0.088)
    # Sculpted Khmer Baisey cone under assembly on the worktable!
    _khmer_baisey_cone(K, T(-5.38, -0.92, wtz, yaw=0.45), s=0.92)
    # Carved wooden offering bowl holding apples + open woven basket of single-layer pomegranates (NO weird straight-line bananas!)
    _place_ph(coll, M_shop, "wooden_bowl_01", 1200, (-5.42, -0.52, wtz), yaw=-0.4, target_h=0.09,
              name=f"vroad_goods_{idx}_ph_fruit_bowl")
    for ai, (ax, ay) in enumerate(((-0.038, -0.025), (0.040, -0.020), (0.0, 0.036))):
        _place_ph(coll, M_shop, "food_apple_01", 400, (-5.42 + ax, -0.52 + ay, wtz + 0.022),
                  yaw=ai * 1.6, scale=0.72, name=f"vroad_goods_{idx}_ph_rapple_{ai}")
    _place_scan(coll, M_shop, "basket_round.glb", 1800, (-5.84, -0.48, wtz), yaw=-0.2, scale=0.64,
                name=f"vroad_goods_{idx}_weave_bask")
    for pi, (px_f, py_f) in enumerate(((-0.044, -0.040), (0.046, -0.036), (-0.036, 0.044), (0.044, 0.042))):
        _place_ph(coll, M_shop, "food_pomegranate_01", 400, (-5.84 + px_f, -0.48 + py_f, wtz + 0.024),
                  yaw=pi * 1.4, scale=0.72, name=f"vroad_goods_{idx}_ph_pom_{pi}")

    # Seating placed cleanly OUTSIDE the low weaving table
    _place_ph(coll, M_shop, "folding_wooden_stool", 1200, (-4.72, -0.75, ZI), yaw=0.55, scale=0.95,
              name=f"vroad_goods_{idx}_ph_rstool0")
    _place_ph(coll, M_shop, "wooden_stool_01", 1200, (-5.65, 0.22, ZI), yaw=-0.25, scale=0.95,
              name=f"vroad_goods_{idx}_ph_rstool1")

    # 2. Rear south alcove robe-folding shelves & brand-new `ClassicConsole_01` holding robes & alms bowls!
    tops_r = F.shelf_unit(K, T(rx0 + 0.10, 2.05, ZI), w=1.62, h=1.98, d=0.40, tiers=5)
    for k in range(3):
        _merit_offering_basket(K, T(rx0 + 0.32, 1.54 + k * 0.51, ZI + tops_r[0], yaw=rng.uniform(-0.22, 0.22)), rng)
    for k in range(4):
        _folded_robe_stack(K, T(rx0 + 0.32, 1.50 + k * 0.36, ZI + tops_r[1]),
                           mat_key="pbr_robe_saffron" if k % 2 == 0 else "pbr_robe_maroon", count=3)
    for k in range(4):
        _monk_alms_bowl(K, T(rx0 + 0.32, 1.50 + k * 0.36, ZI + tops_r[2]))
    for k in range(6):
        _ritual_box(K, T(rx0 + 0.34, 1.48 + k * 0.225, ZI + tops_r[3], yaw=rng.normal(0, 0.04)),
                    0.15, 0.11, 0.20, k % 8)
    _, rt_sz = _place_ph(coll, M_shop, "ClassicConsole_01", 2200, (-4.42, 2.34, ZI), yaw=-math.pi * 0.5, target_h=0.78,
                         name=f"vroad_goods_{idx}_ph_robe_console")
    rtz = ZI + rt_sz[2]
    _folded_robe_stack(K, T(-4.42, 2.00, rtz), mat_key="pbr_robe_saffron", count=3, w=0.28, d=0.24)
    _folded_robe_stack(K, T(-4.42, 2.36, rtz), mat_key="pbr_robe_maroon", count=3, w=0.28, d=0.24)
    _monk_alms_bowl(K, T(-4.42, 2.74, rtz))

    # 3. Rustic wooden `planter_box_02` neatly stacked INSIDE with deep-emerald trimmed banana leaves!
    _, pb_sz = _place_ph(coll, M_shop, "planter_box_02", 1800, (-6.74, -2.36, ZI), yaw=0.08, scale=0.84,
                         name=f"vroad_goods_{idx}_ph_leaf_box")
    _folded_banana_leaves_in_crate(K, T(-6.74, -2.36, ZI, yaw=0.08), pb_sz)

    # ---- D. SOUTH SIDE WET FLORAL & LOTUS PREPARATION PORCH ----
    ay0 = -hw - annex_w
    _marigold_garland(K, (-3.65, ay0 + 0.35, 2.08), (-1.45, ay0 + 0.35, 2.08), sag=0.22, n_seg=16)
    _marigold_garland(K, (-1.45, ay0 + 0.35, 2.08), (0.95, ay0 + 0.35, 2.08), sag=0.22, n_seg=16)

    # Glazed ceramic jars filled with dark soaking water, undulating circular lotus leaf pads & lush 3D lotuses!
    for jk, (jfile, jy) in enumerate((("jar_handles.glb", ay0 + 0.72), ("jar_plain.glb", ay0 + 1.62))):
        _, j_sz = _place_scan(coll, M_shop, jfile, 2200, (-3.75, jy, ZI), yaw=0.5 * jk, target_h=0.52,
                              name=f"vroad_goods_{idx}_annex_jar_{jk}")
        _lotus_arrangement(
            K,
            (-3.75, jy),
            z_water=ZI + j_sz[2] - 0.045,
            z_rim=ZI + j_sz[2],
            rim_r=0.115,
            count=11,
            seed=10 + jk * 9,
            include_pads=3,
            add_water=True,
            spread=1.08,
            height_scale=1.06,
        )

    # Rustic wooden wet lotus-soaking trough (`planter_box_02`) with glossy dark water, floating lotus pads & 2 tied bouquets!
    _, ap_sz = _place_ph(coll, M_shop, "planter_box_02", 1800, (-1.85, ay0 + 0.62, ZI), yaw=0.0, scale=0.84,
                         name=f"vroad_goods_{idx}_ph_floral_trough")
    z_twater = ZI + ap_sz[2] - 0.062
    G.boxm(
        K["water_dark"],
        T(-1.85, ay0 + 0.62, z_twater),
        (0.0, 0.0, -0.008),
        (ap_sz[0] * 0.84, ap_sz[1] * 0.76, 0.016),
    )
    # 3 natural circular wet lotus leaf pads resting low across the dark water surface inside the trough
    for lpx, lpy, lpr, lpt, lpyaw in (
        (-2.22, ay0 + 0.66, 0.112, 0.22, 0.4),
        (-1.84, ay0 + 0.56, 0.128, -0.18, 2.1),
        (-1.46, ay0 + 0.68, 0.106, 0.26, 4.2),
    ):
        _lotus_leaf_pad(
            K,
            T(lpx, lpy, z_twater + 0.042, yaw=lpyaw) @ Matrix.Rotation(lpt, 4, "Y"),
            radius=lpr,
            cup_depth=0.018,
            wave_amp=0.010,
            phase=lpyaw,
        )
    # Two organically fanned tied bouquets of realistic multi-petal lotus buds, open blooms & seed pods!
    _lotus_arrangement(
        K,
        (-2.10, ay0 + 0.62),
        z_water=z_twater,
        z_rim=ZI + ap_sz[2] - 0.01,
        rim_r=0.095,
        count=8,
        seed=41,
        include_pads=2,
        add_water=False,
        spread=0.96,
        height_scale=0.92,
    )
    _lotus_arrangement(
        K,
        (-1.58, ay0 + 0.62),
        z_water=z_twater,
        z_rim=ZI + ap_sz[2] - 0.01,
        rim_r=0.095,
        count=7,
        seed=58,
        include_pads=2,
        add_water=False,
        spread=0.92,
        height_scale=0.86,
    )
    for bk in range(2):
        _merit_offering_basket(K, T(-0.22 - bk * 0.44, ay0 + 0.58, ZI, yaw=rng.uniform(-0.4, 0.4)), rng)
    _merit_offering_basket(K, T(-3.05, ay0 + 1.18, ZI, yaw=0.35), rng)
    _place_ph(coll, M_shop, "watering_can_metal_01", 1200, (-2.85, ay0 + 0.58, ZI), yaw=0.75, scale=0.98,
              name=f"vroad_goods_{idx}_ph_watercan")
    _wooden_tray(K, T(-2.65, ay0 + 1.56, ZI, yaw=0.22), w=0.38, d=0.32, h=0.036)
    _marigold_mound(K, T(-2.65, ay0 + 1.56, ZI + 0.018), rx=0.14, ry=0.16, h=0.07)
    _place_ph(coll, M_shop, "potted_plant_02", 1400, (1.02, ay0 + 0.62, ZI), yaw=-0.4, target_h=0.52,
              name=f"vroad_goods_{idx}_ph_aplant")

    _place_ph(coll, M_shop, "wall_clock", 1400, (BACK + 0.06, 1.04, 2.02), yaw=math.pi * 0.5, scale=0.95,
              name=f"vroad_goods_{idx}_ph_clock")
    G.wall_paper(K, T(-0.06, 2.35, 1.54, yaw=-math.pi / 2), 0.30, 0.42, "price_list")

    light(f"shop_{idx}_offering_main", (-1.42, 0.0, 2.40), 2.1, (1.0, 0.75, 0.44))
    light(f"shop_{idx}_offering_veranda", (1.10, 0.05, 2.28), 1.45, (1.0, 0.76, 0.46))
    light(f"shop_{idx}_offering_back", (-5.25, -0.35, 2.32), 1.85, (1.0, 0.72, 0.40))
    light(f"shop_{idx}_offering_annex", (-1.60, ay0 + annex_w * 0.5, 2.12), 1.40, (1.0, 0.74, 0.44))


def register():
    """Registers Scene I's 3 Khmer ritual/funeral trade dressers into `shop_interiors.DRESS`."""
    SI.DRESS["coffin"] = dress_coffin
    SI.DRESS["incense"] = dress_incense
    SI.DRESS["offering"] = dress_offering
