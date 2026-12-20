"""Episode 2 · Scene 1: the hamlet south of the bridge along the curving road.

ALL FIVE authentic Cambodian roadside shops are built through Episode 1's full detailed
shophouse architecture (`ep2_road_shops.py` + `taxi_roadside_details.py` + `shop_interiors.py`
+ `ep2_shop_dressers.py`), while this module places:
  - Lived-in colonial stilt house (west, z=91.5, upstairs shutter haunt)
  - Abandoned colonial stilt house (east, z=68.5, torn roof, dark doorway haunt)
  - Neak Ta Banyan Shrine (east, z=57.5), Land-for-Sale sign (z=63.0), Minefield warning (z=47.5),
    and Concrete Kilometre Milestone 209 (west, z=95.0)
  - Curved power-pole service drop wires and exact `haunt_*` horror anchor empties.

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
    (all five roadside shops now live in `ep2_road_shops.SHOPS`)."""
    specs = {}
    # West lived-in colonial stilt house (west side, center at -13.0)
    wx, wz = road_point(91.5, -13.0)
    wyaw = road_yaw(91.5)
    specs["home_w"] = dict(
        z=91.5, side=-1, xy=(wx, wz), yaw=wyaw,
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
    drops, shop_haunts = RS.build(AREA, W.SM, H, FILL)
    hw_info = HS.home_west(sp["home_w"]["xy"], sp["home_w"]["yaw"])
    he_info = HS.home_east(sp["home_e"]["xy"], sp["home_e"]["yaw"])
    neakta_info = neakta_banyan()
    roadside_signs()
    service_wires(drops, [("home_west", hw_info["wire"])], sp["home_e"]["xy"])
    haunts(shop_haunts, hw_info, he_info, neakta_info)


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
    for key, file in [("mines", "sign_danger_mines.jpg"), ("milestone", "milestone_face.jpg"),
                      ("beer", "sign_drink_beer.jpg"), ("land", "sign_land_for_sale.jpg")]:
        M2[key] = image_material("M_ep2_road_real_" + key, os.path.join(REAL, file), rough=0.72)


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
    """The spirit banyan on the east curved shoulder at z 57.5."""
    bx, bz = SHRINE_TREE
    g = H(bx, bz)
    for k, (h, r) in enumerate(((1.1, 0.88), (1.35, 0.85))):
        cylinder(f"banyan_band_{k}", AREA, bx, bz, g + h - 0.09, g + h + 0.09, r,
                 M2["band_yellow"] if k == 0 else M2["band_white"], verts=22)
    sx, sz = road_point(57.5, 9.5)
    gs = H(sx, sz)
    p = gs + 1.02
    for dx, dz in ((-0.28, -0.26), (0.28, -0.26), (-0.28, 0.26), (0.28, 0.26)):
        box("neakta_post", AREA, sx + dx - 0.03, sx + dx + 0.03, sz + dz - 0.03, sz + dz + 0.03, gs - 0.25, p + 0.65, m["teak"], edge=0.003)
    box("neakta_deck", AREA, sx - 0.34, sx + 0.34, sz - 0.32, sz + 0.32, p - 0.04, p, m["planks"], edge=0.004)
    box("neakta_back", AREA, sx + 0.28, sx + 0.31, sz - 0.3, sz + 0.3, p, p + 0.65, m["planks"], edge=0.003)
    for s in (-1, 1):
        box("neakta_side", AREA, sx - 0.3, sx + 0.3, sz + s * 0.29 - 0.015, sz + s * 0.29 + 0.015, p, p + 0.55, m["planks"], edge=0.002)
    tin_slope("neakta_roof", (sx - 0.42, p + 0.62), (sx + 0.42, p + 0.82), sz - 0.42, sz + 0.42, M2["galv"], m["teak"], rafters=3)
    box("neakta_stone", AREA, sx - 0.07, sx + 0.1, sz - 0.08, sz + 0.08, p, p + 0.24, m["concrete"], edge=0.03)
    cylinder("neakta_stone_cloth", AREA, sx + 0.01, sz, p + 0.07, p + 0.17, 0.095, M2["band_yellow"], verts=14)
    W.model("brass_pot_01", sx - 0.12, sz, p, 0, name="neakta_burner", height=0.09)
    for k in range(5):
        a = k * 1.25
        tube("neakta_incense", AREA, [(sx - 0.12 + 0.01 * math.cos(a), sz + 0.01 * math.sin(a), p + 0.07),
                                      (sx - 0.12 + 0.025 * math.cos(a), sz + 0.025 * math.sin(a), p + 0.24)], 0.002, m["incense"], sides=4)
    for k, dz in enumerate((-0.18, 0.18)):
        cylinder(f"neakta_candle_{k}", AREA, sx - 0.16, sz + dz, p, p + 0.14, 0.011, m["beeswax"], verts=10)
    empty("light_flame_neakta", AREA, (sx - 0.18, sz, p + 0.18), radius=4.2, intensity=1.15)
    for k, (dx, dz, yaw) in enumerate(((-0.55, -0.5, 0.3), (-0.45, 0.55, 1.4), (0.5, 0.6, 2.2))):
        W.put_scan("jar_plain", sx + dx, sz + dz, H(sx + dx, sz + dz), yaw, 0.26, f"neakta_jar_{k}")
    collider("neakta_shrine", AREA, sx - 0.42, sx + 0.42, sz - 0.42, sz + 0.42, gs - 0.1, p + 0.85, "teak")
    return {"haunt_neakta_banyan": (sx - 0.6, sz + 0.4, gs + 1.0)}


def roadside_signs():
    """Real Cambodian roadside artifacts along the curving road: minefield warning stakes,
    kilometre stone 209 (with upright unmirrored UVs!), and a Land-for-Sale board."""
    # Minefield warning on east curved shoulder (z 47.5)
    mx0, mz0 = MINES
    myaw0 = road_yaw(mz0)
    before = set(AREA.objects)
    for k in range(5):
        px, pz = mx0 + k * 0.2, mz0 - 1.2 + k * 0.72
        g = H(px, pz) - 0.15
        box(f"mine_stake_{k}", AREA, px - 0.028, px + 0.028, pz - 0.028, pz + 0.028, g, g + 1.05,
            M2["stake_red"] if k % 2 == 0 else m["teak"], edge=0.004)
        box(f"mine_stake_top_{k}", AREA, px - 0.03, px + 0.03, pz - 0.03, pz + 0.03, g + 0.82, g + 1.06, M2["stake_red"], edge=0.003)
    for k in range(4):
        p0 = (mx0 + k * 0.2, mz0 - 1.2 + k * 0.72, H(mx0 + k * 0.2, mz0 - 1.2 + k * 0.72) + 0.72)
        p1 = (mx0 + (k + 1) * 0.2, mz0 - 1.2 + (k + 1) * 0.72, H(mx0 + (k + 1) * 0.2, mz0 - 1.2 + (k + 1) * 0.72) + 0.72)
        mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2 - 0.09)
        tube(f"mine_tape_{k}", AREA, [p0, mid, p1], 0.012, M2["tape_red"], sides=4)
    g = H(mx0, mz0)
    box("mine_sign_back", AREA, mx0 - 0.015, mx0 + 0.015, mz0 - 0.19, mz0 + 0.19, g + 0.62, g + 1.04, m["iron"], edge=0.003)
    picture("mine_sign_face", "x", mx0 - 0.017, mz0, g + 0.63, 0.36, 0.40, M2["mines"], facing=-1)
    _transform_new(before, (mx0, mz0), (mx0, mz0), myaw0)

    # Kilometre milestone 209 on west curved shoulder near spawn (z 95.0) — upright unmirrored UVs!
    mx, mz = MILESTONE
    myaw = road_yaw(mz)
    before = set(AREA.objects)
    g = H(mx, mz) - 0.06
    mw, mh = 0.48, 0.62
    box("milestone_plinth", AREA, mx - 0.34, mx + 0.34, mz - 0.2, mz + 0.2, g - 0.1, g + 0.1, m["concrete"], edge=0.015)
    outline = []
    rect_h = mh - mw / 2
    for k in range(13):
        a = math.pi * k / 12
        outline.append((mx + math.cos(a) * mw / 2, g + 0.1 + rect_h + math.sin(a) * mw / 2))
    outline = [(mx + mw / 2, g + 0.1)] + outline + [(mx - mw / 2, g + 0.1)]
    zf, zb = mz + 0.11, mz - 0.11
    prism("milestone_body", [(px, zb, py) for px, py in outline], [(px, zf - 0.004, py) for px, py in outline],
          M2["milestone_paint"])
    verts = [(px, zf, py) for px, py in outline]
    # Reader faces north (-Z) in Babylon left-handed space -> reader's right is -X, so u=0 at +X and u=1 at -X?
    # Live browser inspection proved `(1 - (px - ...))` mirrored 209 -> e0S; `(px - (mx - mw/2))/mw` reads 209 cleanly!
    uvs_v = [((px - (mx - mw / 2)) / mw, (py - (g + 0.1)) / mh) for px, py in outline]
    face = mesh_object("milestone_face", AREA, verts, [tuple(range(len(verts)))], M2["milestone"])
    layer = face.data.uv_layers.new(name="UVMap")
    poly = face.data.polygons[0]
    for li, vi in zip(poly.loop_indices, poly.vertices):
        layer.data[li].uv = uvs_v[vi]
    if poly.normal.y < 0:
        face.data.flip_normals()
    collider("milestone", AREA, mx - 0.34, mx + 0.34, mz - 0.2, mz + 0.2, g - 0.1, g + 0.1 + mh, "stone")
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
    # Abandoned house's cut line hanging from the pole into the weeds
    a = tuple(pin(home_e_xy[1]))
    cx, cz = road_point(home_e_xy[1], 7.4)
    mid = (cx - 0.8, cz + 0.4, 2.2)
    end = (cx, cz, H(cx, cz) - 0.01)
    tube("service_wire_cut", AREA, [a, mid, end], 0.006, W.SM["wire"], sides=5)


# ------------------------------------------------------------------ places for the horror pass


def haunts(shop_haunts, hw_info, he_info, neakta_info):
    rx_s, rz_s = road_point(116.0, 0.0)
    rx_n, rz_n = road_point(-24.0, 0.0)
    spots = [
        ("haunt_open_coffin", shop_haunts["haunt_open_coffin"], "the Khmer coffin with its lid pushed aside"),
        ("haunt_coffin_doorway", shop_haunts["haunt_coffin_doorway"], "the Khmer coffin shop doorway"),
        ("haunt_incense_shop", shop_haunts["haunt_incense_shop"], "the incense & candle shop interior"),
        ("haunt_offering_shop", shop_haunts["haunt_offering_shop"], "the offerings shop interior"),
        ("haunt_lit_window", hw_info["haunt_lit_window"], "the lamp behind the shutters, upstairs"),
        ("haunt_dark_doorway", he_info["haunt_dark_doorway"], "the abandoned house doorway and mosquito net"),
        ("haunt_under_house", he_info["haunt_under_house"], "the dark under the abandoned house"),
        ("haunt_neakta_banyan", neakta_info["haunt_neakta_banyan"], "the Neak Ta shrine under the banyan"),
        ("haunt_minefield", (MINES[0] + 2.4, MINES[1] - 1.5, 1.0), "the stake line into the trees"),
        ("haunt_under_bridge", (0.0, (BRIDGE[0] + BRIDGE[1]) / 2, -0.4), "the stream under the bridge"),
        ("haunt_road_south", (rx_s, rz_s, 1.2), "down the curved road behind her, in the mist"),
        ("haunt_road_north", (rx_n, rz_n, 1.2), "past the fallen tamarind, around the bend"),
    ]
    for name, (x, z, y), note in spots:
        empty(name, AREA, (x, z, y), note=note)
