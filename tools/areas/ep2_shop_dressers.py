"""Episode 2 · Scene I hyper-detailed Khmer shop interior & veranda dressers.

Built on Episode 1's exact shop dressing stack (`shop_interiors.py`, `shop_fixtures.py`,
`shop_goods.py`, Poly Haven scanned 3D props, and runtime anchors for Episode 1's 2K hero
funeral GLBs: `old_coffin.glb`, `funeral_flowers.glb`, `funeral_things.glb`, `funeral_food.glb`).

Trades registered here:
  - `coffin`:   Sok Heng Khmer Coffin & Funeral Shop (100% authentic Khmer style, ZERO Chinese)
  - `incense`:  Chheang Ly Incense, Candle & Joss Paper Shop (spiral coils, beeswax candles, ritual packs)
  - `offering`: Meng Hour Offerings & Pchum Ben Pagoda Supplies Shop (fruits, baisey, monk buckets, robes)

Local shop coordinates (matching `shop_interiors.py` & `taxi_roadside_details.py`):
  +X toward road (back wall BACK = -3.20, doorway wall X = 0.0, veranda X in [0.10, 1.75])
  Y along the road (-hw .. +hw), doorway clear in y in [-0.94, +0.94], front steps in [-1.08, +0.42]
  Z up: interior floor ZI = 0.185, veranda deck ZV = 0.178.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import shop_fixtures as F
import shop_goods as G
import shop_interiors as SI
from kit import image_material, mesh_object, plain
from shop_goods import T

ZI = SI.ZI
ZV = SI.ZV
BACK = SI.BACK
RAIL_X = 1.60


def _ensure_ep2_mats(K):
    """Ensures Scene I's Khmer funeral, ritual packaging, marigold, saffron, and beeswax
    materials exist in the Kit `K` so all geometry batches cleanly by material."""
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    ep1_tex = os.path.join(root, "art-source", "textures", "ep1")

    def get_plain(key, mat_name, colour, rough=0.65, metal=0.0):
        mt = bpy.data.materials.get(mat_name) or plain(mat_name, colour, rough=rough, metal=metal)
        K.G[key] = mt
        return mt

    # Ritual packaging boxes (runtime swaps M_ep2_ritual_packs -> atlas_ritual_packs_bc.webp)
    r_mat = bpy.data.materials.get("M_ep2_ritual_packs")
    if r_mat is None:
        r_mat = image_material("M_ep2_ritual_packs", os.path.join(ep1_tex, "T_ep1_shop_goods_BC.png"), rough=0.56)
    K.G["ritual_packs"] = r_mat

    # White crocodile funeral flag (authentic Khmer ទង់ក្រពើ)
    c_mat = bpy.data.materials.get("M_ep2_road_croc_flag")
    if c_mat is None:
        c_mat = image_material("M_ep2_road_croc_flag", os.path.join(ep1_tex, "T_ep1_flag_crocodile_old_BC.png"), rough=0.88)
    K.G["croc_flag"] = c_mat

    # Khmer Buddhist Mara funeral tribute banner
    t_mat = bpy.data.materials.get("M_ep2_road_khmer_tribute")
    if t_mat is None:
        t_mat = image_material("M_ep2_road_khmer_tribute", os.path.join(ep1_tex, "T_ep1_funeral_banner_mara_BC.png"), rough=0.82)
    K.G["khmer_tribute"] = t_mat

    get_plain("coffin_white", "M_ep2_road_coffin_white", (0.82, 0.80, 0.74), rough=0.58)
    get_plain("coffin_wood", "M_ep2_road_coffin_wood", (0.24, 0.12, 0.06), rough=0.48)
    get_plain("coffin_gold", "M_ep2_road_coffin_gold", (0.64, 0.46, 0.14), rough=0.34, metal=0.78)
    get_plain("beeswax", "M_ep2_road_beeswax", (0.76, 0.56, 0.14), rough=0.44)
    get_plain("candle_red", "M_ep2_road_candle_red", (0.58, 0.08, 0.06), rough=0.42)
    get_plain("coil_brown", "M_ep2_road_coil_brown", (0.34, 0.21, 0.11), rough=0.78)
    get_plain("incense_stick", "M_ep2_road_incense_stick", (0.42, 0.24, 0.12), rough=0.76)
    get_plain("joss_gold", "M_ep2_road_joss_gold", (0.76, 0.58, 0.16), rough=0.48, metal=0.25)
    get_plain("joss_silver", "M_ep2_road_joss_silver", (0.70, 0.70, 0.68), rough=0.46, metal=0.32)
    get_plain("saffron", "M_ep2_road_saffron", (0.66, 0.34, 0.05), rough=0.84)
    get_plain("maroon_robe", "M_ep2_road_maroon_robe", (0.32, 0.07, 0.05), rough=0.84)
    get_plain("marigold", "M_ep2_road_marigold", (0.86, 0.48, 0.04), rough=0.68)
    get_plain("jasmine", "M_ep2_road_jasmine", (0.86, 0.84, 0.76), rough=0.72)
    get_plain("lotus_pink", "M_ep2_road_lotus_pink", (0.74, 0.36, 0.46), rough=0.62)
    get_plain("banana_leaf", "M_ep2_road_banana_leaf", (0.16, 0.34, 0.10), rough=0.58)
    get_plain("bucket_yellow", "M_ep2_road_bucket_yellow", (0.82, 0.58, 0.06), rough=0.36)
    get_plain("bamboo_easel", "M_ep2_road_bamboo_easel", (0.48, 0.38, 0.22), rough=0.74)


def _anchor(coll, M_shop, name, local_pos, local_yaw=0.0, **extras):
    """Drops an empty anchor node transformed to world space for runtime 2K hero GLB placement."""
    e = bpy.data.objects.new(name, None)
    coll.objects.link(e)
    M = M_shop @ Matrix.Translation(local_pos) @ Matrix.Rotation(local_yaw, 4, "Z")
    e.matrix_world = M
    for k, v in extras.items():
        e[k] = v
    return e


def _tpl_z_bounds(tpls):
    """Exact world-transformed `(zmin, zmax)` of a loaded template list."""
    zs = [(o.matrix_world @ v.co).z for o in tpls for v in o.data.vertices]
    return (min(zs), max(zs)) if zs else (0.0, 0.72)


def _ph_height(tpls, scale=1.0):
    """Exact height (m) of a loaded Poly Haven template list."""
    zmin, zmax = _tpl_z_bounds(tpls)
    return (zmax - zmin) * scale


def _place_ph(coll, M_shop, model, budget, pos, yaw=0.0, scale=1.0, name="prop"):
    """Loads & places a Poly Haven scanned model at local `pos` inside the shop frame `M_shop`."""
    tpls = SI.ph(model, budget)
    if not tpls:
        return [], 0.0
    zmin, zmax = _tpl_z_bounds(tpls)
    Mw = (
        M_shop
        @ Matrix.Translation((pos[0], pos[1], pos[2] - zmin * scale))
        @ Matrix.Rotation(yaw, 4, "Z")
        @ Matrix.Scale(scale, 4)
    )
    placed = SI.place(coll, tpls, Mw, name)
    return placed, (zmax - zmin) * scale


def _place_scan(coll, M_shop, filename, budget, pos, yaw=0.0, scale=1.0, name="scan"):
    """Loads & places a local scan GLB at local `pos` inside the shop frame `M_shop`."""
    tpls = SI.scan(filename, budget)
    if not tpls:
        return []
    zmin, _ = _tpl_z_bounds(tpls)
    Mw = (
        M_shop
        @ Matrix.Translation((pos[0], pos[1], pos[2] - zmin * scale))
        @ Matrix.Rotation(yaw, 4, "Z")
        @ Matrix.Scale(scale, 4)
    )
    return SI.place(coll, tpls, Mw, name)


def _ritual_box(K, M, w, d, h, cell_idx):
    """Box with UV mapped cleanly onto cell `cell_idx` (0..7) of `atlas_ritual_packs_bc.webp`."""
    bm = K["ritual_packs"]
    col = cell_idx % 4
    row = cell_idx // 4
    u0, u1 = col * 0.25 + 0.008, (col + 1) * 0.25 - 0.008
    v1, v0 = 1.0 - row * 0.5 - 0.008, 1.0 - (row + 1) * 0.5 + 0.008
    hx, hy = d * 0.5, w * 0.5
    pts = [
        (-hx, -hy, 0.0), (hx, -hy, 0.0), (hx, hy, 0.0), (-hx, hy, 0.0),
        (-hx, -hy, h), (hx, -hy, h), (hx, hy, h), (-hx, hy, h),
    ]
    vs = [bm.verts.new(M @ Vector(p)) for p in pts]
    uv = bm.loops.layers.uv.verify()
    quads = (
        (1, 2, 6, 5), (3, 0, 4, 7), (0, 1, 5, 4), (2, 3, 7, 6), (4, 5, 6, 7), (3, 2, 1, 0),
    )
    uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
    for q in quads:
        try:
            f = bm.faces.new([vs[i] for i in q])
            for lp, tc in zip(f.loops, uvs):
                lp[uv].uv = tc
        except ValueError:
            pass


def _tapered_candle(K, M, r=0.022, h=0.26, mat_key="beeswax"):
    """Detailed lathed Khmer beeswax/red temple pillar candle with concave wax pool & cotton wick."""
    G.lathe(
        K[mat_key],
        [
            (0.0, 0.0), (r, 0.0), (r * 1.02, h * 0.12), (r * 0.96, h * 0.88),
            (r * 0.86, h), (r * 0.55, h * 0.97), (0.0, h * 0.96),
        ],
        M,
        segs=14,
    )
    G.cylm(K["shop_linen_towel"], M, (0.0, 0.0, h * 0.96), (0.0, 0.0, h + 0.018), 0.0022, segs=5)


def _incense_bundle(K, M, r=0.036, h=0.32):
    """Tightly bound cylinder of sandalwood incense sticks wrapped in a crimson paper belly band."""
    G.lathe(
        K["incense_stick"],
        [(0.0, 0.0), (r, 0.0), (r * 1.03, h * 0.45), (r * 0.96, h), (0.0, h)],
        M,
        segs=14,
    )
    G.lathe(
        K["candle_red"],
        [(r * 1.04, h * 0.36), (r * 1.04, h * 0.56)],
        M,
        segs=14,
        cap_bottom=False,
    )
    # Red tips sticking cleanly from the top of the bundle
    G.lathe(K["candle_red"], [(0.0, h), (r * 0.92, h), (r * 0.92, h + 0.028), (0.0, h + 0.032)], M, segs=12)


def _spiral_incense_coil(K, M):
    """Authentic giant hanging Cambodian spiral temple incense coil (ធូបវិល) suspended by
    twisted red cord with a hanging red blessing paper tag."""
    # Red suspension cord down from beam (local z = 0 down to -0.22)
    G.cylm(K["thread_red"], M, (0.0, 0.0, 0.0), (0.0, 0.0, -0.22), 0.0028, segs=5)
    # 5 concentric tiered conical coil rings
    for ring in range(5):
        rr = 0.038 + ring * 0.028
        rz = -0.22 - ring * 0.026
        G.torus(K["coil_brown"], M, (0.0, 0.0, rz), (0.0, 0.0, 1.0), rr, 0.0068, n=22, m=6)
    # Hanging red wish slip below the coil center
    G.cylm(K["thread_red"], M, (0.0, 0.0, -0.22), (0.0, 0.0, -0.44), 0.002, segs=4)
    G.boxm(K["candle_red"], M, (0.0, 0.0, -0.50), (0.004, 0.048, 0.115), bevel=0.001)


def _joss_paper_stack(K, M, gold=True):
    """Stacked ceremonial gold/silver joss paper sheets bound with crimson twine."""
    mat = "joss_gold" if gold else "joss_silver"
    G.boxm(K[mat], M, (0.0, 0.0, 0.042), (0.14, 0.19, 0.084), bevel=0.004)
    # Red twine band around middle
    G.boxm(K["candle_red"], M, (0.0, 0.0, 0.042), (0.144, 0.022, 0.088), bevel=0.002)


def _khmer_ornate_coffin(K, M):
    """Authentic multi-tiered white-and-gold Khmer pagoda coffin resting on heavy teak trestles:
    stepped plinth, chamfered tapered walls, gold Khmer moulding bands, carved brass carrying
    handles, tiered roofed lid with 5 turned gold lotus spire finials (100% Khmer, ZERO Chinese)."""
    # Heavy mortised teak trestle horses (height 0.56 m)
    for ty in (-0.64, 0.64):
        G.boxm(K["shop_dark_wood"], M, (0.0, ty, 0.53), (0.74, 0.085, 0.075), bevel=0.005)
        for sx in (-0.30, 0.30):
            G.cylm(K["shop_dark_wood"], M, (sx * 1.15, ty, 0.0), (sx * 0.85, ty, 0.52), 0.032, segs=8)
        G.boxm(K["shop_dark_wood"], M, (0.0, ty, 0.22), (0.62, 0.045, 0.045), bevel=0.003)

    base = 0.565
    # 3-step Khmer chamfered coffin plinth (white + antique gold bevel trim)
    G.boxm(K["coffin_white"], M, (0.0, 0.0, base + 0.04), (0.66, 1.98, 0.08), bevel=0.008)
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, base + 0.085), (0.675, 1.995, 0.018), bevel=0.003)
    # Main tapered casket body (length 1.92 m along local Y, width 0.62 m along local X)
    G.boxm(K["coffin_white"], M, (0.0, 0.0, base + 0.31), (0.62, 1.90, 0.44), bevel=0.012)
    # Recessed Khmer gold relief framing & diamond lotus medallions along both sides
    for sx in (-0.312, 0.312):
        for gz in (base + 0.14, base + 0.48):
            G.boxm(K["coffin_gold"], M, (sx, 0.0, gz), (0.012, 1.84, 0.022), bevel=0.003)
        for py in (-0.72, -0.36, 0.0, 0.36, 0.72):
            G.boxm(K["coffin_gold"], M @ T(sx, py, base + 0.31, tilt=(math.pi / 4, 0.0)), (0, 0, 0), (0.014, 0.12, 0.12), bevel=0.003)
        # 3 cast-brass carrying ring handles on each side
        for hy in (-0.56, 0.0, 0.56):
            G.torus(K["brass"], M, (sx + (0.018 if sx > 0 else -0.018), hy, base + 0.26), (1, 0, 0), 0.036, 0.006, n=14, m=5)
    # Tiered Khmer pitched lid + gold cornice + 5 turned Khmer pagoda lotus spire finials!
    lid_z = base + 0.53
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, lid_z + 0.015), (0.69, 2.02, 0.030), bevel=0.005)
    G.boxm(K["coffin_white"], M, (0.0, 0.0, lid_z + 0.075), (0.60, 1.92, 0.095), bevel=0.012)
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, lid_z + 0.130), (0.50, 1.80, 0.024), bevel=0.004)
    G.boxm(K["coffin_white"], M, (0.0, 0.0, lid_z + 0.175), (0.38, 1.66, 0.072), bevel=0.010)
    G.boxm(K["coffin_gold"], M, (0.0, 0.0, lid_z + 0.220), (0.20, 1.50, 0.022), bevel=0.004)
    for fy in (-0.70, -0.35, 0.0, 0.35, 0.70):
        fh = 0.22 if fy == 0.0 else (0.16 if abs(fy) < 0.5 else 0.13)
        G.lathe(
            K["coffin_gold"],
            [(0.0, 0.0), (0.038, 0.0), (0.044, fh * 0.22), (0.022, fh * 0.48), (0.014, fh * 0.75), (0.003, fh)],
            M @ T(0.0, fy, lid_z + 0.23),
            segs=14,
        )


def _monk_bucket(K, M, rng):
    """Authentic Cambodian saffron-yellow monk offering bucket (ធុងទានព្រះសង្ឃ) packed visibly
    with Vital water, condensed milk tin, incense pack, and neatly folded saffron monk robe."""
    G.lathe(
        K["bucket_yellow"],
        [(0.0, 0.0), (0.115, 0.0), (0.145, 0.27), (0.154, 0.285), (0.146, 0.292), (0.136, 0.268), (0.108, 0.012), (0.0, 0.012)],
        M,
        segs=20,
    )
    # Wire bail handle resting along rim
    G.torus(K["tinplate"], M, (0.0, 0.0, 0.282), (0.0, 0.0, 1.0), 0.152, 0.0035, n=22, m=4)
    # Folded saffron cloth mound + Vital bottle + condensed milk tin + incense carton peeking out!
    G.boxm(K["saffron"], M @ T(-0.02, -0.02, 0.24, yaw=rng.uniform(0, 3.14)), (0, 0, 0), (0.16, 0.15, 0.095), bevel=0.024, segs=2)
    G.bottle(K, M @ T(0.045, 0.035, 0.16, yaw=rng.uniform(0, 6.28)), "soda", liquid="water", glass="glass_blue", label="soda", segs=12)
    G.tin(K, M @ T(-0.055, 0.045, 0.22, yaw=rng.uniform(0, 6.28)), 0.036, 0.088, label="condensed_milk", segs=14)
    G.carton(K, M @ T(0.02, -0.055, 0.22, yaw=0.4), 0.055, 0.036, 0.16, "incense")


def _marigold_garland(K, p0, p1, sag=0.22, n_beads=16):
    """Graceful draped catenary garland of golden marigolds & white jasmine blossoms."""
    v0, v1 = Vector(p0), Vector(p1)
    pts = []
    for k in range(n_beads + 1):
        t = k / n_beads
        p = v0.lerp(v1, t)
        p.z -= sag * 4.0 * t * (1.0 - t)
        pts.append(tuple(p))
    G.tube(K["thread_red"], T(0, 0, 0), pts, 0.003, segs=5)
    for k in range(1, n_beads):
        mat = "jasmine" if k % 4 == 0 else "marigold"
        r = 0.024 if mat == "jasmine" else 0.034
        G.sphere(K[mat], T(0, 0, 0), pts[k], r, 8, 5)


def _crocodile_flag(coll, M_shop, name, local_pos, K_mats):
    """Authentic Khmer white crocodile funeral pennant (ទង់ក្រពើ) hung vertically from bamboo cross-bar."""
    x, y, z_top = local_pos
    bm = bmesh.new()
    # Bamboo cross-bar + vertical cloth panel (0.36 m wide × 1.28 m tall) facing ±X cleanly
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
    """Sok Heng Khmer Coffin & Funeral Shop — authentic Cambodian funeral showroom & carpenter workshop."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    M_shop = SI.shop_M(idx)

    # 1. VERANDA: Bamboo A-frame easel for 2K Episode 1 botanical wreath, stacked seasoned hardwood
    #    coffin boards on sawhorses, crocodile funeral flags (ទង់ក្រពើ), ladder & carpenter props.
    # Bamboo A-frame wreath easel (south veranda bay, clearly visible from the curved road!)
    ex, ey = 1.15, 1.38
    G.cylm(K["bamboo_easel"], T(0, 0, 0), (ex + 0.14, ey - 0.28, ZV), (ex - 0.04, ey, ZV + 1.48), 0.018, segs=8)
    G.cylm(K["bamboo_easel"], T(0, 0, 0), (ex + 0.14, ey + 0.28, ZV), (ex - 0.04, ey, ZV + 1.48), 0.018, segs=8)
    G.cylm(K["bamboo_easel"], T(0, 0, 0), (ex - 0.34, ey, ZV), (ex - 0.04, ey, ZV + 1.48), 0.017, segs=8)
    G.cylm(K["bamboo_easel"], T(0, 0, 0), (ex + 0.08, ey - 0.24, ZV + 0.62), (ex + 0.08, ey + 0.24, ZV + 0.62), 0.014, segs=6)
    _anchor(coll, M_shop, "ep2_hero_coffin_wreath", (ex + 0.06, ey, ZV + 1.06), local_yaw=-math.pi / 2)

    # Stacked seasoned Beng hardwood coffin planks resting on timber sawhorses (south outer veranda)
    for sy in (2.06, 2.64):
        G.boxm(K["shop_dark_wood"], T(0.88, sy, ZV), (0, 0, 0.44), (0.62, 0.06, 0.06), bevel=0.004)
        for sx in (-0.22, 0.22):
            G.cylm(K["shop_dark_wood"], T(0.88, sy, ZV), (sx * 1.15, 0, 0), (sx * 0.85, 0, 0.44), 0.024, segs=6)
    for pk in range(4):
        G.boxm(K["coffin_wood"], T(0.88 + (pk % 2) * 0.04, 2.35, ZV + 0.49 + pk * 0.038, yaw=0.02 * (pk - 1.5)),
               (0, 0, 0), (0.48, 1.18, 0.032), bevel=0.004)

    # Two authentic white crocodile funeral flags hung from veranda eave beams (flanking the veranda!)
    for fi, fy in enumerate((-hw + 0.48, hw - 0.48)):
        G.cylm(K["shop_bamboo"], T(0, 0, 0), (1.58, fy - 0.22, 2.34), (1.58, fy + 0.22, 2.34), 0.014, segs=8)
        G.cylm(K["thread_red"], T(0, 0, 0), (1.58, fy, 2.50), (1.58, fy, 2.34), 0.004, segs=5)
        _crocodile_flag(coll, M_shop, f"vroad_goods_{idx}_croc_flag_{fi}", (1.58, fy, 2.33), K.G)

    # North veranda: wooden ladder, bucket, stool, ceramic lotus planter & broom
    _place_ph(coll, M_shop, "wooden_ladder_02", 1400, (0.45, -hw + 0.26, ZV), yaw=0.08, scale=0.95, name=f"vroad_goods_{idx}_ph_ladder")
    _place_ph(coll, M_shop, "wooden_bucket_01", 1400, (1.32, -1.68, ZV), yaw=0.4, scale=0.95, name=f"vroad_goods_{idx}_ph_bucket")
    _place_ph(coll, M_shop, "folding_wooden_stool", 1400, (0.92, -1.95, ZV), yaw=-0.35, scale=1.0, name=f"vroad_goods_{idx}_ph_ver_stool")
    _place_ph(coll, M_shop, "wooden_broom", 1200, (0.25, hw - 0.35, ZV), yaw=0.3, scale=1.0, name=f"vroad_goods_{idx}_ph_broom")

    # 2. INTERIOR HERO COFFINS:
    # A. Heavy mortised teak trestles in main bay holding Episode 1's 2K rosewood `old_coffin.glb`!
    cx, cy = -1.62, -0.35
    for ty in (-0.64, 0.64):
        G.boxm(K["shop_dark_wood"], T(cx, cy + ty, ZI), (0, 0, 0.54), (0.76, 0.09, 0.08), bevel=0.005)
        for sx in (-0.30, 0.30):
            G.cylm(K["shop_dark_wood"], T(cx, cy + ty, ZI), (sx * 1.15, 0, 0), (sx * 0.85, 0, 0.54), 0.032, segs=8)
        G.boxm(K["shop_dark_wood"], T(cx, cy + ty, ZI), (0, 0, 0.22), (0.64, 0.045, 0.045), bevel=0.003)
    # Exact runtime anchor where `old_coffin.glb` rests on the trestles (lid cracked open for haunt!)
    _anchor(coll, M_shop, "ep2_hero_old_coffin", (cx, cy, ZI + 0.58), local_yaw=0.0)
    _anchor(coll, M_shop, "ep2_hero_coffin_burner", (cx + 0.56, cy - 0.55, ZI), local_yaw=0.4)

    # B. Ornate white-and-gold Khmer tiered pagoda coffin in the south showroom bay!
    _khmer_ornate_coffin(K, T(-1.68, 1.72, ZI, yaw=0.04))

    # 3. CARPENTER WORKBENCH (north bay, loaded with REAL Poly Haven woodworking tools!)
    _, tbl_h = _place_ph(coll, M_shop, "WoodenTable_02", 2200, (-1.95, -2.25, ZI), yaw=math.pi / 2, scale=0.95,
                         name=f"vroad_goods_{idx}_ph_workbench")
    wb_z = ZI + tbl_h
    _place_ph(coll, M_shop, "hand_plane_no4", 1200, (-1.82, -2.05, wb_z), yaw=0.42, scale=1.0, name=f"vroad_goods_{idx}_ph_plane")
    _place_ph(coll, M_shop, "handsaw_wood", 1200, (-2.05, -2.42, wb_z), yaw=-0.25, scale=0.95, name=f"vroad_goods_{idx}_ph_saw")
    _place_ph(coll, M_shop, "wooden_hammer_01", 1000, (-1.78, -2.48, wb_z), yaw=1.1, scale=1.0, name=f"vroad_goods_{idx}_ph_mallet")
    _place_ph(coll, M_shop, "hatchet", 1000, (-2.12, -1.96, wb_z), yaw=2.2, scale=0.95, name=f"vroad_goods_{idx}_ph_hatchet")
    _place_ph(coll, M_shop, "oil_tin", 1200, (-2.18, -2.62, wb_z), yaw=0.35, scale=0.88, name=f"vroad_goods_{idx}_ph_varnish")
    _place_ph(coll, M_shop, "small_oil_can_01", 1000, (-1.94, -1.85, wb_z), yaw=-0.5, scale=1.0, name=f"vroad_goods_{idx}_ph_oilcan")
    _place_ph(coll, M_shop, "painted_wooden_stool", 1400, (-1.18, -2.25, ZI), yaw=0.25, scale=1.0, name=f"vroad_goods_{idx}_ph_stool")
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-0.75, -2.52, ZI), yaw=0.14, scale=0.88, name=f"vroad_goods_{idx}_ph_crate")

    # 4. BACK-WALL FUNERAL GOODS SHELVING (Khmer burial urns, brass vessels, white mourning cloth, ritual packs)
    for unit_i, uy in enumerate((-0.55, 1.38)):
        tops = F.shelf_unit(K, T(BACK, uy, ZI), w=1.42, h=1.96, d=0.40, tiers=5)
        # Tier 0: folded white cotton mourning cloth stacks & bolts
        for k in range(4):
            for st in range(4):
                G.towel(K, T(BACK + 0.21, uy - 0.50 + k * 0.33, ZI + tops[0] + st * 0.036, yaw=rng.normal(0, 0.04)),
                        w=0.26, d=0.24, key="shop_linen_towel")
        # Tier 1: Khmer ritual incense, condolence & candle cartons (`atlas_ritual_packs_bc.webp`)
        for k in range(6):
            _ritual_box(K, T(BACK + 0.24, uy - 0.54 + k * 0.21, ZI + tops[1], yaw=rng.normal(0, 0.05)),
                        0.15, 0.11, 0.20, (k + unit_i * 3) % 8)
        # Tier 2 & 3: REAL Poly Haven scanned brass & ceramic urns/vessels (Khmer កោដ្ឋ & altar vases!)
        vessels_2 = ("brass_vase_01", "ceramic_vase_01", "brass_vase_02", "antique_ceramic_vase_01") if unit_i == 0 else (
            "ceramic_vase_02", "brass_vase_03", "ceramic_vase_03", "brass_vase_04"
        )
        for vi, vm in enumerate(vessels_2):
            _place_ph(coll, M_shop, vm, 1200, (BACK + 0.22, uy - 0.48 + vi * 0.32, ZI + tops[2] + 0.002),
                      yaw=rng.uniform(0, 6.28), scale=0.92, name=f"vroad_goods_{idx}_ph_urn_{unit_i}_{vi}")
        vessels_3 = ("brass_candleholders", "brass_diya_lantern", "brass_pot_01", "wooden_candlestick") if unit_i == 0 else (
            "vintage_oil_lamp", "ceramic_vase_04", "brass_pot_02", "brass_goblets"
        )
        for vi, vm in enumerate(vessels_3):
            _place_ph(coll, M_shop, vm, 1200, (BACK + 0.22, uy - 0.48 + vi * 0.32, ZI + tops[3] + 0.002),
                      yaw=rng.uniform(0, 6.28), scale=0.88, name=f"vroad_goods_{idx}_ph_altar_{unit_i}_{vi}")
        # Tier 4 (top): folded ceremonial cloth rolls + candle cartons
        for k in range(5):
            G.carton(K, T(BACK + 0.22, uy - 0.50 + k * 0.24, ZI + tops[4], yaw=math.pi / 2 + rng.normal(0, 0.04)),
                     0.14, 0.09, 0.19, ("candles", "incense")[k % 2])

    # Hero anchor on back shelf / floor for Episode 1's 2K folded robes & joss paper
    _anchor(coll, M_shop, "ep2_hero_coffin_robes", (-0.65, 2.45, ZI), local_yaw=0.2)

    # Back-wall framed Khmer Buddhist Mara funeral tribute banner (north back wall above workbench)
    bm_tr = bmesh.new()
    tx, ty0, ty1, tz0, tz1 = BACK + 0.035, -2.75, -1.65, 1.32, 2.28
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
    G.boxm(K["shop_dark_wood"], T(BACK + 0.02, -2.20, 1.80), (0, 0, 0), (0.028, 1.16, 1.02), bevel=0.005)

    SI._common(K, sp, rng, (-0.55, hw - 0.06, 1.62, 0.0), (BACK + 0.06, 0.42, 2.24, 0.0, True),
               notices=[("price_list", (-0.06, -1.48, 1.48, -math.pi / 2, 0.30, 0.42))])

    # Warm eerie practical lighting: dim tungsten pendant over the open coffin + warm shrine glow!
    light(f"shop_{idx}_coffin_main", (-1.45, 0.10, 2.38), 1.9, (1.0, 0.72, 0.42))
    light(f"shop_{idx}_coffin_veranda", (1.10, 0.10, 2.28), 1.3, (1.0, 0.74, 0.46))


# ================================================================== 2. CHHEANG LY INCENSE & CANDLE SHOP


def dress_incense(K, coll, idx, sp, rng, light):
    """Chheang Ly Incense, Candle & Joss Paper Shop — floor-to-ceiling Khmer ritual supply market."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    M_shop = SI.shop_M(idx)

    # 1. VERANDA: Bamboo hanging rail with 6 giant spiral temple incense coils (ធូបវិល) + hanging packs!
    rail_z = 2.26
    G.cylm(K["shop_bamboo"], T(0, 0, 0), (RAIL_X, -hw + 0.08, rail_z), (RAIL_X, hw - 0.08, rail_z), 0.024, segs=10)
    for sy in (-hw + 0.45, -hw + 1.02, -hw + 1.58, 0.85, 1.50, 2.15):
        _spiral_incense_coil(K, T(RAIL_X, sy, rail_z - 0.015))
    # Dangling match & incense packets along the middle-south section of the bamboo pole
    for sy, face in ((1.18, "matches"), (1.82, "incense"), (2.48, "candles")):
        SI.snack_strip(K, T(RAIL_X, sy, rail_z - 0.024), rng, face)

    # North veranda display table loaded with Poly Haven wicker baskets overflowing with incense & candles!
    _, t1_h = _place_ph(coll, M_shop, "WoodenTable_02", 2200, (1.00, -1.92, ZV), yaw=math.pi / 2, scale=0.92,
                        name=f"vroad_goods_{idx}_ph_ver_table")
    tz = ZV + t1_h
    _place_ph(coll, M_shop, "wicker_basket_01", 2000, (0.98, -2.26, tz), yaw=0.22, scale=0.68, name=f"vroad_goods_{idx}_ph_bask0")
    _place_ph(coll, M_shop, "wicker_basket_02", 2000, (0.98, -1.58, tz), yaw=-0.35, scale=0.68, name=f"vroad_goods_{idx}_ph_bask1")
    for k in range(5):
        _incense_bundle(K, T(0.96 + (k % 2) * 0.08, -2.35 + k * 0.055, tz + 0.06, tilt=(rng.normal(0, 0.14), rng.normal(0, 0.12))),
                        r=0.032, h=0.32)
    for k in range(4):
        _tapered_candle(K, T(0.95 + (k % 2) * 0.09, -1.66 + (k // 2) * 0.09, tz + 0.06),
                        r=0.022 + (k % 2) * 0.006, h=0.22 + k * 0.04, mat_key="beeswax" if k % 2 == 0 else "candle_red")
    _place_ph(coll, M_shop, "brass_diya_lantern", 1200, (1.12, -1.92, tz), yaw=0.4, scale=0.95, name=f"vroad_goods_{idx}_ph_diya")
    _place_ph(coll, M_shop, "Lantern_01", 1400, (0.86, -1.92, tz), yaw=-0.2, scale=0.85, name=f"vroad_goods_{idx}_ph_lantern")

    # South veranda display bench with kerosene tins, baskets & Episode 1 2K incense/joss hero anchor!
    _, b_h = _place_ph(coll, M_shop, "painted_wooden_bench", 1800, (1.02, 1.62, ZV), yaw=math.pi / 2, scale=0.95,
                       name=f"vroad_goods_{idx}_ph_bench")
    bz = ZV + b_h
    for k in range(4):
        _ritual_box(K, T(1.02, 1.18 + k * 0.24, bz, yaw=rng.normal(0, 0.06)), 0.16, 0.11, 0.22, k % 4)
    _anchor(coll, M_shop, "ep2_hero_incense_joss", (1.02, 2.08, bz), local_yaw=0.35)
    _place_scan(coll, M_shop, "basket_deep.glb", 2200, (0.42, 2.28, ZV), yaw=0.4, scale=1.15, name=f"vroad_goods_{idx}_basket_deep")
    for k in range(5):
        _incense_bundle(K, T(0.42 + math.cos(k * 1.25) * 0.09, 2.28 + math.sin(k * 1.25) * 0.09, ZV + 0.18,
                             tilt=(rng.normal(0, 0.12), rng.normal(0, 0.12))), r=0.036, h=0.36)
    _place_ph(coll, M_shop, "oil_tin", 1200, (1.42, -1.28, ZV), yaw=0.4, scale=1.0, name=f"vroad_goods_{idx}_ph_kerosene0")
    _place_ph(coll, M_shop, "can_rusted", 1000, (1.44, -1.52, ZV), yaw=1.8, scale=1.0, name=f"vroad_goods_{idx}_ph_kerosene1")

    # 2. INTERIOR BACK-WALL & SIDE-WALL 5-TIER SHELVES (packed floor to ceiling!)
    for unit_i, uy in enumerate((-0.82, 0.82)):
        tops = F.shelf_unit(K, T(BACK, uy, ZI), w=1.48, h=1.98, d=0.40, tiers=5)
        # Tier 0: tied gold & silver joss paper stacks
        for k in range(6):
            _joss_paper_stack(K, T(BACK + 0.22, uy - 0.56 + k * 0.22, ZI + tops[0], yaw=rng.normal(0, 0.05)), gold=(k % 2 == 0))
            _joss_paper_stack(K, T(BACK + 0.22, uy - 0.56 + k * 0.22, ZI + tops[0] + 0.085, yaw=rng.normal(0, 0.05)), gold=(k % 2 == 1))
        # Tier 1 & 2: Khmer ritual packaging boxes (`atlas_ritual_packs_bc.webp`)
        for tier_i in (1, 2):
            for k in range(7):
                _ritual_box(K, T(BACK + 0.24, uy - 0.60 + k * 0.195, ZI + tops[tier_i], yaw=rng.normal(0, 0.04)),
                            0.145, 0.105, 0.20, (k + tier_i * 2 + unit_i) % 8)
        # Tier 3: tiered rows of yellow beeswax & vermilion red temple pillar candles!
        for k in range(11):
            _tapered_candle(K, T(BACK + 0.24 + (k % 2) * 0.06, uy - 0.58 + k * 0.115, ZI + tops[3]),
                            r=0.022 + (k % 3) * 0.005, h=0.22 + (k % 3) * 0.05,
                            mat_key="beeswax" if (k + unit_i) % 2 == 0 else "candle_red")
        # Tier 4 (top): scanned brass candleholders, incense vases, lanterns & oil lamps
        top_props = ("brass_candleholders", "brass_vase_01", "ceramic_vase_01", "vintage_oil_lamp") if unit_i == 0 else (
            "wooden_candlestick", "brass_vase_02", "wooden_lantern_01", "ceramic_vase_02"
        )
        for pi, pm in enumerate(top_props):
            _place_ph(coll, M_shop, pm, 1100, (BACK + 0.22, uy - 0.48 + pi * 0.32, ZI + tops[4] + 0.002),
                      yaw=rng.uniform(0, 6.28), scale=0.88, name=f"vroad_goods_{idx}_ph_sh_{unit_i}_{pi}")

    # North side-wall stocked shelf (matches, mosquito coils, soap, tea, kerosene, Tiger Balm)
    SI.stocked_shelves(
        K, T(-1.80, -hw + 0.07, ZI, yaw=math.pi / 2), rng, 1.42, 1.68, 0.36, 4,
        [
            ("cartons", ["matches", "incense", "candles"]),
            ("cartons", ["soap", "tea_box", "washing_powder"]),
            ("small_bottles", ["balm", "perfume", "hair_oil"]),
            ("bottles", ["kerosene", "cooking_oil"]),
        ],
    )

    # 3. GLASS-TOP WOODEN DISPLAY COUNTER (south-front bay, clear of the [-0.94, +0.94] doorway!)
    top, floor = F.counter(K, T(-1.38, 1.66, ZI), w=1.42, d=0.55, h=0.92, glass_top=True)
    # Inside glass case: matchboxes, incense cartons, beeswax votives, Tiger Balm tins
    for k in range(6):
        _ritual_box(K, T(-1.14, 1.12 + k * 0.17, ZI + floor + 0.002, yaw=0.04), 0.12, 0.09, 0.08, k % 6)
    for k in range(5):
        G.carton(K, T(-0.98, 1.18 + k * 0.16, ZI + floor + 0.004, yaw=0.1), 0.055, 0.038, 0.018, "matches", front_axis="z")
    # On counter top: balance scale, brass censer, mantel clock, tea set, ledger, warm desk lamp!
    F.balance_scale(K, T(-1.10, 2.04, ZI + top, yaw=0.18))
    _place_ph(coll, M_shop, "brass_pot_01", 1200, (-1.12, 1.24, ZI + top), yaw=0.5, scale=0.85, name=f"vroad_goods_{idx}_ph_censer")
    _place_ph(coll, M_shop, "mantel_clock_01", 1200, (-1.22, 1.62, ZI + top), yaw=math.pi / 2, scale=0.85, name=f"vroad_goods_{idx}_ph_clock")
    _place_ph(coll, M_shop, "tea_set_01", 1800, (-1.05, 1.74, ZI + top), yaw=-0.3, scale=0.85, name=f"vroad_goods_{idx}_ph_teaset")
    G.carton(K, T(-0.98, 1.42, ZI + top, yaw=0.28), 0.16, 0.22, 0.012, "notebook", front_axis="z")
    SI.desk_lamp(K, T(-1.26, 1.06, ZI + top), light, idx)

    # 4. FLOOR STOCK & CLUTTER
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-2.55, 2.22, ZI), yaw=0.12, scale=0.92, name=f"vroad_goods_{idx}_ph_crate0")
    _place_ph(coll, M_shop, "wooden_crate_02", 1200, (-2.55, 2.22, ZI + 0.38), yaw=-0.08, scale=0.88, name=f"vroad_goods_{idx}_ph_crate1")
    _place_scan(coll, M_shop, "rice_sack.glb", 2200, (-2.42, -2.28, ZI), yaw=0.45, scale=0.95, name=f"vroad_goods_{idx}_sack0")
    _place_ph(coll, M_shop, "painted_wooden_stool", 1200, (-1.92, 1.52, ZI), yaw=0.6, scale=1.0, name=f"vroad_goods_{idx}_ph_stool0")
    _place_ph(coll, M_shop, "folding_wooden_stool", 1200, (-0.75, -2.18, ZI), yaw=-0.4, scale=1.0, name=f"vroad_goods_{idx}_ph_stool1")
    _place_ph(coll, M_shop, "wooden_broom", 1000, (-0.35, -hw + 0.28, ZI), yaw=0.2, scale=1.0, name=f"vroad_goods_{idx}_ph_broom")
    _anchor(coll, M_shop, "ep2_hero_incense_pot", (-0.65, 2.32, ZI), local_yaw=0.2)

    SI._common(K, sp, rng, (-0.70, hw - 0.06, 1.62, 0.0), (BACK + 0.06, 0.0, 2.24, 0.0, False),
               notices=[("no_credit", (-0.06, 2.22, 1.58, -math.pi / 2, 0.40, 0.20)),
                        ("price_list", (-0.06, -1.55, 1.48, -math.pi / 2, 0.28, 0.40))])

    light(f"shop_{idx}_incense_main", (-1.42, 0.0, 2.40), 2.1, (1.0, 0.72, 0.40))
    light(f"shop_{idx}_incense_veranda", (1.10, 0.05, 2.28), 1.4, (1.0, 0.74, 0.44))


# ================================================================== 3. MENG HOUR OFFERINGS & PCHUM BEN SHOP


def dress_offering(K, coll, idx, sp, rng, light):
    """Meng Hour Offerings & Pchum Ben Pagoda Supplies Shop — overflowing tropical fruit baskets,
    marigold garlands, lotus pails, Khmer Baisey/Slathor cones, monk offering buckets & saffron robes."""
    _ensure_ep2_mats(K)
    hw = sp["hw"]
    M_shop = SI.shop_M(idx)

    # 1. VERANDA: 3 draped golden marigold & white jasmine garlands across the veranda awning!
    _marigold_garland(K, (1.66, -hw + 0.20, 2.38), (1.66, -0.95, 2.38), sag=0.26, n_beads=16)
    _marigold_garland(K, (1.66, -0.95, 2.38), (1.66, 0.55, 2.38), sag=0.22, n_beads=14)
    _marigold_garland(K, (1.66, 0.55, 2.38), (1.66, hw - 0.20, 2.38), sag=0.26, n_beads=16)

    # North veranda market fruit & Baisey table (REAL Poly Haven scanned baskets + real scanned fruits!)
    _, t1_h = _place_ph(coll, M_shop, "WoodenTable_02", 2200, (1.00, -1.96, ZV), yaw=math.pi / 2, scale=0.94,
                        name=f"vroad_goods_{idx}_ph_fruit_tbl")
    tz = ZV + t1_h
    b_objs, _ = _place_ph(coll, M_shop, "wicker_basket_01", 2200, (0.98, -2.38, tz), yaw=0.15, scale=0.72,
                          name=f"vroad_goods_{idx}_ph_fruit_b0")
    if b_objs:
        SI.fill_basket(coll, idx, b_objs[0], SI.ph("food_apple_01", 400), f"vroad_goods_{idx}_apples", rng, size=0.075)
    b2_objs, _ = _place_ph(coll, M_shop, "wicker_basket_02", 2200, (0.98, -1.94, tz), yaw=-0.22, scale=0.72,
                           name=f"vroad_goods_{idx}_ph_fruit_b1")
    if b2_objs:
        SI.fill_basket(coll, idx, b2_objs[0], SI.ph("food_pomegranate_01", 400), f"vroad_goods_{idx}_pomegr", rng, size=0.082)
    _place_ph(coll, M_shop, "bananas", 1600, (1.02, -1.52, tz), yaw=0.65, scale=1.05, name=f"vroad_goods_{idx}_ph_bananas0")
    _place_ph(coll, M_shop, "carved_wooden_plate", 1000, (0.82, -1.56, tz), yaw=0.2, scale=0.95, name=f"vroad_goods_{idx}_ph_plate")
    _place_ph(coll, M_shop, "food_pears_asian_01", 450, (0.80, -1.54, tz + 0.03), yaw=0.5, scale=1.0, name=f"vroad_goods_{idx}_ph_pear")
    _place_ph(coll, M_shop, "food_lime_01", 350, (0.86, -1.62, tz + 0.03), yaw=1.2, scale=1.0, name=f"vroad_goods_{idx}_ph_lime")
    # Runtime anchors for Episode 1's 2K botanical Khmer Slathor/Baisey cones & offering trays!
    _anchor(coll, M_shop, "ep2_hero_offering_slathor_0", (0.76, -2.35, tz), local_yaw=0.25)
    _anchor(coll, M_shop, "ep2_hero_offering_slathor_1", (0.76, -1.94, tz), local_yaw=-0.35)
    _anchor(coll, M_shop, "ep2_hero_offering_food", (1.16, -1.72, tz), local_yaw=0.1)

    # South veranda table: saffron-yellow pre-packed monk offering buckets + lotus bud pails!
    _, t2_h = _place_ph(coll, M_shop, "painted_wooden_table", 2000, (1.00, 1.72, ZV), yaw=math.pi / 2, scale=0.92,
                        name=f"vroad_goods_{idx}_ph_bucket_tbl")
    t2z = ZV + t2_h
    for bk in range(4):
        _monk_bucket(K, T(0.98 + (bk % 2) * 0.24 - 0.12, 1.24 + (bk // 2) * 0.42 + (bk % 2) * 0.18, t2z, yaw=rng.uniform(0, 6.28)), rng)
    _anchor(coll, M_shop, "ep2_hero_offering_flowers", (1.00, 2.22, t2z), local_yaw=0.0)

    # Floor lotus buckets (coopered wooden buckets brimming with tall pink lotus buds!) + watering can + potted plants
    for lk, ly in enumerate((0.88, 2.48)):
        _place_ph(coll, M_shop, "wooden_bucket_01" if lk == 0 else "wooden_bucket_02", 1400, (1.42, ly, ZV),
                  yaw=0.5 * lk, scale=0.95, name=f"vroad_goods_{idx}_ph_lotus_bkt_{lk}")
        for st in range(7):
            ang = st * math.tau / 7 + lk * 0.5
            r_top = 0.05 + (st % 2) * 0.045
            lx, lyy = 1.42 + math.cos(ang) * r_top, ly + math.sin(ang) * r_top
            h_stem = 0.42 + (st % 3) * 0.06
            G.cylm(K["banana_leaf"], T(0, 0, 0), (1.42, ly, ZV + 0.14), (lx, lyy, ZV + h_stem), 0.005, segs=5)
            G.lathe(K["lotus_pink"], [(0.0, 0.0), (0.022, 0.014), (0.026, 0.036), (0.015, 0.062), (0.0, 0.078)],
                    T(lx, lyy, ZV + h_stem), segs=10)
    _place_ph(coll, M_shop, "watering_can_metal_01", 1200, (0.45, 2.45, ZV), yaw=0.75, scale=0.95, name=f"vroad_goods_{idx}_ph_watercan")
    _place_ph(coll, M_shop, "potted_plant_01", 1400, (1.45, -1.24, ZV), yaw=0.3, scale=0.92, name=f"vroad_goods_{idx}_ph_plant0")

    # 2. INTERIOR 5-TIER BACK-WALL & SIDE-WALL SHELVING (monk robes, alms bowls, vases, offering packs!)
    for unit_i, uy in enumerate((-0.86, 0.86)):
        tops = F.shelf_unit(K, T(BACK, uy, ZI), w=1.50, h=1.98, d=0.40, tiers=5)
        # Tier 0: pre-packed yellow monk offering buckets on bottom shelf!
        for k in range(3):
            _monk_bucket(K, T(BACK + 0.22, uy - 0.48 + k * 0.48, ZI + tops[0], yaw=rng.uniform(0, 6.28)), rng)
        # Tier 1: neatly folded stacks of saffron & maroon monk robes (ស្បង់ចីពរ)
        for k in range(4):
            for st in range(4):
                G.towel(K, T(BACK + 0.22, uy - 0.50 + k * 0.34, ZI + tops[1] + st * 0.038, yaw=rng.normal(0, 0.04)),
                        w=0.27, d=0.25, key="saffron" if (k + unit_i) % 2 == 0 else "maroon_robe")
        # Tier 2: branded offering drinks, condensed milk & ritual packs
        SI.stock_tier(K, T(BACK, uy, ZI + tops[2] + 0.001), -0.68, 0.66, 0.40,
                      "tins" if unit_i == 0 else "bottles", rng,
                      ["condensed_milk", "tea", "coffee", "biscuits"] if unit_i == 0 else ["soda", "orange", "beer"])
        # Tier 3: REAL Poly Haven brass & wooden alms bowls + temple vases
        vessels = ("brass_pot_01", "brass_vase_01", "brass_goblets", "wooden_bowl_01") if unit_i == 0 else (
            "brass_pot_02", "ceramic_vase_01", "brass_vase_02", "wooden_bowl_02"
        )
        for vi, vm in enumerate(vessels):
            _place_ph(coll, M_shop, vm, 1100, (BACK + 0.22, uy - 0.48 + vi * 0.32, ZI + tops[3] + 0.002),
                      yaw=rng.uniform(0, 6.28), scale=0.88, name=f"vroad_goods_{idx}_ph_off_{unit_i}_{vi}")
        # Tier 4 (top): ritual incense/candle boxes (`atlas_ritual_packs_bc.webp`)
        for k in range(6):
            _ritual_box(K, T(BACK + 0.24, uy - 0.54 + k * 0.21, ZI + tops[4], yaw=rng.normal(0, 0.04)),
                        0.15, 0.11, 0.20, (k + unit_i * 4) % 8)

    # North side-wall stocked shelf (incense, candles, tea, matches, sweets, bottled offerings)
    SI.stocked_shelves(
        K, T(-1.82, -hw + 0.07, ZI, yaw=math.pi / 2), rng, 1.44, 1.68, 0.36, 4,
        [
            ("cartons", ["incense", "candles", "matches"]),
            ("jars", ["sweets", "palm_sugar", "pickles"]),
            ("tins", ["condensed_milk", "biscuits", "tea"]),
            ("packets", ["noodles_red", "noodles_yellow", "snacks"]),
        ],
    )

    # 3. GLASS-TOP DISPLAY COUNTER (south-front bay, clear of the [-0.94, +0.94] doorway!)
    top, floor = F.counter(K, T(-1.38, 1.68, ZI), w=1.44, d=0.55, h=0.92, glass_top=True)
    for k in range(5):
        _tapered_candle(K, T(-1.12, 1.18 + k * 0.18, ZI + floor + 0.002), r=0.018, h=0.11, mat_key="beeswax")
    for k in range(4):
        G.towel(K, T(-1.02, 1.21 + k * 0.24, ZI + floor + 0.002), w=0.16, d=0.14, key="saffron")
    F.balance_scale(K, T(-1.12, 2.12, ZI + top, yaw=-0.2))
    _place_ph(coll, M_shop, "vintage_oil_lamp", 1200, (-1.18, 1.22, ZI + top), yaw=0.3, scale=0.82, name=f"vroad_goods_{idx}_ph_oillamp")
    _place_ph(coll, M_shop, "tea_set_01", 1600, (-1.04, 1.64, ZI + top), yaw=0.4, scale=0.85, name=f"vroad_goods_{idx}_ph_teaset")
    G.carton(K, T(-0.98, 1.40, ZI + top, yaw=0.3), 0.16, 0.22, 0.012, "notebook", front_axis="z")
    SI.desk_lamp(K, T(-1.26, 1.08, ZI + top), light, idx)

    # 4. FLOOR STOCK & PREP CORNER (winnowing tray, banana leaves, chairs, stools, 2K robes anchor!)
    _place_scan(coll, M_shop, "winnowing_tray.glb", 1800, (-0.55, -2.42, ZI + 0.01), yaw=0.35, scale=0.95, name=f"vroad_goods_{idx}_tray")
    _place_ph(coll, M_shop, "bananas", 1400, (-0.55, -2.42, ZI + 0.05), yaw=-0.4, scale=1.0, name=f"vroad_goods_{idx}_ph_bananas_in")
    _place_ph(coll, M_shop, "gallinera_chair", 1400, (-1.92, 1.56, ZI), yaw=-0.45, scale=0.95, name=f"vroad_goods_{idx}_ph_chair")
    _place_ph(coll, M_shop, "folding_wooden_stool", 1200, (-0.82, -1.92, ZI), yaw=0.5, scale=1.0, name=f"vroad_goods_{idx}_ph_stool")
    _place_ph(coll, M_shop, "wooden_crate_01", 1200, (-2.52, -2.28, ZI), yaw=0.18, scale=0.90, name=f"vroad_goods_{idx}_ph_crate")
    _anchor(coll, M_shop, "ep2_hero_offering_robes", (-2.42, 2.28, ZI), local_yaw=-0.2)

    SI._common(K, sp, rng, (-0.70, hw - 0.06, 1.62, 0.0), (BACK + 0.06, 0.0, 2.24, 0.0, False),
               notices=[("price_list", (-0.06, 2.22, 1.54, -math.pi / 2, 0.30, 0.42))])

    light(f"shop_{idx}_offering_main", (-1.42, 0.0, 2.40), 2.1, (1.0, 0.75, 0.44))
    light(f"shop_{idx}_offering_veranda", (1.10, 0.05, 2.28), 1.45, (1.0, 0.76, 0.46))


def register():
    """Registers Scene I's Khmer trade dressers into `shop_interiors.DRESS`."""
    SI.DRESS["coffin"] = dress_coffin
    SI.DRESS["incense"] = dress_incense
    SI.DRESS["offering"] = dress_offering
