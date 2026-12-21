"""The face over the old shrine's doors (build-old-shrine.py), carved as solids.

Kala, who is set over the doorways of Khmer temples to eat whatever comes to them: all head, no
lower jaw, so that the doorway is his mouth. Bulging eyes, brows that end in flames, a lip drawn
back from the teeth, and his two hands holding on to the lintel.

Worked as a distance field in a grid (`Carving`): solids are laid into one another with soft
joins, furrows are cut out of them, and the skin of the lot becomes the mesh. Run inside Blender.
"""
import math

import bpy
import numpy as np
import openvdb
from mathutils import Vector, noise


class Carving:
    """A solid in a box from `lo` to `hi` (metres), in cells of `cell`."""

    def __init__(self, lo, hi, cell):
        self.lo, self.cell = np.array(lo, np.float32), cell
        self.n = tuple(int(math.ceil((b - a) / cell)) + 1 for a, b in zip(lo, hi))
        self.d = np.full(self.n, 0.05, np.float32)

    def _box(self, centre, reach):
        a = np.maximum(0, np.floor((np.array(centre) - reach - self.lo) / self.cell).astype(int))
        b = np.minimum(self.n, np.ceil((np.array(centre) + reach - self.lo) / self.cell).astype(int) + 1)
        if (a >= b).any():
            return None, None
        axes = [self.lo[k] + np.arange(a[k], b[k], dtype=np.float32) * self.cell for k in range(3)]
        return tuple(slice(p, q) for p, q in zip(a, b)), np.meshgrid(*axes, indexing="ij", sparse=True)

    def _lay(self, where, d, soft, cut):
        old = self.d[where]
        if cut:
            old, d = -old, d
        if soft:
            h = np.clip(0.5 + 0.5 * (old - d) / soft, 0, 1)
            new = old * (1 - h) + d * h - soft * h * (1 - h)
        else:
            new = np.minimum(old, d)
        self.d[where] = -new if cut else new

    def lump(self, centre, radii, soft=0.02, cut=False, turn=None):
        """An egg; `turn` is its own axes as three rows."""
        radii = np.array(radii, np.float32)
        where, p = self._box(centre, radii.max() + soft * 2 + self.cell * 4)
        if where is None:
            return
        q = [p[k] - centre[k] for k in range(3)]
        if turn is not None:
            q = [sum(q[j] * turn[k][j] for j in range(3)) for k in range(3)]
        k0 = np.sqrt(sum((q[k] / radii[k]) ** 2 for k in range(3)))
        k1 = np.sqrt(sum((q[k] / radii[k] ** 2) ** 2 for k in range(3)))
        self._lay(where, (k0 * (k0 - 1) / np.maximum(k1, 1e-6)).astype(np.float32), soft, cut)

    def rope(self, points, radii, soft=0.008, cut=False, flat=None):
        """A round rod through `points`. `flat` (axis, share): squeezed along one axis."""
        pts = [np.array(p, np.float32) for p in points]
        if np.isscalar(radii):
            radii = [radii] * len(pts)
        for (a, ra), (b, rb) in zip(zip(pts, radii), zip(pts[1:], radii[1:])):
            where, p = self._box((a + b) / 2, np.abs(b - a) / 2 + max(ra, rb) + soft * 2 + self.cell * 4)
            if where is None:
                continue
            ab = b - a
            long = max(1e-9, float(ab @ ab))
            t = np.clip(sum((p[k] - a[k]) * ab[k] for k in range(3)) / long, 0, 1)
            off = [p[k] - (a[k] + ab[k] * t) for k in range(3)]
            if flat:
                off[flat[0]] = off[flat[0]] / flat[1]
            d = np.sqrt(sum(o ** 2 for o in off)) - (ra + (rb - ra) * t)
            self._lay(where, (d * (flat[1] if flat else 1)).astype(np.float32), soft, cut)

    def skin(self, x, z):
        """How far back (y) the surface lies at (x, z), seen from the front."""
        i, j = (int(round((v - self.lo[a]) / self.cell)) for v, a in ((x, 0), (z, 2)))
        if not (0 <= i < self.n[0] and 0 <= j < self.n[2]):
            return None
        hit = np.flatnonzero(self.d[i, :, j] < 0)
        return float(self.lo[1] + hit[0] * self.cell) if len(hit) else None

    def drawn(self, points, r, soft=0.002, cut=True, deep=0.0):
        """A line drawn on the surface itself, through (x, z) points."""
        run = []
        for x, z in points:
            y = self.skin(x, z)
            if y is not None and (not run or abs(y - run[-1][1]) < 0.03):
                run.append((x, y + deep, z))
        if len(run) > 1:
            self.rope(run, r if np.isscalar(r) else r[:len(run)], soft, cut)

    def mesh(self, name, mat, rough=None):
        """The skin, as an object. `rough(p)`: how far (m) each point moves out along its normal."""
        grid = openvdb.FloatGrid(0.05)
        grid.copyFromArray(self.d)
        points, quads = grid.convertToQuads(0.0)
        points = points.astype(np.float32) * self.cell + self.lo
        me = bpy.data.meshes.new(name)
        me.vertices.add(len(points))
        me.vertices.foreach_set("co", points.ravel())
        me.loops.add(len(quads) * 4)
        me.loops.foreach_set("vertex_index", quads[:, ::-1].astype(np.int32).ravel())
        me.polygons.add(len(quads))
        me.polygons.foreach_set("loop_start", np.arange(0, len(quads) * 4, 4, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
        me.update()
        me.validate()
        if rough:
            no = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("normal", no)
            no = no.reshape(-1, 3)
            lift = np.array([rough(p) for p in points], np.float32)
            me.vertices.foreach_set("co", (points + no * lift[:, None]).ravel())
            me.update()
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


def curve(points, n=24):
    """A smooth line through `points`."""
    p = [np.array(q, np.float64) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * p[i] + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t
                              + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    return out + [p[-2]]


def curl(cx, d, cz, r0, r1, a0, turns, n=40):
    """A line winding in on itself: where leaves, brows and lips end in Khmer carving."""
    return [(cx + math.cos(a0 + t * turns * math.tau) * (r0 + (r1 - r0) * t), d, cz + math.sin(a0 + t * turns * math.tau) * (r0 + (r1 - r0) * t))
            for t in np.linspace(0, 1, n)]


def taper(n, r0, r1, power=1.0, swell=0.0):
    return [r0 + (r1 - r0) * t ** power + swell * math.sin(t * math.pi) for t in np.linspace(0, 1, n)]


def eyes_at(wall):
    """Where each eye is and which way it looks: both down, at whoever is on the steps."""
    out = []
    for s in (-1, 1):
        look = Vector((-s * 0.12, -1.0, -0.34)).normalized()
        out.append((Vector((s * 0.168, wall - 0.132, 2.281)), look))
    return out


def kala(wall, cell, wood, shell, bone, dark):
    """The face's parts as objects: (carved wood, eyes, pupils, teeth). `wall` is the y of the boards
    behind it; everything comes forward (-y) from there. Built upright, about x 0."""
    k = Carving((-0.66, wall - 0.36, 1.78), (0.66, wall + 0.02, 2.98), cell)

    def at(x, d, z):
        return (x, wall - d, z)

    def both(points):
        return [[(s * x, wall - d, z) for x, d, z in points] for s in (-1, 1)]

    def line(points, r, soft=0.008, cut=False, n=10, flat=None):
        for side in both(points):
            c = curve(side, n)
            k.rope(c, r(len(c)) if callable(r) else r, soft, cut, flat)

    # ---- the mass of him
    k.lump(at(0, 0.02, 2.27), (0.45, 0.115, 0.25), 0.0)
    k.lump(at(0, 0.05, 2.12), (0.385, 0.105, 0.115), 0.05)
    k.lump(at(0, 0.06, 2.4), (0.3, 0.085, 0.1), 0.05)
    for s in (-1, 1):
        k.lump(at(s * 0.255, 0.105, 2.16), (0.095, 0.062, 0.07), 0.04)
        # Sockets, deep enough that the eyes stand in the dark.
        k.lump(at(s * 0.168, 0.2, 2.288), (0.102, 0.085, 0.078), 0.02, True)
    # ---- brows: drawn down to the nose, then away up into flames
    line([(0.03, 0.172, 2.232), (0.075, 0.2, 2.292), (0.15, 0.212, 2.365), (0.245, 0.196, 2.395), (0.33, 0.158, 2.385), (0.395, 0.12, 2.42), (0.43, 0.095, 2.49), (0.425, 0.085, 2.57)],
         lambda n: taper(n, 0.03, 0.006, 1.6, 0.012), 0.014)
    for j, off in enumerate((0.017, -0.003, -0.022)):
        line([(0.05, 0.225, 2.262 + off * 0.6), (0.1, 0.244, 2.325 + off), (0.17, 0.25, 2.372 + off), (0.25, 0.232, 2.394 + off), (0.33, 0.186, 2.387 + off)], 0.0048, 0.003, True)
    # A second, thinner ridge above them.
    line([(0.05, 0.12, 2.36), (0.12, 0.142, 2.43), (0.22, 0.13, 2.455), (0.31, 0.1, 2.45)], lambda n: taper(n, 0.016, 0.006), 0.01)
    # ---- what a scowl does between the eyes
    for x, z0, z1 in ((0.0, 2.25, 2.4), (0.024, 2.27, 2.375)):
        line([(x, 0.2, z0), (x * 1.5, 0.185, (z0 + z1) / 2), (x * 2.4, 0.15, z1)], 0.0085, 0.006, True)
    # ---- lids: heavy above, sagging below
    line([(0.066, 0.168, 2.246), (0.1, 0.208, 2.296), (0.165, 0.224, 2.33), (0.232, 0.204, 2.332), (0.28, 0.145, 2.285)], lambda n: taper(n, 0.013, 0.012, 1, 0.009), 0.006)
    line([(0.1, 0.222, 2.304), (0.165, 0.239, 2.338), (0.23, 0.218, 2.342)], 0.0035, 0.003, True)
    line([(0.066, 0.16, 2.268), (0.1, 0.182, 2.232), (0.165, 0.19, 2.212), (0.232, 0.172, 2.228), (0.275, 0.135, 2.28)], lambda n: taper(n, 0.011, 0.01, 1, 0.003), 0.006)
    for j in range(2):
        g = 0.021 + j * 0.02
        line([(0.085, 0.16, 2.228 - g * 0.7), (0.165, 0.178, 2.198 - g), (0.25, 0.158, 2.215 - g), (0.31, 0.12, 2.27 - g * 0.5)], 0.0052, 0.005, True)
    # ---- the nose: no bridge to speak of, all nostril
    k.lump(at(0, 0.15, 2.24), (0.034, 0.05, 0.07), 0.025)
    k.lump(at(0, 0.215, 2.165), (0.052, 0.045, 0.04), 0.022)
    for s in (-1, 1):
        k.lump(at(s * 0.064, 0.185, 2.152), (0.04, 0.046, 0.036), 0.014)
        k.lump(at(s * 0.04, 0.226, 2.127), (0.019, 0.04, 0.0145), 0.006, True)
        k.rope([(s * x, wall - d, z) for x, d, z in ((0.075, 0.22, 2.19), (0.104, 0.2, 2.175), (0.116, 0.18, 2.145), (0.104, 0.18, 2.12))], 0.0055, 0.005, True)
    for z in (2.205, 2.222, 2.24):
        k.rope([(x, wall - 0.205 + abs(x) * 0.6, z + abs(x) * 0.55) for x in np.linspace(-0.045, 0.045, 9)], 0.0042, 0.004, True)
    # ---- cheeks: ridges from the nostril round to a curl under the ear
    line([(0.1, 0.18, 2.13), (0.17, 0.188, 2.118), (0.255, 0.17, 2.112), (0.335, 0.132, 2.14), (0.385, 0.105, 2.2), (0.392, 0.09, 2.262)], lambda n: taper(n, 0.012, 0.016, 1, 0.006), 0.01)
    for s in (-1, 1):
        c = [(s * x, y, z) for x, y, z in curl(0.352, wall - 0.112, 2.262, 0.042, 0.008, 0.0, 1.35)]
        k.rope(c, taper(len(c), 0.0155, 0.009), 0.005)
        k.lump(at(s * 0.352, 0.125, 2.262), (0.013, 0.013, 0.013), 0.003)
    line([(0.13, 0.205, 2.142), (0.2, 0.2, 2.134), (0.28, 0.17, 2.14), (0.34, 0.135, 2.175)], 0.005, 0.005, True)
    # ---- the lip, drawn back
    lip = [(0.0, 0.205, 2.058), (0.06, 0.214, 2.066), (0.14, 0.214, 2.058), (0.23, 0.198, 2.04), (0.315, 0.165, 2.036), (0.378, 0.126, 2.066), (0.41, 0.1, 2.12)]
    line(lip, lambda n: taper(n, 0.024, 0.017, 1, 0.005), 0.012)
    line([(x, d + 0.013, z - 0.004) for x, d, z in lip[:-1]], 0.0046, 0.004, True)
    line([(x, d - 0.02, z + 0.034) for x, d, z in lip[:-1]], 0.006, 0.006, True)
    for s in (-1, 1):
        c = [(s * x, y, z) for x, y, z in curl(0.446, wall - 0.095, 2.12, 0.036, 0.007, math.pi, -1.3)]
        k.rope(c, taper(len(c), 0.016, 0.008), 0.004)
        # Whiskers of flame blown back from the corners of it.
        for j, (x, z, a, long) in enumerate(((0.43, 2.2, 0.25, 0.13), (0.45, 2.27, 0.5, 0.135), (0.45, 2.34, 0.75, 0.135), (0.43, 2.41, 1.0, 0.13))):
            pts = [at(s * (x + math.cos(a + 0.5 * t) * long * t), 0.07 - 0.03 * t, z + math.sin(a + 0.9 * t * t) * long * t) for t in np.linspace(0, 1, 14)]
            k.rope(pts, taper(14, 0.026, 0.004, 1.2, 0.006), 0.006, flat=(1, 0.75))
            k.rope([(x1, y1 - 0.021, z1) for x1, y1, z1 in pts[1:11]], taper(10, 0.006, 0.003), 0.003, True)
    # The gum the teeth come out of, and the dark behind them.
    k.rope([at(x, 0.168 - 0.35 * x * x, 2.028 + 0.06 * x * x) for x in np.linspace(-0.35, 0.35, 30)], 0.021, 0.008)
    # ---- the band round his forehead, strung with beads
    def brow_z(x):
        return 2.492 - 0.42 * x * x

    def brow_d(x):
        return 0.13 - 0.55 * x * x
    xs = np.linspace(-0.36, 0.36, 40)
    for off, r in ((0.0, 0.026), (0.03, 0.008), (-0.03, 0.008)):
        k.rope([at(x, brow_d(x) - abs(off) * 0.2, brow_z(x) + off) for x in xs], r, 0.004)
    for x in np.linspace(-0.34, 0.34, 23):
        if abs(x) > 0.045:
            k.lump(at(x, brow_d(x) + 0.024, brow_z(x)), (0.0115, 0.0115, 0.0135), 0.003)
            k.lump(at(x, brow_d(x) + 0.022, brow_z(x)), (0.0034, 0.02, 0.0034), 0.002, True)
    k.lump(at(0, 0.15, brow_z(0)), (0.044, 0.028, 0.044), 0.004)
    for a in np.linspace(0, math.tau, 8, endpoint=False):
        k.lump(at(math.cos(a) * 0.03, 0.172, brow_z(0) + math.sin(a) * 0.03), (0.0125, 0.012, 0.0125), 0.004)
    k.lump(at(0, 0.182, brow_z(0)), (0.014, 0.014, 0.014), 0.002)
    # ---- the crown: leaves of flame, the tall one in the middle
    def flame(x, z, long, wide, lean, d):
        n = 22
        mid = [at(x + lean * long * t * t + 0.1 * long * math.sin(t * math.pi * 1.5) * (1 if lean >= 0 else -1) * (0.0 if lean == 0 else 1), d - 0.05 * t, z + long * t) for t in np.linspace(0, 1, n)]
        shape = [wide * (math.sin(min(1, t * 1.9) * math.pi / 2) ** 0.8) * (1 - t) ** 0.62 * (1.15 - 0.15 * t) + 0.003 for t in np.linspace(0, 1, n)]
        k.rope(mid, shape, 0.003, flat=(1, 0.5))
        # A groove just inside its edge and a smaller leaf standing in the middle of it.
        k.rope([(p[0], p[1] - shape[i] * 0.5, p[2]) for i, p in enumerate(mid)][2:18], [r * 0.62 for r in shape[2:18]], 0.003, True, flat=(1, 0.3))
        k.rope([(p[0], p[1] - shape[i] * 0.36, p[2]) for i, p in enumerate(mid)][2:15], [r * 0.34 for r in shape[2:15]], 0.004)
    for s in (-1, 1):
        for x, long, wide, lean, d in ((0.3, 0.14, 0.034, 0.34, 0.07), (0.23, 0.185, 0.04, 0.26, 0.085), (0.15, 0.235, 0.044, 0.18, 0.1), (0.075, 0.28, 0.044, 0.1, 0.11)):
            flame(s * x, brow_z(x) + 0.028, long, wide, s * lean, d)
    flame(0.0, brow_z(0) + 0.035, 0.4, 0.056, 0.0, 0.135)
    # ---- his hands, over the lintel from either side of his mouth
    claws = []
    for s in (-1, 1):
        k.rope([at(s * 0.6, 0.02, 2.09), at(s * 0.545, 0.07, 2.062), at(s * 0.505, 0.1, 2.035)], [0.03, 0.034, 0.037], 0.012)
        k.lump(at(s * 0.482, 0.115, 2.012), (0.062, 0.036, 0.04), 0.014)
        for j in range(2):
            k.rope([at(s * (0.562 - j * 0.02), 0.065 + j * 0.012 + 0.04 * math.sin(a), 2.07 - j * 0.012 + 0.04 * math.cos(a)) for a in np.linspace(0, math.pi, 12)], 0.0065, 0.003)
        for f, (x, long, fan) in enumerate(((0.424, 0.1, -0.02), (0.458, 0.122, -0.006), (0.494, 0.118, 0.008), (0.528, 0.098, 0.024))):
            pts = curve([at(s * x, 0.12, 2.018), at(s * (x + fan * 0.5), 0.158, 1.99), at(s * (x + fan * 0.8), 0.166, 1.99 - long * 0.45), at(s * (x + fan), 0.142, 1.99 - long * 0.86)], 8)
            k.rope(pts, [0.0165 * (1 + 0.2 * max(0, math.sin(t * 11 - 1.2)) ** 2) * (1 - 0.25 * t) for t in np.linspace(0, 1, len(pts))], 0.006)
            for t in (9, 10, 17, 18):
                p = pts[t]
                k.rope([(p[0] - 0.011, p[1] - 0.011, p[2]), (p[0] + 0.011, p[1] - 0.011, p[2])], 0.0022, 0.002, True)
            tip = pts[-1]
            claws.append([tip, (tip[0], tip[1] + 0.004, tip[2] - 0.02), (tip[0] - s * 0.002, tip[1] + 0.02, tip[2] - 0.045)])
        k.rope(curve([at(s * 0.44, 0.125, 2.03), at(s * 0.405, 0.16, 2.02), at(s * 0.392, 0.17, 1.985)], 8), 0.0155, 0.008)
    # ---- worked over: nothing a temple carver left was ever plain
    spine = [(x, z) for x, _, z in lip]

    def along(points, t):
        c = curve([(x, z, 0) for x, z in points], 12)
        i = min(len(c) - 2, int(t * (len(c) - 1)))
        (x0, z0, _), (x1, z1, _) = c[i], c[i + 1]
        n = math.hypot(x1 - x0, z1 - z0) or 1
        return x0, z0, -(z1 - z0) / n, (x1 - x0) / n
    for s in (-1, 1):
        # The lip wrinkles where it is drawn up.
        for t in np.linspace(0.02, 0.8, 17):
            x, z, nx, nz = along(spine, t)
            w = 0.027 - 0.006 * t
            k.drawn([(s * (x + nx * q + 0.004 * math.sin(q * 90 + t * 40)), z + nz * q) for q in np.linspace(-w, w, 12)], [0.0012 + 0.0024 * math.sin(a * math.pi) for a in np.linspace(0, 1, 12)], 0.002)
        # Two lines down every ridge, so that it is a band and not a roll.
        for ridge, w in (([(0.11, 2.13), (0.17, 2.118), (0.255, 2.112), (0.335, 2.14), (0.385, 2.2), (0.392, 2.25)], 0.0085),):
            for side in (-1, 1):
                k.drawn([(s * (x + nx * w * side), z + nz * w * side) for x, z, nx, nz in (along(ridge, t) for t in np.linspace(0, 1, 50))], 0.0021, 0.0015)
            for t in np.linspace(0.05, 0.95, 19):
                x, z, _, _ = along(ridge, t)
                y = k.skin(s * x, z)
                if y is not None:
                    k.lump((s * x, y, z), (0.0042, 0.0042, 0.0042), 0.001)
        # Scales under the eyes and up the temples, each laid over the one below.
        for row in range(6):
            z0 = 2.142 + row * 0.0155
            for x in np.arange(0.12 + (row % 2) * 0.0105, 0.345, 0.021):
                z = z0 + 0.12 * max(0, x - 0.2) ** 1.3
                y = k.skin(s * x, z)
                low = 2.212 + 1.1 * max(0, x - 0.24) - 0.1 * max(0, 0.16 - x)
                if y is None or z > low - 0.012 or z < 2.132 + 1.6 * max(0, x - 0.29) ** 1.2:
                    continue
                k.lump((s * x, y + 0.001, z), (0.0118, 0.0062, 0.0105), 0.0012)
                k.drawn([(s * (x + math.cos(a) * 0.0112), z + math.sin(a) * 0.0105) for a in np.linspace(math.pi * 1.05, math.tau * 0.975, 9)], 0.0017, 0.001)
        # Scrolls over the brow, and hair combed back behind it.
        for cx, cz, r0, turns, a0 in ((0.09, 2.432, 0.026, 1.2, 1.2), (0.165, 2.425, 0.021, 1.1, 1.6), (0.235, 2.425, 0.018, 1.1, 1.8)):
            line_ = [(s * x, z) for x, _, z in curl(cx, 0, cz, r0, 0.004, a0, turns, 30)]
            k.drawn(line_, taper(30, 0.0048, 0.0032), 0.002, False)
        for j in range(5):
            k.drawn([(s * (0.335 + 0.1 * t), 2.3 + j * 0.018 + 0.05 * t * t) for t in np.linspace(0, 1, 14)], taper(14, 0.0026, 0.0012, 1, 0.001), 0.002)
        # Knuckles and tendons of the hands.
        for x in (0.43, 0.458, 0.49, 0.518):
            k.drawn([(s * (x + (0.5 - x) * t * 0.5), 2.005 + 0.04 * t) for t in np.linspace(0, 1, 9)], taper(9, 0.0028, 0.001), 0.003)
    k.drawn([(x, 2.412 + 0.9 * abs(x)) for x in np.linspace(-0.03, 0.03, 9)], 0.003, 0.002)
    k.drawn([(x, 2.43 + 0.9 * abs(x)) for x in np.linspace(-0.04, 0.04, 9)], 0.003, 0.002)
    # The chisel's own marks, and the wood moving for a hundred years.
    rng = np.random.default_rng(22)
    for _ in range(46):
        x, z, long = rng.uniform(-0.42, 0.42), rng.uniform(2.03, 2.5), rng.uniform(0.04, 0.17)
        n = 12
        k.drawn([(x + 0.004 * math.sin(t * 5 + x * 30), z + long * t) for t in np.linspace(0, 1, n)], taper(n, 0.0006, 0.0006, 1, rng.uniform(0.0006, 0.0021)), 0.0005)
    for _ in range(70):
        x, z = rng.uniform(-0.42, 0.42), rng.uniform(2.03, 2.5)
        y = k.skin(x, z)
        if y is not None:
            k.lump((x, y, z), (0.0019, 0.012, 0.0019), 0.0005, True)
    for s, x, z0, z1 in ((1, 0.205, 2.1, 2.2), (-1, 0.325, 2.1, 2.36)):
        k.rope([at(s * (x + 0.006 * math.sin(z * 40)), 0.19 - 0.3 * abs(z - 2.2), z) for z in np.linspace(z0, z1, 14)], taper(14, 0.0012, 0.0012, 1, 0.0022), 0.001, True)

    def worn(p):
        v = Vector(p)
        return (0.0021 * noise.noise(v * 23) + 0.0012 * noise.noise(Vector((v.x * 95, v.y * 95, v.z * 14)))
                + 0.0007 * noise.noise(Vector((v.x * 160, v.y * 160, v.z * 160))) - 0.004 * max(0.0, noise.noise(v * 9 + Vector((3, 1, 8))) - 0.42))
    face = k.mesh("kala", wood, worn)

    # ---- eyes: river shell, with the middles drilled out
    e = Carving((-0.26, wall - 0.25, 2.2), (0.26, wall - 0.08, 2.37), cell * 0.8)
    p = Carving((-0.26, wall - 0.25, 2.2), (0.26, wall - 0.08, 2.37), cell * 0.6)
    for middle, look in eyes_at(wall):
        e.lump(tuple(middle), (0.069, 0.066, 0.067), 0)
        look = np.array(look)
        c = np.array(middle) + look * 0.066
        e.lump(tuple(c), (0.0165, 0.0165, 0.0165), 0.002, True)
        ring = np.cross(look, (0, 0, 1))
        ring /= np.linalg.norm(ring)
        up = np.cross(ring, look)
        e.rope([tuple(c - look * 0.0065 + (ring * math.cos(a) + up * math.sin(a)) * 0.031) for a in np.linspace(0, math.tau, 40)], 0.0022, 0.001, True)
        p.lump(tuple(c - look * 0.012), (0.0165, 0.0165, 0.0165), 0)
    eyes = e.mesh("kala_eyes", shell)
    pupils = p.mesh("kala_pupils", dark)

    # ---- teeth: filed wood in front, real tusks at the corners
    t = Carving((-0.6, wall - 0.3, 1.74), (0.6, wall - 0.02, 2.07), cell * 0.8)
    rng = np.random.default_rng(21)
    xs = np.linspace(-0.188, 0.188, 10)
    for j, x in enumerate(xs):
        if j == 6:
            continue
        long, lean = 0.05 + 0.008 * rng.random() + (0.012 if j in (0, 9) else 0), rng.normal(0, 0.004)
        d = 0.178 - 0.35 * x * x
        t.rope([at(x, d, 2.024), at(x + lean * 0.5, d + 0.005, 2.024 - long * 0.55), at(x + lean, d, 2.024 - long)], [0.0185, 0.0165, 0.0035], 0.0, flat=(1, 0.62))
    for s in (-1, 1):
        for x, long, r in ((0.335, 0.05, 0.0135), (0.303, 0.058, 0.0145)):
            t.rope([at(s * x, 0.135, 2.03), at(s * x, 0.142, 2.0), at(s * x, 0.136, 2.03 - long)], [r, r * 0.8, 0.002], 0)
        # The tusks: down past the lintel, and curling out.
        c = curve([at(s * 0.246, 0.156, 2.035), at(s * 0.25, 0.186, 1.975), at(s * 0.262, 0.2, 1.905), at(s * 0.292, 0.212, 1.845), at(s * 0.335, 0.226, 1.806)], 10)
        t.rope(c, taper(len(c), 0.0262, 0.0022, 1.25), 0)
    for c in claws:
        t.rope(curve(c, 5), taper(11, 0.0115, 0.0016, 1.1), 0)

    def grown(p):
        v = Vector(p)
        return 0.0007 * noise.noise(Vector((v.x * 120, v.y * 120, v.z * 12))) + 0.0005 * noise.noise(v * 160)
    teeth = t.mesh("kala_teeth", bone, grown)
    return face, eyes, pupils, teeth
