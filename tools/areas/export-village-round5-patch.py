"""Headless Blender exporter for the Episode 1 village round-5 props pass (Dec 4, 2026).

Re-exports the round-4 builders with the normals bug fixed, and adds the round-5 work:

  1. Images 1 & 2 — black ends on rolled mats and every round-4 prop. Round 4 shaded every
     part fully smooth, so each cylinder's cap normals bled along its whole length and one
     end of every rolled mat, post and plank went pitch black. `PartBatch.build` now splits
     normals at hard edges, and the rolled mats are rebuilt as a real spiral-rolled sheet
     (layers visible at the ends) instead of a capped cylinder.
  2. Image 3 — the doubled pillows on Yay Mey's and the back bedroom's sleeping mats were
     laid 0.26 m apart but each 0.36 m wide, so they sank into each other. Rebuilt a little
     narrower with a clear hand's-width gap between them.
  3. Image 4 — the walkway bridge from the main house's west gallery to the kitchen house:
     a real stilted timber bridge (hewn posts on stone pads, through-bolted girders, cross
     bearers, X-bracing, knee braces, joists, uneven weathered deck planks with nails,
     fascia boards, and a balustrade of square posts, handrail, mid and bottom rails and
     flat slat balusters, a few missing).
  4. Image 5 — the loft stair. The 0.48 m ladder at 71° is replaced by a walkable stair:
     three block steps up to a corner landing, then a 0.87 m flight of nine open treads at
     41° along the loom room's west wall, handrails both sides, newel posts and a guard
     round the stairwell in the attic. The ceiling, joists, trimmers and attic floor are
     rebuilt round the larger stairwell (the attic headroom needs it), with ramp colliders
     so Sora walks up (no ladder volume).
  5. Image 6 — the attic room: a proper dressmaker's dummy on a tripod with a dust cloth
     over one shoulder, a camphorwood chest with a domed lid, iron straps and corner
     plates, a slatted crate with old ledgers and a gingham cloth, a framed canvas turned
     to the rafters, spiral-rolled mats, a coiled rope, stacked earthenware pots, a bundle
     of bamboo poles and hewn king-post trusses; the gingham cloth left floating in the air
     is removed.
  6. Small houses: crossed timber finials at the real ends of each thatch ridge (round 4 put
     them in mid-air over the long eaves), bamboo ridge poles and tied thatch ridge rolls,
     bamboo hold-down poles over the thatch, X-bracing and rattan lashings between stilts,
     and life under the houses (jars, firewood, baskets, a plough, a fish trap).

Blender axes: X east, Y north, Z up (Babylon: x = -X, y = Z, z = -Y).

Run:
    /opt/homebrew/bin/blender -b art-source/blender/ep1/ep1_area_village.blend \\
        -P tools/areas/export-village-round5-patch.py -- /tmp/village_round5_patch.glb
"""
import importlib.util
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))

_spec = importlib.util.spec_from_file_location(
    "village_round4", os.path.join(ROOT, "tools", "areas", "export-village-round4-patch.py")
)
R4 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R4)

import house_props as HP  # noqa: E402
import shrine_craft as SC  # noqa: E402

FLOOR, ZW, JZ, ATTIC_Z = R4.FLOOR, R4.ZW, R4.JZ, R4.ATTIC_Z
M = R4.stub_mat
place = SC.place

# The stairwell through the loom room's ceiling and the attic floor (Blender x0, x1, y0, y1).
# It runs to the north wall: the strip under the eave is too low to use, and keeping it
# left too little headroom at the foot of the flight.
WELL = (-5.94, -4.97, 19.10, 21.94)
# The stair: west stringer against the wall (clear of the folded gallery door leaf at
# x <= -5.85), the flight rising south from the landing to the attic floor.
ST_X0, ST_X1 = -5.84, -4.97
LAND_Y0, LAND_Y1 = 21.15, 21.92
LAND_X1 = -4.67
LAND_Z = 3.30
RISERS = 10
RISE = (ATTIC_Z - LAND_Z) / RISERS
GOING = (LAND_Y0 - WELL[2]) / (RISERS - 1)


def build(batch, coll, prefix, sharp=50.0):
    """Builds a shrine_craft Batch and names each object `<prefix>_<material>`."""
    objs = batch.build(coll, sharp=math.radians(sharp), prefix=prefix)
    for mat, obj in objs.items():
        nm = mat.name.replace("__stub__", "").replace(".", "_")
        obj.name = f"{prefix}_{nm}"
        obj.data.name = obj.name
    return objs


def frame(p0, p1, up=(0.0, 0.0, 1.0)):
    """A matrix whose local x runs p0 -> p1 (centred between them) and its length."""
    a, b = Vector(p0), Vector(p1)
    d = b - a
    length = d.length
    x = d / length
    upv = Vector(up)
    if abs(x.dot(upv)) > 0.97:
        upv = Vector((0.0, 1.0, 0.0)) if abs(x.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    y = upv.cross(x).normalized()
    z = x.cross(y).normalized()
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = (a + b) * 0.5
    return m, length


def beam(b, mat, p0, p1, w, h, up=(0.0, 0.0, 1.0), **kw):
    """A squared timber from p0 to p1, `w` across and `h` deep (grain along it)."""
    m, length = frame(p0, p1, up)
    b.box(mat, (length, w, h), (0.0, 0.0, 0.0), xf=m, **kw)


def pole(b, mat, p0, p1, r0, r1=None, sides=10, cap=True):
    """A round pole (bamboo, sapling, rod) with closed ends."""
    r1 = r0 if r1 is None else r1
    m, length = frame(p0, p1)
    prof = [(0.0, -length / 2), (r0, -length / 2), (r1, length / 2), (0.0, length / 2)] if cap else [
        (r0, -length / 2), (r1, length / 2)]
    rot = m @ Matrix.Rotation(math.pi / 2, 4, "Y")
    b.lathe(mat, prof, xf=rot, segments=sides, tile=0.6, cap=False)


def ring(b, mat, centre, axis, radius, thick, n=16, m=6):
    """A lashing or band: a torus round `axis`."""
    ax = Vector(axis).normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(ax.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = ax.cross(ref).normalized()
    v = ax.cross(u).normalized()
    c = Vector(centre)
    verts, faces, uvs = [], [], []
    for i in range(n + 1):
        phi = math.tau * i / n
        rd = u * math.cos(phi) + v * math.sin(phi)
        for j in range(m + 1):
            th = math.tau * j / m
            verts.append(tuple(c + rd * (radius + thick * math.cos(th)) + ax * thick * math.sin(th)))
            uvs.append((i / n * 3.0, j / m))
    for i in range(n):
        for j in range(m):
            a = i * (m + 1) + j
            faces.append((a, a + m + 1, a + m + 2, a + 1))
    b.add(mat, verts, faces, uvs, smooth=True)


def quad_collider(coll, name, corners, surface="teak"):
    """A sloped walking surface (ramp) for the player: two triangles."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(c) for c in corners], [], [(0, 1, 2, 3)])
    obj = bpy.data.objects.new(name, mesh)
    obj["surface"] = surface
    coll.objects.link(obj)
    return obj


box_col = R4.make_collider_box


# ------------------------------------------------------------------ rolled reed mats (Images 1 & 2)


def tag_explicit_uv(pb, mat_name, first_face):
    """Marks faces added to a round-4 PartBatch since `first_face` as keeping their UVs."""
    bm = pb.bm(mat_name)
    layer = bm.faces.layers.int.get("xuv") or bm.faces.layers.int.new("xuv")
    bm.faces.ensure_lookup_table()
    for f in bm.faces[first_face:]:
        f[layer] = 1


def rolled_sheet(add_quads, cx, cy, z_floor, length, radius, yaw, turns=3.4, thick=0.0042, seed=0):
    """A reed mat really rolled up: an Archimedean spiral sheet with thickness, its loose
    outer edge lying on the floor, its layers showing at both ends. `add_quads(verts,
    quads, uvs)` receives world-space geometry."""
    rng = np.random.default_rng(seed)
    r_in = radius * 0.32
    nu = int(turns * 26)
    nv = 8
    theta_max = turns * math.tau
    gap = (radius - r_in) / turns
    ca, sa = math.cos(yaw), math.sin(yaw)
    zc = z_floor + radius + thick * 0.5
    squash = 0.94
    wob = rng.uniform(0, math.tau, 3)

    def to_world(x, ry, rz):
        # Local: x along the roll, (ry, rz) round it; flatten the roll a little under its weight.
        rz *= squash
        return (cx + ca * x - sa * ry, cy + sa * x + ca * ry, zc - radius * (1 - squash) + rz)

    # Spiral arc lengths for the texture's v.
    thetas = [theta_max * i / nu for i in range(nu + 1)]
    radii = [r_in + (radius - r_in) * t / theta_max for t in thetas]
    arc = [0.0]
    for i in range(1, nu + 1):
        arc.append(arc[-1] + 0.5 * (radii[i] + radii[i - 1]) * (thetas[i] - thetas[i - 1]))

    verts, quads, uvs = [], [], []
    rows = {}
    for side, off in (("o", thick * 0.5), ("i", -thick * 0.5)):
        for i in range(nu + 1):
            # The outermost end of the sheet lies at the bottom (angle measured from straight
            # down), so the loose edge rests on the floor instead of floating.
            t = thetas[i]
            ang = -math.pi / 2 - (theta_max - t)
            r = radii[i] + off
            for j in range(nv + 1):
                fx = j / nv
                x = (fx - 0.5) * length
                # Hand-rolled: layers sit a little loose and skewed toward the ends.
                skew = 0.004 * math.sin(fx * math.pi * 2 + wob[0]) * (t / theta_max)
                ry = math.cos(ang) * r
                rz = math.sin(ang) * r
                rows[(side, i, j)] = len(verts)
                verts.append(to_world(x + skew, ry, rz))
                uvs.append((x + length, arc[i] / 0.9))
    q = rows.__getitem__
    for i in range(nu):
        for j in range(nv):
            quads.append((q(("o", i, j)), q(("o", i + 1, j)), q(("o", i + 1, j + 1)), q(("o", i, j + 1))))
            quads.append((q(("i", i, j + 1)), q(("i", i + 1, j + 1)), q(("i", i + 1, j)), q(("i", i, j))))
        for j in (0, nv):
            quads.append((q(("o", i, j)), q(("i", i, j)), q(("i", i + 1, j)), q(("o", i + 1, j))))
    for i in (0, nu):
        for j in range(nv):
            quads.append((q(("o", i, j)), q(("o", i, j + 1)), q(("i", i, j + 1)), q(("i", i, j))))
    add_quads(verts, quads, uvs)
    del gap
    return zc


def add_rolled_reed_mat_v5(pb, cx, cy, z_floor, length=0.92, radius=0.072, yaw=0.0):
    """Replaces round 4's capped cylinder (whose far end lit black) with a true rolled mat."""
    import bmesh

    mat = "M_reed_mat"
    bm = pb.bm(mat)
    bm.faces.ensure_lookup_table()
    first = len(bm.faces)
    uv_layer = bm.loops.layers.uv.verify()

    def add_quads(verts, quads, uvs):
        bv = [bm.verts.new(v) for v in verts]
        for qd in quads:
            try:
                f = bm.faces.new([bv[k] for k in qd])
            except ValueError:
                continue
            for lp, k in zip(f.loops, qd):
                lp[uv_layer].uv = uvs[k]

    seed = int(abs(cx * 131 + cy * 71)) % 9973
    zc = rolled_sheet(add_quads, cx, cy, z_floor, length, radius, yaw, seed=seed)
    bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[first:])
    tag_explicit_uv(pb, mat, first)
    dx, dy = math.cos(yaw), math.sin(yaw)
    # Two twisted rattan ties pulled tight round the roll, knotted on top.
    for t in (-0.3, 0.3):
        tx, ty = cx + dx * length * t, cy + dy * length * t
        for k in (-0.007, 0.007):
            pb.torus("M_rk_rattan", (tx + dx * k, ty + dy * k, zc - radius * 0.03), (dx, dy, 0.0),
                     radius * 0.97 + 0.004, 0.0042, n=22, m=6)
        pb.box("M_rk_rattan", (0.018, 0.02, 0.012), (tx, ty, zc + radius * 0.92), rot=(0, 0, yaw), bevel=0.003)


R4.add_rolled_reed_mat = add_rolled_reed_mat_v5


# ------------------------------------------------------------------ pillows (Image 3)


def build_pillows(coll):
    """Two pillows per shared sleeping mat, each 0.33 m wide with a clear gap between."""
    rng = np.random.default_rng(1204)
    beds = [
        # (name, mat centre x, y, rotation, pillows) — from house_dressing.py's sleeping_mat_bed calls.
        ("yaymey", -3.55, 13.35, math.pi / 2, ("embroidered", "floral")),
        ("bedroom", -5.6, 29.15, 0.0, ("embroidered", "gingham")),
    ]
    for name, x, y, rot, keys in beds:
        b = SC.Batch(f"r5_pillows_{name}")
        xf = Matrix.Translation((x, y, FLOOR)) @ Matrix.Rotation(rot, 4, "Z")
        for k, key in enumerate(keys):
            side = -1 if k == 0 else 1
            HP.pillow(b, M(f"M_hp_pillow_{key}"), xf @ place(-0.71, side * 0.205, 0.008, rz=side * 0.025),
                      L=0.54, W=0.33, H=0.135, rng=rng)
        build(b, coll, f"r5_pillows_{name}", sharp=70)


# ------------------------------------------------------------------ walkway bridge (Image 4)


def build_walkway(coll, gnd):
    """The bridge from the main house's west gallery (x = -8) to the kitchen house's east
    door (x = -20): a stilted timber bridge built the way a village carpenter would."""
    rng = np.random.default_rng(419)
    b = SC.Batch("r5_walkway")
    hewn, teak, dark = M("M_rk_hewn"), M("M_fu_post_wood"), M("M_hr_dark_teak")
    deck_a, deck_b = M("M_rk_boards"), M("M_sh_attic_planks")
    slat, iron, stone, rattan = M("M_rk_planks"), M("M_hr_cast_iron"), M("M_r5_footing_stone"), M("M_rk_rattan")
    x0, x1, y0, y1 = -20.0, -8.0, 18.55, 19.75
    top = FLOOR
    deck_t = 0.045
    joist_top = top - deck_t
    joist_h = 0.11
    gird_top = joist_top - joist_h
    gird_h = 0.22
    py = (y0 - 0.07, y1 + 0.07)          # post centres, just outside the deck
    gy = (y0 + 0.07, y1 - 0.07)          # girder centres, bolted to the posts' inner faces
    bents = [-18.95, -16.95, -14.95, -12.95, -10.95, -8.95]
    rail_top = top + 0.95

    # Posts on stone pads, bearers, X-braces and knee braces at every bent.
    for bx in bents:
        for yy in py:
            g = gnd(bx, yy)
            pad = 0.12 + rng.uniform(-0.01, 0.02)
            b.box(stone, (0.36, 0.34, pad + 0.12), (bx, yy, g - 0.12 + (pad + 0.12) / 2),
                  rough=(0.012, 7.0), rng=rng, grain=False, tile=0.6, max_cuts=3)
            lean = rng.normal(0, 0.006)
            b.box(hewn, (0.15, 0.15, rail_top + 0.06 - (g + pad)), (bx + lean, yy, (g + pad + rail_top + 0.06) / 2),
                  chamfer=0.012, jitter=0.003, rng=rng, tile=1.2)
            # Post cap (rain-shedding pyramid) above the handrail.
            b.lathe(teak, [(0.085, 0.0), (0.085, 0.02), (0.0, 0.07)], xf=place(bx + lean, yy, rail_top + 0.06),
                    segments=4, phase=math.pi / 4, tile=0.3, cap=False)
            # Iron through-bolts holding girder and bearer.
            for zb in (gird_top + gird_h * 0.3, gird_top + gird_h * 0.72):
                sgn = 1 if yy < (y0 + y1) / 2 else -1
                pole(b, iron, (bx - 0.04, yy - sgn * 0.09, zb), (bx - 0.04, yy + sgn * 0.17, zb), 0.009, sides=6)
                b.box(iron, (0.04, 0.012, 0.04), (bx - 0.04, yy - sgn * 0.08, zb), chamfer=0.004)
        # Cross bearer under the girders, through both posts.
        b.box(hewn, (0.14, (py[1] - py[0]) + 0.34, 0.16), (bx, (y0 + y1) / 2, gird_top - 0.08),
              chamfer=0.01, jitter=0.002, rng=rng, tile=1.2)
        # X-bracing across the bent, lapped on the posts' east face and lashed where they cross.
        ga, gb = gnd(bx, py[0]), gnd(bx, py[1])
        lo = 0.45
        hi = gird_top - 0.25
        beam(b, hewn, (bx + 0.1, py[0], ga + lo), (bx + 0.1, py[1], hi), 0.05, 0.11, up=(1, 0, 0),
             chamfer=0.006, jitter=0.002, rng=rng, tile=1.2)
        beam(b, hewn, (bx + 0.155, py[1], gb + lo), (bx + 0.155, py[0], hi), 0.05, 0.11, up=(1, 0, 0),
             chamfer=0.006, jitter=0.002, rng=rng, tile=1.2)
        mid_z = ((ga + gb) / 2 + lo + hi) / 2
        ring(b, rattan, (bx + 0.128, (y0 + y1) / 2, mid_z), (1, 0, 0), 0.055, 0.006, n=12, m=5)
        # Knee braces from post to girder, both ways along the bridge.
        for yy in gy:
            for sgn in (-1, 1):
                if (bx + sgn * 0.8) < x0 + 0.1 or (bx + sgn * 0.8) > x1 - 0.1:
                    continue
                beam(b, hewn, (bx + sgn * 0.09, yy, gird_top - 0.55), (bx + sgn * 0.72, yy, gird_top + 0.02),
                     0.08, 0.08, up=(0, 1, 0), chamfer=0.006, jitter=0.002, rng=rng, tile=1.2)

    # Girders, end bearers on the gallery and kitchen sills.
    for yy in gy:
        b.box(dark, (x1 - x0, 0.12, gird_h), ((x0 + x1) / 2, yy, gird_top + gird_h / 2), chamfer=0.01,
              jitter=0.002, rng=rng, tile=1.5)
    # Joists across the girders.
    jx = x0 + 0.12
    while jx < x1 - 0.05:
        b.box(hewn, (0.07, y1 - y0 + 0.06, joist_h), (jx, (y0 + y1) / 2, joist_top - joist_h / 2), chamfer=0.006,
              jitter=0.002, rng=rng, tile=1.2)
        jx += 0.6
    # Fascia boards covering the joist ends.
    for yy, sgn in ((y0 - 0.03, -1), (y1 + 0.03, 1)):
        b.box(hewn, (x1 - x0, 0.025, joist_h + deck_t + 0.04), ((x0 + x1) / 2, yy, top - (joist_h + deck_t + 0.04) / 2 - 0.006),
              chamfer=0.004, jitter=0.0015, rng=rng, tile=1.5)

    # Deck planks across the bridge: uneven widths and gaps, a little cupped and sprung.
    x = x0 + 0.01
    k = 0
    while x < x1 - 0.06:
        w = rng.uniform(0.15, 0.23)
        w = min(w, x1 - 0.01 - x)
        gap = rng.uniform(0.007, 0.016)
        dz = rng.uniform(-0.004, 0.003)
        over = (rng.uniform(-0.02, 0.03), rng.uniform(-0.02, 0.03))
        mat = deck_a if rng.random() < 0.62 else deck_b
        cx = x + w / 2
        ly = (y1 - y0) + over[0] + over[1]
        cy = (y0 + y1) / 2 + (over[1] - over[0]) / 2
        xf = place(cx, cy, top - deck_t / 2 + dz, rz=rng.normal(0, 0.006), rx=rng.normal(0, 0.008))
        b.box(mat, (w, ly, deck_t), (0, 0, 0), xf=xf, chamfer=0.006, jitter=0.0015, rng=rng, tile=1.1)
        # Nail heads over each girder.
        for yy in gy:
            for nx in (-w * 0.28, w * 0.28):
                b.box(iron, (0.012, 0.012, 0.004), (cx + nx, yy + rng.normal(0, 0.01), top + dz + 0.001), chamfer=0.002)
        x += w + gap
        k += 1

    # Balustrade: intermediate rail posts, handrail, mid and bottom rails, slat balusters.
    for yy, sgn in ((y0 + 0.05, -1), (y1 - 0.05, 1)):
        ry = yy + sgn * 0.02
        mids = [(a + c) / 2 for a, c in zip(bents, bents[1:])] + [x1 - 0.12, x0 + 0.12]
        for mx in mids:
            b.box(hewn, (0.09, 0.09, rail_top - top + 0.02), (mx, ry, (top + rail_top) / 2), chamfer=0.008,
                  jitter=0.002, rng=rng, tile=1.2)
        # Handrail with a rounded top (two parts: board and cap).
        b.box(teak, (x1 - x0 - 0.04, 0.11, 0.045), ((x0 + x1) / 2, ry, rail_top - 0.03), chamfer=0.012, tile=1.4)
        pole(b, teak, (x0 + 0.02, ry, rail_top - 0.002), (x1 - 0.02, ry, rail_top - 0.002), 0.03, sides=10)
        for zr, hr in ((top + 0.48, 0.06), (top + 0.1, 0.07)):
            b.box(hewn, (x1 - x0 - 0.04, 0.06, hr), ((x0 + x1) / 2, ry, zr), chamfer=0.006, jitter=0.0015, rng=rng,
                  tile=1.2)
        sx = x0 + 0.2
        while sx < x1 - 0.15:
            if not any(abs(sx - bx) < 0.12 for bx in bents) and not any(abs(sx - mx) < 0.09 for mx in mids):
                if rng.random() > 0.05:
                    tilt = rng.normal(0, 0.02) if rng.random() < 0.12 else 0.0
                    b.box(slat, (0.055, 0.02, rail_top - top - 0.22), (0, 0, 0),
                          xf=place(sx, ry + sgn * 0.0, (top + 0.13 + rail_top - 0.05) / 2, ry=tilt),
                          chamfer=0.004, jitter=0.001, rng=rng, tile=1.0)
            sx += 0.125
        # Diagonal braces from the deck edge up to the handrail at each bent (stiffening).
        for bx in bents[1:-1]:
            beam(b, hewn, (bx + 0.12, ry, top + 0.12), (bx + 0.62, ry, top + 0.45), 0.04, 0.06,
                 up=(0, 1, 0), chamfer=0.004, tile=1.2)
    build(b, coll, "r5_walkway")


# ------------------------------------------------------------------ attic, stair & stairwell (Images 2, 5, 6)


def build_attic(coll):
    rng = np.random.default_rng(2026)
    wx0, wx1, wy0, wy1 = WELL
    trim, ceiling = M("M_ep1_colonial_trim.001"), M("M_ep1_colonial_ceiling.001")
    planks, dark, teak = M("M_sh_attic_planks"), M("M_hr_dark_teak"), M("M_house_teak")
    iron, brass = M("M_hr_cast_iron"), M("M_brass")

    # --- A. Ceiling under the attic (loom room side), cut for the stairwell. UVs as the
    #        original (world x, y over 2 m) so the boards line up with the rest of the house.
    b = SC.Batch("r5_attic_ceiling")
    cx0, cx1, cy0, cy1 = -5.94, 5.94, 11.5, 21.94
    pieces = [(cx0, cx1, cy0, wy0), (wx1, cx1, wy0, cy1)]
    for a0, a1, b0, b1 in pieces:
        z0, z1 = ZW - 0.02, ZW
        vs = [(a0, b0, z0), (a1, b0, z0), (a1, b1, z0), (a0, b1, z0), (a0, b0, z1), (a1, b0, z1), (a1, b1, z1), (a0, b1, z1)]
        fs = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        b.add(ceiling, vs, fs, [(v[0] / 2.0, v[1] / 2.0) for v in vs], smooth=False)
    build(b, coll, "r5_attic_ceiling", sharp=30)

    # --- B. Joists (as the original: 20 along y every 0.6 m), cut round the stairwell,
    #        with doubled trimmers and headers framing it.
    b = SC.Batch("r5_attic_frame")
    for k in range(20):
        x = -5.705 + 0.6 * k
        spans = [(10.15, 21.85)]
        if wx0 - 0.04 < x < wx1 + 0.04:
            spans = [(10.15, wy0 - 0.08)]
        for s0, s1 in spans:
            b.box(trim, (0.07, s1 - s0, JZ - ZW), (x, (s0 + s1) / 2, (ZW + JZ) / 2), tile=1.4)
    b.box(trim, (0.08, 21.85 - 10.15, JZ - ZW), (wx1 + 0.04, (10.15 + 21.85) / 2, (ZW + JZ) / 2), tile=1.4)
    for yy in (wy0 - 0.04,):
        b.box(trim, (wx1 + 0.08 - wx0, 0.08, JZ - ZW), ((wx0 + wx1 + 0.08) / 2, yy, (ZW + JZ) / 2), tile=1.4)
    # Casing boards lining the stairwell from the ceiling up to the attic boards.
    for (a0, a1, b0, b1) in ((wx1, wx1 + 0.022, wy0, 21.90), (wx0, wx1, wy0 - 0.022, wy0)):
        b.box(dark, (a1 - a0, b1 - b0, ATTIC_Z - ZW + 0.1), ((a0 + a1) / 2, (b0 + b1) / 2, (ZW - 0.1 + ATTIC_Z) / 2),
              chamfer=0.003, tile=1.2)
    build(b, coll, "r5_attic_frame")

    # --- C. Attic floor: weathered boards of uneven widths in three staggered lengths, cut
    #        round the stairwell, a hardwood nosing on its south edge.
    b = SC.Batch("r5_attic_floor")
    y = 11.65
    row = 0
    while y < 21.83:
        w = min(rng.uniform(0.17, 0.24), 21.85 - y)
        yc = y + w / 2
        pw = w - 0.006
        cut = y + w > wy0 - 0.003 and y < wy1 + 0.003
        s1 = -1.9 + rng.uniform(-0.5, 0.5)
        s2 = 2.0 + rng.uniform(-0.5, 0.5)
        splits = [(-5.85, s1), (s1, s2), (s2, 5.85)]
        for a0, a1 in splits:
            spans = [(a0, a1)]
            if cut:
                spans = []
                if a0 < wx0:
                    spans.append((a0, min(a1, wx0)))
                if a1 > wx1 + 0.022:
                    spans.append((max(a0, wx1 + 0.022), a1))
            for p0, p1 in spans:
                if p1 - p0 < 0.04:
                    continue
                dz = rng.uniform(-0.0025, 0.0015)
                b.box(planks, (p1 - p0 - 0.004, pw, 0.025), ((p0 + p1) / 2, yc, JZ + 0.0125 + dz), chamfer=0.004,
                      jitter=0.0008, rng=rng, tile=1.2)
        y += w
        row += 1
    b.box(dark, (wx1 - wx0, 0.06, 0.03), ((wx0 + wx1) / 2, wy0 - 0.03, ATTIC_Z + 0.004), chamfer=0.008, tile=1.2)
    build(b, coll, "r5_attic_floor")

    # --- D. Colliders: attic floor round the well, the gable and eave bounds, the stair.
    box_col(coll, "col_attic_floor_0", -5.85, 5.85, 11.65, wy0, ZW, ATTIC_Z + 0.005, "teak")
    box_col(coll, "col_attic_floor_1", wx1, 5.85, wy0, 21.85, ZW, ATTIC_Z + 0.005, "teak")
    box_col(coll, "col_attic_bound_w", -5.96, -5.82, 11.6, wy0 + 0.05, ATTIC_Z, 10.6, "teak")
    box_col(coll, "col_attic_bound_e", 5.82, 5.96, 11.6, 21.9, ATTIC_Z, 10.6, "teak")
    box_col(coll, "col_attic_bound_s", -5.9, 5.9, 11.85, 12.10, ATTIC_Z, 8.2, "teak")
    box_col(coll, "col_attic_bound_n", wx1 + 0.03, 5.9, 20.18, 20.42, ATTIC_Z, 8.2, "teak")
    # Ramps through the nosings (the walking line) and solid blocks under the landing.
    nose0 = LAND_Z + RISE
    ramp_y0 = LAND_Y0 + (nose0 - LAND_Z) / (RISE / GOING)
    quad_collider(coll, "col_attic_stair", [
        (ST_X0 + 0.06, ramp_y0, LAND_Z), (ST_X1 - 0.06, ramp_y0, LAND_Z),
        (ST_X1 - 0.06, wy0, ATTIC_Z), (ST_X0 + 0.06, wy0, ATTIC_Z)])
    step_x = [LAND_X1 + 0.28 * k for k in range(4)]      # landing edge, then three steps east
    approach_slope = (LAND_Z - (FLOOR + 0.2)) / (step_x[3] - step_x[0])
    foot_x = step_x[3] + 0.2 / approach_slope
    quad_collider(coll, "col_attic_stair_steps", [
        (foot_x, LAND_Y0 + 0.02, FLOOR), (foot_x, LAND_Y1 - 0.02, FLOOR),
        (LAND_X1, LAND_Y1 - 0.02, LAND_Z), (LAND_X1, LAND_Y0 + 0.02, LAND_Z)])
    box_col(coll, "col_attic_stair_landing", ST_X0, LAND_X1, LAND_Y0, LAND_Y1, FLOOR, LAND_Z, "teak")
    box_col(coll, "col_attic_stair_under", ST_X0, ST_X1, 19.92, LAND_Y0, FLOOR, LAND_Z - 0.06, "teak")
    box_col(coll, "col_attic_stair_rail_e", ST_X1 - 0.04, ST_X1 + 0.02, wy0 + 0.25, LAND_Y0, LAND_Z + 0.15, ATTIC_Z + 0.9, "teak")
    box_col(coll, "col_attic_well_guard_n", ST_X1 - 0.04, ST_X1 + 0.02, LAND_Y0, 21.90, ATTIC_Z, ATTIC_Z + 0.75, "teak")
    box_col(coll, "col_attic_stair_landing_rail", ST_X1 - 0.02, LAND_X1, LAND_Y0 - 0.03, LAND_Y0 + 0.02, LAND_Z, LAND_Z + 0.95, "teak")

    # --- E. The stair itself.
    b = SC.Batch("r5_attic_stair")

    def nosing_z(y):
        return nose0 + (LAND_Y0 - y) * (RISE / GOING)

    # Stringers following the pitch, 0.3 m deep, running from the landing to the header.
    for sx in (ST_X0 + 0.03, ST_X1 - 0.03):
        ya, yb = LAND_Y0 + 0.05, wy0 - 0.02
        za, zb = nosing_z(ya) + 0.05, nosing_z(yb) + 0.05
        n = Vector((0.0, (za - zb), (ya - yb))).normalized()   # normal to the pitch, pointing up-forward
        if n.z < 0:
            n = -n
        mid_a = Vector((sx, ya, za)) - n * 0.15
        mid_b = Vector((sx, yb, zb)) - n * 0.15
        beam(b, dark, mid_a, mid_b, 0.06, 0.3, up=tuple(n), chamfer=0.008, jitter=0.0015, rng=rng, tile=1.3)
    # Nine open treads housed into the stringers, nosed, with a worn dip in the middle.
    for k in range(1, RISERS):
        yb = LAND_Y0 - (k - 1) * GOING
        yf = LAND_Y0 - k * GOING
        z = LAND_Z + k * RISE
        b.box(teak, (ST_X1 - ST_X0 - 0.09, GOING + 0.035, 0.045), ((ST_X0 + ST_X1) / 2, (yb + yf) / 2 - 0.0175, z - 0.0225),
              chamfer=0.01, jitter=0.001, rng=rng, tile=1.0)
        # Riser board half height (a common Khmer loft stair: open lower half for air).
        b.box(teak, (ST_X1 - ST_X0 - 0.12, 0.02, RISE * 0.45), ((ST_X0 + ST_X1) / 2, yb - 0.01, z - 0.045 - RISE * 0.225),
              chamfer=0.003, tile=1.0)
        for sx in (ST_X0 + 0.065, ST_X1 - 0.065):
            b.box(iron, (0.012, 0.012, 0.004), (sx, (yb + yf) / 2, z + 0.001), chamfer=0.002)
    # Iron tie rods under treads 3 and 7.
    for k in (3, 7):
        yy = LAND_Y0 - (k - 0.5) * GOING
        zz = LAND_Z + k * RISE - 0.08
        pole(b, iron, (ST_X0 - 0.01, yy, zz), (ST_X1 + 0.01, yy, zz), 0.008, sides=6)
        for sx in (ST_X0 - 0.012, ST_X1 + 0.012):
            b.lathe(iron, [(0.0, -0.006), (0.022, -0.006), (0.022, 0.006), (0.0, 0.006)],
                    xf=place(sx, yy, zz, ry=math.pi / 2), segments=6, cap=False, tile=0.2)

    # Landing: plank deck on a rim frame and four posts.
    lz = LAND_Z
    for (px, py_) in ((ST_X0 + 0.05, LAND_Y0 + 0.05), (LAND_X1 - 0.05, LAND_Y0 + 0.05),
                      (ST_X0 + 0.05, LAND_Y1 - 0.05), (LAND_X1 - 0.05, LAND_Y1 - 0.05)):
        b.box(dark, (0.09, 0.09, lz - FLOOR - 0.05), (px, py_, (FLOOR + lz - 0.05) / 2), chamfer=0.008, tile=1.2)
    for (a0, a1, b0, b1) in ((ST_X0, LAND_X1, LAND_Y0, LAND_Y0 + 0.07), (ST_X0, LAND_X1, LAND_Y1 - 0.07, LAND_Y1),
                             (ST_X0, ST_X0 + 0.07, LAND_Y0, LAND_Y1), (LAND_X1 - 0.07, LAND_X1, LAND_Y0, LAND_Y1)):
        b.box(dark, (a1 - a0, b1 - b0, 0.14), ((a0 + a1) / 2, (b0 + b1) / 2, lz - 0.05 - 0.07), chamfer=0.006, tile=1.2)
    xx = ST_X0
    while xx < LAND_X1 - 0.02:
        w = min(0.19, LAND_X1 - xx)
        b.box(teak, (w - 0.005, LAND_Y1 - LAND_Y0, 0.05), (xx + w / 2, (LAND_Y0 + LAND_Y1) / 2, lz - 0.025),
              chamfer=0.006, jitter=0.0008, rng=rng, tile=1.0)
        xx += w
    # Three block steps up to the landing from the east (in front of the north window's sill).
    for k in range(1, 4):
        sx0 = LAND_X1 + 0.28 * (3 - k)
        zt = FLOOR + 0.2 * k
        b.box(teak, (0.30, LAND_Y1 - LAND_Y0 - 0.02, 0.045), (sx0 + 0.14, (LAND_Y0 + LAND_Y1) / 2, zt - 0.0225),
              chamfer=0.008, jitter=0.001, rng=rng, tile=1.0)
        b.box(dark, (0.03, LAND_Y1 - LAND_Y0 - 0.04, 0.2 - 0.045), (sx0 + 0.275, (LAND_Y0 + LAND_Y1) / 2, zt - 0.045 - 0.0775),
              chamfer=0.003, tile=1.0)
        for yy in (LAND_Y0 + 0.04, LAND_Y1 - 0.04):
            b.box(dark, (0.28, 0.05, zt - 0.045 - FLOOR), (sx0 + 0.14, yy, (FLOOR + zt - 0.045) / 2), chamfer=0.004, tile=1.0)

    # Newel posts, handrails and balusters.
    newel_bot = (ST_X1 - 0.01, LAND_Y0 - 0.01)
    newel_land = (LAND_X1 - 0.04, LAND_Y0 - 0.01)
    newel_top = (ST_X1 - 0.01, wy0 + 0.05)
    for (px, py_), z0, z1 in ((newel_bot, FLOOR, lz + 1.0), (newel_land, FLOOR, lz + 0.95),
                              (newel_top, nosing_z(wy0 + 0.05) - 0.35, ATTIC_Z + 0.98)):
        b.box(dark, (0.085, 0.085, z1 - z0), (px, py_, (z0 + z1) / 2), chamfer=0.01, jitter=0.001, rng=rng, tile=1.2)
        b.lathe(teak, [(0.0, 0.0), (0.05, 0.0), (0.05, 0.015), (0.032, 0.03), (0.04, 0.05), (0.0, 0.075)],
                xf=place(px, py_, z1), segments=12, tile=0.3, cap=False)
    # Sloped handrail on the open (east) side, 0.9 m over the nosings.
    ha = Vector((newel_bot[0], newel_bot[1], nosing_z(newel_bot[1]) + 0.9))
    hb = Vector((newel_top[0], newel_top[1], nosing_z(newel_top[1]) + 0.9))
    beam(b, teak, ha, hb, 0.075, 0.055, up=(0, 0, 1), chamfer=0.014, tile=1.3)
    # Square balusters, two per tread, from the stringer to the rail.
    for k in range(1, RISERS):
        for f in (0.28, 0.75):
            yy = LAND_Y0 - (k - 1 + f) * GOING
            if yy < newel_top[1] + 0.06 or yy > newel_bot[1] - 0.05:
                continue
            zb = nosing_z(yy) + 0.02
            zt = nosing_z(yy) + 0.87
            b.box(dark, (0.03, 0.03, zt - zb), (ST_X1 - 0.03, yy, (zb + zt) / 2), chamfer=0.004, tile=0.8)
    # Landing guard rail on its open south edge.
    beam(b, teak, (newel_bot[0], newel_bot[1], lz + 0.92), (newel_land[0], newel_land[1], lz + 0.92), 0.07, 0.05,
         chamfer=0.012, tile=1.3)
    for f in (0.33, 0.66):
        xx = newel_bot[0] + (newel_land[0] - newel_bot[0]) * f
        b.box(dark, (0.03, 0.03, 0.85), (xx, LAND_Y0 - 0.01, lz + 0.46), chamfer=0.004, tile=0.8)
    # Wall handrail on iron brackets along the west wall.
    wa = Vector((-5.885, LAND_Y0 + 0.1, nosing_z(LAND_Y0 + 0.1) + 0.88))
    wb = Vector((-5.885, wy0 + 0.25, nosing_z(wy0 + 0.25) + 0.88))
    pole(b, teak, wa, wb, 0.024, sides=12)
    for f in (0.12, 0.5, 0.88):
        p = wa.lerp(wb, f)
        beam(b, iron, (-5.935, p.y, p.z - 0.05), (p.x, p.y, p.z - 0.024), 0.012, 0.03, chamfer=0.003)
        b.box(iron, (0.006, 0.05, 0.08), (-5.937, p.y, p.z - 0.05), chamfer=0.002)
    # Attic-level guard on the stairwell's east side: posts, rail, balusters, a curb, and
    # the north post carried up to the rafter (the roof is low there).
    ga, gb = wy0 + 0.05, 21.40
    gz = ATTIC_Z + 0.85
    b.box(dark, (0.085, 0.085, 6.30 - nosing_z(20.7) + 0.4), (ST_X1 - 0.01, 20.7, (nosing_z(20.7) - 0.4 + 6.30) / 2),
          chamfer=0.01, tile=1.2)
    beam(b, teak, (ST_X1 - 0.01, ga, gz), (ST_X1 - 0.01, 20.7, gz), 0.075, 0.055, chamfer=0.014, tile=1.3)
    b.box(dark, (0.05, gb - ga, 0.08), (ST_X1 + 0.005, (ga + gb) / 2, ATTIC_Z + 0.04), chamfer=0.006, tile=1.2)
    yy = ga + 0.14
    while yy < 20.62:
        b.box(dark, (0.03, 0.03, 0.78), (ST_X1 - 0.01, yy, ATTIC_Z + 0.08 + 0.39), chamfer=0.004, tile=0.8)
        yy += 0.13
    build(b, coll, "r5_attic_stair")

    # --- F. Roof trusses: hewn king posts, collar ties and raking struts, pegged and strapped.
    b = SC.Batch("r5_attic_trusses")
    for tx in (-3.0, 0.0, 3.0):
        beam(b, trim, (tx, 12.85, 7.65), (tx, 19.15, 7.65), 0.11, 0.15, chamfer=0.012, jitter=0.003, rng=rng, tile=1.4)
        beam(b, trim, (tx, 16.0, 7.58), (tx, 16.0, 10.45), 0.12, 0.12, up=(0, 1, 0), chamfer=0.012, jitter=0.003,
             rng=rng, tile=1.4)
        for sgn in (-1, 1):
            beam(b, trim, (tx, 16.0 + sgn * 0.05, 7.74), (tx, 16.0 + sgn * 1.75, 9.1), 0.085, 0.09, up=(1, 0, 0),
                 chamfer=0.008, jitter=0.002, rng=rng, tile=1.4)
        b.box(iron, (0.13, 0.016, 0.26), (tx, 16.0 - 0.068, 7.66), chamfer=0.003)
        b.box(iron, (0.13, 0.016, 0.26), (tx, 16.0 + 0.068, 7.66), chamfer=0.003)
        for sy in (13.2, 18.8):
            pole(b, dark, (tx - 0.07, sy, 7.65), (tx + 0.07, sy, 7.65), 0.012, sides=8)
    # Knee-wall curbs along the eaves.
    b.box(trim, (11.6, 0.09, 0.12), (0.0, 12.05, ATTIC_Z + 0.06), chamfer=0.008, tile=1.4)
    b.box(trim, (5.82 - (wx1 + 0.1), 0.09, 0.12), ((wx1 + 0.1 + 5.82) / 2, 20.25, ATTIC_Z + 0.06), chamfer=0.008, tile=1.4)
    # Lantern hook over the old lantern.
    pole(b, iron, (-4.95, 15.60, 7.65), (-4.95, 15.60, 5.58), 0.005, sides=6)
    build(b, coll, "r5_attic_trusses")

    build_attic_props(coll, rng)


def build_attic_props(coll, rng):
    b = SC.Batch("r5_attic_props")
    dark, teak, iron, brass = M("M_hr_dark_teak"), M("M_house_teak"), M("M_hr_cast_iron"), M("M_brass")
    linen, cotton, silk = M("M_nr_linen"), M("M_hp_cotton"), M("M_nr_silk")
    boards, rope, clay = M("M_rk_boards"), M("M_rk_rope"), M("M_fu_terracotta")
    az = ATTIC_Z

    # 1. Dressmaker's dummy on a turned tripod (Blender 2.05, 17.45), a dust cloth over one shoulder.
    fx, fy = 2.05, 17.45
    for k in range(3):
        a = k * math.tau / 3 + 0.4
        p0 = Vector((fx + 0.03 * math.cos(a), fy + 0.03 * math.sin(a), az + 0.3))
        p1 = Vector((fx + 0.27 * math.cos(a), fy + 0.27 * math.sin(a), az + 0.03))
        pole(b, dark, p0, p1, 0.016, 0.012, sides=8)
        b.lathe(brass, [(0.0, 0.0), (0.016, 0.0), (0.018, 0.03), (0.0, 0.035)], xf=place(p1.x, p1.y, az), segments=8, cap=False)
    b.lathe(dark, [(0.0, 0.0), (0.045, 0.0), (0.05, 0.03), (0.03, 0.07), (0.022, 0.09), (0.03, 0.11), (0.0, 0.12)],
            xf=place(fx, fy, az + 0.24), segments=14, tile=0.3, cap=False)
    pole(b, dark, (fx, fy, az + 0.3), (fx, fy, az + 0.86), 0.014, sides=10)
    b.lathe(brass, [(0.0, 0.0), (0.024, 0.0), (0.024, 0.05), (0.0, 0.05)], xf=place(fx, fy, az + 0.62), segments=10, cap=False)

    # Torso: (height above stand, half width, half depth) from hip to neck.
    torso = [(0.0, 0.0, 0.0), (0.01, 0.12, 0.085), (0.08, 0.175, 0.125), (0.18, 0.18, 0.13), (0.27, 0.15, 0.105),
             (0.33, 0.135, 0.095), (0.42, 0.155, 0.12), (0.50, 0.17, 0.135), (0.57, 0.178, 0.12), (0.62, 0.17, 0.095),
             (0.655, 0.12, 0.07), (0.675, 0.06, 0.05), (0.72, 0.045, 0.045), (0.74, 0.05, 0.05), (0.745, 0.0, 0.0)]
    base_z = az + 0.86
    seg = 28

    def torso_wd(h):
        h = min(max(h, 0.0), 0.745)
        for (h0, w0, d0), (h1, w1, d1) in zip(torso, torso[1:]):
            if h0 <= h <= h1:
                t = (h - h0) / max(1e-6, h1 - h0)
                t = t * t * (3 - 2 * t)
                return w0 + (w1 - w0) * t, d0 + (d1 - d0) * t
        return torso[-1][1], torso[-1][2]

    def torso_pt(u, v):
        h = v * 0.745
        w, d = torso_wd(h)
        a = u * math.tau
        bust = 1.0 + 0.09 * max(0.0, math.sin(a)) ** 3 * math.exp(-((h - 0.5) / 0.06) ** 2)
        return (fx + math.cos(a) * w, fy + math.sin(a) * d * bust, base_z + h)

    b.grid(linen, torso_pt, seg, 22, uv=lambda u, v: (u * 2.2, v * 1.4), smooth=True)
    b.lathe(dark, [(0.0, 0.0), (0.05, 0.0), (0.052, 0.02), (0.03, 0.04), (0.0, 0.05)],
            xf=place(fx, fy, base_z + 0.745), segments=14, tile=0.3, cap=False)

    # A cotton dust sheet thrown over the left shoulder: it follows the form from the
    # shoulder seam down the side, loosening into folds, and hangs free below the hips
    # with an uneven hem.
    def sheet(u, v):
        a = math.pi * (0.52 + 0.96 * u)          # front, round the left side, to the back
        h = 0.655 - v * (0.98 + 0.07 * math.sin(u * 9.0 + 1.3)) - 0.03 * v * math.sin(u * math.pi)
        w, d = torso_wd(max(h, 0.07))
        hang = max(0.0, 0.07 - h)                  # below the hips: falls straight, flaring
        fold = (0.011 * math.sin(a * 7.0 + v * 4.0) + 0.006 * math.sin(a * 13.0 - v * 6.0)) * v ** 0.8
        off = 0.011 + 0.03 * v ** 1.6 + fold + hang * 0.22
        return (fx + math.cos(a) * (w + off), fy + math.sin(a) * (d + off), base_z + h)

    b.grid(cotton, sheet, 30, 24, uv=lambda u, v: (u * 1.5, v * 1.9), smooth=True)
    box_col(coll, "col_attic_dummy", fx - 0.3, fx + 0.3, fy - 0.3, fy + 0.3, az, az + 1.7, "teak")

    # 2. Camphorwood chest with a domed lid (Blender -0.85, 18.85), iron straps, brass hasp.
    kx, ky, kr = -0.85, 18.85, -0.06
    cw, cd, ch = 0.94, 0.52, 0.42
    xf = place(kx, ky, az, rz=kr)
    b.box(dark, (cw, cd, ch - 0.05), (0, 0, 0.05 + (ch - 0.05) / 2), xf=xf, chamfer=0.008, tile=1.0)
    # Frame-and-panel front: rails and stiles proud of the carcass.
    for zz in (0.08, ch - 0.03):
        b.box(teak, (cw + 0.01, 0.018, 0.05), (0, -cd / 2 - 0.006, zz), xf=xf, chamfer=0.004, tile=0.8)
    for xx in (-cw / 2 + 0.03, 0.0, cw / 2 - 0.03):
        b.box(teak, (0.05, 0.018, ch - 0.1), (xx, -cd / 2 - 0.006, ch / 2 + 0.025), xf=xf, chamfer=0.004, tile=0.8)
    # Bracket feet.
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(dark, (0.08, 0.08, 0.06), (sx * (cw / 2 - 0.05), sy * (cd / 2 - 0.05), 0.03), xf=xf, chamfer=0.01)

    def dome(u, v):
        x = (u - 0.5) * (cw + 0.02)
        a = math.pi * v
        return tuple(xf @ Vector((x, -math.cos(a) * (cd / 2 + 0.01), ch + math.sin(a) * 0.11)))

    b.grid(teak, dome, 12, 12, uv=lambda u, v: (u * 1.0, v * 0.7), smooth=True)
    for side in (-1, 1):
        verts = [(side * (cw / 2 + 0.01), -math.cos(math.pi * k / 12) * (cd / 2 + 0.01), ch + math.sin(math.pi * k / 12) * 0.11)
                 for k in range(13)]
        verts.append((side * (cw / 2 + 0.01), 0.0, ch))
        faces = [((k, k + 1, 13) if side > 0 else (k + 1, k, 13)) for k in range(12)]
        b.add(teak, verts, faces, [(v[1], v[2]) for v in verts], smooth=False, xf=xf)
    for xx in (-0.34, 0.0, 0.34):
        b.grid(iron, lambda u, v, xx=xx: tuple(xf @ Vector((xx + (u - 0.5) * 0.04, -math.cos(math.pi * v) * (cd / 2 + 0.016),
                                                             ch + math.sin(math.pi * v) * 0.116))), 1, 12, smooth=True)
        b.box(iron, (0.04, 0.006, ch - 0.06), (xx, -cd / 2 - 0.016, ch / 2 + 0.02), xf=xf)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(iron, (0.07, 0.07, 0.09), (sx * (cw / 2 - 0.025), sy * (cd / 2 - 0.025), ch - 0.03), xf=xf, chamfer=0.004)
        ring(b, iron, tuple(xf @ Vector((sx * (cw / 2 + 0.02), 0.0, ch * 0.62))), tuple(xf.to_3x3() @ Vector((1, 0, 0))),
             0.035, 0.005, n=14, m=5)
    b.box(brass, (0.09, 0.012, 0.11), (0.0, -cd / 2 - 0.02, ch - 0.02), xf=xf, chamfer=0.004)
    b.lathe(brass, [(0.0, -0.025), (0.03, -0.025), (0.03, 0.025), (0.0, 0.025)],
            xf=xf @ place(0.0, -cd / 2 - 0.035, ch - 0.1, rx=math.pi / 2), segments=12, cap=False)
    # A folded silk shawl over the lid's end.
    def shawl(u, v):
        x = -cw / 2 + 0.08 + u * 0.32
        a = math.pi * (0.1 + 0.8 * v)
        r = cd / 2 + 0.03
        y = -math.cos(a) * r
        z = ch + math.sin(a) * 0.12 + 0.012 + 0.006 * math.sin(u * 11 + v * 4)
        if v > 0.85:
            z -= (v - 0.85) * 1.2
        return tuple(xf @ Vector((x, y, z)))
    b.grid(silk, shawl, 10, 14, uv=lambda u, v: (u * 0.8, v * 1.1), smooth=True)
    box_col(coll, "col_attic_trunk", kx - 0.50, kx + 0.50, ky - 0.30, ky + 0.30, az, az + 0.56, "teak")

    # 3. Slatted crate with ledgers inside and a gingham cloth over a corner (0.85, 19.05).
    rx_, ry_, rr = 0.85, 19.05, 0.14
    xf = place(rx_, ry_, az, rz=rr)
    w_, d_, h_ = 0.64, 0.44, 0.38
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(boards, (0.045, 0.045, h_), (sx * (w_ / 2 - 0.0225), sy * (d_ / 2 - 0.0225), h_ / 2), xf=xf,
                  chamfer=0.004, jitter=0.001, rng=rng, tile=0.9)
    for k in range(4):
        zz = 0.04 + k * 0.105
        for sy in (-1, 1):
            b.box(boards, (w_, 0.016, 0.075), (0, sy * d_ / 2, zz), xf=xf, chamfer=0.003, jitter=0.0008, rng=rng, tile=0.9)
        for sx in (-1, 1):
            b.box(boards, (0.016, d_ - 0.02, 0.075), (sx * w_ / 2, 0, zz), xf=xf, chamfer=0.003, jitter=0.0008, rng=rng, tile=0.9)
    b.box(boards, (w_ - 0.03, d_ - 0.03, 0.016), (0, 0, 0.01), xf=xf, tile=0.9)
    papers = M("M_old_paper")
    for k in range(3):
        b.box(papers, (0.24, 0.32, 0.05), (-0.12 + k * 0.1, 0.0, 0.025 + 0.05 * k), xf=xf @ place(rz=0.2 * k - 0.2),
              chamfer=0.004, tile=0.4)
        b.box(dark, (0.25, 0.33, 0.008), (-0.12 + k * 0.1, 0.0, 0.054 + 0.05 * k), xf=xf @ place(rz=0.2 * k - 0.2), tile=0.4)
    gingham = M("M_hp_pillow_gingham")

    def cloth(u, v):
        x = w_ / 2 - 0.02 - u * 0.36
        y = -d_ / 2 + 0.02 + v * 0.26
        z = h_ + 0.012 + 0.012 * math.sin(u * 8 + v * 3)
        edge = max(0.0, x - (w_ / 2 - 0.05))
        z -= edge * 4.0
        x = min(x, w_ / 2 + 0.01)
        return tuple(xf @ Vector((x, y, z)))

    b.grid(gingham, cloth, 12, 10, uv=lambda u, v: (u * 1.4, v * 1.0), smooth=True)

    # 4. A framed canvas turned to the rafters: its back, stretcher bars and hanging wire.
    fxf = place(0.82, 19.42, az + 0.33, rz=0.08, rx=-0.2)
    fw, fh = 0.52, 0.66
    for sx in (-1, 1):
        b.box(dark, (0.05, 0.03, fh), (sx * (fw / 2 - 0.025), 0.0, 0.0), xf=fxf, chamfer=0.006, tile=0.7)
    for sz in (-1, 1):
        b.box(dark, (fw, 0.03, 0.05), (0.0, 0.0, sz * (fh / 2 - 0.025)), xf=fxf, chamfer=0.006, tile=0.7)
    b.box(linen, (fw - 0.08, 0.004, fh - 0.08), (0.0, 0.006, 0.0), xf=fxf, tile=0.6)
    b.box(teak, (fw - 0.1, 0.015, 0.03), (0.0, 0.012, 0.0), xf=fxf, tile=0.5)
    b.box(teak, (0.03, 0.015, fh - 0.1), (0.0, 0.012, 0.0), xf=fxf, tile=0.5)
    pts = [tuple(fxf @ Vector((x, 0.03, 0.18 + 0.05 * (1 - abs(x) / 0.2)))) for x in np.linspace(-0.2, 0.2, 7)]
    b.tube(iron, pts, 0.0015, sides=4)

    # 5. Rope coiled on the boards (3.55, 18.75), its end trailing.
    pts = []
    for i in range(6 * 40):
        t = i / 40
        r = 0.17 - 0.006 * t
        pts.append((3.55 + r * math.cos(t * math.tau), 18.75 + r * math.sin(t * math.tau), az + 0.013 + 0.0245 * (t % 1 > 0.97) + 0.0235 * int(t)))
    pts = [(p[0], p[1], az + 0.013 + 0.0245 * (i / 40)) for i, p in enumerate(pts)]
    tail = [(pts[-1][0], pts[-1][1], pts[-1][2])]
    for k in range(1, 8):
        tail.append((pts[-1][0] + 0.06 * k, pts[-1][1] - 0.03 * k + 0.01 * math.sin(k), max(az + 0.013, pts[-1][2] - 0.04 * k)))
    b.tube(rope, pts + tail[1:], 0.012, sides=7, tile=0.06)

    # 6. Stacked earthenware pots and lids along the north-east eave.
    for k, (px, py_, s) in enumerate(((4.75, 19.35, 1.0), (4.42, 19.55, 0.8), (4.95, 18.9, 0.7))):
        prof = [(0.0, 0.0), (0.09 * s, 0.0), (0.15 * s, 0.07 * s), (0.17 * s, 0.15 * s), (0.14 * s, 0.24 * s),
                (0.09 * s, 0.28 * s), (0.095 * s, 0.30 * s), (0.08 * s, 0.30 * s), (0.075 * s, 0.27 * s)]
        b.lathe(clay, prof, xf=place(px, py_, az), segments=20, tile=0.5, cap=False,
                radial=lambda a, h, k=k: 1 + 0.015 * math.sin(a * 3 + k))
        if k == 0:
            b.lathe(clay, [(0.0, 0.0), (0.105, 0.0), (0.1, 0.02), (0.03, 0.05), (0.02, 0.07), (0.0, 0.072)],
                    xf=place(px + 0.02, py_, az + 0.3 * s, rx=0.12), segments=18, cap=False, tile=0.4)

    # 7. A bundle of old bamboo poles tied with rattan along the north eave (east of the well).
    bam, rat = M("M_rk_bamboo"), M("M_rk_rattan")
    for k in range(7):
        off_y = 19.85 + (k % 4) * 0.055
        off_z = az + 0.035 + (k // 4) * 0.05
        pole(b, bam, (0.9, off_y, off_z), (3.9 + 0.05 * k, off_y + 0.01, off_z + 0.005), 0.026, sides=9)
    for xx in (1.4, 2.4, 3.4):
        ring(b, rat, (xx, 19.93, az + 0.07), (1, 0, 0), 0.11, 0.006, n=16, m=5)

    build(b, coll, "r5_attic_props")

    # Rolled mats along the south eave (spiral sheets) and the water jar by the north-east eave.
    pb = R4.PartBatch("r5_attic_mats", coll)
    for k in range(4):
        add_rolled_reed_mat_v5(pb, -3.35 + 0.19 * k, 12.65, az, length=0.96, radius=0.07,
                               yaw=math.pi * 0.5 + (k - 1.5) * 0.05)
    R4.add_khmer_water_jar_and_dipper(pb, 4.15, 18.65, az, scale=1.18, yaw=2.2)
    pb.build(uv_scale_map={"M_reed_mat": 1.8, "M_clay": 2.0})


# ------------------------------------------------------------------ small houses


def finials(b, mat, rat, x, y, z, along, size):
    """Crossed carved gable horns at one end of a ridge. `along` is the ridge direction."""
    ax = Vector(along).normalized()
    side = Vector((-ax.y, ax.x, 0.0))
    c = Vector((x, y, z))
    for sgn in (-1, 1):
        p0 = c - side * sgn * size * 0.7 - Vector((0, 0, size * 0.55))
        p1 = c + side * sgn * size * 0.45 + Vector((0, 0, size * 0.55))
        tip = p1 + side * sgn * size * 0.18 + Vector((0, 0, size * 0.12))
        beam(b, mat, p0, p1, 0.05, 0.07, up=tuple(ax), chamfer=0.008, tile=1.2)
        beam(b, mat, p1, tip, 0.04, 0.05, up=tuple(ax), chamfer=0.008, tile=1.2)
    ring(b, rat, tuple(c), tuple(ax), 0.06, 0.008, n=12, m=5)


class RoofSampler:
    """Ray-casts straight down onto a house's thatch so ridge rolls, poles and finials
    sit on the real roof (its pitch, sag and flared eaves) instead of an assumed slope."""

    def __init__(self, prefix):
        from mathutils.bvhtree import BVHTree

        verts, polys = [], []
        dg = bpy.context.evaluated_depsgraph_get()
        names = [o.name for o in bpy.data.objects if o.type == "MESH" and o.name.startswith(prefix)
                 and "thatch" in o.name]
        for name in names:
            obj = bpy.data.objects[name]
            ev = obj.evaluated_get(dg)
            me = ev.to_mesh()
            base = len(verts)
            verts.extend(obj.matrix_world @ v.co for v in me.vertices)
            polys.extend([base + i for i in p.vertices] for p in me.polygons)
            ev.to_mesh_clear()
        if not polys:
            raise RuntimeError(f"no thatch found for {prefix}")
        print(f"[round5-patch] roof {prefix}: {names}")
        self.tree = BVHTree.FromPolygons(verts, polys)

    def top(self, x, y):
        hit = self.tree.ray_cast(Vector((x, y, 40.0)), Vector((0.0, 0.0, -1.0)))
        return None if hit[0] is None else hit[0].z


def ridge_dress(b, rng, roof, p0, p1, size):
    """Finds the real ridge between p0 and p1 (x, y), then dresses it: a tied thatch ridge
    roll, a bamboo ridge pole, crossed finials at both ends, and bamboo hold-down poles
    following each slope down to the eaves, pinned with rattan."""
    thatch, bam, rat, hewn = M("M_rk_thatch_dark"), M("M_rk_bamboo"), M("M_rk_rattan"), M("M_rk_hewn")
    a2, c2 = Vector((p0[0], p0[1], 0.0)), Vector((p1[0], p1[1], 0.0))
    ax = (c2 - a2).normalized()
    side = Vector((-ax.y, ax.x, 0.0))
    length = (c2 - a2).length
    # Snap the ridge line sideways onto the highest thatch, and measure its height.
    offs, zs = [], []
    for k in range(9):
        p = a2.lerp(c2, 0.1 + 0.8 * k / 8)
        best = max(((o, roof.top(*(p + side * o).xy) or -1e9) for o in np.arange(-0.8, 0.81, 0.04)),
                   key=lambda t: t[1])
        offs.append(best[0])
        zs.append(best[1])
    shift = side * float(np.median(offs))
    a2, c2 = a2 + shift, c2 + shift
    zr = float(np.median(zs))
    a, c = Vector((a2.x, a2.y, zr - 0.05)), Vector((c2.x, c2.y, zr - 0.05))
    # Ridge roll: a bundle of thatch over the ridge, bound every 0.45 m.
    m, L = frame(a, c)
    rot = m @ Matrix.Rotation(math.pi / 2, 4, "Y")
    b.lathe(thatch, [(0.0, -L / 2), (0.12, -L / 2), (0.12, L / 2), (0.0, L / 2)], xf=rot, segments=14, tile=0.5,
            cap=False, radial=lambda ang, h: 1.0 + 0.08 * math.sin(h * 37.0) + 0.05 * math.sin(ang * 5 + h * 11))
    pole(b, bam, a + Vector((0, 0, 0.125)), c + Vector((0, 0, 0.125)), 0.032, sides=10)
    t = 0.3
    while t < length - 0.2:
        ring(b, rat, tuple(a + ax * t), tuple(ax), 0.125, 0.008, n=14, m=5)
        t += 0.45
    # Crossed finials lashed at both ends of the ridge.
    for end, sgn in ((a, -1), (c, 1)):
        finials(b, hewn, rat, end.x + ax.x * sgn * 0.04, end.y + ax.y * sgn * 0.04, zr + size * 0.2,
                (ax.x, ax.y, 0.0), size)
    # Hold-down poles following each slope (sampled every 0.25 m) at about 1.1 m spacing.
    t = 0.45
    while t < length - 0.3:
        p = a2 + ax * t
        for sgn in (-1, 1):
            pts = []
            d = 0.16
            while True:
                q = p + side * sgn * d
                z = roof.top(q.x, q.y)
                if z is None or (pts and z > pts[-1][2] + 0.05):
                    break
                pts.append((q.x, q.y, z + 0.024))
                d += 0.25
            if len(pts) > 3:
                pts = pts[:-1]              # stop short of the ragged eave
                b.tube(bam, pts, 0.021, sides=8, tile=0.6)
                ring(b, rat, pts[0], tuple(side * sgn), 0.03, 0.006, n=10, m=4)
        t += 1.1 + rng.uniform(-0.1, 0.1)


def stilt_bracing(b, rng, gnd, row, floor_z, axis="x"):
    """X-braced poles lashed between consecutive stilts of one perimeter row."""
    bark, rat = M("M_rk_bark"), M("M_rk_rattan")
    for (ax_, ay_), (bx_, by_) in zip(row, row[1:]):
        ga, gb = gnd(ax_, ay_), gnd(bx_, by_)
        off = Vector((0.0, -0.17, 0.0)) if axis == "x" else Vector((-0.17, 0.0, 0.0))
        lo, hi = 0.35, floor_z - 0.28
        p1, p2 = Vector((ax_, ay_, ga + lo)) + off, Vector((bx_, by_, hi)) + off
        p3, p4 = Vector((bx_, by_, gb + lo)) + off * 1.25, Vector((ax_, ay_, hi)) + off * 1.25
        pole(b, bark, p1, p2, 0.04, 0.035, sides=8)
        pole(b, bark, p3, p4, 0.04, 0.035, sides=8)
        for p in (p1, p2, p3, p4):
            ring(b, rat, tuple(p), (0, 0, 1), 0.17, 0.007, n=12, m=4)


def build_small_houses(coll, gnd):
    rng = np.random.default_rng(77)
    hewn, rat = M("M_rk_hewn"), M("M_rk_rattan")

    # Kitchen house (ridge along x at y 19.15, z 7.77; 4x4 stilts; floor 2.5).
    b = SC.Batch("r5_kitchen_ext")
    ridge_dress(b, rng, RoofSampler("fs_kitchen_rk_thatch"), (-28.5, 19.15), (-19.5, 19.15), 0.6)
    xs = [-27.94, -25.34, -22.69, -19.97]
    stilt_bracing(b, rng, gnd, [(x, 15.70) for x in xs], 2.5)
    stilt_bracing(b, rng, gnd, [(x, 22.64) for x in xs[::-1]][:2], 2.5)
    under_house(b, rng, gnd, [(-26.6, 19.4, "jar"), (-21.0, 21.6, "plough"), (-24.2, 16.9, "trap")])
    build(b, coll, "r5_kitchen_ext")

    # Servants' hut (ridge along x at y 37.5, z 5.12; 3x3 stilts; floor 1.2).
    b = SC.Batch("r5_servants_ext")
    ridge_dress(b, rng, RoofSampler("fs_servants_rk_thatch"), (-41.5, 37.5), (-35.5, 37.5), 0.45)
    stilt_bracing(b, rng, gnd, [(-41.0, 39.5), (-38.5, 39.5), (-35.96, 39.5)], 1.2)
    stilt_bracing(b, rng, gnd, [(-35.96, 35.5), (-35.96, 37.5)], 1.2, axis="y")
    under_house(b, rng, gnd, [(-39.8, 38.6, "basket")])
    build(b, coll, "r5_servants_ext")

    # Rice barn (ridge along x at y 22.5, z 6.28; 5x4 stilts; floor 1.2).
    b = SC.Batch("r5_barn_ext")
    ridge_dress(b, rng, RoofSampler("fs_barn_rk_thatch"), (20.5, 22.5), (29.5, 22.5), 0.6)
    stilt_bracing(b, rng, gnd, [(x, 25.5) for x in (21.0, 23.0, 25.0, 27.0, 29.0)], 1.2)
    stilt_bracing(b, rng, gnd, [(29.0, 19.5), (29.0, 21.5)], 1.2, axis="y")
    under_house(b, rng, gnd, [(26.0, 24.4, "jar"), (22.3, 24.6, "basket")])
    build(b, coll, "r5_barn_ext")

    # Granary (rotated; ridge from (30.39, 28.72)... along its long axis) and the neighbour's house.
    b = SC.Batch("r5_granary_ext")
    ga, gb_ = Vector((30.55, 28.95)), Vector((34.4, 30.15))
    ridge_dress(b, rng, RoofSampler("wy_granary_rk_thatch"), tuple(ga), tuple(gb_), 0.4)
    build(b, coll, "r5_granary_ext")

    b = SC.Batch("r5_wyhouse_ext")
    ridge_dress(b, rng, RoofSampler("wy_house_rk_thatch"), (-13.0, 51.38), (-7.05, 51.38), 0.5)
    build(b, coll, "r5_wyhouse_ext")


def under_house(b, rng, gnd, items):
    """Things kept in the shade under a stilt house."""
    clay, bam, rat, hewn, iron = M("M_fu_terracotta"), M("M_rk_bamboo"), M("M_rk_rattan"), M("M_rk_hewn"), M("M_hr_cast_iron")
    for x, y, kind in items:
        g = gnd(x, y)
        if kind == "jar":
            for k, (dx, dy, s) in enumerate(((0.0, 0.0, 1.0), (0.55, 0.12, 0.8))):
                prof = [(0.0, 0.0), (0.12 * s, 0.0), (0.24 * s, 0.12 * s), (0.27 * s, 0.3 * s), (0.22 * s, 0.5 * s),
                        (0.12 * s, 0.6 * s), (0.13 * s, 0.64 * s), (0.11 * s, 0.64 * s), (0.1 * s, 0.6 * s)]
                b.lathe(clay, prof, xf=place(x + dx, y + dy, g - 0.01), segments=22, cap=False, tile=0.6,
                        radial=lambda a, h, k=k: 1 + 0.012 * math.sin(a * 4 + k))
        elif kind == "plough":
            # A wooden ox plough leaning on a stilt: beam, handle, share.
            b0 = Vector((x, y, g + 0.05))
            beam(b, hewn, b0, b0 + Vector((1.6, 0.1, 0.85)), 0.07, 0.07, chamfer=0.008, tile=1.2)
            beam(b, hewn, b0 + Vector((0.15, 0.0, 0.0)), b0 + Vector((-0.25, 0.0, 0.7)), 0.06, 0.06, chamfer=0.008, tile=1.2)
            beam(b, iron, b0 + Vector((0.12, 0.0, 0.02)), b0 + Vector((0.45, 0.02, 0.0)), 0.08, 0.02, chamfer=0.004)
        elif kind == "trap":
            # A conical bamboo fish trap (lop) hung on its side.
            b.lathe(bam, [(0.0, 0.0), (0.06, 0.02), (0.17, 0.25), (0.2, 0.62), (0.15, 0.78), (0.0, 0.8)],
                    xf=place(x, y, g + 0.22, ry=math.pi / 2), segments=14, tile=0.15, cap=False)
            for h in (0.2, 0.45, 0.7):
                ring(b, rat, (x - 0.4 + h, y, g + 0.22), (1, 0, 0), 0.18 if h > 0.3 else 0.14, 0.006, n=14, m=4)
        elif kind == "basket":
            b.lathe(rat, [(0.0, 0.0), (0.15, 0.0), (0.2, 0.08), (0.22, 0.3), (0.235, 0.32), (0.2, 0.32), (0.19, 0.1), (0.0, 0.02)],
                    xf=place(x, y, g), segments=18, cap=False, tile=0.2)


# ------------------------------------------------------------------ main


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender -b ... -P export-village-round5-patch.py -- <out.glb>")
    out_path = argv[argv.index("--") + 1]
    gnd = R4.make_ground_sampler()
    coll = bpy.data.collections.new("ROUND5_PATCH")
    bpy.context.scene.collection.children.link(coll)

    # Round-4 work re-exported with split normals and spiral mats (attic replaced below).
    R4.build_yaymey_and_quilts(coll)
    R4.build_khmer_weaving_loom(coll)
    R4.build_other_houses_upgrades(coll, gnd)

    build_attic(coll)
    build_walkway(coll, gnd)
    build_pillows(coll)
    build_small_houses(coll, gnd)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in coll.objects:
        obj.select_set(True)
    bpy.context.view_layer.update()
    print(f"[round5-patch] Exporting {len(coll.objects)} objects -> {out_path}")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_extras=True,
        export_materials="EXPORT",
        export_yup=True,
        export_normals=True,
        export_texcoords=True,
    )
    print(f"[round5-patch] Done: {out_path}")


if __name__ == "__main__":
    main()
