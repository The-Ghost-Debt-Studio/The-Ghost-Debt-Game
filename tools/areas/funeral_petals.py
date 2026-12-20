"""Petals, leaves and the paint on them, for the funeral's dying flowers (December 2026).

One painted sheet holds every petal, leaf and ribbon at every stage, from cut this morning to
dead for days; the flowers themselves are modelled petal by petal, each bent along its length
and pulled down by its own weight. Used by build-funeral-flowers.py and
build-funeral-offerings.py. Run inside Blender.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

COLS, ROWS = 8, 4
# What is painted where on the sheet: (column, row).
CELLS = {
    "white_fresh": (0, 0), "white_bruised": (1, 0), "white_brown": (2, 0), "white_dead": (3, 0),
    "yellow_fresh": (4, 0), "yellow_bruised": (5, 0), "yellow_brown": (6, 0), "yellow_dead": (7, 0),
    "plumeria_fresh": (0, 1), "plumeria_bruised": (1, 1), "plumeria_brown": (2, 1),
    "lotus_fresh": (3, 1), "lotus_bruised": (4, 1), "lotus_brown": (5, 1),
    "jasmine": (6, 1), "sepal": (7, 1),
    "leaf_green": (0, 2), "leaf_spotted": (1, 2), "leaf_dry": (2, 2), "palm_green": (3, 2),
    "palm_dry": (4, 2), "stem": (5, 2), "pod": (6, 2), "pod_top": (7, 2),
    "marigold_fresh": (0, 3), "marigold_brown": (1, 3), "marigold_dead": (2, 3),
    "ribbon": (3, 3), "ribbon_end": (4, 3), "straw": (5, 3), "banana_leaf": (6, 3), "banana_dry": (7, 3),
}


# -------------------------------------------------------------------- painting
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise(h, w, ny, nx, rng):
    grid = rng.random((ny + 2, nx + 2))
    y, x = np.linspace(0, ny, h, endpoint=False), np.linspace(0, nx, w, endpoint=False)
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = smooth(0, 1, y - iy)[:, None], smooth(0, 1, x - ix)[None, :]
    a, b = grid[iy][:, ix], grid[iy][:, ix + 1]
    c, d = grid[iy + 1][:, ix], grid[iy + 1][:, ix + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(h, w, ny, nx, rng, octaves=5, rough=0.55):
    total, weight, out = 0.0, 1.0, np.zeros((h, w))
    for o in range(octaves):
        out += weight * value_noise(h, w, max(1, int(ny * 2 ** o)), max(1, int(nx * 2 ** o)), rng)
        total += weight
        weight *= rough
    return np.clip((out / total - 0.5) * 1.75 + 0.5, 0, 1)


def srgb(*c):
    c = np.array(c) / 255.0
    return c


def lerp(a, b, t):
    t = t[..., None] if np.ndim(t) == 2 else t
    return a * (1 - t) + b * t


class Sheet:
    """The painted sheet: colour (sRGB), height and roughness, then Blender images."""

    def __init__(self, size=2048, seed=51):
        self.size = size
        self.w, self.h = size // COLS, size // ROWS
        self.colour = np.zeros((size, size, 3))
        self.height = np.zeros((size, size))
        self.rough = np.ones((size, size))
        self.seed = seed
        self._paint()

    def put(self, name, colour, height, rough):
        c, r = CELLS[name]
        sl = (slice(r * self.h, (r + 1) * self.h), slice(c * self.w, (c + 1) * self.w))
        self.colour[sl] = np.clip(colour, 0, 1)
        self.height[sl] = height
        self.rough[sl] = rough

    def grid(self, name):
        rng = np.random.default_rng([self.seed, *CELLS[name]])
        v, u = np.mgrid[0:self.h, 0:self.w]
        return rng, u / (self.w - 1), v / (self.h - 1)

    def petal(self, name, base, body, tip, stage, veins=9, vein_tint=None, vein_depth=0.5, edge=1.0):
        """Base at the bottom, tip at the top. `stage` 0 fresh .. 1 dead."""
        rng, u, v = self.grid(name)
        h, w = self.h, self.w
        warp = (fbm(h, w, 5, 2, rng) - 0.5) * 0.14
        col = lerp(lerp(base, body, smooth(0.02, 0.34, v)), tip, smooth(0.45, 1.0, v + warp))
        # Veins run up from the base and fan out.
        fan = 0.5 + (u - 0.5) * (0.55 + 0.45 * np.sqrt(np.clip(v, 0, 1))) + warp * 0.12
        ribs = np.abs(np.sin(fan * math.pi * veins)) ** 0.7
        fibre = fbm(h, w, 5, 46, rng, 3)
        tone = 0.9 + 0.1 * ribs + 0.12 * (fibre - 0.5)
        col = col * tone[..., None]
        if vein_tint is not None:
            col = lerp(col, vein_tint, (1 - ribs) ** 2.2 * 0.42 * smooth(0.12, 0.6, v))
        height = ribs * vein_depth + fibre * 0.35
        blotch = fbm(h, w, 5, 3, rng, 5, 0.6)
        fine = fbm(h, w, 22, 12, rng, 4, 0.65)
        rim = np.maximum(np.abs(u * 2 - 1) ** 2.4, smooth(0.62, 1.04, v))
        # Bruises: the wet, glassy patches where a petal has been handled.
        bruise = smooth(0.6 - 0.16 * stage, 0.78 - 0.1 * stage, blotch + 0.14 * (fine - 0.5)) * min(1, stage * 2.3)
        col = lerp(col, col * np.array([0.66, 0.55, 0.42]), bruise * 0.85)
        # The browning creeps in from the rim, crisp and darker where it stops.
        creep = rim * 0.75 * edge + blotch * 0.62 + 0.2 * fine
        at = 1.26 - 0.92 * stage
        brown = smooth(at, at + 0.2, creep)
        front = np.exp(-((creep - at - 0.03) / 0.045) ** 2)
        dry = lerp(srgb(112, 80, 48), srgb(60, 41, 28), fbm(h, w, 8, 5, rng))
        col = lerp(col, dry * tone[..., None], brown * 0.92)
        col = lerp(col, srgb(44, 28, 19), front * 0.5 * min(1, stage * 2))
        # Pinpricks of mould on the oldest.
        if stage > 0.45:
            specks = smooth(0.79, 0.84, fbm(h, w, 60, 30, rng, 2, 0.5)) * smooth(0.45, 0.6, blotch)
            col = lerp(col, srgb(34, 26, 20), specks * 0.85)
        crinkle = fbm(h, w, 26, 18, rng, 4, 0.7)
        height = height + brown * crinkle * 1.5 + bruise * crinkle * 0.4
        rough = 0.62 + 0.24 * brown - 0.27 * bruise * (1 - brown) + 0.08 * (fine - 0.5)
        self.put(name, col, height, rough)

    def leaf(self, name, body, rib, stage, pinnate=True, ribs=11, spots=0.0, depth=0.6):
        rng, u, v = self.grid(name)
        h, w = self.h, self.w
        blotch, fine = fbm(h, w, 6, 3, rng, 5, 0.6), fbm(h, w, 40, 20, rng, 4, 0.6)
        across = np.abs(u * 2 - 1)
        if pinnate:
            # Side veins sweep up and out from the midrib.
            side = np.abs(np.sin((v * ribs - across * 1.5) * math.pi)) ** 0.5
            mid = np.exp(-(across / 0.05) ** 2)
        else:
            side = np.abs(np.sin(u * math.pi * ribs)) ** 0.6
            mid = np.exp(-(across / 0.06) ** 2) * 0.8
        tone = 0.78 + 0.3 * blotch + 0.14 * (fine - 0.5)
        col = np.broadcast_to(body, (h, w, 3)) * tone[..., None]
        col = lerp(col, rib, np.clip((1 - side) ** 3 * 0.45 + mid * 0.8, 0, 1))
        rim = np.maximum(across ** 2.2, smooth(0.6, 1.0, v))
        creep = rim * 0.8 + blotch * 0.6 + fine * 0.16
        at = 1.3 - 1.02 * stage
        yellow = smooth(at - 0.24, at + 0.02, creep)
        brown = smooth(at, at + 0.14, creep)
        col = lerp(col, srgb(138, 118, 46) * (0.75 + 0.35 * blotch)[..., None], yellow * 0.8)
        col = lerp(col, lerp(srgb(124, 88, 48), srgb(70, 46, 28), fbm(h, w, 9, 5, rng)) * (0.85 + 0.25 * side)[..., None], brown)
        if spots:
            for _ in range(int(60 * spots)):
                cx, cy, r = rng.random(), rng.random(), rng.uniform(0.02, 0.07)
                d = np.hypot(u - cx, (v - cy) * 2) / r + 0.35 * (fine - 0.5)
                col = lerp(col, srgb(120, 94, 40), smooth(1.5, 1.0, d) * 0.6)
                col = lerp(col, srgb(52, 33, 20), smooth(1.0, 0.75, d) * 0.9)
        crinkle = fbm(h, w, 24, 16, rng, 4, 0.7)
        height = side * depth - mid * 0.7 + fine * 0.25 + brown * crinkle * 1.5
        self.put(name, col, height, 0.56 + 0.3 * brown + 0.1 * fine)

    def _paint(self):
        # Days without water: the colour has gone out of them all. White is bone, yellow is stale
        # tea, the lotus has bruised to plum.
        bone, sallow = srgb(190, 179, 152), srgb(132, 128, 88)
        for name, stage in (("fresh", 0.32), ("bruised", 0.54), ("brown", 0.76), ("dead", 1.0)):
            self.petal(f"white_{name}", sallow, srgb(178, 165, 136), bone, stage, 7)
            self.petal(f"yellow_{name}", srgb(104, 72, 32), srgb(146, 106, 50), srgb(158, 121, 66), stage, 7)
        for name, stage in (("fresh", 0.32), ("bruised", 0.58), ("brown", 0.84)):
            self.petal(f"plumeria_{name}", srgb(160, 114, 48), srgb(188, 170, 132), srgb(194, 183, 160), stage, 8, vein_depth=0.3, edge=1.15)
            self.petal(f"lotus_{name}", srgb(164, 148, 110), srgb(160, 124, 116), srgb(118, 58, 70), stage, 15,
                       vein_tint=srgb(104, 48, 62), vein_depth=0.35)
        for name, stage in (("fresh", 0.36), ("brown", 0.7), ("dead", 1.0)):
            self.petal(f"marigold_{name}", srgb(96, 42, 16), srgb(144, 70, 24), srgb(154, 86, 36), stage, 9)
        self.petal("jasmine", srgb(118, 118, 76), srgb(184, 172, 140), srgb(160, 138, 104), 0.58, 5)
        self.leaf("sepal", srgb(88, 100, 48), srgb(130, 132, 78), 0.35, ribs=8)
        self.leaf("leaf_green", srgb(56, 76, 36), srgb(122, 130, 74), 0.24, spots=0.25)
        self.leaf("leaf_spotted", srgb(70, 82, 36), srgb(134, 128, 70), 0.5, spots=1)
        self.leaf("leaf_dry", srgb(112, 84, 46), srgb(146, 112, 66), 1.0)
        self.leaf("palm_green", srgb(74, 92, 42), srgb(140, 144, 82), 0.34, pinnate=False, ribs=8)
        self.leaf("palm_dry", srgb(134, 104, 60), srgb(168, 134, 84), 0.82, pinnate=False, ribs=8)
        self.leaf("stem", srgb(82, 92, 46), srgb(120, 118, 66), 0.42, pinnate=False, ribs=5, spots=0.3)
        self.leaf("banana_leaf", srgb(66, 88, 38), srgb(124, 138, 72), 0.3, pinnate=False, ribs=38, spots=0.4, depth=0.2)
        self.leaf("banana_dry", srgb(122, 92, 52), srgb(152, 118, 70), 0.9, pinnate=False, ribs=38, depth=0.2)
        self._pod()
        self._cloth()
        self._straw()

    def _pod(self):
        rng, u, v = self.grid("pod")
        h, w = self.h, self.w
        ridge = np.abs(np.sin(u * math.pi * 12)) ** 0.7
        n = fbm(h, w, 14, 8, rng)
        col = lerp(srgb(64, 52, 32), srgb(122, 104, 62), ridge * 0.6 + n * 0.4)
        self.put("pod", col, ridge + n * 0.5, 0.86 + 0 * n)
        rng, u, v = self.grid("pod_top")
        n = fbm(h, w, 16, 8, rng)
        col = lerp(srgb(84, 68, 40), srgb(136, 112, 68), n)
        height = 0.6 + n * 0.3
        # The seeds in their cups, one in the middle and two rings about it.
        at = [(0.5, 0.5)] + [(0.5 + r * math.cos(a), 0.5 + r * math.sin(a)) for r, c in ((0.2, 6), (0.36, 11))
                             for a in (np.arange(c) / c * math.tau + r)]
        for cx, cy in at:
            d = np.hypot(u - cx, v - cy) / 0.062
            col = lerp(col, srgb(24, 17, 12), smooth(1.15, 0.9, d))
            if rng.random() < 0.72:
                col = lerp(col, srgb(88, 66, 42), smooth(0.8, 0.5, d))
                height = height - smooth(1.15, 0.95, d) * 0.9 + np.sqrt(np.clip(1 - (d / 0.8) ** 2, 0, 1)) * 0.8
            else:
                height = height - smooth(1.1, 0.8, d) * 1.6
        self.put("pod_top", col, height, 0.88 + 0 * n)

    def _cloth(self):
        for name in ("ribbon", "ribbon_end"):
            rng, u, v = self.grid(name)
            h, w = self.h, self.w
            weave = 0.5 + 0.25 * np.sin(u * math.tau * 62) + 0.25 * np.sin(v * math.tau * 124)
            n, soft = fbm(h, w, 8, 4, rng), fbm(h, w, 3, 2, rng)
            col = lerp(srgb(206, 196, 168), srgb(170, 154, 122), n) * (0.9 + 0.13 * weave)[..., None]
            # Rain came through the floor on to it, dried and came again: brown tide lines.
            for level in (0.42, 0.56, 0.66):
                line = np.exp(-((soft + 0.12 * n - level) / 0.012) ** 2)
                col = lerp(col, srgb(112, 78, 42), line * 0.6)
                col = lerp(col, col * np.array([0.86, 0.77, 0.6]), smooth(level, level + 0.03, soft + 0.12 * n) * 0.6)
            if name == "ribbon_end":
                wet = smooth(0.5, 1.05, v + 0.3 * (n - 0.5))
                col = lerp(col, srgb(74, 50, 32), wet * 0.8)
                specks = smooth(0.74, 0.8, fbm(h, w, 70, 36, rng, 2)) * smooth(0.25, 0.8, v)
                col = lerp(col, srgb(30, 26, 22), specks * 0.8)
            edge = np.abs(u * 2 - 1)
            col = lerp(col, srgb(150, 130, 96), smooth(0.9, 0.97, edge) * 0.5)
            self.put(name, col, weave * 0.5 + n, 0.93 + 0 * n)

    def _straw(self):
        rng, u, v = self.grid("straw")
        h, w = self.h, self.w
        strand = value_noise(h, w, 7, 110, rng)
        n = fbm(h, w, 10, 30, rng)
        self.put("straw", lerp(srgb(62, 44, 26), srgb(170, 138, 84), strand * 0.65 + n * 0.35), strand * 0.9 + n * 0.5, 0.94 + 0 * n)

    def images(self, name, strength=2.2):
        """Colour, normal (from the height, kept inside each cell) and occlusion/roughness/metal."""
        s = self.size
        dx, dy = np.zeros((s, s)), np.zeros((s, s))
        for c in range(COLS):
            for r in range(ROWS):
                sl = (slice(r * self.h, (r + 1) * self.h), slice(c * self.w, (c + 1) * self.w))
                gy, gx = np.gradient(self.height[sl])
                dx[sl], dy[sl] = gx, gy
        k = strength * s / 1024
        n = np.stack([-dx * k, -dy * k, np.ones((s, s))], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        out = []
        orm = np.stack([np.ones((s, s)), np.clip(self.rough, 0.05, 1), np.zeros((s, s))], -1)
        for kind, data, colour in (("BC", self.colour, True), ("N", n * 0.5 + 0.5, False), ("ORM", orm, False)):
            img = bpy.data.images.new(f"T_{name}_{kind}", s, s, float_buffer=False)
            if not colour:
                img.colorspace_settings.name = "Non-Color"
            px = np.ones((s, s, 4), np.float32)
            px[..., :3] = data
            img.pixels.foreach_set(px.ravel())
            img.pack()
            out.append(img)
        return out


def petal_material(name, images):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    colour, normal, orm = (nodes.new("ShaderNodeTexImage") for _ in range(3))
    colour.image, normal.image, orm.image = images
    links.new(colour.outputs[0], bsdf.inputs["Base Color"])
    sep, nn = nodes.new("ShaderNodeSeparateColor"), nodes.new("ShaderNodeNormalMap")
    links.new(orm.outputs[0], sep.inputs[0])
    links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    links.new(normal.outputs[0], nn.inputs["Color"])
    links.new(nn.outputs[0], bsdf.inputs["Normal"])
    return mat


# -------------------------------------------------------------------- modelling
DOWN = Vector((0, 0, -1))


class Bunch:
    """Petals, leaves and stems gathered into one mesh, each point with a tint of its own."""

    def __init__(self, name, seed, shape=None):
        self.name = name
        self.rng = np.random.default_rng(seed)
        self.v, self.f, self.uv, self.tint = [], [], [], []
        self.shade = 1.0

    def patch(self, verts, faces, cell, uvs, shade=None):
        base = len(self.v)
        c, r = CELLS[cell]
        self.v.extend(tuple(p) for p in verts)
        self.uv.extend(((c + 0.025 + 0.95 * min(1, max(0, u))) / COLS, (r + 0.012 + 0.976 * min(1, max(0, v))) / ROWS) for u, v in uvs)
        self.tint.extend([self.shade if shade is None else shade] * len(verts))
        self.f.extend(tuple(base + i for i in f) for f in faces)

    def tri_count(self):
        return sum(len(f) - 2 for f in self.f)

    def strip(self, o, d, n, length, width, cell, rows=4, cols=2, curl=0.0, cup=0.2, droop=0.0, twist=0.0,
              profile=None, ruffle=0.0, start=0.0, u0=0.0, u1=1.0, v0=0.0, v1=1.0):
        """One petal or leaf from `o` along `d`, its face towards `n`. It bends by `curl`
        radians over its length towards `n` (or away), `droop` is how far its weight wins."""
        rng = self.rng
        d, n = Vector(d).normalized(), Vector(n)
        n = (n - d * n.dot(d)).normalized()
        p = Vector(o) + d * start
        step = length / rows
        verts, uvs = [], []
        phase = rng.uniform(0, 6)
        profile = profile or (lambda t: math.sin(math.pi * (0.1 + 0.83 * t)) ** 0.72)
        for j in range(rows + 1):
            t = j / rows
            side = d.cross(n)
            if twist:
                a = twist * t
                side, face = side * math.cos(a) + n * math.sin(a), n * math.cos(a) - side * math.sin(a)
            else:
                face = n
            half = width * 0.5 * profile(t)
            for i in range(cols + 1):
                u = i / cols * 2 - 1
                lift = cup * half * (u * u) + (ruffle * length * math.sin(t * 13 + phase + u * 2.4) * abs(u) * t if ruffle else 0)
                verts.append(p + side * (half * u) + face * lift)
                uvs.append((u0 + (u1 - u0) * (i / cols), v0 + (v1 - v0) * t))
            # Turn towards the next step: the petal's own curl, then its weight.
            a = curl / rows * (0.5 + t)
            d, n = (d * math.cos(a) + n * math.sin(a)).normalized(), (n * math.cos(a) - d * math.sin(a)).normalized()
            if droop:
                new = (d + DOWN * droop / rows * (0.4 + 1.2 * t)).normalized()
                n = (n - new * n.dot(new)).normalized()
                d = new
            p = p + d * step
        faces = [(j * (cols + 1) + i, j * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i + 1, (j + 1) * (cols + 1) + i)
                 for j in range(rows) for i in range(cols)]
        self.patch(verts, faces, cell, uvs)
        return p

    def tube(self, points, radius, cell="stem", sides=5, end=None, cap=False):
        pts = [Vector(p) for p in points]
        n = len(pts)
        d = (pts[1] - pts[0]).normalized()
        a = d.cross(Vector((0.21, 0.33, 0.92))).normalized()
        verts, uvs = [], []
        prev = d
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)])
            d = d.normalized() if d.length > 1e-9 else prev
            a = (prev.rotation_difference(d) @ a).normalized()
            b = d.cross(a)
            prev = d
            r = radius + ((end if end is not None else radius) - radius) * i / (n - 1)
            for k in range(sides + 1):
                t = math.tau * k / sides
                verts.append(p + (a * math.cos(t) + b * math.sin(t)) * r)
                uvs.append((k / sides, i / (n - 1)))
        faces = [(i * (sides + 1) + k, i * (sides + 1) + k + 1, (i + 1) * (sides + 1) + k + 1, (i + 1) * (sides + 1) + k)
                 for i in range(n - 1) for k in range(sides)]
        if cap:
            verts.append(pts[-1])
            uvs.append((0.5, 1))
            s = (n - 1) * (sides + 1)
            faces += [(s + k, s + k + 1, len(verts) - 1) for k in range(sides)]
        self.patch(verts, faces, cell, uvs)

    def turned(self, o, axis, profile, cell, sides=10, around=1.0, phase=0.0):
        """A small turned shape: (radius, height along `axis`) pairs."""
        axis = Vector(axis).normalized()
        a = axis.cross(Vector((0.3, 0.5, 0.81))).normalized()
        b = axis.cross(a)
        verts, uvs = [], []
        for j, (r, h) in enumerate(profile):
            for k in range(sides + 1):
                t = math.tau * k / sides + phase
                verts.append(Vector(o) + axis * h + (a * math.cos(t) + b * math.sin(t)) * r)
                uvs.append((k / sides * around, j / (len(profile) - 1)))
        faces = [(j * (sides + 1) + k, j * (sides + 1) + k + 1, (j + 1) * (sides + 1) + k + 1, (j + 1) * (sides + 1) + k)
                 for j in range(len(profile) - 1) for k in range(sides)]
        self.patch(verts, faces, cell, uvs)
        return a, b

    def around(self, n):
        n = Vector(n).normalized()
        a = n.cross(Vector((0.11, 0.2, 0.97)))
        if a.length < 0.05:
            a = n.cross(Vector((1, 0, 0)))
        a.normalize()
        return a, n.cross(a).normalized(), n

    # ---------------------------------------------------------------- flowers
    def stage(self, stages, age):
        """Which painted stage a petal of a flower this old (0..1) shows."""
        k = age * (len(stages) - 1) + self.rng.normal(0, 0.45)
        return stages[int(min(len(stages) - 1, max(0, round(k))))]

    def chrysanthemum(self, o, n, r, age, colour="white", rings=(17, 16, 13, 10, 6), rows=3):
        """Narrow petals in rings; the outer ones go first, hanging brown from the head."""
        rng = self.rng
        a, b, n = self.around(n)
        o = Vector(o)
        stages = [f"{colour}_{s}" for s in ("fresh", "bruised", "brown", "dead")]
        self.shade = rng.uniform(0.8, 1.0) * (1 - 0.22 * age)
        turn = rng.uniform(0, 6)
        for k, count in enumerate(rings):
            inner = k / (len(rings) - 1)
            for j in range(count):
                old = min(1.0, max(0.0, age * 1.25 - inner * 0.45 + rng.normal(0, 0.12)))
                # The oldest have dropped off and left gaps.
                if rng.random() < max(0.0, old - 0.55) * 0.62:
                    continue
                t = turn + math.tau * (j + 0.5 * (k % 2)) / count + rng.normal(0, 0.06)
                out = a * math.cos(t) + b * math.sin(t)
                rise = 0.02 + 1.28 * inner ** 1.25
                d = out * math.cos(rise) + n * math.sin(rise)
                up = n * math.cos(rise) - out * math.sin(rise)
                length = r * (1.12 - 0.55 * inner) * rng.uniform(0.86, 1.1) * (1 - 0.2 * old)
                self.strip(o + n * (0.1 * r * inner), d, up, length, r * rng.uniform(0.2, 0.26), self.stage(stages, old), rows, 2,
                           curl=0.42 + 0.75 * inner - 1.3 * old * rng.random(), cup=0.75 + old * 0.7,
                           droop=old * rng.uniform(0.5, 2.1) * (1 - 0.7 * inner), twist=rng.normal(0, 0.18 + old * 0.7), start=r * 0.05)
        self.shade = 1.0

    def marigold(self, o, n, r, age):
        """A tight ruffled ball, going to brown rag from the outside."""
        rng = self.rng
        a, b, n = self.around(n)
        stages = ["marigold_fresh", "marigold_brown", "marigold_dead"]
        self.shade = rng.uniform(0.78, 1.0) * (1 - 0.18 * age)
        turn = rng.uniform(0, 6)
        for k, count in enumerate((11, 10, 8, 6, 3)):
            inner = k / 4
            for j in range(count):
                t = turn + math.tau * (j + 0.5 * (k % 2)) / count + rng.normal(0, 0.12)
                out = a * math.cos(t) + b * math.sin(t)
                rise = -0.35 + 1.75 * inner
                d = out * math.cos(rise) + n * math.sin(rise)
                up = n * math.cos(rise) - out * math.sin(rise)
                old = min(1, max(0, age + 0.2 - inner * 0.4))
                self.strip(Vector(o), d, up, r * rng.uniform(0.9, 1.12) * (1 - 0.16 * old), r * rng.uniform(0.62, 0.86), self.stage(stages, old),
                           2, 2, curl=0.7 - old * rng.random(), cup=0.5, droop=old * 0.7, ruffle=0.12,
                           profile=lambda s: (0.35, 0.9, 1.0)[int(s * 2)], start=r * 0.1)
        self.turned(Vector(o) - n * r * 0.75, n, [(r * 0.12, 0), (r * 0.42, r * 0.3), (r * 0.5, r * 0.7)], "sepal", 7)
        self.shade = 1.0

    def plumeria(self, o, n, r, age):
        """Temple flower: five broad petals, each lying over the next like a pinwheel."""
        rng = self.rng
        a, b, n = self.around(n)
        o = Vector(o)
        self.shade = rng.uniform(0.86, 1.0)
        turn = rng.uniform(0, 6)
        stages = ["plumeria_fresh", "plumeria_bruised", "plumeria_brown"]
        for j in range(5):
            t = turn + math.tau * j / 5 + rng.normal(0, 0.05)
            out = a * math.cos(t) + b * math.sin(t)
            across = b * math.cos(t) - a * math.sin(t)
            rise = 0.42 + rng.normal(0, 0.08) - 0.25 * age
            d = out * math.cos(rise) + n * math.sin(rise)
            up = (n * math.cos(rise) - out * math.sin(rise)) + across * 0.34
            old = min(1, max(0, age + rng.normal(0, 0.16)))
            self.strip(o, d, up, r * rng.uniform(0.92, 1.06), r * 0.72 * (1 - 0.25 * old), self.stage(stages, old), 5, 3,
                       curl=-0.75 + old * rng.uniform(-0.7, 1.7), cup=0.3 + 0.5 * old, droop=old * 1.2, twist=0.25 + rng.normal(0, 0.15),
                       profile=lambda s: (0.26, 0.62, 0.9, 1.0, 0.86, 0.3)[int(round(s * 5))])
        self.tube([o - n * r * 0.45, o + n * r * 0.04], r * 0.06, "sepal", 5, end=r * 0.1)
        self.shade = 1.0

    def lotus(self, o, n, r, age, opened=0.5):
        """A lotus past its day: outer petals let go and hanging, the pod showing."""
        rng = self.rng
        a, b, n = self.around(n)
        o = Vector(o)
        stages = ["lotus_fresh", "lotus_bruised", "lotus_brown"]
        self.shade = rng.uniform(0.86, 1.0)
        turn = rng.uniform(0, 6)
        self.turned(o - n * r * 0.1, n, [(r * 0.045, 0), (r * 0.15, r * 0.06), (r * 0.2, r * 0.15), (r * 0.1, r * 0.2)], "sepal", 9)
        if opened > 0.35:
            h = r * 0.55
            self.turned(o, n, [(r * 0.08, 0), (r * 0.16, h * 0.5), (r * 0.3, h * 0.92), (r * 0.31, h)], "pod", 12)
            c = len(self.v)
            rim = [o + n * h + (a * math.cos(math.tau * k / 12) + b * math.sin(math.tau * k / 12)) * r * 0.31 for k in range(12)]
            self.patch(rim + [o + n * h * 1.04], [(k, (k + 1) % 12, 12) for k in range(12)], "pod_top",
                       [(0.5 + 0.46 * math.cos(math.tau * k / 12), 0.5 + 0.46 * math.sin(math.tau * k / 12)) for k in range(12)] + [(0.5, 0.5)])
            for k in range(26):
                t = math.tau * k / 26 + rng.normal(0, 0.08)
                out = a * math.cos(t) + b * math.sin(t)
                self.tube([o + n * r * 0.1 + out * r * 0.12, o + n * r * rng.uniform(0.3, 0.5) + out * r * rng.uniform(0.34, 0.46)],
                          r * 0.013, "yellow_brown", 3, end=r * 0.02)
        for k, count in enumerate((7, 7, 6)):
            inner = k / 2
            for j in range(count):
                old = min(1, max(0, age * 1.2 - inner * 0.4 + rng.normal(0, 0.14)))
                if k == 0 and rng.random() < 0.2 * age:
                    continue
                t = turn + math.tau * (j + 0.5 * (k % 2)) / count + rng.normal(0, 0.06)
                out = a * math.cos(t) + b * math.sin(t)
                rise = 1.36 - opened * (1.0 - 0.45 * inner) - old * 0.35
                d = out * math.cos(rise) + n * math.sin(rise)
                up = n * math.cos(rise) - out * math.sin(rise)
                self.strip(o + out * r * 0.06, d, up, r * (1.05 - 0.12 * inner) * rng.uniform(0.92, 1.06), r * rng.uniform(0.6, 0.72) * (1 - 0.2 * old),
                           self.stage(stages, old), 6, 4, curl=0.95 - old * rng.uniform(0.4, 1.6), cup=0.7 + 0.5 * old,
                           droop=old * rng.uniform(0.5, 2.4) * (1 - 0.6 * inner), twist=rng.normal(0, 0.1 + 0.3 * old),
                           profile=lambda s: (0.3, 0.66, 0.92, 1.0, 0.86, 0.52, 0.08)[int(round(s * 6))])
        self.shade = 1.0

    def bud(self, o, d, length, width=None, cell="jasmine"):
        w = width or length * 0.2
        self.turned(o, d, [(w * 0.35, 0), (w * 0.42, length * 0.45), (w, length * 0.72), (w * 0.12, length)], cell, 5)

    def leaf(self, o, d, length, width, cell="leaf_green", droop=0.6, curl=-0.4, rows=7, n=(0, 0, 1)):
        rng = self.rng
        self.shade = rng.uniform(0.75, 1.0)
        dry = cell.endswith("dry")
        self.strip(o, d, n, length, width, cell, rows, 4 if width > 0.02 else 2, curl=curl + rng.normal(0, 0.3), cup=(-0.45 if not dry else rng.choice((-1.3, 1.1))),
                   droop=droop * rng.uniform(0.6, 1.4), twist=rng.normal(0, 1.1 if dry else 0.35), ruffle=0.05 if dry else 0.015,
                   profile=lambda t: max(0.03, math.sin(math.pi * min(1, 0.06 + 0.94 * t)) ** 0.8))
        self.shade = 1.0

    def frond(self, o, d, length, spread, cell="palm_green", pairs=12, n=(0, -1, 0), droop=0.5):
        """A palm frond: a rib and leaflets that hang off it, some snapped."""
        rng = self.rng
        d, n = Vector(d).normalized(), Vector(n).normalized()
        p, pts = Vector(o), [Vector(o)]
        for k in range(8):
            d = (d + DOWN * droop * 0.1 * (1 + k * 0.15) + n * 0.02).normalized()
            p = p + d * length / 8
            pts.append(p.copy())
        self.tube(pts, 0.0026, "palm_dry" if cell.endswith("dry") else "stem", 4, end=0.0008)
        for k in range(pairs):
            t = (k + 0.8) / (pairs + 0.6)
            i = min(7, int(t * 8))
            at = pts[i].lerp(pts[i + 1], t * 8 - i)
            along = (pts[i + 1] - pts[i]).normalized()
            side = along.cross(n).normalized()
            for s in (-1, 1):
                if rng.random() < 0.09:
                    continue
                self.shade = rng.uniform(0.68, 1.0)
                out = (along * rng.uniform(0.75, 1.05) + side * s + n * rng.normal(0.05, 0.16)).normalized()
                self.strip(at, out, n, spread * math.sin(math.pi * (0.16 + 0.76 * t)) * rng.uniform(0.75, 1.15), 0.0125 * rng.uniform(0.7, 1.25),
                           cell if rng.random() > 0.2 else "palm_dry", 4, 2, curl=rng.normal(-0.2, 0.4), cup=-0.9,
                           droop=droop * rng.uniform(0.4, 1.8), twist=rng.normal(0, 0.5))
        self.shade = 1.0

    def fallen(self, at, reach, count, kinds, floor=lambda x, y: 0.0):
        """Petals that have already dropped, lying as they fell."""
        rng = self.rng
        for _ in range(count):
            r, t = reach * math.sqrt(rng.random()), rng.uniform(0, math.tau)
            x, y = at[0] + r * math.cos(t), at[1] + r * math.sin(t) * 0.8
            cell = kinds[int(rng.integers(len(kinds)))]
            long = rng.uniform(0.018, 0.032) * (1.5 if cell.startswith("lotus") else 1)
            a = rng.uniform(0, math.tau)
            self.shade = rng.uniform(0.6, 0.95)
            self.strip((x, y, floor(x, y) + 0.0022), (math.cos(a), math.sin(a), 0.02), (rng.normal(0, 0.2), rng.normal(0, 0.2), 1), long,
                       long * (0.52 if cell.startswith(("lotus", "plumeria")) else 0.3), cell, 3, 2, curl=rng.uniform(0.1, 1.0), cup=rng.uniform(0.3, 0.9))
        self.shade = 1.0

    # ------------------------------------------------------------------ finish
    def build(self, material, reach=0.05, floor=0.5):
        """The mesh, with the shade each petal throws on the next worked out and kept in
        its points' colour."""
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        me.materials.append(material)
        layer = me.uv_layers.new(name="UVMap")
        loops = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get("vertex_index", loops)
        layer.data.foreach_set("uv", np.array(self.uv, np.float32)[loops].ravel())
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
        ob = bpy.data.objects.new(self.name, me)
        scene = bpy.context.scene
        scene.collection.objects.link(ob)
        shade = me.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
        me.color_attributes.active_color = shade
        for other in bpy.data.objects:
            other.select_set(other is ob)
        bpy.context.view_layer.objects.active = ob
        scene.world.light_settings.distance = reach
        scene.render.bake.use_selected_to_active = False
        scene.render.bake.target = "VERTEX_COLORS"
        scene.cycles.samples = 64
        bpy.ops.object.bake(type="AO")
        scene.render.bake.target = "IMAGE_TEXTURES"
        n = len(me.vertices)
        px = np.empty(n * 4, np.float32)
        shade.data.foreach_get("color", px)
        ao = np.clip(px.reshape(-1, 4)[:, 0], 0, 1)
        light = np.clip((floor + (1 - floor) * ao ** 0.75) * np.array(self.tint), 0, 1)
        # A petal in another's shade is lit by light that has come through petals: warmer.
        px = np.stack([light, light * (0.93 + 0.07 * ao), light * (0.84 + 0.16 * ao), np.ones(n)], -1).astype(np.float32)
        shade.data.foreach_set("color", px.ravel())
        print(self.name, "tris", self.tri_count(), "points", n, "shade", round(float(light.mean()), 3), flush=True)
        return ob
