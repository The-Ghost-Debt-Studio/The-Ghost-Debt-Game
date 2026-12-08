"""Episode 2 · Scene 1: the hamlet south of the bridge (the user, Dec 2026: "more shops and more
houses (should have coffin shop and any shop related to it)", "everything must be detailed,
realistic", "all shop posters and any poster must be real don't generate it", "setup some
places prepare for haunted scene").

Where the moto-dop set Sora down: a handful of houses either side of the laterite road before
it crosses the stream and runs on through the forest to Ta Saing's shop. West of the road, from
the south: a stilt house with a lamp still burning upstairs; Heng's coffin shop, a concrete
Chinese-Khmer shopfront with its roller shutter half up, Chinese and Khmer coffins inside and
under the awning, funeral goods on the shelves and the red floor altar lit; a drinks and noodle
stall shut for the night. East of it: a grocery house with its front boards up; a stilt house
left to the forest; the Neak Ta's banyan with its little shrine; a minefield's warning at the
forest edge. Everything printed is a crop of a real photograph (art-source/library/posters/
commons/sources.txt): the coffin shop's 壽福 board, the mine sign, the km stone, the beer sign,
the land-for-sale board, and an old photograph of a Canton coffin shop on the wall.

The places for the later horror pass are marked with `haunt_*` empties (see scenes.ts ROAD.haunts).

Called from ep2_area_road.py with its namespace (`build(globals())`): Blender x = runtime X
(east), Blender y = runtime Z (south), z up.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector


def build(ctx):
    globals().update({k: v for k, v in ctx.items() if not k.startswith("__")})
    import ep2_road_houses as HS

    mats()
    HS.bind(globals())
    coffin_shop()
    drops = RS.build(AREA, W.SM, H, FILL)
    HS.home_west()
    HS.home_east()
    neakta_banyan()
    roadside_signs()
    service_wires(drops)
    haunts()


# ------------------------------------------------------------------ materials and small parts


def mats():
    global M2
    import weathering

    M2 = {}
    # Lacquer the colour of old oxblood over hardwood boards, the grain still showing through.
    M2["lacquer"] = library_material("dark_wooden_planks", "M_ep2_road_coffin_lacquer", tint=(0.3, 0.075, 0.045), tile=0.7)
    M2["coffin_white"] = library_material("weathered_planks", "M_ep2_road_coffin_white", colour=(0.6, 0.58, 0.52), tile=0.9)
    M2["pine"] = library_material("old_planks_02", "M_ep2_road_coffin_pine", colour=(0.56, 0.45, 0.33), tile=1.0)
    # The shophouse's lime render gone cream-grey, damp-stained, mould run down from the eaves
    # and fallen in scabs to the brick, as Episode 1's old walls are (weathering.mouldy_plaster;
    # lighter than on its darker plaster, where so pale a wall would read as camouflage); the
    # dado inside in a scuffed teal limewash gone the same way.
    M2["render"] = weathering.mouldy_plaster("T_ep2_road_render", (0.64, 0.6, 0.51), 4101, mould=0.75, algae=0.28, spall=0.5)
    M2["dado"] = weathering.mouldy_plaster("T_ep2_road_dado", (0.3, 0.45, 0.43), 4102, mould=0.7, algae=0.3, spall=0.3,
                                           tile=1.4)
    # Everything else is a real surface too, at Episode 1's values: painted wood worn through,
    # rusted and galvanised iron, cotton, hessian, raw sawdust (no flat colours: the user, Dec
    # 2026, every house and shop "just like a cartoon").
    for key, tex, kw, tile in (
        ("red_paint", "weathered_planks", dict(tint=(0.62, 0.11, 0.07)), 0.8),
        ("burner", "rusty_metal", dict(tint=(0.62, 0.24, 0.17)), 0.6),
        ("galv", "metal_plate", dict(tint=(0.62, 0.62, 0.6)), 1.0),
        ("milestone_paint", "white_plaster_rough_01", dict(tint=(0.8, 0.78, 0.72)), 0.8),
        ("stake_red", "weathered_planks", dict(tint=(0.66, 0.13, 0.08)), 0.6),
        ("tape_red", "rough_linen", dict(colour=(0.46, 0.06, 0.045)), 0.3),
        ("band_yellow", "rough_linen", dict(colour=(0.66, 0.48, 0.1)), 0.4),
        ("band_white", "rough_linen", dict(colour=(0.7, 0.68, 0.6)), 0.4),
        ("joss", "hessian_230", dict(colour=(0.6, 0.46, 0.2)), 0.3),
        ("silver_paper", "metal_plate_02", dict(tint=(0.7, 0.7, 0.68)), 0.3),
        ("fan_paint", "metal_plate_02", dict(tint=(0.62, 0.6, 0.52)), 0.6),
        ("sawdust", "coast_sand_01", dict(tint=(0.78, 0.62, 0.44)), 0.5),
    ):
        M2[key] = library_material(tex, "M_ep2_road_" + key, tile=tile, **kw)
    M2["plastic_white"] = m["porcelain"]
    for key, col, rough, metal in [("tube", (0.7, 0.72, 0.7), 0.3, 0.0), ("soot", (0.05, 0.045, 0.04), 0.95, 0.0)]:
        M2[key] = plain("M_ep2_road_" + key, col, rough=rough, metal=metal)
    M2["net"] = plain("M_ep2_road_mosquito_net", (0.62, 0.62, 0.58), rough=0.9, alpha=0.32)
    M2["net"].surface_render_method = "BLENDED"
    M2["altar_bulb"] = plain("M_ep2_road_altar_bulb", (0.5, 0.05, 0.03), rough=0.4, emission=(1.0, 0.08, 0.04), strength=3.0)
    # Crops of real photographs (art-source/library/posters/commons/sources.txt).
    for key, file in [("coffin_sign", "coffin_sign_shoufu.jpg"), ("canton", "coffin_shop_canton_photo.jpg"),
                      ("mines", "sign_danger_mines.jpg"), ("milestone", "milestone_face.jpg"),
                      ("beer", "sign_drink_beer.jpg"), ("land", "sign_land_for_sale.jpg")]:
        M2[key] = image_material("M_ep2_road_real_" + key, os.path.join(REAL, file), rough=0.72)


def quad_z(name, z, lo, hi, mat, facing=1):
    """A vertical quad in the plane z (runtime Z), from (x, y) `lo` to `hi`, facing +z or -z,
    its picture reading left to right from the side it faces (as W.quad_x)."""
    (x0, y0), (x1, y1) = lo, hi
    if facing > 0:
        verts = [(x1, z, y0), (x0, z, y0), (x0, z, y1), (x1, z, y1)]
    else:
        verts = [(x0, z, y0), (x1, z, y0), (x1, z, y1), (x0, z, y1)]
    return mesh_object(name, AREA, verts, [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])


def picture(name, axis, plane, c, y0, w, h, mat, facing):
    """A printed picture w wide and h tall, its bottom at y0, centred on c along the wall."""
    if axis == "x":
        return W.quad_x(name, plane, (c - w / 2, y0), (c + w / 2, y0 + h), mat, facing=facing)
    return quad_z(name, plane, (c - w / 2, y0), (c + w / 2, y0 + h), mat, facing=facing)


def prism(name, pts_lo, pts_hi, mat):
    """A solid from two matching outlines (any shape): side quads and both caps."""
    n = len(pts_lo)
    verts = list(pts_lo) + list(pts_hi)
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    faces += [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    o = mesh_object(name, AREA, verts, faces, mat)
    _outward(o)
    return o


def _outward(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()


def loft(name, sections, mat, caps=True, smooth=True):
    """A closed solid through `sections`, each a ring of the same number of 3D points."""
    n = len(sections[0])
    verts = [p for sec in sections for p in sec]
    faces = []
    for j in range(len(sections) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if caps:
        faces.append(tuple(reversed(range(n))))
        last = (len(sections) - 1) * n
        faces.append(tuple(range(last, last + n)))
    o = mesh_object(name, AREA, verts, faces, mat, smooth=smooth)
    _outward(o)
    return o


def slope_wall(name, xa, xb, z0, z1, y0, ya, yb, mat):
    """A wall along x (z0..z1 thick) whose head runs from ya at xa down to yb at xb."""
    lo = [(xa, z0, y0), (xb, z0, y0), (xb, z0, yb), (xa, z0, ya)]
    hi = [(x, z1, y) for x, _z, y in lo]
    return prism(name, lo, hi, mat)


def lean_to(name, xa, xb, z0, z1, ya, yb, tin, timber, purlins=4):
    """Corrugated iron falling from ya at xa to yb at xb, on timber purlins across z."""
    import taxi_roadside_details as TRD

    bm = bmesh.new()
    lo, hi = (xa, ya), (xb, yb)
    if xa > xb:
        lo, hi = hi, lo
    TRD._corrugated_sheet_bm(bm, lo[0], hi[0], z0, z1, lo[1], hi[1], waves=int((z1 - z0) / 0.076), amp=0.016, thick=0.004)
    TRD._bm_obj(name, bm, tin, AREA, world_uvs_fn=world_uvs)
    for t in np.linspace(0.08, 0.92, purlins):
        px = xa + (xb - xa) * t
        py = ya + (yb - ya) * t - 0.012      # up into the sheet's troughs
        box(name + "_purlin", AREA, px - 0.035, px + 0.035, z0 + 0.05, z1 - 0.05, py - 0.08, py, timber, edge=0.004)
    return lambda x: ya + (yb - ya) * (x - xa) / (xb - xa)


def trestle(name, x, z, top, span=0.62, along="z"):
    """A carpenter's trestle: a top bar on two splayed pairs of legs."""
    h = span / 2
    if along == "z":
        box(name + "_bar", AREA, x - 0.05, x + 0.05, z - h, z + h, top - 0.07, top, m["teak"], edge=0.005)
        for dz in (-h + 0.06, h - 0.06):
            for s in (-1, 1):
                tube(name + "_leg", AREA, [(x, z + dz, top - 0.06), (x + s * 0.18, z + dz * 1.1, 0.0 + FILL_Y[0])], 0.025,
                     m["teak"], sides=4)
    else:
        box(name + "_bar", AREA, x - h, x + h, z - 0.05, z + 0.05, top - 0.07, top, m["teak"], edge=0.005)
        for dx in (-h + 0.06, h - 0.06):
            for s in (-1, 1):
                tube(name + "_leg", AREA, [(x + dx, z, top - 0.06), (x + dx * 1.1, z + s * 0.18, FILL_Y[0])], 0.025,
                     m["teak"], sides=4)


FILL_Y = [0.0]   # the floor the trestles stand on (set per building)


def chinese_coffin(name, xa, xb, z, y, w_foot=0.56, w_head=0.74, mat=None, turn=0.0):
    """A Chinese-Khmer coffin of lacquered hardwood: a deep trough and a heavy vaulted lid,
    the whole swelling toward the head (at xb), where lid and sides end in rounded lobes.
    `turn` (degrees) swings the finished coffin about its middle, +90 laying it head-south."""
    before = set(AREA.objects)
    top = _chinese_coffin(name, xa, xb, z, y, w_foot, w_head, mat or M2["lacquer"])
    if turn:
        c = Vector(((xa + xb) / 2, z, 0.0))
        r = Matrix.Translation(c) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Translation(-c)
        for o in AREA.objects:
            if o not in before:
                o.matrix_world = r @ o.matrix_world
    return top


def _chinese_coffin(name, xa, xb, z, y, w_foot, w_head, mat):
    secs = []
    n_len = 12
    for j in range(n_len + 1):
        t = j / n_len
        e = t * t * (3 - 2 * t)
        x = xa + (xb - xa) * t
        w = w_foot + (w_head - w_foot) * e
        hb = 0.42 + 0.16 * e
        hl = 0.16 + 0.1 * e
        if j in (0, n_len):          # the end boards stand a little inside the lid's lobes
            w *= 0.94
            hb *= 0.96
            hl *= 0.86
        pts = [(x, z - w / 2, y + 0.02), (x, z - w / 2 * 0.97, y)]
        pts += [(x, z + w / 2 * 0.97, y), (x, z + w / 2, y + 0.02)]
        lid = []
        for k in range(13):
            a = math.pi * k / 12
            r = w / 2 * 1.06
            lid.append((x, z + math.cos(a) * r, y + hb + hl * math.sin(a) ** 0.75))
        secs.append(pts + lid)
    loft(name, secs, mat)
    # The lid's seam: a dark line round the trough's head.
    tube(name + "_seam", AREA, [(xa + 0.02, z - w_foot / 2 - 0.01, y + 0.42), (xb - 0.02, z - w_head / 2 - 0.012, y + 0.58)],
         0.006, m["ink"], sides=4)
    tube(name + "_seam", AREA, [(xa + 0.02, z + w_foot / 2 + 0.01, y + 0.42), (xb - 0.02, z + w_head / 2 + 0.012, y + 0.58)],
         0.006, m["ink"], sides=4)
    # The head board: a thick rounded end standing a little proud of the trough and lid.
    W.disc(name + "_head", (xb + 0.015, z, y + 0.47), w_head * 0.53, 0.05, mat, axis="x", segs=28)
    return y + 0.58 + 0.26


def khmer_coffin(name, xa, xb, z, y, body, trim, ajar=False):
    """A Khmer coffin: a plain board box on a plinth, its lid a low gable with small gilt
    spires at either end, the sides banded and studded with gilt and silver paper."""
    w, h = 0.62, 0.54
    box(name + "_plinth", AREA, xa - 0.03, xb + 0.03, z - w / 2 - 0.03, z + w / 2 + 0.03, y, y + 0.06, trim, edge=0.006)
    box(name, AREA, xa, xb, z - w / 2, z + w / 2, y + 0.06, y + 0.06 + h, body, edge=0.008)
    top = y + 0.06 + h
    for yy in (y + 0.1, top - 0.06):
        box(name + "_band", AREA, xa - 0.004, xb + 0.004, z - w / 2 - 0.004, z + w / 2 + 0.004, yy, yy + 0.035,
            trim, edge=0.002)
    # Diamonds of silver paper down each side.
    for k in range(7):
        x = xa + (xb - xa) * (k + 0.5) / 7
        for s in (-1, 1):
            o = box(name + "_diamond", AREA, x - 0.05, x + 0.05, z + s * (w / 2 + 0.003) - 0.002,
                    z + s * (w / 2 + 0.003) + 0.002, top - 0.32, top - 0.22, M2["silver_paper"])
            c = Vector((x, z + s * (w / 2 + 0.003), top - 0.27))
            o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(math.radians(45), 4, "Y") @ Matrix.Translation(-c) @ o.matrix_world
    # The lid: a low gable, overhanging, its ridge along the length.
    lo = [(xa - 0.04, z - w / 2 - 0.04, top), (xa - 0.04, z + w / 2 + 0.04, top), (xa - 0.04, z, top + 0.2)]
    hi = [(xb + 0.04, p[1], p[2]) for p in lo]
    lid = prism(name + "_lid", lo, hi, body)
    for yy in (top, ):
        box(name + "_lid_edge", AREA, xa - 0.045, xb + 0.045, z - w / 2 - 0.045, z + w / 2 + 0.045, yy - 0.004, yy + 0.03,
            trim, edge=0.003)
    parts = [lid]
    for x in (xa + 0.02, xb - 0.02):
        lathe(name + "_spire", AREA, [(0.0, 0.0), (0.04, 0.0), (0.035, 0.05), (0.018, 0.1), (0.008, 0.2), (0.0, 0.24)],
              x, z, top + 0.17, trim, segments=12)
    if ajar:
        # Pushed aside a hand's width at the foot, as if someone looked in.
        for o in [lid] + [ob for ob in AREA.objects if ob.name.startswith(name + "_lid_edge") or ob.name.startswith(name + "_spire")]:
            c = Vector(((xa + xb) / 2, z, top))
            o.matrix_world = (Matrix.Translation((0.06, 0.17, 0.012)) @ Matrix.Translation(c)
                              @ Matrix.Rotation(math.radians(6), 4, "Z") @ Matrix.Translation(-c) @ o.matrix_world)
    return top + 0.2


def shelves(name, x0, x1, z0, z1, floor, tiers, along_x, uprights, mat_board=None):
    top = tiers[-1] + 0.04
    for u in uprights:
        if along_x:
            box(name + "_upright", AREA, u - 0.022, u + 0.022, z0, z1, floor, floor + top, m["teak"], edge=0.004)
        else:
            box(name + "_upright", AREA, x0, x1, u - 0.022, u + 0.022, floor, floor + top, m["teak"], edge=0.004)
    for h in tiers:
        box(name + "_board", AREA, x0, x1, z0, z1, floor + h - 0.025, floor + h, mat_board or m["planks"], edge=0.003)
    collider(name, AREA, x0, x1, z0, z1, floor, floor + top, "teak")


def urn(name, x, z, y, h=0.34, mat=None):
    """A glazed funerary urn with its lid."""
    s = h / 0.34
    lathe(name, AREA, [(0.0, 0.0), (0.06 * s, 0.0), (0.1 * s, 0.06 * s), (0.115 * s, 0.17 * s), (0.09 * s, 0.26 * s),
                       (0.075 * s, 0.28 * s), (0.0, 0.28 * s)], x, z, y, mat or m["porcelain"], segments=24)
    lathe(name + "_lid", AREA, [(0.0, 0.28 * s), (0.085 * s, 0.28 * s), (0.08 * s, 0.31 * s), (0.03 * s, 0.33 * s),
                                (0.02 * s, 0.36 * s), (0.0, 0.37 * s)], x, z, y, mat or m["porcelain"], segments=24)


def joss_stack(name, x, z, y, n=6):
    """Bricks of joss paper, each block banded with red paper."""
    for k in range(n):
        dx = 0.005 * ((k * 7) % 3 - 1)
        box(name, AREA, x - 0.09 + dx, x + 0.09 + dx, z - 0.06, z + 0.06, y + k * 0.032, y + (k + 1) * 0.032 - 0.002,
            M2["joss"], edge=0.002)
        box(name + "_band", AREA, x - 0.015 + dx, x + 0.015 + dx, z - 0.0615, z + 0.0615, y + k * 0.032,
            y + (k + 1) * 0.032 - 0.002, m["thread_red"])


def bottle_1l(name, x, z, y, fuel):
    """A one-litre glass bottle of petrol, a twist of plastic for a stopper."""
    lathe(name + "_fuel", AREA, [(0.0, 0.004), (0.036, 0.004), (0.036, 0.19), (0.0, 0.19)], x, z, y, fuel, segments=12)
    lathe(name, AREA, [(0.0, 0.0), (0.038, 0.0), (0.04, 0.01), (0.04, 0.2), (0.03, 0.24), (0.014, 0.27), (0.014, 0.3),
                       (0.0, 0.3)], x, z, y, m["glass"], segments=14)
    lathe(name + "_stopper", AREA, [(0.0, 0.29), (0.017, 0.29), (0.019, 0.32), (0.0, 0.325)], x, z, y,
          M2["plastic_white"], segments=8)


def band_ring(name, tree, x, z, y, height, mat, segs=28):
    """A cloth band tied round the trunk of `tree` at `y`: its vertices put 2 cm proud of the
    bark by rays from outside."""
    inv = tree.matrix_world.inverted()
    pts_lo, pts_hi = [], []
    for k in range(segs):
        a = k * math.tau / segs
        d = Vector((math.cos(a), math.sin(a), 0.0))
        for yy, pts in ((y, pts_lo), (y + height, pts_hi)):
            far = Vector((x, z, yy)) + d * 3.5
            o = inv @ far
            dl = (inv.to_3x3() @ -d).normalized()
            hit, loc, _n, _i = tree.ray_cast(o, dl, distance=3.5)
            p = tree.matrix_world @ loc + d * 0.02 if hit else Vector((x, z, yy)) + d * 0.6
            pts.append(tuple(p))
    verts = pts_lo + pts_hi
    faces = [(i, (i + 1) % segs, segs + (i + 1) % segs, segs + i) for i in range(segs)]
    o = mesh_object(name, AREA, verts, faces, mat)
    _outward(o)
    mat.use_backface_culling = False
    return o


def trunk_centre(tree, x, z):
    mw = tree.matrix_world
    ring = []
    for v in tree.data.vertices:
        p = mw @ v.co
        if 0.9 < p.z - (H(x, z)) < 1.7 and math.hypot(p.x - x, p.y - z) < 2.2:
            ring.append(p)
    if len(ring) < 20:
        return x, z
    return sum(p.x for p in ring) / len(ring), sum(p.y for p in ring) / len(ring)


# ------------------------------------------------------------------ Heng's coffin shop


def broken_slab(name, x0, x1, z0, z1, yb, yt, mat, seed):
    """A slab poured long ago against a wall along x0: its three open edges chipped and crumbled
    back unevenly and every corner broken off across (no ruled edge where it meets the ground).
    Each corner's break is wider than any chip along the edges, so the outline never folds."""
    r = np.random.default_rng(seed)
    ph = r.uniform(0, math.tau, 4)
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    inward = [(0.0, 1.0), (-1.0, 0.0), (0.0, -1.0), (1.0, 0.0)]   # each edge's, walking round
    cut = [float(r.uniform(0.18, 0.34)) for _ in range(4)]         # the break at each corner
    ring = []
    for e in range(4):
        (ax, az), (bx, bz) = corners[e], corners[(e + 1) % 4]
        length = math.hypot(bx - ax, bz - az)
        s0, s1 = cut[e], length - cut[(e + 1) % 4]
        n = max(2, int((s1 - s0) / 0.12))
        ix, iz = inward[e]
        for k in range(n + 1):
            s_ = s0 + (s1 - s0) * k / n
            t = s_ / length
            px, pz = ax + (bx - ax) * t, az + (bz - az) * t
            bite = 0.0
            if e != 3:                                   # the wall's edge stays as poured
                bite = 0.02 + 0.085 * (0.5 + 0.5 * math.sin(s_ * 2.3 + ph[e])) * (0.5 + 0.5 * math.sin(s_ * 5.1 + ph[3]))
                bite = min(bite + float(r.uniform(0.0, 0.025)), 0.13)
            ring.append((px + ix * bite, pz + iz * bite))
    n = len(ring)
    verts = [(px, pz, yt) for px, pz in ring] + [(px, pz, yb) for px, pz in ring]
    faces = [tuple(range(n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    o = mesh_object(name, AREA, verts, faces, mat)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def coffin_shop():
    x0, x1, z0, z1 = COFFIN
    g = FILL
    f = g + 0.16
    FILL_Y[0] = f
    t = 0.2
    front_h, back_h = 3.4, 2.8
    tin = m["rust"]
    # The slab, and the apron out to the road where the coffins stand under the awning.
    box("coffin_slab", AREA, x0, x1, z0, z1, g - 0.25, f, m["concrete"], edge=0.02)
    broken_slab("coffin_apron", x1, -5.3, z0 - 0.3, z1 + 0.3, g - 0.25, g + 0.05, m["concrete"], 4120)
    collider("coffin_slab", AREA, x0, x1, z0, z1, g - 0.3, f, "stone")
    collider("coffin_apron", AREA, x1, -5.3, z0 - 0.3, z1 + 0.3, g - 0.3, g + 0.05, "stone")
    ramp = mesh_object_ramp("col_coffin_step_ramp", (x1 + 0.3, g + 0.06), (x1 - 0.05, f + 0.004), z0 + t, z1 - t)
    ramp["surface"] = "stone"
    # Rendered brick walls, their heads falling to the back under the lean-to; a teal dado inside.
    slope_wall("coffin_wall_n", x0, x1, z0, z0 + t, f, f + back_h, f + front_h, M2["render"])
    slope_wall("coffin_wall_s", x0, x1, z1 - t, z1, f, f + back_h, f + front_h, M2["render"])
    box("coffin_wall_back", AREA, x0, x0 + t, z0, z1, f, f + back_h, M2["render"], edge=0.01)
    for name, a, b, c0, c1 in (("coffin_dado_n", x0 + t, x1 - 0.3, z0 + t, z0 + t + 0.006),
                               ("coffin_dado_s", x0 + t, x1 - 0.3, z1 - t - 0.006, z1 - t)):
        box(name, AREA, a, b, c0, c1, f, f + 1.15, M2["dado"])
    box("coffin_dado_back", AREA, x0 + t, x0 + t + 0.006, z0 + t, z1 - t, f, f + 1.15, M2["dado"])
    collider("coffin_wall_n", AREA, x0, x1, z0, z0 + t, f, f + front_h, "stone")
    collider("coffin_wall_s", AREA, x0, x1, z1 - t, z1, f, f + front_h, "stone")
    collider("coffin_wall_back", AREA, x0, x0 + t, z0, z1, f, f + back_h, "stone")
    # The front: two piers, the fascia, and the 壽福 board on it (a real Hong Kong coffin
    # shop's: Chinese-Khmer coffin makers hang the same red-and-gold characters).
    for a, b in ((z0, z0 + 0.32), (z1 - 0.32, z1)):
        box("coffin_pier", AREA, x1 - 0.3, x1 + 0.02, a, b, f, f + front_h + 0.1, M2["render"], edge=0.012)
    box("coffin_fascia", AREA, x1 - 0.32, x1 + 0.04, z0, z1, f + 2.55, f + front_h + 0.1, M2["render"], edge=0.012)
    zc = (z0 + z1) / 2
    sw, sh = 3.1, 3.1 / (1200 / 356)
    box("coffin_sign_back", AREA, x1 + 0.04, x1 + 0.075, zc - sw / 2 - 0.05, zc + sw / 2 + 0.05, f + 2.6, f + 2.7 + sh,
        m["iron"], edge=0.006)
    picture("coffin_sign_face", "x", x1 + 0.077, zc, f + 2.65, sw, sh, M2["coffin_sign"], facing=1)
    # The roller shutter, run up into its drum but for the bottom slats; its guide channels;
    # the collapsible gate folded back against the north pier.
    box("coffin_shutter_drum", AREA, x1 - 0.42, x1 - 0.12, z0 + 0.32, z1 - 0.32, f + 2.28, f + 2.55, M2["galv"], edge=0.02)
    for k in range(4):
        y = f + 2.0 + k * 0.07
        box("coffin_shutter_slat", AREA, x1 - 0.2, x1 - 0.18, z0 + 0.34, z1 - 0.34, y, y + 0.064, m["rust"], edge=0.006)
    for a in (z0 + 0.32, z1 - 0.38):
        box("coffin_shutter_guide", AREA, x1 - 0.23, x1 - 0.15, a, a + 0.06, f, f + 2.55, M2["galv"], edge=0.004)
    for k in range(9):
        zz = z0 + 0.4 + k * 0.028
        box("coffin_gate_bar", AREA, x1 - 0.09, x1 - 0.07, zz, zz + 0.012, f + 0.04, f + 2.2, m["steel"])
    for y in (f + 0.3, f + 1.1, f + 1.9):
        box("coffin_gate_tie", AREA, x1 - 0.1, x1 - 0.06, z0 + 0.38, z0 + 0.66, y, y + 0.03, m["steel"])
    collider("coffin_gate", AREA, x1 - 0.12, x1 - 0.04, z0 + 0.32, z0 + 0.68, f, f + 2.2, "stone")
    # The lean-to over it, and the awning out over the apron on two pipes.
    lean_to("coffin_roof", x1 + 0.45, x0 - 0.35, z0 - 0.25, z1 + 0.25, f + front_h + 0.12, f + back_h + 0.08, tin, m["teak"], 5)
    awning = lean_to("coffin_awning", x1 - 0.1, -5.15, z0 - 0.2, z1 + 0.2, f + 2.57, f + 2.22, tin, m["teak"], 3)
    for zz in (z0 - 0.05, z1 + 0.05):
        cylinder("coffin_awning_post", AREA, -5.4, zz, g + 0.04, awning(-5.4), 0.035, M2["galv"], verts=10)
        collider("coffin_awning_post", AREA, -5.45, -5.35, zz - 0.05, zz + 0.05, g, f + 2.2, "stone")
    # Inside: a dead fluorescent tube on the fascia's back, a ceiling fan off a purlin.
    box("coffin_tube_fitting", AREA, x1 - 0.42, x1 - 0.36, zc - 0.62, zc + 0.62, f + 2.2, f + 2.285, M2["plastic_white"])
    tube("coffin_tube", AREA, [(x1 - 0.39, zc - 0.6, f + 2.17), (x1 - 0.39, zc + 0.6, f + 2.17)], 0.016, M2["tube"], sides=8)
    fx, fz = -10.2, zc
    fy = f + back_h + (front_h - back_h) * (fx - x0) / (x1 - x0)
    cylinder("coffin_fan_rod", AREA, fx, fz, fy - 0.62, fy - 0.08, 0.012, m["steel"], verts=8)
    lathe("coffin_fan_motor", AREA, [(0.0, 0.0), (0.09, 0.01), (0.1, 0.06), (0.07, 0.1), (0.0, 0.11)], fx, fz, fy - 0.74,
          M2["fan_paint"], segments=20)
    # Three thin pressed-steel blades, their cream paint gone dull with dust.
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        o = box("coffin_fan_blade", AREA, fx + 0.07, fx + 0.62, fz - 0.055, fz + 0.055, fy - 0.712, fy - 0.704,
                M2["fan_paint"], edge=0.002)
        c = Vector((fx, fz, fy - 0.708))
        o.matrix_world = (Matrix.Translation(c) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(0.12, 4, "X")
                          @ Matrix.Translation(-c) @ o.matrix_world)

    # The coffins. Inside, along the north wall on trestles, a Chinese one, its head to the door.
    trestle("coffin_trestle", -11.5, 68.0, f + 0.5)
    trestle("coffin_trestle", -9.8, 68.0, f + 0.5)
    chinese_coffin("coffin_chinese_a", -12.1, -9.95, 68.0, f + 0.5)
    collider("coffin_chinese_a", AREA, -12.15, -9.7, 67.55, 68.45, f, f + 1.4, "teak")
    # In the middle, a Khmer coffin painted white and dressed in gilt and silver paper, its lid
    # pushed a hand's width aside.
    trestle("coffin_trestle", -11.3, 69.75, f + 0.48)
    trestle("coffin_trestle", -9.7, 69.75, f + 0.48)
    khmer_coffin("coffin_khmer_open", -11.6, -9.4, 69.75, f + 0.48, M2["coffin_white"], m["gilt"], ajar=True)
    collider("coffin_khmer_open", AREA, -11.7, -9.3, 69.35, 70.3, f, f + 1.35, "teak")
    # Along the south wall, two Chinese coffins one on the other, the lower on blocks.
    for zz in (71.65, ):
        for xx in (-12.0, -10.4):
            box("coffin_block", AREA, xx - 0.12, xx + 0.12, zz - 0.3, zz + 0.3, f, f + 0.14, m["teak"], edge=0.006)
        top = chinese_coffin("coffin_chinese_b", -12.3, -10.1, zz, f + 0.14, w_foot=0.54, w_head=0.7)
        box("coffin_spacer", AREA, -12.0, -11.84, zz - 0.25, zz + 0.25, top - 0.06, top, m["teak"], edge=0.004)
        box("coffin_spacer", AREA, -10.6, -10.44, zz - 0.25, zz + 0.25, top - 0.06, top, m["teak"], edge=0.004)
        chinese_coffin("coffin_chinese_c", -12.25, -10.15, zz, top, w_foot=0.52, w_head=0.68)
        collider("coffin_chinese_bc", AREA, -12.35, -9.9, zz - 0.42, zz + 0.42, f, top + 0.9, "teak")
    # Raw pine boards for the next one, leaning on the back wall; the bench, the tools, the sawdust.
    for k in range(7):
        zz = 66.9 + k * 0.16
        o = box("coffin_board_raw", AREA, x0 + t + 0.03, x0 + t + 0.06, zz, zz + 0.14, f, f + 2.2, M2["pine"], edge=0.004)
        c = Vector((x0 + t + 0.05, zz, f))
        o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(-0.14 - 0.01 * (k % 3), 4, "Y") @ Matrix.Translation(-c) @ o.matrix_world
    collider("coffin_boards", AREA, x0 + t, x0 + t + 0.45, 66.85, 68.05, f, f + 2.2, "teak")
    bx0, bx1, bz0, bz1 = x0 + t + 0.02, x0 + t + 0.68, 68.35, 70.15
    box("coffin_bench_top", AREA, bx0, bx1, bz0, bz1, f + 0.8, f + 0.86, M2["pine"], edge=0.006)
    for xx in (bx0 + 0.05, bx1 - 0.05):
        for zz in (bz0 + 0.06, bz1 - 0.06):
            box("coffin_bench_leg", AREA, xx - 0.035, xx + 0.035, zz - 0.035, zz + 0.035, f, f + 0.8, m["teak"], edge=0.004)
    box("coffin_bench_rail", AREA, bx0 + 0.02, bx1 - 0.02, bz0 + 0.04, bz1 - 0.04, f + 0.16, f + 0.2, m["teak"], edge=0.003)
    collider("coffin_bench", AREA, bx0, bx1, bz0, bz1, f, f + 0.86, "teak")
    W.model("hand_plane_no4", bx0 + 0.3, 68.8, f + 0.86, rot=80, name="coffin_bench_plane", height=0.11)
    W.model("handsaw_wood", bx0 + 0.36, 69.55, f + 0.86, rot=95, name="coffin_bench_saw", height=0.03)
    W.model("wooden_hammer_01", bx0 + 0.22, 69.95, f + 0.86, rot=40, name="coffin_bench_hammer", height=0.05)
    for k in range(5):
        a = k * 1.7
        W.quad(f"coffin_sawdust_{k}", (bx0 + 0.1 + 0.08 * math.cos(a) - 0.22, bz0 + 0.3 + k * 0.28 - 0.18, f + 0.003),
               (bx0 + 0.1 + 0.08 * math.cos(a) + 0.22, bz0 + 0.3 + k * 0.28 + 0.18, f + 0.003), M2["sawdust"])
    # The red floor altar of the shop's earth god in the back corner, its bulb never off.
    ax0, ax1, az0, az1 = x0 + t + 0.02, x0 + t + 0.5, 70.75, 71.15 - 0.0
    box("coffin_altar_base", AREA, ax0, ax1, az0 - 0.25, az1 + 0.0, f, f + 0.55, M2["red_paint"], edge=0.01)
    box("coffin_altar_house", AREA, ax0 + 0.02, ax0 + 0.36, az0 - 0.18, az1 - 0.06, f + 0.55, f + 0.98, M2["red_paint"], edge=0.008)
    prism("coffin_altar_roof", [(ax0, az0 - 0.24, f + 0.98), (ax0, az1, f + 0.98), (ax0, (az0 - 0.24 + az1) / 2, f + 1.12)],
          [(ax0 + 0.42, az0 - 0.24, f + 0.98), (ax0 + 0.42, az1, f + 0.98), (ax0 + 0.42, (az0 - 0.24 + az1) / 2, f + 1.12)],
          m["gilt"])
    box("coffin_altar_niche", AREA, ax0 + 0.355, ax0 + 0.365, az0 - 0.12, az1 - 0.12, f + 0.6, f + 0.9, m["ink"])
    lathe("coffin_altar_bulb", AREA, [(0.0, 0.0), (0.018, 0.01), (0.022, 0.035), (0.012, 0.055), (0.0, 0.06)],
          ax0 + 0.42, (az0 + az1) / 2 - 0.12, f + 0.55, M2["altar_bulb"], segments=12)
    lathe("coffin_altar_urn", AREA, [(0.0, 0.0), (0.05, 0.0), (0.065, 0.04), (0.06, 0.08), (0.0, 0.08)], ax0 + 0.42,
          az0 - 0.15, f + 0.55, m["brass"], segments=16)
    for k in range(3):
        tube("coffin_altar_incense", AREA, [(ax0 + 0.42 + 0.012 * k, az0 - 0.15, f + 0.62),
                                            (ax0 + 0.42 + 0.02 * k, az0 - 0.15 + 0.01 * k, f + 0.82)], 0.0018, m["thread_red"], sides=4)
    W.model("food_pomegranate_01", ax0 + 0.42, az1 - 0.02, f + 0.55, rot=30, name="coffin_altar_fruit", height=0.07)
    empty("light_flame_coffin_altar", AREA, (ax0 + 0.55, (az0 + az1) / 2, f + 0.75), radius=2.8, intensity=0.95)
    collider("coffin_altar", AREA, ax0, ax1, az0 - 0.25, az1, f, f + 1.12, "teak")
    # Funeral goods on shelves along the north wall, by the door: white mourning cloth,
    # incense and candles, joss paper, urns and brass.
    sx0, sx1 = -9.55, -7.65
    sz0, sz1 = z0 + t, z0 + t + 0.42
    tiers = (0.18, 0.62, 1.06, 1.5)
    shelves("coffin_shelf", sx0, sx1, sz0, sz1, f, tiers, True, (sx0 + 0.03, (sx0 + sx1) / 2, sx1 - 0.03))
    y = [f + h for h in tiers]
    robe_stack("coffin_shelf_cloth", sx0 + 0.3, sz0 + 0.2, y[0], 5, w=0.42, d=0.3, h=0.06, mat=m["white_cloth"])
    robe_stack("coffin_shelf_cloth", sx0 + 0.78, sz0 + 0.2, y[0], 4, w=0.42, d=0.3, h=0.06, mat=m["white_cloth"])
    for k in range(3):
        xx = sx1 - 0.5 + k * 0.14
        tube("coffin_shelf_bolt", AREA, [(xx, sz0 + 0.03, y[0] + 0.06), (xx, sz0 + 0.39, y[0] + 0.06)], 0.06,
             m["white_cloth"], sides=14)
    for k, xx in enumerate((sx0 + 0.25, sx0 + 0.6, sx0 + 0.95, sx0 + 1.3)):
        incense_bundles(f"coffin_shelf_incense_{k}", xx, sz0 + 0.2, y[1], n_low=3, along="z", length=0.3)
    for k, xx in enumerate((sx0 + 1.55, sx0 + 1.7)):
        candle_bundle(f"coffin_shelf_candles_{k}", xx, sz0 + 0.15, y[1], h=0.26)
    for k, xx in enumerate((sx0 + 0.2, sx0 + 0.45, sx0 + 0.7)):
        joss_stack(f"coffin_shelf_joss_{k}", xx, sz0 + 0.21, y[2], n=5 + k % 2)
    urn("coffin_shelf_urn", sx0 + 1.05, sz0 + 0.21, y[2], 0.3)
    urn("coffin_shelf_urn", sx0 + 1.45, sz0 + 0.21, y[2], 0.26, mat=m["brass"])
    W.model("ceramic_vase_02", sx0 + 0.35, sz0 + 0.21, y[3], name="coffin_shelf_vase", height=0.3)
    W.model("brass_vase_02", sx0 + 0.85, sz0 + 0.21, y[3], name="coffin_shelf_brass", height=0.26)
    W.model("brass_candleholders", sx0 + 1.4, sz0 + 0.21, y[3], rot=90, name="coffin_shelf_candleholders", height=0.18)
    # Paper money and joss paper in open cartons on the floor below.
    W.model("wooden_crate_01", -8.2, z0 + t + 0.75, f, rot=90, name="coffin_crate", height=0.36)
    joss_stack("coffin_crate_joss", -8.2, z0 + t + 0.75, f + 0.36, n=4)
    # The shopkeeper's table by the south pier, his chair, his tea; the photograph above.
    W.model("small_wooden_table_01", -8.1, 71.6, f, rot=0, name="coffin_owner_table", height=0.72)
    W.model("tea_set_01", -8.1, 71.6, f + 0.72, rot=20, name="coffin_owner_tea", height=0.12)
    W.model("painted_wooden_chair_02", -8.75, 71.75, f, rot=-80, name="coffin_owner_chair", height=0.9)
    collider("coffin_owner_table", AREA, -8.45, -7.75, 71.25, 71.95, f, f + 0.74, "teak")
    pw, ph = 0.62, 0.62 * 1024 / 1280
    px, py = -10.9, f + 1.55
    picture("coffin_canton_photo", "z", z1 - t - 0.012, px, py, pw, ph, M2["canton"], facing=-1)
    for (a, b, c0, c1) in ((px - pw / 2 - 0.04, px + pw / 2 + 0.04, py - 0.04, py), (px - pw / 2 - 0.04, px + pw / 2 + 0.04, py + ph, py + ph + 0.04),
                           (px - pw / 2 - 0.04, px - pw / 2, py, py + ph), (px + pw / 2, px + pw / 2 + 0.04, py, py + ph)):
        box("coffin_canton_frame", AREA, a, b, z1 - t - 0.03, z1 - t - 0.008, c0, c1, m["ink"], edge=0.003)
    # Out front under the awning: a Chinese coffin on trestles for the road to see, and the
    # red joss burner by the door.
    FILL_Y[0] = g + 0.05
    trestle("coffin_front_trestle", -6.2, 67.6, g + 0.55, along="x", span=0.62)
    trestle("coffin_front_trestle", -6.2, 69.2, g + 0.55, along="x", span=0.62)
    chinese_coffin("coffin_chinese_front", -6.2 - 1.15, -6.2 + 1.15, 68.4, g + 0.55, turn=90)
    collider("coffin_front", AREA, -6.65, -5.75, 67.15, 69.65, g, g + 1.45, "teak")
    burner_x, burner_z = -6.7, 71.4
    lathe("coffin_burner", AREA, [(0.0, 0.0), (0.16, 0.0), (0.17, 0.02), (0.17, 0.5), (0.15, 0.52), (0.0, 0.52)],
          burner_x, burner_z, g + 0.05, M2["burner"], segments=20)
    lathe("coffin_burner_ash", AREA, [(0.0, 0.5), (0.15, 0.5), (0.0, 0.505)], burner_x, burner_z, g + 0.05, M2["soot"], segments=16)
    collider("coffin_burner", AREA, burner_x - 0.18, burner_x + 0.18, burner_z - 0.18, burner_z + 0.18, g, g + 0.6, "stone")


# ------------------------------------------------------------------ the houses and the two shops
# (the houses: ep2_road_houses.py, Episode 1's colonial kit; the shops: ep2_road_shops.py,
# Episode 1's village shop builder)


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


# ------------------------------------------------------------------ the Neak Ta's banyan


def neakta_banyan():
    tx, tz = SHRINE_TREE
    tree = next((o for o in AREA.objects if o.name.startswith("banyan_") and o.get("foot")
                 and abs(o["foot"][0] - tx) < 0.01 and abs(o["foot"][2] - tz) < 0.01), None)
    if tree is not None:
        cx, cz = trunk_centre(tree, tx, tz)
        gy = H(cx, cz)
        for k, (dy, mat) in enumerate(((1.05, m["thread_red"]), (1.22, M2["band_yellow"]), (1.38, M2["band_white"]))):
            band_ring(f"neakta_band_{k}", tree, cx, cz, gy + dy, 0.12, mat)
    # The shrine at its foot toward the road: a small rendered plinth and a red house on it.
    sx, sz = tx - 2.2, tz + 0.4
    g = H(sx, sz) - 0.04
    box("neakta_plinth", AREA, sx - 0.32, sx + 0.32, sz - 0.4, sz + 0.4, g, g + 0.72, M2["render"], edge=0.015)
    box("neakta_ledge", AREA, sx - 0.45, sx - 0.3, sz - 0.42, sz + 0.42, g + 0.6, g + 0.66, M2["render"], edge=0.008)
    box("neakta_house", AREA, sx - 0.2, sx + 0.24, sz - 0.26, sz + 0.26, g + 0.72, g + 1.15, M2["red_paint"], edge=0.01)
    box("neakta_house_door", AREA, sx - 0.205, sx - 0.2, sz - 0.12, sz + 0.12, g + 0.74, g + 1.02, m["ink"])
    prism("neakta_roof", [(sx - 0.3, sz - 0.34, g + 1.15), (sx - 0.3, sz + 0.34, g + 1.15), (sx - 0.3, sz, g + 1.36)],
          [(sx + 0.32, sz - 0.34, g + 1.15), (sx + 0.32, sz + 0.34, g + 1.15), (sx + 0.32, sz, g + 1.36)], m["gilt"])
    collider("neakta_shrine", AREA, sx - 0.46, sx + 0.33, sz - 0.42, sz + 0.42, g, g + 1.36, "stone")
    # The offerings: a pot of incense stubs, a bunch of bananas, candles burnt down, a glass of water.
    lathe("neakta_incense_pot", AREA, [(0.0, 0.0), (0.06, 0.0), (0.075, 0.05), (0.07, 0.09), (0.0, 0.08)], sx - 0.38, sz,
          g + 0.66, m["brass"], segments=16)
    for k in range(9):
        a = k * 2.3
        tube("neakta_incense", AREA, [(sx - 0.38 + 0.03 * math.cos(a), sz + 0.03 * math.sin(a), g + 0.72),
                                      (sx - 0.38 + 0.035 * math.cos(a), sz + 0.035 * math.sin(a), g + 0.82 + 0.06 * (k % 3))],
             0.0018, m["thread_red"], sides=4)
    W.model("bananas", sx - 0.38, sz - 0.25, g + 0.66, rot=80, name="neakta_bananas", height=0.08)
    candle_bundle("neakta_candles", sx - 0.36, sz + 0.26, g + 0.66, h=0.1)
    lathe("neakta_water", AREA, [(0.0, 0.0), (0.025, 0.0), (0.028, 0.08), (0.0, 0.08)], sx - 0.36, sz + 0.12, g + 0.66,
          m["glass"], segments=12)
    empty("light_flame_neakta", AREA, (sx - 0.5, sz + 0.26, g + 0.85), radius=2.4, intensity=0.75)


# ------------------------------------------------------------------ real signs along the road


def roadside_signs():
    # The minefield's warning at the forest's edge, a red stake line running off into the trees.
    x, z = MINES
    g = H(x, z) - 0.3
    cylinder("mines_post", AREA, x + 0.06, z, g, g + 1.75, 0.04, m["bark"], verts=8)
    sw, sh = 0.46, 0.46 * 256 / 240
    box("mines_board", AREA, x + 0.01, x + 0.03, z - sw / 2, z + sw / 2, g + 1.15, g + 1.15 + sh, m["iron"])
    picture("mines_face", "x", x + 0.008, z, g + 1.15, sw, sh, M2["mines"], facing=-1)
    stakes = [(x + 0.4, z - 2.0), (x + 1.3, z - 3.6), (x + 2.6, z - 4.4), (x + 0.6, z + 2.1), (x + 1.8, z + 3.9)]
    tops = []
    for k, (sx, sz) in enumerate(stakes):
        gy = H(sx, sz) - 0.15
        cylinder(f"mines_stake_{k}", AREA, sx, sz, gy, gy + 0.95, 0.025, M2["stake_red"], verts=6)
        tops.append((sx, sz, gy + 0.85))
    for a, b in zip([tops[3], (x + 0.06, z, g + 1.1)] + tops[:2], [(x + 0.06, z, g + 1.1), tops[0]] + tops[1:3]):
        W.sag_wire("mines_tape", a, b, 0.12, M2["tape_red"], r=0.008)
    # The km stone on the west verge, its face to the travellers coming up from the south.
    mx, mz = MILESTONE
    g = H(mx, mz) - 0.06
    mw, mh = 0.5, 0.5 * 713 / 595
    box("milestone_plinth", AREA, mx - 0.34, mx + 0.34, mz - 0.2, mz + 0.2, g - 0.1, g + 0.1, m["concrete"], edge=0.015)
    outline = []
    rect_h = mh - mw / 2
    for k in range(13):                 # up the right side, round the top, down the left
        a = math.pi * k / 12
        outline.append((mx + math.cos(a) * mw / 2, g + 0.1 + rect_h + math.sin(a) * mw / 2))
    outline = [(mx + mw / 2, g + 0.1)] + outline + [(mx - mw / 2, g + 0.1)]
    zf, zb = mz + 0.11, mz - 0.11
    body = prism("milestone_body", [(px, zb, py) for px, py in outline], [(px, zf - 0.004, py) for px, py in outline],
                 M2["milestone_paint"])
    # The face is the photograph, on a fan of the same outline, read from the south (+z).
    verts = [(px, zf, py) for px, py in outline]
    uvs_v = [(1 - (px - (mx - mw / 2)) / mw, (py - (g + 0.1)) / mh) for px, py in outline]
    faces = [tuple(range(len(verts)))]
    face = mesh_object("milestone_face", AREA, verts, faces, M2["milestone"])
    layer = face.data.uv_layers.new(name="UVMap")
    poly = face.data.polygons[0]
    for li, vi in zip(poly.loop_indices, poly.vertices):
        layer.data[li].uv = uvs_v[vi]
    if poly.normal.y < 0:
        face.data.flip_normals()
    collider("milestone", AREA, mx - 0.34, mx + 0.34, mz - 0.2, mz + 0.2, g - 0.1, g + 0.1 + mh, "stone")
    # The land-for-sale board on the empty plot by the banyan, phone numbers and all.
    lx, lz = LAND_SIGN
    g = H(lx, lz) - 0.25
    lw, lh = 1.25, 1.25 * 1920 / 3188
    for dz in (-lw / 2 + 0.08, lw / 2 - 0.08):
        cylinder("land_sign_post", AREA, lx + 0.05, lz + dz, g, g + 1.0 + lh, 0.025, M2["galv"], verts=8)
    box("land_sign_board", AREA, lx + 0.0, lx + 0.02, lz - lw / 2, lz + lw / 2, g + 0.95, g + 0.95 + lh, m["iron"])
    picture("land_sign_face", "x", lx - 0.002, lz, g + 0.95, lw, lh, M2["land"], facing=-1)
    collider("land_sign", AREA, lx - 0.05, lx + 0.1, lz - lw / 2, lz + lw / 2, g, g + 1.0 + lh, "teak")


# ------------------------------------------------------------------ service wires off the poles


def service_wires(shop_drops):
    """Drop wires from the nearest pole's middle insulator (ep2_area_road.power_line) to the
    coffin shop, the lit house and each shop's roof insulator, as Episode 1's village road
    runs them."""
    pins = [(z, Vector(p)) for (_x, z), p in zip(POLES, POLE_PINS)]

    def pin(z):
        return min(pins, key=lambda zp: abs(zp[0] - z))[1]

    ends = [("coffin", (COFFIN[1] - 0.1, COFFIN[3] - 0.4, FILL + 0.16 + 3.45)),
            ("home_west", (HOME_W[1] + 0.05, HOME_W[3] - 0.3, FILL + 2.25 + 2.3))]
    ends += [(f"shop_{k}", tuple(ins)) for k, ins in enumerate(shop_drops)]
    for name, end in ends:
        a = pin(end[1])
        span = (Vector(end) - a).length
        W.sag_wire(f"service_wire_{name}", tuple(a), end, 0.25 + 0.03 * span, W.SM["wire"], r=0.006)
    # The abandoned house's line was cut long ago: it hangs from the pole into the weeds.
    a = tuple(pin(HOME_E[2] + 2.0))
    mid = (6.6, 76.8, 2.2)
    end = (7.4, 76.4, H(7.4, 76.4) - 0.01)
    tube("service_wire_cut", AREA, [a, mid, end], 0.006, W.SM["wire"], sides=5)


# ------------------------------------------------------------------ places for the horror pass


def haunts():
    """Empties where a later pass can stage something (no ghosts yet): ROAD.haunts in scenes.ts."""
    spots = [
        ("haunt_open_coffin", (-10.5, 69.75, FILL + 0.16 + 1.1), "the Khmer coffin with its lid pushed aside"),
        ("haunt_coffin_doorway", (-6.4, 69.5, FILL + 1.0), "the coffin shop's half-shuttered front, seen from the road"),
        ("haunt_lit_window", (HOME_W[1] + 0.2, 87.6, FILL + 2.25 + 1.3), "the lamp behind the shutters, upstairs"),
        ("haunt_dark_doorway", (HOME_E[0] + 0.3, 77.3, FILL + 2.1 + 1.0), "the abandoned house's doorway and its net"),
        ("haunt_under_house", (12.4, 77.4, FILL + 0.8), "the dark under the abandoned house"),
        ("haunt_neakta_banyan", (SHRINE_TREE[0] - 2.6, SHRINE_TREE[1] + 0.4, FILL + 1.0), "the Neak Ta's shrine under the banyan"),
        ("haunt_minefield", (MINES[0] + 2.4, MINES[1] - 1.5, 1.0), "the stake line into the trees"),
        ("haunt_under_bridge", (0.0, (BRIDGE[0] + BRIDGE[1]) / 2, -0.4), "the stream under the bridge"),
        ("haunt_road_south", (0.0, 120.0, 1.2), "down the road behind her, in the mist"),
        ("haunt_road_north", (0.0, -40.0, 1.2), "past the fallen tamarind, up the road"),
        ("haunt_banyan_behind_coffins", (-21.5, 69.8, 2.0), "the banyan over the coffin shop's roof"),
    ]
    for name, (x, z, y), note in spots:
        empty(name, AREA, (x, z, y), note=note)
