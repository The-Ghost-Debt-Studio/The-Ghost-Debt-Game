"""Episode 2 · Scene 1: the hamlet south of the bridge along the curving road.

ONLY THREE expanded authentic Cambodian ritual/funeral shops are built through Episode 1's full
shophouse architecture + multi-room/annex expansions (`ep2_road_shops.py` + `taxi_roadside_details.py`
+ `shop_interiors.py` + `ep2_shop_dressers.py`), while this module places:
  - Lived-in colonial stilt house (west, z=92.0)
  - Abandoned colonial stilt house (east, z=68.5, torn roof)
  - Neak Ta Banyan Shrine (east, z=57.5), Land-for-Sale sign (z=63.0), Minefield warning (z=47.5),
    and Concrete Kilometre Milestone 209 (west, z=95.0)
  - Curved power-pole service drop wires.

Called from ep2_area_road.py with its namespace (`build(globals())`): Blender x = runtime X
(east), Blender y = runtime Z (south), z up.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

from ep2_road_curve import road_point, road_yaw


# ------------------------------------------------------------------ hamlet layout helpers


def hamlet_specs():
    """Returns oriented placement specs for the two colonial stilt houses along the curving road
    (the 3 expanded ritual/funeral shops live in `ep2_road_shops.SHOPS`)."""
    specs = {}
    # West lived-in colonial stilt house (west side, center at -13.0, generous gap south of Coffin shop)
    wx, wz = road_point(92.0, -13.0)
    wyaw = road_yaw(92.0)
    specs["home_w"] = dict(
        z=92.0, side=-1, xy=(wx, wz), yaw=wyaw,
        obb=(wx + 1.2 * math.cos(wyaw), wz + 1.2 * math.sin(wyaw), wyaw, 4.8, 4.4),
    )
    # East abandoned colonial stilt house (east side, center at +12.6)
    ex, ez = road_point(68.5, 12.6)
    eyaw = road_yaw(68.5)
    specs["home_e"] = dict(
        z=68.5, side=1, xy=(ex, ez), yaw=eyaw,
        obb=(ex - 1.0 * math.cos(eyaw), ez - 1.0 * math.sin(eyaw), eyaw, 4.6, 4.2),
    )
    return specs


def build(ctx):
    globals().update({k: v for k, v in ctx.items() if not k.startswith("__")})
    import ep2_road_houses as HS

    mats()
    HS.bind(globals())
    sp = hamlet_specs()
    drops = RS.build(AREA, W.SM, H, FILL)
    hw_info = HS.home_west(sp["home_w"]["xy"], sp["home_w"]["yaw"])
    HS.home_east(sp["home_e"]["xy"], sp["home_e"]["yaw"])
    neakta_banyan()
    roadside_signs()
    service_wires(drops, [("home_west", hw_info["wire"])], sp["home_e"]["xy"])


# ------------------------------------------------------------------ materials and small parts


M2 = {}


def mats():
    import weathering

    M2.clear()
    M2["render"] = weathering.mouldy_plaster("T_ep2_road_render", (0.64, 0.6, 0.51), 4101, mould=0.75, algae=0.28, spall=0.5)
    M2["dado"] = weathering.mouldy_plaster("T_ep2_road_dado", (0.3, 0.45, 0.43), 4102, mould=0.7, algae=0.3, spall=0.3, tile=1.4)
    for key, tex, kw, tile in (
        ("galv", "metal_plate", dict(tint=(0.62, 0.62, 0.6)), 1.0),
        ("terracotta", "clay_roof_tiles_02", dict(tint=(0.64, 0.34, 0.22)), 1.4),
        ("plinth", "concrete_floor_worn_001", dict(tint=(0.54, 0.52, 0.48)), 1.6),
        ("shutter", "wood_shutter", dict(colour=(0.14, 0.26, 0.22)), 1.0),
        ("trim", "weathered_planks", dict(tint=(0.68, 0.64, 0.54)), 1.0),
        ("weatherboard", "painted_plaster_wall", dict(tint=(0.66, 0.6, 0.48)), 1.5),
        ("room_boards", "weathered_planks", dict(tint=(0.48, 0.42, 0.34)), 1.2),
        ("coffin_lacquer", "rosewood_veneer1", dict(colour=(0.44, 0.08, 0.06)), 0.8),
        ("coffin_wood", "dark_wood", dict(tint=(0.56, 0.36, 0.20)), 0.75),
        ("coffin_pine", "old_planks_02", dict(tint=(0.86, 0.72, 0.5)), 0.8),
        ("coffin_white", "white_plaster_rough_01", dict(tint=(0.86, 0.84, 0.78)), 0.8),
        ("milestone_paint", "white_plaster_rough_01", dict(tint=(0.8, 0.78, 0.72)), 0.8),
        ("stake_red", "weathered_planks", dict(tint=(0.66, 0.13, 0.08)), 0.6),
        ("tape_red", "rough_linen", dict(colour=(0.46, 0.06, 0.045)), 0.3),
        ("band_yellow", "rough_linen", dict(colour=(0.66, 0.48, 0.1)), 0.4),
        ("band_white", "rough_linen", dict(colour=(0.7, 0.68, 0.6)), 0.4),
        ("joss", "hessian_230", dict(colour=(0.62, 0.46, 0.18)), 0.3),
        ("silver_paper", "metal_plate_02", dict(tint=(0.72, 0.72, 0.7)), 0.3),
        ("fan_paint", "metal_plate_02", dict(tint=(0.62, 0.6, 0.52)), 0.6),
        ("sawdust", "coast_sand_01", dict(tint=(0.78, 0.62, 0.44)), 0.5),
    ):
        M2[key] = library_material(tex, "M_ep2_road_" + key, tile=tile, **kw)
    M2["plastic_white"] = m["porcelain"]
    for key, col, rough, metal in [("tube", (0.7, 0.72, 0.7), 0.3, 0.0), ("soot", (0.05, 0.045, 0.04), 0.95, 0.0)]:
        M2[key] = plain("M_ep2_road_" + key, col, rough=rough, metal=metal)
    M2["net"] = plain("M_ep2_road_mosquito_net", (0.62, 0.62, 0.58), rough=0.9, alpha=0.32)
    M2["net"].surface_render_method = "BLENDED"
    M2["altar_bulb"] = plain("M_ep2_road_altar_bulb", (0.6, 0.22, 0.05), rough=0.35, emission=(1.0, 0.45, 0.12), strength=3.4)
    for key, file in [("milestone", "milestone_face.jpg"),
                      ("beer", "sign_drink_beer.jpg"), ("land", "sign_land_for_sale.jpg")]:
        M2[key] = image_material("M_ep2_road_real_" + key, os.path.join(REAL, file), rough=0.72)
    M2["milestone_stone"] = library_material("mossy_sandstone", "M_ep2_road_milestone_stone", tile=0.75, tint=(0.66, 0.64, 0.58))
    M2["shrine_stone"] = library_material("mossy_sandstone", "M_ep2_road_shrine_stone", tile=0.65, tint=(0.56, 0.54, 0.48))
    M2["shrine_tile"] = library_material("clay_roof_tiles_02", "M_ep2_road_shrine_tile", tile=0.85, tint=(0.54, 0.28, 0.18))
    M2["shrine_wood"] = library_material("dark_wood", "M_ep2_road_shrine_wood", tile=0.75, tint=(0.46, 0.34, 0.24))
    M2["shrine_planks"] = library_material("old_planks_02", "M_ep2_road_shrine_planks", tile=0.70, tint=(0.52, 0.40, 0.30))


def _transform_new(before, pivot_xy, target_xy, yaw):
    bpy.context.view_layer.update()
    M = (Matrix.Translation((target_xy[0], target_xy[1], 0.0))
         @ Matrix.Rotation(yaw, 4, "Z")
         @ Matrix.Translation((-pivot_xy[0], -pivot_xy[1], 0.0)))
    for o in AREA.objects:
        if o not in before and o.parent is None:
            o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()
    return M


def quad_z(name, z, lo, hi, mat, facing=1):
    (x0, y0), (x1, y1) = lo, hi
    if facing > 0:
        verts = [(x1, z, y0), (x0, z, y0), (x0, z, y1), (x1, z, y1)]
    else:
        verts = [(x0, z, y0), (x1, z, y0), (x1, z, y1), (x0, z, y1)]
    return mesh_object(name, AREA, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])


def picture(name, axis, coord, centre, y0, w, h, mat, facing=1):
    if axis == "x":
        return W.quad_x(name, coord, (centre - w / 2, y0), (centre + w / 2, y0 + h), mat, facing=facing)
    return quad_z(name, coord, (centre - w / 2, y0), (centre + w / 2, y0 + h), mat, facing=facing)


def prism(name, ring_a, ring_b, mat):
    n = len(ring_a)
    verts = list(ring_a) + list(ring_b)
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    o = mesh_object(name, AREA, verts, faces, mat)
    world_uvs(o)
    return o


def slab(name, x0, x1, z0, z1, y0, y1, mat, edge=0.0):
    o = box(name, AREA, x0, x1, z0, z1, y0, y1, mat, edge=edge)
    world_uvs(o)
    return o


def tin_slope(name, lo, hi, z0, z1, tin, timber, rafters=6, ridge_x=None):
    import taxi_roadside_details as TRD

    bm = bmesh.new()
    TRD._corrugated_sheet_bm(bm, lo[0], hi[0], z0, z1, lo[1], hi[1], waves=int((z1 - z0) / 0.076), amp=0.016, thick=0.004)
    TRD._bm_obj(name, bm, tin, AREA, world_uvs_fn=world_uvs)
    dx, dy = hi[0] - lo[0], hi[1] - lo[1]
    for k in range(rafters):
        z = z0 + 0.14 + (z1 - z0 - 0.28) * k / max(1, rafters - 1)
        tube(name + "_rafter", AREA, [(lo[0], z, lo[1] - 0.055), (hi[0], z, hi[1] - 0.055)], 0.036, timber, sides=4)
    for t in (0.15, 0.5, 0.85):
        px, py = lo[0] + dx * t, lo[1] + dy * t - 0.032
        box(name + "_purlin", AREA, px - 0.025, px + 0.025, z0, z1, py - 0.02, py + 0.02, timber, edge=0.003)
    if ridge_x is not None:
        box(name + "_ridge", AREA, ridge_x - 0.06, ridge_x + 0.06, z0, z1, hi[1] + 0.01, hi[1] + 0.035, tin, edge=0.004)


def hanging_bulb(name, x, z, y_top, drop, lit=True):
    tube(name + "_cord", AREA, [(x, z, y_top), (x, z, y_top - drop)], 0.004, W.SM["wire"], sides=5)
    lathe(name + "_shade", AREA, [(0.018, 0.06), (0.04, 0.045), (0.135, 0.006), (0.145, 0.0),
                                  (0.132, 0.002), (0.036, 0.04), (0.016, 0.055)],
          x, z, y_top - drop - 0.04, W.SM["shade"], segments=18)
    b = bpy.data.meshes.new(name + "_bulb")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.024,
                              matrix=Matrix.Translation((x, z, y_top - drop - 0.03)))
    bm.to_mesh(b)
    bm.free()
    o = bpy.data.objects.new(name + "_bulb", b)
    AREA.objects.link(o)
    o.data.materials.append(M2["altar_bulb"] if lit else W.SM["bulb"])
    return o


def wooden_bridge(name, x0, x1, zc, y0, y1, w=1.45):
    for dz in (-w * 0.4, w * 0.4):
        tube(name + "_beam", AREA, [(x0, zc + dz, y0 - 0.05), (x1, zc + dz, y1 - 0.05)], 0.045, m["teak"], sides=4)
    n = max(4, int(abs(x1 - x0) / 0.16))
    for k in range(n):
        t = (k + 0.5) / n
        px = x0 + (x1 - x0) * t
        py = y0 + (y1 - y0) * t
        box(name + "_plank", AREA, px - 0.068, px + 0.068, zc - w / 2, zc + w / 2, py - 0.032, py, m["planks"], edge=0.004)
    collider(name, AREA, min(x0, x1), max(x0, x1), zc - w / 2, zc + w / 2, min(y0, y1) - 0.08, max(y0, y1) + 0.01, "teak")


def hammock(name, a, b, sag, mat, width=0.7):
    """A cloth hammock slung between two posts."""
    (ax, az, ay), (bx, bz, by) = a, b
    n = 14
    verts = []
    for i in range(n + 1):
        t = i / n
        x, z = ax + (bx - ax) * t, az + (bz - az) * t
        y = ay + (by - ay) * t - sag * 4 * t * (1 - t)
        half = width / 2 * math.sin(math.pi * t) ** 0.6
        nxz = Vector((-(bz - az), bx - ax, 0)).normalized()
        for s in (-1, 1):
            verts.append((x + nxz.x * half * s, z + nxz.y * half * s, y + 0.06 * (1 - abs(s)) + 0.04 * math.sin(math.pi * t)))
    faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
    o = mesh_object(name, AREA, verts, faces, mat)
    mat.use_backface_culling = False
    tube(name + "_rope", AREA, [a, (ax + (bx - ax) * 0.02, az + (bz - az) * 0.02, ay - 0.02)], 0.008, m["linen"], sides=4)
    tube(name + "_rope", AREA, [b, (bx - (bx - ax) * 0.02, bz - (bz - az) * 0.02, by - 0.02)], 0.008, m["linen"], sides=4)
    return o


# ------------------------------------------------------------------ the Neak Ta's banyan and roadside signs


def neakta_banyan():
    """Hyper-detailed, realistic, bug-free rural Cambodian `អ្នកតា` (Neak Ta) Banyan Spirit Shrine
    at z=57.5 beside the ancient strangler fig:
      - Pleated woven saffron & aged-white ritual cloth sashes wrapped organically around the banyan trunk
      - Tiered mossy sandstone plinth supporting 4 carved dark-teak corner pillars with lotus brackets & railing
      - Steep-pitched overlapping clay-tiled Cambodian gable roof with exposed rafters, carved bargeboards & Naga finials
      - Sculpted natural rounded mossy spirit boulder (`neakta_stone`) draped in woven saffron ritual cloth
      - Sculpted hammered-bronze temple incense censer with ash bed & 7 red-footed sticks + embers,
        dipped beeswax votive candles with curved wicks & wax pools, real 3D marigold & white jasmine garlands,
        and a carved wooden offering dish with folded banana leaf & sacred pink lotus buds (ZERO scattered jars!).
    """
    import ep2_shop_dressers as ESD
    from shop_goods import T as T_shop, Kit

    bx, bz = SHRINE_TREE
    g = H(bx, bz)
    # 1. Organic pleated woven ritual cloth sashes wrapped around the ancient banyan trunk
    for k, (h_off, r_b, mat_b) in enumerate(((1.12, 0.89, M2["band_yellow"]), (1.36, 0.86, M2["band_white"]))):
        bm_s = bmesh.new()
        n_ang, n_z = 28, 4
        rings = []
        for iz in range(n_z + 1):
            vz = iz / n_z
            zz = g + h_off - 0.085 + vz * 0.17
            ring = []
            for ia in range(n_ang):
                a = ia * math.tau / n_ang
                pleat = 0.018 * math.sin(a * 7.0 + iz * 1.4 + k * 2.1) + 0.012 * math.cos(vz * math.pi)
                rr = r_b + pleat
                ring.append(bm_s.verts.new((bx + math.cos(a) * rr, bz + math.sin(a) * rr, zz)))
            rings.append(ring)
        for iz in range(n_z):
            for ia in range(n_ang):
                ian = (ia + 1) % n_ang
                bm_s.faces.new([rings[iz][ia], rings[iz][ian], rings[iz + 1][ian], rings[iz + 1][ia]])
        bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
        me_s = bpy.data.meshes.new(f"banyan_band_{k}")
        bm_s.to_mesh(me_s)
        bm_s.free()
        mat_b.use_backface_culling = False
        me_s.materials.append(mat_b)
        o_s = bpy.data.objects.new(f"banyan_band_{k}", me_s)
        AREA.objects.link(o_s)
        world_uvs(o_s)

    # 2. Grounded carved rural Cambodian `អ្នកតា` Spirit Shrine facing the curving road (-X)
    sx, sz = road_point(57.5, 9.5)
    syaw = road_yaw(57.5)
    gs = H(sx, sz)
    before = set(AREA.objects)
    p = gs + 1.06

    # Stepped mossy sandstone foundation plinth sunk deeply into terrain (zero floating!)
    box("neakta_plinth_0", AREA, sx - 0.56, sx + 0.56, sz - 0.54, sz + 0.54, gs - 0.35, gs + 0.14, M2["shrine_stone"], edge=0.014)
    box("neakta_plinth_1", AREA, sx - 0.46, sx + 0.46, sz - 0.44, sz + 0.44, gs + 0.14, gs + 0.28, M2["shrine_stone"], edge=0.012)
    # Four chamfered dark-teak stilt pillars with carved collar mouldings & lower tie cross-braces
    for dx, dz in ((-0.35, -0.33), (0.35, -0.33), (-0.35, 0.33), (0.35, 0.33)):
        box("neakta_post", AREA, sx + dx - 0.042, sx + dx + 0.042, sz + dz - 0.042, sz + dz + 0.042,
            gs + 0.24, p + 0.82, M2["shrine_wood"], edge=0.006)
        box("neakta_post_cap", AREA, sx + dx - 0.058, sx + dx + 0.058, sz + dz - 0.058, sz + dz + 0.058,
            gs + 0.26, gs + 0.33, M2["shrine_stone"], edge=0.006)
        # Angled carved wooden lotus eaves brackets at pillar tops
        tube("neakta_brace", AREA, [(sx + dx, sz + dz, p + 0.60), (sx + dx * 0.65, sz + dz * 0.65, p + 0.80)],
             0.020, M2["shrine_wood"], sides=6)
    # Cross-beams under floor deck & solid bevelled timber altar platform with carved edge moulding
    for dz in (-0.33, 0.33):
        box("neakta_girder", AREA, sx - 0.42, sx + 0.42, sz + dz - 0.032, sz + dz + 0.032, p - 0.12, p - 0.04, M2["shrine_wood"], edge=0.005)
        box("neakta_tie_low", AREA, sx - 0.36, sx + 0.36, sz + dz - 0.025, sz + dz + 0.025, gs + 0.56, gs + 0.62, M2["shrine_wood"], edge=0.004)
    for dx in (-0.35, 0.35):
        box("neakta_tie_low_x", AREA, sx + dx - 0.025, sx + dx + 0.025, sz - 0.34, sz + 0.34, gs + 0.56, gs + 0.62, M2["shrine_wood"], edge=0.004)
    box("neakta_deck", AREA, sx - 0.46, sx + 0.46, sz - 0.44, sz + 0.44, p - 0.045, p, M2["shrine_planks"], edge=0.006)
    # Carved back altar screen & low wooden side lattice balustrades (open front facing road!)
    box("neakta_back_wall", AREA, sx + 0.34, sx + 0.39, sz - 0.35, sz + 0.35, p, p + 0.78, M2["shrine_planks"], edge=0.005)
    for sgn in (-1, 1):
        box("neakta_side_rail", AREA, sx - 0.34, sx + 0.36, sz + sgn * 0.34 - 0.02, sz + sgn * 0.34 + 0.02,
            p + 0.24, p + 0.28, M2["shrine_wood"], edge=0.004)
        for bx_p in (-0.22, -0.06, 0.10, 0.24):
            box("neakta_baluster", AREA, sx + bx_p - 0.015, sx + bx_p + 0.015, sz + sgn * 0.34 - 0.015, sz + sgn * 0.34 + 0.015,
                p, p + 0.25, M2["shrine_wood"], edge=0.003)

    # 3. Authentic steep-pitched Cambodian clay-tiled gable roof with exposed rafters, carved bargeboards & Naga finials!
    eave_z = p + 0.78
    ridge_z = p + 1.24
    half_y = 0.58
    xa, xb = sx - 0.58, sx + 0.58
    for sgn in (-1, 1):
        # Overlapping stepped roof tile slopes
        n_rows = 5
        for ri in range(n_rows):
            t0, t1 = ri / n_rows, (ri + 1) / n_rows
            ya = sz + sgn * half_y * (1.0 - t0)
            yb = sz + sgn * half_y * (1.0 - t1)
            za = eave_z + (ridge_z - eave_z) * t0
            zb = eave_z + (ridge_z - eave_z) * t1
            mid_y, mid_z = (ya + yb) * 0.5, (za + zb) * 0.5
            ang = math.atan2(zb - za, yb - ya)
            seg_len = math.hypot(yb - ya, zb - za) + 0.03
            tile_b = box(f"neakta_tile_{sgn}_{ri}", AREA, -0.58, 0.58, -seg_len * 0.5, seg_len * 0.5, -0.018, 0.018,
                         M2["shrine_tile"], edge=0.004)
            # Bake roof-slope transform directly into mesh vertices at (sx, mid_y, mid_z) so it stays 100% locked onto the shrine!
            tile_b.data.transform(Matrix.Translation((sx, mid_y, mid_z + 0.012)) @ Matrix.Rotation(ang, 4, "X"))
            tile_b.data.update()
        # Exposed wooden rafters underneath
        for rx in (sx - 0.42, sx - 0.14, sx + 0.14, sx + 0.42):
            tube("neakta_rafter", AREA, [(rx, sz + sgn * half_y, eave_z - 0.02), (rx, sz, ridge_z - 0.02)],
                 0.020, M2["shrine_wood"], sides=4)
    # Terracotta ridge beam + carved dark-wood Khmer gable pediments & sweeping Naga roof finials (`ជហ្វា`)!
    tube("neakta_ridge", AREA, [(xa - 0.02, sz, ridge_z + 0.03), (xb + 0.02, sz, ridge_z + 0.03)],
         0.042, M2["shrine_tile"], sides=10)
    for gx, g_out in ((xa, -1), (xb, 1)):
        # Triangular carved timber pediment panel closing the gable peak
        bm_g = bmesh.new()
        v0 = bm_g.verts.new((gx, sz - 0.44, eave_z + 0.02))
        v1 = bm_g.verts.new((gx, sz + 0.44, eave_z + 0.02))
        v2 = bm_g.verts.new((gx, sz, ridge_z))
        bm_g.faces.new([v0, v1, v2] if g_out < 0 else [v1, v0, v2])
        me_g = bpy.data.meshes.new("neakta_gable")
        bm_g.to_mesh(me_g)
        bm_g.free()
        M2["shrine_wood"].use_backface_culling = False
        me_g.materials.append(M2["shrine_wood"])
        og = bpy.data.objects.new("neakta_gable", me_g)
        AREA.objects.link(og)
        world_uvs(og)
        # Carved curved Khmer gable bargeboards & upturned horn finial (`ជហ្វា`)!
        for sgn in (-1, 1):
            tube("neakta_barge", AREA,
                 [(gx, sz + sgn * (half_y + 0.06), eave_z - 0.02),
                  (gx, sz + sgn * (half_y + 0.02), eave_z + 0.04),
                  (gx, sz, ridge_z + 0.04)],
                 0.024, M2["shrine_wood"], sides=6)
        tube("neakta_chofa", AREA,
             [(gx, sz, ridge_z + 0.01), (gx + g_out * 0.02, sz, ridge_z + 0.16), (gx + g_out * 0.07, sz, ridge_z + 0.28)],
             0.024, M2["shrine_wood"], sides=6, radius_end=0.005)

    # 4. Sculpted natural mossy rounded Neak Ta spirit boulder (NOT a square box!) + pleated saffron cloth sash!
    bm_st = bmesh.new()
    bmesh.ops.create_icosphere(bm_st, subdivisions=3, radius=0.115)
    for v in bm_st.verts:
        nx, ny, nz = v.co.x / 0.115, v.co.y / 0.115, v.co.z / 0.115
        bumps = 1.0 + 0.12 * math.sin(nx * 5.2 + ny * 3.7) + 0.08 * math.cos(nz * 6.1 - nx * 2.9)
        v.co.x *= 0.88 * bumps
        v.co.y *= 1.04 * bumps
        v.co.z = (v.co.z * 1.48 + 0.135) * bumps
        if v.co.z < 0.0:
            v.co.z = 0.0
        v.co += Vector((sx + 0.10, sz, p))
    me_st = bpy.data.meshes.new("neakta_stone")
    bm_st.to_mesh(me_st)
    bm_st.free()
    me_st.materials.append(M2["shrine_stone"])
    o_st = bpy.data.objects.new("neakta_stone", me_st)
    AREA.objects.link(o_st)
    world_uvs(o_st)

    # 5. Bespoke PBR shrine offerings built with our Episode 2 hyper-detail dresser kit:
    #    - Sculpted hammered-bronze temple censer with ash bed & 7 red-footed incense sticks + glowing embers
    #    - Dipped beeswax votive candles with curved dark wicks & melted wax drip bases
    #    - Real 3D alpha-cutout marigold & white jasmine garlands draped across front eaves & stone waist!
    #    - Carved wooden offering tray with folded dark-emerald banana leaf & 2 sculpted sacred pink lotus buds!
    K_sh = Kit(dict(W.SM))
    ESD._ensure_ep2_mats(K_sh)
    # Pleated saffron cloth band wrapped around the Neak Ta spirit stone
    ESD._uv_lathe(K_sh["pbr_robe_saffron"],
                  [(0.108, p + 0.055), (0.118, p + 0.095), (0.112, p + 0.145), (0.102, p + 0.175)],
                  T_shop(sx + 0.10, sz, 0.0), segs=18, u_repeats=2.0, cap_bottom=False)
    # Hammered-bronze temple incense censer in front of spirit stone
    ESD._bronze_censer_filled(K_sh, T_shop(sx - 0.14, sz, p), s=0.72)
    # Pair of dipped beeswax votive candles in wax pools flanking the censer
    for cy_c, ch_c in ((-0.20, 0.155), (0.20, 0.135)):
        ESD._uv_lathe(K_sh["pbr_beeswax_dipped"],
                      [(0.0, p), (0.026, p), (0.022, p + 0.012), (0.012, p + 0.016), (0.0, p + 0.016)],
                      T_shop(sx - 0.16, sz + cy_c, 0.0), segs=12)
        ESD._tapered_candle(K_sh, T_shop(sx - 0.16, sz + cy_c, p + 0.010), r=0.011, h=ch_c, mat_key="pbr_beeswax_dipped")
    # Carved hardwood offering tray with folded banana leaf & 2 sculpted sacred pink lotus buds on south deck
    ESD._wooden_tray(K_sh, T_shop(sx + 0.06, sz + 0.22, p, yaw=0.12), w=0.18, d=0.16, h=0.022)
    ESD._lotus_flower_head(K_sh, T_shop(sx + 0.04, sz + 0.20, p + 0.036, yaw=0.35, tilt=(0.0, 1.18)), state="bud", scale=0.68)
    ESD._lotus_flower_head(K_sh, T_shop(sx + 0.08, sz + 0.24, p + 0.038, yaw=-0.25, tilt=(0.0, 1.24)), state="bud", scale=0.64)
    # Real 3D marigold & white jasmine garlands draped across front shrine eave & stone base!
    ESD._marigold_garland(K_sh, (sx - 0.44, sz - 0.40, p + 0.74), (sx - 0.44, sz + 0.40, p + 0.74), sag=0.11, n_seg=12)
    for gk in range(8):
        ga = gk * math.tau / 8.0
        Bm = T_shop(sx + 0.10 + math.cos(ga) * 0.118, sz + math.sin(ga) * 0.118, p + 0.045, yaw=ga) @ Matrix.Rotation(1.1, 4, "Y")
        if gk % 2 == 0:
            ESD._marigold_bloom_3d(K_sh, Bm, radius=0.024, variant=gk, with_leaf=(gk % 4 == 0))
        else:
            ESD._jasmine_cluster_3d(K_sh, Bm, radius=0.020)
    K_sh.emit(AREA, "neakta_shrine_props", Matrix.Identity(4))

    # Real rising incense smoke at the bronze censer sticks + flickering candle flames on BOTH beeswax candles!
    empty("incense_smoke_neakta", AREA, (sx - 0.14, sz, p + 0.245))
    empty("candle_flame_neakta_0", AREA, (sx - 0.16, sz - 0.20, p + 0.010 + 0.155 + 0.014))
    empty("candle_flame_neakta_1", AREA, (sx - 0.16, sz + 0.20, p + 0.010 + 0.135 + 0.014))
    empty("light_flame_neakta", AREA, (sx - 0.22, sz, p + 0.26), radius=4.6, intensity=1.25)
    collider("neakta_shrine", AREA, sx - 0.56, sx + 0.56, sz - 0.54, sz + 0.54, gs - 0.2, p + 1.25, "stone")
    _transform_new(before, (sx, sz), (sx, sz), syaw)


def roadside_signs():
    """Real Cambodian roadside artifacts along the curving road: authentic solid weathered 1990s
    concrete kilometre stone 209 (zero hollow shell!), and a Land-for-Sale board (red mine sign removed)."""
    # Solid weathered 1990s Cambodian concrete kilometre stone 209 on west curved shoulder near spawn (z 95.0)
    mx, mz = MILESTONE
    myaw = road_yaw(mz)
    before = set(AREA.objects)
    g = H(mx, mz) - 0.06
    mw, mh, md = 0.46, 0.64, 0.22
    # Stepped mossy concrete plinth foundation sunk solidly into ground
    box("milestone_plinth", AREA, mx - 0.34, mx + 0.34, mz - 0.21, mz + 0.21, g - 0.18, g + 0.10, M2["milestone_stone"], edge=0.018)
    # 100% SOLID, closed, outward-normal bevelled arched concrete monolith!
    rect_h = mh - mw / 2
    outline = []
    for k in range(15):
        a = math.pi * k / 14
        outline.append((mx + math.cos(a) * mw / 2, g + 0.10 + rect_h + math.sin(a) * mw / 2))
    outline = [(mx + mw / 2, g + 0.10)] + outline + [(mx - mw / 2, g + 0.10)]
    zf, zb = mz + md * 0.5, mz - md * 0.5
    bm_m = bmesh.new()
    n_o = len(outline)
    back_vs = [bm_m.verts.new((px, zb, py)) for px, py in outline]
    front_vs = [bm_m.verts.new((px, zf, py)) for px, py in outline]
    bm_m.faces.new(list(reversed(back_vs)))
    bm_m.faces.new(front_vs)
    for i in range(n_o):
        j = (i + 1) % n_o
        bm_m.faces.new([back_vs[i], back_vs[j], front_vs[j], front_vs[i]])
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    bmesh.ops.bevel(bm_m, geom=list(bm_m.edges), offset=0.014, segments=2, affect="EDGES", clamp_overlap=True)
    me_m = bpy.data.meshes.new("milestone_body")
    bm_m.to_mesh(me_m)
    bm_m.free()
    me_m.materials.append(M2["milestone_stone"])
    o_m = bpy.data.objects.new("milestone_body", me_m)
    AREA.objects.link(o_m)
    world_uvs(o_m)

    # Flush front & back weathered 1990s painted concrete face plates strictly hugging the solid monolith (2mm proud, ZERO gap!)
    for side_tag, y_face, flip_u in (("front", zf + 0.002, False), ("back", zb - 0.002, True)):
        f_verts = [(px, y_face, py) for px, py in outline]
        f_uvs = [
            ((1.0 - (px - (mx - mw / 2)) / mw) if flip_u else ((px - (mx - mw / 2)) / mw),
             (py - (g + 0.10)) / mh)
            for px, py in outline
        ]
        face = mesh_object(f"milestone_face_{side_tag}", AREA, f_verts, [tuple(range(len(f_verts)))], M2["milestone"])
        layer = face.data.uv_layers.new(name="UVMap")
        poly = face.data.polygons[0]
        for li, vi in zip(poly.loop_indices, poly.vertices):
            layer.data[li].uv = f_uvs[vi]
        want_y = 1.0 if side_tag == "front" else -1.0
        if poly.normal.y * want_y < 0:
            face.data.flip_normals()
    collider("milestone", AREA, mx - 0.34, mx + 0.34, mz - 0.22, mz + 0.22, g - 0.15, g + 0.12 + mh, "stone")
    _transform_new(before, (mx, mz), (mx, mz), myaw)

    # Land-for-sale board on empty lot between abandoned house & Neak Ta banyan
    lx, lz = LAND_SIGN
    lyaw = road_yaw(lz)
    before = set(AREA.objects)
    g = H(lx, lz) - 0.25
    lw, lh = 1.25, 1.25 * 1920 / 3188
    for dz in (-lw / 2 + 0.08, lw / 2 - 0.08):
        cylinder("land_sign_post", AREA, lx + 0.05, lz + dz, g, g + 1.0 + lh, 0.025, M2["galv"], verts=8)
    box("land_sign_board", AREA, lx, lx + 0.02, lz - lw / 2, lz + lw / 2, g + 0.95, g + 0.95 + lh, m["iron"])
    picture("land_sign_face", "x", lx - 0.002, lz, g + 0.95, lw, lh, M2["land"], facing=-1)
    collider("land_sign", AREA, lx - 0.05, lx + 0.1, lz - lw / 2, lz + lw / 2, g, g + 1.0 + lh, "teak")
    _transform_new(before, (lx, lz), (lx, lz), lyaw)


# ------------------------------------------------------------------ service wires off the curving poles


def service_wires(shop_drops, custom_drops, home_e_xy):
    pins = [(z, Vector(p)) for (_x, z), p in zip(POLES, POLE_PINS)]

    def pin(z):
        return min(pins, key=lambda zp: abs(zp[0] - z))[1]

    ends = list(custom_drops) + [(f"shop_{k}", tuple(ins)) for k, ins in enumerate(shop_drops)]
    for name, end in ends:
        a = pin(end[1])
        span = (Vector(end) - a).length
        W.sag_wire(f"service_wire_{name}", tuple(a), end, 0.25 + 0.03 * span, W.SM["wire"], r=0.006)
    # Abandoned house's cut line hanging from the pole into the weeds (off to north corner, clear of stairs!)
    a = tuple(pin(home_e_xy[1]))
    cx, cz = road_point(home_e_xy[1] - 3.0, 8.2)
    mid = (cx - 0.8, cz + 0.4, 2.2)
    end = (cx, cz, H(cx, cz) - 0.01)
    tube("service_wire_cut", AREA, [a, mid, end], 0.006, W.SM["wire"], sides=5)
