"""Focused headless Blender exporter for Episode 1 Village polish fixes:
  1. Rebuilds all 8 roadside shops' procedural `vroad_goods_{0..7}_*` Kit geometry with:
     - Fixed `lathe()` top/bottom cap winding (fixes inside-out red & blue drums, desk fan foot/motor, LPG cylinders, bottle caps)
     - Fixed `_torus_bm()` winding (fixes inside-out inner tubes, tyres, fan cage rings)
     - Fixed Barber Shop desk fan (connected chrome stand, center blue spinner hub, grille badge) + tonic bottles & combs moved clear of fan base + blank white wall cape box removed
     - Fixed Moto Shop wall calendar moved completely clear of the 3 hanging red inner tubes
  2. Rebuilds the funeral monks' table (`fu_monks_table`, 4 wooden legs `fu_monks_leg_0..3`, full 4-sided draped red cloth `fu_monks_cloth_0..3`, grounded fringe `fu_monks_fringe*`)
  3. Rebuilds a single centered funeral portrait wreath bow (`fu_wreath_bow_l`) mounted cleanly on the bottom center of the wreath (replaces floating left/right bows)

Run:
    /Applications/Blender.app/Contents/MacOS/Blender --factory-startup -b \\
        -P tools/areas/export-village-polish-patch.py -- /tmp/village_polish_patch.glb
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
sys.path.insert(0, os.path.join(ROOT, "tools", "travel"))

import funeral as F  # noqa: E402
import funeral_under as FU  # noqa: E402
import shop_goods as G  # noqa: E402
import shop_interiors as SI  # noqa: E402
import taxi_roadside_details as TRD  # noqa: E402
import village_road as VR  # noqa: E402
from kit import plain  # noqa: E402

# Exact shop origin Z heights measured from vroad_shop_{idx}_deck (maxY - 0.185) in ep1_area_village.glb
SHOP_OZ = [0.5438, 0.2921, 0.2818, 0.3104, 0.3127, 0.2799, 0.3037, 0.3283]

# Exact funeral ground elevation measured from fu_monks_table (maxY - 0.62) in ep1_area_village.glb
FUNERAL_G = -0.0051


def make_shop_mat_stubs():
    """Creates placeholder materials with the exact names already in ep1_area_village.glb."""
    mapping = {
        "table_wood": "M_vroad_shop_table_wood",
        "dark_wood": "M_vroad_shop_posts",
        "planks": "M_vroad_shop_walls",
        "krama": "M_vroad_shop_krama",
        "hol_silk": "M_vroad_shop_hol_silk",
        "news": "M_vroad_shop_news",
        "kantel": "M_vroad_shop_kantel",
        "iron": "M_vroad_shop_iron",
        "white_enamel": "M_vroad_shop_white_props",
        "linen_towel": "M_vroad_shop_linen_towel",
        "leather_barber": "M_vroad_shop_leather_barber",
        "bamboo": "M_vroad_shop_bamboo",
        "deck": "M_vroad_shop_deck",
        "concrete": "M_vroad_shop_concrete",
        "bulb": "M_vroad_shop_bulb",
        "wire": "M_vroad_shop_wire_local",
        "mirror": "M_vroad_shop_mirror",
        "tin": "M_vroad_shop_tin",
        "enamel_green": "M_vroad_shop_enamel_green",
        "rubber": "M_vroad_shop_rubber",
    }
    return {k: plain(mat_name, (0.5, 0.5, 0.5), rough=0.6) for k, mat_name in mapping.items()}


def main():
    output = sys.argv[sys.argv.index("--") + 1]

    # Clear default startup objects
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    coll = bpy.data.collections.new("polish_patch")
    bpy.context.scene.collection.children.link(coll)

    # 1. Rebuild all 8 roadside shops' procedural Kit goods (stubbing Shop 3 external scans so
    #    rice sacks, baskets, and produce stay untouched in ep1_area_village.glb).
    SI.place = lambda *a, **kw: [None]
    SI.fill_basket = lambda *a, **kw: None
    SI.ph = lambda *a, **kw: []
    SI.scan = lambda *a, **kw: []

    shop_m = make_shop_mat_stubs()
    Gm = G.materials(shop_m)
    poster_mat = plain("M_vroad_khmer_posters", (0.8, 0.8, 0.8), rough=0.82)
    p_verts, p_faces, p_uvs = [], [], []

    for idx, sp in enumerate(VR.SHOPS):
        ox, oy, yaw = VR.shop_frame(sp)
        M = Matrix.Translation((ox, oy, SHOP_OZ[idx])) @ Matrix.Rotation(yaw, 4, "Z")
        SI._SHOP_M[idx] = M
        K = G.Kit(Gm)
        rng = np.random.default_rng(4100 + idx)

        if sp["trade"] in SI.DRESS:
            SI.DRESS[sp["trade"]](K, coll, idx, sp, rng, lambda *_: None)
        SI.add_veranda_fences(K, sp)
        SI.rain_jar(K, G.T(TRD.RAIN_JAR[0], sp["hw"] - TRD.RAIN_JAR[1], SI.ZV, yaw=0.3 * idx))
        if sp["trade"] in ("noodle", "tv_coffee", "grocery", "barber"):
            sx, sy, sz = SI.shrine_at(sp)
            SI.spirit_shrine(K, G.T(sx, sy, sz))
        K.emit(coll, f"vroad_goods_{idx}", M)

        # Build uncluttered shop posters matching taxi_roadside_details.py (village=True):
        # 1 main fascia signboard + 1 double-sided hanging bracket sign + 1 framed front flank poster
        # (opposite the spirit shrine) + Barber's 1 interior haircut chart.
        from mathutils import Vector

        def to_w(pt, M=M):
            return M @ Vector(pt)

        def dir_w(v, M=M):
            return (M.to_3x3() @ Vector(v)).normalized()

        hw = sp["hw"]
        trade = sp["trade"]
        door_w = 2.05 if sp.get("open_front", True) else 1.65
        flank_w = max(0.75, hw - door_w * 0.5)
        flank_y = door_w * 0.5 + flank_w * 0.5
        bs_y = hw * 0.96
        p_hero = sp["posters"]["hero"]
        p_front_l, p_front_r = sp["posters"]["front"]
        p_hang_a, p_hang_b = sp["posters"]["hang"]
        front_sign = -1.0 if trade == "barber" else 1.0
        front_pidx = p_front_l if front_sign < 0 else p_front_r

        slots = [
            ((2.172, 0.0, 2.86), (0, 1, 0), (0, 0, 1), 2.22, 0.78, p_hero),
            ((0.068, front_sign * flank_y, 1.92), (0, 1, 0), (0, 0, 1), min(1.02, flank_w * 0.78), 1.18, front_pidx),
            ((2.42, bs_y + 0.032, 2.02), (-1, 0, 0), (0, 0, 1), 0.94, 0.74, p_hang_a),
            ((2.42, bs_y - 0.032, 2.02), (1, 0, 0), (0, 0, 1), 0.94, 0.74, p_hang_b),
        ]
        for i, (lp, lr, lu, pw, ph, pidx) in enumerate(slots):
            TRD._add_poster_to_lists(
                p_verts, p_faces, p_uvs,
                to_w(lp), dir_w(lr), dir_w(lu),
                pw, ph, pidx, seed=400 + idx * 25 + i,
            )
        if trade == "barber":
            # Authentic interior haircut styles poster beside the barber mirror
            TRD._add_poster_to_lists(
                p_verts, p_faces, p_uvs,
                to_w((-3.16, 1.56, 1.78)), dir_w((0, 1, 0)), dir_w((0, 0, 1)),
                0.86, 0.96, 11, seed=901,
            )
        print(f"SHOP_FRAME {idx} {trade} ox={ox:.6f} oy={oy:.6f} oz={SHOP_OZ[idx]:.6f} yaw={yaw:.6f} hw={hw:.3f} door_w={door_w:.3f}", flush=True)

    if p_verts:
        TRD._mesh_uv("vroad_khmer_posters", p_verts, p_faces, p_uvs, poster_mat, coll, smooth=True)

    # 1b. Rebuild the 2 remaining roadside double-poster boards (`vroad_poster_board_3` & `_5`)
    #     with exact orthonormal matrices matching their existing poster quads in `vroad_board_posters`!
    from kit import box, cloth, world_uvs

    board_frames = [
        (
            3,
            Matrix((
                (0.978008, 0.207561, -0.020486, -19.04806),
                (-0.207515, 0.978222, 0.004347, -57.54196),
                (0.020942, 0.0, 0.999781, -0.27799),
                (0.0, 0.0, 0.0, 1.0),
            )),
        ),
        (
            5,
            Matrix((
                (-0.975070, -0.220955, 0.020425, 18.32078),
                (0.220906, -0.975284, -0.004627, -46.00981),
                (0.020942, 0.0, 0.999781, -0.22525),
                (0.0, 0.0, 0.0, 1.0),
            )),
        ),
    ]
    for b_idx, M_b in board_frames:
        TRD.build_poster_board(
            coll, shop_m, M_b, b_idx, 0, 0, [], [], [], world_uvs, emit_posters=False, prefix="vroad_"
        )

    # 2. Rebuild grounded funeral monks' table (legs + 4-sided full cloth + grounded fringe)
    #    WITHOUT duplicating vases/candles/flowers (which already exist in ep1_area_village.glb).
    red_cloth = plain("M_fu_red_cloth", (0.55, 0.06, 0.05), rough=0.85)
    fringe = plain("M_fu_yellow_fringe", (0.8, 0.65, 0.12), rough=0.75)
    leg_wood = plain("M_fu_lacquer_vase", (0.12, 0.06, 0.04), rough=0.55)
    mx, my = FU.MONKS
    g = FUNERAL_G
    h = 0.62
    hem_z = g + 0.045

    box("fu_monks_table", coll, mx - 0.45, mx + 0.45, my - 0.3, my + 0.3, g + h - 0.03, g + h, red_cloth)
    for li, (lx, ly) in enumerate(((mx - 0.41, my - 0.26), (mx + 0.41, my - 0.26), (mx - 0.41, my + 0.26), (mx + 0.41, my + 0.26))):
        box(f"fu_monks_leg_{li}", coll, lx - 0.024, lx + 0.024, ly - 0.024, ly + 0.024, g, g + h - 0.03, leg_wood)
    cloth("fu_monks_cloth_0", coll, mx - 0.46, mx + 0.46, hem_z, g + h, my - 0.305, red_cloth, folds=6, depth=0.012, segments=(24, 8), axis="x")
    cloth("fu_monks_cloth_1", coll, my - 0.305, my + 0.305, hem_z, g + h, mx + 0.46, red_cloth, folds=5, depth=0.012, segments=(18, 8), axis="y")
    cloth("fu_monks_cloth_2", coll, mx - 0.46, mx + 0.46, hem_z, g + h, my + 0.305, red_cloth, folds=6, depth=0.012, segments=(24, 8), axis="x")
    cloth("fu_monks_cloth_3", coll, my - 0.305, my + 0.305, hem_z, g + h, mx - 0.46, red_cloth, folds=5, depth=0.012, segments=(18, 8), axis="y")
    box("fu_monks_fringe", coll, mx - 0.47, mx + 0.47, my - 0.315, my - 0.303, hem_z - 0.03, hem_z + 0.012, fringe)
    box("fu_monks_fringe_e", coll, mx + 0.456, mx + 0.468, my - 0.315, my + 0.315, hem_z - 0.03, hem_z + 0.012, fringe)
    box("fu_monks_fringe_w", coll, mx - 0.468, mx - 0.456, my - 0.315, my + 0.315, hem_z - 0.03, hem_z + 0.012, fringe)
    box("fu_monks_fringe_n", coll, mx - 0.47, mx + 0.47, my + 0.303, my + 0.315, hem_z - 0.03, hem_z + 0.012, fringe)

    # 3. Single centered funeral wreath mourning bow cleanly attached to the bottom of the wreath
    fm = F.funeral_materials({})
    wx, wy = FU.WREATH
    F.bow("fu_wreath_bow_l", coll, fm, (wx, wy - 0.085, g + 0.98), 0.13)

    # Select and export all patch objects
    bpy.ops.object.select_all(action="DESELECT")
    objs = list(coll.objects)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=output,
        export_format="GLB",
        use_selection=True,
        export_extras=True,
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_image_format="AUTO",
    )
    print(f"Exported {len(objs)} polish patch objects to {output}", flush=True)


main()
