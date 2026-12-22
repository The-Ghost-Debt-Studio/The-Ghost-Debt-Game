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
            "weatherboard": lib("M_ep2_homew_weatherboard", "weathered_brown_planks", tile=1.4, tint=(0.56, 0.44, 0.34)),
            "room_boards": lib("M_ep2_homew_room", "dark_wooden_planks", tile=1.3, tint=(0.48, 0.38, 0.30)),
            "ceiling": lib("M_ep2_homew_ceiling", "old_planks_02", tile=1.4, tint=(0.42, 0.34, 0.26)),
            "shutter": lib("M_ep2_homew_shutter", "wood_shutter", tile=0.75, colour=(0.24, 0.10, 0.08)),
            "trim": lib("M_ep2_homew_trim", "rosewood_veneer1", tile=1.0, tint=(0.38, 0.28, 0.22)),
            "terracotta": lib("M_ep2_homew_tile", "clay_roof_tiles_02", tile=1.2, tint=(0.56, 0.30, 0.20)),
            "plinth": lib("M_ep2_homew_plinth", "mossy_sandstone", tile=1.1, tint=(0.58, 0.56, 0.50)),
            "mat_weave": lib("M_ep2_homew_mat", "tatami_mat_borderless", tile=0.55, tint=(0.68, 0.60, 0.46)),
        }
    else:
        mats = {
            "weatherboard": lib("M_ep2_homee_stucco", "rough_plaster_broken", tile=1.6, tint=(0.56, 0.54, 0.48)),
            "room_boards": lib("M_ep2_homee_room", "clay_plaster", tile=1.5, tint=(0.46, 0.44, 0.38)),
            "ceiling": lib("M_ep2_homee_ceiling", "moss_wood", tile=1.4, tint=(0.40, 0.38, 0.32)),
            "shutter": lib("M_ep2_homee_shutter", "wood_shutter", tile=0.75, colour=(0.14, 0.19, 0.24)),
            "trim": lib("M_ep2_homee_trim", "moss_wood", tile=1.1, tint=(0.44, 0.40, 0.34)),
            "terracotta": lib("M_ep2_homee_tin", "rusty_metal", tile=1.3, tint=(0.56, 0.44, 0.36)),
            "plinth": lib("M_ep2_homee_plinth", "red_brick", tile=1.0, tint=(0.54, 0.40, 0.34)),
            "roof_tin": lib("M_ep2_homee_roof_tin", "rusty_metal", tile=1.4, tint=(0.54, 0.44, 0.38)),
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
    """A window in a weatherboarded wall: a teak frame through the wall's depth, a sill board,
    iron bars, and two louvred shutters hung outside. `leaves`: (open degrees, droop) for each
    leaf, or None where it has gone."""
    x0, x1, z0, z1 = rect
    along_x, fixed, s = _wall_axis(side, x0, x1, z0, z1)
    lo, hi = sorted((fixed - s * 0.07, fixed + s * 0.045))

    def bx(nm, p0, p1, q0, q1, z_0, z_1, mat):
        if along_x:
            return box(nm, AREA, p0, p1, q0, q1, z_0, z_1, mat, edge=0.004)
        return box(nm, AREA, q0, q1, p0, p1, z_0, z_1, mat, edge=0.004)

    for p in (a - 0.05, b):
        bx(f"{name}_jamb", p, p + 0.05, lo, hi, sill, head, hm["trim"])
    bx(f"{name}_head", a - 0.09, b + 0.09, lo, hi, head, head + 0.07, hm["trim"])
    sl = sorted((fixed - s * 0.07, fixed + s * 0.09))
    bx(f"{name}_sill", a - 0.1, b + 0.1, sl[0], sl[1], sill - 0.045, sill, hm["trim"])
    if bars:
        window_bars(f"{name}_bars", AREA, along_x, fixed - s * 0.02, a, b, sill, head, iron, count=4)
    w = (b - a) / 2 - 0.005
    h = head - sill - 0.01
    off = fixed + s * 0.055
    if along_x:
        hinges = ((a, off, sill + 0.005), (b, off, sill + 0.005))
        dirs, out = ((1, 0), (-1, 0)), (0, s)
    else:
        hinges = ((off, a, sill + 0.005), (off, b, sill + 0.005))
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


def frame_and_floor(name, rect, f, posts_x, posts_z, sm, hm, skip=(), lean=None):
    """Chamfered posts on plastered brick plinths carrying girders, joists and the plank
    floor at f; the posts run on up to the wall plate, as a Khmer house's do."""
    x0, x1, z0, z1 = rect
    for i, px in enumerate(posts_x):
        for j, pz in enumerate(posts_z):
            if (i, j) in skip:
                continue
            g = ground(px, pz)
            objs = plinth_post(f"{name}_post_{i}_{j}", AREA, px, pz, f + 2.42 - g, sm["dark_wood"], hm["plinth"],
                               size=0.2, plinth=0.42, plinth_h=0.42)
            for o in objs:
                o.location.z += g
            if lean and (i, j) == lean[0]:
                c = Vector((px, pz, g + 0.47))
                objs[0].matrix_world = (Matrix.Translation(c) @ Matrix.Rotation(lean[1], 4, "Y") @ Matrix.Translation(-c)
                                        @ objs[0].matrix_world)
            collider(f"{name}_post", AREA, px - 0.22, px + 0.22, pz - 0.22, pz + 0.22, g - 0.1, f, "stone")
    for pz in posts_z:
        box(f"{name}_girder", AREA, x0 - 0.1, x1 + 0.1, pz - 0.08, pz + 0.08, f - 0.32, f - 0.1, sm["dark_wood"], edge=0.01)
    for px in np.linspace(x0 + 0.05, x1 - 0.05, int((x1 - x0) / 0.55) + 1):
        box(f"{name}_joist", AREA, px - 0.035, px + 0.035, z0, z1, f - 0.1, f - 0.06, sm["dark_wood"], edge=0.004)
    W.deck(f"{name}_floor", x0, x1, z0, z1, f - 0.06, f, sm["deck"], along_x=True)
    collider(f"{name}_floor", AREA, x0, x1, z0, z1, f - 0.3, f, "teak")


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
        # Front oxblood-wood louvered shutters cracked slightly ajar with eerie warm candle glow inside
        window("homew_win_e", "e", rect, z0 + 3.4, z0 + 4.6, f + 0.85, f + 1.85, hm, iron, leaves=((18, 0), (8, 0)))
        door("homew_door", "e", rect, z0 + 0.4, z0 + 1.25, f, 2.0, hm, sm["dark_wood"])
        empty("light_flame_home_west", AREA, (x1 - 0.45, z0 + 4.0, f + 1.2), radius=4.2, intensity=1.4)
        # Clean interior teak chest & woven tatami sleeping mat visible through cracked shutter
        box("homew_room_mat", AREA, x1 - 2.15, x1 - 0.95, z0 + 3.25, z0 + 4.35, f + 0.002, f + 0.016, hm["mat_weave"], edge=0.003)
        box("homew_chest", AREA, x0 + 0.2, x0 + 0.75, z0 + 1.4, z0 + 2.5, f, f + 0.5, sm["dark_wood"], edge=0.01)
        wtop = f + h
        _eave, ridge, k = tiled_roof("homew_roof", rect, wtop, 2.0, hm, sm["dark_wood"], rng)
        gable("homew_gable_e", x1, 1, rect, wtop, k, ridge, hm)
        gable("homew_gable_w", x0, -1, rect, wtop, k, ridge, hm, vent=False)
        # Covered dark-timber front porch under clay-tiled hood + sturdy wooden stair to yard
        px0, px1, pz0, pz1 = x1, x1 + 1.0, z0, z0 + 1.6
        W.deck("homew_porch", px0, px1, pz0, pz1, f - 0.06, f, sm["deck"], along_x=False)
        for zz in (pz0 + 0.06, pz1 - 0.06):
            objs = plinth_post(f"homew_porch_post_{int(zz * 10)}", AREA, px1 - 0.07, zz, f + 2.06 - FILL, sm["dark_wood"],
                               hm["plinth"], size=0.12, plinth=0.3, plinth_h=0.3)
            for o in objs:
                o.location.z += FILL
            collider("homew_porch_post", AREA, px1 - 0.22, px1 + 0.08, zz - 0.15, zz + 0.15, FILL - 0.1, f, "stone")
        box("homew_porch_beam", AREA, px1 - 0.13, px1 - 0.01, pz0 - 0.1, pz1 + 0.1, f + 2.02, f + 2.12, sm["dark_wood"], edge=0.006)
        collider("homew_porch", AREA, px0, px1, pz0, pz1, f - 0.3, f, "teak")
        porch_rail("homew_porch_rail_n", (px0 + 0.02, pz0 + 0.03), (px1 - 0.1, pz0 + 0.03), f, hm["trim"], sm["dark_wood"])
        porch_rail("homew_porch_rail_e", (px1 - 0.07, pz0 + 0.8), (px1 - 0.07, pz1 - 0.1), f, hm["trim"], sm["dark_wood"])
        porch_rail("homew_porch_rail_s", (px0 + 0.02, pz1 - 0.03), (px1 - 0.1, pz1 - 0.03), f, hm["trim"], sm["dark_wood"])
        hood = tiled_slope("homew_hood", AREA, pz0 - 0.2, pz1 + 0.2, (-1.3, f + 2.06), (0.0, f + 2.42), hm["terracotta"], rng,
                           missing=0.0, seen_below=6)
        hood.matrix_world = Matrix.Translation((x1, 0.0, 0.0)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
        for zz in np.linspace(pz0 - 0.04, pz1 + 0.04, 4):
            tube("homew_hood_rafter", AREA, [(x1 + 0.02, zz, f + 2.39), (x1 + 1.3, zz, f + 2.03)], 0.03, sm["dark_wood"], sides=4)
        box("homew_hood_fascia", AREA, x1 + 1.28, x1 + 1.31, pz0 - 0.2, pz1 + 0.2, f + 1.95, f + 2.07, hm["trim"], edge=0.004)
        valance("homew_hood_valance", AREA, False, x1 + 1.31, pz0 - 0.2, pz1 + 0.2, f + 2.02, hm["shutter"], drop=0.16)
        W.stair("homew_stair", (px1 + 2.3, pz0 + 0.0, pz0 + 0.8), (px1, f), FILL + 0.02, sm["dark_wood"], sm["deck"], open_z=pz0)
        # Clean, grounded rural Cambodian under-stilt living space (ZERO malformed broom scan or floating hammock strip!)
        W.put_scan("water_jar", x1 - 0.55, z1 - 0.55, FILL, height=0.78, name="homew_jar")
        W.put_scan("water_jar", x1 - 1.30, z1 - 0.48, FILL, yaw=1.2, height=0.72, name="homew_jar")
        collider("homew_jars", AREA, x1 - 1.65, x1 - 0.1, z1 - 0.95, z1 - 0.1, FILL, FILL + 0.8, "stone")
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
                box("homew_kre_leg", AREA, xx - 0.04, xx + 0.04, zz - 0.04, zz + 0.04, FILL, FILL + 0.45, sm["dark_wood"],
                    edge=0.004)
        W.deck("homew_kre", kx0, kx1, kz0, kz1, FILL + 0.45, FILL + 0.49, sm["deck"], width=0.1)
        # Full-size neatly laid woven reed mat covering the wooden kre sleeping platform!
        box("homew_mat", AREA, kx0 + 0.12, kx1 - 0.12, kz0 + 0.10, kz1 - 0.10, FILL + 0.492, FILL + 0.506, hm["mat_weave"], edge=0.004)
        collider("homew_kre", AREA, kx0, kx1, kz0, kz1, FILL, FILL + 0.5, "teak")
        W.put_scan("rice_sack", x0 + 0.55, z1 - 0.6, FILL, yaw=0.4, height=0.55, name="homew_rice")
        W.model("wooden_bucket_01", x0 + 1.22, z1 - 0.62, FILL, rot=18, name="homew_bucket", height=0.32)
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
        frame_and_floor("homee", rect, f, (x0 + 0.12, xm, x1 - 0.12), (z0 + 0.12, z0 + 1.95, z1 - 0.12), sm, hm)
        # Clean crumbling colonial stucco & mossy-brick architectural walls with recessed dark windows (no random jagged holes!)
        walls("homee", rect, f, h, hm, {
            "w": [(z0 + 2.3, z0 + 3.15, 0.0, 2.0), (z0 + 0.65, z0 + 1.75, 0.85, 1.85), (z0 + 3.85, z0 + 4.95, 0.85, 1.85)],
            "n": [(x0 + 1.4, x0 + 2.5, 0.85, 1.85)],
            "s": [(x0 + 1.4, x0 + 2.5, 0.85, 1.85)],
            "e": [(z0 + 2.3, z0 + 3.5, 0.85, 1.85)]})
        door("homee_doorway", "w", rect, z0 + 2.3, z0 + 3.15, f, 2.0, hm, sm["dark_wood"], leaf=False)
        # Eerie crookedly half-opened slate-indigo colonial louvered shutters over rusted iron bars
        window("homee_win_w0", "w", rect, z0 + 0.65, z0 + 1.75, f + 0.85, f + 1.85, hm, iron, leaves=((48, 4), (12, 0)))
        window("homee_win_w1", "w", rect, z0 + 3.85, z0 + 4.95, f + 0.85, f + 1.85, hm, iron, leaves=((14, 0), (62, -3)))
        window("homee_win_n", "n", rect, x0 + 1.4, x0 + 2.5, f + 0.85, f + 1.85, hm, iron, leaves=((72, 6), (18, 0)))
        window("homee_win_s", "s", rect, x0 + 1.4, x0 + 2.5, f + 0.85, f + 1.85, hm, iron, leaves=((8, 0), (42, 0)))
        window("homee_win_e", "e", rect, z0 + 2.3, z0 + 3.5, f + 0.85, f + 1.85, hm, iron, leaves=((22, 0), (54, 0)))
        # Faint ghostly translucent curtain stirring softly inside the dark open doorway
        tube("homee_net_rod", AREA, [(x0 + 0.45, z0 + 0.08, f + 2.12), (x0 + 0.45, z1 - 0.08, f + 2.12)], 0.012, m["bark"], sides=6)
        cloth("homee_net", AREA, z0 + 2.35, z0 + 3.1, f + 0.2, f + 2.115, x0 + 0.45, M2["net"], folds=6, depth=0.05, axis="y")
        wtop = f + h
        # Rusted corrugated iron gable roof (cleanly weathered, zero randomly scattered ground sheet junk!)
        _eave, ridge, k = tin_roof("homee_roof", rect, wtop, 1.65, hm["roof_tin"], m["bark"], rng, gone=(), lifted=())
        gable("homee_gable_w", x0, -1, rect, wtop, k, ridge, hm, overhang=0.5, over_x=0.4, vent=True)
        gable("homee_gable_e", x1, 1, rect, wtop, k, ridge, hm, overhang=0.5, over_x=0.4, vent=False)
        # Clean weathered timber entry stair leading up to the dark open doorway (every tread level & solid!)
        sx, sz0, sz1 = x0 - 2.3, z0 + 2.32, z0 + 3.12
        for side in (sz0 + 0.04, sz1 - 0.04):
            tube("homee_stair_stringer", AREA, [(sx, side, FILL), (x0, side, f - 0.05)], 0.05, sm["dark_wood"], sides=4)
        for j in range(10):
            t = (j + 0.5) / 10
            x = sx + (x0 - sx) * t
            y = FILL + (f - FILL) * (j + 1) / 10
            box("homee_stair_tread", AREA, x - 0.11, x + 0.11, sz0 + 0.02, sz1 - 0.02, y - 0.04, y, sm["deck"], edge=0.004)
        collider("homee_stair", AREA, sx - 0.1, x0, sz0, sz1, FILL, f + 0.4, "teak")
        # Clean, eerie grounded rural relics under the abandoned stilts (upright weathered barrel, crate, jar & stool)
        W.model("wooden_barrels_01", x1 - 0.85, z0 + 0.85, FILL, rot=15, name="homee_barrel", height=0.85)
        collider("homee_barrel", AREA, x1 - 1.25, x1 - 0.45, z0 + 0.45, z0 + 1.25, FILL, FILL + 0.85, "teak")
        W.model("wooden_crate_02", x0 + 1.25, z1 - 0.95, FILL, rot=12, name="homee_crate", height=0.52)
        W.put_scan("jar_plain", x0 + 0.85, z0 + 0.82, FILL, yaw=1.6, height=0.58, name="homee_jar")
        W.model("painted_wooden_chair_01", x0 + 2.25, z1 - 1.15, FILL, rot=145, name="homee_chair", height=0.86)
        # Subtle natural low ferns & weeds hugging the damp brick foundation (realistic natural scale!)
        weeds = VN.poly_haven("weed_plant_02") + VN.poly_haven("fern_02") + VN.poly_haven("nettle_plant")
        rr = np.random.default_rng(31)
        for j in range(22):
            x, z = rr.uniform(x0 - 0.8, x1 + 0.6), rr.uniform(z0 - 0.6, z1 + 0.6)
            if x0 - 2.5 < x < x0 and sz0 - 0.3 < z < sz1 + 0.3:
                continue
            o = VN.put(AREA, weeds[j % len(weeds)], x, z, lambda _a, _b: FILL, rr.uniform(0, math.tau), rr.uniform(0.42, 0.72))
            o.name = f"homee_weed_{j}"
    finally:
        globals()["ground"] = orig_ground
    _transform_new(before, (xm, zm), target_xy or (xm, zm), yaw)
