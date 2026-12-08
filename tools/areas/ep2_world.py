"""Shared building blocks for Episode 2's scene files (ep2_area_road.py, ep2_area_vault.py).

Everything is authored in the game's plan: Blender x = runtime X (east), Blender y = runtime Z
(south), z up; `finish` turns the world root half a turn about z, so with Babylon's glTF
import a point written (x, y, z) here stands at runtime (x, z, y). A turn, not a mirror: every
printed label, poster and photograph reads the right way round.

The props are the library's real things (art-source/library: the user's scans and Poly Haven
models) and Episode 1's kits (shop_goods, shop_fixtures); the few made here are built at
their real size from the library's photographed materials, never flat-coloured blocks.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from kit import (ROOT, box, collider, cylinder, empty, import_model, lathe, library_material, mesh_object,  # noqa: E501
                 plain, tube, world_uvs)
import village_nature as VN

AREA = None     # the scene's collection, set by the scene file
M = {}          # the scene's materials, set by the scene file
SM = None       # Episode 1's shop materials, once a shop has been built


# ------------------------------------------------------------------ nodes


def anchor(name, x, z, y=0.0):
    return empty(name, AREA, (x, z, y))


def adopt(root, objects):
    bpy.context.view_layer.update()
    for o in objects:
        w = o.matrix_world.copy()
        o.parent = root
        o.matrix_world = w
    return root


def usable(name, x, z, y, build):
    """An `interact_<name>` node at (x, z, y) holding whatever `build` makes."""
    before = set(AREA.objects)
    build()
    new = [o for o in AREA.objects if o not in before and not o.name.startswith("col_") and o.parent is None
           and not o.name.startswith("light_")]
    return adopt(anchor("interact_" + name, x, z, y), new)


def local_box(name, Mx, x0, x1, y0, y1, z0, z1, surface="teak"):
    t = Mx.translation
    return collider(name, AREA, t.x + x0, t.x + x1, t.y + y0, t.y + y1, t.z + z0, t.z + z1, surface)


def pickup(name, x, z, y, sx, sz, sy):
    """An invisible pick volume round a small thing (a key on a nail), never outlined."""
    mat = bpy.data.materials.get("M_ep2_pickup") or plain("M_ep2_pickup", (0, 0, 0), alpha=0.0)
    return box(name, AREA, x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, y - sy / 2, y + sy / 2, mat)


# ------------------------------------------------------------------ simple surfaces


def quad(name, a, b, mat):
    (x0, z0, y), (x1, z1, _y) = a, b
    o = mesh_object(name, AREA, [(x0, z0, y), (x1, z0, y), (x1, z1, y), (x0, z1, y)], [(0, 1, 2, 3)], mat)
    return o


def quad_x(name, x, lo, hi, mat, facing=1):
    """A vertical quad in the plane x, from (z, y) `lo` to `hi`, its face toward +x or -x,
    UVs 0-1 reading left to right as seen from the side it faces."""
    (z0, y0), (z1, y1) = lo, hi
    if facing < 0:
        verts = [(x, z1, y0), (x, z0, y0), (x, z0, y1), (x, z1, y1)]
    else:
        verts = [(x, z0, y0), (x, z1, y0), (x, z1, y1), (x, z0, y1)]
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    return mesh_object(name, AREA, verts, [(0, 1, 2, 3)], mat, uvs=uvs)


def disc(name, centre, r, thickness, mat, axis="z", segs=20):
    x, z, y = centre
    o = cylinder(name, AREA, x, z, y - thickness / 2, y + thickness / 2, r, mat, verts=segs)
    if axis in ("x", "y"):
        c = Vector(centre)
        turn = Matrix.Rotation(math.pi / 2, 4, "Y" if axis == "x" else "X")
        o.matrix_world = Matrix.Translation(c) @ turn @ Matrix.Translation(-c) @ o.matrix_world
    return o


def jitter(o, amount, rng):
    for v in o.data.vertices:
        v.co += Vector(rng.normal(0, amount / 3, 3))


def puddle(name, x, z, rx, rz, y, mat, rng, segs=18):
    """Standing water, its edge as uneven as the rut it fills."""
    verts = [(x, z, y)]
    for k in range(segs):
        a = k * math.tau / segs
        w = 1 + 0.18 * math.sin(3 * a + rng.uniform(0, 6)) + rng.normal(0, 0.05)
        verts.append((x + rx * w * math.cos(a), z + rz * w * math.sin(a), y))
    faces = [(0, 1 + k, 1 + (k + 1) % segs) for k in range(segs)]
    return mesh_object(name, AREA, verts, faces, mat)


def sag_wire(name, a, b, sag, mat, n=12, r=0.006):
    a, b = Vector(a), Vector(b)
    pts = []
    for k in range(n + 1):
        t = k / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(tuple(p))
    return tube(name, AREA, pts, r, mat, sides=5)


# ------------------------------------------------------------------ timber building


def deck(name, x0, x1, z0, z1, yb, yt, mat, along_x=True, width=0.18, rng=None):
    """A plank floor: boards with hairline gaps, each a few millimetres proud of the next."""
    rng = rng or np.random.default_rng(len(name))
    span0, span1 = (z0, z1) if along_x else (x0, x1)
    n = max(1, int((span1 - span0) / width))
    w = (span1 - span0) / n
    out = []
    for k in range(n):
        a, b = span0 + k * w + 0.003, span0 + (k + 1) * w - 0.003
        top = yt - abs(rng.normal(0, 0.002))
        if along_x:
            out.append(box(name, AREA, x0, x1, a, b, yb, top, mat, edge=0.003))
        else:
            out.append(box(name, AREA, a, b, z0, z1, yb, top, mat, edge=0.003))
    return out


def board_wall(name, a, b, floor, height, mat, openings=(), width=0.2, thick=0.025):
    """Vertical boards from a to b (x, z), gapped round `openings` (s0, s1, h0, h1): s along the
    wall in world units, h above the floor. A top plate and a sill rail tie them."""
    (ax, az), (bx, bz) = a, b
    along_x = abs(bx - ax) > abs(bz - az)
    s0, s1 = (min(ax, bx), max(ax, bx)) if along_x else (min(az, bz), max(az, bz))
    fixed = az if along_x else ax
    n = max(1, int((s1 - s0) / width))
    w = (s1 - s0) / n
    for k in range(n):
        c0, c1 = s0 + k * w + 0.004, s0 + (k + 1) * w - 0.004
        mid = (c0 + c1) / 2
        spans = [(0.0, height)]
        for o0, o1, h0, h1 in openings:
            if o0 < mid < o1:
                nxt = []
                for p0, p1 in spans:
                    if h0 > p0:
                        nxt.append((p0, min(p1, h0)))
                    if h1 < p1:
                        nxt.append((max(p0, h1), p1))
                spans = [s for s in nxt if s[1] - s[0] > 0.02]
        for p0, p1 in spans:
            if along_x:
                box(name, AREA, c0, c1, fixed - thick / 2, fixed + thick / 2, floor + p0, floor + p1, mat, edge=0.003)
            else:
                box(name, AREA, fixed - thick / 2, fixed + thick / 2, c0, c1, floor + p0, floor + p1, mat, edge=0.003)
    for h0, h1 in ((height - 0.1, height), (-0.02, 0.08)):
        if along_x:
            box(name + "_plate", AREA, s0, s1, fixed - 0.05, fixed + 0.05, floor + h0, floor + h1, mat, edge=0.005)
        else:
            box(name + "_plate", AREA, fixed - 0.05, fixed + 0.05, s0, s1, floor + h0, floor + h1, mat, edge=0.005)
    # Frames round the openings.
    for o0, o1, h0, h1 in openings:
        for s in (o0, o1):
            if along_x:
                box(name + "_jamb", AREA, s - 0.04, s + 0.04, fixed - 0.045, fixed + 0.045, floor + h0, floor + h1, mat, edge=0.004)
            else:
                box(name + "_jamb", AREA, fixed - 0.045, fixed + 0.045, s - 0.04, s + 0.04, floor + h0, floor + h1, mat, edge=0.004)
        for h in ((h0 - 0.05, h0) if h0 > 0.05 else ()), (h1, h1 + 0.05):
            if not h:
                continue
            if along_x:
                box(name + "_head", AREA, o0 - 0.05, o1 + 0.05, fixed - 0.05, fixed + 0.05, floor + h[0], floor + h[1], mat, edge=0.004)
            else:
                box(name + "_head", AREA, fixed - 0.05, fixed + 0.05, o0 - 0.05, o1 + 0.05, floor + h[0], floor + h[1], mat, edge=0.004)


def _turn(o, hinge, angle):
    h = Vector(hinge)
    o.matrix_world = Matrix.Translation(h) @ Matrix.Rotation(angle, 4, "Z") @ Matrix.Translation(-h) @ o.matrix_world


def shutters(name, where, y0, y1, mat, axis="z", open_deg=60, out=1):
    """Two board leaves hinged at the window's sides, swung out by open_deg (`out`: which way
    is outside, +1 or -1 along the wall's normal)."""
    fixed, s0, s1 = where
    half = (s1 - s0) / 2
    for side, hinge in ((-1, s0), (1, s1)):
        a, b = (hinge, hinge + half - 0.01) if side < 0 else (hinge - half + 0.01, hinge)
        if axis == "z":
            o = box(name, AREA, fixed - 0.015, fixed + 0.015, a, b, y0, y1, mat, edge=0.004)
            _turn(o, (fixed, hinge, 0), math.radians(open_deg) * side * out)
        else:
            o = box(name, AREA, a, b, fixed - 0.015, fixed + 0.015, y0, y1, mat, edge=0.004)
            _turn(o, (hinge, fixed, 0), -math.radians(open_deg) * side * out)


def tin_roof(name, x0, x1, z0, z1, eave, ridge, tin, timber):
    """A gable of corrugated iron, the ridge along z, on rafters and purlins, a ridge cap."""
    import taxi_roadside_details as TRD

    xc = (x0 + x1) / 2
    for a, b, ya, yb in ((x0, xc + 0.04, eave, ridge), (xc - 0.04, x1, ridge, eave)):
        bm = bmesh.new()
        TRD._corrugated_sheet_bm(bm, a, b, z0, z1, ya, yb, waves=int((z1 - z0) / 0.076), amp=0.016, thick=0.004)
        TRD._bm_obj(name, bm, tin, AREA, world_uvs_fn=world_uvs)
    cap = [(xc - 0.16, z0, ridge - 0.05), (xc, z0, ridge + 0.04), (xc + 0.16, z0, ridge - 0.05)]
    for k in range(len(cap) - 1):
        a, b = cap[k], cap[k + 1]
        mesh_object(name + "_cap", AREA, [a, b, (b[0], z1, b[2]), (a[0], z1, a[2])], [(0, 1, 2, 3)], tin)
    for z in np.linspace(z0 + 0.3, z1 - 0.3, max(2, int((z1 - z0) / 0.9))):
        for a, ya in ((x0 + 0.3, eave), (x1 - 0.3, eave)):
            tube(name + "_rafter", AREA, [(a, z, ya - 0.08), (xc, z, ridge - 0.1)], 0.04, timber, sides=4)
    for t in (0.25, 0.55, 0.85):
        for a in (x0, x1):
            px = a + (xc - a) * t
            py = eave + (ridge - eave) * t - 0.07
            box(name + "_purlin", AREA, px - 0.03, px + 0.03, z0, z1, py - 0.04, py, timber, edge=0.004)


def gable_boards(name, x0, x1, z0, z1, eave, ridge, mat, width=0.2):
    xc = (x0 + x1) / 2
    for z in (z0, z1):
        x = x0
        while x < x1 - 0.01:
            c = min(x + width, x1)
            mid = (x + c) / 2
            top = eave + (ridge - eave) * (1 - abs(mid - xc) / (xc - x0)) - 0.06
            if top > eave + 0.02:
                box(name, AREA, x + 0.003, c - 0.003, z - 0.0125, z + 0.0125, eave - 0.1, top, mat, edge=0.003)
            x = c


def stair(name, bottom, top, ground_y, stringer, tread, open_z=None):
    """An outside stair rising from (x_b, z0..z1) at the ground to x_top at the floor `f`; its
    handrail on the open side `open_z` (z0 or z1)."""
    xb, z0, z1 = bottom
    xt, f = top
    rise = f - ground_y
    n = max(3, round(rise / 0.21))
    run = (xb - xt)
    zc0, zc1 = min(z0, z1), max(z0, z1)
    for side in (zc0 + 0.04, zc1 - 0.04):
        tube(name + "_stringer", AREA, [(xb + 0.1, side, ground_y - 0.02), (xt, side, f - 0.05)], 0.05, stringer, sides=4)
    for k in range(n):
        t = (k + 0.5) / n
        x = xb - run * t
        y = ground_y + rise * (k + 1) / n
        box(name + "_tread", AREA, x - run / n * 0.62, x + run / n * 0.62, zc0 + 0.02, zc1 - 0.02, y - 0.04, y, tread, edge=0.004)
    # A handrail on the open side, on turned posts.
    oz = zc0 if open_z is None else open_z
    inward = 1 if abs(oz - zc0) < 1e-6 else -1
    rz = oz + inward * 0.03
    for t in (0.05, 0.5, 0.95):
        x = xb - run * t
        y = ground_y + rise * t
        box(name + "_post", AREA, x - 0.03, x + 0.03, rz - 0.03, rz + 0.03, y - 0.1, y + 0.95, stringer, edge=0.004)
    tube(name + "_rail", AREA, [(xb, rz, ground_y + 0.95), (xt, rz, f + 0.95)], 0.025, stringer, sides=6)
    # What she walks on: one ramp the length of the flight.
    ramp = mesh_object("col_" + name + "_ramp", AREA, [(xb + 0.35, zc0, ground_y + 0.02), (xt, zc0, f + 0.01),
                                                         (xt, zc1, f + 0.01), (xb + 0.35, zc1, ground_y + 0.02)],
                       [(0, 3, 2, 1)])
    ramp["surface"] = "teak"
    ramp.hide_render = True
    collider(name + "_side", AREA, xt, xb + 0.2, min(oz, oz - inward * 0.06), max(oz, oz - inward * 0.06),
             ground_y - 0.2, f + 1.0, "teak")


# ------------------------------------------------------------------ the library's things


def scan_src(key):
    objs = VN.import_scan(key)
    meshes = [o for o in objs.values() if o.type == "MESH"]
    return max(meshes, key=lambda o: len(o.data.polygons))


def put_scan(key, x, z, y, yaw=0.0, height=None, name=None):
    """A linked copy of one of the user's scans standing on y, scaled to `height` if given."""
    src = scan_src(key)
    s = 1.0
    if height:
        s = height / max(src.dimensions.z, 1e-3)
    o = VN.put(AREA, src, x, z, None, yaw, s, sink=0.0, z=y)
    o.name = name or ("prop_" + key)
    return o


def model(model_id, x, z, y, rot=0.0, name=None, scale=1.0, height=None, swap=None):
    """A Poly Haven model from the library under an empty, standing on y."""
    o = import_model(AREA, model_id, (x, z, y), rot, name=name or ("prop_" + model_id), collide=False, scale=scale,
                     swap=swap)
    bpy.context.view_layer.update()
    pts = [c.matrix_world @ Vector(v) for c in o.children_recursive if c.type == "MESH" for v in c.bound_box]
    if pts:
        low = min(p.z for p in pts)
        tall = max(p.z for p in pts) - low
        if height and tall > 1e-3:
            k = height / tall
            o.scale = (scale * k,) * 3
            bpy.context.view_layer.update()
            pts = [c.matrix_world @ Vector(v) for c in o.children_recursive if c.type == "MESH" for v in c.bound_box]
            low = min(p.z for p in pts)
        o.location.z += y - low
    return o


def oil_lamp(name, at, mat_unused=None, height=0.34):
    x, z, y = at
    return model("vintage_oil_lamp", x, z, y, 0, name=name, height=height)


def open_book(name, at, width, m):
    """An exercise book left open: soft card cover, two page blocks bowed to the spine, a pen."""
    x, z, y = at
    half = width / 2
    box(name + "_cover", AREA, x - half - 0.004, x + half + 0.004, z - 0.128, z + 0.128, y, y + 0.002, m["cover_blue"], edge=0.001)
    for side in (-1, 1):
        a, b = (x - half, x - 0.004) if side < 0 else (x + 0.004, x + half)
        o = box(name + "_pages", AREA, a, b, z - 0.122, z + 0.122, y + 0.002, y + 0.009, m["paper"], edge=0.001)
        _tilt = Matrix.Rotation(-0.035 * side, 4, "Y")
        c = Vector((x, z, y))
        o.matrix_world = Matrix.Translation(c) @ _tilt @ Matrix.Translation(-c) @ o.matrix_world
        # Ruled ink lines and entries down the page.
        for k in range(9):
            lz = z - 0.1 + k * 0.024
            w = (b - a) * (0.55 + 0.4 * ((k * 7919) % 10) / 10)
            box(name + "_ink", AREA, a + 0.012, a + 0.012 + w - 0.03, lz, lz + 0.0016, y + 0.0095, y + 0.0098, m["ink"])
    cylinder(name + "_pen", AREA, x + half + 0.04, z, y + 0.004, y + 0.0045, 0.004, m["cover_blue"], verts=8)
    pen = tube(name + "_pen", AREA, [(x + half + 0.03, z - 0.07, y + 0.004), (x + half + 0.06, z + 0.07, y + 0.004)], 0.0042,
               m["cover_blue"], sides=8)
    return pen


# ------------------------------------------------------------------ the family house's rooms


def hearth_patch(name, x, z, rx, rz, g, seed):
    """A low, lobed patch of trodden, sooty earth: flat round the middle (pots stand on it at
    g + 0.03), sloping out to a ragged rim sunk under the ground, so it has no edge of its own."""
    if "hearth" not in M:
        M["hearth"] = library_material("burned_ground_01", "M_ep2_road_hearth", tint=(0.42, 0.4, 0.37), tile=1.4)
    ph = np.random.default_rng(seed).uniform(0, math.tau, 4)
    segs = 40
    rings = [(0.45, 0.03), (0.8, 0.028), (0.92, 0.0), (1.0, -0.06)]
    verts = [(x, z, g + 0.03)]
    for frac, dy in rings:
        for j in range(segs):
            a = j * math.tau / segs
            w = 1.0 + 0.12 * math.sin(2 * a + ph[0]) + 0.07 * math.sin(3 * a + ph[1]) + 0.04 * math.sin(7 * a + ph[2])
            # the rim frays more than the trodden middle
            w += (frac - 0.45) * 0.12 * math.sin(11 * a + ph[3])
            verts.append((x + rx * w * frac * math.cos(a), z + rz * w * frac * math.sin(a), g + dy))
    faces = [(0, 1 + j, 1 + (j + 1) % segs) for j in range(segs)]
    for r in range(len(rings) - 1):
        a0, b0 = 1 + r * segs, 1 + (r + 1) * segs
        faces += [(a0 + j, b0 + j, b0 + (j + 1) % segs, a0 + (j + 1) % segs) for j in range(segs)]
    return mesh_object(name, AREA, verts, faces, M["hearth"])


def under_house(x0, x1, z0, z1, g, rng):
    """The open ground floor: a clay stove and its pots by the back posts, water jars at the
    stair foot, a bamboo platform to sit on, firewood, rice sacks, the family's motorbike."""
    m = M
    # The kitchen corner (south-west), on a hearth of beaten earth black with years of soot and
    # ash: worn into the ground round the stove, not laid on it as a slab.
    hearth_patch("kitchen_hearth", -14.9, 2.3, 0.85, 0.72, g, 5101)
    put_scan("clay_stove", -15.1, 2.3, g + 0.03, 0.4, 0.32, "kitchen_clay_stove")
    put_scan("cooking_pot", -14.6, 2.6, g + 0.03, 1.2, 0.2, "kitchen_pot")
    put_scan("kettle", -14.45, 1.95, g + 0.03, 2.1, 0.2, "kitchen_kettle")
    collider("kitchen_stove", AREA, -15.5, -14.7, 1.95, 2.7, g, g + 0.4, "stone")
    # A woodpile: four split logs on the earth and three nested in the grooves between them.
    for k in range(7):
        a = rng.uniform(-0.2, 0.2)
        row, j = (0, k) if k < 4 else (1, k - 4)
        zc = 0.5 + j * 0.092 + row * 0.046
        yc = g + 0.044 + row * 0.076
        tube("kitchen_firewood", AREA, [(-15.65, zc, yc), (-14.75, zc + a * 0.04, yc)], 0.045,
             m["bark"], sides=7)
    collider("kitchen_firewood", AREA, -15.7, -14.7, 0.3, 1.2, g, g + 0.3, "teak")
    # Water jars at the foot of the stair, a dipper on one lid.
    for k, (x, z, h) in enumerate([(-11.55, -3.3, 0.78), (-12.25, -3.35, 0.62), (-11.75, 2.45, 0.7)]):
        put_scan("water_jar", x, z, g, rng.uniform(0, 6), h, f"house_water_jar_{k}")
        collider(f"house_water_jar_{k}", AREA, x - 0.3, x + 0.3, z - 0.3, z + 0.3, g, g + h, "stone")
    put_scan("jar_plain", -14.6, -3.2, g, 0.3, 0.46, "house_jar")
    for k, (x, z, yaw) in enumerate([(-15.25, -2.6, 0.2), (-14.75, -2.75, -0.5)]):
        put_scan("rice_sack", x, z, g, yaw, 0.5, f"house_rice_sack_{k}")
    collider("house_rice_sacks", AREA, -15.6, -14.4, -3.15, -2.25, g, g + 0.55, "dirt")
    put_scan("basket_round", -15.35, -1.6, g, 0.0, 0.24, "house_basket")
    put_scan("winnowing_tray", -15.2, -0.75, g, 0.0, None, "house_winnowing_tray")
    put_scan("broom", -11.3, 1.6, g, 0.6, None, "house_broom")
    # A bamboo platform bed (kre) to sit on in the heat, and a krama left on it.
    bx0, bx1, bz0, bz1, by = -14.05, -12.9, -1.25, -0.25, g + 0.42
    for px in (bx0 + 0.05, bx1 - 0.05):
        for pz in (bz0 + 0.05, bz1 - 0.05):
            cylinder("kre_leg", AREA, px, pz, g, by - 0.04, 0.045, m["pole"], verts=8)
    for k in range(int((bz1 - bz0) / 0.045)):
        z = bz0 + 0.02 + k * 0.045
        tube("kre_slat", AREA, [(bx0, z, by), (bx1, z, by)], 0.019, m["pole"], sides=6)
    box("kre_krama", AREA, -13.7, -13.25, -0.95, -0.6, by + 0.02, by + 0.035, m["krama"], edge=0.004)
    collider("kre", AREA, bx0, bx1, bz0, bz1, g, by + 0.02, "teak")
    # The family's motorbike on its stand, under the floor out of the rain.
    if SM is not None:
        import shop_goods as G
        import shop_fixtures as F
        K = G.Kit(G.materials(SM))
        F.motorbike(K, G.T(0, 0, 0), paint="plastic_red")
        K.emit(AREA, "house_motorbike", Matrix.Translation((-13.0, 1.85, g)))
        collider("house_motorbike", AREA, -14.0, -12.0, 1.55, 2.15, g, g + 1.0, "teak")


def upper_room(x0, x1, z0, z1, f, rng):
    """Upstairs: the room the family slept in. Mats and pillows on the floor, a lacquered
    cabinet, clothes on a line, the cassette radio; on the west wall the altar, a small Buddha,
    brass candlesticks, an incense bowl and an oil lamp somebody has lit, and below the shelf
    on its nail, on a red thread, the brass key; beside it the photograph."""
    m = M
    # The altar shelf on carved brackets, a red cloth along its edge.
    ax = x0 + 0.03
    az0, az1 = -1.0, 0.2
    sy = f + 1.42
    box("altar_shelf", AREA, ax, ax + 0.36, az0, az1, sy - 0.035, sy, m["teak"], edge=0.006)
    for z in (az0 + 0.1, az1 - 0.1):
        tube("altar_bracket", AREA, [(ax, z, sy - 0.32), (ax + 0.05, z, sy - 0.2), (ax + 0.3, z, sy - 0.04)], 0.022,
             m["teak"], sides=5, radius_end=0.014)
    box("altar_cloth", AREA, ax + 0.34, ax + 0.36, az0 + 0.02, az1 - 0.02, sy - 0.16, sy - 0.01, m["lacquer"], edge=0.002)
    import sys
    sys.path.insert(0, os.path.join(ROOT, "tools", "ep2"))
    import pagoda_scans as SC
    SC.scan(AREA, "buddha_seated", "altar_buddha", height=0.34, at=(ax + 0.17, (az0 + az1) / 2, sy), yaw=math.pi / 2)
    model("brass_candleholders", ax + 0.2, az0 + 0.18, sy, 90, name="altar_candles", height=0.16)
    model("brass_vase_01", ax + 0.18, az1 - 0.16, sy, 90, name="altar_vase", height=0.17)
    lathe("altar_incense_bowl", AREA, [(0.0, 0.0), (0.045, 0.0), (0.06, 0.02), (0.065, 0.055), (0.058, 0.06), (0.0, 0.05)],
          ax + 0.27, az1 - 0.38, sy, m["brass"], segments=20)
    for k in range(5):
        a = k * 1.3
        tube("altar_incense", AREA, [(ax + 0.27 + 0.02 * math.cos(a), az1 - 0.38 + 0.02 * math.sin(a), sy + 0.05),
                                     (ax + 0.27 + 0.03 * math.cos(a), az1 - 0.38 + 0.03 * math.sin(a), sy + 0.13 + 0.02 * (k % 2))],
             0.0016, m["thread_red"], sides=4)
    lamp = oil_lamp("altar_oil_lamp", (ax + 0.22, az0 + 0.42, sy), height=0.26)
    empty("light_flame_altar", AREA, (ax + 0.22, az0 + 0.42, sy + 0.2), radius=4.6, intensity=1.6)
    # The key, on a nail under the shelf, on a red thread.
    kz, ky = -0.4, f + 1.18

    def key():
        tube("caretaker_key_nail", AREA, [(ax - 0.01, kz, ky + 0.06), (ax + 0.045, kz, ky + 0.065)], 0.0025, m["iron"], sides=5)
        loop = [(ax + 0.04, kz + 0.03 * math.cos(t), ky + 0.035 + 0.03 * math.sin(t)) for t in np.linspace(0, math.tau, 13)]
        tube("caretaker_key_thread", AREA, loop, 0.0018, m["thread_red"], sides=4)
        # An old Chinese padlock key: a bow ring, a long shank, a stepped bit.
        bow = [(ax + 0.045, kz + 0.013 * math.cos(t), ky + 0.0 + 0.013 * math.sin(t)) for t in np.linspace(0, math.tau, 13)]
        tube("caretaker_key_bow", AREA, bow, 0.0028, m["brass"], sides=6)
        tube("caretaker_key_shank", AREA, [(ax + 0.045, kz, ky - 0.013), (ax + 0.045, kz, ky - 0.095)], 0.0035, m["brass"], sides=8)
        box("caretaker_key_bit", AREA, ax + 0.042, ax + 0.048, kz, kz + 0.016, ky - 0.095, ky - 0.075, m["brass"])
        box("caretaker_key_tag", AREA, ax + 0.04, ax + 0.05, kz - 0.032, kz - 0.006, ky - 0.04, ky - 0.0, m["paper"])
        pickup("caretaker_key_pickup", ax + 0.08, kz, ky - 0.02, 0.16, 0.14, 0.24)
    usable("caretaker_key", ax + 0.045, kz, ky - 0.03, key)

    # The photograph, in its gilt plaster frame, south of the altar.
    def photo():
        p = model("fancy_picture_frame_01", x0 + 0.04, 1.15, f + 1.25, 90, name="family_photo_frame", height=0.46,
                  swap={"fancy_picture_frame_01_canvas": m["photo"]})
        for c in p.children_recursive:
            if c.type == "MESH" and any(s.material == m["photo"] for s in c.material_slots):
                uv = c.data.uv_layers.active.data
                us = [d.uv[0] for d in uv]
                vs = [d.uv[1] for d in uv]
                u0, u1, v0, v1 = min(us), max(us), min(vs), max(vs)
                for d in uv:
                    d.uv = (0.818 + (d.uv[0] - u0) / max(u1 - u0, 1e-6) * 0.166,
                            0.106 + (d.uv[1] - v0) / max(v1 - v0, 1e-6) * 0.824)
        tube("family_photo_nail", AREA, [(x0 - 0.01, 1.15, f + 1.75), (x0 + 0.04, 1.15, f + 1.755)], 0.0025, m["iron"], sides=5)
    usable("family_photo", x0 + 0.05, 1.15, f + 1.5, photo)

    # Sleeping mats unrolled along the south wall (woven rush, bound in cloth at the ends),
    # pillows and folded blankets; a spare mat folded and stood in the corner.
    for k, z in enumerate((1.95, 2.62)):
        box(f"room_mat_{k}", AREA, -15.45, -13.55, z - 0.31, z + 0.31, f + 0.001, f + 0.006, m["mat"], edge=0.002)
        for x in (-15.45, -13.6):
            box(f"room_mat_binding_{k}", AREA, x, x + 0.05, z - 0.31, z + 0.31, f + 0.001, f + 0.008, m["krama"], edge=0.002)
    put_scan("straw_mat", -15.55, -3.45, f, 0.0, None, "room_mat_folded")
    for k, (x, z) in enumerate([(-15.2, 1.95), (-15.2, 2.62)]):
        box(f"room_pillow_{k}", AREA, x - 0.12, x + 0.12, z - 0.24, z + 0.24, f + 0.02, f + 0.12, m["linen"], edge=0.035)
    box("room_blanket", AREA, -12.6, -12.2, 2.3, 2.75, f + 0.02, f + 0.11, m["sarong"], edge=0.02)
    # A rolled mat and a mosquito net bundled up in the corner.
    tube("room_rolled_mat", AREA, [(-11.55, -2.7, f + 0.07), (-11.55, -1.8, f + 0.07)], 0.07, m["mat"], sides=10)
    # The lacquered cabinet against the east wall, the radio on it.
    model("chinese_cabinet", x1 - 0.3, 1.7, f, -90, name="room_cabinet", height=1.55)
    collider("room_cabinet", AREA, x1 - 0.55, x1 - 0.02, 1.15, 2.25, f, f + 1.6, "teak")
    if SM is not None:
        import shop_goods as G
        import shop_fixtures as F
        K = G.Kit(G.materials(SM))
        F.radio(K, G.T(x1 - 0.3, 1.7, f + 1.56, yaw=math.pi), w=0.4)
        F.wall_clock(K, G.T(-14.0, z0 + 0.04, f + 1.85, yaw=math.pi / 2), r=0.13)
        K.emit(AREA, "room_goods", Matrix.Identity(4))
    model("vintage_suitcase", x1 - 0.4, -0.75, f, -90, name="room_suitcase", height=0.22)
    model("wooden_crate_02", -12.3, -3.35, f, 10, name="room_crate", height=0.38)
    collider("room_crate", AREA, -12.65, -11.95, -3.7, -3.0, f, f + 0.4, "teak")
    # Clothes on a line across the south-east corner: a sarong, a shirt, a krama.
    line = [(-15.7, 2.95, f + 1.75), (-14.35, 2.95, f + 1.75)]
    tube("room_clothes_line", AREA, line, 0.003, m["thread_red"], sides=4)
    for k, (t, mat, w, h) in enumerate([(0.2, m["sarong"], 0.45, 0.9), (0.55, m["linen"], 0.42, 0.62), (0.82, m["krama"], 0.3, 0.75)]):
        p = Vector(line[0]).lerp(Vector(line[1]), t)
        o = box(f"room_cloth_{k}", AREA, p.x - 0.012, p.x + 0.012, p.y - w / 2, p.y + w / 2, p.z - h, p.z, mat, edge=0.006)
        d = Vector(line[1]) - Vector(line[0])
        _turn(o, p, math.atan2(d.y, d.x) - math.pi / 2)
    return lamp


# ------------------------------------------------------------------ the pagoda's walls


def temple_wall(name, a, b, z, y, height, m, rng, thick=0.45):
    """Old brick under lime plaster, the plaster fallen in patches to the brick, a coping."""
    box(name + "_brick", AREA, a, b, z - thick / 2, z + thick / 2, y - 0.3, y + height, m["brick"], edge=0.01)
    x = a
    while x < b - 0.2:
        w = rng.uniform(0.8, 2.6)
        c = min(b, x + w)
        if rng.random() < 0.72:
            top = y + height - rng.uniform(0.0, 0.9) * (rng.random() < 0.4)
            bottom = y + rng.uniform(0.05, 0.6)
            for s in (-1, 1):
                box(name + "_plaster", AREA, x, c, z + s * thick / 2 - 0.012 * (s < 0), z + s * thick / 2 + 0.012 * (s > 0),
                    bottom, top, m["plaster"], edge=0.006)
        x = c
    box(name + "_coping", AREA, a, b, z - thick / 2 - 0.05, z + thick / 2 + 0.05, y + height, y + height + 0.09, m["plaster"], edge=0.02)
    box(name + "_coping_top", AREA, a, b, z - 0.14, z + 0.14, y + height + 0.09, y + height + 0.19, m["plaster"], edge=0.03)


def gate_pier(name, x, z, m):
    box(name, AREA, x - 0.32, x + 0.32, z - 0.32, z + 0.32, -0.3, 2.75, m["plaster"], edge=0.015)
    box(name + "_base", AREA, x - 0.38, x + 0.38, z - 0.38, z + 0.38, -0.3, 0.35, m["plaster"], edge=0.02)
    box(name + "_cap", AREA, x - 0.38, x + 0.38, z - 0.38, z + 0.38, 2.75, 2.88, m["plaster"], edge=0.02)
    lathe(name + "_finial", AREA, [(0.0, 0.0), (0.2, 0.0), (0.2, 0.08), (0.14, 0.12), (0.17, 0.24), (0.1, 0.36), (0.04, 0.56),
                                   (0.0, 0.66)], x, z, 2.88, m["plaster"], segments=16)


def iron_gate(name, x, z, width, height, m):
    """Two leaves of square iron bars between flat rails, chained and padlocked shut."""
    half = width / 2
    for side in (-1, 1):
        a, b = (x - half, x - 0.01) if side < 0 else (x + 0.01, x + half)
        for y in (0.12, height * 0.55, height - 0.06):
            box(name + "_rail", AREA, a, b, z - 0.02, z + 0.02, y - 0.03, y + 0.03, m["iron"], edge=0.003)
        for k in range(int((b - a) / 0.12) + 1):
            bx = a + 0.03 + k * 0.12
            if bx > b - 0.02:
                break
            box(name + "_bar", AREA, bx - 0.011, bx + 0.011, z - 0.011, z + 0.011, 0.05, height + 0.12, m["iron"], edge=0.002)
            lathe(name + "_spike", AREA, [(0.0, 0.0), (0.016, 0.0), (0.0, 0.07)], bx, z, height + 0.12, m["iron"], segments=6)
    # The chain round the meeting bars and the padlock hanging from it.
    for k in range(9):
        a = k * math.tau / 9
        c = Vector((x + 0.06 * math.cos(a), z + 0.05 * math.sin(a), 1.12 + 0.01 * (k % 2)))
        loop = [tuple(c + Vector((0.018 * math.cos(t) * math.cos(a + 1.57), 0.018 * math.cos(t) * math.sin(a + 1.57),
                                  0.011 * math.sin(t)))) for t in np.linspace(0, math.tau, 9)]
        tube(name + "_chain", AREA, loop, 0.004, m["steel"], sides=4)
    box(name + "_padlock", AREA, x - 0.035, x + 0.035, z + 0.05, z + 0.075, 0.93, 1.02, m["brass"], edge=0.004)
    tube(name + "_shackle", AREA, [(x - 0.022, z + 0.062, 1.02), (x - 0.022, z + 0.062, 1.06), (x, z + 0.062, 1.075),
                                   (x + 0.022, z + 0.062, 1.06), (x + 0.022, z + 0.062, 1.02)], 0.005, m["steel"], sides=6)


def stupa_silhouette(name, x, z, h, m):
    """An old family stupa seen over the wall: a stepped base, a bell, a ringed spire."""
    s = h / 4.0
    box(name + "_base", AREA, x - 0.9 * s, x + 0.9 * s, z - 0.9 * s, z + 0.9 * s, 0.0, 0.45 * s, m["plaster"], edge=0.02)
    box(name + "_step", AREA, x - 0.7 * s, x + 0.7 * s, z - 0.7 * s, z + 0.7 * s, 0.45 * s, 0.8 * s, m["plaster"], edge=0.02)
    lathe(name + "_bell", AREA, [(0.0, 0.0), (0.62 * s, 0.0), (0.66 * s, 0.25 * s), (0.6 * s, 0.7 * s), (0.42 * s, 1.0 * s),
                                 (0.2 * s, 1.12 * s), (0.0, 1.14 * s)], x, z, 0.8 * s, m["plaster"], segments=24)
    prof = [(0.0, 0.0)]
    for k in range(7):
        r = 0.2 * s * (1 - k / 7)
        prof += [(r, k * 0.26 * s), (r * 1.25, k * 0.26 * s + 0.08 * s), (r, k * 0.26 * s + 0.16 * s)]
    prof.append((0.0, 1.9 * s))
    lathe(name + "_spire", AREA, prof, x, z, 1.9 * s, m["plaster"], segments=16)


# ------------------------------------------------------------------ saving


def finish(area_name, stats=None, root_name=None):
    """Turns the world half a turn about z (runtime X = x, Z = y) and saves the .blend."""
    world = empty(root_name or (area_name.replace("ep2_area_", "") + "_axes"), AREA, (0, 0, 0))
    for o in list(AREA.objects):
        if o is not world and o.parent is None:
            o.parent = world
    world.rotation_euler = (0.0, 0.0, math.pi)
    path = os.path.join(ROOT, "art-source", "blender", "ep2", area_name + ".blend")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    tris = sum(len(o.data.polygons) for o in AREA.all_objects if o.type == "MESH" and o.data.users == 1)
    print(f"[{area_name}] saved {path}: {len(AREA.all_objects)} objects, {tris} unique faces", stats or "", flush=True)
