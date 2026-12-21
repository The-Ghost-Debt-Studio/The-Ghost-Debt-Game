"""The village road's shop interiors, dressed piece by piece (the user, Nov 25, 2026: "Inside
every single shop also even small items inside the shop should be more very detailed and
very realistic").

The driving scene's builder (taxi_roadside_details._build_detailed_shop) furnishes its shops
for a car going past: bottles are seven-sided sticks, tools are slats, the goods are plain
blocks. Here, after it has built a shop, everything small it put inside and on the veranda
is taken out (`strip`: its mesh islands, by place and size; walls, posts, doors, roofs,
signs, posters and lamps stay), the real scanned and Poly Haven props it placed are swapped
for far more detailed versions of themselves (`upgrade_props`), and each trade is furnished
again in detail (`DRESS`): shelving stocked tier by tier with labelled goods, counters,
the barber's chairs, the dentist's chair, the motorbike in for repair, the noodle cart.

Each shop's new things are one object per material (shop_goods.Kit), named
vroad_goods_<shop>_<material>, so the game can draw them only near (ActOne).
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import shop_fixtures as F
import shop_goods as G
from shop_goods import T

ZI = 0.185       # the interior floor's top (the builder's deck at 0.14, 0.09 thick)
ZV = 0.178       # the veranda planks' top
BACK = -3.2      # the back wall's inner face

# ------------------------------------------------------------------ taking out

STRIP = ("posts", "table_wood", "krama", "hol_silk", "news", "kantel", "iron", "shade", "bulb", "fluoro", "red_props",
         "blue_props", "amber_glass", "green_glass", "white_props", "mirror", "rubber", "crt", "bamboo", "win_glow",
         "noodle_glow", "foliage", "leather_barber", "linen_towel", "deck", "walls", "concrete", "wire_local")


def _islands(me):
    """Vertex index sets of a mesh's connected pieces."""
    n = len(me.vertices)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            parent[a] = b
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def _keep(lo, hi, hw, suffix):
    """Whether a piece of the builder's shop stays: structure, signs, lamps and things hung
    high, or anything not wholly inside the rooms or on the veranda."""
    ext = hi - lo
    if max(ext) >= 2.6 and (ext.z > 2.0 or lo.z < 0.15 or lo.z > 2.0):
        return True                      # walls, floors, beams, rafters
    if (lo.x > -3.22 and hi.x < -0.04 and abs(lo.y) < hw and abs(hi.y) < hw and lo.z > 1.95 and hi.z < 2.3
            and max(ext) < 0.3):
        return False                     # bottles left standing on a stripped shelf's top
    if lo.z > 2.0:
        return True                      # lamps, festoons, the ceiling's beams
    if (lo.x + hi.x) / 2 > 1.6 and max(ext) >= 1.2:
        return True                      # the veranda's railings and fascia
    if ext.z > 0.9 and ext.x < 0.12 and ext.y < 0.12:
        return True                      # posts, the downspout
    if (lo.x + hi.x) / 2 > 1.68 and ext.x < 0.08 and ext.y < 0.08:
        return True                      # the veranda railing's pickets
    if hi.x < -2.9 and ext.x < 0.12 and ext.y * ext.z > 0.4:
        return True                      # mirrors and boards flat on the back wall
    if suffix == "news" and lo.z < 1.3:
        return False                     # stray counter newspapers that float past counter edges
    if suffix == "noodle_glow":
        return False                     # the solid glowing food cases: rebuilt in glass
    if suffix == "win_glow" and abs(lo.y) < hw - 0.2 and abs(hi.y) < hw - 0.2 and hi.x > -3.2 and lo.z > 0.3 and ext.z < 1.0:
        return False                     # glowing vitrines (the side windows' panes stay)
    inside = lo.x > -3.22 and hi.x < -0.04 and abs(lo.y) < hw - 0.03 and abs(hi.y) < hw - 0.03 and lo.z > 0.15 and hi.z < 2.32
    veranda = lo.x > 0.06 and hi.x < 2.1 and abs(lo.y) < hw - 0.03 and abs(hi.y) < hw - 0.03 and lo.z > 0.15 and hi.z < 2.32
    verge = (suffix in ("iron", "rubber", "bamboo", "blue_props", "red_props") and lo.x > 1.9 and hi.x < 3.0
             and lo.z > -0.5 and hi.z < 1.3)
    return not (inside or veranda or verge)


def strip(idx, sp):
    """Takes the builder's small furnishings out of shop `idx`; returns how many pieces went."""
    import bmesh

    hw = sp["hw"]
    gone = 0
    for suffix in STRIP:
        obj = bpy.data.objects.get(f"vroad_shop_{idx}_{suffix}")
        if obj is None or obj.type != "MESH":
            continue
        me = obj.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        drop = set()
        for isl in _islands(me):
            pts = co[isl]
            lo, hi = Vector(pts.min(0)), Vector(pts.max(0))
            if not _keep(lo, hi, hw, suffix):
                drop.update(isl)
                gone += 1
        if not drop:
            continue
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in drop], context="VERTS")
        bm.to_mesh(me)
        bm.free()
        if not len(me.vertices):
            bpy.data.objects.remove(obj, do_unlink=True)
    # The props it placed inside the rooms go too (the dressing places its own).
    Minv = shop_M(idx).inverted()
    for o in list(bpy.data.objects):
        if not o.name.startswith(f"vroad_shop_{idx}_") or o.type != "MESH":
            continue
        if any(o.name.startswith(f"vroad_shop_{idx}_{s}") for s in STRIP):
            continue
        p = Minv @ o.matrix_world.translation
        if -3.22 < p.x < -0.04 and abs(p.y) < hw and 0.1 < p.z < 2.2:
            bpy.data.objects.remove(o, do_unlink=True)
            gone += 1
    return gone


_SHOP_M = {}


def shop_M(idx):
    return _SHOP_M[idx]


# ------------------------------------------------------------------ real props, in detail

_TEMPLATES = {}


def ph(name, budget):
    """A Poly Haven model as a template, decimated to `budget` (the builder used ~400)."""
    import taxi_roadside_details as TRD

    key = (name, budget)
    if key not in _TEMPLATES:
        objs = TRD._load_decimated_polyhaven(name, budget, TRD.full_gltf_group, TRD.import_glb)
        for o in objs:
            o.name = f"tpl_vgoods_{name}_{budget}"
        _TEMPLATES[key] = objs
    return _TEMPLATES[key]


def scan(file, budget):
    """A scanned prop (art-source/library/scans) as templates, each part to `budget` triangles."""
    import taxi_roadside_details as TRD

    key = (file, budget)
    if key not in _TEMPLATES:
        objs = TRD._load_decimated_scan(file, 0.999, TRD.full_gltf_group, TRD.import_glb)
        for o in objs:
            weld(o)
            tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
            if tris > budget * 1.1:
                bpy.ops.object.select_all(action="DESELECT")
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                mod = o.modifiers.new("vgoods_lod", "DECIMATE")
                mod.ratio = budget / tris
                mod.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier=mod.name)
            o.name = f"tpl_vgoods_{file[:-4]}_{budget}"
            o.hide_render = True
        _TEMPLATES[key] = objs
    return _TEMPLATES[key]


def weld(o, dist=1e-4):
    """Merges a scan's split vertices. Several scans are exported as loose triangles: decimated
    as they are, the clay stove fell into 6000 shards with daylight between them."""
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    seen, specks = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        isl, stack = [], [v]
        seen.add(v)
        while stack:
            a = stack.pop()
            isl.append(a)
            for e in a.link_edges:
                w = e.other_vert(a)
                if w not in seen:
                    seen.add(w)
                    stack.append(w)
        if len(isl) <= 12:
            specks.extend(isl)
    if specks:
        bmesh.ops.delete(bm, geom=specks, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def place(coll, tpls, Mw, name):
    out = []
    for src in tpls:
        c = src.copy()
        c.data = src.data
        coll.objects.link(c)
        c.matrix_world = Mw @ src.matrix_world
        c.hide_render = False
        c.name = name
        out.append(c)
    return out


def drop_templates():
    for objs in _TEMPLATES.values():
        for o in objs:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
    _TEMPLATES.clear()


PH_DETAIL = {"bananas": 2600, "wooden_table_02": 3200, "wooden_stool_01": 2400, "folding_wooden_stool": 2400,
             "painted_wooden_shelves": 3200, "vintage_cabinet_01": 3600, "ornate_mirror_01": 2400, "wooden_crate_01": 1600,
             "wicker_basket_01": 3600, "wooden_bucket_01": 2000, "pot_enamel_01": 1800, "jug_01": 1800, "oil_tin": 1600,
             "tea_set_01": 3000, "wooden_ladder_02": 1600}
# (The water jar scan is broken past welding, 1800 loose pieces: rain_jar models it instead.)
SCAN_DETAIL = {"rice_sack": 3500, "basket_deep": 4000, "clay_stove": 3500, "kettle": 2500,
               "cooking_pot": 2500, "broom": 2500, "jar_handles": 3500, "basket_round": 3500, "winnowing_tray": 3000}


def upgrade_props(coll):
    """The builder's scanned and Poly Haven props kept on the verandas, swapped for versions of
    themselves with several times the detail (same model, same place)."""
    n = 0
    scans = {}
    for o in list(coll.objects):
        if o.type != "MESH" or not o.name.startswith("vroad_shop_") or o.name.count("_") < 3:
            continue
        rest = o.name.split("_", 3)[-1].split(".")[0]
        if rest.startswith("ph_"):
            model = rest[3:]
            if model in PH_DETAIL:
                tpl = ph(model, PH_DETAIL[model])
                if tpl:
                    o.data = tpl[0].data
                    n += 1
        elif rest == "water_jar":
            bpy.data.objects.remove(o, do_unlink=True)
            n += 1
        elif rest in SCAN_DETAIL:
            key = (o.name.split(".")[0], tuple(round(v, 3) for row in o.matrix_world for v in row))
            scans.setdefault(key, []).append(o)
    for (name, _m), objs in scans.items():
        rest = name.split("_", 3)[-1]
        tpl = scan(f"{rest}.glb", SCAN_DETAIL[rest])
        if not tpl:
            continue
        mw = objs[0].matrix_world.copy()
        for o in objs:
            bpy.data.objects.remove(o, do_unlink=True)
        place(coll, tpl, mw, name)
        n += 1
    return n


# ------------------------------------------------------------------ fixings and common things

def wall_peg(K, x, wall_y, z, inward, length=0.07):
    """A turned wooden peg driven into a side wall (its face at wall_y, `inward` +1/-1 into the
    room), for a tyre, an inner tube, a coil to hang on."""
    G.cylm(K["shop_dark_wood"], T(0, 0, 0), (x, wall_y - inward * 0.01, z), (x, wall_y + inward * length, z), 0.009, segs=8)
    G.sphere(K["shop_dark_wood"], T(0, 0, 0), (x, wall_y + inward * length, z), 0.013, 8, 5)


JAR = [(0.0, 0.0), (0.17, 0.0), (0.24, 0.06), (0.33, 0.25), (0.36, 0.42), (0.32, 0.6), (0.2, 0.74),
       (0.13, 0.78), (0.14, 0.82), (0.155, 0.85), (0.12, 0.85), (0.11, 0.8)]


def rain_jar(K, M, s=0.8, rng=None):
    """The big glazed Martaban jar (ពាង) catching the downspout's water at the veranda's
    corner: a dark brown glaze running thin at the shoulder, raised bands, the water dark in
    it, a plank lid slid half off and a coconut-shell dipper on it. (The scanned jar it
    replaces fell apart into loose glassy shards.)"""
    G.lathe(K["shop_glaze"], [(r * s, h * s) for r, h in JAR], M, segs=36)
    for z, r in ((0.25, 0.332), (0.6, 0.322)):
        G.torus(K["shop_glaze"], M, (0, 0, z * s), (0, 0, 1), r * s, 0.006, n=40, m=5)
    G.lathe(K["glaze_tan"], [(0.2 * s, 0.735 * s), (0.135 * s, 0.775 * s), (0.142 * s, 0.82 * s), (0.157 * s, 0.85 * s),
                            (0.12 * s, 0.852 * s)], M, segs=36, cap_bottom=False)
    G.lathe(K["water_dark"], [(0.0, 0.74 * s), (0.2 * s, 0.74 * s)], M, segs=24, cap_bottom=False)
    top = 0.852 * s
    L = M @ T(0.07, -0.05, top, yaw=0.4)
    G.lathe(K["shop_table_wood"], [(0.0, 0.0), (0.2 * s, 0.0), (0.2 * s, 0.022), (0.0, 0.022)], L, segs=24)
    G.boxm(K["shop_table_wood"], L, (0.0, 0.0, 0.03), (0.04, 0.3 * s, 0.016))
    D = L @ T(0.03, 0.06, 0.022, yaw=1.2)
    G.lathe(K["coconut"], [(0.0, 0.0), (0.03, 0.002), (0.055, 0.02), (0.068, 0.05), (0.07, 0.065), (0.066, 0.065),
                          (0.062, 0.05), (0.05, 0.024), (0.0, 0.008)], D, segs=16)
    G.cylm(K["shop_bamboo"], D, (0.05, 0, 0.05), (0.32, 0, 0.07), 0.009, segs=6)


def spirit_shrine(K, M):
    """Authentic, weathered Sino-Khmer doorway spirit shrine (Chumneang Phteah / Ti Kong):
      - Carved rosewood & aged-oxblood lacquered stepped altar ledge on sculpted scroll corbels
      - Deeply framed crimson-and-gilt inner sanctuary with mitred gold molding around Khmer plaque
      - Turned tapered lacquered front columns with plinths, bronze collars & carved openwork valance
      - Curved upturned Chinese-Khmer pitched roof with individual glazed barrel tiles, curved ridge
        scrolls and a turned antique-bronze lotus finial
      - Antique cast-bronze tripod incense censer with dusty ash & burning sticks, pair of lotus-petal
        brass altar candle lamps with warm amber tungsten flames in glass chimneys, three glazed celadon
        offering teacups on a rosewood tray, and a sculpted hand of ripe Cambodian bananas + tangerine.
    """
    lac = K["shrine_lacquer"]
    roof = K["shrine_roof"]
    gold = K["shrine_gold"]
    bronze = K["bronze_aged"]
    wood = K["shop_dark_wood"]

    # 1. Wall mounting cleat + sculpted curved scroll corbel brackets underneath
    G.boxm(wood, M, (0.012, 0.0, -0.095), (0.024, 0.34, 0.16), bevel=0.003)
    for y in (-0.135, 0.135):
        G.extrude_outline(
            wood,
            M @ T(0.018, y, -0.016, tilt=(math.pi / 2, 0)),
            [(0.0, 0.0), (0.24, 0.0), (0.24, -0.022), (0.18, -0.032), (0.12, -0.072),
             (0.065, -0.128), (0.032, -0.165), (0.0, -0.165)],
            0.022,
        )
        # Subtle antique-gold bevelled highlight bead along bracket front
        G.boxm(gold, M, (0.252, y, -0.024), (0.008, 0.026, 0.014), bevel=0.002)
    G.boxm(wood, M, (0.095, 0.0, -0.105), (0.024, 0.25, 0.028), bevel=0.003)

    # 2. Multi-tiered stepped altar deck & bevelled cornice lip
    G.boxm(wood, M, (0.135, 0.0, -0.018), (0.27, 0.36, 0.018), bevel=0.004)
    G.boxm(lac, M, (0.145, 0.0, 0.002), (0.29, 0.39, 0.024), bevel=0.005)
    # Recessed gilt front molding strip + low perimeter offering lip rail
    G.boxm(gold, M, (0.291, 0.0, 0.002), (0.006, 0.394, 0.012), bevel=0.002)
    for y in (-0.192, 0.192):
        G.boxm(gold, M, (0.145, y, 0.002), (0.292, 0.006, 0.012), bevel=0.002)
    # Dark recessed offering deck inlay
    G.boxm(wood, M, (0.145, 0.0, 0.015), (0.25, 0.34, 0.005), bevel=0.001)

    # 3. Recessed sanctuary backboard, bevelled side cheeks & gilt shadow frame around Khmer tablet
    G.boxm(wood, M, (0.014, 0.0, 0.215), (0.028, 0.37, 0.40), bevel=0.004)
    G.boxm(lac, M, (0.030, 0.0, 0.210), (0.010, 0.34, 0.37), bevel=0.002)
    # Mitred antique-gold shadow frame around the recessed Khmer blessing tablet
    for y in (-0.084, 0.084):
        G.boxm(gold, M, (0.037, y, 0.235), (0.012, 0.014, 0.236), bevel=0.002)
    for z in (0.122, 0.348):
        G.boxm(gold, M, (0.037, 0.0, z), (0.012, 0.182, 0.014), bevel=0.002)
    G.wall_paper(K, M @ T(0.038, 0.0, 0.235, yaw=math.pi / 2), 0.15, 0.21, "shrine_paper")
    # Decorative recessed side cheeks with gilt vertical bars (keeping offerings visible from side!)
    for y in (-0.175, 0.175):
        G.boxm(lac, M, (0.085, y, 0.210), (0.12, 0.016, 0.37), bevel=0.003)
        G.boxm(gold, M, (0.146, y, 0.210), (0.008, 0.020, 0.36), bevel=0.002)
        G.boxm(lac, M, (0.205, y, 0.055), (0.12, 0.014, 0.075), bevel=0.003)
        G.boxm(gold, M, (0.205, y, 0.094), (0.125, 0.018, 0.009), bevel=0.002)

    # 4. Turned tapered front lacquered columns with plinths, bronze rings & lotus capitals + carved valance
    col_prof = [
        (0.015, 0.0), (0.015, 0.022), (0.011, 0.030), (0.010, 0.295),
        (0.013, 0.310), (0.015, 0.326), (0.016, 0.342), (0.0, 0.345),
    ]
    for y in (-0.168, 0.168):
        G.boxm(bronze, M, (0.262, y, 0.022), (0.036, 0.036, 0.018), bevel=0.003)
        G.lathe(lac, col_prof, M @ T(0.262, y, 0.030), segs=16)
        for rz in (0.062, 0.324):
            G.torus(gold, M, (0.262, y, rz), (0, 0, 1), 0.013, 0.0035, n=16, m=5)
        G.boxm(gold, M, (0.262, y, 0.374), (0.038, 0.038, 0.016), bevel=0.003)
    # Front lintel beam + carved scalloped gilt openwork valance hanging below the eave
    G.boxm(lac, M, (0.262, 0.0, 0.388), (0.026, 0.36, 0.026), bevel=0.004)
    G.boxm(gold, M, (0.274, 0.0, 0.388), (0.006, 0.364, 0.010), bevel=0.002)
    for k in range(7):
        vy = -0.135 + k * 0.045
        drop = 0.046 if k in (0, 6) else (0.032 if k in (1, 5) else 0.024)
        G.boxm(gold, M, (0.264, vy, 0.374 - drop * 0.5), (0.009, 0.032, drop), bevel=0.002)
        G.sphere(gold, M, (0.264, vy, 0.374 - drop), 0.007, 8, 5)

    # 5. Sculpted swooping curved Chinese-Khmer pitched tiled canopy with upturned eaves & barrel tiles!
    # Left (-y) and right (+y) gently concave eaves sweeping upward at the outer corners
    bm_roof = roof
    nx_r, ny_r = 6, 8
    for sgn in (-1, 1):
        top_grid, bot_grid = [], []
        for ix in range(nx_r + 1):
            u = ix / nx_r
            rx = -0.01 + u * 0.34
            # Slight upward flare at the very front eave tip
            front_lift = 0.016 * max(0.0, (u - 0.65) / 0.35) ** 2
            row_t, row_b = [], []
            for iy in range(ny_r + 1):
                v = iy / ny_r  # 0 at ridge -> 1 at outer eave
                ry = sgn * (v * 0.255)
                # Concave sweeping Sino-Khmer curve: drops from ridge z=0.478, flares up at outer edge
                rz = 0.478 - 0.118 * v + 0.032 * (v ** 2.6) + front_lift * (0.4 + 0.6 * v)
                row_t.append(bm_roof.verts.new(M @ Vector((rx, ry, rz + 0.012))))
                row_b.append(bm_roof.verts.new(M @ Vector((rx, ry, rz - 0.006))))
            top_grid.append(row_t)
            bot_grid.append(row_b)
        for ix in range(nx_r):
            for iy in range(ny_r):
                qt = (top_grid[ix][iy], top_grid[ix + 1][iy], top_grid[ix + 1][iy + 1], top_grid[ix][iy + 1])
                qb = (bot_grid[ix][iy], bot_grid[ix + 1][iy], bot_grid[ix + 1][iy + 1], bot_grid[ix][iy + 1])
                bm_roof.faces.new(qt if sgn > 0 else tuple(reversed(qt)))
                bm_roof.faces.new(tuple(reversed(qb)) if sgn > 0 else qb)
        # Close outer eave & front/back edges cleanly
        for ix in range(nx_r):
            qe = (top_grid[ix][ny_r], top_grid[ix + 1][ny_r], bot_grid[ix + 1][ny_r], bot_grid[ix][ny_r])
            bm_roof.faces.new(qe if sgn > 0 else tuple(reversed(qe)))
        for iy in range(ny_r):
            qf = (top_grid[nx_r][iy], bot_grid[nx_r][iy], bot_grid[nx_r][iy + 1], top_grid[nx_r][iy + 1])
            bm_roof.faces.new(qf if sgn > 0 else tuple(reversed(qf)))
            qk = (top_grid[0][iy], top_grid[0][iy + 1], bot_grid[0][iy + 1], bot_grid[0][iy])
            bm_roof.faces.new(qk if sgn > 0 else tuple(reversed(qk)))
        # Individual rounded barrel roof tiles running down each curved slope + gilt eave end-caps!
        for k in range(7):
            tx = 0.018 + k * 0.048
            pts = []
            for s in range(6):
                v = s / 5
                ty = sgn * (0.012 + v * 0.242)
                tz = 0.486 - 0.116 * v + 0.032 * (v ** 2.6) + 0.008 * (tx / 0.33) ** 2
                pts.append((tx, ty, tz))
            G.tube(roof, M, pts, 0.0085, segs=6)
            # Round gilt tile-end medallion at outer eave drip edge
            G.sphere(gold, M, pts[-1], 0.0095, 8, 5)
    # Recessed dark crimson gable pediment filling cleanly under the front roof peak
    G.extrude_outline(
        lac,
        M @ T(0.248, 0.0, 0.398, yaw=math.pi / 2, tilt=(math.pi / 2, 0)),
        [(-0.175, 0.0), (0.175, 0.0), (0.0, 0.078)],
        0.016,
    )
    # Raised ridge beam with curved upturned front dragon-tail finial & central bronze lotus jewel
    G.tube(
        gold,
        M,
        [(0.0, 0.0, 0.494), (0.16, 0.0, 0.492), (0.31, 0.0, 0.502), (0.355, 0.0, 0.526)],
        0.012,
        segs=8,
    )
    G.lathe(
        gold,
        [(0.0, 0.0), (0.018, 0.004), (0.014, 0.016), (0.020, 0.026), (0.010, 0.042), (0.0, 0.052)],
        M @ T(0.16, 0.0, 0.496),
        segs=14,
    )

    # 6. Pair of antique brass lotus-petal candle lamps with glass chimneys & soft warm amber tungsten flames
    z_deck = 0.018
    for y in (-0.125, 0.125):
        L = M @ T(0.105, y, z_deck)
        # Cast-bronze stepped saucer base -> turned stem -> lotus cup
        G.lathe(
            bronze,
            [(0.0, 0.0), (0.025, 0.0), (0.024, 0.008), (0.014, 0.014), (0.008, 0.026),
             (0.012, 0.036), (0.007, 0.052), (0.019, 0.062), (0.022, 0.070), (0.016, 0.070), (0.0, 0.062)],
            L,
            segs=16,
        )
        # Deep crimson wax pillar candle + soft warm amber teardrop flame inside clear glass hurricane chimney
        G.lathe(
            K["wax_red"],
            [(0.0, 0.062), (0.010, 0.062), (0.0095, 0.118), (0.007, 0.122), (0.0, 0.122)],
            L,
            segs=12,
        )
        G.lathe(
            K["orange_fruit"],
            [(0.0, 0.122), (0.0030, 0.125), (0.0026, 0.132), (0.0012, 0.138), (0.0, 0.140)],
            L,
            segs=10,
        )
        # Delicate clear glass wind-chimney bulb protecting the altar candle flame
        G.lathe(
            K["glass"],
            [(0.015, 0.068), (0.018, 0.105), (0.019, 0.135), (0.014, 0.162), (0.012, 0.172)],
            L,
            segs=16,
            cap_bottom=False,
        )

    # 7. Fluted antique cast-bronze tripod incense censer + dusty ash mound + 5 slender burning sticks
    C = M @ T(0.125, 0.0, z_deck)
    for k in range(3):
        a = k * math.tau / 3 + math.pi / 6
        G.tube(bronze, C, [(math.cos(a) * 0.028, math.sin(a) * 0.028, 0.0), (math.cos(a) * 0.024, math.sin(a) * 0.024, 0.016)], 0.005, segs=6)
    G.lathe(
        bronze,
        [(0.0, 0.012), (0.026, 0.014), (0.044, 0.028), (0.047, 0.046), (0.039, 0.060),
         (0.043, 0.066), (0.036, 0.066), (0.034, 0.056), (0.0, 0.054)],
        C,
        segs=20,
    )
    for sgn in (-1, 1):
        G.tube(
            bronze,
            C,
            [(0.0, sgn * 0.042, 0.040), (0.0, sgn * 0.056, 0.052), (0.0, sgn * 0.048, 0.064), (0.0, sgn * 0.038, 0.058)],
            0.0038,
            segs=6,
        )
    # Rounded pale grey incense ash bed
    G.lathe(K["ash_grey"], [(0.0, 0.058), (0.024, 0.057), (0.034, 0.054)], C, segs=16, cap_bottom=False)
    for k in range(5):
        a = k * 1.25 + 0.3
        r0 = 0.009 if k else 0.0
        r1 = 0.026 if k else 0.005
        h_s = 0.195 + (k % 3) * 0.014
        G.cylm(K["incense"], C, (math.cos(a) * r0, math.sin(a) * r0, 0.055),
               (math.cos(a) * r1, math.sin(a) * r1, h_s), 0.0017, segs=5)
        # Subtle dark-ember tip (never blooming white bokeh orbs through the noodle-cart glass!)
        G.sphere(K["wax_red"], C, (math.cos(a) * r1, math.sin(a) * r1, h_s), 0.0018, 6, 4)

    # 8. Three glazed celadon offering teacups on a slim carved rosewood tray at the front
    G.boxm(wood, M, (0.222, 0.0, z_deck + 0.004), (0.052, 0.130, 0.008), bevel=0.002)
    for ty in (-0.042, 0.0, 0.042):
        TC = M @ T(0.222, ty, z_deck + 0.008)
        G.lathe(
            K["celadon"],
            [(0.0, 0.0), (0.011, 0.0), (0.012, 0.004), (0.017, 0.016), (0.018, 0.026),
             (0.0155, 0.026), (0.014, 0.014), (0.0, 0.005)],
            TC,
            segs=14,
        )
        G.lathe(K["tea"], [(0.0, 0.020), (0.015, 0.020)], TC, segs=12, cap_bottom=False)

    # 9. Brass offering dish with a realistic sculpted hand of curved Cambodian bananas (front-right)
    BD = M @ T(0.205, 0.116, z_deck)
    G.lathe(bronze, [(0.0, 0.0), (0.030, 0.0), (0.042, 0.009), (0.044, 0.012), (0.040, 0.012), (0.0, 0.004)], BD, segs=18)
    # Shared banana stalk crown + 5 naturally curved tapered fingers with dark tips
    G.boxm(K["stalk"], BD, (-0.022, 0.0, 0.013), (0.014, 0.046, 0.012), bevel=0.004)
    for k in range(5):
        fy = -0.022 + k * 0.011
        arch = 0.022 + (2 - abs(k - 2)) * 0.0045
        pts = [
            (-0.020, fy, 0.014),
            (-0.004, fy * 1.04, 0.013 + arch * 0.72),
            (0.014, fy * 1.10, 0.014 + arch),
            (0.028, fy * 1.14, 0.016 + arch * 0.65),
        ]
        G.tube(K["banana_ripe"], BD, pts, 0.0065, segs=7)
        G.sphere(K["banana_tip"], BD, pts[-1], 0.0036, 6, 4)

    # 10. Small brass dish with a ripe tangerine & tiny green leaf (front-left)
    OD = M @ T(0.205, -0.116, z_deck)
    G.lathe(bronze, [(0.0, 0.0), (0.024, 0.0), (0.034, 0.008), (0.035, 0.010), (0.0, 0.003)], OD, segs=16)
    G.sphere(K["orange_fruit"], OD, (0.0, 0.0, 0.024), 0.022, 12, 8, scale=(1.0, 1.0, 0.86))
    G.boxm(K["herbs"], OD @ T(0.006, 0.004, 0.042, yaw=0.5, tilt=(0.2, -0.25)), (0, 0, 0), (0.018, 0.009, 0.002), bevel=0.001)


def shrine_at(sp):
    """Where the spirit shelf hangs on the front wall: beside the doorway, the side away
    from the barber's chairs, clear of the doorway's gate and the flank's poster."""
    door_w = 1.95
    return 0.05, (1.0 if sp["trade"] == "barber" else -1.0) * (door_w / 2 + 0.25), 1.86


def doorway_curtain(K, y0, y1, z_top=2.5, z_bottom=0.24, x0=-0.03):
    """A silk curtain on a rod across the doorway (between the jambs, behind the folded-back
    doors), gathered to one side and hung in soft folds (it was a flat blue slab)."""
    G.cylm(K["shop_iron"], T(0, 0, 0), (x0, -0.975, z_top + 0.03), (x0, 0.975, z_top + 0.03), 0.009, segs=8)
    bm = K["shop_hol_silk"]
    nu, nv = 28, 16
    rows = []
    for j in range(nv + 1):
        t = j / nv
        z = z_top - (z_top - z_bottom) * t
        row = []
        for i in range(nu + 1):
            u = i / nu
            y = y0 + (y1 - y0) * u
            folds = 0.028 * math.sin(u * math.pi * 11) * (0.6 + 0.4 * t)
            x = x0 + folds
            row.append(bm.verts.new((x, y, z)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(nu):
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    for i in range(0, nu + 1, 4):
        G.torus(K["shop_iron"], T(x0, y0 + (y1 - y0) * i / nu, z_top + 0.03), (0, 0, 0), (0, 1, 0), 0.016, 0.0025, n=10, m=3)


# ------------------------------------------------------------------ stocking shelves

# Real-world product carton proportions (width along shelf, depth into shelf, height, stack count)
# matching each brand label's exact aspect ratio in `T_village_shop_goods_real.webp` so every shelf
# looks crisply organized and proportionally authentic (never giant crooked squashed boxes!).
_CARTON_DIMS = {
    "toothpaste": (0.148, 0.036, 0.044, 3),
    "medicine": (0.112, 0.044, 0.070, 2),
    "razor": (0.090, 0.028, 0.056, 2),
    "soap": (0.088, 0.034, 0.058, 2),
    "washing_powder": (0.112, 0.058, 0.150, 1),
    "tea_box": (0.092, 0.062, 0.130, 1),
    "candles": (0.072, 0.042, 0.145, 1),
    "matches": (0.064, 0.038, 0.044, 2),
    "incense": (0.054, 0.034, 0.160, 1),
}


def stock_tier(K, M, y0, y1, depth, kind, rng, labels=None):
    """Fills one shelf from y0 to y1 (its front edge at local x `depth`, the plank's top at
    z 0) with one kind of goods, neatly fronted in orderly Cambodian shopkeeper rows."""
    labels = labels or []
    y = y0
    k = 0
    while y < y1:
        lab = labels[k % len(labels)] if labels else None
        if kind == "bottles":
            if rng.random() > 0.04:
                for row in (depth - 0.058, depth - 0.148):
                    G.bottle(K, M @ T(row, y + 0.036, 0, yaw=rng.uniform(-0.10, 0.10)),
                             ("sauce", "oil", "beer", "spirit")[k % 4], liquid=_LIQ.get(lab), label=lab,
                             glass="glass_amber" if lab in ("beer",) else None, fill=rng.uniform(0.80, 0.96), segs=12)
            y += 0.084
        elif kind == "small_bottles":
            for row in (depth - 0.048, depth - 0.118):
                G.bottle(K, M @ T(row, y + 0.026, 0, yaw=rng.uniform(-0.12, 0.12)), ("tonic", "medicine", "perfume")[k % 3],
                         label=lab, segs=12)
            y += 0.060
        elif kind == "tins":
            r = 0.040
            h = 0.105 if lab in ("condensed_milk", "canned_fish", "battery") else 0.125
            for row in (depth - 0.058, depth - 0.155):
                G.tin(K, M @ T(row, y + r + 0.004, 0, yaw=rng.uniform(-0.14, 0.14)), r, h, label=lab, segs=16)
                if rng.random() < 0.45:
                    G.tin(K, M @ T(row, y + r + 0.004, h + 0.001, yaw=rng.uniform(-0.14, 0.14)), r, h, label=lab, segs=16)
            y += 2 * r + 0.012
        elif kind == "jars":
            G.jar(K, M @ T(depth - 0.068, y + 0.052, 0, yaw=rng.uniform(-0.08, 0.08)), 0.05, 0.14, label=lab,
                  contents=("sweets", "candy_b", "chili", "noodles")[k % 4], segs=14)
            y += 0.114
        elif kind == "cartons":
            face = lab or "tea_box"
            w, d, h, max_s = _CARTON_DIMS.get(face, (0.095, 0.058, 0.130, 1))
            if y + w > y1 + 0.02:
                break
            back_row = depth - 0.042 - d - 0.018
            rows = (depth - 0.042, back_row) if back_row > d * 0.5 + 0.01 else (depth - 0.042,)
            for row in rows:
                stackh = 0.0
                for _s in range(max_s):
                    G.carton(K, M @ T(row, y + w / 2, stackh, yaw=math.pi / 2 + rng.normal(0, 0.015)), w, d, h, face)
                    stackh += h + 0.0005
            y += w + 0.014
        elif kind == "packets":
            face = lab or "noodles_red"
            if y + 0.15 > y1 + 0.02:
                break
            for s in range(4):
                G.packet(K, M @ T(depth - 0.092 + rng.normal(0, 0.003), y + 0.072, s * 0.031, yaw=math.pi / 2 + rng.normal(0, 0.022)),
                         0.146, 0.114, 0.030, face)
            y += 0.162
        elif kind == "bowls":
            G.bowl_stack(K, M @ T(depth - 0.10, y + 0.082, 0), 6)
            y += 0.172
        k += 1


_LIQ = {"fish_sauce": "fish_sauce", "soy_sauce": "soy", "chili": "chili", "cooking_oil": "oil", "orange": "orange",
        "beer": "beer", "rice_spirit": "water", "vinegar": "water", "soda": "water", "kerosene": "water",
        "engine_oil": "oil", "cough_syrup": "syrup", "coconut": "water", "alcohol": "water", "shampoo": "orange",
        "hair_oil": "oil", "balm": "oil", "perfume": "water", "lotion": "water"}


def stocked_shelves(K, M, rng, w, h, d, tiers, plan):
    """A shelf unit (back to local x 0) stocked from the bottom tier up by `plan`: a list of
    (kind, labels) per tier."""
    tops = F.shelf_unit(K, M, w=w, h=h, d=d, tiers=tiers)
    for z, (kind, labels) in zip(tops, plan):
        stock_tier(K, M @ T(0, 0, z + 0.001), -w / 2 + 0.05, w / 2 - 0.08, d, kind, rng, labels)
    return tops


# ------------------------------------------------------------------ the trades

def _ph_top(coll, idx, model):
    """The top (local z) and footprint centre of the builder's Poly Haven prop `model` in shop
    `idx`, if it kept one on the veranda."""
    Minv = shop_M(idx).inverted()
    for o in coll.objects:
        if o.name.startswith(f"vroad_shop_{idx}_ph_{model}"):
            pts = [Minv @ (o.matrix_world @ Vector(c)) for c in o.bound_box]
            return (max(p.z for p in pts), Vector((sum(p.x for p in pts) / 8, sum(p.y for p in pts) / 8, 0)))
    return None


def _common(K, sp, rng, calendar_at, clock_at=None, notices=()):
    """What every shop has: the calendar on its wall, a clock, its cardboard notices."""
    x, y, z, yaw = calendar_at
    G.wall_paper(K, T(x, y, z, yaw=yaw), 0.3, 0.42, "calendar")
    if clock_at:
        cx, cy, cz, cyaw, pend = clock_at
        F.wall_clock(K, T(cx, cy, cz, yaw=cyaw), r=0.13 if not pend else 0.11, pendulum=pend)
    for face, (nx, ny, nz, nyaw, w, h) in notices:
        G.wall_paper(K, T(nx, ny, nz, yaw=nyaw), w, h, face)


def add_veranda_fences(K, sp):
    """Detailed Cambodian colonial/Khmer timber balustrades flanking each shop's veranda steps
    (leaving the front step opening y ∈ [-1.08, +0.42] wide open and Shop 2's moto ramp open)."""
    trade = sp["trade"]
    if trade == "moto":
        return
    hw = sp["hw"]
    style = "colonial" if trade in ("dentist_salon", "salon", "coffin") else "turned"
    # Side return balustrades along x ∈ [0.10, 1.64] on closed veranda ends (±hw);
    # keep the -hw side open whenever a covered Side Annex connects there!
    side_len = 1.54
    side_arch = sp.get("side_arch")
    for sgn in (-1, 1):
        if side_arch and side_arch[0] * sgn > 0:
            continue
        F.veranda_balustrade(K, T(0.10, sgn * (hw - 0.06), ZV, yaw=-math.pi / 2), side_len, style=style)
    # Front balustrades along x = 1.72 flanking the veranda steps (y ∈ [-1.10, +0.44])
    left_len = hw - 1.18
    right_len = hw - 0.52
    if trade != "grocery" and left_len >= 0.45:
        F.veranda_balustrade(K, T(1.72, -hw + 0.08, ZV), left_len, style=style)
    if trade != "noodle" and right_len >= 0.45:
        F.veranda_balustrade(K, T(1.72, 0.44, ZV), right_len, style=style)


def dress_noodle(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    F.noodle_cart(K, T(1.12, 0.3, ZV))
    # The dining table on the veranda (relocated to center (1.08, -1.98), clear of folded doors):
    # condiments, chopsticks, a bowl with its grounded spoon, iced tea, and pink tissue roll
    # arranged cleanly on the back-right quadrant so the front-right corner (1.26, -1.60) is
    # completely open for the May 1998 puzzle calendar and (1.30, -1.90) for the smoking ashtray.
    top = _ph_top(coll, idx, "wooden_table_02")
    tz, c = top if top else (0.912, Vector((1.08, -1.98, 0.0)))
    # Cleanly organized authentic Cambodian noodle dining table (spread-out European tea set,
    # cartoon worm-noodle bowl, sunken white spoon strip & bluish tape-roll all replaced with
    # hero photorealistic stoneware kuy-teav bowl + real 3D Indomie/Hảo Hảo packages in patch!):
    # Back-right condiment row sits neatly inside a dark-teak caddy built in the Round-7 patch,
    # keeping the May 1998 puzzle calendar (front-right) and smoking ashtray completely clean!
    G.chopsticks(K, T(c.x - 0.26, c.y + 0.44, tz + 0.010))
    G.jar(K, T(c.x - 0.26, c.y + 0.34, tz + 0.010), 0.034, 0.09, label="chili", contents="chili")
    G.bottle(K, T(c.x - 0.26, c.y + 0.24, tz + 0.010, yaw=0.05), "sauce", label="fish_sauce", segs=12)
    G.bottle(K, T(c.x - 0.26, c.y + 0.14, tz + 0.010, yaw=-0.05), "sauce", liquid="soy", label="soy_sauce", segs=12)
    G.tumbler(K, T(c.x - 0.04, c.y + 0.15, tz), liquid="tea", ice=True)
    # Inside: stocked shelves on the back wall, crates of soda, the ice box, a spare gas bottle.
    stocked_shelves(K, T(BACK, -1.25, ZI), rng, 1.3, 1.85, 0.38, 5,
                    [("packets", ["noodles_red", "noodles_yellow"]), ("tins", ["condensed_milk", "canned_fish"]),
                     ("bottles", ["fish_sauce", "soy_sauce", "chili"]), ("jars", ["pickles", "palm_sugar", "prahok"]),
                     ("bowls", None)])
    for k in range(3):
        F.soda_crate(K, T(BACK + 0.3, 0.95 + (k % 2) * 0.02, ZI + k * 0.27, yaw=k * 0.05), label=("orange", "soda", "beer")[k])
    F.cooler(K, T(-2.2, 1.7, ZI, yaw=0.1))
    F.lpg_cylinder(K, T(-0.6, 2.2, ZI))
    for k in range(5):
        F.stool(K, T(-0.5, -2.2, ZI + k * 0.06), key="plastic_red" if k % 2 else "plastic_blue")
    F.mat_roll(K, T(-1.0, hw - 0.56, ZI, yaw=0.0))      # (it ran out through the side wall)
    _common(K, sp, rng, (-1.0, -hw + 0.06, 1.55, math.pi), (BACK + 0.06, 0.4, 2.1, 0.0, True),
            notices=[("price_list", (-0.06, 1.4, 1.35, -math.pi / 2, 0.32, 0.44))])


def cylm_roll(K, M):
    """A roll of textured off-white Cambodian table tissue paper standing upright with recessed core."""
    G.lathe(
        K["shop_linen_towel"],
        [(0.017, 0.0), (0.047, 0.0), (0.048, 0.008), (0.048, 0.088), (0.047, 0.095), (0.017, 0.095), (0.017, 0.0)],
        M,
        segs=20,
        cap_bottom=False,
    )
    G.lathe(
        K["cardboard"],
        [(0.0, 0.0), (0.0165, 0.0), (0.0165, 0.096), (0.014, 0.096), (0.014, 0.004), (0.0, 0.004)],
        M,
        segs=14,
        cap_bottom=False,
    )


def dress_tv_coffee(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    ct = 1.073                     # the stall's serving counter top (the builder's)
    # Authentic 1990s Cambodian iced-coffee serving counter layout (ZERO overhead-shelf clipping!):
    # Left open bay (y ∈ [-0.62, -0.15]): vintage dark-crimson thermos at y=-0.58 + stoneware tea tray (in patch)
    # Center (y ∈ [-0.08, +0.20]): 3 condensed milk tins + palm sugar jar
    # Right under upper shelf (y ∈ [+0.28, +0.98], all heights <= 0.26m < 0.29m clearance!): tumblers + snack case!
    TH = T(0.14, -0.58, ct, yaw=-0.35)
    G.lathe(K["toolbox_red"], [(0.0, 0.0), (0.056, 0.0), (0.060, 0.015), (0.060, 0.27), (0.046, 0.31), (0.032, 0.32), (0.0, 0.32)], TH, segs=20)
    for rz_t in (0.025, 0.265):
        G.torus(K["tinplate"], TH, (0, 0, rz_t), (0, 0, 1), 0.061, 0.0045, n=20, m=5)
    G.lathe(K["tinplate"], [(0.0, 0.32), (0.034, 0.32), (0.036, 0.385), (0.032, 0.39), (0.0, 0.39)], TH, segs=18)
    G.tube(K["cast_iron"], TH, [(0.058, 0.0, 0.24), (0.096, 0.0, 0.22), (0.096, 0.0, 0.09), (0.058, 0.0, 0.07)], 0.007, segs=8)
    for k, (dx, dy) in enumerate(((0.10, -0.08), (0.21, -0.02), (0.11, 0.06))):
        G.tin(K, T(dx, dy, ct, yaw=k), 0.038, 0.08, label="condensed_milk", open_top=(k == 0))
    G.jar(K, T(0.22, 0.16, ct), 0.045, 0.12, label="palm_sugar", contents="candy_b")
    # Cleanly nested stack of iced-coffee tumblers + 2 filled iced coffees (all <= 0.21m tall -> clear of upper shelf!)
    for k in range(4):
        G.tumbler(K, T(0.24, 0.29 + k * 0.001, ct + k * 0.030))
    G.tumbler(K, T(0.25, 0.39, ct), liquid="iced_coffee", ice=True)
    G.tumbler(K, T(0.25, 0.47, ct), liquid="iced_coffee", ice=True)
    snack_case(K, T(0.16, 0.76, ct), 0.44, 0.3, 0.25, rng, light, idx)
    # Center the counter front price list cleanly on the front plank
    G.wall_paper(K, T(0.062, 0.0, 0.62, yaw=math.pi / 2), 0.26, 0.36, "price_list")
    # The repair bench at the back: two televisions left on, showing snow; a radio, cassettes,
    # a velvet tray of watches under the lamp, the loupe and fine screwdrivers.
    bt = 0.97
    G.boxm(K["shop_table_wood"], T(BACK + 0.4, 0, bt - 0.03), (0, 0, 0), (0.78, 2.5, 0.06), bevel=0.005)
    for y in (-1.15, 1.15):
        for x in (BACK + 0.08, BACK + 0.72):
            G.boxm(K["shop_dark_wood"], T(x, y, 0), (0, 0, (bt - 0.06) / 2 + 0.09), (0.06, 0.06, bt - 0.24))
    F.crt_tv(K, T(BACK + 0.32, -0.55, bt, yaw=0.12), w=0.5)
    F.crt_tv(K, T(BACK + 0.34, 0.05, bt, yaw=-0.08), w=0.38)
    F.radio(K, T(BACK + 0.3, 0.62, bt, yaw=-0.15))
    for k in range(6):
        G.carton(K, T(BACK + 0.6, 0.98 + (k % 2) * 0.075, bt + (k // 2) * 0.016, yaw=math.pi / 2 + rng.normal(0, 0.1)),
                 0.068, 0.11, 0.016, ("cassette_a", "cassette_b")[k % 2], front_axis="z")
    G.boxm(K["velvet_red"], T(BACK + 0.62, -0.95, bt), (0, 0, 0.01), (0.22, 0.34, 0.02), bevel=0.004)
    for k in range(6):
        watch(K, T(BACK + 0.57 + (k % 2) * 0.09, -1.07 + (k // 2) * 0.11, bt + 0.02, yaw=rng.uniform(0, 6.28)))
    G.lathe(K["plastic_black"], [(0.0, 0.0), (0.016, 0.0), (0.018, 0.025), (0.014, 0.03), (0.0, 0.03)], T(BACK + 0.6, -0.55, bt), segs=14)
    for k in range(3):
        G.screwdriver(K, T(BACK + 0.66, -0.7 + k * 0.025, bt + 0.006, yaw=1.4), length=0.11, handle="plastic_black")
    desk_lamp(K, T(BACK + 0.2, -1.05, bt), light, idx)
    # The wall above: a shelf of radios and boxes, clocks being mended.
    zs = 1.45
    G.boxm(K["shop_dark_wood"], T(BACK, 0, zs), (0.12, 0, 0), (0.24, 2.4, 0.025), bevel=0.003)
    F.radio(K, T(BACK + 0.12, -0.7, zs + 0.013, yaw=0.1), w=0.36)
    F.radio(K, T(BACK + 0.12, 0.5, zs + 0.013, yaw=-0.1), w=0.3)
    for k in range(3):
        G.carton(K, T(BACK + 0.12, -0.15 + k * 0.13, zs + 0.013, yaw=math.pi / 2), 0.11, 0.18, 0.12, "watch_box")
    for k, (y, z, pend) in enumerate(((-1.6, 1.95, False), (-1.15, 2.05, True), (1.2, 1.95, False))):
        F.wall_clock(K, T(BACK + 0.06, y, z), r=0.12, pendulum=pend)
    for y, z in ((hw - 0.06, 1.8), (hw - 0.06, 1.45)):
        F.wall_clock(K, T(-1.2 + (z - 1.45) * 2, y, z, yaw=-math.pi / 2), r=0.1)
    for k in range(3):
        bz = ZI + k * 0.42
        G.boxm(K["cardboard"], T(-0.7, -1.9 + k * 0.02, bz, yaw=0.05 * k), (0, 0, 0.21), (0.5, 0.45, 0.42), bevel=0.006)
        G.wall_paper(K, T(-0.7, -1.9 + k * 0.02 - 0.228, bz + 0.24, yaw=0.05 * k), 0.16, 0.16, "beer_card" if k == 1 else "watch_box")
    _common(K, sp, rng, (-1.6, -hw + 0.06, 1.6, math.pi))


def watch(K, M):
    G.lathe(K["chrome"], [(0.0, 0.0), (0.016, 0.0), (0.018, 0.006), (0.016, 0.01), (0.0, 0.01)], M, segs=16)
    G.lathe(K["porcelain"], [(0.0, 0.0102), (0.014, 0.0102), (0.0, 0.0104)], M, segs=16, cap_bottom=False)
    for s in (-1, 1):
        G.boxm(K["leather_black"], M, (0, s * 0.04, 0.003), (0.018, 0.05, 0.003), bevel=0.001)


def desk_lamp(K, M, light, idx):
    G.lathe(K["shop_iron"], [(0.0, 0.0), (0.07, 0.0), (0.07, 0.02), (0.0, 0.025)], M, segs=16)
    G.cylm(K["shop_iron"], M, (0, 0, 0.02), (0.12, 0.05, 0.38), 0.008, segs=6)
    G.cylm(K["shop_iron"], M, (0.12, 0.05, 0.38), (0.32, 0.08, 0.3), 0.007, segs=6)
    H = M @ T(0.34, 0.08, 0.28, tilt=(0, 2.6))
    G.lathe(K["shop_enamel_green"], [(0.0, -0.02), (0.03, 0.0), (0.07, 0.07), (0.075, 0.08)], H, segs=18, cap_bottom=False)
    G.cylm(K["shop_iron"], H, (0, 0, -0.018), (0, 0, 0.03), 0.011, segs=8)
    G.sphere(K["shop_bulb"], H, (0, 0, 0.04), 0.022, 10, 6)
    light(f"vroad_desk_lamp_{idx}", M @ Vector((0.36, 0.08, 0.22)), 2.2, (1.0, 0.72, 0.42))


def snack_case(K, M, w, d, h, rng, light, idx):
    """A small glass case on the counter (front +x): sweets and snack packets under a bulb."""
    for x in (-d / 2, d / 2):
        for y in (-w / 2, w / 2):
            G.boxm(K["shop_dark_wood"], M, (x, y, h / 2), (0.018, 0.018, h))
    G.boxm(K["shop_dark_wood"], M, (0, 0, 0.008), (d, w, 0.016))
    G.boxm(K["shop_dark_wood"], M, (0, 0, h), (d + 0.02, w + 0.02, 0.016))
    for (px, py, sx, sy) in ((d / 2, 0, 0.004, w), (-d / 2, 0, 0.004, w), (0, -w / 2, d, 0.004), (0, w / 2, d, 0.004)):
        G.boxm(K["glass"], M, (px, py, h / 2), (sx, sy, h - 0.02))
    for i in range(4):
        for j in range(5):
            if rng.random() < 0.25:
                continue
            face = ("snacks", "dried_squid", "shrimp_crackers", "biscuit_box")[int(rng.integers(4))]
            G.packet(K, M @ T(-d / 2 + 0.05 + i * (d - 0.1) / 3, -w / 2 + 0.06 + j * (w - 0.12) / 4, 0.017 + rng.uniform(0, 0.01),
                              yaw=rng.normal(0, 0.3)), 0.08, 0.1, 0.02, face)
    G.cylm(K["shop_iron"], M, (0, 0, h - 0.008), (0, 0, h - 0.03), 0.01, segs=8)
    G.sphere(K["shop_bulb"], M, (0, 0, h - 0.04), 0.018, 10, 6)
    light(f"vroad_case_{idx}", M @ Vector((0, 0, h - 0.06)), 1.0, (1.0, 0.72, 0.4))


def dress_moto(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    za = 0.2                       # the oil-stained concrete apron's top
    F.motorbike(K, T(0.95, 0.45, za, yaw=0.6), paint="toolbox_red")

    # 1. Weathered Cambodian roadside glass petrol-bottle rack with front anti-tip guard rails & bracing
    P = T(1.6, -1.3, za)
    for sz in (0.50, 0.90):
        # Planked shelf deck (3 bevelled timber slats + front anti-tip guard slat!)
        for sx in (-0.095, 0.0, 0.095):
            G.boxm(K["shop_table_wood"], P, (sx, 0.0, sz), (0.092, 1.12, 0.028), bevel=0.004)
        # Front & rear anti-tip guard rails keeping glass litre bottles securely nested
        G.boxm(K["shop_dark_wood"], P, (0.148, 0.0, sz + 0.068), (0.014, 1.10, 0.026), bevel=0.003)
        G.boxm(K["shop_dark_wood"], P, (-0.148, 0.0, sz + 0.068), (0.014, 1.10, 0.026), bevel=0.003)
    for y in (-0.52, 0.52):
        for x in (-0.135, 0.135):
            G.boxm(K["shop_dark_wood"], P, (x, y, 0.495), (0.038, 0.038, 0.99), bevel=0.004)
        # Side diagonal stiffening brace & lower stretcher
        G.boxm(K["shop_dark_wood"], P, (0.0, y, 0.18), (0.27, 0.028, 0.036), bevel=0.003)
        G.cylm(K["shop_dark_wood"], P, (-0.12, y, 0.20), (0.12, y, 0.50), 0.014, segs=4)
    G.boxm(K["shop_dark_wood"], P, (-0.135, 0.0, 0.18), (0.028, 1.04, 0.036), bevel=0.003)
    for tier, z in enumerate((0.516, 0.916)):
        for k in range(7):
            if tier == 1 and k in (2, 5):
                continue
            G.bottle(K, T(1.6 + (0.055 if k % 2 else -0.055), -1.74 + k * 0.145, za + z, yaw=rng.uniform(0, 6)), "petrol", segs=12,
                     fill=rng.uniform(0.62, 0.94))
    # Spun-tin petrol funnel resting stably mouth-down in the open k=5 slot with rolled rim & finger loop!
    FM = T(1.60, -1.03, za + 0.916)
    G.lathe(
        K["tinplate"],
        [(0.054, 0.0), (0.062, 0.0), (0.062, 0.012), (0.056, 0.014), (0.010, 0.11), (0.010, 0.172), (0.0, 0.172)],
        FM,
        segs=20,
        cap_bottom=False,
    )
    G.torus(K["tinplate"], FM, (0.062, 0.0, 0.024), (0, 1, 0), 0.014, 0.0028, n=12, m=4)

    # 2. Moulded ridged 10L plastic fuel jerry can, stacked tyres, 200L oil drums + hand-crank pump & drain pan
    jerry_can(K, T(0.96, -2.18, za, yaw=0.22))
    for k in range(4):
        F.tyre(K, T(1.05, 1.66, za + k * 0.076, yaw=k * 0.9))
    F.drum(K, T(0.45, -2.35, za), paint="machinery_blue")
    barrel_pump(K, T(0.45 + 0.16, -2.35, za + 0.876, yaw=0.6))
    F.drum(K, T(0.45, 2.35, za), paint="toolbox_red")
    oil_drain_pan(K, T(0.40, -1.50, za, yaw=0.3))

    # 3. Heavy mortised oil-stained planked mechanic's workbench along back wall (with drawer & stocked lower shelf!)
    bt = 0.88
    W = T(BACK + 0.38, 0.0, 0.0)
    # 5 individual bevelled hardwood top planks + rear tool backsplash lip
    for pk in range(5):
        px = -0.30 + pk * 0.15
        G.boxm(K["shop_table_wood"], W, (px, 0.0, bt - 0.028), (0.145, 2.62, 0.056), bevel=0.005)
    G.boxm(K["shop_dark_wood"], W, (-0.365, 0.0, bt + 0.036), (0.024, 2.62, 0.088), bevel=0.004)
    # Sturdy timber legs, perimeter top aprons, lower storage shelf slats & steel corner gussets
    for y in (-1.22, 1.22):
        for x in (-0.32, 0.32):
            G.boxm(K["shop_dark_wood"], T(BACK + 0.38, y, ZI), (x, 0.0, (bt - 0.056 - ZI) * 0.5), (0.076, 0.076, bt - 0.056 - ZI), bevel=0.005)
            G.boxm(K["steel_dark"], T(BACK + 0.38, y, ZI), (x, 0.0, bt - 0.095 - ZI), (0.082, 0.082, 0.055), bevel=0.003)
        G.boxm(K["shop_dark_wood"], W, (0.0, y, bt - 0.10), (0.64, 0.038, 0.09), bevel=0.004)
        G.boxm(K["shop_dark_wood"], W, (0.0, y, 0.35), (0.64, 0.038, 0.048), bevel=0.003)
    G.boxm(K["shop_dark_wood"], W, (0.32, 0.0, bt - 0.10), (0.038, 2.44, 0.09), bevel=0.004)
    G.boxm(K["shop_dark_wood"], W, (-0.32, 0.0, bt - 0.10), (0.038, 2.44, 0.09), bevel=0.004)
    for sk in range(4):
        sx = -0.24 + sk * 0.16
        G.boxm(K["shop_table_wood"], W, (sx, 0.0, 0.365), (0.15, 2.44, 0.028), bevel=0.004)
    # Framed under-bench tool drawer with antique brass cup-pull handle
    G.boxm(K["shop_dark_wood"], W, (0.335, -0.35, bt - 0.13), (0.032, 0.62, 0.13), bevel=0.005)
    G.boxm(K["brass"], W, (0.358, -0.35, bt - 0.125), (0.022, 0.09, 0.032), bevel=0.006)
    # Stocked lower shelf: spare parts cartons, engine oil tins, spare coiled inner tube & heavy cast hub
    for k, (ly, lab) in enumerate(((-0.92, "spark_plug"), (-0.70, "spark_plug"), (0.86, "spark_plug"))):
        G.boxm(K["cardboard"], T(BACK + 0.38, ly, 0.379, yaw=0.08 * (k - 1)), (0, 0, 0.095), (0.24, 0.18, 0.19), bevel=0.006)
        G.wall_paper(K, T(BACK + 0.502, ly, 0.47, yaw=math.pi / 2), 0.10, 0.12, lab)
    for k in range(3):
        G.tin(K, T(BACK + 0.42, 0.18 + k * 0.13, 0.379, yaw=0.4 * k), 0.052, 0.19, label="engine_oil")
    G.torus(K["inner_tube"], T(BACK + 0.38, -0.22, 0.398), (0, 0, 0), (0, 0, 1), 0.16, 0.019, n=22, m=6)

    # 4. Rich, detailed workbench top props: heavy swivel vice, cantilever toolbox, 100cc Honda Cub engine
    #    on wooden cradle, ribbed spark plugs in a parts tray, grease & engine oil tins, roller chain & oily rag!
    vice(K, T(BACK + 0.66, -1.04, bt))
    toolbox(K, T(BACK + 0.36, -0.52, bt, yaw=0.08))
    moto_engine_assembly(K, T(BACK + 0.42, 0.06, bt, yaw=-0.12))
    # Stamped stainless parts tray holding ribbed porcelain spark plugs & hex nuts
    PT = T(BACK + 0.56, 0.50, bt, yaw=0.14)
    G.boxm(K["tinplate"], PT, (0, 0, 0.010), (0.18, 0.13, 0.020), bevel=0.005)
    G.boxm(K["steel_dark"], PT, (0, 0, 0.019), (0.16, 0.11, 0.004))
    for k in range(4):
        sparkplug(K, PT @ T(-0.045 + (k % 2) * 0.06, -0.028 + (k // 2) * 0.052, 0.029, yaw=0.25 * k, tilt=(math.pi / 2, 0)))
    for k in range(5):
        G.lathe(K["brass"], [(0.004, 0.0), (0.009, 0.0), (0.009, 0.007), (0.004, 0.007)],
                PT @ T(0.052, -0.036 + k * 0.018, 0.021), segs=6, cap_bottom=False)
    # Open grease tin + wooden spatula + row of 3 engine oil tins + coiled drive chain + oily shop rag
    G.tin(K, T(BACK + 0.24, 0.52, bt), 0.052, 0.105, label="grease", open_top=True)
    G.boxm(K["shop_table_wood"], T(BACK + 0.24, 0.52, bt + 0.09, tilt=(0.25, 0.35)), (0, 0, 0.03), (0.018, 0.006, 0.12), bevel=0.002)
    for k in range(3):
        G.tin(K, T(BACK + 0.20, 0.78 + k * 0.14, bt, yaw=0.3 * k), 0.055, 0.20, label="engine_oil")
    chain_coil(K, T(BACK + 0.54, 0.94, bt))
    # Crumpled folded oily mechanic's cloth beside the engine block
    G.boxm(K["oily_rag"], T(BACK + 0.62, 0.28, bt, yaw=0.3), (0, 0, 0.010), (0.20, 0.16, 0.018), bevel=0.008)
    G.boxm(K["oily_rag"], T(BACK + 0.60, 0.30, bt + 0.016, yaw=0.55), (0, 0, 0.007), (0.14, 0.12, 0.014), bevel=0.006)

    # 5. Framed back-wall mechanic's tool pegboard with slotted screwdriver rack, spanners, pliers, hammer & hacksaw!
    wx = -3.165
    G.boxm(K["shop_dark_wood"], T(wx - 0.008, 0.0, 1.84), (0, 0, 0), (0.020, 1.66, 0.78), bevel=0.004)
    for bz in (1.45, 2.23):
        G.boxm(K["shop_table_wood"], T(wx + 0.004, 0.0, bz), (0, 0, 0), (0.028, 1.70, 0.036), bevel=0.004)
    for by in (-0.835, 0.835):
        G.boxm(K["shop_table_wood"], T(wx + 0.004, by, 1.84), (0, 0, 0), (0.028, 0.036, 0.78), bevel=0.004)
    # Horizontal slotted wooden screwdriver bar
    G.boxm(K["shop_table_wood"], T(wx + 0.024, 0.21, 1.94), (0, 0, 0), (0.044, 0.30, 0.022), bevel=0.003)
    for k in range(8):
        sy = -0.72 + k * 0.088
        G.cylm(K["brass"], T(wx, sy, 2.04), (0, 0, 0), (0.032, 0, 0.004), 0.0024, segs=6)
        G.spanner(K, T(wx + 0.014, sy, 2.02 - (0.065 + k * 0.010), tilt=(0, math.pi / 2)), length=0.125 + k * 0.022)
    for k in range(4):
        G.screwdriver(K, T(wx + 0.026, 0.11 + k * 0.065, 2.036, tilt=(0, math.pi / 2)),
                      handle=("jerry_yellow", "toolbox_red", "machinery_blue", "jerry_yellow")[k])
    G.cylm(K["brass"], T(wx, 0.45, 2.02), (0, 0, 0), (0.034, 0, 0.004), 0.0024, segs=6)
    G.pliers(K, T(wx + 0.014, 0.45, 1.99, tilt=(0, math.pi / 2)))
    G.cylm(K["brass"], T(wx, 0.62, 2.03), (0, 0, 0), (0.038, 0, 0.004), 0.0024, segs=6)
    G.hammer(K, T(wx + 0.016, 0.62, 2.06, tilt=(0, -math.pi / 2)))
    # Hanging mechanic's hacksaw along the lower right of the tool board
    hacksaw(K, T(wx + 0.018, 0.32, 1.62))

    # 6. Side-wall inner tubes (with brass Schrader valve stems!), mounted spare tyres, belt-driven compressor & rag bucket!
    for k in range(3):
        tx = -1.0 - k * 0.45
        G.torus(K["inner_tube"], T(tx, -hw + 0.075, 1.60, tilt=(math.pi / 2, 0)), (0, 0, 0), (0, 0, 1), 0.20, 0.021, n=26, m=8)
        # Brass Schrader valve stem & black dust cap protruding inward from bottom of inner tube
        G.cylm(K["brass"], T(tx, -hw + 0.075, 1.425), (0, 0, 0), (0, 0, 0.038), 0.0045, segs=8)
        G.cylm(K["rubber"], T(tx, -hw + 0.075, 1.460), (0, 0, 0), (0, 0, 0.012), 0.0055, segs=8)
        G.boxm(K["steel_dark"], T(tx, -hw + 0.052, 1.77), (0, 0, 0), (0.055, 0.008, 0.055), bevel=0.002)
        wall_peg(K, tx, -hw + 0.052, 1.77, +1, length=0.085)
    for k in range(2):
        tx = -2.3 + k * 0.52
        F.tyre(K, T(tx, hw - 0.058, 1.32, tilt=(math.pi / 2, 0)))
        G.boxm(K["steel_dark"], T(tx, hw - 0.052, 1.525), (0, 0, 0), (0.065, 0.008, 0.065), bevel=0.002)
        wall_peg(K, tx, hw - 0.052, 1.525, -1, length=0.12)
    compressor(K, T(-1.22, -1.92, ZI, yaw=0.30))
    # (Bugged clipping rag_bucket removed — replaced in Round-7 patch with real wooden crate,
    # oil cans, and Blender cloth-simulated oily mechanic's cloth!)
    # Wall calendar on the opposite clear wall (+hw, x = -0.45) completely clear of inner tubes & tyres
    _common(K, sp, rng, (-0.45, hw - 0.06, 1.65, 0.0), (BACK + 0.06, 1.32, 2.15, 0.0, False))


def jerry_can(K, M):
    """Realistic moulded 10L plastic fuel jerry can with X-stiffening ribs, integrated recessed top
    carry handle, angled threaded pour neck with red screw cap & rear vent cap."""
    can = K["jerry_yellow"]
    G.boxm(can, M, (0.0, 0.0, 0.165), (0.175, 0.285, 0.33), bevel=0.022, segs=3)
    # Recessed embossed X-stiffening ribs on both wide faces
    for sx in (-0.088, 0.088):
        for ang in (0.68, -0.68):
            G.boxm(can, M @ T(sx, 0.0, 0.165, tilt=(ang, 0.0)), (0, 0, 0), (0.008, 0.22, 0.022), bevel=0.003)
    # Integrated molded top carry handle arching across rear half of top face
    G.tube(can, M, [(0.0, -0.095, 0.32), (0.0, -0.085, 0.388), (0.0, 0.035, 0.388), (0.0, 0.055, 0.32)], 0.017, segs=10)
    # Angled front pour neck & knurled red screw cap + small rear breather cap
    N = M @ T(0.0, 0.105, 0.322, tilt=(-0.22, 0.0))
    G.lathe(can, [(0.022, 0.0), (0.026, 0.0), (0.024, 0.042), (0.020, 0.042)], N, segs=14, cap_bottom=False)
    G.lathe(K["toolbox_red"], [(0.0, 0.038), (0.028, 0.038), (0.028, 0.062), (0.024, 0.066), (0.0, 0.066)], N, segs=16)
    G.lathe(K["toolbox_red"], [(0.0, 0.328), (0.012, 0.328), (0.012, 0.344), (0.0, 0.346)], M @ T(0.0, -0.118, 0.0), segs=10)


def barrel_pump(K, M):
    """Cast-iron rotary hand-crank oil drum pump threaded cleanly into a 200L drum bung."""
    G.lathe(K["steel_dark"], [(0.0, 0.0), (0.034, 0.0), (0.034, 0.024), (0.022, 0.032), (0.022, 0.30), (0.0, 0.30)], M, segs=14)
    # Rotary cast-iron pump housing drum
    G.lathe(
        K["cast_iron"],
        [(0.0, -0.038), (0.072, -0.038), (0.078, -0.026), (0.078, 0.026), (0.072, 0.038), (0.0, 0.038)],
        M @ T(0.0, 0.0, 0.34, tilt=(0, math.pi / 2)),
        segs=18,
    )
    # Curved gooseneck steel discharge spout
    G.tube(K["steel"], M, [(0.0, 0.04, 0.34), (0.0, 0.12, 0.42), (0.0, 0.24, 0.41), (0.0, 0.28, 0.32)], 0.012, segs=8)
    # Hand crank arm + turned wooden spinning grip
    G.cylm(K["chrome"], M, (0.038, 0.0, 0.34), (0.068, 0.0, 0.34), 0.009, segs=8)
    G.cylm(K["steel_dark"], M, (0.068, 0.0, 0.34), (0.068, -0.135, 0.28), 0.008, segs=8)
    G.cylm(K["shop_table_wood"], M, (0.068, -0.135, 0.28), (0.145, -0.135, 0.28), 0.013, segs=10)


def oil_drain_pan(K, M):
    """Stamped-steel ribbed mechanic's oil drain pan with pour lip, side handles, glossy used
    oil pool, and a spin-on cylindrical oil filter draining cleanly on its rim."""
    G.lathe(
        K["steel_dark"],
        [(0.0, 0.0), (0.185, 0.0), (0.215, 0.056), (0.232, 0.062), (0.228, 0.068), (0.206, 0.060), (0.178, 0.008), (0.0, 0.008)],
        M,
        segs=28,
    )
    G.lathe(K["oil"], [(0.0, 0.026), (0.190, 0.026), (0.0, 0.028)], M, segs=24, cap_bottom=False)
    for sgn in (-1, 1):
        G.tube(K["steel_dark"], M, [(0.0, sgn * 0.215, 0.054), (0.0, sgn * 0.252, 0.058), (0.0, sgn * 0.225, 0.064)], 0.007, segs=6)
    # Draining black/blue oil filter tilted cleanly on the pan edge
    G.lathe(
        K["machinery_blue"],
        [(0.0, 0.0), (0.034, 0.0), (0.036, 0.006), (0.036, 0.072), (0.032, 0.078), (0.0, 0.078)],
        M @ T(0.11, -0.06, 0.026, yaw=0.5, tilt=(0.32, 0.0)),
        segs=16,
    )


def rag_bucket(K, M):
    """Corrugated galvanized steel mechanic's bucket with rolled rim, arched steel wire bail
    handle & realistic draped oil-stained shop rags (never a boxy white slab!)."""
    G.lathe(
        K["tinplate"],
        [(0.0, 0.0), (0.118, 0.0), (0.125, 0.06), (0.130, 0.07), (0.128, 0.08),
         (0.138, 0.18), (0.143, 0.19), (0.141, 0.20), (0.152, 0.295), (0.158, 0.302),
         (0.152, 0.308), (0.146, 0.295), (0.115, 0.008), (0.0, 0.008)],
        M,
        segs=24,
    )
    # Ear lugs & drooping galvanized steel wire bail handle resting cleanly against bucket side
    for sgn in (-1, 1):
        G.boxm(K["steel_dark"], M, (0.0, sgn * 0.156, 0.286), (0.020, 0.010, 0.032), bevel=0.002)
    G.tube(
        K["steel"],
        M,
        [(0.0, -0.158, 0.292), (0.08, -0.148, 0.205), (0.165, 0.0, 0.165), (0.08, 0.148, 0.205), (0.0, 0.158, 0.292)],
        0.004,
        segs=6,
    )
    # Softly draped oil-stained shop cloth hung over one side of the bucket rim
    G.boxm(K["oily_rag"], M @ T(-0.08, 0.02, 0.285, yaw=0.25, tilt=(0.15, -0.22)), (0, 0, 0), (0.14, 0.16, 0.028), bevel=0.012, segs=3)
    G.boxm(K["oily_rag"], M @ T(-0.152, 0.04, 0.215, yaw=0.25, tilt=(0.0, 0.08)), (0, 0, 0), (0.024, 0.14, 0.15), bevel=0.010, segs=3)


def moto_engine_assembly(K, M):
    """Detailed disassembled 100cc Honda Cub horizontal motorcycle engine resting on a wooden
    mechanic's cradle & oily cloth on the workbench: split aluminum crankcase, 8-fin cast-iron
    cylinder barrel, finned cylinder head with brass valve caps & spark plug, brass carburetor
    with intake boot, side clutch cover & kick-start spline."""
    # Wooden cradle blocks & oil-stained rag under engine
    G.boxm(K["oily_rag"], M, (0.0, 0.0, 0.005), (0.44, 0.34, 0.010), bevel=0.004)
    for cx in (-0.11, 0.07):
        G.boxm(K["shop_dark_wood"], M, (cx, 0.0, 0.025), (0.042, 0.22, 0.036), bevel=0.004)
    # Split cast-aluminum crankcase body + bolt flange bosses + side clutch cover
    E = M @ T(0.0, 0.0, 0.042)
    G.boxm(K["aluminum_cast"], E, (-0.05, 0.0, 0.095), (0.24, 0.17, 0.175), bevel=0.032, segs=3)
    G.lathe(
        K["aluminum_cast"],
        [(0.0, 0.0), (0.076, 0.0), (0.078, 0.014), (0.072, 0.032), (0.042, 0.038), (0.0, 0.038)],
        E @ T(-0.07, 0.082, 0.092, tilt=(-math.pi / 2, 0)),
        segs=20,
    )
    G.lathe(
        K["aluminum_cast"],
        [(0.0, 0.0), (0.068, 0.0), (0.070, 0.026), (0.055, 0.034), (0.0, 0.034)],
        E @ T(-0.06, -0.082, 0.092, tilt=(math.pi / 2, 0)),
        segs=18,
    )
    # Brass oil filler dipstick cap + splined steel kick-starter shaft
    G.lathe(K["brass"], [(0.0, 0.0), (0.014, 0.0), (0.016, 0.018), (0.0, 0.020)], E @ T(-0.11, 0.055, 0.182), segs=12)
    G.cylm(K["steel"], E, (-0.11, 0.085, 0.088), (-0.11, 0.145, 0.088), 0.009, segs=10)
    # Horizontal cast-iron cylinder barrel with 8 crisp individual cooling fins!
    CF = E @ T(0.065, 0.0, 0.105, tilt=(0, math.pi / 2 - 0.12))
    G.lathe(K["cast_iron"], [(0.0, 0.0), (0.054, 0.0), (0.054, 0.115), (0.0, 0.115)], CF, segs=18)
    for fk in range(8):
        G.boxm(K["cast_iron"], CF, (0.0, 0.0, 0.010 + fk * 0.0135), (0.132, 0.138, 0.0045), bevel=0.001)
    # Finned cast-aluminum cylinder head + twin round brass tappet caps + installed spark plug!
    G.boxm(K["aluminum_cast"], CF, (0.0, 0.0, 0.148), (0.144, 0.148, 0.064), bevel=0.012, segs=2)
    for fk in range(3):
        G.boxm(K["aluminum_cast"], CF, (0.0, 0.0, 0.125 + fk * 0.018), (0.156, 0.160, 0.005), bevel=0.001)
    for sz in (-0.072, 0.072):
        G.lathe(K["brass"], [(0.0, 0.0), (0.022, 0.0), (0.022, 0.012), (0.014, 0.014), (0.0, 0.016)],
                CF @ T(sz, 0.0, 0.148, tilt=(0, math.pi / 2 if sz > 0 else -math.pi / 2)), segs=6)
    sparkplug(K, E @ T(0.195, 0.068, 0.115, yaw=0.4, tilt=(0.55, 0.0)))
    # Curved intake manifold & detailed brass/cast-aluminum carburetor + black air-filter boot
    G.tube(K["aluminum_cast"], E, [(0.165, 0.0, 0.175), (0.145, 0.0, 0.228), (0.082, 0.0, 0.242)], 0.016, segs=10)
    G.lathe(K["brass"], [(0.0, 0.0), (0.026, 0.0), (0.028, 0.042), (0.020, 0.056), (0.020, 0.088), (0.0, 0.090)],
            E @ T(0.055, 0.0, 0.195), segs=14)
    G.lathe(K["rubber"], [(0.0, 0.0), (0.026, 0.0), (0.032, 0.035), (0.032, 0.075), (0.0, 0.078)],
            E @ T(0.035, 0.0, 0.242, tilt=(0, -math.pi / 2)), segs=14)


def hacksaw(K, M):
    """Mechanic's tubular steel bow hacksaw hanging flush on the tool board (in local y-z plane)."""
    G.tube(K["machinery_blue"], M, [(0, -0.20, 0.0), (0, -0.20, 0.115), (0, 0.19, 0.115), (0, 0.19, 0.0)], 0.0085, segs=8)
    # Turned wooden pistol grip handle on right end
    G.cylm(K["shop_table_wood"], M, (0.0, 0.20, 0.055), (0.0, 0.295, 0.025), 0.015, 0.013, segs=10)
    # Thin serrated steel blade & brass tension wing-nut
    G.boxm(K["steel"], M, (0.0, -0.005, 0.006), (0.0025, 0.37, 0.014))
    G.boxm(K["brass"], M, (0.0, -0.215, 0.006), (0.006, 0.022, 0.018), bevel=0.002)


def vice(K, M):
    """Heavy cast-iron swivel mechanic's bench vice with bolted base, hardened steel jaw plates,
    rear anvil pad, threaded lead screw & sliding chrome T-bar tommy handle."""
    vmat = K["machinery_blue"]
    # Circular cast swivel base plate with 3 bolt lugs
    G.lathe(vmat, [(0.0, 0.0), (0.095, 0.0), (0.095, 0.018), (0.072, 0.026), (0.0, 0.026)], M, segs=20)
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        G.lathe(K["steel_dark"], [(0.0, 0.016), (0.009, 0.016), (0.009, 0.028), (0.0, 0.028)],
                M @ T(math.cos(a) * 0.080, math.sin(a) * 0.080, 0.0), segs=6)
    # Main sculpted body, rear hammering anvil pad & fixed jaw
    G.boxm(vmat, M, (-0.015, 0.0, 0.068), (0.15, 0.11, 0.085), bevel=0.012, segs=2)
    G.boxm(K["steel"], M, (-0.068, 0.0, 0.114), (0.052, 0.072, 0.014), bevel=0.003)
    G.boxm(vmat, M, (-0.022, 0.0, 0.138), (0.056, 0.175, 0.078), bevel=0.010, segs=2)
    # Slide beam + moveable front jaw + hardened cross-hatched steel jaw plates
    G.boxm(K["steel_dark"], M, (0.045, 0.0, 0.068), (0.12, 0.052, 0.054), bevel=0.005)
    G.boxm(vmat, M, (0.068, 0.0, 0.138), (0.054, 0.175, 0.078), bevel=0.010, segs=2)
    G.boxm(K["steel_dark"], M, (0.010, 0.0, 0.156), (0.014, 0.172, 0.036), bevel=0.002)
    G.boxm(K["steel_dark"], M, (0.036, 0.0, 0.156), (0.014, 0.172, 0.036), bevel=0.002)
    # Lead screw spindle hub + chrome T-bar tommy handle with turned ball end-caps
    G.lathe(K["steel"], [(0.0, 0.0), (0.018, 0.0), (0.018, 0.048), (0.015, 0.052), (0.0, 0.052)],
            M @ T(0.095, 0.0, 0.088, tilt=(0, math.pi / 2)), segs=12)
    G.cylm(K["chrome"], M, (0.132, -0.095, 0.088), (0.132, 0.095, 0.088), 0.0065, segs=8)
    for sy in (-0.095, 0.095):
        G.sphere(K["chrome"], M, (0.132, sy, 0.088), 0.0105, 8, 6)


def toolbox(K, M):
    """Weathered dark-red steel cantilever mechanic's toolbox with rolled corner seams, twin
    opened upper cantilever trays on pivoted steel link bars, brass latches, tubular steel
    handle & spanners + sockets arranged neatly inside."""
    red = K["toolbox_red"]
    # Lower steel chest with recessed open interior cavity & rolled rim bead
    G.boxm(red, M, (0.0, 0.0, 0.012), (0.22, 0.48, 0.024), bevel=0.004)
    for sx in (-0.104, 0.104):
        G.boxm(red, M, (sx, 0.0, 0.082), (0.012, 0.48, 0.14), bevel=0.003)
    for sy in (-0.234, 0.234):
        G.boxm(red, M, (0.0, sy, 0.082), (0.22, 0.012, 0.14), bevel=0.003)
    # Brass front clasp latches
    for ly in (-0.14, 0.14):
        G.boxm(K["brass"], M, (0.112, ly, 0.115), (0.008, 0.032, 0.044), bevel=0.002)
    # Twin opened upper cantilever trays swung cleanly outward on steel link arms!
    for s in (-1, 1):
        TX = s * 0.165
        G.boxm(red, M, (TX, 0.0, 0.185), (0.105, 0.46, 0.010), bevel=0.002)
        for ox in (-0.048, 0.048):
            G.boxm(red, M, (TX + ox, 0.0, 0.208), (0.009, 0.46, 0.046), bevel=0.002)
        for sy in (-0.226, 0.226):
            G.boxm(red, M, (TX, sy, 0.208), (0.105, 0.009, 0.046), bevel=0.002)
            # Pivoted steel cantilever link bars joining chest end to upper tray end
            G.cylm(K["steel"], M, (s * 0.055, sy * 1.05, 0.11), (TX - s * 0.015, sy * 1.05, 0.205), 0.0045, segs=6)
            G.cylm(K["steel"], M, (s * 0.085, sy * 1.05, 0.11), (TX + s * 0.020, sy * 1.05, 0.205), 0.0045, segs=6)
    # Chrome tubular handle brackets & grip arching cleanly over opened tray
    for sy in (-0.16, 0.16):
        G.cylm(K["steel"], M, (-0.165, sy, 0.23), (-0.165, sy, 0.275), 0.0055, segs=6)
    G.cylm(K["chrome"], M, (-0.165, -0.17, 0.275), (-0.165, 0.17, 0.275), 0.008, segs=10)
    # Tools visible inside lower tray & right cantilever tray (chrome spanners + hex socket row!)
    for k in range(4):
        G.spanner(K, M @ T(-0.04 + k * 0.024, -0.06 + k * 0.03, 0.032, yaw=0.18 * (k - 1)), length=0.16)
    for k in range(6):
        r_s = 0.008 + k * 0.0012
        G.lathe(K["chrome"], [(0.004, 0.0), (r_s, 0.0), (r_s, 0.028), (0.004, 0.028)],
                M @ T(0.165, -0.14 + k * 0.038, 0.191), segs=10, cap_bottom=False)


def sparkplug(K, M):
    """Detailed motorcycle spark plug: ribbed white ceramic insulator, brass terminal nut,
    hexagonal steel body, threaded barrel & curved J-ground electrode."""
    G.lathe(K["brass"], [(0.0, 0.048), (0.004, 0.048), (0.004, 0.056), (0.0, 0.058)], M, segs=8)
    G.lathe(
        K["porcelain"],
        [(0.0, 0.004), (0.008, 0.004), (0.008, 0.018), (0.0095, 0.022), (0.0075, 0.026),
         (0.0095, 0.030), (0.0075, 0.034), (0.0095, 0.038), (0.0072, 0.044), (0.0, 0.049)],
        M,
        segs=12,
    )
    G.lathe(K["steel"], [(0.0, -0.004), (0.0115, -0.004), (0.0115, 0.006), (0.0, 0.006)], M, segs=6)
    G.lathe(K["steel_dark"], [(0.0, -0.024), (0.0068, -0.024), (0.0068, -0.004), (0.0, -0.004)], M, segs=10)
    G.tube(K["steel"], M, [(0.005, 0.0, -0.024), (0.005, 0.0, -0.031), (0.0, 0.0, -0.031)], 0.0014, segs=4)


def chain_coil(K, M):
    """Coiled steel motorcycle roller drive chain resting flat on the workbench."""
    for k in range(44):
        a = k * 0.34
        r = 0.058 + 0.0020 * k
        G.torus(K["steel_dark"], M @ T(math.cos(a) * r, math.sin(a) * r, 0.006 + (k % 2) * 0.003, yaw=a + math.pi / 2, tilt=(math.pi / 2 * (k % 2), 0)),
                (0, 0, 0), (0, 0, 1), 0.0072, 0.0022, n=8, m=4)


def compressor(K, M):
    """Detailed Cambodian garage belt-driven air compressor: horizontal welded steel receiver
    tank with domed ends & seam hoops, twin rubber wheels on axle + front foot, tubular pull
    handle, finned single-piston pump head + copper delivery line, finned blue electric motor,
    spoked flywheel & V-belt, dual brass pressure gauge manifold & coiled black air hose."""
    # 1. Horizontal steel pressure receiver tank (centered z = 0.24, length 0.64)
    tank = K["toolbox_red"]
    G.lathe(
        tank,
        [(0.0, 0.0), (0.09, 0.012), (0.145, 0.058), (0.155, 0.095), (0.155, 0.545), (0.145, 0.582), (0.09, 0.628), (0.0, 0.64)],
        M @ T(-0.32, 0.0, 0.24, tilt=(0, math.pi / 2)),
        segs=24,
    )
    for tx in (-0.225, 0.225):
        G.torus(tank, M, (tx, 0.0, 0.24), (1, 0, 0), 0.156, 0.006, n=24, m=5)
    # 2. Rear axle + twin rubber wheels + front rubber-footed support leg + arched pull handle
    G.cylm(K["steel_dark"], M, (-0.21, -0.195, 0.095), (-0.21, 0.195, 0.095), 0.011, segs=8)
    for sy in (-0.185, 0.185):
        G.torus(K["tyre"], M, (-0.21, sy, 0.095), (0, 1, 0), 0.072, 0.024, n=20, m=8)
        G.lathe(K["steel"], [(0.0, -0.014), (0.052, -0.014), (0.052, 0.014), (0.0, 0.014)],
                M @ T(-0.21, sy, 0.095, tilt=(-math.pi / 2, 0)), segs=14)
        G.cylm(K["steel_dark"], M, (-0.21, sy * 0.55, 0.095), (-0.21, sy * 0.55, 0.15), 0.012, segs=6)
    # Front rubber-footed stabilizing legs
    for sy in (-0.095, 0.095):
        G.cylm(K["steel_dark"], M, (0.21, sy, 0.020), (0.21, sy * 0.85, 0.135), 0.012, segs=6)
        G.lathe(K["rubber"], [(0.0, 0.0), (0.024, 0.0), (0.022, 0.024), (0.0, 0.024)], M @ T(0.21, sy, 0.0), segs=10)
    # Curved tubular pull handle at front of tank
    G.tube(K["steel_dark"], M, [(0.26, -0.08, 0.32), (0.39, -0.08, 0.36), (0.41, 0.0, 0.365), (0.39, 0.08, 0.36), (0.26, 0.08, 0.32)], 0.010, segs=8)
    # 3. Welded top saddle mounting plate + finned blue electric motor + finned cast-iron pump head
    G.boxm(K["steel_dark"], M, (0.0, 0.0, 0.402), (0.44, 0.18, 0.014), bevel=0.003)
    # Electric motor (left half, x = -0.11) with cooling ribs & top junction box
    G.lathe(
        K["machinery_blue"],
        [(0.0, -0.10), (0.072, -0.095), (0.076, -0.075), (0.076, 0.075), (0.072, 0.095), (0.0, 0.10)],
        M @ T(-0.11, 0.0, 0.488, tilt=(0, math.pi / 2)),
        segs=20,
    )
    G.boxm(K["machinery_blue"], M, (-0.11, 0.0, 0.578), (0.075, 0.068, 0.042), bevel=0.005)
    # Single-piston finned cast-iron compressor pump head (right half, x = +0.12)
    G.boxm(K["cast_iron"], M, (0.12, 0.0, 0.462), (0.11, 0.105, 0.105), bevel=0.014, segs=2)
    for fk in range(6):
        G.boxm(K["cast_iron"], M, (0.12, 0.0, 0.525 + fk * 0.017), (0.115, 0.115, 0.006), bevel=0.001)
    G.boxm(K["aluminum_cast"], M, (0.12, 0.0, 0.625), (0.105, 0.105, 0.032), bevel=0.006)
    # Copper delivery tube connecting pump cylinder head down into tank check valve
    G.tube(K["copper_aged"], M, [(0.12, 0.055, 0.62), (0.12, 0.095, 0.58), (0.04, 0.095, 0.46), (0.02, 0.06, 0.39)], 0.007, segs=8)
    # 4. Large spoked cast-iron flywheel + motor pulley + taut black rubber V-belt on -y side!
    G.torus(K["cast_iron"], M, (0.12, -0.105, 0.465), (0, 1, 0), 0.092, 0.012, n=22, m=6)
    for k in range(5):
        a = k * math.tau / 5
        G.cylm(K["cast_iron"], M, (0.12, -0.105, 0.465), (0.12 + math.cos(a) * 0.088, -0.105, 0.465 + math.sin(a) * 0.088), 0.007, segs=6)
    G.torus(K["steel"], M, (-0.11, -0.105, 0.488), (0, 1, 0), 0.038, 0.010, n=16, m=6)
    # Taut V-belt upper & lower runs joining motor pulley and flywheel cleanly
    G.cylm(K["rubber"], M, (-0.11, -0.105, 0.528), (0.12, -0.105, 0.558), 0.0065, segs=6)
    G.cylm(K["rubber"], M, (-0.11, -0.105, 0.448), (0.12, -0.105, 0.372), 0.0065, segs=6)
    # 5. Brass pressure regulator manifold, white-faced pressure gauge & red shutoff valve + coiled air hose!
    G.boxm(K["brass"], M, (-0.24, 0.085, 0.415), (0.048, 0.048, 0.052), bevel=0.005)
    G.lathe(K["chrome"], [(0.0, 0.0), (0.032, 0.0), (0.032, 0.016), (0.0, 0.016)], M @ T(-0.24, 0.112, 0.445, tilt=(-math.pi / 2, 0)), segs=16)
    G.lathe(K["porcelain"], [(0.0, 0.0165), (0.026, 0.0165), (0.0, 0.017)], M @ T(-0.24, 0.112, 0.445, tilt=(-math.pi / 2, 0)), segs=16, cap_bottom=False)
    G.boxm(K["toolbox_red"], M, (-0.24, 0.085, 0.462), (0.044, 0.012, 0.012), bevel=0.003)
    # Coiled black rubber air hose with brass tire-inflator chuck resting cleanly on concrete
    G.tube(
        K["rubber"],
        M,
        [(-0.24, 0.105, 0.395), (-0.34, 0.18, 0.16), (-0.28, 0.30, 0.014), (-0.04, 0.36, 0.014),
         (0.16, 0.28, 0.014), (0.12, 0.18, 0.014), (-0.08, 0.22, 0.014), (-0.12, 0.31, 0.018)],
        0.008,
        segs=8,
    )
    G.cylm(K["brass"], M, (-0.12, 0.31, 0.018), (-0.16, 0.35, 0.022), 0.0085, 0.006, segs=8)


def dress_grocery(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    # Two stocked shelf units on the back wall and one down the side.
    stocked_shelves(K, T(BACK, -0.75, ZI), rng, 1.4, 1.95, 0.4, 5,
                    [("cartons", ["washing_powder", "soap", "tea_box"]), ("bottles", ["cooking_oil", "fish_sauce", "soy_sauce"]),
                     ("tins", ["condensed_milk", "canned_fish", "biscuits", "coffee"]), ("packets", ["noodles_red", "noodles_yellow"]),
                     ("cartons", ["candles", "matches", "incense"])])
    stocked_shelves(K, T(BACK, 0.75, ZI), rng, 1.4, 1.95, 0.4, 5,
                    [("bottles", ["beer", "orange", "soda"]), ("bottles", ["rice_spirit", "vinegar", "kerosene"]),
                     ("jars", ["sweets", "pickles", "palm_sugar"]), ("small_bottles", ["balm", "cough_syrup", "hair_oil"]),
                     ("tins", ["tea", "coffee", "talc"])])
    stocked_shelves(K, T(-1.9, -hw + 0.06, ZI, yaw=math.pi / 2), rng, 1.3, 1.6, 0.36, 4,
                    [("packets", ["snacks", "dried_squid", "shrimp_crackers"]), ("cartons", ["toothpaste", "medicine", "razor"]),
                     ("small_bottles", ["shampoo", "lotion", "perfume"]), ("tins", ["battery", "talc"])])
    # The counter by the door: sweets in jars along it, the balance, cigarettes under the glass,
    # the credit book and the lottery tickets.
    top, floor = F.counter(K, T(-1.45, 1.55, ZI), w=1.5, d=0.55, h=0.92)
    for k in range(5):
        G.jar(K, T(-1.36, 1.02 + k * 0.135, ZI + top), 0.048, 0.155,
              label=("sweets", "pickles", "palm_sugar", "sweets", "prahok")[k],
              contents=("sweets", "chili", "candy_b", "candy_c", "fish_sauce")[k],
              lid=("tinplate", "brass", "tinplate", "plastic_red", "tinplate")[k])
    F.balance_scale(K, T(-1.14, 1.9, ZI + top, yaw=0.2))
    # Cigarette packs & matchboxes cleanly seated INSIDE the glass display case (zero front-rail overlap!)
    for k in range(10):
        G.carton(K, T(-1.26 + (k % 2) * 0.078, 1.04 + (k // 2) * 0.105, ZI + floor + 0.002), 0.055, 0.022, 0.088, ("cig_red", "cig_blue")[k % 2])
    for k in range(6):
        G.carton(K, T(-1.18 + (k % 2) * 0.068, 1.62 + (k // 2) * 0.068, ZI + floor + 0.004), 0.05, 0.036, 0.016, "matches", front_axis="z")
    G.carton(K, T(-1.02, 1.6, ZI + top, yaw=0.4), 0.16, 0.22, 0.012, "notebook", front_axis="z")
    G.wall_paper(K, T(-0.06, 2.3, 1.6, yaw=-math.pi / 2), 0.44, 0.22, "no_credit")
    G.wall_paper(K, T(-0.06, 1.85, 1.55, yaw=-math.pi / 2), 0.24, 0.11, "lottery")
    # Rice sacks, baskets of onions, ginger and limes, egg trays, soda crates, kerosene.
    sack = scan("rice_sack.glb", 3500)
    for k, (x, y, yaw) in enumerate(((-2.6, 2.3, 0.3), (-2.15, 2.4, -0.4), (-2.4, 2.25, 1.2))):
        place(coll, sack, shop_M(idx) @ T(x, y, ZI + (0.25 if k == 2 else 0), yaw=yaw), f"vroad_goods_{idx}_rice_sack")
    basket = ph("wicker_basket_01", 3600)
    for k, (x, y, food) in enumerate(((-0.8, -2.2, "yellow_onion"), (-0.4, -2.3, "food_ginger_01"), (-1.2, -2.25, "food_lime_01"))):
        b = place(coll, basket, shop_M(idx) @ T(x, y, ZI, yaw=k), f"vroad_goods_{idx}_basket")
        fill_basket(coll, idx, b[0], ph(food, 500), f"vroad_goods_{idx}_{food}", rng, size=PRODUCE_SIZE[food])
    for k in range(4):
        egg_tray(K, T(-2.7, -1.9, ZI + k * 0.026, yaw=0.04 * k), full=(k == 3))
    F.soda_crate(K, T(-2.7, -2.5, ZI), label="beer")
    F.soda_crate(K, T(-2.7, -2.5, ZI + 0.27, yaw=0.1), label="soda")
    for k in range(3):
        G.bottle(K, T(-0.45 + k * 0.095, 2.55, ZI), "petrol", liquid="beer", glass="glass_green", segs=12)
    # The veranda: a bamboo pole lashed between the front posts; from it, on the side away from
    # the steps (the doorway's path stays clear, the rain blind hangs on the other side), snack
    # strips and the brooms; plastic buckets stacked below. (No hung bananas: the user, Nov 26.)
    rail_z = 2.24
    G.cylm(K["shop_bamboo"], T(0, 0, 0), (RAIL_X, -hw + 0.074, rail_z), (RAIL_X, hw - 0.074, rail_z), 0.024, segs=10)
    for y in (-hw + 0.1, hw - 0.1):
        for dz in (-0.012, 0.012):
            G.torus(K["cork"], T(RAIL_X, y, rail_z + dz), (0, 0, 0), (0, 1, 0), 0.026, 0.004, n=12, m=4)
    for k, y in enumerate(np.linspace(-hw + 0.3, hw - 0.3, 9)):
        G.torus(K["shop_bamboo"], T(RAIL_X, y, rail_z), (0, 0, 0), (0, 1, 0), 0.025, 0.004, n=12, m=4)
    for y, face in ((-2.62, "noodles_yellow"), (-2.32, "snacks"), (-2.02, "shrimp_crackers"), (-1.74, "noodles_red"),
                    (-1.46, "dried_squid")):
        snack_strip(K, T(RAIL_X, y, rail_z - 0.024), rng, face)
    for k, y in enumerate((-1.22, -1.12)):
        hung_broom(K, T(RAIL_X, y, rail_z - 0.024, yaw=0.3 * k))
    # 3 nested weathered galvanized-tin buckets with rolled rims & wire handles (replaces 4 cartoon neon buckets!)
    for k in range(3):
        BM = T(1.55, -2.35, ZV + k * 0.052, yaw=0.25 * k)
        G.lathe(K["tinplate"],
                [(0.0, 0.0), (0.115, 0.0), (0.125, 0.06), (0.132, 0.07), (0.130, 0.08),
                 (0.154, 0.255), (0.160, 0.264), (0.152, 0.268), (0.146, 0.255), (0.110, 0.01), (0.0, 0.01)],
                BM, segs=24)
        G.tube(K["steel"], BM, [(0.0, -0.158, 0.255), (0.08, -0.145, 0.18), (0.162, 0.0, 0.15), (0.08, 0.145, 0.18), (0.0, 0.158, 0.255)], 0.0035, segs=5)
    _common(K, sp, rng, (-2.4, hw - 0.06, 1.75, 0.0), (BACK + 0.06, 0.0, 2.25, 0.0, False),
            notices=[("price_list", (-0.06, -1.6, 1.5, -math.pi / 2, 0.3, 0.42))])


def egg_tray(K, M, full=True):
    G.boxm(K["cardboard"], M, (0, 0, 0.012), (0.3, 0.3, 0.024))
    for i in range(5):
        for j in range(6):
            p = (-0.12 + i * 0.06, -0.125 + j * 0.05, 0.03)
            if full:
                G.sphere(K["egg"], M, (p[0], p[1], 0.045), 0.021, 10, 7, scale=(1.0, 1.0, 1.28))


RAIL_X = 1.70     # the grocery's bamboo pole: behind the rain blind, against the posts' inner faces


def snack_strip(K, M, rng, face):
    """A strip of snack packets hung from a loop over the veranda pole (M at the pole's
    underside), their printed faces to the road and the shop, joined seal to seal."""
    G.torus(K["thread_white"], M @ T(0, 0, 0.024), (0, 0, 0), (0, 1, 0), 0.027, 0.0018, n=12, m=3)
    G.cylm(K["thread_white"], M, (0, 0, 0.0), (0, 0, -0.06), 0.002, segs=4)
    for k in range(6):
        G.packet(K, M @ T(0, 0, -0.06 - k * 0.104, yaw=math.pi / 2 + rng.normal(0, 0.06), tilt=(math.pi / 2, 0)),
                 0.1, 0.1, 0.022, face)


def hung_broom(K, M):
    """A soft-grass broom hung by a loop of string from the veranda pole (M at its underside):
    the bamboo handle, the bound grass head flaring out below."""
    G.torus(K["thread_white"], M @ T(0, 0, 0.024), (0, 0, 0), (0, 1, 0), 0.028, 0.002, n=12, m=3)
    G.cylm(K["thread_white"], M, (0, 0, 0.0), (0, 0, -0.05), 0.002, segs=4)
    G.cylm(K["shop_bamboo"], M, (0, 0, -0.05), (0, 0, -0.62), 0.013, 0.015, segs=8)
    for z in (-0.6, -0.64, -0.68):
        G.torus(K["plastic_red"], M, (0, 0, z), (0, 0, 1), 0.024, 0.004, n=12, m=4)
    # Bottom-up bristle profile so hanging broom heads have outward-facing normals!
    G.lathe(K["bristle"], [(0.0, -0.97), (0.11, -0.98), (0.1, -0.96), (0.06, -0.85), (0.03, -0.7), (0.026, -0.6), (0.0, -0.58)],
            M @ Matrix.Diagonal((1.0, 0.45, 1.0, 1.0)), segs=18)


def local_points(idx, obj):
    """An object's vertices in shop idx's frame, as an (N, 3) array."""
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    m = np.array(shop_M(idx).inverted() @ obj.matrix_world)
    return co @ m[:3, :3].T + m[:3, 3]


def local_box(idx, obj):
    """An object's box in shop idx's frame (lo, hi)."""
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    m = np.array(shop_M(idx).inverted() @ obj.matrix_world)
    q = co @ m[:3, :3].T + m[:3, 3]
    return Vector(q.min(0).tolist()), Vector(q.max(0).tolist())


# Each produce scan's longest side when sold (the ginger scan came in at a third of a metre).
PRODUCE_SIZE = {"yellow_onion": 0.075, "food_ginger_01": 0.12, "food_lime_01": 0.05}


def fill_basket(coll, idx, basket, tpl, name, rng, n=11, size=None):
    """Produce heaped in a basket: each piece dropped in from above onto the basket's floor or
    the pieces already in (they were scattered at one height, some hanging in the air)."""
    if not tpl:
        return
    M = shop_M(idx)
    lo, hi = local_box(idx, basket)
    cx, cy, rad = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2, min(hi.x - lo.x, hi.y - lo.y) / 2 - 0.05
    placed = [basket]
    s = size / max(tpl[0].dimensions) if size else 1.0
    n = int(n * min(3.0, max(1.0, (1.0 / s) ** 0.5))) if size else n
    for j in range(n):
        a, d = rng.uniform(0, 6.28), rad * math.sqrt(rng.uniform(0, 1)) * (1.0 - 0.06 * j / n)
        o = place(coll, tpl, M @ T(cx + math.cos(a) * d, cy + math.sin(a) * d, hi.z + 0.25, yaw=rng.uniform(0, 6.28),
                                   tilt=(rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6)), s=s), name)[0]
        if drop_onto(o, placed, limit=0.6) <= 0.0:
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        placed.append(o)


def dress_barber(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    for y in (-0.62, 0.72):
        F.barber_chair(K, T(-1.8, y, ZI, yaw=math.pi))
        for _ in range(26):
            a, d = rng.uniform(0, 6.28), rng.uniform(0.15, 0.5)
            p = Vector((-1.8 + math.cos(a) * d, y + math.sin(a) * d, ZI + 0.001))
            G.tube(K["hair"], Matrix.Identity(4), [p, p + Vector((rng.normal(0, 0.03), rng.normal(0, 0.03), 0.0005))], 0.0012, segs=3)
    # The counter under the mirror: everything a barber keeps to hand.
    top, _f = F.counter(K, T(BACK, 0.0, ZI), w=2.5, d=0.45, h=0.9, glass_top=False)
    z = ZI + top
    # Space tonic bottles and combs cleanly clear of the desk fan base (at y = -1.15, r = 0.12)
    for k, y in enumerate(np.linspace(-0.88, -0.50, 4)):
        G.bottle(K, T(BACK + 0.12, y, z, yaw=k), "tonic", label=("hair_oil", "balm", "hair_oil", "perfume")[k], segs=12)
    G.tin(K, T(BACK + 0.12, -0.35, z), 0.04, 0.13, label="talc")
    G.spray_bottle(K, T(BACK + 0.15, -0.2, z, yaw=1.0))
    G.shaving_brush(K, T(BACK + 0.12, 0.05, z))
    G.bowl(K, T(BACK + 0.2, 0.15, z), 0.06, 0.05, key="porcelain")
    for k in range(3):
        G.comb(K, T(BACK + 0.32, -0.82 + k * 0.05, z, yaw=0.1 * k))
    G.scissors(K, T(BACK + 0.32, -0.55, z + 0.002, yaw=0.4))
    G.scissors(K, T(BACK + 0.34, 0.45, z + 0.002, yaw=-1.0))
    G.straight_razor(K, T(BACK + 0.3, 0.2, z, yaw=0.2))
    G.clippers(K, T(BACK + 0.3, 0.7, z, yaw=-0.5))
    G.carton(K, T(BACK + 0.2, 0.9, z, yaw=math.pi / 2), 0.09, 0.05, 0.02, "razor", front_axis="z")
    for k in range(4):
        G.towel(K, T(BACK + 0.2, 1.05, z + k * 0.036, yaw=rng.normal(0, 0.04)))
    F.radio(K, T(BACK + 0.15, 0.4, ZI + 2.0, yaw=0.0), w=0.34)
    G.boxm(K["shop_dark_wood"], T(BACK, 0.4, ZI + 2.0), (0.11, 0, -0.012), (0.22, 0.6, 0.024))
    F.desk_fan(K, T(BACK + 0.18, -1.15, z, yaw=0.6))
    # Waiting benches with the day's newspaper (blank white cape rectangle removed).
    F.bench(K, T(-0.9, -hw + 0.3, ZI, yaw=math.pi / 2), w=1.3)
    G.boxm(K["shop_news"], T(-0.7, -hw + 0.3, ZI + 0.45), (0, 0, 0.004), (0.3, 0.42, 0.008), bevel=0.002)
    F.bench(K, T(1.0, -1.5, ZV, yaw=0.0), w=1.5)
    G.boxm(K["shop_news"], T(1.0, -1.3, ZV + 0.45), (0, 0, 0.004), (0.28, 0.4, 0.008), bevel=0.002)
    _common(K, sp, rng, (-1.2, hw - 0.06, 1.65, 0.0), (BACK + 0.06, -1.6, 2.1, 0.0, False),
            notices=[("price_list", (-0.06, -1.5, 1.45, -math.pi / 2, 0.3, 0.42))])


def dress_dentist(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    F.dental_chair(K, T(-1.6, 0.8, ZI, yaw=0.15))
    # Glass display counter: sculpted dentures on porcelain trays, chrome kidney dish & tools inside;
    # realistic apothecary bottles, cotton swab jar, sterilizer tray, mortar & boxes on top.
    top, floor = F.counter(K, T(-1.5, -1.5, ZI), w=1.6, d=0.55, h=0.95)
    for k in range(3):
        dy = -2.02 + k * 0.30
        G.boxm(K["porcelain"], T(-1.24, dy, ZI + floor), (0, 0, 0.004), (0.13, 0.14, 0.008), bevel=0.003)
        denture(K, T(-1.24, dy, ZI + floor + 0.008, yaw=math.pi / 2))
    # Stainless steel instrument tray + neat row of dental probes & mouth mirror inside the case
    G.boxm(K["chrome"], T(-1.14, -1.08, ZI + floor), (0, 0, 0.005), (0.20, 0.34, 0.010), bevel=0.003)
    for k in range(5):
        probe(K, T(-1.14, -1.20 + k * 0.052, ZI + floor + 0.011, yaw=0.04 * (k - 2)))
    # Dental mouth mirror inside display case
    G.cylm(K["chrome"], T(-1.14, -0.94, ZI + floor + 0.012, yaw=0.12), (-0.06, 0, 0.003), (0.045, 0, 0.003), 0.0028, segs=6)
    G.cylm(K["chrome"], T(-1.14, -0.94, ZI + floor + 0.012, yaw=0.12), (0.055, 0, 0.001), (0.055, 0, 0.005), 0.012, segs=12)

    z = ZI + top
    # Detailed clear glass apothecary jar with knobbed chrome lid & rolled white cotton swabs inside
    G.lathe(K["glass"], [(0.0, 0.0), (0.044, 0.0), (0.048, 0.006), (0.048, 0.112), (0.040, 0.122), (0.040, 0.130)],
            T(-1.32, -2.08, z), segs=20)
    G.lathe(K["chrome"], [(0.042, 0.122), (0.046, 0.124), (0.046, 0.136), (0.036, 0.142),
                          (0.010, 0.145), (0.013, 0.156), (0.006, 0.162), (0.0, 0.163)],
            T(-1.32, -2.08, z), segs=20)
    # Individual vertical cotton swabs / gauze rolls neatly clustered inside the glass apothecary jar
    for sw in range(7):
        ang = sw * math.tau / 6.0 if sw > 0 else 0.0
        rr = 0.022 if sw > 0 else 0.0
        G.cylm(K["porcelain"], T(-1.32 + math.cos(ang) * rr, -2.08 + math.sin(ang) * rr, z + 0.006),
               (0, 0, 0), (0, 0, 0.088), 0.0095, segs=10)
    # Amber antiseptic Dettol bottle + emerald eugenol/tonic bottle + dark amber cough syrup bottle (spaced cleanly)
    G.bottle(K, T(-1.26, -1.88, z, yaw=0.35), "tonic", glass="glass_amber", liquid="syrup", label="alcohol", segs=16)
    G.bottle(K, T(-1.36, -1.72, z, yaw=-0.2), "medicine", glass="glass_amber", liquid="syrup", label="cough_syrup", segs=16)
    G.bottle(K, T(-1.22, -1.62, z, yaw=0.6), "tonic", glass="glass_green", liquid="oil", label="balm", segs=16)
    # Neatly stacked 2x2 toothpaste cartons on the glass counter (zero overlap / zero floating)
    for k in range(4):
        G.carton(K, T(-1.28 + (k % 2) * 0.056, -1.36, z + (k // 2) * 0.031, yaw=math.pi / 2), 0.16, 0.042, 0.03, "toothpaste")
    # Stainless steel lidded dental sterilizer tray + small porcelain mortar & pestle
    G.boxm(K["chrome"], T(-1.24, -1.04, z), (0, 0, 0.022), (0.14, 0.22, 0.044), bevel=0.005)
    G.boxm(K["chrome"], T(-1.24, -1.04, z + 0.046), (0, 0, 0.005), (0.146, 0.226, 0.010), bevel=0.003)
    G.cylm(K["chrome"], T(-1.24, -1.04, z + 0.056), (0, -0.022, 0), (0, 0.022, 0), 0.004, segs=8)
    G.carton(K, T(-1.26, -0.82, z, yaw=0.08), 0.11, 0.075, 0.055, "medicine")
    G.bowl(K, T(-1.12, -1.76, z), 0.042, 0.048, key="porcelain")
    G.cylm(K["porcelain"], T(-1.12, -1.76, z + 0.022), (-0.01, -0.005, 0.0), (0.038, 0.018, 0.052), 0.009, segs=10)

    # Instrument Mayo stand by the dental chair: weighted cast-iron base, telescoping chrome pole, rimmed tray
    G.lathe(K["cast_iron"], [(0.0, 0.0), (0.16, 0.0), (0.155, 0.024), (0.06, 0.05), (0.024, 0.08), (0.0, 0.08)],
            T(-0.95, 1.4, ZI), segs=22)
    G.cylm(K["chrome"], T(-0.95, 1.4, ZI), (0, 0, 0.06), (0, 0, 0.88), 0.013, segs=10)
    G.cylm(K["cast_iron"], T(-0.95, 1.4, ZI), (0, 0, 0.56), (0, 0, 0.62), 0.018, segs=10)
    G.boxm(K["chrome"], T(-0.95, 1.4, ZI + 0.89), (0, 0, 0.008), (0.32, 0.24, 0.016), bevel=0.004)
    G.boxm(K["porcelain"], T(-0.95, 1.4, ZI + 0.902), (0, 0, 0.004), (0.29, 0.21, 0.008), bevel=0.002)
    for k in range(5):
        probe(K, T(-1.02 + k * 0.026, 1.40, ZI + 0.908, yaw=math.pi / 2))
    G.bowl(K, T(-0.87, 1.47, ZI + 0.906), 0.036, 0.024, key="chrome")

    # (Modern chrome hydraulic clinician stool & modern foot-pedal trash bin removed per user request
    # so the 1999–2000s rural Cambodian teeth shop stays period-authentic and uncluttered!)

    # Back wall: anatomical teeth chart + two well-stocked apothecary wall shelves
    G.wall_paper(K, T(BACK + 0.012, -1.6, 1.65, yaw=math.pi / 2), 0.5, 0.7, "teeth_chart")
    zs = ZI + 1.25
    F.wall_shelf(K, T(BACK, -0.5, zs), w=1.2)
    for k in range(6):
        G.bottle(K, T(BACK + 0.10, -0.98 + k * 0.17, zs + 0.012, yaw=0.2 * k),
                 ("medicine", "tonic")[k % 2],
                 glass=("glass_amber", "glass_green")[k % 2],
                 label=("cough_syrup", "alcohol", "balm")[k % 3], segs=14)
    G.carton(K, T(BACK + 0.11, -0.02, zs + 0.012), 0.10, 0.07, 0.05, "medicine")
    F.wall_shelf(K, T(BACK, -0.5, zs + 0.42), w=1.2)
    for k in range(3):
        G.bottle(K, T(BACK + 0.10, -0.92 + k * 0.20, zs + 0.432, yaw=-0.15 * k),
                 "tonic", glass="glass_amber", label=("alcohol", "cough_syrup", "balm")[k], segs=14)
    for k in range(3):
        G.towel(K, T(BACK + 0.11, -0.20, zs + 0.432 + k * 0.036, yaw=0.04 * (k - 1)), w=0.22, d=0.16, key="shop_linen_towel")
    _common(K, sp, rng, (-0.9, hw - 0.06, 1.65, 0.0), (BACK + 0.06, 0.95, 2.35, 0.0, False))


def denture(K, M):
    """A realistic set of anatomical dentures on display: smooth U-shaped acrylic gum arch & sculpted teeth."""
    arch_pts = []
    for k in range(13):
        a = math.pi * (0.06 + 0.88 * k / 12)
        arch_pts.append((math.cos(a) * 0.038, math.sin(a) * 0.042, 0.009))
    G.tube(K["gum_pink"], M, arch_pts, 0.0085, segs=10)
    # Recessed pink acrylic palate plate
    G.cylm(K["gum_pink"], M, (0.0, 0.018, 0.002), (0.0, 0.018, 0.006), 0.030, segs=14)
    # Contoured ivory teeth following the dental arch (incisors narrow, molars broader)
    for k in range(12):
        t = (k + 0.5) / 12.0
        a = math.pi * (0.08 + 0.84 * t)
        is_molar = t < 0.25 or t > 0.75
        w_t = 0.0072 if is_molar else 0.0056
        h_t = 0.0085 if is_molar else 0.0102
        G.boxm(K["tooth"], M @ T(math.cos(a) * 0.039, math.sin(a) * 0.043, 0.016, yaw=a - math.pi / 2),
               (0, 0, 0), (w_t, 0.0055, h_t), bevel=0.002, segs=2)


def probe(K, M):
    G.cylm(K["chrome"], M, (-0.06, 0, 0.003), (0.06, 0, 0.003), 0.0025, segs=6)
    G.tube(K["chrome"], M, [(0.06, 0, 0.003), (0.08, 0, 0.004), (0.085, 0.006, 0.004)], 0.0009, segs=3)


def dress_salon(K, coll, idx, sp, rng, light):
    hw = sp["hw"]
    F.salon_chair(K, T(-1.9, 0.0, ZI, yaw=math.pi))
    F.hood_dryer(K, T(-1.55, 1.55, ZI, yaw=math.pi + 0.4))
    top, _f = F.counter(K, T(BACK, 0.0, ZI), w=1.6, d=0.42, h=0.88, glass_top=False)
    z = ZI + top
    # Clean non-overlapping layout across the salon counter (y ∈ [-0.80, +0.80]):
    # hair dye box at -0.64, 4 bottles at -0.46..-0.14, talc at -0.02, combs + scissors + spray + curlers, grounded towels at +0.66
    G.carton(K, T(BACK + 0.14, -0.64, z), 0.1, 0.05, 0.16, "hair_dye")
    for k, y in enumerate(np.linspace(-0.46, -0.14, 4)):
        G.bottle(K, T(BACK + 0.12, y, z, yaw=k), ("perfume", "tonic", "perfume", "tonic")[k],
                 label=("perfume", "lotion", "perfume", "shampoo")[k], segs=12)
    G.tin(K, T(BACK + 0.13, -0.02, z), 0.045, 0.14, label="talc")
    G.lathe(K["brass"], [(0.0, 0.0), (0.038, 0.0), (0.042, 0.009), (0.0, 0.012)], T(BACK + 0.28, -0.34, z), segs=18)
    for k in range(3):
        G.comb(K, T(BACK + 0.3, 0.08 + k * 0.045, z, yaw=0.12 * k), key=("shop_dark_wood", "plastic_black", "cork")[k])
    G.scissors(K, T(BACK + 0.3, 0.28, z + 0.002, yaw=-0.6))
    G.spray_bottle(K, T(BACK + 0.14, 0.36, z))
    for k in range(8):
        G.cylm(K[("cork", "cast_iron")[k % 2]], T(BACK + 0.24 + (k % 4) * 0.036, 0.44 + (k // 4) * 0.045, z), (0, -0.018, 0.012),
               (0, 0.018, 0.012), 0.012, segs=10)
    for k in range(3):
        G.towel(K, T(BACK + 0.2, 0.67, z + k * 0.036), d=0.2, key="shop_linen_towel")
    G.boxm(K["shop_news"], T(-1.0, -0.4, ZI + 0.0), (0, 0, 0.005), (0.28, 0.4, 0.01), bevel=0.002)
    # The tailoring corner: treadle machine, spools on the wall, bolts (mannequin removed per user request).
    F.sewing_machine(K, T(-1.1, -1.7, ZI, yaw=0.0))
    F.wall_shelf(K, T(-2.2, -hw + 0.05, ZI + 1.35, yaw=math.pi / 2), w=0.9, d=0.14)
    for k in range(10):
        spool = ("thread_red", "thread_blue", "thread_white", "thread_yellow")[k % 4]
        G.lathe(K[spool], [(0.0, 0.0), (0.016, 0.0), (0.016, 0.005), (0.013, 0.005), (0.013, 0.045), (0.016, 0.045),
                           (0.016, 0.05), (0.0, 0.05)], T(-2.6 + k * 0.085, -hw + 0.12, ZI + 1.362), segs=12)
    for k in range(4):
        G.cylm(K[("shop_hol_silk", "shop_krama", "shop_hol_silk", "shop_krama")[k]], T(-2.65, 1.85, ZI + k * 0.1),
               (0, -0.45, 0.05), (0, 0.45, 0.05), 0.05, segs=14)
    G.carton(K, T(-1.14, -1.33, ZI + 0.768), 0.12, 0.08, 0.004, "needles", front_axis="z")
    G.scissors(K, T(-1.0, -1.85, ZI + 0.768, yaw=0.3), s=1.4)
    G.torus(K["brass"], T(-1.05, -2.0, ZI + 0.768), (0, 0, 0.004), (0, 0, 1), 0.025, 0.004, n=14, m=4)
    F.bench(K, T(1.0, 1.15, ZV, yaw=0.0), w=1.3)
    doorway_curtain(K, 0.42, 0.95)
    _common(K, sp, rng, (-1.2, hw - 0.06, 1.75, 0.0), (BACK + 0.06, -1.1, 2.15, 0.0, False))


# ------------------------------------------------------------------ resting things on things

def _world_tris(objs):
    """World-space vertices and triangles of objects, for one BVH."""
    V, F, off = [], [], 0
    for o in objs:
        me = o.data
        if not len(me.vertices):
            continue
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        mw = np.array(o.matrix_world)
        V.append(co @ mw[:3, :3].T + mw[:3, 3])
        me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", t)
        F.append(t.reshape(-1, 3) + off)
        off += len(co)
    if not V:
        return None
    from mathutils.bvhtree import BVHTree

    return BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist(), all_triangles=True)


def _lowest(o, n=40):
    co = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    mw = np.array(o.matrix_world)
    w = co @ mw[:3, :3].T + mw[:3, 3]
    return w[np.argsort(w[:, 2])[:n]]


def drop_onto(o, supports, limit=0.4, bvh=None):
    """Lowers `o` straight down until it rests on `supports` (it may already). Returns the drop."""
    tree = bvh or _world_tris(supports)
    if tree is None:
        return 0.0
    down = Vector((0, 0, -1))
    best = None
    for v in _lowest(o):
        # From 3 cm above each low point: a hit nearer than that means it already rests on (or
        # sits a little into) something, and it stays where it is.
        hit = tree.ray_cast(Vector((v[0], v[1], v[2] + 0.03)), down, limit + 0.03)
        if hit[0] is not None:
            d = hit[3] - 0.03
            best = d if best is None else min(best, d)
    if best is not None and best > 0.003:
        o.matrix_world = Matrix.Translation((0, 0, -best)) @ o.matrix_world
        return best
    return 0.0


SETTLE_SKIP = ("ornate_mirror", "winnowing_tray", "painted_wooden_shelves", "vintage_cabinet", "wooden_ladder")


def settle(coll, idx, sp):
    """Every loose prop in and before shop idx (the Poly Haven furniture, the scans, the rice
    sacks) brought down onto whatever is under it, lowest first, so a pot sits on its stove and
    a lamp on its table (several stood a few centimetres in the air)."""
    pre = f"vroad_shop_{idx}_"
    loose = [o for o in coll.objects if o.type == "MESH" and (
        (o.name.startswith(pre + "ph_") or o.name.split(".")[0][len(pre):] in SCAN_DETAIL) and o.name.startswith(pre)
        or o.name.startswith(f"vroad_goods_{idx}_rice_sack")) and not any(k in o.name for k in SETTLE_SKIP)]
    static = [o for o in coll.objects if o.type == "MESH" and o not in loose and (
        o.name.startswith(pre) or o.name.startswith(f"vroad_goods_{idx}_")) and not o.name.startswith("vroad_goods_%d_food" % idx)]
    loose.sort(key=lambda o: _lowest(o, 1)[0][2])
    moved = 0
    for o in loose:
        if drop_onto(o, static + [x for x in loose if x is not o], limit=0.35) > 0:
            moved += 1
    return moved


def flush_on_back_wall(coll, idx):
    """The Poly Haven mirrors hung on the back wall moved back until they touch it."""
    for o in coll.objects:
        if o.name.startswith(f"vroad_shop_{idx}_ph_ornate_mirror"):
            lo, _hi = local_box(idx, o)
            dx = BACK - lo.x
            if abs(dx) > 0.002:
                M = shop_M(idx)
                o.matrix_world = M @ Matrix.Translation((dx, 0, 0)) @ M.inverted() @ o.matrix_world


DRESS = {"noodle": dress_noodle, "tv_coffee": dress_tv_coffee, "moto": dress_moto, "grocery": dress_grocery,
         "barber": dress_barber, "dentist_salon": dress_dentist, "salon": dress_salon}


def dress(coll, shops, m, light):
    """Strips and furnishes every shop of `shops` [(idx, spec, matrix)]; `light(name, world point,
    watts, colour)` adds a lamp marker. Returns (pieces taken out, triangles added)."""
    import taxi_roadside_details as TRD

    Gm = G.materials(m)
    out_n, tris = 0, 0
    for idx, sp, M in shops:
        _SHOP_M[idx] = M
        K = G.Kit(Gm)
        rng = np.random.default_rng(4100 + idx)

        def lt(name, p, watts, colour, M=M):
            light(name, M @ Vector(p), watts, colour)

        if sp["trade"] in DRESS:
            out_n += strip(idx, sp)
            DRESS[sp["trade"]](K, coll, idx, sp, rng, lt)
        add_veranda_fences(K, sp)
        if not sp.get("no_rain_jar"):
            rain_jar(K, T(TRD.RAIN_JAR[0], sp["hw"] - TRD.RAIN_JAR[1], ZV, yaw=0.3 * idx))
        if sp["trade"] in ("noodle", "tv_coffee", "grocery", "barber", "coffin", "incense", "offering"):
            x, y, z = shrine_at(sp)
            spirit_shrine(K, T(x, y, z))
        K.emit(coll, f"vroad_goods_{idx}", M)
        tris += K.tris
    n_up = upgrade_props(coll)
    for idx, sp, M in shops:
        flush_on_back_wall(coll, idx)
        settle(coll, idx, sp)
    drop_templates()
    print(f"[shop_interiors] {out_n} crude pieces out, {tris} triangles of goods in, {n_up} props in detail", flush=True)
    return out_n, tris
