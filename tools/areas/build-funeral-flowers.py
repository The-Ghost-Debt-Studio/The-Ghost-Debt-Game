"""The funeral's flowers, some days old (December 2026).

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-funeral-flowers.py
    node tools/optimize-assets.mjs ep1/funeral_flowers.glb

The user, December 2026: every flower of the funeral more detailed, more real and more
frightening. Nobody has changed them since the wake began: the chrysanthemums of the wreath
have browned from the rim in, lotuses hang from bent stems with their pods showing, the
marigolds along the coffin have shrunk to rags on their thread, and petals lie where they fell.
What a village could cut and fold in 1932: chrysanthemum, marigold, jasmine, temple flower,
lotus, palm frond and banana leaf.

Every object is modelled about its own origin (see each function) and is put in its place by
src/episodes/ep1/village/FuneralProps.ts. Blender metres, the mourners at -Y.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import start  # noqa: E402
from funeral_petals import DOWN, Bunch, Sheet, petal_material  # noqa: E402

OUT = os.path.join(ROOT, "public/assets/ep1/funeral_flowers.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
scene = start()
material = petal_material("M_funeral_flowers", Sheet(2048).images("funeral_flowers"))
built = []


def done(bunch, **how):
    built.append(bunch.build(material, **how))


def sag(points, n):
    """A bent stem through a few points."""
    pts = [Vector(p) for p in points]
    out = []
    for i in range(n + 1):
        t = i / n * (len(pts) - 1)
        k = min(len(pts) - 2, int(t))
        f = t - k
        a, b, c, d = pts[max(0, k - 1)], pts[k], pts[k + 1], pts[min(len(pts) - 1, k + 2)]
        out.append(0.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return out


# ------------------------------------------------------------------ the wreath
def wreath():
    """Round Sok's picture, its middle at the origin: the picture (0.42 by 0.53, its back at
    y -0.1) must stay clear. A straw ring, yellow heads outside, white within."""
    w = Bunch("fu_wreath_flowers", 777)
    rng = w.rng
    R, TALL = 0.345, 1.12

    def on(a, r, y):
        return Vector((math.cos(a) * r, y, math.sin(a) * r * TALL))

    for k in range(2):
        w.tube([on(math.tau * j / 40, R + (k - 0.5) * 0.06, -0.012) for j in range(41)], 0.033, "straw", 8)
    # Palm and leaves bound in behind, dried stiff.
    for j in range(19):
        a = math.tau * (j + rng.uniform(-0.3, 0.3)) / 19
        out = Vector((math.cos(a), 0.0, math.sin(a)))
        w.frond(on(a, 0.36, 0.028), out + Vector((0, 0.12, 0)), rng.uniform(0.2, 0.33), rng.uniform(0.07, 0.1),
                "palm_green" if rng.random() < 0.42 else "palm_dry", 10, droop=rng.uniform(0.4, 1.5))
    for j in range(17):
        a = math.tau * (j + rng.uniform(-0.4, 0.4)) / 17
        out = Vector((math.cos(a), rng.uniform(-0.2, 0.12), math.sin(a)))
        w.leaf(on(a, 0.37, 0.01), out, rng.uniform(0.13, 0.21), rng.uniform(0.042, 0.062),
               ("leaf_spotted", "leaf_dry", "leaf_green")[int(rng.integers(3))], droop=1.1, n=(0, -1, 0.2))

    def age_at(a):
        # Worst low down on the left, where the wet came through the floor.
        return min(1.0, max(0.06, 0.4 + 0.36 * math.cos(a - math.radians(215)) + rng.normal(0, 0.16)))

    heads = []
    for ring, count, r0, colour, size in ((0.438, 31, 0.018, "yellow", 0.062), (0.366, 28, 0.014, "yellow", 0.06), (0.331, 24, 0.007, "white", 0.044), (0.296, 25, 0.01, "white", 0.058)):
        for j in range(count):
            a = math.tau * (j + 0.5 * (ring < 0.4)) / count + rng.normal(0, 0.035)
            age = age_at(a)
            if rng.random() < 0.03 + 0.09 * (age > 0.75):
                continue                                       # fallen: the straw shows
            heads.append((a, ring + rng.normal(0, r0), colour, size * rng.uniform(0.82, 1.14), age))
    lotuses = [(math.radians(d), r) for d, r in ((248, 0.4), (292, 0.385), (200, 0.415), (72, 0.41))]
    for a, r, colour, size, age in heads:
        if any(math.hypot(math.cos(a) * r - math.cos(b) * q, math.sin(a) * r - math.sin(b) * q) < 0.062 for b, q in lotuses):
            continue
        front = -0.074 - (0.018 if r > 0.33 else 0) + rng.normal(0, 0.007)
        n = Vector((0.34 * math.cos(a) * (r > 0.33), -1, 0.3 * math.sin(a) * (r > 0.33) - 0.75 * age * rng.uniform(0.3, 1)))
        w.chrysanthemum(on(a, r, front), n, size, age, colour, (15, 14, 11, 8, 5))
    for a, r in lotuses:
        age = rng.uniform(0.5, 0.85)
        w.lotus(on(a, r, -0.085), (0.4 * math.cos(a), -1, -0.35), rng.uniform(0.076, 0.088), age, rng.uniform(0.45, 0.7))
    # Temple flowers tucked in by the handful.
    for centre, count in ((math.radians(22), 5), (math.radians(128), 6), (math.radians(318), 6)):
        for _ in range(count):
            a, r = centre + rng.normal(0, 0.2), rng.uniform(0.3, 0.44)
            w.plumeria(on(a, r, -0.118 + rng.normal(0, 0.006)), (0.4 * math.cos(a) + rng.normal(0, 0.2), -1, rng.normal(0, 0.25)),
                       rng.uniform(0.036, 0.045), rng.uniform(0.1, 0.9))
    # Heads that have let go, hanging upside down by a bent stem.
    for deg, drop in ((226, 0.15), (262, 0.115), (305, 0.17), (187, 0.12)):
        a = math.radians(deg)
        o = on(a, 0.41, -0.085)
        end = o + Vector((rng.normal(0, 0.02), -0.035, -drop))
        w.tube(sag([o, o + Vector((math.cos(a) * 0.022, -0.04, -0.012)), o.lerp(end, 0.6) + Vector((0, -0.018, 0)), end], 8), 0.0022, "stem", 5, end=0.0016)
        w.chrysanthemum(end, (rng.normal(0, 0.25), -0.35, -1), 0.052, 0.92, "yellow" if deg % 2 else "white", (12, 11, 8, 5))
    # Jasmine strung from the lower edge, most of its buds gone.
    for k in range(6):
        a = math.radians(214 + 22 * k + rng.normal(0, 4))
        o, length = on(a, 0.43, -0.08), rng.uniform(0.09, 0.2)
        pts = [o + Vector((0.006 * math.sin(t * 5 + k), -0.012, -length * t)) for t in np.linspace(0, 1, 9)]
        w.tube(pts, 0.0007, "straw", 3)
        for t in np.arange(0.06, 1, 0.011 / length):
            if rng.random() < 0.72 - 0.35 * t:
                i = min(7, int(t * 8))
                s = rng.uniform(0, math.tau)
                w.shade = rng.uniform(0.7, 1)
                w.bud(pts[i].lerp(pts[i + 1], t * 8 - i), (math.cos(s), math.sin(s), -0.7), rng.uniform(0.011, 0.015))
        w.shade = 1.0
    done(w, reach=0.07)


def bow():
    """The mourning bow of the wreath's stand, its knot at the origin: white cotton, two loops
    gone limp and two long tails, wet through once and frayed at the ends."""
    b = Bunch("fu_wreath_bow_l", 12)
    rng = b.rng

    def band(points, width, cell="ribbon", v=(0, 1), flat=(0, -1, 0)):
        pts = sag(points, 14)
        verts, uvs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = d.cross(Vector(flat))
            side = side.normalized() if side.length > 0.1 else Vector((1, 0, 0))
            for k in range(5):
                u = k / 4
                fold = 0.0035 * math.sin(u * math.tau * 1.3 + i * 0.35)
                verts.append(p + side * width * (u - 0.5) + Vector((0, fold, 0)))
                uvs.append((u, v[0] + (v[1] - v[0]) * i / (len(pts) - 1)))
        b.patch(verts, [(i * 5 + k, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5) for i in range(len(pts) - 1) for k in range(4)], cell, uvs)
        return pts, width

    for s, low in ((-1, 0.0), (1, -0.016)):
        band([(0, -0.006, 0), (s * 0.05, -0.03, 0.026 + low), (s * 0.108, -0.034, 0.004 + low * 1.6), (s * 0.098, -0.012, -0.034 + low * 1.5),
              (s * 0.045, 0.0, -0.016 + low), (0, -0.002, -0.002)], 0.042, "ribbon", (0.02, 0.9))
    for s, length in ((-1, 0.235), (1, 0.295)):
        pts, width = band([(0, -0.004, -0.004), (s * 0.02, -0.02, -length * 0.3), (s * 0.052, -0.012, -length * 0.66), (s * 0.044 + 0.006, -0.02, -length)],
                          0.044, "ribbon_end", (0.02, 0.97))
        for k in range(15):
            p = pts[-1] + Vector((width * (k / 14 - 0.5), 0, 0.002))
            b.tube([p, p + Vector((rng.normal(0, 0.003), rng.normal(0, 0.003), -rng.uniform(0.008, 0.03)))], 0.0005, "straw", 3)
    b.turned((0, -0.012, 0.012), (0, 0, -1), [(0.004, 0), (0.016, 0.004), (0.014, 0.013), (0.0165, 0.021), (0.005, 0.026)], "ribbon", 10)
    done(b, reach=0.04, floor=0.42)


# ------------------------------------------------------------------ the monks' vases
def bouquet(name, seed, turn):
    """What stands in one of the monks' vases, its mouth at the origin. Nothing hangs over the
    front of the table (-Y), where their note lies."""
    f = Bunch(name, seed)
    rng = f.rng

    def stem(head, bend=0.0, radius=0.0024, cell="stem"):
        head = Vector(head)
        foot = Vector((head.x * 0.06, head.y * 0.06, -0.06))
        lip = Vector((head.x * 0.14, head.y * 0.14, 0.01))
        mid = lip.lerp(head, 0.55) + Vector((head.x * 0.1, head.y * 0.1, 0.05 + bend))
        f.tube(sag([foot, lip, mid, head], 9), radius, cell, 5, end=radius * 0.75)
        return (head - mid).normalized()

    # Lotus: two standing, the others bent over at the neck with their heads down.
    for k, (deg, r, z, hang) in enumerate(((95, 0.05, 0.27, 0), (188, 0.15, 0.11, 1), (352, 0.165, 0.085, 1), (58, 0.12, 0.2, 0.5))):
        a = math.radians(deg) + turn
        if hang and math.sin(a) < -0.35:
            a = -a
        head = Vector((math.cos(a) * r, math.sin(a) * r, z))
        n = Vector((math.cos(a) * 0.6, math.sin(a) * 0.6 - 0.25, 0.9 - 1.75 * hang)).normalized()
        stem(head - n * 0.005, 0.11 * hang, 0.0033)
        f.lotus(head, n, rng.uniform(0.068, 0.08), (0.3, 0.7, 0.85, 0.5)[k], (0.34, 0.62, 0.72, 0.5)[k])
    # Pods that outlived their flowers.
    for deg, r, z in ((20, 0.07, 0.31), (150, 0.1, 0.285)):
        a = math.radians(deg) + turn
        head = Vector((math.cos(a) * r, math.sin(a) * r, z))
        d = stem(head, 0.02, 0.0026, "palm_dry")
        s = rng.uniform(0.022, 0.027)
        x, y = f.turned(head, d, [(s * 0.16, 0), (s * 0.5, s * 0.6), (s, s * 1.35), (s * 1.02, s * 1.5)], "pod", 12)
        f.patch([head + d * s * 1.5 + (x * math.cos(math.tau * k / 12) + y * math.sin(math.tau * k / 12)) * s * 1.02 for k in range(12)] + [head + d * s * 1.56],
                [(k, (k + 1) % 12, 12) for k in range(12)], "pod_top",
                [(0.5 + 0.48 * math.cos(math.tau * k / 12), 0.5 + 0.48 * math.sin(math.tau * k / 12)) for k in range(12)] + [(0.5, 0.5)])
    # Chrysanthemums, their faces going down one after another.
    for j in range(17):
        a = j * 2.399963 + turn
        lift = rng.uniform(0.15, 1.45)
        r = 0.165 * math.sin(lift) + 0.02
        z = 0.075 + 0.19 * math.cos(lift)
        age = min(1, max(0.1, rng.normal(0.48, 0.22)))
        head = Vector((math.cos(a) * r, math.sin(a) * r * 0.82, z))
        stem(head, 0.02 + 0.04 * age, 0.0017)
        f.chrysanthemum(head, (math.cos(a) * math.sin(lift), math.sin(a) * math.sin(lift) - 0.35, 0.85 - 1.5 * age), rng.uniform(0.043, 0.055), age,
                        "white" if j % 4 else "yellow", (13, 12, 9, 6, 4))
    for j in range(7):
        a, r = rng.uniform(0, math.tau), rng.uniform(0.05, 0.13)
        head = Vector((math.cos(a) * r, math.sin(a) * r, rng.uniform(0.1, 0.2)))
        stem(head, 0.02, 0.0016)
        f.plumeria(head, (math.cos(a) * 0.7, math.sin(a) * 0.7 - 0.5, rng.uniform(-0.2, 0.8)), rng.uniform(0.028, 0.034), rng.uniform(0.35, 1))
    # Leaves and frond hanging down about the vase's shoulders.
    for j in range(11):
        a = math.tau * (j + rng.uniform(-0.3, 0.3)) / 11
        front = math.sin(a) < -0.45
        f.leaf((math.cos(a) * 0.02, math.sin(a) * 0.02, 0.004), (math.cos(a), math.sin(a), 0.75), rng.uniform(0.1, 0.13) if front else rng.uniform(0.13, 0.19),
               rng.uniform(0.034, 0.054), ("leaf_spotted", "leaf_dry", "leaf_spotted", "leaf_green")[j % 4], droop=2.3)
    for j in range(5):
        a = math.radians((20, 75, 120, 165, 215)[j]) + rng.normal(0, 0.1)
        f.frond((0, 0, 0.0), (math.cos(a) * 0.62, math.sin(a) * 0.62, 1), rng.uniform(0.24, 0.31), 0.075, "palm_dry" if j % 2 else "palm_green", 11,
                n=(-math.cos(a), -math.sin(a), 0.6), droop=1.1)
    done(f, reach=0.06)


# ------------------------------------------------------------------ along the coffin
def garland():
    """Marigold and jasmine strung along the lid's front edge; the origin is the coffin's
    middle on the ground (as build-old-coffin.py). Pinned at four points, one end come down."""
    g = Bunch("coffin_garland_flowers", 5)
    rng = g.rng
    zl, yf = 0.919, -0.376
    pins = (-0.92, -0.31, 0.31, 0.92)

    def threaded(line, gap, size, age, ragged=0.1):
        length = sum((b - a).length for a, b in zip(line, line[1:]))
        g.tube(line, 0.0009, "straw", 3)
        n = int(length / gap)
        for i in range(n + 1):
            t = i / max(1, n) * (len(line) - 1)
            k = min(len(line) - 2, int(t))
            p = line[k].lerp(line[k + 1], t - k)
            d = (line[k + 1] - line[k]).normalized()
            old = min(1, max(0, age(i / max(1, n)) + rng.normal(0, 0.2)))
            if rng.random() < ragged:
                continue                                       # one has dropped: bare thread
            out = Vector((rng.normal(0, 0.25), -1, rng.normal(-0.1 - old * 0.6, 0.3)))
            g.marigold(p + Vector((0, 0.002, -0.003 * old)), out, size * rng.uniform(0.86, 1.14) * (1 - 0.2 * old), old)
            # Jasmine between one head and the next.
            for s in (-1, 1):
                if rng.random() < 0.7:
                    g.shade = rng.uniform(0.7, 1)
                    g.bud(p + d * gap * 0.5 + Vector((0, -0.004, 0)), Vector((rng.normal(0, 0.3), -0.6, s * 0.9 - 0.3)), rng.uniform(0.012, 0.017))
                    g.shade = 1.0

    for k, (a, b) in enumerate(zip(pins, pins[1:])):
        deep = (0.1, 0.118, 0.094)[k]
        line = [Vector((a + (b - a) * t, yf + 0.016 * 4 * t * (1 - t), zl + 0.028 - deep * 4 * t * (1 - t))) for t in np.linspace(0, 1, 15)]
        threaded(line, 0.031, 0.02, lambda t, k=k: (0.26, 0.46, 0.8)[k] + 0.12 * math.sin(t * 9 + k))
    for k, (x, n) in enumerate(zip(pins, (0.1, 0.13, 0.09, 0.3))):
        line = [Vector((x + 0.004 * math.sin(t * 6 + k), yf - 0.004 + 0.03 * t * (n > 0.2), zl + 0.02 - n * t)) for t in np.linspace(0, 1, 8)]
        threaded(line, 0.029, 0.0165, lambda t, k=k: 0.5 + 0.14 * k + 0.2 * t, 0.12 + 0.18 * (n > 0.2))
        end = line[-1]
        for j in range(4):
            g.bud(end + Vector((0, 0, -0.011 * j)), (rng.normal(0, 0.2), -0.3, -1), 0.018)
    done(g, reach=0.035)


# ------------------------------------------------------------------ folded leaf
def leaf_cup(name, seed):
    """A lotus folded from banana leaf to hold a candle (one stands at the origin): pointed
    petals in two rows, pinned with bamboo, the tips gone brown and letting go."""
    c = Bunch(name, seed)
    rng = c.rng
    point = (0.62, 0.95, 1.0, 0.72, 0.06)
    for ring, (count, r, tilt, length, width) in enumerate(((8, 0.036, 0.98, 0.1, 0.05), (7, 0.029, 1.2, 0.104, 0.044))):
        for j in range(count):
            a = math.tau * (j + 0.5 * ring) / count + rng.normal(0, 0.05)
            out = Vector((math.cos(a), math.sin(a), 0))
            gone = ring == 0 and rng.random() < 0.3
            t = tilt - (0.36 if gone else 0) + rng.normal(0, 0.06)
            d = out * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)
            up = Vector((0, 0, 1)) * math.cos(t) - out * math.sin(t)
            c.shade = rng.uniform(0.72, 1.0)
            for layer in range(2):
                # Each petal is a square folded twice: the fold shows as a second, lower edge.
                c.strip(out * (r + 0.0016 * layer) + Vector((0, 0, 0.006 + 0.001 * layer)), d, up, length * (1 - 0.18 * layer) * rng.uniform(0.94, 1.05),
                        width * (1 + 0.1 * layer), "banana_dry" if gone or rng.random() < 0.16 else "banana_leaf", 4, 2, curl=0.5 - 1.3 * gone, cup=0.85,
                        droop=0.25 * gone, twist=rng.normal(0, 0.12), profile=lambda s: point[int(round(s * 4))],
                        u0=rng.uniform(0, 0.3), u1=rng.uniform(0.7, 1.0))
    c.shade = 0.7
    c.turned((0, 0, 0.0), (0, 0, 1), [(0.0, 0.0105), (0.038, 0.0105), (0.051, 0.006), (0.049, 0.0)], "banana_dry", 12)
    for j in range(4):
        a = rng.uniform(0, math.tau)
        o = Vector((math.cos(a) * 0.043, math.sin(a) * 0.043, 0.022))
        c.tube([o, o + Vector((-math.sin(a), math.cos(a), 0.12)) * 0.02], 0.0009, "palm_dry", 4)
    c.shade = 1.0
    done(c, reach=0.05, floor=0.34)


def slathor():
    """The pair of banana-stem offerings that stand either side of the wreath: a cut of
    stem on three bamboo feet, dressed in rows of folded leaf, betel leaves tucked between,
    a candle stump and three burnt sticks on top. The foot of it is the origin."""
    s = Bunch("fu_slathor", 33)
    rng = s.rng
    for k in range(3):
        a = math.tau * k / 3 + 0.4
        s.tube([(math.cos(a) * 0.075, math.sin(a) * 0.075, 0.0), (math.cos(a) * 0.036, math.sin(a) * 0.036, 0.12)], 0.0052, "palm_dry", 6, cap=True)
    s.shade = 0.85
    s.turned((0, 0, 0.07), (0, 0, 1), [(0.0, 0.0), (0.05, 0.0), (0.052, 0.01), (0.05, 0.1), (0.046, 0.21), (0.043, 0.222), (0.0, 0.219)], "banana_leaf", 16, 1)
    s.shade = 1.0
    for row, (z, count, length) in enumerate(((0.078, 14, 0.1), (0.116, 13, 0.096), (0.156, 13, 0.09), (0.197, 12, 0.084), (0.238, 11, 0.074))):
        for j in range(count):
            a = math.tau * (j + 0.5 * (row % 2)) / count + rng.normal(0, 0.04)
            out = Vector((math.cos(a), math.sin(a), 0))
            limp = rng.random() < 0.15
            t = 1.12 + 0.03 * row - 1.0 * limp + rng.normal(0, 0.05)
            d = out * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)
            up = Vector((0, 0, 1)) * math.cos(t) - out * math.sin(t)
            s.shade = rng.uniform(0.74, 1.0)
            cell = "banana_dry" if limp or rng.random() < 0.18 else "banana_leaf"
            # A finger of leaf rolled to a point, its tip flicked over.
            for layer, wide in ((0, 0.03), (1, 0.034), (2, 0.03)):
                s.strip(out * (0.047 + 0.0014 * layer) + Vector((0, 0, z - 0.004 * layer)), d, up, length * (1 - 0.24 * layer), wide, cell, 5, 2,
                        curl=-0.75 + 0.3 * layer - 0.5 * limp, cup=0.8, droop=1.2 * limp, twist=rng.normal(0, 0.12),
                        profile=lambda q: (1.0, 0.94, 0.78, 0.54, 0.28, 0.04)[int(round(q * 5))], u0=0.15 * layer, u1=0.15 * layer + 0.6)
    s.shade = 1.0
    for j in range(8):
        a = math.tau * j / 8 + rng.normal(0, 0.1)
        z = (0.13, 0.172, 0.222)[j % 3]
        s.leaf((math.cos(a) * 0.062, math.sin(a) * 0.062, z), (math.cos(a), math.sin(a), 0.5), 0.062, 0.044, ("leaf_spotted", "leaf_green", "leaf_dry")[j % 3],
               droop=1.6, rows=5)
    for j in range(7):
        a = math.tau * j / 7 + 0.3
        o = Vector((math.cos(a) * 0.068, math.sin(a) * 0.068, (0.17, 0.222)[j % 2]))
        s.chrysanthemum(o, (math.cos(a), math.sin(a), 0.2), 0.026, rng.uniform(0.25, 0.9), "yellow" if j % 2 else "white", (10, 9, 6), 2)
    for j in range(13):
        a = math.tau * j / 13
        s.bud((math.cos(a) * 0.04, math.sin(a) * 0.04, 0.287), (math.cos(a), math.sin(a), 0.55), 0.017)
    done(s, reach=0.05, floor=0.32)


# ------------------------------------------------------------------ fallen
def fallen():
    old = ("white_bruised", "white_brown", "white_dead", "yellow_bruised", "yellow_brown", "yellow_dead", "plumeria_brown", "lotus_brown", "lotus_bruised", "yellow_bruised")
    under = Bunch("fu_petals_wreath", 61)
    under.fallen((0, 0), 0.46, 88, old)
    for x, y, age in ((-0.23, -0.1, 0.95), (0.31, 0.06, 0.8)):
        under.chrysanthemum((x, y, 0.02), (0.2, -0.5, 0.4), 0.045, age, "yellow", (12, 11, 8, 5))
    done(under, reach=0.04, floor=0.4)
    # About the vases' feet; none on the front half of the table.
    table = Bunch("fu_petals_monks", 63)
    for x in (-0.25, 0.25):
        table.fallen((x, 0.07), 0.15, 15, old)
    table.v = [(x, max(y, 0.0), z) for x, y, z in table.v]
    done(table, reach=0.03, floor=0.4)
    # Afloat in the brass water bowl (its water 0.072 m out from the middle).
    afloat = Bunch("fu_petals_bowl", 64)
    afloat.fallen((0.012, 0.008), 0.05, 9, ("white_bruised", "white_brown", "plumeria_brown", "yellow_brown"))
    afloat.plumeria((-0.026, -0.018, 0.004), (0.1, 0.1, 1), 0.032, 0.7)
    done(afloat, reach=0.03, floor=0.5)


wreath()
bow()
bouquet("fu_monks_flowers_0.25", 41, 0.3)
bouquet("fu_monks_flowers_-0.25", 42, 2.0)
garland()
leaf_cup("fu_leaf_cup_0", 71)
leaf_cup("fu_leaf_cup_1", 72)
leaf_cup("fu_leaf_cup_2", 73)
slathor()
fallen()


def look(folder, views):
    scene.render.resolution_x, scene.render.resolution_y = 900, 620
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.1
    scene.view_settings.view_transform = "Standard"
    # What the game will show: the paint times the shade kept in the points.
    nodes, links = material.node_tree.nodes, material.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    paint = bsdf.inputs["Base Color"].links[0].from_socket
    times, shade = nodes.new("ShaderNodeMixRGB"), nodes.new("ShaderNodeAttribute")
    times.blend_type, shade.attribute_name = "MULTIPLY", "shade"
    times.inputs[0].default_value = 1
    links.new(paint, times.inputs[1])
    links.new(shade.outputs[0], times.inputs[2])
    links.new(times.outputs[0], bsdf.inputs["Base Color"])
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
    lamp.data.color, lamp.data.shadow_soft_size = (1, 0.76, 0.48), 0.04
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    for o in (lamp, cam):
        scene.collection.objects.link(o)
    scene.camera = cam
    for name, names, eye, at, power in views:
        for o in built:
            o.hide_render = o.name not in names
        cam.location, lamp.location = eye, Vector(eye) + Vector((-0.35 * power, 0, 0.25 * power))
        cam.data.clip_start, cam.data.lens = 0.01, 40
        lamp.data.energy = 85 * (Vector(eye) - Vector(at)).length ** 2
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"fl_{name}.png")
        bpy.ops.render.render(write_still=True)


if "--look" in ARGS:
    look(ARGS[ARGS.index("--look") + 1], [
        ("wreath", ["fu_wreath_flowers", "fu_wreath_bow_l"], (0.15, -1.9, 0.05), (0, 0, -0.03), 1),
        ("wreath_near", ["fu_wreath_flowers"], (-0.5, -0.55, -0.1), (-0.3, -0.05, -0.22), 0.6),
        ("vase", ["fu_monks_flowers_0.25"], (0.05, -0.72, 0.22), (0, 0, 0.12), 0.6),
        ("garland", ["coffin_garland_flowers"], (0.45, -0.85, 1.1), (0.5, -0.36, 0.86), 0.5),
        ("cups", ["fu_leaf_cup_0"], (0.12, -0.3, 0.24), (0, 0, 0.04), 0.4),
        ("slathor", ["fu_slathor"], (0.2, -0.65, 0.5), (0, 0, 0.16), 0.5),
    ])
for o in bpy.data.objects:
    o.select_set(o in built)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="JPEG", export_image_quality=95,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False)
print("wrote", OUT, os.path.getsize(OUT))
