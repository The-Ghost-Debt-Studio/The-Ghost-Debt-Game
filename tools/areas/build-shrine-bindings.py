"""Red cord and yantra cloth on Episode 1's abandoned shrine: what it has been shut with.

Usage (after build-old-shrine.py has baked its parts and tools/build-shrine-yantra.mjs its cloth):
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-shrine-bindings.py -- [--look DIR]
    node tools/areas/join-old-shrine.mjs old_shrine

Everything is laid on the baked house itself: cords are drawn in on its roots and posts until
they lie tight, and papers take the shape of what they were pasted on. Writes bindings.glb:

- cloth_left, cloth_right: the great cloth nailed over the doors, torn down the middle; each half
  turns with its door, and until then nobody can see that it is in two.
- web: cord from side to side of the doorway; ends: what hangs there once that has snapped.
- held: cord from every wall in there to whoever sits in the middle; cut: once nobody does.
- cords, hangings: the rest, which nothing moves. strip_0-11: one of each, for hanging elsewhere.
- tie_*: where the cords that go off to the trees are made fast.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import alone, joined, start  # noqa: E402
from shrine_craft import Batch  # noqa: E402

PARTS = os.path.join(ROOT, "art-source/blender/old-shrine")
ART = os.path.join(ROOT, "art-source/textures/shrineYantra")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
LOOK = ARGS[ARGS.index("--look") + 1] if "--look" in ARGS else None
RNG = np.random.default_rng(1921)
scene = start()
coll = scene.collection

# As in build-old-shrine.py.
FLOOR, DOOR, DOOR_TOP, HW, HD, PORCH = 0.85, 0.41, 1.83, 0.64, 0.56, 0.5
LEAN = (Matrix.Translation((0, 0, PORCH)) @ Matrix.Rotation(0.035, 4, "Z") @ Matrix.Rotation(0.062, 4, "Y")
        @ Matrix.Rotation(0.03, 4, "X") @ Matrix.Translation((0, 0, -PORCH)))
SHEET = json.load(open(os.path.join(ART, "layout.json")))


# ------------------------------------------------------------------ what it is bound on
def bring(part):
    was = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(PARTS, f"{part}.glb"))
    return [o for o in bpy.data.objects if o not in was]


def tree_of(objects):
    verts, faces = [], []
    for o in objects:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


STOOD = {o.name: o for part in ("front", "face", "house", "roots", "doors") for o in bring(part) if o.type == "MESH"}
bpy.context.view_layer.update()
for n in ("old_shrine_parted_left", "old_shrine_parted_right"):
    STOOD[n].hide_render = True
SOLID = [o for n, o in STOOD.items() if not any(k in n for k in ("parted", "tied"))]
ALL = tree_of(SOLID)
ROOTS = tree_of([STOOD["old_shrine_roots"]])
HOUSE = tree_of([STOOD[f"old_shrine_{n}"] for n in ("front", "walls")])


# ------------------------------------------------------------------ surfaces
def skin(name, picture, alpha=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not alpha
    t = m.node_tree
    bsdf = t.nodes["Principled BSDF"]

    def image(kind, colour=False):
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(ART, f"{picture}_{kind}.png"), check_existing=True)
        if not colour:
            n.image.colorspace_settings.name = "Non-Color"
        return n
    bc, nm, orm = image("BC", True), image("N"), image("ORM")
    t.links.new(bc.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha:
        t.links.new(bc.outputs["Alpha"], bsdf.inputs["Alpha"])
    normal = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(nm.outputs["Color"], normal.inputs["Color"])
    t.links.new(normal.outputs[0], bsdf.inputs["Normal"])
    parts = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(orm.outputs["Color"], parts.inputs[0])
    t.links.new(parts.outputs["Green"], bsdf.inputs["Roughness"])
    t.links.new(parts.outputs["Blue"], bsdf.inputs["Metallic"])
    return m


cord_m = skin("M_old_shrine_cord", "T_shrine_cord")
yantra_m = skin("M_old_shrine_yantra", "T_shrine_yantra", True)


# ------------------------------------------------------------------ cord
def even(points, step):
    """The same line in steps of about `step`."""
    pts = [Vector(p) for p in points]
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + (b - a).length)
    n = max(2, int(math.ceil(run[-1] / step)))
    out, j = [], 0
    for i in range(n + 1):
        at = run[-1] * i / n
        while j < len(run) - 2 and run[j + 1] < at:
            j += 1
        out.append(pts[j].lerp(pts[j + 1], (at - run[j]) / max(1e-9, run[j + 1] - run[j])))
    return out


def cord(b, points, r, step=0.02, sides=5):
    b.tube(cord_m, even(points, step), r, sides=sides, tile=4 * math.pi * r)


def hanging(a, c, sag, n=22, wander=0.0):
    """A cord let go from `a` to `c`."""
    a, c = Vector(a), Vector(c)
    seed = Vector((a.x * 9, a.z * 7, c.x * 5))
    out = []
    for t in np.linspace(0, 1, n):
        p = a.lerp(c, t) - Vector((0, 0, 4 * sag * t * (1 - t)))
        if wander:
            p += Vector((noise.noise(seed + Vector((t * 3, 0, 0))), noise.noise(seed + Vector((0, t * 3, 4))), 0)) * wander * math.sin(t * math.pi)
        out.append(p)
    return out


def twisted(b, a, c, sag, r=0.0026, strands=2):
    """Two cords that have been turned about each other, from `a` to `c`."""
    line = hanging(a, c, sag, 40, 0.006)
    long = (Vector(c) - Vector(a)).length
    side = (Vector(c) - Vector(a)).cross(Vector((0, 0, 1))).normalized()
    up = side.cross((Vector(c) - Vector(a)).normalized())
    fine = even(line, 0.022)
    for k in range(strands):
        pts = []
        for i, p in enumerate(fine):
            t = i / (len(fine) - 1)
            q = k * math.tau / strands + t * long * 34
            apart = r * 0.95 * (1 + 1.6 * max(0, noise.noise(Vector((t * 6, a[0] * 5, 3)))))
            pts.append(p + side * math.cos(q) * apart + up * math.sin(q) * apart)
        cord(b, pts, r, 0.022)


def bound(b, tree, middle, way, reach, turns, rise, r, seed=0):
    """Wound round whatever `tree` has at `middle`: let in on it from `reach` away, and pulled
    tight, so that it bridges the hollows and lies on what stands out."""
    middle, way = Vector(middle), Vector(way).normalized()
    side = way.orthogonal().normalized()
    other = way.cross(side)
    per = 30
    n = turns * per
    rng = np.random.default_rng(seed)
    place_ = [rise * ((i / n) - 0.5) + 0.006 * noise.noise(Vector((i / per * 0.8, seed, 1))) + rng.normal(0, 0.0004) for i in range(n + 1)]
    far = []
    for i in range(n + 1):
        q = i / per * math.tau
        out = side * math.cos(q) + other * math.sin(q)
        hit = tree.ray_cast(middle + way * place_[i] + out * reach, -out, reach)
        far.append(reach - hit[3] if hit[0] is not None else None)
    known = [d for d in far if d is not None]
    if len(known) < n * 0.4:
        return None
    low = min(known)
    far = [low if d is None else d for d in far]
    taut = []
    for i in range(n + 1):
        best = far[i]
        for k in range(1, per // 3):
            for j in (i - k, i + k):
                if 0 <= j <= n:
                    best = max(best, far[j] * math.cos(k / per * math.tau) * 0.995)
        taut.append(best)
    pts = []
    for i in range(n + 1):
        q = i / per * math.tau
        out = side * math.cos(q) + other * math.sin(q)
        pts.append(middle + way * place_[i] + out * (taut[i] + r * 0.75))
    cord(b, pts, r, max(0.02, reach * 0.09))
    # The end is tucked under and left to hang.
    end = pts[-1]
    if rng.random() < 0.8:
        long = rng.uniform(0.08, 0.3)
        cord(b, [end, *(end + Vector((0.012 * math.sin(t * 4 + seed), -0.006 - 0.008 * t, -long * t)) for t in np.linspace(0.06, 1, 10))], r * 0.8)
    return pts


def before(x, z, tree=None, back=2.4):
    """What is met first at (x, z), coming from the front."""
    hit = (tree or ALL).ray_cast(Vector((x, -back, z)), Vector((0, 1, 0)), 4)
    return hit[0]


def leaned(p):
    return LEAN @ Vector(p)


# ------------------------------------------------------------------ cloth
def on_sheet(name, u, v):
    """`u` across and `v` down a piece, to the sheet's own share (v up, as Blender has it)."""
    x0, y0, x1, y1 = SHEET[name]
    return x0 + (x1 - x0) * u, 1 - (y0 + (y1 - y0) * v)


def torn(v):
    """Where the cloth has parted, at `v` down it, as a share of its width."""
    return (0.5 + 0.035 * noise.noise(Vector((v * 3.1, 2, 0))) + 0.02 * noise.noise(Vector((v * 11, 5, 0))) + 0.007 * noise.noise(Vector((v * 47, 9, 0)))
            + 0.0035 * noise.noise(Vector((v * 170, 1, 0))))


def door_cloth(s):
    b = Batch(f"cloth_{'left' if s < 0 else 'right'}")
    wide, high, top = 0.579, 0.765, 1.796
    y0 = -HD - 0.045

    def at(u, v):
        edge = torn(v)
        share = edge * u if s < 0 else edge + (1 - edge) * u
        x = (share - 0.5) * wide
        # Nailed along the top and sides, and slack between.
        z = top - high * v - 0.007 * abs(math.sin(share * 9.4)) * (1 - v) ** 3
        slack = 0.0065 * (0.6 + noise.noise(Vector((x * 8, v * 5, 1)))) * math.sin(min(1, v * 1.1) * math.pi)
        folds = 0.0028 * math.sin(x * 46 + 2.4 * math.sin(v * 3)) * (0.3 + v) + 0.0018 * noise.noise(Vector((x * 30, v * 22, 3)))
        return (x + 0.004 * noise.noise(Vector((v * 9, s, 2))), y0 - 0.0275 - slack - folds, z)

    def shares(u, v):
        edge = torn(v)
        return on_sheet("doors", edge * u if s < 0 else edge + (1 - edge) * u, v)
    b.grid(yantra_m, at, 22, 150, uv=shares)
    o = joined(b, f"old_shrine_cloth_{'left' if s < 0 else 'right'}")
    hinge = Vector((s * (DOOR - 0.004), -HD - 0.065, FLOOR))
    o.data.transform(Matrix.Translation(-hinge))
    o.matrix_world = LEAN @ Matrix.Translation(hinge)
    return o


def strip(b, k, xf, long=0.34, wide=0.075, seed=0.0, curl=1.0):
    """One written strip, folded over its cord: `xf`'s origin is the cord, it hangs down -z, read from -y."""
    def at(u, v):
        x = (u - 0.5) * wide
        if v < 0.05:
            q = (v / 0.05 - 0.5) * math.pi
            return (x, 0.004 * math.sin(q) * -1, 0.003 * math.cos(q))
        t = (v - 0.05) / 0.95
        wave = curl * (0.012 * math.sin(t * 4.4 + seed) * t + 0.02 * t * t * math.sin(seed * 2.7) + 0.03 * max(0, t - 0.72) ** 1.5 * math.cos(seed * 5))
        twist = curl * 0.55 * t * noise.noise(Vector((seed, 4, 1)))
        roll = 0.0055 * math.cos(u * math.pi * 2 + seed) * t
        return (x * math.cos(twist) + 0.01 * t * math.sin(seed * 1.9), -0.004 - wave - roll + x * math.sin(twist), 0.002 - long * t)
    b.grid(yantra_m, at, 5, 17, uv=lambda u, v: on_sheet(f"strip_{k}", u, v), xf=xf)


def hung(line, at_, k, turn, size, seed):
    """Where a strip or a doll hangs on a line: its place there, `turn`ed."""
    i = min(len(line) - 2, int(at_ * (len(line) - 1)))
    p = line[i].lerp(line[i + 1], at_ * (len(line) - 1) - i)
    way = line[i + 1] - line[i]
    yaw = math.atan2(way.y, way.x)
    if abs(yaw) > math.pi / 2:
        yaw -= math.copysign(math.pi, yaw)
    return Matrix.Translation(p) @ Matrix.Rotation(yaw + turn, 4, "Z") @ Matrix.Scale(size, 4)


def pasted(b, name, where, look, up, wide, high, turn=0.0):
    """A paper stuck on whatever is met from `where` looking along `look`."""
    look, up = Vector(look).normalized(), Vector(up)
    right = look.cross(up).normalized()
    up = right.cross(look)
    c, s = math.cos(turn), math.sin(turn)
    nu, nv = 9, 12
    far = np.full((nv + 1, nu + 1), np.nan)
    spots = {}
    for j in range(nv + 1):
        for i in range(nu + 1):
            x, y = (i / nu - 0.5) * wide, (0.5 - j / nv) * high
            o = Vector(where) + right * (x * c - y * s) + up * (x * s + y * c)
            spots[i, j] = o
            hit = ALL.ray_cast(o, look, 2)
            if hit[0] is not None:
                far[j, i] = hit[3]
    middle = np.nanmedian(far)
    far = np.where(np.isnan(far) | (far > middle + 0.02), middle + 0.004, far)
    for _ in range(2):
        # Paper spans what is narrower than a finger.
        p = np.pad(far, 1, mode="edge")
        far = np.minimum(far, (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4 + 0.001)

    def at(u, v):
        i, j = round(u * nu), round(v * nv)
        loose = 0.018 * max(0, v - 0.75) ** 1.4 * (1 + math.sin(u * 5 + where[0] * 9))
        return tuple(spots[i, j] + look * (far[j, i] - 0.0028 - loose))
    b.grid(yantra_m, at, nu, nv, uv=lambda u, v: on_sheet(name, u, v))


# ------------------------------------------------------------------ making it
made = [door_cloth(-1), door_cloth(1)]

hangings = Batch("hangings")


def back_wall(n=36):
    """How far into the room the back wall's boards come, over the cloth's n x n squares: it
    hangs from the proudest of them and spans what lies between."""
    look = (LEAN.to_3x3() @ Vector((0, 1, 0))).normalized()
    near = np.zeros((n + 1, n + 1))
    for j in range(n + 1):
        for i in range(n + 1):
            hit = HOUSE.ray_cast(leaned(((i / n - 0.5) * 0.74, HD - 0.3, 1.82 - 0.74 * j / n)), look, 0.4)
            near[j, i] = 0.3 - (hit[3] if hit[0] is not None else 0.29)
    boards = near.copy()
    for _ in range(3):
        p = np.pad(near, 1, mode="edge")
        near = np.max([p[a:a + n + 1, b:b + n + 1] for a in range(3) for b in range(3)], axis=0)
    for _ in range(6):
        p = np.pad(near, 1, mode="edge")
        near = np.maximum((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4, boards)
    print("the back wall's boards stand out", [round(float(q), 4) for q in (boards.min(), np.median(boards), boards.max())])
    return near


BACK = back_wall()


def back_cloth(u, v):
    x = (u - 0.5) * 0.74
    ripple = 0.006 * (1 + math.sin(x * 34 + 2 * v)) * (0.3 + v) + 0.004 * (1 + noise.noise(Vector((x * 9, v * 6, 2))))
    return tuple(leaned((x, HD - BACK[round(v * 36), round(u * 36)] - 0.005 - ripple, 1.82 - 0.74 * v - 0.012 * abs(math.sin(u * 9.4)) * (1 - v) ** 2)))


hangings.grid(yantra_m, back_cloth, 36, 36, uv=lambda u, v: on_sheet("wall", u, v))
# Papers: beside the doors, on the roots that hold it, down both sides.
for name, x, z, wide, turn in (("paper_0", -0.535, 1.62, 0.15, 0.05), ("paper_2", -0.55, 1.33, 0.14, -0.08), ("paper_3", 0.53, 1.36, 0.14, 0.1),
                               ("paper_1", 0.56, 1.1, 0.145, -0.04), ("paper_1", -0.78, 1.2, 0.12, 0.1), ("paper_0", 0.64, 1.72, 0.13, -0.06)):
    pasted(hangings, name, (x, -2.2, z), (0, 1, 0), (0, 0, 1), wide, wide * 1.335, turn)
for name, s, y, z, wide, turn in (("paper_2", -1, -0.3, 1.55, 0.17, 0.06), ("paper_3", -1, 0.02, 1.4, 0.16, -0.09), ("paper_0", 1, -0.32, 1.5, 0.17, -0.05), ("paper_1", 1, 0.0, 1.62, 0.16, 0.08)):
    pasted(hangings, name, (s * 2.2, y, z), (-s, 0, 0), (0, 0, 1), wide, wide * 1.335, turn)

cords = Batch("cords")

# Round the roots, wherever they stand clear of the house.
for k, (p, way, reach, turns, rise, r) in enumerate((
        ((-0.9, -1.03, 1.9), (0.02, 0.05, 1), 0.24, 13, 0.15, 0.0034), ((-0.84, -0.94, 1.6), (-0.2, -0.35, 1), 0.24, 7, 0.07, 0.003), ((-0.765, -0.87, 1.02), (0.02, 0.05, 1), 0.24, 11, 0.13, 0.0032),
        ((-0.53, -1.06, 2.7), (0.2, -0.1, 0.3), 0.24, 8, 0.09, 0.0032), ((0.62, -1.06, 2.36), (0, -0.2, 1), 0.28, 14, 0.17, 0.0034), ((0.625, -0.9, 1.86), (0, -0.5, 1), 0.28, 8, 0.08, 0.003),
        ((0.6, -0.69, 1.44), (0, 0.02, 1), 0.26, 7, 0.08, 0.003), ((0.65, -0.74, 0.93), (-0.1, 0.12, 1), 0.24, 10, 0.11, 0.0032), ((1.06, -0.12, 1.8), (0.4, 0.05, 1), 0.26, 10, 0.13, 0.0034),
        ((-1.04, 0.2, 1.72), (-0.4, 0, 1), 0.26, 10, 0.12, 0.0034), ((0.12, -0.95, 3.18), (0.2, -0.6, -0.8), 0.3, 12, 0.15, 0.0034))):
    if bound(cords, ROOTS, p, way, reach, turns, rise, r, 30 + k) is None:
        print("nothing to bind at", p)
# Tight round the tusks, as fine as hair.
for s in (-1, 1):
    tip = leaned((s * 0.256, -HD - 0.012 - 0.195, 1.935))
    q = [tip + Vector((math.cos(a) * 0.0215, math.sin(a) * 0.0225, 0.0016 * a / math.tau - 0.008 + 0.0012 * math.sin(a * 1.7))) for a in np.linspace(0, math.tau * 11, 150)]
    cord(cords, q, 0.0012, 0.011, 4)
    for j in range(4):
        foot = tip + Vector((0.004 * j, -0.022, -0.01))
        cord(cords, hanging(foot, foot + Vector((RNG.normal(0, 0.02), RNG.normal(0, 0.008), -RNG.uniform(0.12, 0.34))), 0.0, 9, 0.02), 0.0011, 0.03, 5)

# Three times round the whole house, from one side of the doorway to the other by the back.
for n, (z, lift) in enumerate(((1.24, 0.05), (1.58, -0.04), (1.8, 0.03))):
    flat = []
    for a in np.linspace(math.radians(-128), math.radians(-412), 260):
        out = Vector((math.cos(a), math.sin(a), 0))
        hit = ALL.ray_cast(Vector((0, 0, z)) + out * 2.4, -out, 2.4)
        if hit[0] is not None:
            flat.append(hit[0])
    # A taut line touches only what stands out furthest.
    hull, turn_ = [], lambda a, c, d: (c.x - a.x) * (d.y - a.y) - (c.y - a.y) * (d.x - a.x)
    for p in flat:
        while len(hull) > 1 and turn_(hull[-2], hull[-1], p) >= 0:
            hull.pop()
        hull.append(p)
    line = [p + Vector((p.x, p.y, 0)).normalized() * 0.004 for p in hull]
    line = [Vector((p.x, p.y, z + lift * math.sin(i * 1.3 + n))) for i, p in enumerate(line)]
    for k in range(2):
        cord(cords, [p + Vector((0, 0, 0.011 * k + 0.004 * math.sin(i + k * 2))) for i, p in enumerate(line)], 0.0032, 0.05)

# From the eaves to the jambs, either side of the doors: cords hung with strips.
strips = []
for s, foot, jamb, sag in ((-1, (-0.97, -0.98, 1.97), (-0.5, -0.75, 1.9), 0.035), (1, (0.95, -0.98, 2.02), (0.48, -0.76, 1.9), 0.03)):
    a, c = (tree.find_nearest(leaned(p))[0] for tree, p in ((HOUSE, foot), (HOUSE, jamb)))
    twisted(cords, a, c, sag)
    line = [Vector(p) for p in hanging(a, c, sag, 40)]
    for j, t in enumerate((0.2, 0.43, 0.66, 0.88)):
        k = (j * 5 + (3 if s > 0 else 0)) % 12
        strip(hangings, k, hung(line, t, k, RNG.normal(0, 0.16), RNG.uniform(0.9, 1.06), j), seed=j * 1.7 + s)
# Threads left hanging from the eaves' edge.
for j in range(46):
    s = -1 if j % 2 else 1
    x = s * RNG.uniform(0.3, 1.0)
    edge = 3.05 - 1.28 * (abs(x) / 1.02) ** 0.78 - 0.07
    foot = HOUSE.find_nearest(leaned((x, -HD - 0.4, edge)))[0]
    cord(cords, hanging(foot, foot + Vector((RNG.normal(0, 0.03), RNG.normal(0, 0.02), -RNG.uniform(0.1, 0.5))), 0, 11, 0.035), RNG.uniform(0.0009, 0.0015), 0.045, 4)

# The web over the doors; every cord crosses another, and is knotted to it.
web, ends = Batch("web"), Batch("ends")
LINES = ((1.745, 1.47), (1.43, 1.71), (1.6, 1.2), (1.17, 1.38), (1.33, 1.0), (0.97, 1.1), (1.02, 0.9))
for n, (zl, zr) in enumerate(LINES):
    a, c = leaned((-0.462, -HD - 0.125, zl)), leaned((0.462, -HD - 0.125, zr))
    a.y, c.y = before(a.x, a.z).y - 0.005, before(c.x, c.z).y - 0.005
    a.y, c.y = min(a.y, -0.69), min(c.y, -0.69)
    twisted(web, a, c, 0.006 + 0.01 * (n % 3), 0.0029 if n < 4 else 0.0024)
    for s, p in ((-1, a), (1, c)):
        # Round the jamb's nail, and what is left there afterwards.
        ring = [p + Vector((math.cos(q) * 0.011, 0.004 * math.sin(q * 0.5), math.sin(q) * 0.011)) for q in np.linspace(0, math.tau * 3, 33)]
        cord(cords, ring, 0.0024, 0.0075)
        for j in range(2):
            long = RNG.uniform(0.18, 0.44)
            cord(ends, [p, *(p + Vector((-s * 0.02 * math.sin(t * 3 + j) + RNG.normal(0, 0.0015), -0.004 - 0.012 * math.sin(t * 5 + n), -long * t)) for t in np.linspace(0.08, 1, 12))], 0.0024, 0.02)
for n in range(9):
    p, q = RNG.uniform(0.94, 1.78, 2)
    a, c = leaned((-0.44, -HD - 0.13, p)), leaned((0.44, -HD - 0.13, q))
    cord(web, hanging(a, c, RNG.uniform(0, 0.02), 20, 0.01), 0.0012, 0.03, 5)

# Inside: cords from every wall to the middle of the floor, where somebody sits (OldShrineModel, SEAT).
held, cut_ = Batch("held"), Batch("cut")
for n in range(26):
    q = n * 2.399
    way = Vector((math.cos(q), math.sin(q) * 0.9 + 0.25, RNG.uniform(-0.25, 0.95))).normalized()
    middle = leaned((0.02, 0.06, 1.28))
    hit = HOUSE.ray_cast(middle, way, 1.6)
    if hit[0] is None or hit[0].y < -0.42:
        continue
    to = leaned(((0.02, 0.05, 1.4), (0.02 + 0.05 * math.cos(q), -0.17, 1.12), (0.02 + 0.1 * math.cos(q), 0.04, 1.24))[n % 3])
    cord(held, hanging(hit[0], to, RNG.uniform(0, 0.015), 12), (0.0026, 0.0016)[n % 2], 0.03, 5)
    long = min(hit[0].z - FLOOR, RNG.uniform(0.2, 0.7))
    if long > 0.05:
        cord(cut_, hanging(hit[0], hit[0] + Vector((-way.x * 0.1, -way.y * 0.1, -long)), 0, 12, 0.04), (0.0026, 0.0016)[n % 2], 0.03, 5)

for b in (cords, hangings, web, ends, held, cut_):
    made.append(joined(b, f"old_shrine_{b.name}"))
for k in range(12):
    b = Batch(f"strip_{k}")
    strip(b, k, Matrix.Identity(4), seed=k * 1.37)
    made.append(joined(b, f"old_shrine_strip_{k}"))

# Where the cords to the trees are tied (runtime: village/shrineStrings.ts).
for name, p in (("ridge", (0.12, -0.95, 3.2)), ("brow_left", (-0.55, -0.98, 2.62)), ("brow_right", (0.5, -1.06, 2.62)), ("shoulder_left", (-0.88, -0.96, 2.28)), ("shoulder_right", (1.06, -0.1, 2.1)),
                ("eave_left", (-1.0, -0.96, 1.98)), ("eave_right", (1.02, -0.96, 2.02)), ("back_left", (-1.0, 0.24, 2.3)), ("back_right", (0.95, 0.0, 2.36))):
    e = bpy.data.objects.new(f"old_shrine_tie_{name}", None)
    e.location = ALL.find_nearest(Vector(p))[0]
    coll.objects.link(e)
    made.append(e)

total = 0
for o in made:
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        total += len(o.data.loop_triangles)
        print(o.name, len(o.data.loop_triangles))
print("in all", total)

if LOOK:
    for o in made:
        if o.type == "MESH" and ("strip_" in o.name or o.name.endswith(("_ends", "_cut", "_held"))):
            o.hide_render = True
    bpy.context.view_layer.update()
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    scene.render.resolution_x, scene.render.resolution_y = 900, 900
    scene.world.use_nodes = True
    back = scene.world.node_tree.nodes["Background"]
    back.inputs[0].default_value, back.inputs[1].default_value = (0.5, 0.6, 1, 1), 0.02
    scene.view_settings.view_transform = "AgX"
    for x, y, z, power in ((0.7, -2.4, 1.2, 60), (-0.7, -1.5, 0.75, 22), (0.2, -1.6, 2.6, 18)):
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
        lamp.data.energy, lamp.data.shadow_soft_size, lamp.data.color = power, 0.04, (1, 0.66, 0.38)
        lamp.location = (x, y, z)
        coll.objects.link(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    coll.objects.link(cam)
    scene.camera = cam
    for name, eye, at, lens in (("front", (0.3, -3.9, 1.6), (0, 0, 1.62), 36), ("near", (0.12, -2.0, 1.6), (0, -0.6, 1.5), 40)):
        cam.location, cam.data.lens = eye, lens
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(LOOK, f"os_bound_{name}.png")
        bpy.ops.render.render(write_still=True)
    for o in made:
        o.hide_render = False

alone(*made)
path = os.path.join(PARTS, "bindings.glb")
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="AUTO", export_vertex_color="NONE")
print("wrote", path, os.path.getsize(path))
