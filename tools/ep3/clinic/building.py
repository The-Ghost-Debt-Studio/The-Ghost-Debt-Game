"""Timber buildings on piles for the drowned clinic compound (Episode 3, November 2026).

The walls are found from the room plan (tools/ep3/clinic/plan.py): an edge two rooms
share is a partition, an edge with water beyond it is an outside wall. Outside walls are
lapped weatherboards over studs with a tongue-and-groove lining; partitions are lined on
both faces. Openings cut through boards and lining alike and are framed: jambs, heads and
sills through the wall's thickness, a fretwork fanlight above when the storey allows,
panelled leaves hung ajar, boarded shut, chained or hanging off one hinge, louvred
shutters and iron bars on windows. Floors are plank decks on bearers on round piles with
a band of algae at the waterline; roofs are corrugated iron on purlins and rafters, laid
sheet by sheet with laps, some lifted by the storm and some gone.

Every walkable surface and every wall gets a `col_` box for the game's physics.
Blender axes here are the area's local axes (X east, Y north, Z up), built unparented
and parented to `village_axes` by the caller.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

from colonial_parts import (_grain_up, _uv_box, fretwork, louvred_leaf, panelled_door, valance, weatherboards,
                            window_bars)
from khmer import join
from kit import box, collider, cylinder, empty, lathe, mesh_object, tube

EPS = 1e-6
T_EXT, T_INT = 0.16, 0.10
# (sill, top) above the floor for each kind of opening.
DIMS = {
    "door": (0.0, 2.15), "double": (0.0, 2.3), "arch": (0.0, 2.4), "jammed": (0.0, 2.15),
    "chained": (0.0, 2.15), "broken": (0.0, 2.15), "counter": (1.0, 2.0), "window": (0.95, 2.35),
    "breach": (0.15, 2.6), "tall": (0.0, 2.9), "pit": (-1.2, 2.4), "padlocked": (0.0, 2.15),
}
# Doors the game opens: boarded (crowbar, from the boards' side), chained (by hand, from
# the chain's side), padlocked (crowbar on the hasp, from the lock's side).
LOCKED = {"jammed", "chained", "padlocked"}
PASSABLE = {"door", "double", "arch", "broken", "breach", "tall", "pit"}


class Ctx:
    """What every builder needs: the collection, materials, a seeded generator."""

    def __init__(self, coll, m, seed=1920):
        self.coll, self.m = coll, m
        self.rng = np.random.default_rng(seed)
        self.made = []

    def keep(self, obj):
        self.made.append(obj)
        return obj


# ------------------------------------------------------------------ plan analysis


def room_at(rooms, x, y):
    for r in rooms:
        if r[2] < x < r[3] and r[4] < y < r[5]:
            return r
    return None


def wall_runs(rooms):
    """[axis, fixed, a0, a1, kind, out, room ids]: axis "x" runs along X at Y = fixed.
    kind "ext" has water on its `out` side (+1/-1), "int" rooms on both sides."""
    lines = set()
    for r in rooms:
        lines |= {("x", r[4]), ("x", r[5]), ("y", r[2]), ("y", r[3])}
    xs = sorted({v for r in rooms for v in (r[2], r[3])})
    ys = sorted({v for r in rooms for v in (r[4], r[5])})
    runs = []
    for axis, f in sorted(lines):
        pts = xs if axis == "x" else ys
        for a, b in zip(pts, pts[1:]):
            m = (a + b) / 2
            if axis == "x":
                A, B = room_at(rooms, m, f - .05), room_at(rooms, m, f + .05)
            else:
                A, B = room_at(rooms, f - .05, m), room_at(rooms, f + .05, m)
            if (A is None and B is None) or A is B:
                continue
            # Corridor lengths run into one another without a wall.
            if A and B and A[0].startswith("corridor") and B[0].startswith("corridor"):
                continue
            kind = "int" if (A and B) else "ext"
            out = 0 if kind == "int" else (1 if B is None else -1)
            ids = {r[0] for r in (A, B) if r}
            last = runs[-1] if runs else None
            if last and last[0] == axis and abs(last[1] - f) < EPS and abs(last[3] - a) < EPS \
                    and last[4] == kind and last[5] == out:
                last[3] = b
                last[6] |= ids
            else:
                runs.append([axis, f, a, b, kind, out, ids])
    return runs


def on_run(run, x, y):
    axis, f, a0, a1 = run[:4]
    if axis == "x":
        return abs(y - f) < 1e-3 and a0 - EPS <= x <= a1 + EPS, x
    return abs(x - f) < 1e-3 and a0 - EPS <= y <= a1 + EPS, y


def openings_for(run, openings, rooms, no_windows, auto_windows=True, spacing=2.4):
    """Openings on this run as dicts (a, w, kind), plus windows placed along outside
    walls clear of doors, corners and partitions."""
    found = []
    for (x, y, w, kind) in openings:
        ok, a = on_run(run, x, y)
        if ok:
            found.append(dict(a=a, w=w, kind=kind))
    axis, f, a0, a1, kind, out = run[:6]
    if kind != "ext" or not auto_windows:
        return found
    # Partitions meeting this wall (a window may not straddle one).
    cuts = sorted({v for r in rooms for v in ((r[2], r[3]) if axis == "x" else (r[4], r[5])) if a0 < v < a1})
    a = a0 + 1.25
    while a < a1 - 1.0:
        inside = room_at(rooms, a, f - out * .3) if axis == "x" else room_at(rooms, f - out * .3, a)
        clear = all(abs(a - o["a"]) > o["w"] / 2 + 0.9 for o in found)
        clear = clear and all(abs(a - c) > 0.85 for c in cuts)
        if inside and inside[0] not in no_windows and clear:
            found.append(dict(a=a, w=1.0, kind="window"))
            a += spacing
        else:
            a += 0.3
    return found


# ------------------------------------------------------------------ surfaces


def _set_uvs(obj, along_x, floor, tile_u, tile_v, du=0.0):
    """u along the wall, v up from the floor (for the clinic's full-height wall paint)."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv = mesh.uv_layers[0]
    mw = obj.matrix_world
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            c = mw @ mesh.vertices[mesh.loops[li].vertex_index].co
            a = c.x if along_x else c.y
            uv.data[li].uv = ((a + du) / tile_u, (c.z - floor) / tile_v)


def lining(cx, name, along_x, face, a0, a1, z0, z1, inward, mat, gaps, floor):
    """Tongue-and-groove on a room face (from `face` 15 mm into the room), cut round
    the openings, painted with the full-height ward paint (u along, v from the floor)."""
    pieces, at = [], a0
    for (g0, g1, top, sill) in sorted(gaps):
        pieces += [(at, g0, z0, z1), (g0, g1, top, z1), (g0, g1, z0, sill)]
        at = g1
    pieces.append((at, a1, z0, z1))
    parts = []
    t0, t1 = sorted((face, face + inward * 0.015))
    for k, (p0, p1, q0, q1) in enumerate(pieces):
        if p1 - p0 < 1e-3 or q1 - q0 < 1e-3:
            continue
        bx = (p0, p1, t0, t1) if along_x else (t0, t1, p0, p1)
        piece = box(f"{name}_{k}", cx.coll, *bx, q0, q1, mat)
        bpy.context.view_layer.update()
        if mat.get("clinic_wall"):
            _set_uvs(piece, along_x, floor, 2.0, 3.6, du=(hash(name) % 97) / 97 * 2)
        parts.append(piece)
    return join(parts, name) if parts else None


def skirting(cx, name, along_x, face, a0, a1, floor, inward, gaps):
    """Skirting board and dado rail on a room face, broken at the doors."""
    spans, at = [], a0
    for (g0, g1, top, sill) in sorted(gaps):
        if sill <= floor + 0.05:
            spans.append((at, g0))
            at = g1
    spans.append((at, a1))
    parts = []
    for k, (p0, p1) in enumerate(spans):
        if p1 - p0 < 0.05:
            continue
        for (z0, z1, d) in ((floor, floor + 0.16, 0.022), (floor + 1.29, floor + 1.33, 0.03)):
            t0, t1 = sorted((face, face + inward * d))
            bx = (p0, p1, t0, t1) if along_x else (t0, t1, p0, p1)
            parts.append(box(f"{name}_{k}", cx.coll, *bx, z0, z1, cx.m["trim"]))
    return join(parts, name) if parts else None


# ------------------------------------------------------------------ openings


def _place(obj, along_x, a, fixed, z, angle):
    """Puts a leaf built along +X at the origin onto a wall: hinge at (a, fixed, z)."""
    obj.location = (a, fixed, z) if along_x else (fixed, a, z)
    obj.rotation_euler = (0, 0, (0 if along_x else math.pi / 2) + angle)


def frame(cx, name, along_x, f, T, g0, g1, sill, top, kind):
    """Jambs, head and (for windows and hatches) a projecting sill, through the wall."""
    m = cx.m["trim"]
    parts = []
    d0, d1 = f - T / 2 - 0.02, f + T / 2 + 0.02

    def bx(a0, a1, z0, z1, e0=d0, e1=d1):
        b = (a0, a1, e0, e1) if along_x else (e0, e1, a0, a1)
        return box(f"{name}_frame", cx.coll, *b, z0, z1, m)
    if kind == "breach":
        return None
    parts.append(bx(g0 - 0.06, g0, sill, top))
    parts.append(bx(g1, g1 + 0.06, sill, top))
    parts.append(bx(g0 - 0.09, g1 + 0.09, top, top + 0.09))
    if kind in ("window", "counter"):
        parts.append(bx(g0 - 0.08, g1 + 0.08, sill - 0.05, sill, d0 - 0.05, d1 + 0.05))
    obj = join(parts, name + "_frame")
    _grain_up(obj, 1.0)
    return obj


def door_leaves(cx, name, along_x, f, T, g0, g1, floor, top, kind, room_side):
    """Hangs the leaf (or leaves) of a door in its frame, by kind."""
    rng, m = cx.rng, cx.m
    w = g1 - g0
    h = top - floor - 0.01
    face = f + room_side * (T / 2 - 0.03)
    leaves = []
    if kind == "double":
        for k, (hinge, base, sgn) in enumerate(((g0, 0.0, 1), (g1, math.pi, -1))):
            leaf = panelled_door(f"{name}_leaf{k}", cx.coll, w / 2 - 0.01, h, m["door"], m["iron"])
            ang = sgn * room_side * math.radians(rng.uniform(25, 95))
            _place(leaf, along_x, hinge, face, floor + 0.005, base + ang * (1 if along_x else -1))
            leaves.append(leaf)
    elif kind in ("door", "broken", "jammed", "chained", "padlocked"):
        leaf = panelled_door(f"{name}_leaf", cx.coll, w - 0.01, h, m["door"], m["iron"])
        if kind == "door":
            ang = room_side * math.radians(rng.uniform(15, 80)) * (1 if along_x else -1)
            _place(leaf, along_x, g0, face, floor + 0.005, ang)
        elif kind == "broken":
            # Off its top hinge: the leaf leans out of the frame, its foot in the water.
            ang = room_side * math.radians(rng.uniform(50, 75)) * (1 if along_x else -1)
            _place(leaf, along_x, g0, face, floor - 0.12, ang)
            leaf.rotation_euler.x = math.radians(rng.uniform(-9, 9))
            leaf.rotation_euler.y = math.radians(rng.uniform(6, 12))
        else:
            _place(leaf, along_x, g0, f, floor + 0.005, 0.0)
        leaves.append(leaf)
        if kind == "jammed":
            # Swollen shut and boarded across from this side: two planks, nailed.
            for k, (z0, z1) in enumerate(((floor + 0.5, floor + 1.6), (floor + 1.5, floor + 0.7))):
                cxx = (g0 + g1) / 2
                ln = math.hypot(w + 0.3, z1 - z0)
                ang = math.atan2(z1 - z0, w + 0.3)
                t = f - room_side * (T / 2 + 0.02)
                b = box(f"{name}_board{k}", cx.coll, cxx - ln / 2, cxx + ln / 2, t - 0.012, t + 0.012,
                        (z0 + z1) / 2 - 0.09, (z0 + z1) / 2 + 0.09, m["floor"])
                if along_x:
                    b.rotation_euler = (0, -ang, 0)
                else:
                    b.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
                    b.location = (t, cxx, (z0 + z1) / 2)
                    b.rotation_euler = (ang, 0, 0)
        if kind in ("chained", "padlocked"):
            # A chain through the handle and a hasp on the far side, padlocked.
            t = f + room_side * (T / 2 + 0.03)
            pts = []
            for k in range(14):
                s = k / 13
                a = g0 + w - 0.12 + 0.3 * s
                z = floor + 1.05 - 0.12 * math.sin(math.pi * s)
                pts.append((a, t, z) if along_x else (t, a, z))
            tube(f"{name}_chain", cx.coll, pts, 0.012, m["chain"], sides=5)
            p = pts[7]
            box(f"{name}_padlock", cx.coll, p[0] - 0.035, p[0] + 0.035, p[1] - 0.02, p[1] + 0.02,
                p[2] - 0.1, p[2] - 0.03, m["rusty"])
    return leaves


def _adopt(child, parent):
    """Parents a part built in world coordinates to `parent` without moving it."""
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_basis.inverted()


def locked_door(cx, did, along_x, f, T, g0, g1, floor, top, kind, room_side):
    """A door the game opens, rigged for it: `interact_door_<id>` at the hinge (local +X
    along the closed leaf), the leaf `door_<id>_leaf`, the boards, chain or padlock, a
    `door_<id>_swing` marker in the room the leaf swings into, and its own collider
    `col_door_<id>` so the wall stays open behind it once it is opened."""
    m = cx.m
    w = g1 - g0
    h = top - floor - 0.01
    rig = empty(f"interact_door_{did}", cx.coll, (g0, f, floor + 0.005) if along_x else (f, g0, floor + 0.005),
                (0, 0, 0 if along_x else math.pi / 2), door_kind=kind)
    leaf = panelled_door(f"door_{did}_leaf", cx.coll, w - 0.01, h, m["door"], m["iron"])
    leaf.parent = rig
    parts = []
    mid = (g0 + g1) / 2
    if kind == "jammed":
        t = f - room_side * (T / 2 + 0.02)
        for k, (z0, z1) in enumerate(((floor + 0.5, floor + 1.6), (floor + 1.5, floor + 0.7))):
            ln = math.hypot(w + 0.3, z1 - z0)
            ang = math.atan2(z1 - z0, w + 0.3)
            b = box(f"door_{did}_board{k}", cx.coll, mid - ln / 2, mid + ln / 2, t - 0.012, t + 0.012,
                    (z0 + z1) / 2 - 0.09, (z0 + z1) / 2 + 0.09, m["floor"])
            if along_x:
                b.rotation_euler = (0, -ang, 0)
            else:
                b.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
                b.location = (t, mid, (z0 + z1) / 2)
                b.rotation_euler = (ang, 0, 0)
            parts.append(b)
    else:
        side = room_side if kind == "chained" else -room_side
        t = f + side * (T / 2 + 0.03)
        pts = []
        for k in range(14):
            s = k / 13
            a = g0 + w - 0.12 + 0.3 * s
            z = floor + 1.05 - 0.12 * math.sin(math.pi * s)
            pts.append((a, t, z) if along_x else (t, a, z))
        parts.append(tube(f"door_{did}_chain", cx.coll, pts, 0.012, m["chain"], sides=5))
        p = pts[7]
        parts.append(box(f"door_{did}_padlock", cx.coll, p[0] - 0.035, p[0] + 0.035, p[1] - 0.02, p[1] + 0.02,
                         p[2] - 0.1, p[2] - 0.03, m["rusty"]))
    for o in parts:
        _adopt(o, rig)
    sw = (mid, f + room_side * 0.8, floor + 1.0) if along_x else (f + room_side * 0.8, mid, floor + 1.0)
    _adopt(empty(f"door_{did}_swing", cx.coll, sw), rig)
    b = (g0, g1, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, g0, g1)
    collider(f"door_{did}", cx.coll, *b, floor, top)
    return rig


def window(cx, name, along_x, f, T, out, g0, g1, sill, top):
    """Iron bars in the frame and a pair of louvred shutters outside, each leaf shut,
    flung back against the boards, hanging from one hinge or gone."""
    rng, m = cx.rng, cx.m
    window_bars(f"{name}_bars", cx.coll, along_x, f, g0 + 0.03, g1 - 0.03, sill, top, m["iron"], count=5)
    face = f + out * (T / 2 + 0.035)
    w = (g1 - g0) / 2
    h = top - sill
    for k, (hinge, base) in enumerate(((g0, 0.0), (g1, math.pi))):
        state = rng.choice(["shut", "open", "open", "hanging", "gone"], p=[.25, .3, .2, .15, .1])
        if state == "gone":
            continue
        leaf = louvred_leaf(f"{name}_shutter{k}", cx.coll, w - 0.01, h, m["shutter"], m["iron"],
                            outward=1 if out * (1 if along_x else -1) < 0 else -1)
        sgn = 1 if k == 0 else -1
        if state == "shut":
            ang = 0.0
        elif state == "open":
            ang = sgn * out * math.radians(rng.uniform(150, 172)) * (1 if along_x else -1)
        else:
            ang = sgn * out * math.radians(rng.uniform(60, 110)) * (1 if along_x else -1)
        _place(leaf, along_x, hinge, face, sill, base + ang)
        if state == "hanging":
            leaf.rotation_euler.y = math.radians(rng.uniform(-14, 14))
            leaf.location.z -= rng.uniform(0.05, 0.2)


def breach(cx, name, along_x, f, T, g0, g1, floor):
    """A wall stove in by the flood: splintered boards hang from the head and stick up
    from the floor plate, and the studs show."""
    rng, m = cx.rng, cx.m
    parts = []
    for k in range(int((g1 - g0) / 0.2)):
        a = g0 + 0.1 + k * 0.2
        for (z0, z1) in ((floor + 2.6 - rng.uniform(0.2, 0.9), floor + 2.6), (floor, floor + rng.uniform(0.05, 0.6))):
            b = (a - 0.09, a + 0.09, f - T / 2, f - T / 2 + 0.02) if along_x else (f - T / 2, f - T / 2 + 0.02, a - 0.09, a + 0.09)
            p = box(f"{name}_splinter", cx.coll, *b, z0, z1, m["ext"])
            p.rotation_euler = (math.radians(rng.uniform(-12, 12)), math.radians(rng.uniform(-8, 8)), 0)
            parts.append(p)
    for k, a in enumerate(np.linspace(g0 + 0.3, g1 - 0.3, 3)):
        b = (a - 0.04, a + 0.04, f - 0.05, f + 0.05) if along_x else (f - 0.05, f + 0.05, a - 0.04, a + 0.04)
        s = box(f"{name}_stud", cx.coll, *b, floor, floor + 2.6, m["trim"])
        s.rotation_euler = (math.radians(rng.uniform(-6, 6)), math.radians(rng.uniform(-6, 6)), 0)
        parts.append(s)
    return join(parts, name + "_breach")


# ------------------------------------------------------------------ walls


def build_walls(cx, tag, rooms, openings, floor, z_top, wall_mat, no_windows=(), ext_z=None, fanlights=True,
                windows=True, skirt=True, door_ids=None):
    """All walls of one level. `ext_z` (z0, z1) is the weatherboards' span outside;
    `door_ids` names the locked doors the game opens, by their (x, y) in the plan."""
    door_ids = door_ids or {}
    for i, run in enumerate(wall_runs(rooms)):
        axis, f, a0, a1, kind, out, ids = run
        ez = ext_z(run) if callable(ext_z) else (ext_z or (floor - 0.25, z_top + 0.25))
        along_x = axis == "x"
        ops = openings_for(run, openings, rooms, no_windows, windows)
        gaps = []
        for o in ops:
            sill, top = DIMS[o["kind"]]
            gaps.append((o["a"] - o["w"] / 2, o["a"] + o["w"] / 2, floor + top, floor + sill, o["kind"]))
        g4 = [g[:4] for g in gaps]
        name = f"{tag}_wall{i}"
        T = T_EXT if kind == "ext" else T_INT
        if kind == "ext":
            weatherboards(f"{name}_ext", cx.coll, along_x, f + out * T / 2, a0 - T / 2, a1 + T / 2, ez[0], ez[1],
                          out, cx.m["ext"], openings=g4)
            lining(cx, f"{name}_in", along_x, f - out * T / 2, a0, a1, floor, z_top, -out, wall_mat, g4, floor)
            if skirt:
                skirting(cx, f"{name}_skirt", along_x, f - out * (T / 2 + 0.015), a0, a1, floor, -out, g4)
        else:
            for side in (-1, 1):
                lining(cx, f"{name}_{'ab'[side > 0]}", along_x, f + side * T / 2, a0, a1, floor, z_top, side,
                       wall_mat, g4, floor)
                if skirt:
                    skirting(cx, f"{name}_skirt{'ab'[side > 0]}", along_x, f + side * (T / 2 + 0.015), a0, a1, floor,
                             side, g4)
        # Openings: frames, leaves, shutters, fanlights.
        rigged = set()
        for k, (g0, g1, top, sill, okind) in enumerate(gaps):
            oname = f"{name}_o{k}"
            frame(cx, oname, along_x, f, T, g0, g1, sill, top, okind)
            at = (g0 + g1) / 2
            did = door_ids.get((round(at if along_x else f, 2), round(f if along_x else at, 2)))
            if okind in LOCKED and did:
                locked_door(cx, did, along_x, f, T, g0, g1, floor, top, okind, -out if kind == "ext" else 1)
                rigged.add(g0)
            elif okind in ("door", "double", "broken", "jammed", "chained", "padlocked"):
                # The leaf opens into the room on the side the plan's first room lies.
                room_side = -out if kind == "ext" else 1
                door_leaves(cx, oname, along_x, f, T, g0, g1, floor, top, okind, room_side)
            elif okind == "window" and kind == "ext":
                window(cx, oname, along_x, f, T, out, g0, g1, sill, top)
            elif okind == "tall":
                door_leaves(cx, oname, along_x, f, T, g0, g1, floor, top, "door", -out if kind == "ext" else 1)
            elif okind == "breach":
                breach(cx, oname, along_x, f, T, g0, g1, floor)
            elif okind == "counter":
                b = (g0, g1, f - 0.25, f + 0.25) if along_x else (f - 0.25, f + 0.25, g0, g1)
                box(f"{oname}_counter", cx.coll, *b, sill - 0.04, sill, cx.m["trim"])
            if fanlights and okind not in ("breach", "counter") and top + 0.5 < z_top - 0.05:
                fretwork(f"{oname}_fan", cx.coll, along_x, f, g0, g1, top + 0.09, top + 0.47, cx.m["trim"])
        # Physics: the wall's solid lengths (doors, arches and the breach stay open).
        at = a0 - T / 2
        for (g0, g1, top, sill, okind) in sorted(gaps):
            if okind in PASSABLE or g0 in rigged:
                if g0 - at > 0.02:
                    b = (at, g0, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, at, g0)
                    collider(f"{name}_s{g0:.1f}", cx.coll, *b, floor, z_top)
                at = g1
                # Over the door: wall to the ceiling.
                b = (g0, g1, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, g0, g1)
                collider(f"{name}_head_{g0:.1f}", cx.coll, *b, top, z_top)
        if a1 + T / 2 - at > 0.02:
            b = (at, a1 + T / 2, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, at, a1 + T / 2)
            collider(f"{name}_end", cx.coll, *b, floor, z_top)
    return True


def corner_boards(cx, tag, rect, z0, z1):
    """Vertical boards cover the weatherboards' ends at the building's corners."""
    x0, x1, y0, y1 = rect
    T = T_EXT
    for k, (x, y) in enumerate(((x0, y0), (x1, y0), (x0, y1), (x1, y1))):
        sx, sy = (-1 if x == x0 else 1), (-1 if y == y0 else 1)
        cxx, cyy = x + sx * (T / 2 + 0.03), y + sy * (T / 2 + 0.03)
        b = box(f"{tag}_corner{k}", cx.coll, cxx - 0.07, cxx + 0.07, cyy - 0.07, cyy + 0.07, z0, z1, cx.m["trim"])
        _grain_up(b, 1.0)


# ------------------------------------------------------------------ floors and ceilings


def floor_slab(cx, name, rect, z, mat, thick=0.12, collide=True, holes=()):
    """A plank floor (`z` its top) over the rectangle, with rectangular holes."""
    x0, x1, y0, y1 = rect
    pieces = [(x0, x1, y0, y1)]
    for (hx0, hx1, hy0, hy1) in holes:
        nxt = []
        for (a0, a1, b0, b1) in pieces:
            if hx1 <= a0 or hx0 >= a1 or hy1 <= b0 or hy0 >= b1:
                nxt.append((a0, a1, b0, b1))
                continue
            if b0 < hy0:
                nxt.append((a0, a1, b0, hy0))
            if hy1 < b1:
                nxt.append((a0, a1, hy1, b1))
            if a0 < hx0:
                nxt.append((a0, hx0, max(b0, hy0), min(b1, hy1)))
            if hx1 < a1:
                nxt.append((hx1, a1, max(b0, hy0), min(b1, hy1)))
        pieces = nxt
    parts = []
    for k, p in enumerate(pieces):
        parts.append(box(f"{name}_{k}", cx.coll, *p, z - thick, z, mat))
        if collide:
            collider(f"{name}_{k}", cx.coll, *p, z - thick, z)
    return parts


def ceiling(cx, name, rect, z, holes=()):
    return floor_slab(cx, name, rect, z + 0.025, cx.m["ceiling"], thick=0.025, collide=False, holes=holes)


# ------------------------------------------------------------------ piles


def piles(cx, name, rect, z_top, spacing=3.0, bed=-3.2, skip=()):
    """Round piles on a grid under a floor, bearers along X on each row, cross-braces
    on the outer rows, and the waterline's band of algae."""
    rng, m = cx.rng, cx.m
    x0, x1, y0, y1 = rect
    nx = max(1, int(round((x1 - x0) / spacing)))
    ny = max(1, int(round((y1 - y0) / spacing)))
    xs = np.linspace(x0 + 0.2, x1 - 0.2, nx + 1)
    ys = np.linspace(y0 + 0.2, y1 - 0.2, ny + 1)
    top = z_top - 0.32
    shafts, bands, bearers, braces = [], [], [], []
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            if any(a0 - .3 < x < a1 + .3 and b0 - .3 < y < b1 + .3 for (a0, a1, b0, b1) in skip):
                continue
            r = rng.uniform(0.12, 0.16)
            lx, ly = rng.normal(0, 0.03, 2)
            shafts.append(tube(f"{name}_pile", cx.coll, [(x + lx, y + ly, bed), (x, y, top)], r, m["pile"], sides=10,
                               metres_per_v=1.0, radius_end=r * 0.9))
            if top > 0.12:  # the waterline shows only under a floor that stands above it
                bands.append(tube(f"{name}_algae", cx.coll, [(x + lx * .4, y + ly * .4, -0.34), (x + lx * .38, y + ly * .38, 0.1)],
                                  r + 0.006, m["algae"], sides=10))
        bearers.append(box(f"{name}_bearer", cx.coll, x0, x1, y - 0.1, y + 0.1, top, top + 0.2, m["pile"]))
    for (y, s) in ((ys[0], 1), (ys[-1], -1)):
        for a, b in zip(xs, xs[1:]):
            braces.append(tube(f"{name}_brace", cx.coll, [(a, y, -1.4), (b, y, top - 0.05)], 0.06, m["pile"], sides=6))
    join(shafts, f"{name}_piles")
    if bands:
        join(bands, f"{name}_algae")
    join(bearers, f"{name}_bearers")
    if braces:
        join(braces, f"{name}_braces")


# ------------------------------------------------------------------ stairs and ramps


def ramp_collider(cx, name, x0, x1, y0, y1, z0, z1):
    """A sloped walking surface along Y from (y0, z0) to (y1, z1)."""
    length = math.hypot(y1 - y0, z1 - z0)
    ang = math.atan2(z1 - z0, y1 - y0)
    cy, cz = (y0 + y1) / 2, (z0 + z1) / 2
    c = collider(name, cx.coll, x0, x1, cy - length / 2, cy + length / 2, cz - 0.06, cz)
    c.location = ((x0 + x1) / 2, cy, cz - 0.03)
    c.rotation_euler = (ang, 0, 0)
    return c


def stair(cx, name, x0, x1, y0, y1, z0, z1, open_side=-1):
    """A straight timber stair rising along +Y: treads and risers between stringers, a
    handrail on newels and turned balusters on the open side."""
    m = cx.m
    n = max(2, int(round((z1 - z0) / 0.19)))
    rise, going = (z1 - z0) / n, (y1 - y0) / n
    parts = []
    for k in range(n):
        y = y0 + k * going
        z = z0 + (k + 1) * rise
        parts.append(box(f"{name}_tread", cx.coll, x0, x1, y - 0.03, y + going, z - 0.035, z, m["stair"]))
        parts.append(box(f"{name}_riser", cx.coll, x0 + 0.02, x1 - 0.02, y - 0.01, y + 0.01, z - rise, z - 0.035, m["trim"]))
    join(parts, name)
    ang = math.atan2(z1 - z0, y1 - y0)
    length = math.hypot(y1 - y0, z1 - z0)
    for k, x in enumerate((x0 - 0.04, x1 + 0.04)):
        s = box(f"{name}_stringer{k}", cx.coll, x - 0.025, x + 0.025, -length / 2, length / 2, -0.14, 0.14, m["trim"])
        s.location = (x, (y0 + y1) / 2, (z0 + z1) / 2 + 0.02)
        s.rotation_euler = (ang, 0, 0)
    xr = x0 - 0.06 if open_side < 0 else x1 + 0.06
    rail_pts = [(xr, y0 - 0.1, z0 + 0.95), (xr, y1, z1 + 0.95)]
    tube(f"{name}_handrail", cx.coll, rail_pts, 0.03, m["trim"], sides=8)
    bal = []
    for k in range(n):
        y = y0 + (k + 0.5) * going
        z = z0 + (k + 1) * rise
        bal.append(lathe(f"{name}_baluster", cx.coll, [(0.022, 0), (0.03, 0.08), (0.016, 0.2), (0.026, 0.5), (0.016, 0.78),
                                                     (0.02, 0.95 - 0.02)], xr, y, z, m["trim"], segments=8))
    join(bal, f"{name}_balusters")
    for (y, z) in ((y0 - 0.1, z0), (y1, z1)):
        box(f"{name}_newel", cx.coll, xr - 0.055, xr + 0.055, y - 0.055, y + 0.055, z, z + 1.15, m["trim"], edge=0.01)
    ramp_collider(cx, name, x0, x1, y0, y1, z0, z1)


def ramp(cx, name, x0, x1, y0, y1, z0, z1, mat, rails=True):
    """A plank ramp along Y with cleats, on its own collider."""
    length = math.hypot(y1 - y0, z1 - z0)
    ang = math.atan2(z1 - z0, y1 - y0)
    deck = box(f"{name}_deck", cx.coll, x0, x1, -length / 2, length / 2, -0.06, 0, mat)
    deck.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    deck.rotation_euler = (ang, 0, 0)
    cleats = []
    for k in range(int(length / 0.35)):
        s = (k + 0.5) / int(length / 0.35)
        y, z = y0 + (y1 - y0) * s, z0 + (z1 - z0) * s
        cleats.append(box(f"{name}_cleat", cx.coll, x0 + 0.05, x1 - 0.05, y - 0.025, y + 0.025, z, z + 0.025, cx.m["trim"]))
    if cleats:
        join(cleats, f"{name}_cleats")
    if rails:
        for k, x in enumerate((x0, x1)):
            tube(f"{name}_rail{k}", cx.coll, [(x, y0, z0 + 0.9), (x, y1, z1 + 0.9)], 0.025, cx.m["trim"], sides=6)
            for s in np.linspace(0, 1, max(2, int(length / 1.5) + 1)):
                y, z = y0 + (y1 - y0) * s, z0 + (z1 - z0) * s
                box(f"{name}_post{k}", cx.coll, x - 0.035, x + 0.035, y - 0.035, y + 0.035, z, z + 0.92, cx.m["trim"])
    ramp_collider(cx, name, x0, x1, y0, y1, z0, z1)


# ------------------------------------------------------------------ verandas


def balustrade(cx, name, a, b, z, gaps=(), height=0.92):
    """Top and bottom rails with turned balusters between `a` and `b` (2D points)."""
    m = cx.m
    a, b = np.array(a, float), np.array(b, float)
    length = float(np.linalg.norm(b - a))
    if length < 0.2:
        return
    d = (b - a) / length
    segs, at = [], 0.0
    for (g0, g1) in sorted(gaps):
        segs.append((at, g0))
        at = g1
    segs.append((at, length))
    bal, rails = [], []
    for (s0, s1) in segs:
        if s1 - s0 < 0.15:
            continue
        p0, p1 = a + d * s0, a + d * s1
        for zz, r in ((z + height, 0.035), (z + 0.12, 0.025)):
            rails.append(tube(f"{name}_rail", cx.coll, [(p0[0], p0[1], zz), (p1[0], p1[1], zz)], r, m["trim"], sides=6))
        n = int((s1 - s0) / 0.13)
        for k in range(1, n):
            p = a + d * (s0 + k * (s1 - s0) / n)
            if cx.rng.random() < 0.08:
                continue  # a baluster lost
            bal.append(lathe(f"{name}_bal", cx.coll, [(0.02, 0), (0.028, 0.06), (0.015, 0.2), (0.028, 0.45),
                                                     (0.015, 0.68), (0.02, height - 0.13)], p[0], p[1], z + 0.13,
                             m["trim"], segments=8))
    if rails:
        join(rails, f"{name}_rails")
    if bal:
        join(bal, f"{name}_balusters")


def veranda(cx, name, x0, x1, y0, y1, z, open_edges, posts_z_top=None, gaps=None):
    """A plank deck on joists with posts along its open edges and a balustrade.
    `open_edges` are "n", "s", "e", "w" (sides without a wall)."""
    m = cx.m
    floor_slab(cx, f"{name}_deck", (x0, x1, y0, y1), z, m["deck"], thick=0.08)
    gaps = gaps or {}
    for e in open_edges:
        if e in "ns":
            yy = y0 if e == "s" else y1
            a, b = (x0, yy), (x1, yy)
        else:
            xx = x0 if e == "w" else x1
            a, b = (xx, y0), (xx, y1)
        balustrade(cx, f"{name}_{e}", a, b, z, gaps.get(e, ()))
        collider(f"{name}_{e}_rail", cx.coll, min(a[0], b[0]) - 0.03, max(a[0], b[0]) + 0.03, min(a[1], b[1]) - 0.03,
                 max(a[1], b[1]) + 0.03, z, z + 1.0)
        if posts_z_top:
            n = max(1, int(round(math.dist(a, b) / 2.8)))
            for k in range(n + 1):
                p = np.array(a) + (np.array(b) - np.array(a)) * k / n
                post = box(f"{name}_post", cx.coll, p[0] - 0.09, p[0] + 0.09, p[1] - 0.09, p[1] + 0.09, z, posts_z_top,
                           m["trim"], edge=0.015)
                _grain_up(post, 1.0)
                collider(f"{name}_post", cx.coll, p[0] - 0.09, p[0] + 0.09, p[1] - 0.09, p[1] + 0.09, z, posts_z_top)


# ------------------------------------------------------------------ roofs


_sheet_meshes = {}


def _sheet_mesh(length, width=0.8, waves=10, amp=0.0095):
    """One corrugated sheet: x across (0..width), y along the slope (0..length), z up."""
    key = round(length, 2)
    if key in _sheet_meshes:
        return _sheet_meshes[key]
    n = waves * 8
    xs = np.linspace(0, width, n + 1)
    zs = amp * np.sin(xs / width * waves * 2 * math.pi)
    rows = max(2, int(length / 0.6) + 1)
    verts, faces, uvs = [], [], []
    for j in range(rows):
        y = length * j / (rows - 1)
        for i in range(n + 1):
            verts.append((xs[i], y, zs[i]))
    for j in range(rows - 1):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + 1, a + n + 2, a + n + 1))
            for (ii, jj) in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                uvs.append((xs[ii] / 1.2, length * jj / (rows - 1) / 1.2))
    me = bpy.data.meshes.new(f"corrugated_{key}")
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name="UVMap")
    for i, t in enumerate(uvs):
        uv.data[i].uv = t
    _sheet_meshes[key] = me
    return me


def corrugated(cx, name, origin, u, v, width, length, missing=0.04, lifted=0.08, mats=("roof_rust", "roof_oxide")):
    """Lays corrugated sheets over a slope: `origin` the eave corner, `u` along the eave,
    `v` up the slope (unit vectors), `width` along u, `length` up v. Sheets lap 0.08 m
    sideways and 0.15 m at the ends; a few are gone and a few lifted at the eave."""
    rng = cx.rng
    o, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
    n = u.cross(v).normalized()
    if n.z < 0:
        n = -n
    cols = max(1, int(math.ceil((width - 0.08) / 0.72)))
    courses = max(1, int(math.ceil((length - 0.15) / 2.25)))
    made = []
    for j in range(courses):
        sl = min(2.4, length - j * 2.25 + 0.0)
        if sl < 0.3:
            continue
        me = _sheet_mesh(sl)
        for i in range(cols):
            if rng.random() < missing:
                continue
            ob = bpy.data.objects.new(f"{name}_sheet", me)
            cx.coll.objects.link(ob)
            ob.material_slots  # noqa: B018
            if not me.materials:
                me.materials.append(cx.m[mats[0]])
            ob.material_slots[0].link = "OBJECT"
            ob.material_slots[0].material = cx.m[mats[int(rng.random() < 0.3)]]
            p = o + u * (i * 0.72) + v * (j * 2.25) + n * (0.012 * j + 0.004 * (i % 2))
            rot = Matrix(((u.x, v.x, n.x), (u.y, v.y, n.y), (u.z, v.z, n.z))).to_4x4()
            if j == 0 and rng.random() < lifted:
                # Torn up at the eave by the wind: hinged about its upper edge.
                rot = rot @ Matrix.Translation((0, sl, 0)) @ Matrix.Rotation(math.radians(rng.uniform(-18, -6)), 4, "X") \
                    @ Matrix.Translation((0, -sl, 0))
            ob.matrix_world = Matrix.Translation(p) @ rot @ Matrix.Rotation(math.radians(rng.normal(0, 0.4)), 4, "Z")
            made.append(ob)
    return made


def gable_roof(cx, name, x0, x1, y0, y1, plate, pitch_deg=26, ridge_axis="x", over=0.8, gable_over=0.6,
               vents=True, missing=0.04):
    """A corrugated-iron gable roof over a rectangle: rafters, purlins, two slopes, a
    ridge capping, barge boards and boarded gable ends with a louvred vent."""
    m = cx.m
    pitch = math.radians(pitch_deg)
    if ridge_axis == "x":
        span_a0, span_a1, half = x0 - gable_over, x1 + gable_over, (y1 - y0) / 2
        mid = (y0 + y1) / 2
    else:
        span_a0, span_a1, half = y0 - gable_over, y1 + gable_over, (x1 - x0) / 2
        mid = (x0 + x1) / 2
    ridge_z = plate + half * math.tan(pitch)
    eave_d = half + over
    eave_z = ridge_z - eave_d * math.tan(pitch)
    slope_len = eave_d / math.cos(pitch)
    sheets = []
    for side in (-1, 1):
        if ridge_axis == "x":
            origin = (span_a0, mid + side * eave_d, eave_z)
            u = (1, 0, 0)
            v = (0, -side * math.cos(pitch), math.sin(pitch))
        else:
            origin = (mid + side * eave_d, span_a0, eave_z)
            u = (0, 1, 0)
            v = (-side * math.cos(pitch), 0, math.sin(pitch))
        sheets += corrugated(cx, f"{name}_s{side}", origin, u, v, span_a1 - span_a0, slope_len + 0.05, missing=missing)
        # Rafters every 0.9 m and purlins every 0.9 m up the slope, under the sheets.
        raf, pur = [], []
        for k in range(int((span_a1 - span_a0) / 0.9) + 1):
            a = span_a0 + 0.1 + k * 0.9
            p0 = Vector(origin) + Vector(u) * (a - span_a0) - Vector((0, 0, 0.09))
            p1 = p0 + Vector(v) * slope_len
            raf.append(tube(f"{name}_rafter", cx.coll, [tuple(p0), tuple(p1)], 0.045, m["trim"], sides=4))
        for k in range(1, int(slope_len / 0.9) + 1):
            p0 = Vector(origin) + Vector(v) * (k * 0.9) - Vector((0, 0, 0.035))
            p1 = p0 + Vector(u) * (span_a1 - span_a0)
            pur.append(tube(f"{name}_purlin", cx.coll, [tuple(p0), tuple(p1)], 0.035, m["trim"], sides=4))
        join(raf, f"{name}_rafters{side}")
        join(pur, f"{name}_purlins{side}")
        # Fascia along the eave.
        if ridge_axis == "x":
            yy = mid + side * eave_d
            box(f"{name}_fascia{side}", cx.coll, span_a0, span_a1, yy - 0.015, yy + 0.015, eave_z - 0.2, eave_z, m["trim"])
        else:
            xx = mid + side * eave_d
            box(f"{name}_fascia{side}", cx.coll, xx - 0.015, xx + 0.015, span_a0, span_a1, eave_z - 0.2, eave_z, m["trim"])
    # Ridge capping.
    cap = []
    for side in (-1, 1):
        if ridge_axis == "x":
            b = box(f"{name}_ridge", cx.coll, span_a0, span_a1, mid - 0.16, mid + 0.16, ridge_z, ridge_z + 0.012, m["roof_rust"])
            b.location.y += side * 0.12
            b.rotation_euler.x = -side * pitch
        else:
            b = box(f"{name}_ridge", cx.coll, mid - 0.16, mid + 0.16, span_a0, span_a1, ridge_z, ridge_z + 0.012, m["roof_rust"])
            b.location.x += side * 0.12
            b.rotation_euler.y = side * pitch
        cap.append(b)
    # Gable ends: boarded triangles with a louvred vent, barge boards along the verges.
    for k, a in enumerate((x0, x1) if ridge_axis == "x" else (y0, y1)):
        tri_l, tri_r = mid - half, mid + half
        if ridge_axis == "x":
            verts = [(a, tri_l, plate), (a, tri_r, plate), (a, mid, ridge_z - 0.05)]
        else:
            verts = [(tri_l, a, plate), (tri_r, a, plate), (mid, a, ridge_z - 0.05)]
        g = mesh_object(f"{name}_gable{k}", cx.coll, verts, [(0, 1, 2), (2, 1, 0)], m["ext"])
        if vents:
            vz = plate + (ridge_z - plate) * 0.45
            if ridge_axis == "x":
                leaf = louvred_leaf(f"{name}_vent{k}", cx.coll, 1.0, 0.8, m["shutter"])
                leaf.location = (a + (0.03 if k else -0.03), mid - 0.5, vz)
                leaf.rotation_euler.z = math.pi / 2
            else:
                leaf = louvred_leaf(f"{name}_vent{k}", cx.coll, 1.0, 0.8, m["shutter"])
                leaf.location = (mid - 0.5, a + (0.03 if k else -0.03), vz)
        for side in (-1, 1):
            p0 = (a, mid + side * eave_d, eave_z) if ridge_axis == "x" else (mid + side * eave_d, a, eave_z)
            p1 = (a, mid, ridge_z) if ridge_axis == "x" else (mid, a, ridge_z)
            off = (-gable_over if k == 0 else gable_over)
            p0 = (p0[0] + off, p0[1], p0[2]) if ridge_axis == "x" else (p0[0], p0[1] + off, p0[2])
            p1 = (p1[0] + off, p1[1], p1[2]) if ridge_axis == "x" else (p1[0], p1[1] + off, p1[2])
            tube(f"{name}_barge", cx.coll, [p0, p1], 0.05, m["trim"], sides=4)
    return dict(ridge_z=ridge_z, eave_z=eave_z, sheets=sheets)


def lean_to(cx, name, x0, x1, y0, y1, z_high, z_low, high_side="n", missing=0.04, valance_mat=None):
    """A single-slope corrugated roof: high along `high_side` (against a wall), low at
    the opposite edge, with a fascia and a fretwork valance at the low eave."""
    m = cx.m
    over = 0.35
    if high_side in "ns":
        run = y1 - y0 + over
        u = (1, 0, 0)
        if high_side == "n":
            origin = (x0 - 0.2, y0 - over, z_low)
            v = (0, run, z_high - z_low)
        else:
            origin = (x0 - 0.2, y1 + over, z_low)
            v = (0, -run, z_high - z_low)
        width = x1 - x0 + 0.4
    else:
        run = x1 - x0 + over
        u = (0, 1, 0)
        if high_side == "e":
            origin = (x0 - over, y0 - 0.2, z_low)
            v = (run, 0, z_high - z_low)
        else:
            origin = (x1 + over, y0 - 0.2, z_low)
            v = (-run, 0, z_high - z_low)
        width = y1 - y0 + 0.4
    length = Vector(v).length
    corrugated(cx, name, origin, u, v, width, length + 0.05, missing=missing)
    o = Vector(origin)
    raf = []
    for k in range(int(width / 0.9) + 1):
        p0 = o + Vector(u) * (k * 0.9 + 0.1) - Vector((0, 0, 0.08))
        raf.append(tube(f"{name}_rafter", cx.coll, [tuple(p0), tuple(p0 + Vector(v))], 0.04, m["trim"], sides=4))
    join(raf, f"{name}_rafters")
    if valance_mat is not None:
        if high_side in "ns":
            valance(f"{name}_valance", cx.coll, True, o.y - 0.01, o.x, o.x + width, z_low - 0.02, valance_mat)
        else:
            valance(f"{name}_valance", cx.coll, False, o.x - 0.01, o.y, o.y + width, z_low - 0.02, valance_mat)
