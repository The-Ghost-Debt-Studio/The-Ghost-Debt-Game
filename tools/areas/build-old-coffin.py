"""Uncle Sok's coffin: a plain old rosewood coffin.

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-old-coffin.py
    node tools/optimize-assets.mjs ep1/old_coffin.glb

Stands in for the bright gilt coffin of funeral_under.py, at the same size and the same
place, so that the cloths, garlands, thread and lid hinge all still fit it. A village
carpenter's good work (the user, December 2026: simple and clean, but not too simple):
framed panels with a thread of old gold let into them, corner posts, one narrow band of
scrolls cut in the wood under the rim, a bowed lid and six brass drop handles.
Its age is in the wood: the oil worn thin along the edges, a few knocks, dust on the lid,
worked out by Cycles and baked on to a lighter copy. Two objects come out,
`old_coffin_body` and `old_coffin_lid`, one texture set each.

Blender metres about the coffin's middle on the ground: long axis X, head at -X.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, bake, joined, start, surface  # noqa: E402
from shrine_craft import Batch, frame, moulding  # noqa: E402

OUT = os.path.join(ROOT, "public/assets/ep1/old_coffin.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
SIZE = 1024 if QUICK else 2048

L, W, H = 2.0, 0.62, 0.48
Z0 = 0.439                 # the body's foot, on the bier's cloth
ZL = Z0 + H                # the lid's foot

scene = start()
coll = scene.collection


# ------------------------------------------------------------------ surfaces
def rosewood(g, deep=0.0, per_metre=0.8, turn=0.0):
    """Oiled rosewood gone dark: the grain clear in it, pale where hands and cloths rubbed."""
    wood = g.wood("dark_wood", "BC", per_metre, turn=turn)
    grain = g.grey(wood)
    tone = g.mix(g.ramp(g.noise(2.2, 4, 0.5, (0.35, 1.4, 1.4), 5), 0.3, 0.7), (0.6, 0.48, 0.42), (0.36, 0.28, 0.25))
    colour = g.mix(1.0, wood, tone, "MULTIPLY")
    # Forty years of smoke have taken the red out of it.
    colour = g.mix(0.45, colour, g.mix(1.0, (0.62, 0.42, 0.29), g.mix(1.0, grain, (1.0, 1.0, 1.0), "MULTIPLY"), "MULTIPLY"))
    if deep:
        colour = g.mix(deep, colour, (0.016, 0.009, 0.007))
    # Open pores: short dark dashes along the grain.
    pores = g.ramp(g.noise(150, 3, 0.6, (0.07, 1, 1), 8), 0.6, 0.72)
    colour = g.mix(g.math("MULTIPLY", pores, 0.45), colour, (0.02, 0.011, 0.008))
    rub = g.math("ADD", g.math("MULTIPLY", g.edge(0.006), 3.2), g.math("MULTIPLY", g.noise(14, seed=11), 0.55))
    worn = g.ramp(rub, 0.5, 0.95)
    colour = g.mix(g.math("MULTIPLY", worn, 0.5), colour, (0.2, 0.108, 0.058))
    # A few long scratches, the length of the boards.
    scratch = g.ramp(g.noise(52, 2, 0.5, (0.025, 1, 1), 31), 0.715, 0.74)
    colour = g.mix(g.math("MULTIPLY", scratch, 0.4), colour, (0.17, 0.1, 0.06))
    dull = g.ramp(g.noise(5, 5, 0.6, seed=17), 0.35, 0.7)
    rough = g.math("ADD", g.ramp(dull, 0, 1, 0.36, 0.52),
                   g.math("ADD", g.math("MULTIPLY", worn, 0.14), g.math("MULTIPLY", pores, 0.14)))
    height = g.math("SUBTRACT", g.math("MULTIPLY", grain, 0.55),
                    g.math("ADD", g.math("MULTIPLY", pores, 0.45), g.math("MULTIPLY", scratch, 0.5)))
    c, r, me = aged(g, colour, rough, 0.0, 0.3)
    return c, r, me, height, 0.0009


def brass(g):
    """Old cast brass: brown in the hollows, bright where it is handled."""
    base = g.mix(g.ramp(g.noise(24, seed=41), 0.3, 0.7), (0.2, 0.125, 0.048), (0.085, 0.052, 0.025))
    bright = g.ramp(g.math("ADD", g.edge(0.004), g.math("MULTIPLY", g.noise(40, seed=43), 0.2)), 0.2, 0.42)
    base = g.mix(g.math("MULTIPLY", bright, 0.75), base, (0.44, 0.3, 0.115))
    rough = g.math("ADD", 0.34, g.math("MULTIPLY", g.noise(30, seed=45), 0.2))
    c, r, me = aged(g, base, rough, 0.95, 0.2)
    return c, r, me, g.noise(150, seed=47), 0.0003


def old_gold(g):
    """A thread of gold leaf, dulled brown and rubbed through to the wood here and there."""
    leaf = g.mix(g.ramp(g.noise(13, seed=21), 0.3, 0.7), (0.36, 0.22, 0.075), (0.16, 0.092, 0.034))
    lost = g.ramp(g.math("ADD", g.noise(34, 8, 0.7, seed=25), g.math("MULTIPLY", g.noise(6, seed=27), 0.3)), 0.68, 0.78)
    colour = g.mix(lost, leaf, (0.05, 0.026, 0.016))
    c, r, me = aged(g, colour, g.ramp(lost, 0, 1, 0.46, 0.7), g.ramp(lost, 0, 1, 0.7, 0.0), 0.25)
    return c, r, me, g.noise(120, seed=31), 0.0002


wood = surface("M_rosewood", rosewood)
trim = surface("M_rosewood_dark", lambda g: rosewood(g, 0.45, 0.95))
bowed = surface("M_rosewood_lid", lambda g: rosewood(g, turn=math.pi / 2))
metal = surface("M_brass", brass)
gold = surface("M_old_gold", old_gold)


def rounded(points, steps=5):
    """A moulding's profile with its corners eased, (offset, height) pairs bottom to top."""
    out = [points[0]]
    for a, b, c in zip(points, points[1:], points[2:]):
        for k in range(1, steps):
            t = k / steps
            p = [(a[i] + b[i]) / 2 * (1 - t) ** 2 + 2 * b[i] * t * (1 - t) + (b[i] + c[i]) / 2 * t ** 2 for i in (0, 1)]
            out.append(tuple(p))
    return out + [points[-1]]


# ------------------------------------------------------------------ the body
def nested(batch, xf, w, h, steps):
    """A framed panel: rectangles one inside the next, (inset, height, surface) outside in;
    each strip takes the surface of the step it runs to, and the last is filled flat."""
    def ring(inset, z):
        x, y = w / 2 - inset, h / 2 - inset
        return [(-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]

    for (i0, z0, _), (i1, z1, mat) in zip(steps, steps[1:]):
        for k in range(4):
            a, b = ring(i0, z0), ring(i1, z1)
            q = [a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]]
            batch.add(mat, q, [(0, 1, 2, 3)], [(p[0], p[1]) for p in q], smooth=False, xf=xf)
    q = ring(*steps[-1][:2])
    batch.add(steps[-1][2], q, [(0, 1, 2, 3)], [(p[0], p[1]) for p in q], smooth=False, xf=xf)


BAND = 0.039


def petal_band(batch, mat, width, height, xf, proud=0.0034, deep=0.0034, n=6):
    """The one carving: a row of crossing petals, each two knife cuts meeting in a valley,
    chipped into a raised strip of the wood itself."""
    count = round(width / height)
    step = width / count
    verts, faces, uvs = [], [], []

    def add(*points):
        start = len(verts)
        for x, y, z in points:
            verts.append((x, y, z))
            uvs.append((x, y))
        return list(range(start, start + len(points)))

    for c in range(count):
        mx, my = -width / 2 + (c + 0.5) * step, height / 2
        corners = [(mx + sx * step / 2, my + sy * height / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        sides = []
        for x, y in corners:
            dx, dy = x - mx, y - my
            reach = math.hypot(dx, dy)
            left, mid, right = [], [], []
            for k in range(n + 1):
                t = k / n
                half = 0.2 * reach * math.sin(math.pi * t)
                px, py = mx + dx * t, my + dy * t
                left.append((px - dy / reach * half, py + dx / reach * half, proud))
                mid.append((px, py, proud - deep * math.sin(math.pi * t) ** 0.7 * (0 < k < n)))
                right.append((px + dy / reach * half, py - dx / reach * half, proud))
            lf, md, rt = add(*left), add(*mid), add(*right)
            for k in range(n):
                for p, q in ((rt, md), (md, lf)):
                    f = [p[k], p[k + 1], q[k + 1], q[k]]
                    if k == 0:
                        f = [p[0], p[1], q[1]]
                    elif k == n - 1:
                        f = [p[k], q[k + 1], q[k]]
                    faces.append(tuple(f))
            sides.append((left, right))
        # The flat left standing between two petals.
        for k in range(4):
            left, right = sides[k][0], sides[(k + 1) % 4][1]
            faces.append(tuple(add(*left, *right[:0:-1])))
    batch.add(mat, verts, faces, uvs, smooth=False, xf=xf)


def build_body():
    body = Batch("body")
    tw, floor = 0.035, 0.03
    for side in (-1, 1):
        body.box(wood, (L, tw, H), (0, side * (W / 2 - tw / 2), Z0 + H / 2), chamfer=0.002)
        body.box(wood, (tw, W - 2 * tw, H), (side * (L / 2 - tw / 2), 0, Z0 + H / 2), chamfer=0.002)
    body.box(trim, (L - 2 * tw, W - 2 * tw, floor), (0, 0, Z0 + floor / 2))
    ext = (-L / 2, L / 2, -W / 2, W / 2)
    # A plinth with an eased top, and a plain bead under the rim.
    moulding(body, trim, rounded([(0.0, 0.0), (0.026, 0.0), (0.026, 0.044), (0.014, 0.05), (0.011, 0.066), (0.0, 0.068)]), *ext, Z0)
    moulding(body, gold, rounded([(0.0, 0.0665), (0.0075, 0.0675), (0.0075, 0.0715), (0.0, 0.0725)], 4), *ext, Z0)
    moulding(body, trim, rounded([(0.0, -0.03), (0.013, -0.029), (0.0145, -0.015), (0.013, -0.001), (0.0, 0.0)]), *ext, ZL)
    for (o, xa, za, width) in (((0, -W / 2, 0), (1, 0, 0), (0, -1, 0), L), ((0, W / 2, 0), (-1, 0, 0), (0, 1, 0), L),
                               ((-L / 2, 0, 0), (0, -1, 0), (-1, 0, 0), W), ((L / 2, 0, 0), (0, 1, 0), (1, 0, 0), W)):
        petal_band(body, wood, width + 0.0068, BAND, frame((o[0], o[1], ZL - 0.071), xa, (0, 0, 1), za))
    moulding(body, trim, rounded([(0.0, -0.081), (0.006, -0.08), (0.0075, -0.076), (0.006, -0.072), (0.0, -0.071)], 4), *ext, ZL)
    # Corner posts with eased edges.
    for dx in (-1, 1):
        for dy in (-1, 1):
            body.box(trim, (0.042, 0.042, H - 0.1), (dx * (L / 2 - 0.0165), dy * (W / 2 - 0.0165), Z0 + 0.068 + (H - 0.1) / 2), chamfer=0.007)
    # Three framed panels to a side and one to an end: a bead, a sunk field, a gold thread.
    ph = 0.285
    zp = Z0 + 0.0755 + 0.012 + ph / 2
    steps = [(0.0, 0.0, wood), (0.0015, 0.0045, wood), (0.006, 0.0075, wood), (0.0125, 0.0068, wood), (0.0175, 0.001, wood),
             (0.033, 0.001, wood), (0.0335, 0.0022, gold), (0.0368, 0.0022, gold), (0.0373, 0.001, gold),
             (0.052, 0.001, wood), (0.066, 0.0046, wood)]
    for side in (-1, 1):
        for x, pw in ((-0.648, 0.5), (0.0, 0.5), (0.648, 0.5)):
            nested(body, frame((x, side * W / 2, zp), (-side, 0, 0), (0, 0, 1), (0, side, 0)), pw, ph, steps)
        nested(body, frame((side * L / 2, 0, zp), (0, side, 0), (0, 0, 1), (side, 0, 0)), 0.47, ph, steps)
    # Six brass drop handles, between the panels: a shaped plate, two lugs and a plain bail.
    plate = []
    for k in range(40):
        a = math.tau * k / 40
        # A long round-ended plate drawn to a blunt point above and below.
        plate.append((0.046 * math.copysign(abs(math.cos(a)) ** 0.8, math.cos(a)), 0.072 * math.copysign(abs(math.sin(a)) ** 1.15, math.sin(a))))
    for at, turn in ([((x, side * W / 2), side) for side in (-1, 1) for x in (-0.324, 0.324)]
                     + [((side * L / 2, 0), side) for side in (-1, 1)]):
        end = at[1] == 0
        proud = 0.0046 if end else 0.0
        out = Vector((turn, 0, 0)) if end else Vector((0, turn, 0))
        along = Vector((0, 1, 0)) if end else Vector((1, 0, 0))
        o = Vector((at[0], at[1], zp + 0.03)) + out * proud
        stand = out.to_track_quat("Z", "Y").to_matrix().to_4x4()
        body.extrude(metal, plate, 0.0036, xf=frame(tuple(o + out * 0.0012 - Vector((0, 0, 0.016))), tuple(along * (turn if end else -turn)),
                                                   (0, 0, 1), tuple(out)))
        for s in (-1, 1):
            lug = Matrix.Translation(o + along * (0.034 * s) + out * 0.002) @ stand
            body.lathe(metal, [(0.0125, 0), (0.0125, 0.0018), (0.0105, 0.0034), (0.0075, 0.0046), (0.0055, 0.008), (0.0055, 0.0145),
                               (0.0068, 0.017), (0.0055, 0.0205), (0, 0.0215)], xf=lug, segments=28)
        ring = []
        for t in np.linspace(0, 1, 41):
            a = math.pi * t
            ring.append(tuple(o + along * (-0.034 * math.copysign(abs(math.cos(a)) ** 0.62, math.cos(a)))
                              + out * (0.0165 + 0.005 * math.sin(a)) + Vector((0, 0, -0.05 * math.sin(a) ** 0.75))))
        body.tube(metal, ring, [0.0034 + 0.0018 * math.sin(math.pi * t) for t in np.linspace(0, 1, 41)], sides=14)
    return body


# ------------------------------------------------------------------ the lid
lid = Batch("lid")
lid.box(trim, (L + 0.05, W + 0.05, 0.012), (0, 0, ZL + 0.006), chamfer=0.002)
lid.box(wood, (L + 0.03, W + 0.03, 0.046), (0, 0, ZL + 0.027), chamfer=0.003)
edge = (-L / 2 - 0.015, L / 2 + 0.015, -W / 2 - 0.015, W / 2 + 0.015)
# The lid's edge: one round nosing, an easing up to the roof.
moulding(lid, wood, rounded([(0.0, 0.004), (0.019, 0.004), (0.021, 0.02), (0.019, 0.034), (0.008, 0.0375), (0.002, 0.05), (0.0, 0.05)], 6), *edge, ZL)
moulding(lid, gold, rounded([(0.0205, 0.0185), (0.0222, 0.0188), (0.0222, 0.0222), (0.0205, 0.0225)], 3), *edge, ZL)
ZR = ZL + 0.05
WR, RISE = W / 2 + 0.005, 0.15


def roof(t):
    """The bow of the lid: where the old one's gable was, so the krama still lies on it."""
    return t * (W / 2 + 0.02) * 0.985, RISE * (1 - abs(t) ** 1.5 * 0.985)


# Three long boards to a side, bent over the gables, their joints hair lines.
for side in (-1, 1):
    for b in range(3):
        t0, t1 = b / 3 + (0.0012 if b else 0), (b + 1) / 3 - 0.0012
        n = 14
        verts, faces, uvs = [], [], []
        rows = []
        for j in range(n + 1):
            t = t0 + (t1 - t0) * j / n
            y, z = roof(t)
            ease = 0.0016 * (max(0.0, 1 - j * 1.6) + max(0.0, 1 - (n - j) * 1.6)) * (0 if (b == 0 and j < 2) else 1)
            rows.append((side * y, ZR + z - ease))
        rows = [(rows[0][0], rows[0][1] - 0.012)] * (b > 0) + rows + [(rows[-1][0], max(ZR - 0.001, rows[-1][1] - 0.012))]
        for y, z in rows:
            for x in (-L / 2 - 0.004, -L / 2, L / 2, L / 2 + 0.004):
                drop = 0.0025 if abs(x) > L / 2 else 0
                verts.append((x, y, z - drop))
                uvs.append((x, y))
        for j in range(len(rows) - 1):
            for i in range(3):
                a = j * 4 + i
                faces.append((a, a + 1, a + 5, a + 4) if side > 0 else (a, a + 4, a + 5, a + 1))
        lid.add(bowed, verts, faces, uvs, smooth=True)
# The gables, set in a little under the boards' ends.
curve = [roof(t) for t in np.linspace(-1, 1, 41)]
for side in (-1, 1):
    xe = side * (L / 2 - 0.004)
    verts = [(xe, 0, ZR)] + [(xe, y, ZR + z - 0.001) for y, z in curve]
    tris = [(0, i, i + 1) if side > 0 else (0, i + 1, i) for i in range(1, len(curve))]
    lid.add(wood, verts, tris, [(v[1], v[2]) for v in verts], smooth=False)
    # A gold thread inside the bow, as on the panels, and a plain rib along it.
    inner = [(y * 0.82, ZR + 0.016 + max(0.0, z - 0.034) * 0.82) for y, z in curve[3:-3]]
    thread = [(xe + side * 0.0004, y, z) for y, z in inner]
    lid.tube(gold, thread + [thread[0]], 0.0016, sides=6)
    lid.tube(trim, [(side * (L / 2 + 0.001), y, ZR + z - 0.0035) for y, z in curve], 0.0075, sides=12)
# A low round batten closes the ridge.
ridge = ZR + RISE + 0.001
lid.tube(trim, [(-L / 2 - 0.0075, 0, ridge), (L / 2 + 0.0075, 0, ridge)], 0.0115, sides=18, cap_end=True)


high_body, high_lid = joined(build_body(), "body"), joined(lid, "lid")
high_lid.hide_render = True
low_body = bake(high_body, 60000, SIZE, QUICK)
high_lid.hide_render = False
high_body.hide_render = low_body.hide_render = True
low_lid = bake(high_lid, 16000, SIZE, QUICK)
for o in (high_body, high_lid):
    bpy.data.objects.remove(o, do_unlink=True)
low_body.hide_render = low_lid.hide_render = False
alone(low_body, low_lid)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="JPEG", export_image_quality=94)
print("wrote", OUT, os.path.getsize(OUT))

if "--preview" in ARGS:
    folder = ARGS[ARGS.index("--preview") + 1]
    scene.cycles.samples = 48
    scene.render.resolution_x, scene.render.resolution_y = 1400, 800
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.12
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
    lamp.data.energy, lamp.data.size, lamp.data.color = 42, 0.35, (1, 0.78, 0.52)
    coll.objects.link(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    coll.objects.link(cam)
    scene.camera = cam
    for name, eye, look, light, lens in (("wide", (-1.5, -1.9, 1.65), (0, 0, 0.86), (-0.9, -1.5, 1.7), 34),
                                         ("side", (0.25, -0.95, 0.95), (0.2, 0, 0.75), (-0.5, -1.1, 1.3), 34),
                                         ("top", (0.5, -0.75, 1.6), (0.35, 0, 1.05), (-0.3, -0.8, 1.7), 34)):
        cam.location, lamp.location, cam.data.lens = eye, light, lens
        cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        lamp.rotation_euler = (Vector(look) - Vector(light)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"coffin_{name}.png")
        bpy.ops.render.render(write_still=True)
