"""Who casts the shadows in the road's empty shops (Episode 1): Chanthou, as a lamp would see her.

    blender -b --factory-startup --python-exit-code 1 -P tools/characters/build-shop-shadow.py
    npm run assets -- ep1/shop_shadow

The player never sees this model, only the shadow it throws (src/episodes/ep1/village/ShadowPlay.ts
draws it black from where the lamp stands and throws that on the wall), so it has no materials
worth naming, and everything goes into its outline. Her own model cannot do it: its sleeves are
fused to the dress (build-white-ghost.py), and a woman cutting her hair must lift her arms.

A real woman's body (MakeHuman, CC0: art-source/library/makehuman-sora) with her face and fingers,
in a loose nightdress, with her waist-long hair laid strand by strand over her head, shoulders and
back (`grow_hair`). Bone names are MakeHuman's, as MocapFigure expects.

Clips (30 fps; the root is the floor under her hips, she faces +Z in the game):
- cut (6 s, looped): in the barber's chair, a lock held out before her face, three snips.
- heed (6 s): the hands sink to the chair's arms; nothing; then her head comes round, over her
  shoulder, further than a neck goes.
- sew (2.4 s, looped): bent over a treadle machine, feeding the cloth.
- lift (6 s): the hands stop; the head lifts, turns to the blind and tips to one side.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'art-source/library/makehuman-sora'
OUT = ROOT / 'art-export/ep1/shop_shadow.glb'
BLEND = ROOT / 'art-source/characters/shop-shadow/shop_shadow.blend'
FPS = 30
RNG = random.Random(13)
STEP = 0.028  # metres between the points of a strand

KEEP = {'root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03',
        'head', *(f'{b}.{s}' for s in 'LR' for b in (
            'clavicle', 'upperarm01', 'lowerarm01', 'wrist', 'upperleg01', 'lowerleg01', 'foot',
            *(f'finger{f}-{j}' for f in range(1, 6) for j in range(1, 4))))}


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * t * (t * (t * 6 - 15) + 10)


def mix(a, b, t):
    return a + (b - a) * t


# ---------------------------------------------------------------- the body

def conv(v):
    """MakeHuman decimetres, Y up, facing +Z -> Blender metres, Z up, facing -Y."""
    return Vector((v[0], -v[2], v[1])) * 0.1


def read_body():
    verts, groups, group = [], {}, ''
    for line in (SRC / 'base.obj').read_text().splitlines():
        a = line.split()
        if not a:
            continue
        if a[0] == 'v':
            verts.append(Vector(map(float, a[1:4])))
        elif a[0] == 'g':
            group = a[1]
        elif a[0] == 'f':
            groups.setdefault(group, []).append([int(x.split('/')[0]) - 1 for x in a[1:]])
    for name in ('asian-female-young.target',
                 'universal-female-young-averagemuscle-averageweight.target'):
        for line in (SRC / name).read_text().splitlines():
            if line and not line.startswith('#'):
                a = line.split()
                verts[int(a[0])] += Vector(map(float, a[1:4]))
    skel = json.loads((SRC / 'default.mhskel').read_text())
    at = {n: sum((verts[i] for i in skel['joints'][n]), Vector()) / len(skel['joints'][n])
          for n in skel['joints']}
    sole = min(verts[i].y for f in groups['body'] for i in f)
    lift = Vector((0, -sole, 0))
    verts = [conv(v + lift) for v in verts]
    bones = {n: (conv(at[b['head']] + lift), conv(at[b['tail']] + lift), b['parent'])
             for n, b in skel['bones'].items()}

    def kept(n):
        while n and n not in KEEP:
            n = skel['bones'][n]['parent']
        return n or 'root'

    weights = {}
    for n, pairs in json.loads((SRC / 'default_weights.mhw').read_text())['weights'].items():
        for i, w in pairs:
            d = weights.setdefault(i, {})
            d[kept(n)] = d.get(kept(n), 0) + w
    order = [n for n in skel['bones'] if n in KEEP]
    parents = {n: (kept(bones[n][2]) if bones[n][2] else None) for n in order}
    heads = {n: bones[n][0] for n in order}
    done = []
    while len(done) < len(order):  # parents before children
        done += [n for n in order if n not in done and (not parents[n] or parents[n] in done)]
    return verts, groups, weights, done, parents, heads


def add_mesh(name, points, faces, weights, rig):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    groups = {}
    for i, w in enumerate(weights):
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        total = sum(v for _, v in top) or 1
        for bone, v in top:
            g = groups.get(bone) or groups.setdefault(bone, obj.vertex_groups.new(name=bone))
            g.add([i], v / total, 'REPLACE')
    mod = obj.modifiers.new('rig', 'ARMATURE')
    mod.object = rig
    obj.parent = rig
    return obj


def part(verts, faces, weights, push=None):
    used = sorted({i for f in faces for i in f})
    to = {v: i for i, v in enumerate(used)}
    pts = [verts[i].copy() for i in used]
    if push:
        normals = {i: Vector() for i in used}
        for f in faces:
            n = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]])
            for i in f:
                normals[i] += n
        pts = [p + normals[i].normalized() * push(i, p) for i, p in zip(used, pts)]
    return pts, [[to[i] for i in f] for f in faces], [weights.get(i, {'root': 1}) for i in used]


# ---------------------------------------------------------------- her hair

def tube(points, radii, sides=3):
    pts, faces = [], []
    for k, p in enumerate(points):
        d = (points[min(k + 1, len(points) - 1)] - points[max(k - 1, 0)]).normalized()
        u = d.cross(Vector((0.3, 1, 0.2))).normalized()
        v = d.cross(u)
        for s in range(sides):
            a = 2 * math.pi * s / sides
            pts.append(p + (u * math.cos(a) + v * math.sin(a)) * radii[k])
    for k in range(len(points) - 1):
        for s in range(sides):
            a, b = k * sides + s, k * sides + (s + 1) % sides
            faces += [(a, b, b + sides), (a, b + sides, a + sides)]
    return pts, faces


def grow_hair(verts, body_faces, heads):
    """Waist-long hair parted in the middle: each strand combed off the part, then let fall over
    whatever of her lies under it, with loose ends of every length."""
    tree = BVHTree.FromPolygons(verts, body_faces)
    head = heads['head']
    centre = head + Vector((0, -0.012, 0.085))
    crown = max((v for f in body_faces for v in (verts[i] for i in f)), key=lambda v: v.z).z
    roots = []
    while len(roots) < 1500:
        d = Vector((RNG.gauss(0, 1), RNG.gauss(0, 1), RNG.gauss(0, 1))).normalized()
        hit = tree.ray_cast(centre + d * 0.4, -d)
        if hit[0] is None:
            continue
        p = hit[0]
        front = centre.y - p.y
        # Hairline: above the forehead, round the temples, behind the ears, down to the nape.
        line = crown - 0.052 if front > 0.055 else mix(crown - 0.10, head.z - 0.005,
                                                       min(1, (0.055 - front) / 0.07))
        if p.z > line:
            roots.append((p, hit[1]))
    out_p, out_f, out_w, strands = [], [], [], []
    for p, n in roots:
        side = math.copysign(1, p.x + RNG.gauss(0, 0.008))
        pos = p + n * 0.003
        layer = RNG.uniform(0.003, 0.014)
        length = RNG.uniform(0.62, 0.86) if RNG.random() < 0.8 else RNG.uniform(0.3, 0.62)
        over_front = p.y < centre.y - 0.03 and RNG.random() < 0.02
        step = STEP
        line = [pos.copy()]
        way = (Vector((side * 0.8, 0.5, 0.35)) + n * 0.15).normalized()
        wave = RNG.uniform(0, 6.28)
        for k in range(int(length / step)):
            low = head.z + 0.03 - pos.z  # below the ears it only falls
            fall = 0.28 if low < 0 else 0.6
            # Tucked behind her ears, so that her face has its outline whichever way she turns.
            back = 0.0 if over_front or pos.z < head.z - 0.04 else (1.5 if pos.y < head.y + 0.035 else 0.2)
            gather = (head.y + 0.045 - pos.y) * 5 if not over_front and abs(low) < 0.12 else 0.0
            want = Vector((side * (0.35 if pos.z > head.z + 0.09 else 0.0), back + gather, -1))
            way = (way * (1 - fall) + want.normalized() * fall).normalized()
            pos = pos + way * step + Vector((math.sin(wave + k * 0.7), math.cos(wave + k * 0.5), 0)) * 0.0012
            near = tree.find_nearest(pos)
            if near[0] is not None:
                off = pos - near[0]
                if off.dot(near[1]) < layer:
                    pos = near[0] + near[1] * layer
            line.append(pos.copy())
        thick = RNG.uniform(0.0011, 0.0024)
        radii = [thick * (1 if k < len(line) * 0.6 else 1 - 0.85 * (k / len(line) - 0.6) / 0.4)
                 for k in range(len(line))]
        pts, faces = tube(line, radii)
        base = len(out_p)
        out_p += pts
        out_f += [tuple(i + base for i in f) for f in faces]
        strands.append(line)
    guides = Guides(strands, head)
    for line in strands:
        out_w += [w for w in guides.weigh(line) for _ in range(3)]
    return out_p, out_f, out_w, guides


class Guides:
    """Her hair in motion: a few dozen ropes swung, dropped and dragged over her shoulders, and
    every strand keeping to the rope that grows nearest to it. Baked, so the game only plays it."""

    def __init__(self, strands, head):
        long = [s for s in strands if len(s) * STEP > 0.66]
        picked = [max(long, key=lambda s: s[0].z)]
        while len(picked) < 34:
            picked.append(max(long, key=lambda s: min((s[0] - q[0]).length + 0.6 * (s[6] - q[6]).length
                                                      for q in picked)))
        self.nodes = [round(d / STEP) for d in (0.0, 0.085, 0.17, 0.25, 0.34, 0.44, 0.55, 0.65)]
        self.ropes = picked
        self.rest = np.array([[tuple(s[min(k, len(s) - 1)]) for k in self.nodes] for s in picked])
        # What lies on her scalp goes with it; only what hangs is free.
        self.free = self.rest[:, :, 2] < head.z - 0.012
        self.free[:, :2] = False
        self.free = np.maximum.accumulate(self.free, axis=1)
        self.names = {(g, k): f'hair{g:02d}_{k}' for g, k in zip(*np.nonzero(self.free))}
        self.links = np.linalg.norm(np.diff(self.rest, axis=1), axis=2)
        self.X = self.V = None

    def weigh(self, line):
        g = min(range(len(self.ropes)), key=lambda i: (self.ropes[i][0] - line[0]).length
                + 0.6 * (self.ropes[i][6] - line[6]).length)
        out = []
        for i in range(len(line)):
            k = max(j for j, n in enumerate(self.nodes) if n <= i)
            if k == len(self.nodes) - 1:
                out.append({self.names[g, k]: 1})
                continue
            t = (i - self.nodes[k]) / (self.nodes[k + 1] - self.nodes[k])
            w = {}
            # A cubic spline through the rope, so it bends in curves and not at its nodes.
            for j, v in ((k - 1, (1 - t) ** 3 / 6), (k, (3 * t ** 3 - 6 * t * t + 4) / 6),
                         (k + 1, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6), (k + 2, t ** 3 / 6)):
                j = max(0, min(len(self.nodes) - 1, j))
                n = self.names.get((g, j), 'head')
                w[n] = w.get(n, 0) + v
            out.append(w)
        return out

    def step(self, p, dt, settle=False):
        """Moves the ropes on to the pose `p` holds now."""
        head = np.array(p.D['head'].to_matrix())
        pinned = (self.rest - np.array(p.heads['head'])) @ head.T + np.array(p.P['head'])
        if self.X is None:
            self.X, self.V = pinned.copy(), np.zeros_like(pinned)
        before = getattr(self, 'pinned', pinned)
        shapes, old = p.solids(), getattr(self, 'shapes', None) or p.solids()
        n = 5
        free = self.free[..., None]
        for sub in range(1, n + 1):
            h, u = dt / n, sub / n
            self.V = self.V * math.exp(-(9 if settle else 3.2) * h) + np.array([0, 0, -9.8]) * h
            new = np.where(free, self.X + self.V * h, before + (pinned - before) * u)
            for _ in range(7):
                for k in range(new.shape[1] - 1):
                    d = new[:, k + 1] - new[:, k]
                    length = np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
                    fix = d * (1 - self.links[:, k:k + 1] / length)
                    a, b = self.free[:, k:k + 1], self.free[:, k + 1:k + 2]
                    share = np.where(a, 0.3, 0.0)
                    new[:, k] += fix * share * b
                    new[:, k + 1] -= fix * (1 - share) * b
                for (a0, b0, r), (a1, b1, _) in zip(old, shapes):
                    a, b = a0 + (a1 - a0) * u, b0 + (b1 - b0) * u
                    ab = b - a
                    t = np.clip(((new - a) @ ab) / max(ab @ ab, 1e-9), 0, 1)[..., None]
                    off = new - (a + t * ab)
                    away = np.linalg.norm(off, axis=2, keepdims=True) + 1e-9
                    new = np.where(free & (away < r), new + off / away * (r - away), new)
            v = (new - self.X) / h
            speed = np.linalg.norm(v, axis=2, keepdims=True) + 1e-9
            self.V, self.X = v * np.minimum(1, 4 / speed), new
        self.pinned, self.shapes = pinned, shapes


# ---------------------------------------------------------------- what she holds

def ribbon_prism(outline, thick):
    """A flat shape in the YZ plane (the lamp sees it square on), `thick` across."""
    n = len(outline)
    pts = [Vector((-thick / 2, y, z)) for y, z in outline] + [Vector((thick / 2, y, z)) for y, z in outline]
    return pts, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + \
        [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]


def ring(cy, cz, ry, rz, r, n=20):
    pts = [Vector((0, cy + math.cos(2 * math.pi * k / n) * ry, cz + math.sin(2 * math.pi * k / n) * rz))
           for k in range(n + 1)]
    return tube(pts, [r] * (n + 1), 5)


def joined(*parts):
    pts, faces = [], []
    for p, f in parts:
        faces += [tuple(i + len(pts) for i in q) for q in f]
        pts += p
    return pts, faces


def scissor_half(sign):
    """One half of a barber's scissors, its pivot at the origin, the point up +Z."""
    s = sign
    blade = ribbon_prism([(s * -0.006, -0.012), (s * 0.007, -0.012), (s * 0.0075, 0.02), (s * 0.001, 0.1),
                          (s * -0.0012, 0.1), (s * -0.002, 0.03)], 0.002)
    shank = ribbon_prism([(s * 0.006, 0.0), (s * -0.005, 0.0), (s * -0.012, -0.045), (s * -0.005, -0.047)],
                         0.004)
    return joined(blade, shank, ring(s * -0.019, -0.066, 0.013, 0.02, 0.0028))


def machine(table, at_y):
    """The treadle machine, as it stands end-on to the lamp: the table, the iron head, the needle."""
    def box(y0, y1, z0, z1, t=0.1):
        return ribbon_prism([(y0, z0), (y1, z0), (y1, z1), (y0, z1)], t)
    y = at_y
    head = ribbon_prism([(y + 0.05, table), (y + 0.05, table + 0.02), (y + 0.036, table + 0.05),
                         (y + 0.034, table + 0.2), (y + 0.05, table + 0.235), (y + 0.035, table + 0.275),
                         (y - 0.035, table + 0.275), (y - 0.05, table + 0.235), (y - 0.034, table + 0.2),
                         (y - 0.036, table + 0.05), (y - 0.08, table + 0.02), (y - 0.08, table)], 0.06)
    spool = joined(box(y - 0.004, y + 0.004, table + 0.27, table + 0.335, 0.01),
                   box(y - 0.016, y + 0.016, table + 0.283, table + 0.322, 0.03))
    return joined(box(y - 0.23, y + 0.21, table - 0.028, table, 0.44),
                  box(y - 0.2, y - 0.16, table - 0.16, table - 0.028, 0.3), head, spool)


def wheel(r=0.074):
    """The handwheel, on its own axle at the origin, with spokes to be seen turning."""
    parts = [ring(0, 0, r, r, 0.008, 28), ring(0, 0, 0.016, 0.016, 0.008, 10)]
    for k in range(3):
        a = 2 * math.pi * k / 3
        parts.append(tube([Vector(), Vector((0, math.cos(a) * r, math.sin(a) * r))], [0.006, 0.005], 5))
    return joined(*parts)


def tuft(n=34):
    parts = []
    for _ in range(n):
        y, z = RNG.gauss(0, 0.006), RNG.uniform(-0.02, 0.02)
        bend = RNG.gauss(0, 0.012)
        pts = [Vector((RNG.gauss(0, 0.003), y + bend * (t - 0.5) ** 2 * 4, z + (t - 0.5) * 0.12))
               for t in (0, 0.25, 0.5, 0.75, 1)]
        parts.append(tube(pts, [0.0006, 0.0011, 0.0012, 0.001, 0.0004]))
    return joined(*parts)


# ---------------------------------------------------------------- posing

class Poser:
    """Forward and two-bone inverse kinematics, as turns from the rest pose in the rig's own axes."""

    def __init__(self, order, parents, heads, rig):
        self.order, self.parents, self.heads, self.rig = order, parents, heads, rig
        self.rest = {b.name: b.matrix_local.to_quaternion() for b in rig.data.bones}
        self.hands = {}
        for s in 'LR':
            f = (heads[f'finger3-1.{s}'] - heads[f'wrist.{s}']).normalized()
            across = (heads[f'finger2-1.{s}'] - heads[f'finger5-1.{s}']).normalized()
            n = f.cross(across).normalized()
            if n.z > 0:
                n = -n
            self.hands[s] = (f, n)
        self.reset()

    def reset(self):
        self.turn = {}    # extra turn of a bone, in rest axes
        self.world = {}   # or the whole turn, given outright
        self.hip = Vector()

    def solve(self):
        self.D, self.P = {}, {}
        for n in self.order:
            p = self.parents[n]
            if p is None:
                self.D[n] = self.turn.get(n, Quaternion())
                self.P[n] = self.heads[n] + self.hip
                continue
            self.P[n] = self.P[p] + self.D[p] @ (self.heads[n] - self.heads[p])
            self.D[n] = self.world.get(n) or self.D[p] @ self.turn.get(n, Quaternion())

    def limb(self, a, b, c, target, pole):
        """Bends bones a->b->c so that c reaches `target`, the joint b towards `pole`."""
        self.solve()
        s = self.P[a]
        la, lb = (self.heads[b] - self.heads[a]).length, (self.heads[c] - self.heads[b]).length
        to = target - s
        d = min(max(to.length, abs(la - lb) + 1e-3), la + lb - 1e-3)
        u = to.normalized()
        side = (pole - u * pole.dot(u)).normalized()
        x = (la * la - lb * lb + d * d) / (2 * d)
        elbow = s + u * x + side * math.sqrt(max(0, la * la - x * x))
        base = self.D[self.parents[a]]
        da = base @ (self.heads[b] - self.heads[a])
        self.world[a] = da.rotation_difference(elbow - s) @ base
        db = self.world[a] @ (self.heads[c] - self.heads[b])
        self.world[b] = db.rotation_difference(s + u * d - elbow) @ self.world[a]

    def hand(self, s, fingers, palm, curl, thumb=0.3):
        f, n = self.hands[s]
        goal = fingers.normalized()
        g = (palm - goal * palm.dot(goal)).normalized()
        rest = Matrix((f, n, f.cross(n))).transposed()
        want = Matrix((goal, g, goal.cross(g))).transposed()
        whole = (want @ rest.inverted()).to_quaternion()
        low = self.world[f'lowerarm01.{s}']
        along = (self.heads[f'wrist.{s}'] - self.heads[f'lowerarm01.{s}']).normalized()
        delta = low.inverted() @ whole
        # The forearm takes half of the twist, so the wrist is not wrung.
        half = 2 * math.atan2(Vector((delta.x, delta.y, delta.z)).dot(along), delta.w)
        half = (half + math.pi) % (2 * math.pi) - math.pi
        self.world[f'lowerarm01.{s}'] = low @ Quaternion(along, half * 0.5)
        self.world[f'wrist.{s}'] = whole
        axis = f.cross(n)
        for k in range(2, 6):
            c = curl[k - 2] if isinstance(curl, (list, tuple)) else curl
            for j, share in ((1, 0.8), (2, 1.1), (3, 0.7)):
                self.turn[f'finger{k}-{j}.{s}'] = Quaternion(axis, c * share)
        across = (self.heads[f'finger2-1.{s}'] - self.heads[f'finger5-1.{s}']).normalized()
        for j in (1, 2, 3):
            self.turn[f'finger1-{j}.{s}'] = Quaternion((axis - across * 0.4 + n * 0.0).normalized(), thumb * 0.6)

    def solids(self):
        """What her hair cannot fall through: capsules (from, to, radius)."""
        P, D = self.P, self.D

        def at(n, x, y, z):
            return np.array(P[n] + D[n] @ Vector((x, y, z)))
        out = [(at('head', 0, -0.002, 0.085), at('head', 0, -0.03, 0.06), 0.104),
               (at('neck01', 0, 0, 0), at('head', 0, 0, 0), 0.066),
               # Her face is kept clear, or its outline is lost.
               (at('head', 0, -0.1, 0.1), at('head', 0, -0.085, -0.02), 0.088)]
        for a, b, w, y, r in (('spine04', 'spine02', 0.055, -0.005, 0.105), ('spine02', 'spine01', 0.07, 0.0, 0.1),
                              ('root', 'spine04', 0.06, -0.005, 0.125)):
            for x in (-w, w):
                out.append((at(a, x, y, 0), at(b, x, y, 0), r))
        for s in 'LR':
            for a, b, r in (('clavicle', 'upperarm01', 0.062), ('upperarm01', 'lowerarm01', 0.06),
                            ('lowerarm01', 'wrist', 0.04), ('upperleg01', 'lowerleg01', 0.085)):
                out.append((at(f'{a}.{s}', 0, 0, 0), at(f'{b}.{s}', 0, 0, 0), r))
        return out

    def key(self, frame, first):
        self.solve()
        bones = self.rig.pose.bones
        for n in self.order:
            p = self.parents[n]
            local = (self.D[p].inverted() @ self.D[n]) if p else self.D[n]
            r = self.rest[n]
            q = r.inverted() @ local @ r
            b = bones[n]
            if not first:
                q.make_compatible(b.rotation_quaternion)
            b.rotation_quaternion = q
            b.keyframe_insert('rotation_quaternion', frame=frame)
        root = bones['root']
        root.location = self.rest['root'].inverted() @ self.hip
        root.keyframe_insert('location', frame=frame)


def put(rig, name, frame, at, turn=None, size=1.0):
    """Keys a bone that stands free of her: at `at`, turned by `turn` from how it was modelled."""
    b = rig.pose.bones[name]
    r = rig.data.bones[name].matrix_local.to_quaternion()
    b.location = r.inverted() @ (at - rig.data.bones[name].head_local)
    q = r.inverted() @ (turn or Quaternion()) @ r
    q.make_compatible(b.rotation_quaternion)
    b.rotation_quaternion = q
    b.scale = (size,) * 3
    for path in ('location', 'rotation_quaternion', 'scale'):
        b.keyframe_insert(path, frame=frame)


def key_hair(rig, guides, track):
    """Keys every rope's nodes at once (far too many for `keyframe_insert`)."""
    act = rig.animation_data.action
    slot = rig.animation_data.action_slot
    bag = act.layers[0].strips[0].channelbag(slot)
    frames = np.arange(len(track), dtype=np.float32)
    for (g, k), name in guides.names.items():
        turn = np.array(rig.data.bones[name].matrix_local.to_3x3())  # rest axes
        moved = (np.array([t[g, k] for t in track]) - guides.rest[g, k]) @ turn
        for axis in range(3):
            curve = bag.fcurves.new(f'pose.bones["{name}"].location', index=axis)
            curve.keyframe_points.add(len(track))
            curve.keyframe_points.foreach_set('co', np.stack([frames, moved[:, axis]], 1).ravel())
            curve.update()


X = Vector((1, 0, 0))
GONE = Vector((0, 0, -3))
LOOSE = ('scissor_a', 'scissor_b', 'tuft', 'machine', 'wheel', 'needle')

# The barber's chair: hips on the cushion, feet on the rest, arms on its arms.
SEAT = Vector((0, 0.075, 0.715))
SNIPS = (1.3, 2.9, 4.5)
CUT = 6.0
# The tailor's stool and the machine's table.
STOOL = Vector((0, 0.06, 0.56))
TABLE = 0.768
NEEDLE_Y = -0.36
SEW = 2.4


def seated(p, hip, knee, foot, lean, bow):
    p.reset()
    p.hip = hip - p.heads['root']
    for n in ('spine05', 'spine04', 'spine03', 'spine02', 'spine01'):
        p.turn[n] = Quaternion(X, lean / 5)
    for n, k in (('neck01', 0.25), ('neck02', 0.25), ('neck03', 0.25), ('head', 0.25)):
        p.turn[n] = Quaternion(X, bow * k)
    for s, x in (('L', 1), ('R', -1)):
        p.limb(f'upperleg01.{s}', f'lowerleg01.{s}', f'foot.{s}',
               Vector((x * foot.x, foot.y, foot.z)), Vector((x * knee.x, knee.y, knee.z)))
        p.world[f'foot.{s}'] = Quaternion(X, 0.12)


def head_round(p, yaw, tip=0.0, up=0.0):
    """Her head comes round by `yaw`, the neck going with it joint by joint."""
    for n, k in (('spine02', 0.04), ('spine01', 0.08), ('neck01', 0.2), ('neck02', 0.22), ('neck03', 0.22),
                 ('head', 0.24)):
        own = p.turn.get(n, Quaternion())
        p.turn[n] = Quaternion((0, 0, 1), yaw * k) @ own
    if tip:
        # Tipped to one side as the lamp sees it: about the line from the lamp.
        for n, k, done in (('neck02', 0.3, 0.32), ('neck03', 0.3, 0.54), ('head', 0.4, 0.76)):
            p.turn[n] = Quaternion(Quaternion((0, 0, 1), -yaw * done) @ X, tip * k) @ p.turn[n]


def barber_pose(p, rig, frame, t, rest, turn, first):
    """`t` seconds into cutting her hair; `rest` 0-1 the hands down; `turn` radians her head is round."""
    breath = math.sin(t * 2 * math.pi / 3) * 0.006
    work = 1 - rest
    seated(p, SEAT, Vector((0.16, -1, 0.5)), Vector((0.085, -0.43, 0.33)),
           mix(-0.06, 0.05, work) + breath, mix(0.0, 0.16, work))
    head_round(p, turn)
    phase = t % CUT
    # She draws the lock out, snips three times, each nearer her face, and takes hold of the next.
    cut = sum(smooth(s + 0.35, s + 1.1, phase) for s in SNIPS[:-1]) / 2
    cut -= smooth(SNIPS[-1] + 0.45, CUT - 0.1, phase)
    pull = math.sin(phase * 2 * math.pi / CUT) * 0.012
    near = mix(0.0, 0.055, cut)
    left = Vector((0.06, -0.36 + near * 0.5 - pull, 1.10 + pull * 0.6))
    pivot = Vector((-0.005, -0.262 + near, 1.14 + near * 0.35 + 0.006 * math.sin(phase * 2.1)))
    open_ = 0.30 + 0.03 * math.sin(phase * 5)
    for s in SNIPS:
        open_ *= 1 - 0.93 * (smooth(s - 0.13, s, phase) - smooth(s + 0.16, s + 0.6, phase))
    blade = Vector((0, 0.16, 1)).normalized()
    arm = Vector((0.262, -0.115, 0.825))
    lw = left.lerp(arm, rest) + Vector((0, 0, 0.05)) * math.sin(math.pi * rest)
    grip = pivot - blade * 0.085
    rw = (grip + Vector((-0.045, 0.045, -0.065))).lerp(Vector((-arm.x, arm.y, arm.z)), rest)
    for s, at, x in (('L', lw, 1), ('R', rw, -1)):
        p.turn[f'clavicle.{s}'] = Quaternion((0, 1, 0), -x * 0.08 * work)
        p.limb(f'upperarm01.{s}', f'lowerarm01.{s}', f'wrist.{s}', at,
               Vector((x * mix(0.7, 0.9, work), mix(0.8, 0.35, work), -1)))
    down = Vector((0, -1, -0.06))
    p.hand('L', Vector((-0.25, -0.35, 0.9)).lerp(down, rest), Vector((-0.4, 0.8, 0.1)).lerp(Vector((0, 0, -1)), rest),
           mix(0.16, 0.95, work), mix(0.1, 0.6, work))
    p.hand('R', Vector((0.35, -0.5, 0.75)).lerp(down, rest), Vector((0.8, -0.2, -0.2)).lerp(Vector((0, 0, -1)), rest),
           [mix(0.16, 0.5 + open_ * 0.3, work), mix(0.16, 0.7 + open_ * 0.5, work), mix(0.14, 0.9, work),
            mix(0.14, 0.9, work)], mix(0.1, 0.45, work))
    p.key(frame, first)
    # The scissors go down with her hand, hanging from two fingers.
    down_at = p.P['wrist.R'] + Vector((0, -0.11, -0.02))
    at = pivot.lerp(down_at, rest)
    lie = Quaternion(X, math.atan2(blade.y, blade.z) * -1 * work + 1.9 * rest)
    put(rig, 'scissor_a', frame, at, lie @ Quaternion(X, open_ * mix(1, 0.2, rest)))
    put(rig, 'scissor_b', frame, at, lie @ Quaternion(X, -open_ * mix(1, 0.2, rest)))
    since = next((phase - s for s in reversed(SNIPS) if phase >= s), None)
    if since is not None and since < 0.62 and work > 0.5:
        put(rig, 'tuft', frame, pivot + blade * 0.045 + Vector((0, -0.03 - since * 0.06, 0.005 - 2.6 * since * since)),
            Quaternion(X, 1.2 + since * 2.4))
    else:
        put(rig, 'tuft', frame, GONE, None, 0.01)
    for n in ('machine', 'wheel', 'needle'):
        put(rig, n, frame, GONE, None, 0.01)
    # The lock she holds out: its two ends follow her temple and her hand.
    root = p.P['head'] + p.D['head'] @ Vector((0.055, -0.062, 0.075))
    hold = p.P['wrist.L'] + p.D['wrist.L'] @ (p.heads['finger2-2.L'] - p.heads['wrist.L'])
    put(rig, 'lock_a', frame, root, p.D['head'])
    fall = p.P['head'] + p.D['head'] @ Vector((0.088, -0.05, 0.02)) + Vector((0, 0, -0.24))
    put(rig, 'lock_b', frame, hold.lerp(fall, smooth(0.0, 0.45, rest)))


def sew_pose(p, rig, frame, t, rest, lift, first, spin):
    breath = math.sin(t * 2 * math.pi / SEW) * 0.008
    work = 1 - rest
    rock = math.sin(t * 2 * math.pi / SEW * 3) * work
    seated(p, STOOL, Vector((0.14, -1, 0.7)), Vector((0.08, -0.40, 0.13 + rock * 0.018)),
           mix(0.34, 0.2, lift) + breath + rock * 0.006, mix(0.5, -0.02, lift))
    head_round(p, lift * 1.48, smooth(0.72, 1.0, lift) * 0.42)
    feed = (t / SEW * 2) % 1
    slide = (smooth(0, 0.72, feed) - smooth(0.74, 1, feed)) * 0.05 * work
    for s, x in (('L', 1), ('R', -1)):
        at = Vector((x * 0.1, NEEDLE_Y + 0.115 - slide * (1 if x > 0 else 0.8), TABLE + 0.052 + slide * 0.1))
        p.turn[f'clavicle.{s}'] = Quaternion((0, 1, 0), -x * 0.04)
        p.limb(f'upperarm01.{s}', f'lowerarm01.{s}', f'wrist.{s}', at, Vector((x * 0.75, 0.55, -0.8)))
        p.hand(s, Vector((-x * 0.25, -1, -0.12)), Vector((0, -0.1, -1)), 0.2, 0.15)
    p.key(frame, first)
    put(rig, 'machine', frame, Vector())
    put(rig, 'wheel', frame, Vector((0, NEEDLE_Y, TABLE + 0.2)), Quaternion(X, spin))
    put(rig, 'needle', frame, Vector((0, NEEDLE_Y - 0.052, TABLE + 0.075 + 0.02 * math.sin(spin))))
    for n in ('scissor_a', 'scissor_b', 'tuft'):
        put(rig, n, frame, GONE, None, 0.01)
    root = p.P['head'] + p.D['head'] @ Vector((0.055, -0.062, 0.075))
    put(rig, 'lock_a', frame, root, p.D['head'])
    # It hangs straight down from a bowed head, and lies back against her neck as she lifts it.
    hang = p.P['head'] + p.D['head'] @ Vector((0.05, -0.085, 0.03)) + Vector((0, 0, -0.21))
    put(rig, 'lock_b', frame, hang)


# ---------------------------------------------------------------- building

def build():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    scene = bpy.context.scene
    scene.render.fps = FPS
    verts, groups, weights, order, parents, heads = read_body()

    *hair, guides = grow_hair(verts, groups['body'], heads)
    arm = bpy.data.armatures.new('shop_shadow_rig')
    rig = bpy.data.objects.new('shop_shadow_rig', arm)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for n in order:
        kid = next((heads[k] for k in order if parents[k] == n and (heads[k] - heads[n]).length > 0.01), None)
        b = arm.edit_bones.new(n)
        b.head = heads[n]
        b.tail = kid if kid else heads[n] + Vector((0, 0, 0.03))
        if parents[n]:
            b.parent = arm.edit_bones[parents[n]]
    lock_root = heads['head'] + Vector((0.055, -0.062, 0.075))
    for n in LOOSE + ('lock_a', 'lock_b'):
        b = arm.edit_bones.new(n)
        b.head = lock_root if n == 'lock_a' else lock_root + Vector((0, 0, -0.3)) if n == 'lock_b' else Vector()
        b.tail = b.head + Vector((0, 0, 0.1))
    for (g, k), n in guides.names.items():
        b = arm.edit_bones.new(n)
        b.head = Vector(guides.rest[g, k])
        b.tail = b.head + Vector((0, 0, 0.03))
    bpy.ops.object.mode_set(mode='OBJECT')
    for b in rig.pose.bones:
        b.rotation_mode = 'QUATERNION'

    body = groups['body']
    add_mesh('shadow_body', *part(verts, body, weights), rig)
    # The nightdress: a loose bodice with sleeves to the elbow, standing off her, and a long skirt.
    cloth = {'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'clavicle.L', 'clavicle.R', 'upperarm01.L',
             'upperarm01.R', 'root'}

    def covered(i):
        w = weights.get(i, {})
        return sum(v for b, v in w.items() if b in cloth) > 0.6 and verts[i].z < heads['neck01'].z + 0.005

    def loose(i, p):
        sleeve = sum(v for b, v in weights[i].items() if b.startswith('upperarm'))
        along = min(1, abs(p.x) / 0.31)
        # It hangs from her chest and shoulder blades rather than following her in at the waist.
        bust, hip = heads['spine02'].z, heads['root'].z
        u = (bust + 0.05 - p.z) / (bust + 0.17 - hip)
        hang = smooth(0, 0.3, u) * (1 - smooth(0.75, 1, u))
        folds = 0.004 * math.sin(p.z * 34 + p.x * 46)
        return 0.014 + 0.03 * sleeve * along + 0.034 * hang * (1 - sleeve) + folds

    add_mesh('shadow_bodice', *part(verts, [f for f in body if all(covered(i) for i in f)], weights, loose), rig)
    top, hem = heads['root'].z, min(verts[i].z for f in groups['helper-skirt'] for i in f)

    def flare(i, p):
        low = max(0, min(1, (top - p.z) / (top - hem)))
        return 0.012 + 0.045 * low + 0.012 * low * math.sin(math.atan2(p.y, p.x) * 9)

    add_mesh('shadow_skirt', *part(verts, groups['helper-skirt'], weights, flare), rig)
    add_mesh('shadow_hair', *hair, rig)

    # The lock she cuts, from her temple (lock_a) to her fingers (lock_b).
    pts, faces, wts = [], [], []
    for _ in range(90):
        a = Vector((RNG.gauss(0, 0.007), RNG.gauss(0, 0.012), RNG.gauss(0, 0.012)))
        b = Vector((RNG.gauss(0, 0.004), RNG.gauss(0, 0.006), RNG.gauss(0, 0.004)))
        tail = RNG.uniform(0.02, 0.11)
        n = 9
        line, w = [], []
        for k in range(n + 3):
            t = min(1, k / n)
            extra = max(0, k - n) / 2 * tail
            line.append(lock_root + Vector((0, 0, -0.3 * t - extra)) + a.lerp(b, smooth(0, 0.7, t)) * (1 + extra * 8))
            w.append({'lock_a': 1 - t, 'lock_b': t} if 0 < t < 1 else {'lock_b' if t else 'lock_a': 1})
        q, f = tube(line, [0.0013] * (n + 1) + [0.001, 0.0004])
        faces += [tuple(i + len(pts) for i in g) for g in f]
        pts += q
        wts += [x for x in w for _ in range(3)]
    add_mesh('shadow_lock', pts, faces, wts, rig)

    for name, (q, f) in (('scissor_a', scissor_half(1)), ('scissor_b', scissor_half(-1)), ('tuft', tuft()),
                         ('machine', machine(TABLE, NEEDLE_Y)), ('wheel', wheel()),
                         ('needle', ribbon_prism([(-0.004, -0.07), (0.004, -0.07), (0.005, 0.07), (-0.005, 0.07)], 0.01))):
        add_mesh(f'shadow_{name}', q, f, [{name: 1}] * len(q), rig)

    p = Poser(order, parents, heads, rig)
    rig.animation_data_create()
    clips = {
        'cut': (CUT, lambda fr, t, first: barber_pose(p, rig, fr, t, 0, 0, first)),
        'heed': (6.0, lambda fr, t, first: barber_pose(
            p, rig, fr, 0, smooth(0.1, 1.9, t), -2.85 * smooth(2.7, 5.4, t), first)),
        'sew': (SEW, lambda fr, t, first: sew_pose(p, rig, fr, t, 0, 0, first, t / SEW * 6 * math.pi * 2)),
        'lift': (6.0, lambda fr, t, first: sew_pose(
            p, rig, fr, 0, smooth(0.0, 0.5, t), smooth(1.5, 4.2, t), first,
            2 * math.pi * 2.5 * (1 - math.exp(-t / 1.0)))),
    }
    for name, (seconds, pose) in clips.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        last = int(round(seconds * FPS))
        looped = name in ('cut', 'sew')
        # Her hair comes to a clip already hanging as it would after the one before.
        guides.X = None
        for a in ('pinned', 'shapes'):
            guides.__dict__.pop(a, None)
        pose(0, 0, True)
        for k in range(60):
            guides.step(p, 1 / FPS, settle=True)
        if looped:
            for fr in range(int(2.4 * FPS)):
                pose(0, (seconds - 2.4) + fr / FPS, False)
                guides.step(p, 1 / FPS)
        track = []
        for fr in range(last + 1):
            pose(fr, fr / FPS, fr == 0)
            guides.step(p, 1 / FPS)
            track.append(guides.X.copy())
        if looped:
            for fr in range(last + 1):
                w = smooth(last - 24, last, fr)
                track[fr] = track[fr] + (track[0] - track[last]) * w if fr < last else track[0]
        key_hair(rig, guides, track)
    return rig, clips


def preview(rig, where):
    """The lamp's own view, for the eye to judge: black on white, side on."""
    scene = bpy.context.scene
    cam = bpy.data.objects.new('lamp', bpy.data.cameras.new('lamp'))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'BLENDER_WORKBENCH'
    shading = scene.display.shading
    shading.light, shading.color_type, shading.single_color = 'FLAT', 'SINGLE', (0, 0, 0)
    shading.background_type = 'VIEWPORT'
    shading.background_color = (1, 1, 1)
    scene.view_settings.view_transform = 'Standard'
    scene.render.resolution_x = scene.render.resolution_y = 560
    for name, times, aim, dist in (('cut', (0.8, 1.3, 1.6, 3.2), (0, -0.12, 0.95), 2.0), ('heed', (1.0, 2.4, 4.0, 6.0), (0, -0.12, 0.95), 2.0),
                                   ('sew', (0.2, 0.7), (0, -0.12, 1.05), 1.9), ('lift', (2.6, 6.0), (0, -0.12, 1.05), 1.9)):
        rig.animation_data.action = bpy.data.actions[name]
        if hasattr(rig.animation_data, 'action_slot'):
            rig.animation_data.action_slot = bpy.data.actions[name].slots[0]
        cam.location = Vector(aim) + Vector((dist, 0, 0))  # her left, as the game's lamps stand
        cam.rotation_euler = (math.pi / 2, 0, math.pi / 2)
        for t in times:
            scene.frame_set(int(t * FPS))
            scene.render.filepath = f'{where}/{name}-{t}.png'
            bpy.ops.render.render(write_still=True)


def export(rig):
    # One mesh: one skeleton to work out, one thing for the lamp to draw.
    bpy.ops.object.select_all(action='DESELECT')
    skin = [o for o in bpy.context.scene.objects if o.parent == rig]
    for o in skin:
        o.select_set(True)
    bpy.context.view_layer.objects.active = skin[0]
    bpy.ops.object.join()
    skin[0].name = skin[0].data.name = 'shop_shadow'
    rig.select_set(True)
    rig.animation_data.action = None
    OUT.parent.mkdir(parents=True, exist_ok=True)
    BLEND.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True, export_yup=True,
                              export_apply=False, export_skins=True, export_animations=True,
                              export_animation_mode='ACTIONS', export_force_sampling=True, export_morph=False,
                              export_normals=False, export_texcoords=False, export_materials='NONE',
                              export_extras=False, export_cameras=False, export_lights=False)
    print('SHADOW_EXPORTED', OUT, flush=True)


if __name__ == '__main__':
    rig_, _ = build()
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if 'bald' in args:
        bpy.data.objects['shadow_hair'].hide_render = True
    if args[:1] == ['--preview']:
        preview(rig_, args[1])
    else:
        export(rig_)
