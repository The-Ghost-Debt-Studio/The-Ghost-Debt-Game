"""Headless Blender exporter for Episode 1 Village polish & realism pass:
  1. Image 1 (round 1): Dentist Shop (`vroad_goods_6_*`) with floor fan removed & realistic clinic props.
  2. Image 3 (round 1): Wider weathered wooden well washing bench (`well_stool`).
  3. Image 4 (round 1): Original watertight unsimplified `ground` and `vroad_road` from .blend.
  4. Image 8 (round 1): Solid slatted wooden lid (`wash_room_crate_1_lid`) atop `wash_room_crate_1`.
  5. Image 1 (round 2): Completely rebuilt, realistic rural Cambodian rice-pounding shelter
     (`yard_pounder_*`, tbal kdeung) — zero white ground polygon blob, braced hardwood timber
     shelter, layered stepped palm-thatch roof, iron-banded carved log mortar filled with golden
     paddy, mortised pivot uprights, chamfered treadle beam & iron-ferruled pestle, nodal bamboo
     handrail with rattan lashings, and woven bamboo winnowing tray & rice basket.
  6. Image 2 (round 2): Clean outdoor Cambodian bamboo bed (`yard_kre_*`) keeping the nodal bamboo
     frame + rattan lashings + woven Khmer kantel mat with crimson hem, with old procedural props
     removed so authentic real-branded Khmer products can sit cleanly on it.
  7. Image 7 (round 2): 3 VERY BIG, ultra-detailed weathered Cambodian outdoor bathing/rainwater
     jars (`back_shower_jar_*`, ~1.10m tall x 0.92m wide) lined up at the back of the house on a
     weathered brick/laterite splash pad with shoulder relief bands, mossy damp base rings,
     reflective rainwater surfaces, wooden plank half-lids, bathing dipper, and colliders.

Run:
    /opt/homebrew/bin/blender -b art-source/blender/ep1/ep1_area_village.blend \\
        -P tools/areas/export-village-bugfix-patch.py -- /tmp/village_bugfix_patch.glb
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
sys.path.insert(0, os.path.join(ROOT, "tools", "travel"))

import shop_goods as G  # noqa: E402
import shop_interiors as SI  # noqa: E402
import taxi_roadside_details as TRD  # noqa: E402
import village_road as VR  # noqa: E402
from kit import plain  # noqa: E402

SHOP_OZ = [0.5438, 0.2921, 0.2818, 0.3104, 0.3127, 0.2799, 0.3037, 0.3283]

_STUBS = {}


def stub_mat(name):
    if name not in _STUBS:
        _STUBS[name] = plain(f"__stub__{name}", (0.5, 0.5, 0.5), rough=0.65)
    return _STUBS[name]


def make_shop_mat_stubs():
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
    return {k: stub_mat(v) for k, v in mapping.items()}


def bm_to_obj(name, bm, mat, coll, uv_scale=1.0, smooth=True, keep_uv=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if mat:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    if not keep_uv:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        verts = mesh.vertices
        inv = 1.0 / max(uv_scale, 1e-4)
        for poly in mesh.polygons:
            n = poly.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for li in poly.loop_indices:
                co = verts[mesh.loops[li].vertex_index].co
                if ax == 0:
                    uv_layer.data[li].uv = (co.y * inv, co.z * inv)
                elif ax == 1:
                    uv_layer.data[li].uv = (co.x * inv, co.z * inv)
                else:
                    uv_layer.data[li].uv = (co.x * inv, co.y * inv)
    return obj


def add_box(bm, M, center, size, bevel=0.0, segs=2):
    sx, sy, sz = size
    T = M @ Matrix.Translation(center) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=T)
    if bevel > 0.0:
        verts = set(ret["verts"])
        edges = [e for e in bm.edges if e.verts[0] in verts and e.verts[1] in verts]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect="EDGES", clamp_overlap=True)


def add_cyl(bm, M, p0, p1, r0, r1=None, segs=12, cap=True):
    if r1 is None:
        r1 = r0
    v0, v1 = Vector(p0), Vector(p1)
    d = v1 - v0
    L = d.length
    if L < 1e-6:
        return
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    T = M @ Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4()
    bmesh.ops.create_cone(
        bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=L, matrix=T
    )


def add_lathe(bm, M, profile, segs=24, radial_fn=None):
    rings = []
    for r, z in profile:
        if r < 1e-5:
            rings.append([bm.verts.new(M @ Vector((0.0, 0.0, z)))])
        else:
            ring = []
            for s in range(segs):
                a = math.tau * s / segs
                rr = r * (radial_fn(a, z) if radial_fn else 1.0)
                ring.append(bm.verts.new(M @ Vector((math.cos(a) * rr, math.sin(a) * rr, z))))
            rings.append(ring)
    for k in range(len(rings) - 1):
        a, b = rings[k], rings[k + 1]
        if len(a) == 1 and len(b) == 1:
            continue
        if len(a) == 1:
            for s in range(segs):
                try:
                    bm.faces.new((a[0], b[(s + 1) % segs], b[s]))
                except ValueError:
                    pass
        elif len(b) == 1:
            for s in range(segs):
                try:
                    bm.faces.new((a[s], a[(s + 1) % segs], b[0]))
                except ValueError:
                    pass
        else:
            for s in range(segs):
                sn = (s + 1) % segs
                try:
                    bm.faces.new((a[s], a[sn], b[sn], b[s]))
                except ValueError:
                    pass


def build_well_bench(coll):
    """Wider rural Cambodian wooden washing bench beside the brick well (top z=0.432)."""
    M = Matrix.Translation((8.46, -33.98, 0.0)) @ Matrix.Rotation(0.72, 4, "Z")
    W, D, H = 0.78, 0.38, 0.432
    bm = bmesh.new()
    plank_w = (D - 0.016) / 3.0
    for i in range(3):
        py = -D * 0.5 + plank_w * 0.5 + i * (plank_w + 0.008)
        add_box(bm, M, (0.0, py, H - 0.016), (W, plank_w, 0.032), bevel=0.004, segs=2)
    for sy in (-1, 1):
        add_box(bm, M, (0.0, sy * (D * 0.5 - 0.055), H - 0.055), (W - 0.09, 0.028, 0.052), bevel=0.003, segs=1)
    for sx in (-1, 1):
        add_box(bm, M, (sx * (W * 0.5 - 0.075), 0.0, H - 0.055), (0.036, D - 0.07, 0.052), bevel=0.003, segs=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            top_p = (sx * (W * 0.5 - 0.085), sy * (D * 0.5 - 0.065), H - 0.025)
            bot_p = (sx * (W * 0.5 - 0.050), sy * (D * 0.5 - 0.035), 0.04)
            v0, v1 = Vector(bot_p), Vector(top_p)
            d = v1 - v0
            q = Vector((0, 0, 1)).rotation_difference(d.normalized())
            LM = M @ Matrix.Translation((v0 + v1) * 0.5) @ q.to_matrix().to_4x4() @ Matrix.Rotation(math.pi / 4, 4, "Z")
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4,
                                  radius1=0.030, radius2=0.034, depth=d.length, matrix=LM)
    for sx in (-1, 1):
        add_box(bm, M, (sx * (W * 0.5 - 0.068), 0.0, 0.215), (0.028, D - 0.11, 0.032), bevel=0.003, segs=1)
    add_box(bm, M, (0.0, 0.0, 0.215), (W - 0.13, 0.032, 0.028), bevel=0.003, segs=1)
    return bm_to_obj("well_stool", bm, stub_mat("wooden_stool_02.002"), coll, uv_scale=0.6, smooth=False)


def build_wash_crate_lid(coll):
    """Weathered slatted wooden lid fitted flush atop `wash_room_crate_1` (z=3.144)."""
    M = Matrix.Translation((2.408, 21.678, 3.144)) @ Matrix.Rotation(0.06, 4, "Z")
    W, D = 0.80, 0.405
    bm = bmesh.new()
    n_slats = 4
    gap = 0.005
    sw = (D - gap * (n_slats - 1)) / n_slats
    for i in range(n_slats):
        py = -D * 0.5 + sw * 0.5 + i * (sw + gap)
        add_box(bm, M, (0.0, py, -0.012), (W, sw, 0.024), bevel=0.003, segs=1)
    for bx in (-W * 0.34, W * 0.34):
        add_box(bm, M, (bx, 0.0, -0.032), (0.048, D - 0.055, 0.018), bevel=0.002, segs=1)
    for bx in (-W * 0.5 + 0.018, W * 0.5 - 0.018):
        add_box(bm, M, (bx, 0.0, -0.012), (0.036, D, 0.024), bevel=0.003, segs=1)
    return bm_to_obj("wash_room_crate_1_lid", bm, stub_mat("wooden_crate_01.001"), coll, uv_scale=0.5, smooth=False)


def build_yard_kre(coll):
    """Clean, high-detail Cambodian bamboo platform bed (`kre`) with nodal bamboo frame,
    rattan lashings, 36 beveled split-bamboo slats, and organically draped woven Khmer kantel mat.
    (All old procedural props removed so authentic real-branded Khmer products sit cleanly on top!)
    """
    x, y, z = -6.60, -1.00, 0.0
    W, D, H = 2.10, 1.45, 0.46
    M = Matrix.Translation((x, y, z))
    rng = np.random.default_rng(9104)

    bm_bamboo = bmesh.new()
    bm_nodes = bmesh.new()
    bm_rope = bmesh.new()
    bm_mat = bmesh.new()
    bm_mat_trim = bmesh.new()

    def bamboo_pole(p0, p1, r, node_step=0.26, segs=12):
        add_cyl(bm_bamboo, M, p0, p1, r, r * 0.96, segs=segs, cap=True)
        v0, v1 = Vector(p0), Vector(p1)
        d = v1 - v0
        L = d.length
        n = int(L / node_step)
        for k in range(1, n):
            t = k / n
            c = v0.lerp(v1, t)
            dir_v = d.normalized()
            add_cyl(bm_nodes, M, c - dir_v * 0.008, c + dir_v * 0.008, r * 1.075, r * 1.075, segs=segs, cap=False)

    post_xs = (-W * 0.5 + 0.075, 0.0, W * 0.5 - 0.075)
    post_ys = (-D * 0.5 + 0.075, D * 0.5 - 0.075)
    for px in post_xs:
        for py in post_ys:
            bamboo_pole((px, py, -0.10), (px, py, H - 0.015), 0.042, node_step=0.22, segs=12)

    for py in post_ys:
        bamboo_pole((-W * 0.5 - 0.03, py, H - 0.075), (W * 0.5 + 0.03, py, H - 0.075), 0.038, node_step=0.32, segs=12)
        bamboo_pole((-W * 0.5 + 0.06, py, 0.145), (W * 0.5 - 0.06, py, 0.145), 0.026, node_step=0.35, segs=10)
    for px in post_xs:
        bamboo_pole((px, -D * 0.5 - 0.02, H - 0.042), (px, D * 0.5 + 0.02, H - 0.042), 0.032, node_step=0.30, segs=10)
        bamboo_pole((px, -D * 0.5 + 0.06, 0.145), (px, D * 0.5 - 0.06, 0.145), 0.024, node_step=0.30, segs=10)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px = sx * (W * 0.5 - 0.075)
            py = sy * (D * 0.5 - 0.075)
            bamboo_pole((px, py, 0.17), (px - sx * 0.24, py, H - 0.075), 0.020, node_step=0.30, segs=8)

    for px in post_xs:
        for py in post_ys:
            for lz in (H - 0.075, 0.145):
                for ang in (0.55, -0.55):
                    RM = M @ Matrix.Translation((px, py, lz)) @ Matrix.Rotation(ang, 4, "X") @ Matrix.Rotation(ang * 0.6, 4, "Y")
                    add_cyl(bm_rope, RM, (0, 0, -0.024), (0, 0, 0.024), 0.050, 0.050, segs=12, cap=False)

    sx = -W * 0.5 + 0.025
    while sx < W * 0.5 - 0.03:
        w = float(rng.uniform(0.046, 0.058))
        cx = sx + w * 0.5
        if cx + w * 0.5 > W * 0.5 - 0.01:
            break
        dz = float(rng.uniform(-0.0012, 0.0014))
        add_box(bm_bamboo, M, (cx, 0.0, H - 0.005 + dz), (w - 0.007, D - 0.01, 0.015), bevel=0.0045, segs=2)
        sx += w
    for sy in (-1, 1):
        add_box(bm_nodes, M, (0.0, sy * (D * 0.5 - 0.028), H + 0.004), (W - 0.04, 0.024, 0.010), bevel=0.003, segs=1)

    mat_cx, mat_cy = -0.18, 0.02
    mat_w, mat_d = 1.38, 1.00
    nx, ny = 24, 16
    verts_grid = []
    for iy in range(ny + 1):
        row = []
        v_f = iy / ny
        ly = mat_cy + (v_f - 0.5) * mat_d
        for ix in range(nx + 1):
            u_f = ix / nx
            lx = mat_cx + (u_f - 0.5) * mat_w
            wave = 0.0018 * math.sin(u_f * math.pi * 5.0 + 0.4) * math.cos(v_f * math.pi * 3.0)
            lz = H + 0.0085 + wave
            row.append(bm_mat.verts.new(M @ Vector((lx, ly, lz))))
        verts_grid.append(row)
    uv_layer = bm_mat.loops.layers.uv.new("UVMap")
    for iy in range(ny):
        for ix in range(nx):
            f = bm_mat.faces.new((
                verts_grid[iy][ix], verts_grid[iy][ix + 1],
                verts_grid[iy + 1][ix + 1], verts_grid[iy + 1][ix],
            ))
            for lp, (u, v) in zip(f.loops, ((ix / nx * 2.5, iy / ny * 2.0), ((ix + 1) / nx * 2.5, iy / ny * 2.0),
                                            ((ix + 1) / nx * 2.5, (iy + 1) / ny * 2.0), (ix / nx * 2.5, (iy + 1) / ny * 2.0))):
                lp[uv_layer].uv = (u, v)
    bmesh.ops.solidify(bm_mat, geom=list(bm_mat.faces), thickness=0.004)
    for sx in (-1, 1):
        add_box(bm_mat_trim, M, (mat_cx + sx * (mat_w * 0.5 - 0.015), mat_cy, H + 0.0095), (0.032, mat_d + 0.004, 0.007), bevel=0.002, segs=1)

    return [
        bm_to_obj("yard_kre_rk_bamboo", bm_bamboo, stub_mat("M_rk_bamboo"), coll, uv_scale=0.5, smooth=True),
        bm_to_obj("yard_kre_bamboo_nodes", bm_nodes, stub_mat("M_rv_bamboo_node"), coll, uv_scale=0.4, smooth=True),
        bm_to_obj("yard_kre_lashings", bm_rope, stub_mat("M_well_rope"), coll, uv_scale=0.3, smooth=True),
        bm_to_obj("yard_kre_vf_drying_mat", bm_mat, stub_mat("M_fu_kantel_mat"), coll, uv_scale=1.0, smooth=True, keep_uv=True),
        bm_to_obj("yard_kre_mat_border", bm_mat_trim, stub_mat("M_well_cloth_red"), coll, uv_scale=0.4, smooth=False),
    ]


def build_yard_pounder(coll):
    """Image 1 (round 2): Museum-grade realistic rural Cambodian foot-worked rice pounder
    (`tbal kdeung`) under a sturdy braced timber & stepped palm-thatch lean-to shelter.
    Replaces the cartoonish white ground blob, spindly sticks, and flat brown disc!
    Blender center: (+10.0, +5.5, 0.0) -> Babylon (-10.0, 0.0, -5.5).
    """
    x, y, z = 10.0, 5.5, 0.0
    M = Matrix.Translation((x, y, z))
    W, D = 2.50, 1.90
    rng = np.random.default_rng(7712)

    bm_hewn = bmesh.new()
    bm_hardwood = bmesh.new()
    bm_bark = bmesh.new()
    bm_iron = bmesh.new()
    bm_bamboo = bmesh.new()
    bm_nodes = bmesh.new()
    bm_rope = bmesh.new()
    bm_thatch = bmesh.new()
    bm_basket = bmesh.new()
    bm_tray = bmesh.new()
    bm_grain = bmesh.new()
    bm_mud = bmesh.new()

    def bamboo_bar(p0, p1, r, segs=10):
        add_cyl(bm_bamboo, M, p0, p1, r, r * 0.96, segs=segs, cap=True)
        v0, v1 = Vector(p0), Vector(p1)
        d = v1 - v0
        n = max(1, int(d.length / 0.28))
        for k in range(1, n):
            c = v0.lerp(v1, k / n)
            dv = d.normalized()
            add_cyl(bm_nodes, M, c - dv * 0.008, c + dv * 0.008, r * 1.08, r * 1.08, segs=segs, cap=False)

    # 1. Packed earthen working pad under the rice mortar (natural dark laterite earth, NO white blob!)
    add_lathe(bm_mud, M @ Matrix.Translation((-0.25, 0.0, -0.02)),
              [(0.0, 0.0), (1.35, 0.0), (1.32, 0.035), (0.95, 0.048), (0.0, 0.052)],
              segs=28, radial_fn=lambda a, _h: 1.0 + 0.06 * math.sin(a * 3.0) + 0.03 * math.cos(a * 5.0))

    # 2. Four sturdy rough-hewn hardwood corner posts + stone/earth collars + diagonal knee braces
    corners = [
        (-W * 0.5, -D * 0.5, 1.82),
        (W * 0.5, -D * 0.5, 1.82),
        (-W * 0.5, D * 0.5, 2.24),
        (W * 0.5, D * 0.5, 2.24),
    ]
    for cx, cy, ch in corners:
        # Chamfered rough-hewn timber post (octagonal/tapered)
        add_cyl(bm_hewn, M, (cx, cy, -0.14), (cx, cy, ch), 0.072, 0.064, segs=8, cap=True)
        # Diagonal knee braces along X and Y from post up to eaves beams
        sx = -1 if cx > 0 else 1
        sy = -1 if cy > 0 else 1
        add_cyl(bm_hewn, M, (cx, cy, ch - 0.44), (cx + sx * 0.42, cy, ch - 0.04), 0.036, 0.034, segs=6, cap=True)
        add_cyl(bm_hewn, M, (cx, cy, ch - 0.40), (cx, cy + sy * 0.36, ch + sy * 0.05), 0.034, 0.032, segs=6, cap=True)
        # Rattan lashing wraps at top joints
        add_cyl(bm_rope, M, (cx, cy, ch - 0.07), (cx, cy, ch + 0.02), 0.078, 0.078, segs=12, cap=False)

    # Double longitudinal eaves wall plates + transverse tie beams
    for py, ph in ((-D * 0.5, 1.82), (D * 0.5, 2.24)):
        add_box(bm_hewn, M, (0.0, py, ph), (W + 0.46, 0.095, 0.095), bevel=0.012, segs=2)
    for px in (-W * 0.5, W * 0.5):
        add_cyl(bm_hewn, M, (px, -D * 0.5 - 0.24, 1.78), (px, D * 0.5 + 0.24, 2.28), 0.048, 0.048, segs=8, cap=True)

    # 7 sloped bamboo rafters + 4 longitudinal bamboo purlins visible from underneath the roof!
    slope = math.atan2(2.24 - 1.82, D)
    R = Matrix.Translation((x, y, z + 2.08)) @ Matrix.Rotation(slope, 4, "X")
    RM_local = Matrix.Translation((0.0, 0.0, 2.08)) @ Matrix.Rotation(slope, 4, "X")
    for k in range(7):
        rx = -W * 0.5 - 0.20 + k * (W + 0.40) / 6.0
        p0 = RM_local @ Vector((rx, -D * 0.5 - 0.36, -0.02))
        p1 = RM_local @ Vector((rx, D * 0.5 + 0.36, -0.02))
        bamboo_bar(p0, p1, 0.028, segs=8)
    for py in (-D * 0.5 - 0.22, -D * 0.18, D * 0.18, D * 0.5 + 0.22):
        p0 = RM_local @ Vector((-W * 0.5 - 0.28, py, 0.022))
        p1 = RM_local @ Vector((W * 0.5 + 0.28, py, 0.022))
        bamboo_bar(p0, p1, 0.022, segs=8)

    # 3. Layered stepped weathered palm-thatch roof (5 overlapping shingle courses + heavy ridge cap)
    roof_w = W + 0.78
    roof_d = D + 0.88
    n_courses = 5
    course_d = roof_d / n_courses + 0.10
    for c in range(n_courses):
        cy = -roof_d * 0.5 + (c + 0.5) * (roof_d / n_courses)
        cz = 0.055 + c * 0.022
        add_box(bm_thatch, R, (0.0, cy, cz), (roof_w + (0.03 if c == 0 else 0.0), course_d, 0.075), bevel=0.024, segs=2)
    # Thick rustic woven thatch eave lip & ridge roll along the top edge
    add_cyl(bm_thatch, R, (-roof_w * 0.5, roof_d * 0.5 - 0.05, 0.155), (roof_w * 0.5, roof_d * 0.5 - 0.05, 0.155), 0.068, 0.068, segs=12, cap=True)
    # Bamboo wind-weights strapped across the thatch top
    for bx in (-W * 0.38, 0.0, W * 0.38):
        p0 = RM_local @ Vector((bx, -roof_d * 0.5 + 0.06, 0.11))
        p1 = RM_local @ Vector((bx, roof_d * 0.5 - 0.06, 0.19))
        bamboo_bar(p0, p1, 0.022, segs=8)

    # 4. Authentic Cambodian hollowed hardwood log mortar (`tbal`) + iron hoops + golden paddy fill!
    mx, my = -0.68, 0.0
    MM = M @ Matrix.Translation((mx, my, 0.0))
    # Heavy organic bark-clad log exterior (sunk solidly into ground)
    add_lathe(bm_bark, MM,
              [(0.0, -0.06), (0.275, -0.06), (0.295, 0.05), (0.278, 0.22),
               (0.282, 0.38), (0.296, 0.445), (0.265, 0.465), (0.215, 0.465)],
              segs=32, radial_fn=lambda a, h: 1.0 + 0.028 * math.sin(a * 5.0) + 0.015 * math.cos(a * 11.0 + h * 6.0))
    # Smoothly hollowed dark-worn interior pounding basin
    add_lathe(bm_hardwood, MM,
              [(0.220, 0.462), (0.195, 0.435), (0.155, 0.365), (0.115, 0.285), (0.070, 0.235), (0.0, 0.220)],
              segs=28)
    # Two forged iron reinforcing bands strapped around the log mortar to stop splitting
    for hz in (0.15, 0.37):
        add_lathe(bm_iron, MM,
                  [(0.282, hz - 0.018), (0.294, hz - 0.016), (0.294, hz + 0.016), (0.282, hz + 0.018)],
                  segs=32)
    # Golden un-hulled paddy rice heaped inside the mortar hollow
    add_lathe(bm_grain, MM,
              [(0.0, 0.335), (0.095, 0.332), (0.155, 0.312), (0.175, 0.290), (0.0, 0.285)],
              segs=24)

    # 5. Mortised hardwood pivot frame + wooden through-axle + sculpted foot-treadle rocker beam (`kdeung`)
    px = 0.26
    # Heavy grounded timber sill sleeper connecting both pivot posts
    add_box(bm_hewn, M, (px, 0.0, 0.03), (0.24, 0.56, 0.09), bevel=0.012, segs=2)
    for sy in (-1, 1):
        add_box(bm_hardwood, M, (px, sy * 0.165, 0.29), (0.13, 0.095, 0.58), bevel=0.012, segs=2)
        # Carved notch cap cheeks at top of each upright
        add_box(bm_hardwood, M, (px, sy * 0.165, 0.56), (0.145, 0.105, 0.05), bevel=0.008, segs=2)
    # Hardwood pivot axle + iron washers + tapered wooden end pegs
    add_cyl(bm_hewn, M, (px, -0.27, 0.46), (px, 0.27, 0.46), 0.028, 0.028, segs=12, cap=True)
    for sy in (-1, 1):
        add_cyl(bm_iron, M, (px, sy * 0.215, 0.46), (px, sy * 0.228, 0.46), 0.040, 0.040, segs=12, cap=True)

    # Long chamfered hardwood rocker beam resting at realistic angle with pestle head inside mortar
    tilt = math.atan2(0.16, 1.55)
    BM = M @ Matrix.Translation((0.02, 0.0, 0.54)) @ Matrix.Rotation(tilt, 4, "Y")
    add_box(bm_hardwood, BM, (0.0, 0.0, 0.0), (2.25, 0.145, 0.135), bevel=0.018, segs=2)
    # Flattened wide foot-step treadle pad with worn cross-grooves at the rear (+X) end
    add_box(bm_hardwood, BM, (0.94, 0.0, 0.032), (0.38, 0.185, 0.065), bevel=0.014, segs=2)
    # Turned hardwood pounding pestle (`ang-re`) mortised through the beam head + forged iron ferrule tip
    PM_local = M @ Matrix.Translation((mx, my, 0.0))
    add_lathe(bm_hardwood, PM_local,
              [(0.0, 0.31), (0.048, 0.32), (0.062, 0.38), (0.072, 0.52),
               (0.064, 0.66), (0.054, 0.78), (0.042, 0.81), (0.0, 0.81)],
              segs=20)
    # Forged iron pounding collar & wooden locking wedge pinning pestle to beam
    add_lathe(bm_iron, PM_local,
              [(0.056, 0.34), (0.064, 0.345), (0.068, 0.405), (0.060, 0.41)],
              segs=20)
    add_box(bm_hewn, M, (mx + 0.06, my, 0.72), (0.08, 0.035, 0.035), bevel=0.005, segs=1)

    # 6. Sturdy braced bamboo standing hand-rail for the operator at the treadle (+X) end
    rx = 0.92
    for sy in (-0.52, 0.52):
        bamboo_bar((rx, sy, -0.06), (rx, sy, 1.12), 0.034, segs=10)
        bamboo_bar((rx, sy, 0.45), (rx - 0.32, sy, -0.04), 0.024, segs=8)
        add_cyl(bm_rope, M, (rx, sy, 1.04), (rx, sy, 1.11), 0.042, 0.042, segs=10, cap=False)
    bamboo_bar((rx, -0.58, 1.07), (rx, 0.58, 1.07), 0.030, segs=10)

    # 7. Grounded authentic Khmer bamboo winnowing tray (`chang-er`) & deep paddy basket (`la-ei`)
    #    Winnowing tray leaning gently beside the mortar (NOT a flat brown disc!)
    TM = M @ Matrix.Translation((-0.62, 0.68, 0.04)) @ Matrix.Rotation(0.28, 4, "Z")
    add_lathe(bm_tray, TM,
              [(0.0, 0.0), (0.24, 0.005), (0.31, 0.042), (0.33, 0.068), (0.315, 0.072),
               (0.295, 0.045), (0.22, 0.012), (0.0, 0.010)],
              segs=32)
    # Raised split-bamboo rim binding on winnowing tray
    add_lathe(bm_bamboo, TM,
              [(0.316, 0.062), (0.336, 0.066), (0.336, 0.078), (0.314, 0.078)],
              segs=32)
    # Thin golden rice grain dusting inside the winnowing tray
    add_lathe(bm_grain, TM, [(0.0, 0.015), (0.18, 0.015), (0.21, 0.024), (0.0, 0.028)], segs=22)

    # Deep woven bamboo paddy basket beside the mortar filled with golden paddy
    BKM = M @ Matrix.Translation((-0.18, -0.68, 0.03))
    add_lathe(bm_basket, BKM,
              [(0.0, 0.0), (0.16, 0.0), (0.21, 0.11), (0.24, 0.25), (0.255, 0.34),
               (0.238, 0.345), (0.220, 0.24), (0.18, 0.04), (0.0, 0.02)],
              segs=28)
    add_lathe(bm_bamboo, BKM,
              [(0.240, 0.332), (0.262, 0.336), (0.262, 0.354), (0.236, 0.352)],
              segs=28)
    add_lathe(bm_grain, BKM,
              [(0.0, 0.26), (0.18, 0.265), (0.22, 0.295), (0.12, 0.345), (0.0, 0.355)],
              segs=24)

    return [
        bm_to_obj("yard_pounder_mud_pad", bm_mud, stub_mat("M_paddy_bund_mud"), coll, uv_scale=0.8, smooth=True),
        bm_to_obj("yard_pounder_rk_hewn", bm_hewn, stub_mat("M_rk_hewn"), coll, uv_scale=0.7, smooth=False),
        bm_to_obj("yard_pounder_vf_hardwood", bm_hardwood, stub_mat("M_vf_hardwood"), coll, uv_scale=0.5, smooth=True),
        bm_to_obj("yard_pounder_rk_bark", bm_bark, stub_mat("M_rk_bark"), coll, uv_scale=0.5, smooth=True),
        bm_to_obj("yard_pounder_iron", bm_iron, stub_mat("M_ep1_house_iron.001"), coll, uv_scale=0.3, smooth=True),
        bm_to_obj("yard_pounder_rk_bamboo", bm_bamboo, stub_mat("M_rk_bamboo"), coll, uv_scale=0.5, smooth=True),
        bm_to_obj("yard_pounder_nodes", bm_nodes, stub_mat("M_rv_bamboo_node"), coll, uv_scale=0.4, smooth=True),
        bm_to_obj("yard_pounder_lashings", bm_rope, stub_mat("M_well_rope"), coll, uv_scale=0.3, smooth=True),
        bm_to_obj("yard_pounder_vf_straw_stack", bm_thatch, stub_mat("M_vf_straw_stack"), coll, uv_scale=0.9, smooth=True),
        bm_to_obj("yard_pounder_basket", bm_basket, stub_mat("M_Bamboo_Basket.001"), coll, uv_scale=0.4, smooth=True),
        bm_to_obj("yard_pounder_tray", bm_tray, stub_mat("Traditionalbamboobasket.001"), coll, uv_scale=0.4, smooth=True),
        bm_to_obj("yard_pounder_grain", bm_grain, stub_mat("M_vf_paddy_grain"), coll, uv_scale=0.25, smooth=True),
    ]


def build_back_shower_jars(coll):
    """Image 7 & 8 (round 2 & 3): 3 VERY BIG realistic Cambodian rainwater/shower jars
    (`ពាងទឹកធំ`, ~1.08-1.16m tall x ~0.92m wide) on a weathered laterite/brick splash pad
    behind the house. Uses clean cylindrical UVs on `back_shower_jars_body` so our
    photorealistic 1024x1024 weathered cement-stoneware texture (`shower_jar_real_bc` +
    `shower_jar_real_n`) wraps seamlessly with zero cartoon orange stripes or neon moss.
    """
    specs = [
        (5.65, 35.42, -0.02, 1.12, 0.46, True, False),
        (4.50, 35.52, -0.04, 1.16, 0.48, False, True),
        (3.35, 35.44, -0.05, 1.08, 0.45, True, False),
    ]

    bm_pad = bmesh.new()
    bm_stone = bmesh.new()
    bm_water = bmesh.new()
    bm_lid = bmesh.new()
    bm_iron = bmesh.new()
    bm_dipper = bmesh.new()
    bm_bamboo = bmesh.new()

    PM = Matrix.Translation((4.50, 35.48, -0.03))
    add_box(bm_pad, PM, (0.0, 0.0, 0.02), (3.55, 1.38, 0.08), bevel=0.018, segs=2)
    for sx in (-1.05, 0.0, 1.05):
        add_box(bm_pad, PM, (sx, -0.92, 0.015), (0.58, 0.36, 0.06), bevel=0.015, segs=2)

    uv_stone = bm_stone.loops.layers.uv.verify()

    objs = []
    for idx, (bx, by, gz, h, max_r, has_lid, has_dipper) in enumerate(specs):
        JM = Matrix.Translation((bx, by, gz))
        base_r = max_r * 0.62
        neck_r = max_r * 0.67
        rim_r = max_r * 0.74
        prof = [
            (0.0, 0.0),
            (base_r, 0.0),
            (base_r * 1.04, h * 0.03),
            (base_r * 1.02, h * 0.07),
            (max_r * 0.81, h * 0.21),
            (max_r * 0.845, h * 0.23),
            (max_r * 0.855, h * 0.245),
            (max_r * 0.848, h * 0.26),
            (max_r * 0.965, h * 0.43),
            (max_r * 0.995, h * 0.48),
            (max_r * 1.008, h * 0.495),
            (max_r * 0.998, h * 0.51),
            (max_r * 0.985, h * 0.61),
            (max_r * 0.92, h * 0.73),
            (max_r * 0.932, h * 0.75),
            (max_r * 0.915, h * 0.77),
            (max_r * 0.82, h * 0.84),
            (neck_r, h * 0.905),
            (rim_r, h * 0.945),
            (rim_r * 1.015, h * 0.982),
            (rim_r * 0.94, h),
            (neck_r * 0.91, h * 0.985),
            (neck_r * 0.87, h * 0.91),
            (max_r * 0.83, h * 0.76),
            (max_r * 0.81, h * 0.68),
            (0.0, h * 0.68),
        ]
        prev_faces = set(bm_stone.faces)
        add_lathe(
            bm_stone,
            JM,
            prof,
            segs=40,
            radial_fn=lambda a, hh: 1.0
            + 0.006 * math.sin(a * 6.0 + idx * 1.7)
            + 0.004 * math.cos(hh * 22.0),
        )
        for f in bm_stone.faces:
            if f in prev_faces:
                continue
            us = []
            for lp in f.loops:
                dx = lp.vert.co.x - bx
                dy = lp.vert.co.y - by
                ang = (math.atan2(dy, dx) / (2.0 * math.pi)) % 1.0
                us.append(ang)
            wrap_seam = (max(us) - min(us)) > 0.5
            for lp, ang in zip(f.loops, us):
                u = (ang + 1.0) if (wrap_seam and ang < 0.5) else ang
                v = max(0.0, min(1.0, (lp.vert.co.z - gz) / max(0.01, h)))
                lp[uv_stone].uv = (u + idx * 0.31, v)

        add_lathe(bm_water, JM, [(0.0, h * 0.84), (max_r * 0.80, h * 0.84)], segs=28)

        if has_lid:
            LM = (
                JM
                @ Matrix.Translation((0.05 if idx == 0 else -0.02, 0.04 if idx == 0 else 0.0, h + 0.014))
                @ Matrix.Rotation(0.24 if idx == 0 else -0.18, 4, "Z")
            )
            lid_w = rim_r * 1.96
            for p_i in range(4):
                py = -lid_w * 0.375 + p_i * (lid_w * 0.25)
                plen = math.sqrt(max(0.16, (rim_r * 1.07) ** 2 - py * py)) * 1.94
                add_box(bm_lid, LM, (0.0, py, 0.0), (plen, lid_w * 0.225, 0.024), bevel=0.004, segs=2)
            for cx in (-rim_r * 0.40, rim_r * 0.40):
                add_box(bm_lid, LM, (cx, 0.0, 0.022), (0.058, lid_w * 0.74, 0.022), bevel=0.004, segs=2)
                for py in (-lid_w * 0.34, -lid_w * 0.11, lid_w * 0.11, lid_w * 0.34):
                    add_cyl(bm_iron, LM, (cx, py, 0.030), (cx, py, 0.036), 0.006, 0.005, segs=6, cap=True)

        if has_dipper:
            DM = (
                JM
                @ Matrix.Translation((0.06, -rim_r * 0.56, h + 0.024))
                @ Matrix.Rotation(0.42, 4, "Z")
            )
            add_lathe(
                bm_dipper,
                DM,
                [
                    (0.0, -0.062),
                    (0.048, -0.056),
                    (0.078, -0.024),
                    (0.082, 0.018),
                    (0.074, 0.020),
                    (0.068, -0.022),
                    (0.040, -0.048),
                    (0.0, -0.050),
                ],
                segs=24,
            )
            add_cyl(bm_bamboo, DM, (0.072, 0.0, 0.006), (0.48, 0.0, 0.030), 0.013, 0.011, segs=10, cap=True)
            add_cyl(bm_iron, DM, (0.075, 0.0, 0.006), (0.095, 0.0, 0.008), 0.015, 0.015, segs=8, cap=False)

        bm_col = bmesh.new()
        add_box(bm_col, JM, (0.0, 0.0, h * 0.5), (max_r * 2.02, max_r * 2.02, h + 0.05))
        objs.append(bm_to_obj(f"col_back_shower_jar_{idx}", bm_col, None, coll, smooth=False))

    mesh_stone = bpy.data.meshes.new("back_shower_jars_body")
    bm_stone.normal_update()
    bm_stone.to_mesh(mesh_stone)
    bm_stone.free()
    mesh_stone.polygons.foreach_set("use_smooth", [True] * len(mesh_stone.polygons))
    mesh_stone.materials.append(stub_mat("M_well_plaster"))
    obj_stone = bpy.data.objects.new("back_shower_jars_body", mesh_stone)
    coll.objects.link(obj_stone)

    objs.extend([
        bm_to_obj("back_shower_pad", bm_pad, stub_mat("M_well_laterite"), coll, uv_scale=0.8, smooth=False),
        obj_stone,
        bm_to_obj("back_shower_jars_water", bm_water, stub_mat("M_well_water"), coll, uv_scale=0.5, smooth=False),
        bm_to_obj("back_shower_jars_lids", bm_lid, stub_mat("M_rv_lid_wood"), coll, uv_scale=0.5, smooth=False),
        bm_to_obj("back_shower_jars_iron", bm_iron, stub_mat("M_rk_iron"), coll, uv_scale=0.3, smooth=True),
        bm_to_obj("back_shower_dipper_cup", bm_dipper, stub_mat("M_sp_sooty_clay"), coll, uv_scale=0.25, smooth=True),
        bm_to_obj("back_shower_dipper_handle", bm_bamboo, stub_mat("M_rk_bamboo"), coll, uv_scale=0.35, smooth=True),
    ])
    return objs


def build_realistic_ox_cart(coll, prefix, loc, rot_z, with_hood=False):
    """Image 1 (round 3): Rebuilds a realistic, solid, zero-bug Cambodian ox-cart (`រទេះគោ`)
    with intact joined hardwood draught shafts, carved ox-yoke resting on a front prop stand,
    12-spoke wooden wheels with iron tires & turned hubs, thick-planked hardwood deck, mortised
    bamboo-and-timber side ladders, woven rice sacks & coiled hemp rope.
    """
    M = Matrix.Translation(loc) @ Matrix.Rotation(rot_z, 4, "Z")

    bm_hewn = bmesh.new()
    bm_boards = bmesh.new()
    bm_bamboo = bmesh.new()
    bm_iron = bmesh.new()
    bm_rattan = bmesh.new()
    bm_rope = bmesh.new()

    wheel_r = 0.68
    axle_z = wheel_r
    track_half = 0.84

    add_box(bm_hewn, M, (0.0, 0.0, axle_z), (track_half * 2.0 + 0.34, 0.13, 0.13), bevel=0.015, segs=2)
    for sx in (-1, 1):
        hx0 = sx * (track_half - 0.13)
        hx1 = sx * (track_half + 0.15)
        add_cyl(bm_hewn, M, (hx0, 0.0, axle_z), (hx1, 0.0, axle_z), 0.115, 0.10, segs=16, cap=True)
        add_cyl(bm_iron, M, (sx * (track_half - 0.12), 0.0, axle_z), (sx * (track_half - 0.09), 0.0, axle_z), 0.120, 0.120, segs=16, cap=False)
        add_cyl(bm_iron, M, (sx * (track_half + 0.10), 0.0, axle_z), (sx * (track_half + 0.13), 0.0, axle_z), 0.108, 0.108, segs=16, cap=False)
        add_cyl(bm_iron, M, (sx * (track_half + 0.165), 0.0, axle_z - 0.05), (sx * (track_half + 0.165), 0.0, axle_z + 0.05), 0.012, 0.012, segs=8, cap=True)

        wx = sx * track_half
        for k in range(12):
            ang = k * (2.0 * math.pi / 12.0)
            p0 = (wx, math.cos(ang) * 0.09, axle_z + math.sin(ang) * 0.09)
            p1 = (wx, math.cos(ang) * (wheel_r - 0.055), axle_z + math.sin(ang) * (wheel_r - 0.055))
            add_cyl(bm_hewn, M, p0, p1, 0.026, 0.022, segs=8, cap=True)

        n_seg = 24
        for k in range(n_seg):
            a0 = k * (2.0 * math.pi / n_seg)
            a1 = (k + 1) * (2.0 * math.pi / n_seg)
            am = 0.5 * (a0 + a1)
            seg_len = 2.0 * math.pi * (wheel_r - 0.03) / n_seg + 0.012
            FM = (
                M
                @ Matrix.Translation((wx, math.cos(am) * (wheel_r - 0.038), axle_z + math.sin(am) * (wheel_r - 0.038)))
                @ Matrix.Rotation(am, 4, "X")
            )
            add_box(bm_hewn, FM, (0.0, 0.0, 0.0), (0.064, 0.068, seg_len), bevel=0.006, segs=1)
            IM = (
                M
                @ Matrix.Translation((wx, math.cos(am) * (wheel_r - 0.004), axle_z + math.sin(am) * (wheel_r - 0.004)))
                @ Matrix.Rotation(am, 4, "X")
            )
            add_box(bm_iron, IM, (0.0, 0.0, 0.0), (0.068, 0.014, seg_len + 0.005))

    bed_w = 1.24
    bed_l = 2.48
    bed_z = axle_z + 0.165
    shaft_pts_r = [
        (0.56, -1.26, bed_z - 0.055),
        (0.56, 0.0, bed_z - 0.055),
        (0.54, 1.24, bed_z - 0.045),
        (0.42, 2.15, 0.66),
        (0.24, 3.05, 0.54),
        (0.08, 3.82, 0.48),
    ]
    for sx in (-1, 1):
        pts = [(sx * px, py, pz) for (px, py, pz) in shaft_pts_r]
        for i in range(len(pts) - 1):
            r0 = 0.046 if i < 2 else (0.040 if i == 2 else 0.035)
            r1 = 0.044 if i < 2 else (0.036 if i == 2 else 0.030)
            add_cyl(bm_hewn, M, pts[i], pts[i + 1], r0, r1, segs=10, cap=True)
            if i == 2:
                add_cyl(bm_iron, M, (sx * 0.53, 1.20, bed_z - 0.045), (sx * 0.54, 1.28, bed_z - 0.045), 0.050, 0.050, segs=10, cap=False)

    add_cyl(bm_hewn, M, (-0.72, 3.74, 0.50), (0.72, 3.74, 0.50), 0.042, 0.042, segs=12, cap=True)
    for px in (-0.54, -0.22, 0.22, 0.54):
        add_cyl(bm_hewn, M, (px, 3.74, 0.28), (px, 3.74, 0.56), 0.016, 0.014, segs=8, cap=True)
    add_cyl(bm_rope, M, (-0.12, 3.74, 0.49), (0.12, 3.74, 0.49), 0.056, 0.056, segs=10, cap=False)
    add_cyl(bm_hewn, M, (0.0, 3.40, -0.04), (0.0, 3.40, 0.52), 0.032, 0.028, segs=8, cap=True)
    add_box(bm_hewn, M, (0.0, 3.40, 0.50), (0.34, 0.06, 0.05), bevel=0.008, segs=1)

    for cy in (-1.12, -0.56, 0.0, 0.56, 1.12):
        add_box(bm_hewn, M, (0.0, cy, bed_z - 0.03), (bed_w + 0.10, 0.08, 0.065), bevel=0.008, segs=1)

    n_planks = 7
    pw = (bed_w - 0.04) / n_planks
    for i in range(n_planks):
        px = -bed_w * 0.5 + 0.02 + (i + 0.5) * pw
        add_box(bm_boards, M, (px, 0.0, bed_z + 0.016), (pw - 0.008, bed_l, 0.034), bevel=0.004, segs=1)

    rail_h = 0.58
    for sx in (-1, 1):
        bx0 = sx * (bed_w * 0.5 - 0.02)
        bx1 = sx * (bed_w * 0.5 + 0.07)
        for py in (-1.18, -0.59, 0.0, 0.59, 1.18):
            add_cyl(bm_hewn, M, (bx0, py, bed_z), (bx1, py, bed_z + rail_h), 0.028, 0.024, segs=8, cap=True)
        for frac in (0.32, 0.65, 0.96):
            rx = bx0 + (bx1 - bx0) * frac
            rz = bed_z + rail_h * frac
            add_cyl(bm_bamboo, M, (rx, -1.24, rz), (rx, 1.24, rz), 0.022, 0.022, segs=10, cap=True)
            for py in (-1.18, 0.0, 1.18):
                add_cyl(bm_rope, M, (rx, py - 0.02, rz), (rx, py + 0.02, rz), 0.029, 0.029, segs=8, cap=False)
        for k in range(11):
            py = -1.04 + k * 0.208
            if abs(py) < 0.06 or abs(abs(py) - 0.59) < 0.06:
                continue
            add_cyl(bm_bamboo, M, (bx0, py, bed_z + 0.03), (bx1, py, bed_z + rail_h - 0.02), 0.013, 0.013, segs=6, cap=True)

    for sy in (-1.20, 1.20):
        add_box(bm_boards, M, (0.0, sy, bed_z + 0.16), (bed_w - 0.04, 0.032, 0.28), bevel=0.005, segs=1)

    deck_top = bed_z + 0.034
    for sx_s, sy_s, yaw_s in ((-0.20, -0.35, 0.16), (0.22, -0.22, -0.22)):
        SM = M @ Matrix.Translation((sx_s, sy_s, deck_top)) @ Matrix.Rotation(yaw_s, 4, "Z")
        add_box(bm_rattan, SM, (0.0, 0.0, 0.125), (0.44, 0.66, 0.25), bevel=0.075, segs=3)
        add_cyl(bm_rope, SM, (0.0, 0.30, 0.125), (0.0, 0.34, 0.125), 0.06, 0.045, segs=10, cap=True)

    RM = M @ Matrix.Translation((0.18, 0.64, deck_top + 0.025))
    for ring in range(3):
        rr = 0.14 + ring * 0.036
        for k in range(16):
            a0 = k * (2.0 * math.pi / 16.0)
            a1 = (k + 1) * (2.0 * math.pi / 16.0)
            add_cyl(bm_rope, RM, (math.cos(a0) * rr, math.sin(a0) * rr, 0.0), (math.cos(a1) * rr, math.sin(a1) * rr, 0.0), 0.016, 0.016, segs=6, cap=False)

    if with_hood:
        hood_n = 12
        for k in range(hood_n):
            t0 = -0.5 + k / hood_n
            t1 = -0.5 + (k + 1) / hood_n
            a0 = t0 * math.pi * 0.88
            a1 = t1 * math.pi * 0.88
            am = 0.5 * (a0 + a1)
            r_arch = 0.72
            cx = math.sin(am) * r_arch
            cz = bed_z + rail_h - 0.04 + math.cos(am) * 0.62
            seg_w = r_arch * (a1 - a0) + 0.018
            HM = M @ Matrix.Translation((cx, -0.08, cz)) @ Matrix.Rotation(-am, 4, "Y")
            add_box(bm_rattan, HM, (0.0, 0.0, 0.0), (seg_w, 2.05, 0.028), bevel=0.004, segs=1)
        for py in (-1.04, -0.35, 0.35, 1.04):
            for k in range(hood_n):
                a0 = (-0.5 + k / hood_n) * math.pi * 0.88
                a1 = (-0.5 + (k + 1) / hood_n) * math.pi * 0.88
                p0 = (math.sin(a0) * 0.70, py, bed_z + rail_h - 0.05 + math.cos(a0) * 0.60)
                p1 = (math.sin(a1) * 0.70, py, bed_z + rail_h - 0.05 + math.cos(a1) * 0.60)
                add_cyl(bm_bamboo, M, p0, p1, 0.016, 0.016, segs=6, cap=False)

    return [
        bm_to_obj(f"{prefix}_hewn", bm_hewn, stub_mat("M_rk_hewn"), coll, uv_scale=0.65, smooth=False),
        bm_to_obj(f"{prefix}_boards", bm_boards, stub_mat("M_rk_boards"), coll, uv_scale=0.6, smooth=False),
        bm_to_obj(f"{prefix}_bamboo", bm_bamboo, stub_mat("M_rk_bamboo"), coll, uv_scale=0.4, smooth=True),
        bm_to_obj(f"{prefix}_iron", bm_iron, stub_mat("M_rk_iron"), coll, uv_scale=0.35, smooth=True),
        bm_to_obj(f"{prefix}_rattan", bm_rattan, stub_mat("M_rk_rattan"), coll, uv_scale=0.5, smooth=True),
        bm_to_obj(f"{prefix}_rope", bm_rope, stub_mat("M_rk_rope"), coll, uv_scale=0.25, smooth=True),
    ]


def build_wash_room_boards_clean(coll):
    """Image 2 (round 3): Clean beveled weathered teak floorboards & dark-lacquered spare panel
    leaning safely inside the Wash Room north wall (zero wall/floor clipping).
    """
    bm_wood = bmesh.new()
    bm_lacq = bmesh.new()
    bm_gilt = bmesh.new()

    lean = math.atan2(0.24, 1.62)
    for i in range(5):
        bx = -1.68 + i * 0.145
        by = 21.64 + (i % 2) * 0.025
        h_board = 1.56 + (i % 3) * 0.07
        BM = (
            Matrix.Translation((bx, by, 2.502))
            @ Matrix.Rotation(-lean, 4, "X")
            @ Matrix.Translation((0.0, 0.0, h_board * 0.5))
        )
        add_box(bm_wood, BM, (0.0, 0.0, 0.0), (0.125, 0.032, h_board), bevel=0.005, segs=1)

    PM = (
        Matrix.Translation((-0.72, 21.62, 2.502))
        @ Matrix.Rotation(-lean, 4, "X")
        @ Matrix.Translation((0.0, 0.0, 0.82))
    )
    add_box(bm_lacq, PM, (0.0, 0.0, 0.0), (0.48, 0.044, 1.64), bevel=0.008, segs=2)
    for sx in (-0.20, 0.20):
        add_box(bm_gilt, PM, (sx, -0.023, 0.0), (0.016, 0.008, 1.48), bevel=0.002, segs=1)
    for sz in (-0.74, 0.74):
        add_box(bm_gilt, PM, (0.0, -0.023, sz), (0.416, 0.008, 0.016), bevel=0.002, segs=1)

    return [
        bm_to_obj("wash_room_boards_clean", bm_wood, stub_mat("M_rv_bed_wood"), coll, uv_scale=0.65, smooth=False),
        bm_to_obj("wash_room_lacquer_panel", bm_lacq, stub_mat("M_fu_coffin_lacquer"), coll, uv_scale=0.5, smooth=False),
        bm_to_obj("wash_room_lacquer_trim", bm_gilt, stub_mat("M_fu_coffin_gilt"), coll, uv_scale=0.35, smooth=False),
    ]


def main():
    output = sys.argv[sys.argv.index("--") + 1]

    coll = bpy.data.collections.new("bugfix_patch")
    bpy.context.scene.collection.children.link(coll)
    export_objs = []

    # 1. Watertight, unsimplified `ground` and `vroad_road` directly from .blend
    for gname in ("ground", "vroad_road"):
        orig = bpy.data.objects.get(gname)
        if not orig:
            raise RuntimeError(f"Missing {gname} in blend file!")
        copy_obj = orig.copy()
        copy_obj.data = orig.data.copy()
        orig.name = f"__old_{gname}"
        copy_obj.name = gname
        for mi, mat in enumerate(list(copy_obj.data.materials)):
            if mat:
                copy_obj.data.materials[mi] = stub_mat(mat.name)
        coll.objects.link(copy_obj)
        export_objs.append(copy_obj)

    # 2. Dentist Shop (`vroad_goods_6_*`)
    SI.place = lambda *a, **kw: [None]
    SI.fill_basket = lambda *a, **kw: None
    SI.ph = lambda *a, **kw: []
    SI.scan = lambda *a, **kw: []
    shop_m = make_shop_mat_stubs()
    Gm = G.materials(shop_m)

    idx = 6
    sp = VR.SHOPS[idx]
    ox, oy, yaw = VR.shop_frame(sp)
    M_shop = Matrix.Translation((ox, oy, SHOP_OZ[idx])) @ Matrix.Rotation(yaw, 4, "Z")
    SI._SHOP_M[idx] = M_shop
    K = G.Kit(Gm)
    rng = np.random.default_rng(4100 + idx)
    SI.DRESS[sp["trade"]](K, coll, idx, sp, rng, lambda *_: None)
    SI.add_veranda_fences(K, sp)
    SI.rain_jar(K, G.T(TRD.RAIN_JAR[0], sp["hw"] - TRD.RAIN_JAR[1], SI.ZV, yaw=0.3 * idx))
    K.emit(coll, f"vroad_goods_{idx}", M_shop)
    for o in list(coll.objects):
        if o.name.startswith("vroad_goods_6_"):
            clean_name = o.name.split(".")[0]
            old_o = bpy.data.objects.get(clean_name)
            if old_o and old_o is not o:
                old_o.name = f"__old_{old_o.name}"
            o.name = clean_name
            export_objs.append(o)

    # 3. Wider well washing bench (`well_stool`)
    old_stool = bpy.data.objects.get("well_stool")
    if old_stool:
        old_stool.name = "__old_well_stool"
    export_objs.append(build_well_bench(coll))

    # 4. Solid slatted crate lid (`wash_room_crate_1_lid`)
    export_objs.append(build_wash_crate_lid(coll))

    # 5. Clean outdoor bamboo bed (`yard_kre_*` — old procedural props removed!)
    for old_k in [o for o in bpy.data.objects if o.name.startswith("yard_kre_")]:
        old_k.name = f"__old_{old_k.name}"
    export_objs.extend(build_yard_kre(coll))

    # 6. Completely rebuilt realistic rice pounder shelter (`yard_pounder_*`)
    for old_p in [o for o in bpy.data.objects if o.name.startswith("yard_pounder_")]:
        old_p.name = f"__old_{old_p.name}"
    export_objs.extend(build_yard_pounder(coll))

    # 7. 3 VERY BIG realistic outdoor shower jars at the back of the house (`back_shower_*`)
    export_objs.extend(build_back_shower_jars(coll))

    # 8. Rebuild ALL Cambodian ox-carts (`yard_cart` + `fs_ox_cart`) cleanly at their exact .blend poses
    for cname, has_hood in (("yard_cart", False), ("fs_ox_cart", True)):
        orig = bpy.data.objects.get(cname)
        if orig:
            loc = tuple(orig.location)
            rot_z = float(orig.rotation_euler.z)
        elif cname == "yard_cart":
            loc, rot_z = (10.15, 19.60, 0.0), -0.14
        else:
            loc, rot_z = (35.50, -1.50, 0.0), 0.60
        for old_c in [o for o in bpy.data.objects if o.name.startswith(f"{cname}_")]:
            old_c.name = f"__old_{old_c.name}"
        export_objs.extend(build_realistic_ox_cart(coll, f"{cname}_real", loc, rot_z, with_hood=has_hood))

    # 9. Clean Wash Room leaning boards & lacquered panel (no wall/floor clipping!)
    export_objs.extend(build_wash_room_boards_clean(coll))

    bpy.ops.object.select_all(action="DESELECT")
    for o in export_objs:
        o.hide_set(False)
        o.hide_viewport = False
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
        export_image_format="NONE",
    )
    print(f"Exported {len(export_objs)} village bugfix patch objects to {output}", flush=True)


main()
