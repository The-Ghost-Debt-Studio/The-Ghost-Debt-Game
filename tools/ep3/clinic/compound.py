"""Builds the drowned clinic compound from tools/ep3/clinic/plan.py (Episode 3, November
2026): the two-storey clinic, its verandas, the masonry pump house over the cellar, the
maternity annex and the other outbuildings, the walks between them, the water tower and
the drowned stupa. See building.py for the timber parts. Run inside Blender.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

import building as B
import plan as P
from colonial_parts import _grain_up, panelled_door
from khmer import join
from kit import box, collider, cylinder, lathe, mesh_object, tube


# ------------------------------------------------------------------ masonry


def masonry(cx, tag, rooms, openings, floor, z_top, mat, T=0.35, lintel=True):
    """Solid plastered (or concrete) walls from the room plan: every run built as
    full-thickness blocks between its openings, a lintel over each, and colliders."""
    for i, run in enumerate(B.wall_runs(rooms)):
        axis, f, a0, a1, kind, out, ids = run
        along_x = axis == "x"
        ops = B.openings_for(run, openings, rooms, (), auto_windows=False)
        e0, e1 = a0 - (T / 2 if kind == "ext" else 0), a1 + (T / 2 if kind == "ext" else 0)
        at = e0
        name = f"{tag}_wall{i}"
        for o in sorted(ops, key=lambda o: o["a"]):
            sill, top = B.DIMS[o["kind"]]
            g0, g1 = o["a"] - o["w"] / 2, o["a"] + o["w"] / 2
            pieces = [(at, g0, floor, z_top), (g0, g1, floor + top, z_top)]
            if sill > 0:
                pieces.append((g0, g1, floor, floor + sill))
            for (p0, p1, z0, z1) in pieces:
                if p1 - p0 < 0.01 or z1 - z0 < 0.01:
                    continue
                b = (p0, p1, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, p0, p1)
                box(f"{name}_blk", cx.coll, *b, z0, z1, mat)
                collider(f"{name}_blk", cx.coll, *b, z0, z1)
            if lintel and top < z_top - 0.2:
                b = (g0 - 0.15, g1 + 0.15, f - T / 2 - 0.02, f + T / 2 + 0.02) if along_x else \
                    (f - T / 2 - 0.02, f + T / 2 + 0.02, g0 - 0.15, g1 + 0.15)
                box(f"{name}_lintel", cx.coll, *b, floor + top, floor + top + 0.18, cx.m["concrete"])
            at = g1
        if e1 - at > 0.01:
            b = (at, e1, f - T / 2, f + T / 2) if along_x else (f - T / 2, f + T / 2, at, e1)
            box(f"{name}_blk", cx.coll, *b, floor, z_top, mat)
            collider(f"{name}_blk", cx.coll, *b, floor, z_top)


# ------------------------------------------------------------------ walks


def set_matrix(obj, matrix):
    """Places a part built by kit.box (mesh centred on its own location) with a full
    transform: the box's offset is baked into its mesh first, so `matrix` moves the
    part's authored corners, not its centre."""
    obj.data.transform(Matrix.Translation(obj.location))
    obj.location = (0, 0, 0)
    obj.matrix_world = matrix


def plank_walk(cx, name, pts, width, kind):
    """A walk of loose planks across stringers on posts, between points (x, y, z).
    "broken" drops a plank in five and leaves a two-plank gap once a segment; "rope"
    hangs rope rails, "plank" timber rails. Its colliders follow each segment."""
    rng, m = cx.rng, cx.m
    planks, posts, rails = [], [], []
    for s, (a, b) in enumerate(zip(pts, pts[1:])):
        a, b = Vector(a), Vector(b)
        d = b - a
        flat = Vector((d.x, d.y, 0))
        length = d.length
        if length < 0.05:
            continue
        heading = math.atan2(flat.y, flat.x) if flat.length > 1e-4 else 0.0
        slope = math.atan2(d.z, flat.length) if flat.length > 1e-4 else 0.0
        rot = Matrix.Rotation(heading, 4, "Z") @ Matrix.Rotation(-slope, 4, "Y")
        n = max(1, int(length / 0.22))
        gap_at = rng.integers(2, max(3, n - 2)) if kind == "broken" and n > 6 else -9
        for k in range(n):
            if kind == "broken" and (rng.random() < 0.18 or gap_at <= k <= gap_at + 1):
                continue
            t = (k + 0.5) / n
            p = a + d * t
            pl = box(f"{name}_plank", cx.coll, -0.1, 0.1, -width / 2 - rng.uniform(0, .06), width / 2 + rng.uniform(0, .06),
                     -0.035, 0, m["deck"])
            set_matrix(pl, Matrix.Translation(p) @ rot @ Matrix.Rotation(math.radians(rng.normal(0, 1.5)), 4, "Z"))
            planks.append(pl)
        for side in (-1, 1):
            st = box(f"{name}_stringer", cx.coll, 0, length, -0.05, 0.05, -0.2, -0.035, m["trim"])
            set_matrix(st, Matrix.Translation(a) @ rot @ Matrix.Translation((0, side * (width / 2 - 0.12), 0)))
            planks.append(st)
        for k in range(int(length / 2.0) + 1):
            t = min(1.0, k * 2.0 / length)
            p = a + d * t
            for side in (-1, 1):
                off = (Matrix.Rotation(heading, 3, "Z") @ Vector((0, side * (width / 2 + 0.04), 0)))
                q = p + off
                posts.append(tube(f"{name}_post", cx.coll, [(q.x, q.y, -2.6), (q.x, q.y, q.z + (0.95 if kind != "gallery" else 0.0))],
                                  0.06, m["pile"], sides=6))
        if kind in ("plank", "broken", "gallery"):
            for side in (-1, 1):
                off = Matrix.Rotation(heading, 3, "Z") @ Vector((0, side * (width / 2 + 0.04), 0))
                p0, p1 = a + off + Vector((0, 0, 0.92)), b + off + Vector((0, 0, 0.92))
                if kind == "broken" and side == 1 and rng.random() < 0.5:
                    p1 = p0 + (p1 - p0) * rng.uniform(.3, .6) + Vector((0, 0, -rng.uniform(.3, .7)))
                rails.append(tube(f"{name}_rail", cx.coll, [tuple(p0), tuple(p1)], 0.028, m["trim"], sides=6))
        # The walking surface (gaps in a broken walk are short enough to stride).
        c = collider(f"{name}_{s}", cx.coll, 0, length, -width / 2, width / 2, -0.08, 0)
        set_matrix(c, Matrix.Translation(a) @ rot)
    if planks:
        join(planks, f"{name}_planks")
    if posts:
        join(posts, f"{name}_posts")
    if rails:
        join(rails, f"{name}_rails")


def steps(cx, name, x0, x1, y_top, y_bottom, z_top, z_bottom, mat):
    """Solid timber steps from a high landing (y_top, z_top) down to (y_bottom, z_bottom),
    along Y in either direction, on a sloped collider."""
    n = max(2, int(round((z_top - z_bottom) / 0.19)))
    parts = []
    for k in range(n):
        ya = y_top + (y_bottom - y_top) * k / n
        yb = y_top + (y_bottom - y_top) * (k + 1) / n
        z = z_top - (z_top - z_bottom) * (k + 1) / n
        lo, hi = sorted((ya, yb))
        parts.append(box(f"{name}_step", cx.coll, x0, x1, lo, hi, z - 0.6, z, mat))
    join(parts, name)
    lo, hi = sorted((y_top, y_bottom))
    z0, z1 = (z_bottom, z_top) if y_bottom < y_top else (z_top, z_bottom)
    B.ramp_collider(cx, name, x0, x1, lo, hi, z0, z1)


def steps_x(cx, name, x_low, x_high, y0, y1, z_low, z_high, mat):
    """Solid steps rising along +X from (x_low, z_low) to (x_high, z_high)."""
    n = max(2, int(round((z_high - z_low) / 0.19)))
    parts = []
    for k in range(n):
        xa = x_low + (x_high - x_low) * k / n
        xb = x_low + (x_high - x_low) * (k + 1) / n
        z = z_low + (z_high - z_low) * (k + 1) / n
        parts.append(box(f"{name}_step", cx.coll, xa, xb, y0, y1, z - 0.6, z, mat))
    join(parts, name)
    length = math.hypot(x_high - x_low, z_high - z_low)
    c = collider(name, cx.coll, -length / 2, length / 2, y0, y1, -0.06, 0)
    c.location = ((x_low + x_high) / 2, (y0 + y1) / 2, (z_low + z_high) / 2 - 0.03)
    c.rotation_euler = (0, -math.atan2(z_high - z_low, x_high - x_low), 0)


# ------------------------------------------------------------------ landmarks


def drowned_stupa(cx):
    """A brick islet with a small plastered stupa for the patients' ashes, cracked and
    leaning, a spirit house on a post and a drowned frangipani."""
    i = P.ISLET
    m = cx.m
    cylinder("islet_brick", cx.coll, i["x"], i["y"], -1.5, 0.28, i["r"], m["brick"], verts=28, radius_top=i["r"] - 0.15)
    collider("islet", cx.coll, i["x"] - i["r"] * .7, i["x"] + i["r"] * .7, i["y"] - i["r"] * .7, i["y"] + i["r"] * .7, -1.5, 0.28)
    prof = [(0.9, 0), (0.9, 0.35), (0.75, 0.4), (0.75, 0.7), (0.62, 0.78), (0.6, 1.25), (0.5, 1.5), (0.35, 1.72),
            (0.2, 2.0), (0.12, 2.5), (0.05, 3.0), (0.0, 3.25)]
    s = lathe("drowned_stupa", cx.coll, prof, i["x"] - 0.3, i["y"] + 0.2, 0.28, m["plaster"], segments=20)
    s.rotation_euler = (math.radians(4), math.radians(-3), 0)
    tube("spirit_house_post", cx.coll, [(i["x"] + 1.2, i["y"] - 0.8, 0.28), (i["x"] + 1.2, i["y"] - 0.8, 1.55)], 0.05, m["pile"])
    box("spirit_house", cx.coll, i["x"] + 0.95, i["x"] + 1.45, i["y"] - 1.05, i["y"] - 0.55, 1.55, 1.95, m["shutter"])
    b = box("spirit_house_roof", cx.coll, i["x"] + 0.85, i["x"] + 1.55, i["y"] - 1.15, i["y"] - 0.45, 1.95, 2.0, m["roof_oxide"])
    b.rotation_euler.x = math.radians(8)


def water_tower(cx):
    """A riveted iron tank on four braced steel legs beside the pump house, its ladder
    rusted, with the down pipe to the pump."""
    t = P.WATER_TOWER
    m = cx.m
    legs, braces = [], []
    corners = [(t["x"] + sx * t["legs"], t["y"] + sy * t["legs"]) for sx in (-1, 1) for sy in (-1, 1)]
    for (x, y) in corners:
        legs.append(tube("tower_leg", cx.coll, [(x * 1.0, y, -2.5), (t["x"] + (x - t["x"]) * .8, t["y"] + (y - t["y"]) * .8, t["tank_z"])],
                         0.07, m["rusty"], sides=8))
    for z0, z1 in ((0.5, 3.0), (3.0, 5.5), (5.5, t["tank_z"])):
        for (a, b) in zip(corners, corners[1:] + corners[:1]):
            braces.append(tube("tower_brace", cx.coll, [(a[0], a[1], z0), (b[0], b[1], z1)], 0.025, m["rusty"], sides=5))
    join(legs, "tower_legs")
    join(braces, "tower_braces")
    lathe("tower_tank", cx.coll, [(0.0, 0), (t["tank_r"], 0.02), (t["tank_r"], 2.2), (t["tank_r"] - 0.1, 2.45),
                                  (0.25, 2.7), (0.0, 2.75)], t["x"], t["y"], t["tank_z"], m["roof_rust"], segments=28)
    tube("tower_downpipe", cx.coll, [(t["x"], t["y"] - t["tank_r"] + .1, t["tank_z"]), (t["x"], t["y"] - t["tank_r"] - .2, 4.5),
                                     (8.3, 24.0, 3.2)], 0.06, m["rusty"], sides=8)
    lad = []
    lx = t["x"] + t["legs"] + 0.1
    for k in range(int(t["tank_z"] / 0.3)):
        z = 0.4 + k * 0.3
        lad.append(tube("tower_rung", cx.coll, [(lx, t["y"] - .2, z), (lx, t["y"] + .2, z)], 0.012, m["rusty"], sides=5))
    for s in (-0.2, 0.2):
        lad.append(tube("tower_rail", cx.coll, [(lx, t["y"] + s, 0.2), (lx, t["y"] + s, t["tank_z"] + 0.6)], 0.018, m["rusty"], sides=5))
    join(lad, "tower_ladder")


# ------------------------------------------------------------------ the compound


def build(cx):
    m = cx.m
    G, U, D = P.GROUND, P.UPPER, P.DRY
    # ---- Main clinic, ground floor.
    B.piles(cx, "clinic", (-12, 12, -10, 16), G)
    hole = (P.CELLAR_RAMP["x0"], P.CELLAR_RAMP["x1"], P.CELLAR_RAMP["y0"], 16)
    for rid, label, x0, x1, y0, y1 in P.CLINIC_GROUND:
        mat = m["tiles"] if rid == "operating" else m["floor"]
        B.floor_slab(cx, f"floor_{rid}", (x0, x1, y0, y1), G, mat, holes=[hole] if rid == "back_hall" else ())
    ids = lambda lv: {(float(x), float(y)): d for (l, x, y), d in P.DOOR_IDS.items() if l == lv}  # noqa: E731
    B.build_walls(cx, "cg", P.CLINIC_GROUND, [o[1:] for o in P.OPENINGS if o[0] == "g"], G, P.CEIL_G, m["wall_flooded"],
                  P.NO_WINDOWS, door_ids=ids("g"), ext_z=(G - 0.3, U + 0.05))
    B.corner_boards(cx, "cg", (-12, 12, -10, 16), G - 0.3, U + 0.05)
    # Ceilings: a section of the women's ward and corridor has come down.
    for rid, label, x0, x1, y0, y1 in P.CLINIC_GROUND:
        holes = {"ward_women": [(-10.5, -8.2, 1.5, 4.0)], "corridor_n": [(-1.0, 1.2, 9.6, 11.2)]}.get(rid, ())
        B.ceiling(cx, f"ceiling_{rid}", (x0, x1, y0, y1), P.CEIL_G, holes=holes)
    # The cellar ramp's pit in the back hall, walled and railed.
    r = P.CELLAR_RAMP
    for k, x in enumerate((r["x0"] - 0.06, r["x1"] + 0.06)):
        box(f"ramp_pit_wall{k}", cx.coll, x - 0.06, x + 0.06, r["y0"], 16, P.CELLAR - 0.1, G, m["plaster"])
        collider(f"ramp_pit_wall{k}", cx.coll, x - 0.06, x + 0.06, r["y0"], 16, P.CELLAR - 0.1, G + 1.0)
        tube(f"ramp_pit_rail{k}", cx.coll, [(x, r["y0"], G + 0.95), (x, 15.9, G + 0.95)], 0.03, m["iron"], sides=8)
    box("ramp_pit_end", cx.coll, r["x0"] - 0.12, r["x1"] + 0.12, r["y0"] - 0.12, r["y0"], P.CELLAR - 0.1, G, m["plaster"])
    B.ramp(cx, "cellar_ramp", r["x0"], r["x1"], r["y0"], r["y1"], r["z0"], r["z1"], m["concrete"], rails=False)
    # Front steps down from the veranda into the sunken reception.
    steps(cx, "reception_steps", -0.9, 0.9, -10.0, -8.8, D, G, m["stair"])

    # ---- Upper floor.
    sv = P.STAIR_VOID
    for rid, label, x0, x1, y0, y1 in P.CLINIC_UPPER:
        holes = [sv] if rid == "corridor_u" else ([(-9.0, -7.6, 3.0, 4.4)] if rid == "quarters" else ())
        B.floor_slab(cx, f"floor_u_{rid}", (x0, x1, y0, y1), U, m["floor_upper"], thick=0.2, holes=holes)
    B.build_walls(cx, "cu", P.CLINIC_UPPER, [o[1:] for o in P.OPENINGS if o[0] == "u"], U, U + P.WALL_UP, m["wall_dry"],
                  door_ids=ids("u"),
                  ext_z=(U - 0.05, U + P.WALL_UP + 0.3))
    B.corner_boards(cx, "cu", (-12, 12, -10, 12), U - 0.05, U + P.WALL_UP + 0.3)
    for rid, label, x0, x1, y0, y1 in P.CLINIC_UPPER:
        holes = [(5.5, 7.2, 6.0, 8.5)] if rid == "records" else ()
        B.ceiling(cx, f"ceiling_u_{rid}", (x0, x1, y0, y1), U + P.WALL_UP - 0.025, holes=holes)
    s = P.STAIR
    B.stair(cx, "clinic_stair", s["x0"], s["x1"], s["y0"], s["y1"], s["z0"], s["z1"], open_side=-1)
    # Railing round the stair well upstairs.
    B.balustrade(cx, "stairwell", (sv[0], sv[2]), (sv[0], sv[3]), U)
    B.balustrade(cx, "stairwell_s", (sv[0], sv[2]), (sv[1], sv[2]), U)
    collider("stairwell_rail", cx.coll, sv[0] - 0.04, sv[0] + 0.04, sv[2], sv[3], U, U + 1.0)
    collider("stairwell_rail_s", cx.coll, sv[0], sv[1], sv[2] - 0.04, sv[2] + 0.04, U, U + 1.0)

    # ---- Roofs of the main block.
    B.gable_roof(cx, "clinic_roof", -12, 12, -10, 12, U + P.WALL_UP, pitch_deg=26, ridge_axis="x", over=0.8,
                 missing=0.05)
    B.lean_to(cx, "back_roof", -12, 12, 12, 16, 4.75, 3.55, high_side="s", missing=0.07)
    B.lean_to(cx, "balcony_roof", -12.5, 12.5, -12.6, -10, 5.75, 5.25, high_side="n", valance_mat=m["trim"])
    B.lean_to(cx, "ritual_roof", -14.2, -12, -10, 4.6, 5.75, 5.2, high_side="e", valance_mat=m["trim"])

    # ---- Verandas.
    B.veranda(cx, "front_veranda", -12.5, 12.5, -12.6, -10, D, "sew", posts_z_top=U - 0.08,
              gaps={"s": [(11.0, 14.0)], "w": [(0.6, 2.0)], "e": [(0.6, 2.0)]})
    B.piles(cx, "front_veranda", (-12.5, 12.5, -12.6, -10), D, spacing=2.8)
    B.veranda(cx, "balcony", -12.5, 12.5, -12.6, -10, U, "sew", posts_z_top=5.25)
    B.veranda(cx, "ritual_veranda", -14.2, -12, -10, 4.6, U, "ws", posts_z_top=5.2)
    B.piles(cx, "ritual_veranda", (-14.2, -12, -10, 4.6), U, spacing=2.6, skip=[(-15, -12, -2, 0)])
    B.veranda(cx, "side_east", 12, 14.2, 0, 4, 0.05, "ns", posts_z_top=2.6)
    B.piles(cx, "side_east", (12, 14.2, 0, 4), 0.05, spacing=2.0)

    # ---- Pump house and cellar.
    ph = P.PUMP_HOUSE
    rect = (ph["x0"], ph["x1"], ph["y0"], ph["y1"])
    pump_rooms = [("pump_house", "Pump house", *rect)]
    # Brick plinth from the lake bed to the floor, with the ramp's arch through it.
    masonry(cx, "pump_plinth", pump_rooms, [(3.2, ph["y0"], 1.8, "arch")], P.CELLAR - 1.4, D - 0.02, m["brick"], T=0.5,
            lintel=False)
    masonry(cx, "pump_walls", pump_rooms, [(-3, ph["y0"], 1.0, "door"), (8, 20, 1.2, "door"), (-8, 22, 0.8, "counter"),
                                           (0, 28, 0.8, "counter"), (5, 28, 0.8, "counter")], D, D + ph["wall"],
            m["plaster"], T=0.35)
    box("pump_floor", cx.coll, *rect, 0.4, D, m["concrete"])
    collider("pump_floor", cx.coll, *rect, 0.4, D)
    for rid, label, x0, x1, y0, y1 in P.CELLAR_ROOMS:
        B.floor_slab(cx, f"cellar_floor_{rid}", (x0, x1, y0, y1), P.CELLAR, m["concrete"], thick=0.2)
    cellar_inner = [r for r in P.CELLAR_ROOMS]
    masonry(cx, "cellar", cellar_inner, [(-1, 19, 1.2, "arch"), (3, 22, 1.1, "door"), (-3.5, 22, 0.9, "broken")],
            P.CELLAR, 0.4, m["cellar_wall"], T=0.3)
    vault_door = panelled_door("vault_iron_door", cx.coll, 1.08, 2.1, m["rusty"], m["iron"], thickness=0.08)
    vault_door.location = (2.46, 22.2, P.CELLAR + 0.01)
    vault_door.rotation_euler.z = math.radians(-70)
    B.gable_roof(cx, "pump_roof", ph["x0"], ph["x1"], ph["y0"], ph["y1"], D + ph["wall"], pitch_deg=22, ridge_axis="x",
                 over=0.6, missing=0.03)
    steps(cx, "pump_steps", -3.5, -2.5, 15.95, 14.3, D, G, m["stair"])
    box("pump_threshold", cx.coll, -3.5, -2.5, 15.9, ph["y0"] + 0.2, D - 0.08, D, m["stair"])
    collider("pump_threshold", cx.coll, -3.5, -2.5, 15.9, ph["y0"] + 0.2, D - 0.08, D)
    # Steps up from the men's ward to the east landing.
    steps_x(cx, "east_steps", 10.4, 11.9, 1.4, 2.6, G, 0.05, m["stair"])

    # ---- Outbuildings.
    for oid, label, x0, x1, y0, y1, fz, wh, rooms, roof in P.OUTBUILDINGS:
        ops = [o[1:] for o in P.OUT_OPENINGS if o[0] == oid]
        B.piles(cx, oid, (x0, x1, y0, y1), fz, spacing=2.6)
        for rid, rl, a0, a1, b0, b1 in rooms:
            B.floor_slab(cx, f"floor_{rid}", (a0, a1, b0, b1), fz, m["floor"])
        wall_mat = m["wall_flooded"] if fz < 0 else m["wall_dry"]
        B.build_walls(cx, oid, rooms, ops, fz, fz + wh, wall_mat, ext_z=(fz - 0.3, fz + wh + 0.25), fanlights=wh > 2.9,
                      door_ids=ids(oid))
        B.corner_boards(cx, oid, (x0, x1, y0, y1), fz - 0.3, fz + wh + 0.25)
        for rid, rl, a0, a1, b0, b1 in rooms:
            B.ceiling(cx, f"ceiling_{rid}", (a0, a1, b0, b1), fz + wh)
        if roof == "gable_x":
            B.gable_roof(cx, f"{oid}_roof", x0, x1, y0, y1, fz + wh, pitch_deg=25, ridge_axis="x", over=0.6, missing=0.06)
        elif roof == "gable_y":
            B.gable_roof(cx, f"{oid}_roof", x0, x1, y0, y1, fz + wh, pitch_deg=24, ridge_axis="y", over=0.6, missing=0.06)
        else:
            B.lean_to(cx, f"{oid}_roof", x0, x1, y0, y1, fz + wh + 0.6, fz + wh, high_side="n", missing=0.05)

    # ---- Walks, the gallery, the landing.
    for wid, pts, width, kind in P.WALKS:
        if kind == "stair":
            continue
        plank_walk(cx, wid, pts, width, kind)
    drowned_stupa(cx)
    water_tower(cx)
