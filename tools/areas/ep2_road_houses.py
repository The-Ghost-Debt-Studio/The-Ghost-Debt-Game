"""Episode 2 · the hamlet's stilt houses, built from Episode 1's colonial house kit (the user,
Dec 2026: "Every house and shop interior and exterior were not good at all, All of them are just
like a cartoon"; "The whole environment, color, must be match in episode 1 Village Scene").

The same parts and the same painted surfaces as Episode 1's family house (colonial_parts.py,
colonial_materials.py): chamfered teak posts on lime-plastered brick plinths, lapped
weatherboards whose ochre limewash has chalked and peeled to silver teak, a distempered
tongue-and-groove lining inside, louvred shutters in the old green paint over iron window bars,
carved valances along the eaves, bargeboards and a finial at the gable, and a roof of real
Marseille tiles with a mortared ridge (or, on the house left to the forest, rusted corrugated
iron with sheets gone). The textures are Episode 1's own, read from art-source/textures/ep1.

Called from ep2_road_hamlet.py, which binds its namespace first (bind(globals())): Blender
x = runtime X (east), Blender y = runtime Z (south), z up, as colonial_parts expects.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from kit import ROOT, box, collider, library_material, mesh_object, tube, world_uvs
from colonial_parts import (_uv_box, hang, louvred_leaf, plinth_post, tiled_slope, tongue_groove, valance,
                            weatherboards, window_bars)

_MATS = {}


def bind(ctx):
    """Takes the hamlet's names (AREA, FILL, m, W, VN, ground, the helpers) without
    shadowing this module's own."""
    g = globals()
    for k, v in ctx.items():
        if not k.startswith("__") and k not in g:
            g[k] = v


def _house_style_mats(style):
    """Distinct, eerie, high-detail Poly Haven PBR architectural palettes for Episode 2's
    two roadside stilt houses (ZERO Episode 1 yellow-colonial cloning!):
      - `timber_khmer` (`home_west`): Traditional Cambodian dark hardwood stilt house (`ផ្ទះរោងដោល`)
        with dark weathered teak weatherboards, oxblood-mahogany louvered shutters, mossy sandstone
        footings, carved dark rosewood trim, and weathered Marseille terracotta clay tiles.
      - `stucco_ruin`  (`home_east`): Abandoned eerie rural Cambodian crumbling ochre-grey colonial
        stucco house with peeling plaster walls, faded dark slate-indigo louvered shutters, mossy
        exposed brick footings, weathered silvery timber trim, and rusted corrugated zinc roof.
    """
    if style in _MATS:
        return _MATS[style]

    def lib(mat_name, folder, tile=1.0, tint=None, colour=None):
        mt = bpy.data.materials.get(mat_name)
        if mt is None:
            kw = {"tile": tile}
            if tint is not None:
                kw["tint"] = tint
            if colour is not None:
                kw["colour"] = colour
            mt = library_material(folder, name=mat_name, **kw)
        return mt

    if style == "timber_khmer":
        mats = {
            "weatherboard": lib("M_ep2_homew_weatherboard", "old_planks_02", tile=1.35, tint=(0.38, 0.31, 0.25)),
            "room_boards": lib("M_ep2_homew_room", "dark_wooden_planks", tile=1.3, tint=(0.30, 0.24, 0.19)),
            "ceiling": lib("M_ep2_homew_ceiling", "old_planks_02", tile=1.4, tint=(0.26, 0.21, 0.17)),
            "shutter": lib("M_ep2_homew_shutter", "wood_shutter", tile=0.75, colour=(0.24, 0.11, 0.08)),
            "trim": lib("M_ep2_homew_trim", "moss_wood", tile=1.0, tint=(0.40, 0.33, 0.26)),
            "stilt": lib("M_ep2_homew_stilt", "bark_brown_02", tile=0.85, tint=(0.34, 0.28, 0.22)),
            "terracotta": lib("M_ep2_homew_tile", "clay_roof_tiles_02", tile=1.15, tint=(0.38, 0.21, 0.15)),
            "plinth": lib("M_ep2_homew_plinth", "mossy_sandstone", tile=0.95, tint=(0.42, 0.40, 0.34)),
            "mat_weave": lib("M_ep2_homew_mat", "tatami_mat_borderless", tile=0.55, tint=(0.54, 0.46, 0.34)),
            "bamboo": lib("M_ep2_homew_bamboo", "bamboo_wall", tile=0.75, tint=(0.46, 0.39, 0.28)),
        }
    else:
        mats = {
            "weatherboard": lib("M_ep2_homee_stucco", "rough_plaster_broken", tile=1.5, tint=(0.36, 0.35, 0.29)),
            "room_boards": lib("M_ep2_homee_room", "clay_plaster", tile=1.5, tint=(0.26, 0.24, 0.20)),
            "ceiling": lib("M_ep2_homee_ceiling", "moss_wood", tile=1.4, tint=(0.24, 0.22, 0.18)),
            "shutter": lib("M_ep2_homee_shutter", "wood_shutter", tile=0.75, colour=(0.16, 0.22, 0.24)),
            "trim": lib("M_ep2_homee_trim", "moss_wood", tile=1.1, tint=(0.38, 0.33, 0.27)),
            "stilt": lib("M_ep2_homee_stilt", "bark_brown_02", tile=0.85, tint=(0.28, 0.24, 0.19)),
            "terracotta": lib("M_ep2_homee_tin", "rust_coarse_01", tile=1.25, tint=(0.46, 0.32, 0.24)),
            "plinth": lib("M_ep2_homee_plinth", "mossy_sandstone", tile=0.95, tint=(0.36, 0.34, 0.28)),
            "roof_tin": lib("M_ep2_homee_roof_tin", "rust_coarse_01", tile=1.35, tint=(0.46, 0.32, 0.24)),
            "plank_board": lib("M_ep2_homee_board", "old_planks_02", tile=0.95, tint=(0.38, 0.33, 0.26)),
        }
    _MATS[style] = mats
    return mats


def _closed(o):
    """Outward faces on a closed solid, whatever order its corners were given in."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


# ------------------------------------------------------------------ walls, windows, doors


def _wall_axis(side, x0, x1, z0, z1):
    """(along_x, fixed, outward sign) of a wall by its side n/s/e/w."""
    return {"n": (True, z0, -1), "s": (True, z1, 1), "w": (False, x0, -1), "e": (False, x1, 1)}[side]


def _leaf(name, hinge, along, out, width, height, mat, iron, open_deg, droop=0.0):
    """A louvred leaf hinged at `hinge` (x, y, z), closing along `along` (a unit vector in
    the wall's plane), its outside toward `out`; swung outward by open_deg, its free end
    dropped by `droop` degrees where a hinge has rusted through."""
    phi = math.atan2(along[1], along[0])
    outside = (math.sin(phi), -math.cos(phi))
    facing = 1 if outside[0] * out[0] + outside[1] * out[1] > 0 else -1
    leaf = louvred_leaf(name, AREA, width, height, mat, iron=iron, outward=facing)
    turn = 1 if -math.sin(phi) * out[0] + math.cos(phi) * out[1] > 0 else -1
    hang(leaf, hinge, phi + turn * math.radians(open_deg))
    if droop:
        leaf.rotation_euler = (0.0, math.radians(droop), leaf.rotation_euler.z)
    return leaf


def window(name, side, rect, a, b, sill, head, hm, iron, leaves=((70, 0), (70, 0)), bars=True):
    """Clean, finely detailed weathered Khmer stilt-house window: recessed bevelled timber casing,
    moulded drip hood lintel, projecting sill with carved underside corbel brackets, vertical &
    cross security grille bars, and crisp multi-slat louvred shutters with iron strap hinges."""
    x0, x1, z0, z1 = rect
    along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
    lo, hi = sorted((fixed - s * 0.075, fixed + s * 0.052))

    def bx(nm, p0, p1, q0, q1, z_0, z_1, mat, edge=0.005):
        if along_x:
            return box(nm, AREA, p0, p1, q0, q1, z_0, z_1, mat, edge=edge)
        return box(nm, AREA, q0, q1, p0, p1, z_0, z_1, mat, edge=edge)

    # Recessed bevelled timber jambs & outer architrave surround
    for p in (a - 0.06, b):
        bx(f"{name}_jamb", p, p + 0.06, lo, hi, sill - 0.02, head + 0.02, hm["trim"])
    # Moulded top lintel & projecting rain-drip cornice hood
    bx(f"{name}_head", a - 0.10, b + 0.10, lo, hi, head, head + 0.075, hm["trim"])
    hood_q = sorted((fixed + s * 0.03, fixed + s * 0.135))
    bx(f"{name}_drip", a - 0.13, b + 0.13, hood_q[0], hood_q[1], head + 0.055, head + 0.095, hm["trim"])
    # Deep projecting sill board + pair of sculpted underside Khmer corbel brackets
    sl = sorted((fixed - s * 0.075, fixed + s * 0.115))
    bx(f"{name}_sill", a - 0.11, b + 0.11, sl[0], sl[1], sill - 0.052, sill, hm["trim"])
    corb_q = sorted((fixed + s * 0.015, fixed + s * 0.095))
    for cp in (a - 0.02, b - 0.04):
        bx(f"{name}_corbel", cp, cp + 0.055, corb_q[0], corb_q[1], sill - 0.145, sill - 0.052, hm["trim"])
    if bars:
        window_bars(f"{name}_bars", AREA, along_x, fixed - s * 0.018, a, b, sill, head, iron, count=5)
        # Clean horizontal centre cross-bar unifying the vertical window grille
        bx(f"{name}_xbar", a + 0.01, b - 0.01, fixed - s * 0.028, fixed - s * 0.008,
           (sill + head) * 0.5 - 0.012, (sill + head) * 0.5 + 0.012, iron, edge=0.002)
    w = (b - a) / 2 - 0.006
    h = head - sill - 0.012
    off = fixed + s * 0.058
    if along_x:
        hinges = ((a + 0.004, off, sill + 0.006), (b - 0.004, off, sill + 0.006))
        dirs, out = ((1, 0), (-1, 0)), (0, s)
    else:
        hinges = ((off, a + 0.004, sill + 0.006), (off, b - 0.004, sill + 0.006))
        dirs, out = ((0, 1), (0, -1)), (s, 0)
    for k, spec in enumerate(leaves):
        if spec is None:
            continue
        _leaf(f"{name}_shutter_{k}", hinges[k], dirs[k], out, w, h, hm["shutter"], iron, spec[0], spec[1])


def door(name, side, rect, a, b, floor, height, hm, plank, leaf=True):
    """A teak door frame, and (unless `leaf` is False: a dark doorway) a ledged plank door
    standing shut in it."""
    x0, x1, z0, z1 = rect
    along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
    lo, hi = sorted((fixed - s * 0.07, fixed + s * 0.045))

    def bx(nm, p0, p1, q0, q1, z_0, z_1, mat, edge=0.004):
        if along_x:
            return box(nm, AREA, p0, p1, q0, q1, z_0, z_1, mat, edge=edge)
        return box(nm, AREA, q0, q1, p0, p1, z_0, z_1, mat, edge=edge)

    for p in (a - 0.06, b):
        bx(f"{name}_jamb", p, p + 0.06, lo, hi, floor, floor + height, hm["trim"])
    bx(f"{name}_head", a - 0.1, b + 0.1, lo, hi, floor + height, floor + height + 0.08, hm["trim"])
    bx(f"{name}_threshold", a - 0.06, b + 0.06, lo, hi, floor - 0.02, floor + 0.025, plank)
    if not leaf:
        return
    n = 5
    w = (b - a) / n
    for k in range(n):
        bx(f"{name}_plank", a + k * w + 0.002, a + (k + 1) * w - 0.002, fixed - 0.02, fixed + 0.02, floor + 0.03,
           floor + height - 0.01, plank, edge=0.003)
    q0, q1 = sorted((fixed - s * 0.045, fixed - s * 0.02))
    for zz in (floor + 0.32, floor + height - 0.36):
        bx(f"{name}_ledge", a + 0.05, b - 0.05, q0, q1, zz - 0.06, zz + 0.06, plank)


def walls(name, rect, f, h, hm, openings):
    """Weatherboards outside every wall, the distempered lining inside, corner boards, wall
    plates and the ceiling; `openings` by side: {side: [(a, b, sill above f, head above f)]}.
    A collider the length of each wall."""
    x0, x1, z0, z1 = rect
    for side in "nsew":
        along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
        a0, a1 = (x0, x1) if along_x else (z0, z1)
        ops = [(a, b, f + hd, f + sl) for a, b, sl, hd in openings.get(side, ())]
        weatherboards(f"{name}_wall_{side}", AREA, along_x, fixed, a0 - (0.035 if along_x else 0),
                      a1 + (0.035 if along_x else 0), f - 0.12, f + h, s, hm["weatherboard"], openings=ops)
        tongue_groove(f"{name}_lining_{side}", AREA, along_x, fixed - s * 0.07, a0 + 0.07, a1 - 0.07, f, f + h, -s,
                      hm["room_boards"], openings=ops)
        if along_x:
            collider(f"{name}_wall_{side}", AREA, x0, x1, fixed - 0.07, fixed + 0.07, f, f + h, "teak")
        else:
            collider(f"{name}_wall_{side}", AREA, fixed - 0.07, fixed + 0.07, z0, z1, f, f + h, "teak")
    for cx, cz in ((x0, z0), (x0, z1), (x1, z0), (x1, z1)):
        box(f"{name}_corner", AREA, cx - 0.06, cx + 0.06, cz - 0.06, cz + 0.06, f - 0.14, f + h, hm["trim"], edge=0.006)
    box(f"{name}_plate", AREA, x0 - 0.06, x1 + 0.06, z0 - 0.08, z0 + 0.02, f + h - 0.04, f + h + 0.1, hm["trim"], edge=0.006)
    box(f"{name}_plate", AREA, x0 - 0.06, x1 + 0.06, z1 - 0.02, z1 + 0.08, f + h - 0.04, f + h + 0.1, hm["trim"], edge=0.006)
    box(f"{name}_ceiling", AREA, x0 + 0.07, x1 - 0.07, z0 + 0.07, z1 - 0.07, f + h - 0.03, f + h - 0.01, hm["ceiling"])
    box(f"{name}_skirting", AREA, x0 + 0.07, x1 - 0.07, z0 + 0.07, z0 + 0.09, f, f + 0.1, hm["trim"])
    box(f"{name}_skirting", AREA, x0 + 0.07, x1 - 0.07, z1 - 0.09, z1 - 0.07, f, f + 0.1, hm["trim"])


# ------------------------------------------------------------------ the frame under it


def frame_and_floor(name, rect, f, posts_x, posts_z, sm, hm, skip=(), lean=None, stone_pad=True):
    """Ancient rough-hewn round rural Cambodian hardwood stilt logs (`សសរផ្ទះឈើ`) seated on low
    sunken mossy weathered laterite pads (or sunk straight into damp earth), braced underneath
    with dark diagonal timber cross-braces (`ជន្ទល់`) — authentic old Khmer construction, NOT modern!"""
    x0, x1, z0, z1 = rect
    stilt_mat = hm.get("stilt", sm["dark_wood"])
    for i, px in enumerate(posts_x):
        for j, pz in enumerate(posts_z):
            if (i, j) in skip:
                continue
            g = ground(px, pz)
            top_z = f + 2.42
            if stone_pad:
                # Low irregular sunken mossy stone footing pad (NOT a tall neat colonial square block!)
                box(f"{name}_foot_{i}_{j}", AREA, px - 0.16, px + 0.16, pz - 0.16, pz + 0.16,
                    g - 0.16, g + 0.12, hm["plinth"], edge=0.025)
                base_z = g + 0.10
            else:
                base_z = g - 0.25
            # Thick rough-hewn octagonal/round aged hardwood stilt pillar tapering subtly upward
            lean_x = 0.0
            if lean and (i, j) == lean[0]:
                lean_x = math.sin(lean[1]) * (f - base_z)
            tube(f"{name}_stilt_{i}_{j}", AREA,
                 [(px, pz, base_z), (px + lean_x * 0.5, pz, (base_z + f) * 0.5), (px + lean_x, pz, top_z)],
                 0.108, stilt_mat, sides=8, radius_end=0.092)
            # Weathered dark horizontal cross-ties & diagonal knee braces under the floor girders
            if i == 0 and j in (0, len(posts_z) - 1):
                tube(f"{name}_brace_x_{i}_{j}", AREA,
                     [(px + 0.06, pz, f - 0.85), (px + 0.72, pz, f - 0.22)], 0.042, hm["trim"], sides=6)
            if i == len(posts_x) - 1 and j in (0, len(posts_z) - 1):
                tube(f"{name}_brace_x_{i}_{j}", AREA,
                     [(px - 0.06, pz, f - 0.85), (px - 0.72, pz, f - 0.22)], 0.042, hm["trim"], sides=6)
            collider(f"{name}_post", AREA, px - 0.16, px + 0.16, pz - 0.16, pz + 0.16, g - 0.1, f, "teak")
    for pz in posts_z:
        box(f"{name}_girder", AREA, x0 - 0.12, x1 + 0.12, pz - 0.08, pz + 0.08, f - 0.30, f - 0.10, hm["trim"], edge=0.012)
    for px in np.linspace(x0 + 0.05, x1 - 0.05, int((x1 - x0) / 0.52) + 1):
        box(f"{name}_joist", AREA, px - 0.036, px + 0.036, z0, z1, f - 0.10, f - 0.055, hm["trim"], edge=0.005)
    W.deck(f"{name}_floor", x0, x1, z0, z1, f - 0.055, f, sm["deck"], along_x=True)
    collider(f"{name}_floor", AREA, x0, x1, z0, z1, f - 0.3, f, "teak")


def _rustic_khmer_rail(name, a, b, f, rail_mat, post_mat, collide=True):
    """Authentic rustic weathered bamboo & timber rural Khmer veranda rail (3 horizontal split rails
    lashed to rough corner posts — replaces modern square-baluster colonial balustrade!)."""
    (ax, az), (bx, bz) = a, b
    length = math.hypot(bx - ax, bz - az)
    n_p = max(2, int(length / 0.65))
    for k in range(n_p + 1):
        t = k / n_p
        px, pz = ax + (bx - ax) * t, az + (bz - az) * t
        tube(f"{name}_rpost_{k}", AREA, [(px, pz, f), (px, pz, f + 0.86)], 0.028, post_mat, sides=6)
    for rz in (f + 0.24, f + 0.52, f + 0.80):
        tube(f"{name}_hbar", AREA, [(ax, az, rz), (bx, bz, rz)], 0.022, rail_mat, sides=6)
    if collide:
        lo_x, hi_x = sorted((ax, bx))
        lo_z, hi_z = sorted((az, bz))
        collider(name, AREA, lo_x - 0.05, hi_x + 0.05, lo_z - 0.05, hi_z + 0.05, f, f + 1.0, "teak")


def _boarded_window_planks(name, side, rect, a, b, sill, head, plank_mat):
    """Nails 2 crooked weathered wooden planks diagonally across a dark window from outside
    (eerie rural Cambodian abandoned-house horror detail!)."""
    x0, x1, z0, z1 = rect
    along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
    off = fixed + s * 0.072
    mid_a = (a + b) * 0.5
    mid_z = (sill + head) * 0.5
    span = (b - a) + 0.24
    for bi, (dz_o, tilt_d) in enumerate(((-0.14, 11.0), (0.16, -8.5))):
        if along_x:
            o = box(f"{name}_board_{bi}", AREA, -span * 0.5, span * 0.5, -0.015, 0.015, -0.068, 0.068, plank_mat, edge=0.004)
            o.rotation_euler.y = math.radians(tilt_d)
            o.location = (mid_a, off, mid_z + dz_o)
        else:
            o = box(f"{name}_board_{bi}", AREA, -0.015, 0.015, -span * 0.5, span * 0.5, -0.068, 0.068, plank_mat, edge=0.004)
            o.rotation_euler.x = math.radians(tilt_d)
            o.location = (off, mid_a, mid_z + dz_o)


def _yantra_door_charm(name, side, rect, a, b, z_head):
    """Hangs a weathered faded red-and-black Khmer protective yantra cloth strip (`យ័ន្ត`)
    crookedly above a dark house doorway using Episode 1's authentic `M_ep2_temple_yantra` atlas."""
    ymat = bpy.data.materials.get("M_ep2_temple_yantra")
    if ymat is None:
        return
    x0, x1, z0, z1 = rect
    along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
    mid_a = (a + b) * 0.5
    off = fixed + s * 0.088
    w, h = 0.24, 0.28
    bm = bmesh.new()
    if along_x:
        pts = [(mid_a - w * 0.5, off, z_head - 0.06), (mid_a + w * 0.5, off, z_head - 0.04),
               (mid_a + w * 0.5, off, z_head + h - 0.04), (mid_a - w * 0.5, off, z_head + h - 0.06)]
    else:
        pts = [(off, mid_a - w * 0.5, z_head - 0.06), (off, mid_a + w * 0.5, z_head - 0.04),
               (off, mid_a + w * 0.5, z_head + h - 0.04), (off, mid_a - w * 0.5, z_head + h - 0.06)]
    vs = [bm.verts.new(p) for p in pts]
    f_y = bm.faces.new(vs)
    uv = bm.loops.layers.uv.verify()
    # Sample one crisp small Khmer square paper seal from the yantra atlas (avoiding full sheet!)
    for lp, tc in zip(f_y.loops, ((0.515, 0.345), (0.625, 0.345), (0.625, 0.505), (0.515, 0.505))):
        lp[uv].uv = tc
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(ymat)
    o = bpy.data.objects.new(name, me)
    AREA.objects.link(o)


def _stair_ramp(name, foot_x, top_x, z0, z1, base_z, top_z, surface="teak"):
    """Walkable sloped invisible stair ramp collider so Sora smoothly walks UP & DOWN the stilt stairs!"""
    # Build a thick sloped prism (0.14 m slab) so Havok physics catches feet cleanly from both directions.
    t = 0.14
    verts = [
        (foot_x, z0, base_z), (top_x, z0, top_z), (top_x, z1, top_z), (foot_x, z1, base_z),
        (foot_x, z0, base_z - t), (top_x, z0, top_z - t), (top_x, z1, top_z - t), (foot_x, z1, base_z - t),
    ]
    faces = [
        (0, 1, 2, 3), (4, 7, 6, 5),
        (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0),
    ]
    o = _closed(mesh_object(f"col_{name}_ramp", AREA, verts, faces))
    o["surface"] = surface
    o.hide_render = True
    return o


def _rustic_khmer_stair(name, foot_x, top_x, z0, z1, base_z, top_z, timber_mat, rung_mat, broken_idx=-1):
    """Authentic climbable rural Cambodian wooden stilt staircase (`ជណ្តើរឈើបុរាណ`): stout weathered
    timber stringers, twin rustic handrails with newel posts, wide plank treads, and a true smooth
    walkable sloped ramp collider so Sora can climb up onto the house veranda!"""
    for s_side in (z0 + 0.04, z1 - 0.04):
        tube(f"{name}_stringer", AREA, [(foot_x, s_side, base_z - 0.08), (top_x, s_side, top_z - 0.02)],
             0.048, timber_mat, sides=8)
        # Twin rustic timber handrails & newel posts along both sides of the stair
        tube(f"{name}_newel_bot", AREA, [(foot_x, s_side, base_z - 0.08), (foot_x, s_side, base_z + 0.90)],
             0.032, timber_mat, sides=6)
        tube(f"{name}_newel_mid", AREA,
             [((foot_x + top_x) * 0.5, s_side, (base_z + top_z) * 0.5 - 0.04),
              ((foot_x + top_x) * 0.5, s_side, (base_z + top_z) * 0.5 + 0.84)],
             0.026, timber_mat, sides=6)
        tube(f"{name}_newel_top", AREA, [(top_x, s_side, top_z - 0.04), (top_x, s_side, top_z + 0.88)],
             0.030, timber_mat, sides=6)
        tube(f"{name}_handrail", AREA, [(foot_x, s_side, base_z + 0.86), (top_x, s_side, top_z + 0.84)],
             0.026, rung_mat, sides=6)
        tube(f"{name}_midrail", AREA, [(foot_x, s_side, base_z + 0.46), (top_x, s_side, top_z + 0.44)],
             0.018, rung_mat, sides=6)
    n_steps = 11
    for j in range(n_steps):
        t = (j + 0.5) / n_steps
        x = foot_x + (top_x - foot_x) * t
        y = base_z + (top_z - base_z) * (j + 1) / n_steps
        o = box(f"{name}_tread_{j}", AREA, -0.115, 0.115, z0 + 0.02, z1 - 0.02, -0.024, 0.024, rung_mat, edge=0.005)
        o.data.transform(Matrix.Translation((x, 0.0, y - 0.02)))
        o.data.update()
    # Smooth walkable ramp collider (replaces old blocking wall box!)
    _stair_ramp(name, foot_x, top_x, z0 + 0.02, z1 - 0.02, base_z - 0.02, top_z, "teak")


# ------------------------------------------------------------------ roofs


def roof_frame(name, xa, xb, ye0, ye1, ym, eave, ridge, timber, dark):
    """Rafters, battens and the ridge beam under a roof whose ridge runs along x."""
    for x in np.linspace(xa + 0.08, xb - 0.08, max(4, int((xb - xa) / 0.6))):
        for ye in (ye0, ye1):
            tube(f"{name}_rafter", AREA, [(x, ye, eave - 0.075), (x, ym, ridge - 0.075)], 0.04, timber, sides=4)
    for t in np.linspace(0.06, 0.94, 7):
        for ye in (ye0, ye1):
            y = ye + (ym - ye) * t
            zz = eave + (ridge - eave) * t - 0.02
            box(f"{name}_batten", AREA, xa, xb, y - 0.022, y + 0.022, zz - 0.03, zz, timber, edge=0.003)
    box(f"{name}_ridge_beam", AREA, xa, xb, ym - 0.07, ym + 0.07, ridge - 0.45, ridge - 0.1, dark, edge=0.01)


def tiled_roof(name, rect, wtop, rise, hm, timber, rng, overhang=0.6, over_x=0.45):
    """A gable roof of Marseille tiles, its ridge along x (the gables east and west), on
    rafters and battens; a mortared ridge of round tiles, fascias and carved valances along
    both eaves. Returns (eave, ridge, slope)."""
    x0, x1, z0, z1 = rect
    ym = (z0 + z1) / 2
    k = rise / ((z1 - z0) / 2)
    base = wtop + 0.1
    ridge, eave = base + rise, base - k * overhang
    ye0, ye1 = z0 - overhang, z1 + overhang
    xa, xb = x0 - over_x, x1 + over_x
    for j, ye in enumerate((ye0, ye1)):
        tiled_slope(f"{name}_tiles_{j}", AREA, xa, xb, (ye, eave), (ym, ridge), hm["terracotta"], rng, missing=0.02,
                    seen_below=2)
    roof_frame(name, xa, xb, ye0, ye1, ym, eave, ridge, timber, timber)
    box(f"{name}_ridge_mortar", AREA, xa, xb, ym - 0.13, ym + 0.13, ridge + 0.02, ridge + 0.1, hm["plinth"], edge=0.02)
    x, j = xa, 0
    while x < xb - 0.05:
        tube(f"{name}_ridge_tile", AREA, [(x, ym, ridge + 0.1), (min(x + 0.42, xb), ym, ridge + 0.1)], 0.12 + 0.006 * (j % 2),
             hm["terracotta"], sides=10)
        x += 0.38
        j += 1
    for j, ye in enumerate((ye0, ye1)):
        s = -1 if j == 0 else 1
        lo, hi = sorted((ye, ye + s * 0.03))
        box(f"{name}_fascia", AREA, xa, xb, lo, hi, eave - 0.2, eave + 0.03, hm["trim"], edge=0.004)
        # Nailed flat to the fascia's outer face (the board grows +y from its line).
        valance(f"{name}_valance_{j}", AREA, True, hi if s > 0 else lo - 0.022, xa, xb, eave - 0.18, hm["shutter"], drop=0.2)
    return eave, ridge, k


def tin_roof(name, rect, wtop, rise, tin, timber, rng, gone=(), lifted=(), overhang=0.5, over_x=0.4):
    """A gable of corrugated iron sheets, ridge along x, rusted through: the sheets in `gone`
    ((slope, index)) have blown away, those in `lifted` are torn up from the purlins."""
    import taxi_roadside_details as TRD

    x0, x1, z0, z1 = rect
    ym = (z0 + z1) / 2
    k = rise / ((z1 - z0) / 2)
    base = wtop + 0.1
    ridge, eave = base + rise, base - k * overhang
    ye0, ye1 = z0 - overhang, z1 + overhang
    xa, xb = x0 - over_x, x1 + over_x
    n = max(1, int(round((xb - xa) / 0.78)))
    w = (xb - xa) / n
    for j, ye in enumerate((ye0, ye1)):
        bm = bmesh.new()
        for i in range(n):
            if (j, i) in gone or (j, i) in lifted:
                continue
            sa, sb = xa + i * w - 0.02, xa + (i + 1) * w + 0.02
            TRD._corrugated_canopy_y_bm(bm, sa, sb, min(ye, ym), max(ye, ym), eave if ye < ym else ridge,
                                        ridge if ye < ym else eave, waves=int(w / 0.076), amp=0.014, thick=0.004)
        TRD._bm_obj(f"{name}_sheets_{j}", bm, tin, AREA, world_uvs_fn=world_uvs)
        for i in range(n):
            if (j, i) not in lifted:
                continue
            bm = bmesh.new()
            sa, sb = xa + i * w, xa + (i + 1) * w
            TRD._corrugated_canopy_y_bm(bm, sa, sb, min(ye, ym), max(ye, ym), eave if ye < ym else ridge,
                                        ridge if ye < ym else eave, waves=int(w / 0.076), amp=0.014, thick=0.004)
            o = TRD._bm_obj(f"{name}_sheet_torn", bm, tin, AREA, world_uvs_fn=world_uvs)
            if o is not None:
                c = Vector(((sa + sb) / 2, ym, ridge))
                tilt = math.radians(rng.uniform(14, 24)) * (1 if ye < ym else -1)
                o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(tilt, 4, "X") @ Matrix.Translation(-c)
    roof_frame(name, xa, xb, ye0, ye1, ym, eave, ridge, timber, timber)
    for s in (-1, 1):
        verts = [(xa, ym, ridge + 0.05), (xb, ym, ridge + 0.05), (xb, ym + s * 0.2, ridge - 0.2 * k + 0.02),
                 (xa, ym + s * 0.2, ridge - 0.2 * k + 0.02)]
        o = mesh_object(f"{name}_cap", AREA, verts, [(0, 1, 2, 3)], tin)
        if o.data.polygons[0].normal.z < 0:
            o.data.flip_normals()
    return eave, ridge, k


def gable(name, x, out, rect, wtop, k, ridge, hm, overhang=0.6, over_x=0.45, vent=True, skip=()):
    """The gable end over the wall at x (outward `out`): weatherboarded up to the roof's
    underside, bargeboards along the verges, a finial at the apex and, unless `vent` is off, a
    louvred vent under it. Rows in `skip` have fallen off."""
    _x0, _x1, z0, z1 = rect
    ym, half = (z0 + z1) / 2, (z1 - z0) / 2
    base = wtop + 0.1

    def half_at(zz):
        return max(0.0, min(half, half - (zz - (base - 0.06)) / k))

    zb, row = wtop - 0.02, 0
    while zb < ridge - 0.14:
        zt = min(zb + 0.225, ridge - 0.1)
        hb, ht = half_at(zb), half_at(zt)
        if hb < 0.03:
            break
        if row not in skip:
            tb, tt = 0.032, 0.012
            corners = [(x, ym - hb, zb), (x, ym + hb, zb), (x + out * tb, ym + hb, zb), (x + out * tb, ym - hb, zb),
                       (x, ym - ht, zt), (x, ym + ht, zt), (x + out * tt, ym + ht, zt), (x + out * tt, ym - ht, zt)]
            faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
            b = _closed(mesh_object(f"{name}_board_{row}", AREA, corners, faces, hm["weatherboard"]))
            b.data.uv_layers.remove(b.data.uv_layers[0])
            _uv_box(b, hm["weatherboard"], 2.0, 1, 2, v_offset=-wtop, u_offset=0.37 * row)
        zb += 0.2
        row += 1
    # Bargeboards along each verge, in the shutters' green, and the finial.
    eave = base - k * overhang
    bx = x + out * (over_x + 0.02)
    for ye in (z0 - overhang, z1 + overhang):
        d = Vector((0, ym - ye, ridge - eave))
        length = d.length + 0.12
        o = box(f"{name}_bargeboard", AREA, bx - 0.02, bx + 0.02, -length / 2, length / 2, -0.13, 0.13, hm["shutter"],
                edge=0.005)
        o.rotation_euler.x = math.atan2(d.z, d.y)
        o.location = Vector((bx, (ye + ym) / 2, (eave + ridge) / 2 - 0.02))
    tube(f"{name}_finial", AREA, [(bx, ym, ridge - 0.05), (bx, ym, ridge + 0.4), (bx + out * 0.06, ym, ridge + 0.7)],
         0.045, hm["shutter"], sides=6, radius_end=0.008)
    if vent:
        vz = base + (ridge - base) * 0.32
        w = 0.34
        for j in range(6):
            zz = vz + 0.03 + j * 0.065
            o = box(f"{name}_vent_slat", AREA, x + out * 0.04 - 0.01, x + out * 0.04 + 0.01, ym - w, ym + w, zz - 0.026,
                    zz + 0.026, hm["shutter"])
            o.rotation_euler.y = out * math.radians(-38)
        lo, hi = sorted((x + out * 0.01, x + out * 0.065))
        for zz in (vz - 0.06, vz + 0.42):
            box(f"{name}_vent_frame", AREA, lo, hi, ym - w - 0.06, ym + w + 0.06, zz, zz + 0.06, hm["trim"], edge=0.004)
        for yy in (ym - w - 0.06, ym + w):
            box(f"{name}_vent_frame", AREA, lo, hi, yy, yy + 0.06, vz - 0.06, vz + 0.48, hm["trim"], edge=0.004)


def porch_rail(name, a, b, f, post_mat, rail_mat, collide=True):
    """A porch balustrade from a to b (x, z) at floor f: square balusters under a moulded rail."""
    (ax, az), (bx, bz) = a, b
    length = math.hypot(bx - ax, bz - az)
    n = max(2, int(length / 0.11))
    for k in range(n + 1):
        t = k / n
        x, z = ax + (bx - ax) * t, az + (bz - az) * t
        box(f"{name}_baluster", AREA, x - 0.018, x + 0.018, z - 0.018, z + 0.018, f, f + 0.86, post_mat, edge=0.004)
    lo_x, hi_x = sorted((ax, bx))
    lo_z, hi_z = sorted((az, bz))
    box(f"{name}_rail", AREA, lo_x - 0.035, hi_x + 0.035, lo_z - 0.035, hi_z + 0.035, f + 0.86, f + 0.93, rail_mat, edge=0.008)
    box(f"{name}_bottom", AREA, lo_x - 0.025, hi_x + 0.025, lo_z - 0.025, hi_z + 0.025, f + 0.04, f + 0.09, rail_mat, edge=0.005)
    if collide:
        collider(f"{name}", AREA, lo_x - 0.05, hi_x + 0.05, lo_z - 0.05, hi_z + 0.05, f, f + 1.05, "teak")


# ------------------------------------------------------------------ curved placement helper


def _transform_new(before, pivot, target_xy, yaw):
    """Moves and rotates every newly added top-level object from `pivot` to `target_xy` by `yaw`."""
    bpy.context.view_layer.update()
    M = (Matrix.Translation((target_xy[0], target_xy[1], 0.0))
         @ Matrix.Rotation(yaw, 4, "Z")
         @ Matrix.Translation((-pivot[0], -pivot[1], 0.0)))
    for o in AREA.objects:
        if o not in before and o.parent is None:
            o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()
    return M


# ------------------------------------------------------------------ the house with the lamp


def home_west(target_xy=None, yaw=0.0):
    before = set(AREA.objects)
    hm, sm = _house_style_mats("timber_khmer"), W.SM
    iron = sm["iron"]
    rect = x0, x1, z0, z1 = HOME_W
    f, h = FILL + 2.25, 2.45
    rng = np.random.default_rng(83)
    xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    # Use constant pad height FILL while building in local coordinates, then transform cleanly.
    orig_ground = globals()["ground"]
    globals()["ground"] = lambda _x, _y: FILL
    try:
        frame_and_floor("homew", rect, f, (x0 + 0.12, xm, x1 - 0.12), (z0 + 0.12, zm, z1 - 0.12), sm, hm)
        walls("homew", rect, f, h, hm, {
            "n": [(x0 + 0.8, x0 + 1.8, 0.85, 1.85)], "s": [(x0 + 0.8, x0 + 1.8, 0.85, 1.85)],
            "w": [(z0 + 3.9, z0 + 5.0, 0.85, 1.85)],
            "e": [(z0 + 0.4, z0 + 1.25, 0.0, 2.0), (z0 + 3.4, z0 + 4.6, 0.85, 1.85)]})
        window("homew_win_n", "n", rect, x0 + 0.8, x0 + 1.8, f + 0.85, f + 1.85, hm, iron, leaves=((0, 0), (0, 0)))
        window("homew_win_s", "s", rect, x0 + 0.8, x0 + 1.8, f + 0.85, f + 1.85, hm, iron, leaves=((0, 0), (0, 0)))
        window("homew_win_w", "w", rect, z0 + 3.9, z0 + 5.0, f + 0.85, f + 1.85, hm, iron, leaves=((0, 0), (0, 0)))
        # Front soot-oxblood timber shutters crookedly cracked ajar with faint eerie candle glow deep inside!
        window("homew_win_e", "e", rect, z0 + 3.4, z0 + 4.6, f + 0.85, f + 1.85, hm, iron, leaves=((24, 4), (7, 0)))
        door("homew_door", "e", rect, z0 + 0.4, z0 + 1.25, f, 2.0, hm, hm["trim"])
        _yantra_door_charm("homew_yantra", "e", rect, z0 + 0.4, z0 + 1.25, f + 2.04)
        empty("light_flame_home_west", AREA, (x1 - 0.45, z0 + 4.0, f + 1.2), radius=3.8, intensity=1.15)
        # Aged interior teak chest & woven tatami sleeping mat glimpsed through cracked shutter
        box("homew_room_mat", AREA, x1 - 2.15, x1 - 0.95, z0 + 3.25, z0 + 4.35, f + 0.002, f + 0.016, hm["mat_weave"], edge=0.003)
        box("homew_chest", AREA, x0 + 0.2, x0 + 0.75, z0 + 1.4, z0 + 2.5, f, f + 0.5, hm["trim"], edge=0.01)
        wtop = f + h
        # Steep ancient overhanging mossy clay-tiled Khmer roof (`rise=2.35`, `overhang=0.82`)
        _eave, ridge, k = tiled_roof("homew_roof", rect, wtop, 2.35, hm, hm["trim"], rng, overhang=0.82, over_x=0.58)
        gable("homew_gable_e", x1, 1, rect, wtop, k, ridge, hm, overhang=0.82, over_x=0.58)
        gable("homew_gable_w", x0, -1, rect, wtop, k, ridge, hm, overhang=0.82, over_x=0.58, vent=False)
        # Rustic dark-timber front entry veranda under deep mossy clay-tiled hood + bamboo rail & Khmer timber ladder-stair!
        px0, px1, pz0, pz1 = x1, x1 + 1.05, z0, z0 + 1.65
        W.deck("homew_porch", px0, px1, pz0, pz1, f - 0.055, f, sm["deck"], along_x=False)
        for zz in (pz0 + 0.07, pz1 - 0.07):
            tube(f"homew_porch_post_{int(zz * 10)}", AREA, [(px1 - 0.08, zz, FILL - 0.2), (px1 - 0.08, zz, f + 2.04)],
                 0.072, hm["stilt"], sides=8, radius_end=0.064)
            collider("homew_porch_post", AREA, px1 - 0.18, px1 + 0.04, zz - 0.12, zz + 0.12, FILL - 0.1, f, "teak")
        box("homew_porch_beam", AREA, px1 - 0.14, px1 - 0.02, pz0 - 0.1, pz1 + 0.1, f + 2.00, f + 2.10, hm["trim"], edge=0.006)
        collider("homew_porch", AREA, px0, px1, pz0, pz1, f - 0.3, f, "teak")
        _rustic_khmer_rail("homew_porch_rail_n", (px0 + 0.02, pz0 + 0.04), (px1 - 0.08, pz0 + 0.04), f, hm["bamboo"], hm["trim"])
        _rustic_khmer_rail("homew_porch_rail_e", (px1 - 0.08, pz0 + 0.85), (px1 - 0.08, pz1 - 0.08), f, hm["bamboo"], hm["trim"])
        _rustic_khmer_rail("homew_porch_rail_s", (px0 + 0.02, pz1 - 0.04), (px1 - 0.08, pz1 - 0.04), f, hm["bamboo"], hm["trim"])
        hood = tiled_slope("homew_hood", AREA, pz0 - 0.25, pz1 + 0.25, (-1.42, f + 2.02), (0.0, f + 2.45), hm["terracotta"], rng,
                           missing=0.04, seen_below=6)
        hood.matrix_world = Matrix.Translation((x1, 0.0, 0.0)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
        for zz in np.linspace(pz0 - 0.06, pz1 + 0.06, 4):
            tube("homew_hood_rafter", AREA, [(x1 + 0.02, zz, f + 2.41), (x1 + 1.42, zz, f + 1.98)], 0.032, hm["trim"], sides=4)
        box("homew_hood_fascia", AREA, x1 + 1.38, x1 + 1.42, pz0 - 0.25, pz1 + 0.25, f + 1.90, f + 2.04, hm["trim"], edge=0.005)
        _rustic_khmer_stair("homew_stair", px1 + 2.15, px1, pz0 + 0.04, pz0 + 0.84, FILL + 0.02, f, hm["stilt"], hm["bamboo"])
        # Eerie rural Cambodian under-stilt living space (ZERO water jars, ZERO brooms!)
        W.put_scan("clay_stove", x0 + 0.72, z0 + 0.82, FILL, height=0.30, name="homew_stove")
        W.put_scan("kettle", x0 + 0.72, z0 + 0.82, FILL + 0.28, height=0.20, name="homew_kettle")
        W.model("wooden_stool_01", x0 + 1.38, z0 + 0.96, FILL, rot=24, name="homew_cook_stool", height=0.38)
        for j in range(9):
            r = 0.045
            tube("homew_firewood", AREA, [(x0 + 0.35, z0 + 1.5 + (j % 3) * 0.1, FILL + r + (j // 3) * 0.085),
                                          (x0 + 1.15, z0 + 1.5 + (j % 3) * 0.1 + 0.02, FILL + r + (j // 3) * 0.085)], r,
                 m["bark"], sides=7)
        collider("homew_wood", AREA, x0 + 0.3, x0 + 1.2, z0 + 1.4, z0 + 1.85, FILL, FILL + 0.3, "teak")
        kx0, kx1, kz0, kz1 = x1 - 2.2, x1 - 0.45, zm + 0.35, zm + 1.55
        for xx in (kx0 + 0.05, kx1 - 0.05):
            for zz in (kz0 + 0.05, kz1 - 0.05):
                box("homew_kre_leg", AREA, xx - 0.04, xx + 0.04, zz - 0.04, zz + 0.04, FILL, FILL + 0.45, hm["trim"],
                    edge=0.004)
        W.deck("homew_kre", kx0, kx1, kz0, kz1, FILL + 0.45, FILL + 0.49, sm["deck"], width=0.1)
        box("homew_mat", AREA, kx0 + 0.12, kx1 - 0.12, kz0 + 0.10, kz1 - 0.10, FILL + 0.492, FILL + 0.506, hm["mat_weave"], edge=0.004)
        collider("homew_kre", AREA, kx0, kx1, kz0, kz1, FILL, FILL + 0.5, "teak")
        W.put_scan("rice_sack", x0 + 0.55, z1 - 0.6, FILL, yaw=0.4, height=0.55, name="homew_rice")
        W.model("wooden_bucket_01", x0 + 1.22, z1 - 0.62, FILL, rot=18, name="homew_bucket", height=0.32)
        W.put_scan("winnowing_tray", x1 - 0.85, z1 - 0.65, FILL + 0.01, yaw=0.5, name="homew_tray")
        pole = (x1 + 1.4, z1 + 0.9)
        cylinder("homew_line_pole", AREA, pole[0], pole[1], FILL - 0.2, FILL + 2.0, 0.03, m["bark"], verts=8)
        a, b = (x1 - 0.1, z1 - 0.12, FILL + 1.95), (pole[0], pole[1], FILL + 1.95)
        W.sag_wire("homew_line", a, b, 0.12, m["linen"], r=0.004)
        for j, (t0, t1, mat) in enumerate(((0.2, 0.42, m["krama"]), (0.55, 0.85, m["sarong"]))):
            pa = Vector(a).lerp(Vector(b), t0)
            pb = Vector(a).lerp(Vector(b), t1)
            sag = 0.12 * 4 * ((t0 + t1) / 2) * (1 - (t0 + t1) / 2)
            o = cloth(f"homew_washing_{j}", AREA, 0.0, 1.0, pa.z - sag - 0.75, pa.z - sag, 0.0, mat, folds=3, depth=0.02, axis="x")
            d = pb - pa
            o.matrix_world = (Matrix.Translation((pa.x, pa.y, 0.0)) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, "Z")
                              @ Matrix.Scale(d.xy.length, 4, (1, 0, 0)))
        collider("homew_line_pole", AREA, pole[0] - 0.05, pole[0] + 0.05, pole[1] - 0.05, pole[1] + 0.05, FILL, FILL + 2.0, "teak")
    finally:
        globals()["ground"] = orig_ground
    M = _transform_new(before, (xm, zm), target_xy or (xm, zm), yaw)
    return {"wire": tuple(M @ Vector((x1 + 0.05, z1 - 0.3, f + 2.3)))}


# ------------------------------------------------------------------ the abandoned stucco-and-zinc stilt house


def home_east(target_xy=None, yaw=0.0):
    before = set(AREA.objects)
    hm, sm = _house_style_mats("stucco_ruin"), W.SM
    iron = sm["iron"]
    rect = x0, x1, z0, z1 = HOME_E
    f, h = FILL + 2.1, 2.4
    rng = np.random.default_rng(77)
    xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    orig_ground = globals()["ground"]
    globals()["ground"] = lambda _x, _y: FILL
    try:
        # Ancient decrepit stilt shack on gnarled dark timber logs sunk directly into damp earth (one front stilt leaning!)
        frame_and_floor("homee", rect, f, (x0 + 0.12, xm, x1 - 0.12), (z0 + 0.12, z0 + 1.95, z1 - 0.12), sm, hm,
                        lean=((0, 2), math.radians(3.4)), stone_pad=False)
        walls("homee", rect, f, h, hm, {
            "w": [(z0 + 2.3, z0 + 3.15, 0.0, 2.0), (z0 + 0.65, z0 + 1.75, 0.85, 1.85), (z0 + 3.85, z0 + 4.95, 0.85, 1.85)],
            "n": [(x0 + 1.4, x0 + 2.5, 0.85, 1.85)],
            "s": [(x0 + 1.4, x0 + 2.5, 0.85, 1.85)],
            "e": [(z0 + 2.3, z0 + 3.5, 0.85, 1.85)]})
        door("homee_doorway", "w", rect, z0 + 2.3, z0 + 3.15, f, 2.0, hm, hm["trim"], leaf=False)
        _yantra_door_charm("homee_yantra", "w", rect, z0 + 2.3, z0 + 3.15, f + 2.04)
        # Clean, finely detailed weathered Khmer shutters (partially ajar on front, zero messy boards!)
        window("homee_win_w0", "w", rect, z0 + 0.65, z0 + 1.75, f + 0.85, f + 1.85, hm, iron, leaves=((48, 0), (14, 0)))
        window("homee_win_w1", "w", rect, z0 + 3.85, z0 + 4.95, f + 0.85, f + 1.85, hm, iron, leaves=((12, 0), (54, 0)))
        window("homee_win_n", "n", rect, x0 + 1.4, x0 + 2.5, f + 0.85, f + 1.85, hm, iron, leaves=((42, 0), (16, 0)))
        window("homee_win_s", "s", rect, x0 + 1.4, x0 + 2.5, f + 0.85, f + 1.85, hm, iron, leaves=((8, 0), (40, 0)))
        window("homee_win_e", "e", rect, z0 + 2.3, z0 + 3.5, f + 0.85, f + 1.85, hm, iron, leaves=((22, 0), (48, 0)))
        # Ghostly tattered translucent shroud/net drifting inside the pitch-black open doorway
        tube("homee_net_rod", AREA, [(x0 + 0.45, z0 + 0.08, f + 2.12), (x0 + 0.45, z1 - 0.08, f + 2.12)], 0.012, m["bark"], sides=6)
        cloth("homee_net", AREA, z0 + 2.35, z0 + 3.1, f + 0.2, f + 2.115, x0 + 0.45, M2["net"], folds=6, depth=0.05, axis="y")
        wtop = f + h
        # Heavily rusted corroded zinc gable roof with 2 torn/lifted sheets & 1 missing sheet exposing rotting rafters!
        _eave, ridge, k = tin_roof("homee_roof", rect, wtop, 1.75, hm["roof_tin"], hm["trim"], rng,
                                   gone=((0, 2),), lifted=((0, 1), (1, 3)), overhang=0.62, over_x=0.50)
        gable("homee_gable_w", x0, -1, rect, wtop, k, ridge, hm, overhang=0.62, over_x=0.50, vent=True, skip=(2,))
        gable("homee_gable_e", x1, 1, rect, wtop, k, ridge, hm, overhang=0.62, over_x=0.50, vent=False)
        # Weathered wooden top landing porch outside doorway + full climbable Khmer wooden staircase!
        lpx0, lpx1, lpz0, lpz1 = x0 - 1.05, x0, z0 + 2.08, z0 + 3.38
        W.deck("homee_porch", lpx0, lpx1, lpz0, lpz1, f - 0.055, f, sm["deck"], along_x=False)
        for zz in (lpz0 + 0.07, lpz1 - 0.07):
            tube(f"homee_porch_post_{int(zz * 10)}", AREA, [(lpx0 + 0.08, zz, FILL - 0.25), (lpx0 + 0.08, zz, f + 0.90)],
                 0.068, hm["stilt"], sides=8, radius_end=0.060)
            collider("homee_porch_post", AREA, lpx0 - 0.04, lpx0 + 0.18, zz - 0.12, zz + 0.12, FILL - 0.1, f, "teak")
        collider("homee_porch", AREA, lpx0, lpx1, lpz0, lpz1, f - 0.3, f, "teak")
        _rustic_khmer_rail("homee_porch_rail_n", (lpx0 + 0.08, lpz0 + 0.05), (lpx1 - 0.02, lpz0 + 0.05), f, hm["plank_board"], hm["trim"])
        _rustic_khmer_rail("homee_porch_rail_s", (lpx0 + 0.08, lpz1 - 0.05), (lpx1 - 0.02, lpz1 - 0.05), f, hm["plank_board"], hm["trim"])
        sx, sz0, sz1 = lpx0 - 2.35, z0 + 2.26, z0 + 3.20
        _rustic_khmer_stair("homee_stair", sx, lpx0, sz0, sz1, FILL + 0.02, f, hm["stilt"], hm["plank_board"])
        # Eerie abandoned relics under the dark stilt shadows (ZERO water/clay jars, ZERO white chair!)
        W.model("wooden_barrels_01", x1 - 0.85, z0 + 0.85, FILL, rot=15, name="homee_barrel", height=0.85)
        collider("homee_barrel", AREA, x1 - 1.25, x1 - 0.45, z0 + 0.45, z0 + 1.25, FILL, FILL + 0.85, "teak")
        W.model("wooden_crate_02", x0 + 1.25, z1 - 0.95, FILL, rot=12, name="homee_crate", height=0.52)
        # Dense natural ferns & weeds creeping around the damp timber stilt bases!
        weeds = VN.poly_haven("weed_plant_02") + VN.poly_haven("fern_02") + VN.poly_haven("nettle_plant")
        rr = np.random.default_rng(31)
        for j in range(28):
            x, z = rr.uniform(x0 - 0.9, x1 + 0.7), rr.uniform(z0 - 0.7, z1 + 0.7)
            if x0 - 2.5 < x < x0 and sz0 - 0.35 < z < sz1 + 0.35:
                continue
            o = VN.put(AREA, weeds[j % len(weeds)], x, z, lambda _a, _b: FILL, rr.uniform(0, math.tau), rr.uniform(0.45, 0.76))
            o.name = f"homee_weed_{j}"
    finally:
        globals()["ground"] = orig_ground
    _transform_new(before, (xm, zm), target_xy or (xm, zm), yaw)
