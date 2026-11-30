"""Floating houses of the Tonle Sap market (Episode 3, November 2026).

Each house stands on a raft: bundles of bamboo lashed side by side under bearers and a
plank deck, its edge beam scuffed by boats. Round posts carry a top plate; walls are
panels of woven bamboo or vertical planks with cover battens, cut for a door and windows
whose shutters hang from their head and are propped open on sticks. A shopfront opens a
whole side: a counter at waist height and the big shutter propped up as an awning. Roofs
are palm thatch on bamboo rafters with a ridge roll, old corrugated iron, or clay tiles
for the Chinese shop. Every walkable deck and wall gets a `col_` box.

Axes are the area's local axes (X east, Y north, Z up). Run inside Blender.
"""
import math

import numpy as np
from mathutils import Matrix, Vector

import building as B
from khmer import join
from kit import box, collider, mesh_object, tube


class MarketCtx(B.Ctx):
    pass


def raft(cx, name, x0, x1, y0, y1, z, bundles_along="x"):
    """Bamboo float bundles under bearers and a plank deck whose top is at z."""
    m, rng = cx.m, cx.rng
    parts = []
    if bundles_along == "x":
        n = max(2, int((y1 - y0) / 0.85))
        for k in range(n):
            y = y0 + (k + 0.5) * (y1 - y0) / n
            for j in range(7):
                a = j * math.tau / 7
                r = 0.06 if j else 0.0
                yy, zz = y + r * 2.2 * math.cos(a), z - 0.42 + r * 2.2 * math.sin(a)
                parts.append(tube(f"{name}_bamboo", cx.coll, [(x0 - 0.25, yy, zz), (x1 + 0.25, yy + rng.normal(0, .02), zz)],
                                  0.055, m["bamboo"], sides=7, metres_per_v=1.0))
            for t in np.linspace(x0, x1, max(2, int((x1 - x0) / 1.4) + 1)):
                parts.append(tube(f"{name}_lashing", cx.coll, [(t, y - 0.2, z - 0.3), (t, y + 0.2, z - 0.3)], 0.012,
                                  m["rope"], sides=5))
    else:
        n = max(2, int((x1 - x0) / 0.85))
        for k in range(n):
            x = x0 + (k + 0.5) * (x1 - x0) / n
            for j in range(7):
                a = j * math.tau / 7
                r = 0.06 if j else 0.0
                xx, zz = x + r * 2.2 * math.cos(a), z - 0.42 + r * 2.2 * math.sin(a)
                parts.append(tube(f"{name}_bamboo", cx.coll, [(xx, y0 - 0.25, zz), (xx + rng.normal(0, .02), y1 + 0.25, zz)],
                                  0.055, m["bamboo"], sides=7, metres_per_v=1.0))
    join(parts, f"{name}_floats")
    bearers = []
    for t in np.linspace(y0 + 0.1, y1 - 0.1, max(2, int((y1 - y0) / 1.2) + 1)):
        bearers.append(box(f"{name}_bearer", cx.coll, x0, x1, t - 0.06, t + 0.06, z - 0.24, z - 0.06, m["dark"]))
    join(bearers, f"{name}_bearers")
    box(f"{name}_deck", cx.coll, x0, x1, y0, y1, z - 0.06, z, m["deck"])
    collider(f"{name}_deck", cx.coll, x0, x1, y0, y1, z - 0.3, z)
    # Edge beams, rubbed pale where hulls bump them.
    for (a, b) in (((x0, y0 - 0.06), (x1, y0)), ((x0, y1), (x1, y1 + 0.06))):
        box(f"{name}_edge", cx.coll, a[0], b[0], a[1], b[1], z - 0.2, z + 0.02, m["dark"])


def _panel(cx, name, along_x, fixed, a0, a1, z0, z1, mat, inward):
    t0, t1 = sorted((fixed, fixed + inward * 0.035))
    b = (a0, a1, t0, t1) if along_x else (t0, t1, a0, a1)
    p = box(name, cx.coll, *b, z0, z1, mat)
    return p


def wall_side(cx, name, along_x, fixed, a0, a1, z, h, mat, inward, openings=(), battens=False):
    """One wall: panels cut round (a0, a1, sill, top) openings, a sill rail, cover
    battens on plank walls, a collider for each solid length."""
    m = cx.m
    pieces, at = [], a0
    for (g0, g1, sill, top) in sorted(openings):
        pieces.append((at, g0, z, z + h))
        if top < h:
            pieces.append((g0, g1, z + top, z + h))
        if sill > 0:
            pieces.append((g0, g1, z, z + sill))
        at = g1
    pieces.append((at, a1, z, z + h))
    parts = [_panel(cx, f"{name}_panel", along_x, fixed, p0, p1, q0, q1, mat, inward) for (p0, p1, q0, q1) in pieces
             if p1 - p0 > 0.02 and q1 - q0 > 0.02]
    if battens:
        for a in np.arange(a0 + 0.15, a1, 0.3):
            if any(g0 - 0.02 < a < g1 + 0.02 for (g0, g1, s, t) in openings):
                continue
            t0, t1 = sorted((fixed - inward * 0.0, fixed - inward * 0.02))
            b = (a - 0.025, a + 0.025, t0, t1) if along_x else (t0, t1, a - 0.025, a + 0.025)
            parts.append(box(f"{name}_batten", cx.coll, *b, z, z + h, m["dark"]))
    if parts:
        join(parts, name)
    # Physics: solid everywhere but the door gaps (windows and counters stay solid).
    at = a0
    for (g0, g1, sill, top) in sorted(openings):
        if sill < 0.3:
            if g0 - at > 0.02:
                b = (at, g0, fixed - 0.05, fixed + 0.05) if along_x else (fixed - 0.05, fixed + 0.05, at, g0)
                collider(f"{name}_s{at:.1f}", cx.coll, *b, z, z + h)
            at = g1
    if a1 - at > 0.02:
        b = (at, a1, fixed - 0.05, fixed + 0.05) if along_x else (fixed - 0.05, fixed + 0.05, at, a1)
        collider(f"{name}_end", cx.coll, *b, z, z + h)


def flap(cx, name, along_x, fixed, g0, g1, top_z, height, out, angle_deg, mat):
    """A shutter hung from its head and propped out at `angle_deg` on a stick."""
    w = g1 - g0
    leaf = box(f"{name}_flap", cx.coll, 0, w, -0.02, 0.02, -height, 0, mat)
    rot = Matrix.Rotation(math.radians(angle_deg) * out * (1 if along_x else -1), 4, "X")
    loc = Vector((g0, fixed + out * 0.03, top_z)) if along_x else Vector((fixed + out * 0.03, g0, top_z))
    base = Matrix.Identity(4) if along_x else Matrix.Rotation(math.pi / 2, 4, "Z")
    leaf.data.transform(Matrix.Translation(leaf.location))  # hinge on its head, not its centre
    leaf.location = (0, 0, 0)
    leaf.matrix_world = Matrix.Translation(loc) @ base @ rot
    # The prop stick from the sill to the flap's lower edge.
    tip = leaf.matrix_world @ Vector((w * 0.5, 0, -height))
    foot = Vector((g0 + w * 0.5, fixed + out * 0.06, top_z - height)) if along_x else \
        Vector((fixed + out * 0.06, g0 + w * 0.5, top_z - height))
    tube(f"{name}_stick", cx.coll, [tuple(foot), tuple(tip)], 0.012, cx.m["bamboo"], sides=5)
    return leaf


def thatch_roof(cx, name, x0, x1, y0, y1, plate, ridge_axis="x", pitch=32, over=0.7):
    """Palm-leaf thatch on bamboo rafters: two thick sloped mats with ragged eaves, a
    bamboo ridge roll, the rafters showing beneath."""
    m, rng = cx.m, cx.rng
    p = math.radians(pitch)
    if ridge_axis == "x":
        half, mid = (y1 - y0) / 2, (y0 + y1) / 2
        a0, a1 = x0 - 0.5, x1 + 0.5
    else:
        half, mid = (x1 - x0) / 2, (x0 + x1) / 2
        a0, a1 = y0 - 0.5, y1 + 0.5
    ridge = plate + half * math.tan(p)
    run = (half + over) / math.cos(p)
    slopes = []
    for side in (-1, 1):
        for k in range(3):
            f0, f1 = k / 3 - 0.02, (k + 1) / 3 + 0.03
            eave_d = half + over
            def pt(a, f, dz):
                d = eave_d * (1 - f)
                z = ridge - d * math.tan(p) + dz
                return (a, mid + side * d, z) if ridge_axis == "x" else (mid + side * d, a, z)
            th = 0.09 + 0.02 * (2 - k)
            verts = [pt(a0, f0, 0), pt(a1, f0, 0), pt(a1, f1, 0), pt(a0, f1, 0),
                     pt(a0, f0, th), pt(a1, f0, th), pt(a1, f1, th), pt(a0, f1, th)]
            faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
            if side < 0:
                faces = [tuple(reversed(f)) for f in faces]
            slopes.append(mesh_object(f"{name}_thatch", cx.coll, verts, faces, m["thatch"]))
        # Ragged fringe at the eave: short tufts hanging below the edge.
        tufts = []
        for a in np.arange(a0, a1, 0.12):
            d = half + over
            z = ridge - d * math.tan(p) - rng.uniform(0.02, 0.1)
            l = rng.uniform(0.05, 0.16)
            c = (a, mid + side * (d + 0.01), z) if ridge_axis == "x" else (mid + side * (d + 0.01), a, z)
            tufts.append(box(f"{name}_tuft", cx.coll, c[0] - 0.05, c[0] + 0.05, c[1] - 0.05, c[1] + 0.05, c[2] - l, c[2],
                             m["thatch"]))
        if tufts:
            slopes.append(join(tufts, f"{name}_fringe{side}"))
    join(slopes, f"{name}_thatch")
    # Ridge roll and rafters.
    r0 = (a0, mid, ridge + 0.1) if ridge_axis == "x" else (mid, a0, ridge + 0.1)
    r1 = (a1, mid, ridge + 0.1) if ridge_axis == "x" else (mid, a1, ridge + 0.1)
    tube(f"{name}_ridge", cx.coll, [r0, r1], 0.09, m["thatch"], sides=8)
    raf = []
    for a in np.arange(a0 + 0.2, a1, 0.7):
        for side in (-1, 1):
            d = half + over
            e = (a, mid + side * d, ridge - d * math.tan(p) - 0.03) if ridge_axis == "x" else \
                (mid + side * d, a, ridge - d * math.tan(p) - 0.03)
            t = (a, mid, ridge - 0.03) if ridge_axis == "x" else (mid, a, ridge - 0.03)
            raf.append(tube(f"{name}_rafter", cx.coll, [e, t], 0.035, m["bamboo"], sides=6))
    join(raf, f"{name}_rafters")
    # Gable ends closed with woven bamboo.
    for k, a in enumerate((x0, x1) if ridge_axis == "x" else (y0, y1)):
        if ridge_axis == "x":
            verts = [(a, mid - half, plate), (a, mid + half, plate), (a, mid, ridge - 0.05)]
        else:
            verts = [(mid - half, a, plate), (mid + half, a, plate), (mid, a, ridge - 0.05)]
        mesh_object(f"{name}_gable{k}", cx.coll, verts, [(0, 1, 2), (2, 1, 0)], m["bamboo_wall"])
    return ridge


def tile_roof(cx, name, x0, x1, y0, y1, plate, ridge_axis="x"):
    """Chinese shop roof: clay tiles (library clay_roof_tiles_02) on a timber frame with a
    raised plastered ridge and upturned ends."""
    m = cx.m
    p = math.radians(28)
    half, mid = ((y1 - y0) / 2, (y0 + y1) / 2) if ridge_axis == "x" else ((x1 - x0) / 2, (x0 + x1) / 2)
    a0, a1 = ((x0, x1) if ridge_axis == "x" else (y0, y1))
    a0, a1 = a0 - 0.5, a1 + 0.5
    ridge = plate + half * math.tan(p)
    over = 0.6
    slopes = []
    for side in (-1, 1):
        d = half + over
        def pt(a, f, dz):
            dd = d * (1 - f)
            z = ridge - dd * math.tan(p) + dz
            return (a, mid + side * dd, z) if ridge_axis == "x" else (mid + side * dd, a, z)
        verts = [pt(a0, 0, 0), pt(a1, 0, 0), pt(a1, 1, 0), pt(a0, 1, 0), pt(a0, 0, .08), pt(a1, 0, .08), pt(a1, 1, .08),
                 pt(a0, 1, .08)]
        faces = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
        if side < 0:
            faces = [tuple(reversed(f)) for f in faces]
        slopes.append(mesh_object(f"{name}_tiles", cx.coll, verts, faces, m["tiles_roof"]))
    join(slopes, f"{name}_tiles")
    c0 = (a0 - 0.1, mid - 0.14, ridge) if ridge_axis == "x" else (mid - 0.14, a0 - 0.1, ridge)
    c1 = (a1 + 0.1, mid + 0.14, ridge + 0.22) if ridge_axis == "x" else (mid + 0.14, a1 + 0.1, ridge + 0.22)
    box(f"{name}_ridge", cx.coll, c0[0], c1[0], c0[1], c1[1], c0[2], c1[2], m["plaster"])
    for a, sgn in ((a0 - 0.1, -1), (a1 + 0.1, 1)):
        p0 = (a, mid, ridge + 0.2) if ridge_axis == "x" else (mid, a, ridge + 0.2)
        p1 = (a + sgn * .35, mid, ridge + 0.45) if ridge_axis == "x" else (mid, a + sgn * .35, ridge + 0.45)
        tube(f"{name}_horn", cx.coll, [p0, p1], 0.06, m["plaster"], sides=6, radius_end=0.02)
    for k, a in enumerate((x0, x1) if ridge_axis == "x" else (y0, y1)):
        verts = [(a, mid - half, plate), (a, mid + half, plate), (a, mid, ridge - 0.05)] if ridge_axis == "x" else \
            [(mid - half, a, plate), (mid + half, a, plate), (mid, a, ridge - 0.05)]
        mesh_object(f"{name}_gable{k}", cx.coll, verts, [(0, 1, 2), (2, 1, 0)], m["plank_wall"])
    return ridge


def house(cx, spec):
    """A whole floating house from its plan entry."""
    (hid, label, x0, x1, y0, y1, h, front, roof, walls, kind) = spec
    m, rng = cx.m, cx.rng
    z = 0.7
    raft(cx, hid, x0, x1, y0, y1, z, "x" if (x1 - x0) >= (y1 - y0) else "y")
    if walls == "open" and roof == "none":
        return
    wall_mat = {"bamboo": m["bamboo_wall"], "plank": m["plank_wall"], "mixed": m["bamboo_wall"], "open": None}[walls]
    # Posts at the corners and every ~2 m along the sides.
    posts = []
    for (px, py) in [(x0 + .08, y0 + .08), (x1 - .08, y0 + .08), (x0 + .08, y1 - .08), (x1 - .08, y1 - .08)] + \
            [(a, b) for a in np.arange(x0 + 2.0, x1 - 1.0, 2.0) for b in (y0 + .08, y1 - .08)] + \
            [(a, b) for b in np.arange(y0 + 2.0, y1 - 1.0, 2.0) for a in (x0 + .08, x1 - .08)]:
        posts.append(tube(f"{hid}_post", cx.coll, [(px, py, z), (px, py, z + h + 0.05)], 0.065, m["pole"], sides=8))
        collider(f"{hid}_post", cx.coll, px - .07, px + .07, py - .07, py + .07, z, z + h)
    join(posts, f"{hid}_posts")
    plate = []
    for (a, b) in (((x0, y0), (x1, y0)), ((x0, y1), (x1, y1)), ((x0, y0), (x0, y1)), ((x1, y0), (x1, y1))):
        plate.append(tube(f"{hid}_plate", cx.coll, [(a[0], a[1], z + h), (b[0], b[1], z + h)], 0.06, m["pole"], sides=6))
    join(plate, f"{hid}_plate")
    if wall_mat is not None:
        sides = {"s": (True, y0, x0, x1, 1), "n": (True, y1, x0, x1, -1), "w": (False, x0, y0, y1, 1),
                 "e": (False, x1, y0, y1, -1)}
        for sk, (along_x, fixed, a0, a1, inward) in sides.items():
            length = a1 - a0
            mat = wall_mat
            if walls == "mixed" and sk in "ns":
                mat = m["plank_wall"]
            if sk == front:
                # The shopfront: a counter and the big shutter propped up as an awning.
                g0, g1 = a0 + 0.3, a1 - 0.3
                wall_side(cx, f"{hid}_{sk}", along_x, fixed, a0, a1, z, h, mat, inward,
                          openings=[(g0, (g0 + g1) / 2 - 0.5, 0.9, h - 0.25), ((g0 + g1) / 2 + 0.5, g1, 0.9, h - 0.25),
                                    ((g0 + g1) / 2 - 0.5, (g0 + g1) / 2 + 0.5, 0.0, h - 0.25)],
                          battens=mat is m["plank_wall"])
                out = -inward
                flap(cx, f"{hid}_{sk}_awning", along_x, fixed, g0, g1, z + h - 0.25, h - 1.15, out, rng.uniform(62, 80),
                     m["shutter_wood"])
                cb = (g0, g1, fixed - 0.25, fixed + 0.25) if along_x else (fixed - 0.25, fixed + 0.25, g0, g1)
                box(f"{hid}_counter", cx.coll, *cb, z + 0.86, z + 0.9, m["dark"])
            else:
                # A door on one long side, windows along the others.
                ops = []
                if length > 3.0:
                    for a in np.arange(a0 + 1.2, a1 - 0.9, 2.2):
                        ops.append((a, a + 0.8, 0.95, 1.65))
                if sk == {"e": "w", "w": "e", "n": "s", "s": "n"}.get(front, "s") and length > 2.0:
                    d0 = a0 + length * 0.5 - 0.45
                    ops = [o for o in ops if o[1] < d0 - 0.2 or o[0] > d0 + 1.1] + [(d0, d0 + 0.9, 0.0, 1.9)]
                wall_side(cx, f"{hid}_{sk}", along_x, fixed, a0, a1, z, h, mat, inward, openings=ops,
                          battens=mat is m["plank_wall"])
                for k, (g0, g1, sill, top) in enumerate(ops):
                    if sill > 0.3 and rng.random() < 0.8:
                        flap(cx, f"{hid}_{sk}_w{k}", along_x, fixed, g0, g1, z + top, top - sill, -inward,
                             rng.uniform(20, 70), m["shutter_wood"])
    plate_z = z + h
    if roof == "thatch":
        thatch_roof(cx, f"{hid}_roof", x0, x1, y0, y1, plate_z, "x" if (x1 - x0) >= (y1 - y0) else "y")
    elif roof == "tin":
        B.gable_roof(cx, f"{hid}_roof", x0, x1, y0, y1, plate_z, pitch_deg=22,
                     ridge_axis="x" if (x1 - x0) >= (y1 - y0) else "y", over=0.6, missing=0.03, vents=False)
    elif roof == "tiles":
        tile_roof(cx, f"{hid}_roof", x0, x1, y0, y1, plate_z, "x" if (x1 - x0) >= (y1 - y0) else "y")
    elif roof == "lean":
        high = {"w": "e", "e": "w", "n": "s", "s": "n"}.get(front, "n")
        B.lean_to(cx, f"{hid}_roof", x0, x1, y0, y1, plate_z + 0.5, plate_z, high_side=high, missing=0.04)
