"""What stands on the way to Episode 1's abandoned shrine, and what is asked for there.

Usage (the parts do not depend on one another, so they can be baked side by side):
    node tools/build-candle-board.mjs
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-shrine-rite.py -- gate|stand|tin [--quick] [--look DIR]
    node tools/areas/join-old-shrine.mjs shrine_rite
    node tools/optimize-assets.mjs ep1/shrine_rite.glb

- gate: a wall of upright bamboo across the trail, on posts; its middle (hurdle) turns on the
  left-hand one. knot_0-2: red cord round hurdle and right-hand post, on the farm's side.
  strip: the cloth on its left-hand post, with the square of nine numbers.
- stand: a low teak altar with nine candles on a carved board; candle_0-8 and wick_0-8 row by row,
  the cloth nailed over its front, and that cloth where it falls.
- tin: a medic's tin, in the altar; page: what Sok left in it, a lock of hair with it.

Aged and baked by Cycles (aged_bake) from the scans in art-source/library/materials. Blender
metres: the front is -Y, the ground z 0.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, bake, joined, start, surface  # noqa: E402
from shrine_craft import Batch, frame, place  # noqa: E402

OUT = os.path.join(ROOT, "art-source/blender/old-shrine")
ART = os.path.join(ROOT, "art-source/textures/shrineYantra")
CUTS = os.path.join(ROOT, "art-source/textures/candleBoard/cuts.png")
PAPER = os.path.join(ROOT, "public/assets/ep1/papers/journal_torn_bc.webp")
ARGS = sys.argv[sys.argv.index("--") + 1:]
PART = ARGS[0]
QUICK = "--quick" in ARGS
LOOK = ARGS[ARGS.index("--look") + 1] if "--look" in ARGS else None
RNG = np.random.default_rng(1932)
os.makedirs(OUT, exist_ok=True)
scene = start()
coll = scene.collection

# The gate: half its opening, half the trail; the farm's side is -Y.
POST, SIDE, TALL = 0.72, 1.98, 1.93
KNOTS = (1.22, 0.86, 0.47)
# The altar: its board's middle, and how far that leans to whoever stands before it.
TOP, LEAN, BOARD = 0.6, 0.25, (0.56, 0.46)


# ------------------------------------------------------------------ surfaces
def uv_of(g):
    n = g.new("ShaderNodeSeparateXYZ")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], n.inputs[0])
    return n.outputs[0], n.outputs[1]


def along(g, scale, detail=6.0, rough=0.65, seed=0.0):
    """Noise laid on a part's own UVs: (round it, along it)."""
    m = g.new("ShaderNodeMapping")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], m.inputs["Vector"])
    m.inputs["Scale"].default_value = (*scale, 1)
    m.inputs["Location"].default_value = (seed, seed * 1.7, 0)
    n = g.new("ShaderNodeTexNoise")
    g.link(m.outputs[0], n.inputs["Vector"])
    n.inputs["Scale"].default_value = 1
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    return n.outputs["Fac"]


def picture(g, path, colour=False, clip=False):
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(path, check_existing=True)
    if not colour:
        n.image.colorspace_settings.name = "Non-Color"
    if clip:
        n.extension = "CLIP"
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], n.inputs["Vector"])
    return n.outputs["Color"]


def split(g, colour):
    n = g.new("ShaderNodeSeparateColor")
    g.link(colour, n.inputs[0])
    return n.outputs


def teak(carved=False, wet=0.5, moss=0.5):
    """Teak that has stood out in the rain: silver on its edges, black where water runs."""
    def build(g):
        bc = g.wood("old_planks_02", "BC", 1.7)
        grain = g.grey(bc)
        c = g.mix(g.ramp(grain, 0.04, 0.34), (0.035, 0.026, 0.018), (0.3, 0.235, 0.165))
        c = g.mix(0.35, c, bc)
        c = g.mix(g.ramp(g.noise(5, 9, 0.7, (1, 1, 0.4), 3), 0.42, 0.66, 0, 0.7), c, (0.05, 0.036, 0.025))
        c = g.mix(g.ramp(g.noise(1, 8, 0.7, (26, 26, 1.5), 7), 0.47, 0.64, 0, 0.75 * wet), c, (0.016, 0.012, 0.009))
        c = g.mix(g.ramp(g.math("MULTIPLY", g.edge(0.004), 2.4), 0.3, 0.9, 0, 0.55), c, (0.26, 0.215, 0.16))
        c = g.mix(g.ramp(g.noise(90, 5, 0.75, seed=11), 0.6, 0.7, 0, 0.4), c, (0.1, 0.1, 0.075))
        z = g.new("ShaderNodeSeparateXYZ")
        g.link(g.coords, z.inputs[0])
        low = g.ramp(g.math("ADD", z.outputs[2], g.math("MULTIPLY", g.noise(9, 7, 0.7, seed=13), 0.3)), 0.42, 0.1)
        tuft = g.noise(210, 4, 0.7, seed=17)
        green = g.math("MULTIPLY", low, moss)
        c = g.mix(green, c, g.mix(tuft, (0.013, 0.017, 0.006), (0.062, 0.07, 0.024)))
        rough = g.math("ADD", 0.74, g.math("MULTIPLY", grain, 0.3), clamp=True)
        height = g.math("ADD", g.math("MULTIPLY", grain, 2.2), g.math("MULTIPLY", green, tuft))
        depth = 0.0018
        if carved:
            cuts = split(g, picture(g, CUTS, clip=True))
            worn = g.ramp(g.noise(130, 6, 0.75, seed=19), 0.28, 0.5, 0.25, 1)
            deep = g.math("MULTIPLY", cuts[0], g.ramp(g.noise(40, 6, 0.7, seed=21), 0.2, 0.42, 0.6, 1))
            # Hands have polished the board; wax and lamp black lie in what is cut into it.
            c = g.mix(g.ramp(g.noise(7, 6, 0.65, seed=23), 0.35, 0.7, 0.05, 0.5), c, (0.115, 0.066, 0.034))
            c = g.mix(g.math("MULTIPLY", deep, 0.93), c, (0.009, 0.006, 0.005))
            chalk = g.math("MULTIPLY", g.math("MULTIPLY", cuts[1], worn), 0.9)
            c = g.mix(chalk, c, g.mix(g.noise(160, 4, 0.7, seed=25), (0.33, 0.28, 0.2), (0.66, 0.6, 0.48)))
            rough = g.math("SUBTRACT", rough, g.ramp(g.noise(6, 5, 0.6, seed=27), 0.4, 0.7, 0, 0.28))
            height = g.math("SUBTRACT", g.math("MULTIPLY", grain, 0.8), g.math("MULTIPLY", deep, 3.0))
            depth = 0.0022
        c, r, m = aged(g, c, rough, 0.0, 0.16)
        return c, r, m, height, depth
    return build


def bamboo(g):
    """Cut culms, dry for years: straw gone grey, split, a black ring of mould at every joint.
    V counts joints."""
    _, v = uv_of(g)
    fibre = along(g, (46, 1.1), 7, 0.7, 3)
    c = g.mix(g.ramp(fibre, 0.3, 0.72), (0.075, 0.055, 0.029), (0.245, 0.185, 0.105))
    c = g.mix(g.ramp(along(g, (3, 0.9), 8, 0.7, 5), 0.42, 0.66, 0, 0.75), c, (0.14, 0.122, 0.092))
    joint = g.math("ABSOLUTE", g.math("SUBTRACT", g.math("FRACT", v), 0.5))
    ring = g.ramp(g.math("ADD", joint, g.math("MULTIPLY", g.math("SUBTRACT", along(g, (7, 3), seed=7), 0.5), 0.12)), 0.41, 0.49)
    c = g.mix(g.math("MULTIPLY", ring, 0.8), c, (0.022, 0.017, 0.012))
    mould = g.ramp(g.noise(34, 9, 0.76, seed=9), 0.5, 0.64)
    c = g.mix(g.math("MULTIPLY", mould, 0.72), c, (0.026, 0.023, 0.017))
    c = g.mix(g.ramp(g.noise(8, 9, 0.7, seed=11), 0.5, 0.66, 0, 0.55), c, (0.05, 0.055, 0.03))
    crack = g.ramp(along(g, (17, 0.32), 4, 0.6, 13), 0.36, 0.33)
    c = g.mix(crack, c, (0.012, 0.009, 0.007))
    height = g.math("SUBTRACT", g.math("MULTIPLY", fibre, 0.7), g.math("MULTIPLY", crack, 1.6))
    c, r, m = aged(g, c, g.ramp(fibre, 0.2, 0.8, 0.62, 0.86), 0.0, 0.2)
    return c, r, m, height, 0.0012


def twig(g):
    fibre = along(g, (12, 14), 7, 0.72, 3)
    c = g.mix(fibre, (0.05, 0.036, 0.022), (0.255, 0.195, 0.125))
    c = g.mix(g.ramp(g.noise(24, 8, 0.72, seed=5), 0.45, 0.65, 0, 0.7), c, (0.035, 0.028, 0.02))
    c = g.mix(g.ramp(g.noise(13, 8, 0.72, seed=7), 0.56, 0.66, 0, 0.6), c, (0.15, 0.16, 0.115))
    c, r, m = aged(g, c, 0.88, 0.0, 0.12)
    return c, r, m, fibre, 0.0007


def thread(g):
    twist = g.new("ShaderNodeTexWave", wave_type="BANDS", bands_direction="DIAGONAL")
    m = g.new("ShaderNodeMapping")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], m.inputs["Vector"])
    m.inputs["Scale"].default_value = (3, 1, 1)
    g.link(m.outputs[0], twist.inputs["Vector"])
    twist.inputs["Scale"].default_value = 1.0
    c = g.mix(g.ramp(g.noise(50, 6, 0.7, seed=3), 0.3, 0.7), (0.36, 0.022, 0.016), (0.11, 0.012, 0.009))
    c = g.mix(g.math("MULTIPLY", twist.outputs["Fac"], 0.55), c, (0.045, 0.005, 0.004))
    c, r, metal = aged(g, c, 0.94, 0.0, 0.1)
    return c, r, metal, twist.outputs["Fac"], 0.0007


def wax(g):
    """Tallow candles nobody has lit in years: dusty, yellowed, run and set again."""
    old = g.ramp(g.noise(30, 7, 0.66, seed=3), 0.34, 0.66)
    c = g.mix(old, (0.56, 0.47, 0.32), (0.27, 0.19, 0.105))
    c = g.mix(g.ramp(g.upward(), 0.4, 0.95, 0, 0.35), c, (0.14, 0.11, 0.08))
    c = g.mix(g.ramp(g.noise(110, 6, 0.74, seed=5), 0.57, 0.68, 0, 0.6), c, (0.05, 0.036, 0.025))
    c, r, m = aged(g, c, g.ramp(g.noise(40, seed=9), 0.3, 0.7, 0.34, 0.6), 0.0, 0.1)
    return c, r, m, g.noise(60, 5, 0.6, seed=11), 0.0009


def char(g):
    return (0.008, 0.006, 0.005), 0.95, 0.0, g.noise(300, 3, seed=3), 0.0004


def iron(g):
    rot = g.ramp(g.noise(60, 5, 0.7, seed=33), 0.4, 0.62)
    c = g.mix(rot, (0.022, 0.017, 0.015), g.mix(g.noise(140, seed=35), (0.16, 0.048, 0.014), (0.06, 0.02, 0.009)))
    c, r, m = aged(g, c, g.ramp(rot, 0, 1, 0.55, 0.94), g.ramp(rot, 0, 1, 0.6, 0.0), 0.1)
    return c, r, m, g.noise(200, 4, 0.7, seed=37), 0.001


def enamel(g):
    """An army medic's tin: olive enamel, a white cross painted on its lid, rust at every edge.
    Lid UVs are metres from its middle; everything else lies far from it."""
    u, v = uv_of(g)
    au, av = g.math("ABSOLUTE", u), g.math("ABSOLUTE", v)
    arm = lambda a, b: g.math("MULTIPLY", g.ramp(a, 0.0092, 0.0084), g.ramp(b, 0.0292, 0.0284))
    cross = g.math("MAXIMUM", arm(au, av), arm(av, au))
    c = g.mix(g.noise(9, 7, 0.65, seed=3), (0.055, 0.062, 0.034), (0.095, 0.1, 0.058))
    flake = g.ramp(g.noise(75, 7, 0.74, seed=5), 0.36, 0.44)
    c = g.mix(g.math("MULTIPLY", cross, flake), c, (0.6, 0.55, 0.44))
    chip = g.math("ADD", g.math("MULTIPLY", g.edge(0.0035), 1.5), g.math("MULTIPLY", g.noise(48, 9, 0.75, seed=7), 0.85))
    bare = g.ramp(chip, 0.6, 0.68)
    halo = g.ramp(chip, 0.5, 0.62)
    c = g.mix(g.math("MULTIPLY", halo, 0.7), c, (0.13, 0.05, 0.018))
    c = g.mix(bare, c, g.mix(g.noise(170, 5, 0.7, seed=9), (0.06, 0.02, 0.01), (0.24, 0.085, 0.028)))
    c = g.mix(g.ramp(g.noise(14, 8, 0.7, seed=11), 0.5, 0.7, 0, 0.55), c, (0.06, 0.047, 0.032))
    scratch = g.ramp(g.noise(1, 5, 0.7, (130, 9, 130), 13), 0.66, 0.7)
    c = g.mix(g.math("MULTIPLY", scratch, 0.5), c, (0.26, 0.25, 0.2))
    c, r, m = aged(g, c, g.ramp(bare, 0, 1, 0.36, 0.92), g.ramp(bare, 0, 1, 0.0, 0.25), 0.16)
    return c, r, m, g.math("SUBTRACT", g.math("MULTIPLY", g.noise(170, 5, seed=9), bare), bare), 0.0006


def hair(g):
    f = along(g, (3, 20), 5, 0.6, 3)
    return g.mix(f, (0.006, 0.005, 0.005), (0.035, 0.025, 0.02)), 0.42, 0.0, f, 0.0002


def paper(g):
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(PAPER, check_existing=True)
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], n.inputs["Vector"])
    # Faint lines of writing: what they say is read in the hand.
    u, v = uv_of(g)
    row = g.math("ABSOLUTE", g.math("SUBTRACT", g.math("FRACT", g.math("MULTIPLY", v, 17)), 0.5))
    ink = g.math("MULTIPLY", g.ramp(row, 0.22, 0.14), g.ramp(along(g, (90, 34), 3, 0.6, 5), 0.5, 0.56))
    inside = g.math("MULTIPLY", g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", u, 0.5)), 0.39, 0.37), g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", v, 0.55)), 0.34, 0.33))
    c = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", ink, inside), 0.8), n.outputs[0], (0.045, 0.035, 0.04))
    c = g.mix(g.ramp(g.noise(30, 7, 0.7, seed=7), 0.52, 0.66, 0, 0.5), c, (0.13, 0.085, 0.045))
    return c, 0.92, 0.0, g.noise(260, 4, seed=9), 0.0003


teak_m, board_m = surface("M_teak", teak()), surface("M_board", teak(True, 0.2, 0.0))
post_m, bamboo_m = surface("M_post", teak(False, 1.0, 1.0)), surface("M_bamboo", bamboo)
twig_m, thread_m = surface("M_twig", twig), surface("M_thread", thread)
wax_m, char_m, iron_m = surface("M_wax", wax), surface("M_char", char), surface("M_iron", iron)
enamel_m, hair_m, paper_m = surface("M_enamel", enamel), surface("M_hair", hair), surface("M_paper", paper)


# ------------------------------------------------------------------ shapes
def wander(p, by, k, seed=0.0):
    p = Vector(p)
    return p + by * Vector((noise.noise(p * k + Vector((seed, 1, 2))), noise.noise(p * k + Vector((3, seed, 5))), noise.noise(p * k + Vector((7, 4, seed)))))


def timber(b, mat, a, c, wide, thick, seed, up=(0, 0, 1), step=0.035, worn=0.004):
    """A sawn piece from `a` to `c`, its edges rubbed round, its ends eaten."""
    a, c = Vector(a), Vector(c)
    x = (c - a).normalized()
    z = Vector(up) - x * x.dot(Vector(up))
    z.normalize()
    y = z.cross(x)
    n = max(3, int((c - a).length / step))
    r = min(wide, thick) * 0.16
    ring = []
    for sy, sz, q0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for q in (0.1, 0.5, 0.9):
            ang = (q0 + q) * math.pi / 2
            ring.append((sy * (wide / 2 - r) + r * math.cos(ang), sz * (thick / 2 - r) + r * math.sin(ang)))
        nxt = {0: (0, 1), 1: (-1, 0), 2: (0, -1), 3: (1, 0)}[q0]
        ring.append((nxt[0] * wide / 2, nxt[1] * thick / 2))
    m = len(ring)
    verts, uvs, faces = [], [], []
    for i in range(n + 1):
        t = i / n
        end = max(0.0, 1 - min(t, 1 - t) * (c - a).length / 0.03)
        for j, (p, q) in enumerate(ring):
            eaten = end * 0.012 * noise.noise(Vector((p * 40 + seed, q * 40, t)))
            k = 1 - 0.1 * end
            v = a.lerp(c, t) + x * eaten + y * p * k + z * q * k
            verts.append(tuple(wander(v, worn, 9, seed) - Vector(v) * 0 + 0.35 * worn * noise.noise(v * 60) * y))
            uvs.append((j / m, t))
    for i in range(n):
        for j in range(m):
            k = (j + 1) % m
            faces.append((i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j))
    b.add(mat, verts, faces, uvs)
    for e in (0, n):
        rim = verts[e * m:(e + 1) * m]
        mid = tuple(sum(p[k] for p in rim) / m for k in range(3))
        b.add(mat, rim + [mid], [((j + 1) % m, j, m) if e == 0 else (j, (j + 1) % m, m) for j in range(m)], [(0, 0)] * (m + 1), smooth=False)


def culm(b, a, c, r, seed, joint=0.27):
    """A length of bamboo: a swollen ring at every joint, tapering, never straight."""
    a, c = Vector(a), Vector(c)
    long = (c - a).length
    n = int(long / joint * 14)
    pts, radii = [], []
    phase = (seed * 0.37) % 1
    for i in range(n + 1):
        t = i / n
        s = t * long / joint + phase
        f = abs((s % 1) - 0.5)
        swell = math.exp(-((0.5 - f) / 0.035) ** 2) * 0.12 - 0.05 * math.exp(-((0.5 - f) / 0.1) ** 2)
        radii.append(r * (1 - 0.14 * t) * (1 + swell))
        pts.append(wander(a.lerp(c, t), 0.02, 1.6, seed))
    b.tube(bamboo_m, pts, radii, sides=14, v0=phase, v1=phase + long / joint)
    for p, q, rr in ((pts[0], pts[1], radii[0]), (pts[-1], pts[-2], radii[-1])):
        # Cut across, and hollow.
        d = (p - q).normalized()
        b.tube(char_m, [p - d * 0.03, p - d * 0.002], rr * 0.72, sides=12, cap_end=True)
        side = d.orthogonal().normalized()
        other = d.cross(side)
        ring = [tuple(p + (side * math.cos(k * math.tau / 14) + other * math.sin(k * math.tau / 14)) * rr * s) for s in (1, 0.7) for k in range(14)]
        b.add(bamboo_m, ring, [(k, (k + 1) % 14, 14 + (k + 1) % 14, 14 + k) for k in range(14)], [(k / 14, 0) for k in range(28)], smooth=False)


def wound(b, at, wide, deep, turns, r, seed, high=0.05):
    """Cord wound flat round two things side by side, and tied off in front."""
    x, y, z = at
    per = 26
    pts = []
    for i in range(turns * per + 1):
        q = i / per * math.tau
        up = high * ((i / (turns * per)) - 0.5) + 0.004 * noise.noise(Vector((i * 0.08, seed, 1)))
        # Two rounded corners a side: it lies on the poles and runs straight between them.
        ca, sa = math.cos(q), math.sin(q)
        k = 1 / (abs(ca) ** 3 + abs(sa) ** 3) ** (1 / 3)
        out = 1 + 0.03 * noise.noise(Vector((i * 0.3, seed, 4)))
        pts.append((x + wide * ca * k * out, y + deep * sa * k * out, z + up))
    b.tube(thread_m, pts, r, sides=6, v0=0, v1=turns * 40)
    front = y - deep * 1.06
    # The knot itself: a fist of turns, two loops drawn through, two long ends.
    rng = np.random.default_rng(seed)
    for k in range(3):
        tilt = Matrix.Translation((x + 0.004 * k, front - 0.006, z)) @ Matrix.Rotation(0.7 * k - 0.6, 4, "Y") @ Matrix.Rotation(0.35 * k, 4, "Z")
        loop = [tilt @ Vector((0.019 * math.cos(q), 0.009 * math.sin(2 * q), 0.021 * math.sin(q))) for q in np.linspace(0, math.tau, 20)]
        b.tube(thread_m, loop, r * 1.15, sides=6, v0=0, v1=6)
    for s in (-1, 1):
        size = rng.uniform(0.05, 0.075)
        loop = [Vector((x + s * size * math.sin(q) * (0.7 + 0.3 * math.cos(q)), front - 0.008 - 0.012 * math.sin(q), z - 0.004 - size * 0.62 * (1 - math.cos(q)))) for q in np.linspace(0, math.pi * 1.86, 22)]
        b.tube(thread_m, loop, r, sides=6, v0=0, v1=9)
        long = rng.uniform(0.14, 0.24)
        end = [Vector((x + s * (0.006 + 0.024 * t + 0.008 * math.sin(t * 7 + seed)), front - 0.006 - 0.007 * math.sin(t * 5), z - 0.008 - long * t)) for t in np.linspace(0, 1, 16)]
        b.tube(thread_m, end, r, sides=6, v0=0, v1=long * 60)
        for _ in range(4):
            fray = [end[-1], end[-1] + Vector((rng.normal(0, 0.006), rng.normal(0, 0.004), -rng.uniform(0.01, 0.022)))]
            b.tube(thread_m, fray, [r * 0.45, r * 0.12], sides=3, v0=0, v1=1)


# ------------------------------------------------------------------ the gate
def palings(b, x0, x1, foot, seed, skip=()):
    """Poles side by side, none as tall as the next, with only a finger's gap between them."""
    rng = np.random.default_rng(seed)
    x = x0
    while x < x1:
        r = rng.uniform(0.022, 0.03)
        x += r
        if all(abs(x - at) > half + r for at, half in skip):
            top = rng.uniform(1.68, 1.9) if rng.random() < 0.86 else rng.uniform(1.48, 1.62)
            lean, y = rng.normal(0, 0.009), rng.normal(0, 0.005)
            culm(b, (x, y, foot + rng.uniform(-0.02, 0.02)), (x + lean, y, top), r, int(rng.integers(1, 900)), rng.uniform(0.25, 0.34))
        x += r + rng.uniform(0.003, 0.011)


def lashed(b, x0, x1, y, z, seed):
    """Vine wound on and on round a rail and the poles against it."""
    rng = np.random.default_rng(seed)
    pts, x, q = [], x0, 0
    while x < x1:
        turn = q * math.tau / 11
        slack = 0.004 * noise.noise(Vector((x * 23, seed, 0)))
        pts.append((x, y * 0.5 - (0.054 + slack) * math.sin(turn), z + (0.03 + slack) * math.cos(turn)))
        x += (0.055 + rng.normal(0, 0.006)) / 11
        q += 1
    b.tube(twig_m, pts, 0.0036, sides=6, v0=0, v1=len(pts) * 0.8)


def gate_fixed():
    b = Batch("gate")
    for k, (x, tall, w) in enumerate(((-SIDE, 1.76, 0.1), (-POST, TALL, 0.115), (POST, TALL + 0.07, 0.12), (SIDE, 1.8, 0.1))):
        lean = RNG.normal(0, 0.02, 2)
        timber(b, post_m, (x, 0, -0.32), (x + lean[0], lean[1], tall), w, w * 0.92, 3 + k * 5, up=(0, 1, 0), step=0.03, worn=0.012)
    for s in (-1, 1):
        near, far = POST + 0.075, SIDE + 0.3
        x0, x1 = (near, far) if s > 0 else (-far, -near)
        palings(b, x0, x1, -0.12, 50 + s, [(s * SIDE, 0.05)])
        for k, z in enumerate((0.42, 1.34)):
            y = -0.05
            rise = RNG.normal(0, 0.015)
            culm(b, (x0 - 0.02, y, z), (x1 + 0.02, y, z + rise), 0.023, 11 + k + 5 * s)
            lashed(b, x0, x1, y, z + rise / 2, 61 + k + 5 * s)
    return b


HINGE = Vector((-POST + 0.085, -0.02, 0))


def hurdle():
    b = Batch("hurdle")
    x0, x1 = -POST + 0.085, POST - 0.075
    # One pole has gone from the middle of it: that is as much as can be seen through.
    palings(b, x0, x1, 0.07, 57, [(0.13, 0.006)])
    for k, z in enumerate((0.27, 1.045, 1.42)):
        y = -0.05
        culm(b, (x0 - 0.01, y, z), (x1 + 0.005, y, z + RNG.normal(0, 0.012)), 0.021, 41 + k)
        lashed(b, x0, x1, y, z, 71 + k)
    return b


# ------------------------------------------------------------------ the altar
def on_board(px, py, up=0.0):
    """A place on the carved board, by the drawing's pixels (2240 x 1840)."""
    x, y = (px / 2240 - 0.5) * BOARD[0], (0.5 - py / 1840) * BOARD[1]
    return Matrix.Translation((0, 0, TOP)) @ Matrix.Rotation(LEAN, 4, "X") @ Vector((x, y, up))


HOLDERS = [(130 + 660 * (i % 3) + 178, 110 + 480 * (i // 3) + 262) for i in range(9)]


def altar():
    b = Batch("altar")
    slab = Matrix.Translation((0, 0, TOP)) @ Matrix.Rotation(LEAN, 4, "X")
    wide, deep, thick = *BOARD, 0.042

    def face(u, v):
        x, y = (u - 0.5) * wide, (0.5 - v) * deep
        near = min(u, 1 - u, v, 1 - v) * wide
        z = -0.006 * max(0, 1 - near / 0.012) ** 2 + 0.0016 * noise.noise(Vector((x * 9, y * 9, 1)))
        for px, py in HOLDERS:
            cx, cy = (px / 2240 - 0.5) * wide, (0.5 - py / 1840) * deep
            d = math.hypot(x - cx, y - cy)
            # A turned cup for each: a raised lip, and the wood taken out inside it.
            z += 0.0055 * math.exp(-((d - 0.0245) / 0.0036) ** 2) - 0.007 * (1 / (1 + math.exp((d - 0.0195) / 0.0011)))
        return (x, y, z)
    b.grid(board_m, face, 150, 124, uv=lambda u, v: (u, 1 - v), xf=slab)
    off = [(0.5 * wide, 0.5 * deep), (-0.5 * wide, 0.5 * deep), (-0.5 * wide, -0.5 * deep), (0.5 * wide, -0.5 * deep)]
    for k in range(4):
        (ax, ay), (cx, cy) = off[k], off[(k + 1) % 4]
        rows = (-0.006, -0.016, -0.03, -thick)
        pts = [(ax + (cx - ax) * t / 24, ay + (cy - ay) * t / 24, z + 0.0015 * noise.noise(Vector((ax + t * 0.4, ay, z * 80)))) for z in rows for t in range(25)]
        b.add(teak_m, pts, [(r * 25 + t, r * 25 + t + 1, (r + 1) * 25 + t + 1, (r + 1) * 25 + t) for r in range(3) for t in range(24)], [(0, 0)] * len(pts), xf=slab)
    b.add(teak_m, [(x, y, -thick) for x, y in off], [(3, 2, 1, 0)], [(0, 0)] * 4, xf=slab)

    drop = math.sin(LEAN)
    under = lambda y: TOP - 0.05 + y * drop
    for sx in (-1, 1):
        for y in (-0.175, 0.175):
            timber(b, teak_m, (sx * 0.225, y, -0.12), (sx * 0.225, y, under(y)), 0.052, 0.05, 3 + sx + y * 9, up=(0, 1, 0), step=0.02)
        # The sides: three boards each, with the dark between them.
        for k, z in enumerate((0.13, 0.245, 0.36)):
            timber(b, teak_m, (sx * 0.232, -0.16, z), (sx * 0.232, 0.17, z + RNG.normal(0, 0.003)), 0.107, 0.017, 20 + k + sx * 4, up=(sx, 0, 0), step=0.02, worn=0.0025)
    for k, z in enumerate((0.13, 0.245, 0.36, 0.47)):
        timber(b, teak_m, (-0.215, 0.18, z), (0.215, 0.18, z), 0.108, 0.017, 40 + k, up=(0, 1, 0), step=0.02, worn=0.0025)
    # Its floor, the rail over the opening and the sill under it.
    for k, y in enumerate((-0.125, -0.005, 0.115)):
        timber(b, teak_m, (-0.215, y, 0.115), (0.215, y, 0.115), 0.114, 0.018, 50 + k, step=0.02, worn=0.0025)
    timber(b, teak_m, (-0.25, -0.196, 0.425), (0.25, -0.196, 0.425), 0.085, 0.022, 60, up=(0, -1, 0), step=0.016, worn=0.003)
    timber(b, teak_m, (-0.25, -0.196, 0.09), (0.25, -0.196, 0.09), 0.075, 0.024, 61, up=(0, -1, 0), step=0.016, worn=0.003)
    for sx in (-1, 1):
        for z in (0.425, 0.09):
            b.lathe(iron_m, [(0.006, -0.002), (0.0062, 0.001), (0.004, 0.0028), (0.0004, 0.0034)], xf=Matrix.Translation((sx * 0.226, -0.2085, z)) @ Matrix.Rotation(math.pi / 2, 4, "X"), segments=9)
    return b


def candles():
    """Nine, of different heights: someone has lit them before, and never to the end."""
    b = Batch("candles")
    rng = np.random.default_rng(7)
    wicks = []
    tall = (0.066, 0.05, 0.072, 0.044, 0.058, 0.068, 0.055, 0.061, 0.041)
    for i, (px, py) in enumerate(HOLDERS):
        foot = on_board(px, py, -0.006)
        r, high, seed = rng.uniform(0.0112, 0.0132), tall[i], rng.uniform(0, 9)
        xf = Matrix.Translation(foot) @ Matrix.Rotation(rng.normal(0, 0.035), 4, "X") @ Matrix.Rotation(rng.normal(0, 0.035), 4, "Y")
        prof = [(r * 1.5, 0), (r * 1.4, 0.004), (r * 1.06, 0.01), (r * 0.99, high * 0.5), (r, high - 0.004), (r * 0.95, high - 0.0005), (r * 0.8, high), (r * 0.6, high - 0.003), (r * 0.15, high - 0.0045)]
        b.lathe(wax_m, prof, xf=xf, segments=22, radial=lambda a, h, s=seed: 1 + 0.045 * math.sin(a * 2 + s) + 0.03 * math.sin(a * 5 + s * 2 + h * 60))
        for _ in range(int(rng.integers(2, 5))):
            a, top = rng.uniform(0, math.tau), high - rng.uniform(0, 0.3) * high
            long = rng.uniform(0.35, 0.95) * top
            line = [xf @ Vector((math.cos(a) * r * (0.97 + 0.12 * t), math.sin(a) * r * (0.97 + 0.12 * t), top - long * t)) for t in np.linspace(0, 1, 8)]
            b.tube(wax_m, line, [0.0021 * (0.6 + 0.9 * t) for t in np.linspace(0, 1, 8)], sides=7, cap_end=True)
        wick = [xf @ Vector((0, 0, high - 0.006)), xf @ Vector((0.0008, 0, high + 0.004)), xf @ Vector((0.003, -0.001, high + 0.0095))]
        b.tube(char_m, wick, 0.0011, sides=5, cap_end=True)
        wicks.append(wick[-1])
        # It stands in its own wax, which has filled the cup and run over the lip.
        b.lathe(wax_m, [(0.0275, 0.0), (0.0272, 0.0066), (0.0245, 0.0094), (0.0185, 0.0108), (0.012, 0.0112), (0.0004, 0.0112)], xf=Matrix.Translation(foot) @ Matrix.Rotation(LEAN, 4, "X"), segments=40,
                radial=lambda a, h, q=seed: 1.06 + 0.13 * math.sin(a * 2 + q) + 0.07 * math.sin(a * 5 + q * 2) + 0.03 * math.sin(a * 11 + q))
    return b, wicks


def cloth_skin():
    m = bpy.data.materials.new("M_shrine_rite_yantra")
    m.use_nodes = True
    m.use_backface_culling = False
    t = m.node_tree
    bsdf = t.nodes["Principled BSDF"]
    image = {}
    for kind in ("BC", "N", "ORM"):
        n = image[kind] = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(ART, f"T_shrine_yantra_{kind}.png"))
        if kind != "BC":
            n.image.colorspace_settings.name = "Non-Color"
    t.links.new(image["BC"].outputs["Color"], bsdf.inputs["Base Color"])
    t.links.new(image["BC"].outputs["Alpha"], bsdf.inputs["Alpha"])
    normal = t.nodes.new("ShaderNodeNormalMap")
    t.links.new(image["N"].outputs["Color"], normal.inputs["Color"])
    t.links.new(normal.outputs[0], bsdf.inputs["Normal"])
    sep = t.nodes.new("ShaderNodeSeparateColor")
    t.links.new(image["ORM"].outputs["Color"], sep.inputs[0])
    t.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    return m


def sheet(name):
    """A piece of the shrine's cloth sheet: (across, down) it to the picture's own shares."""
    x0, y0, x1, y1 = json.load(open(os.path.join(ART, "layout.json")))[name]
    return lambda u, v: (x0 + (x1 - x0) * u, 1 - (y0 + (y1 - y0) * v))


def gate_strip():
    """The written strip nailed to the gate's left-hand post, big enough to read: it has the
    square of nine on it."""
    b = Batch("strip")
    wide, long, top = 0.142, 0.62, 1.53

    def at(u, v):
        x = (u - 0.5) * wide
        loose = 0.02 * max(0, v - 0.7) ** 1.5 * 6 * (0.6 + 0.4 * math.sin(u * 4))
        wave = 0.004 * (1 + noise.noise(Vector((x * 18, v * 9, 3)))) + 0.003 * (1 + math.sin(v * 21 + u * 2))
        return (-POST + x + 0.006 * math.sin(v * 3), -0.07 - wave - loose, top - long * v)
    b.grid(cloth_skin(), at, 8, 44, uv=sheet("strip_2"))
    return joined(b, "shrine_rite_strip")


def cloths():
    """The red cloth over the altar's front, nailed along its top; and the same, let go."""
    skin = cloth_skin()
    share = sheet("wall")
    wide, high = 0.47, 0.42

    def hung(u, v):
        x = (u - 0.5) * wide
        sag = 0.011 * abs(math.sin(u * math.pi * 3)) * (1 - v) ** 2
        fold = 0.006 * math.sin(x * 40 + 1.7 * math.sin(v * 4)) * (0.25 + v) + 0.004 * noise.noise(Vector((x * 14, v * 7, 2)))
        # Something behind it stands out a little.
        lump = 0.017 * math.exp(-((x + 0.03) / 0.09) ** 2 - ((v - 0.78) / 0.15) ** 2)
        return (x + 0.004 * noise.noise(Vector((v * 8, 2, 1))) * v, -0.2135 - abs(fold) - lump, 0.452 - high * v - sag)

    def fallen(u, v):
        # In a heap on the ground before it, its upper edge folded over on itself.
        x = (u - 0.5) * wide * (0.94 + 0.05 * math.sin(v * 9))
        y = -0.27 - 0.29 * v ** 0.9 + 0.03 * math.sin(u * 5 + v * 4)
        ridge = abs(noise.noise(Vector((u * 5.2, v * 4.6, 3)))) * 0.075 + abs(noise.noise(Vector((u * 13, v * 11, 7)))) * 0.022
        lie = min(1, 5 * min(u, 1 - u, v, 1 - v))
        return (x + 0.03 * noise.noise(Vector((v * 5, u * 3, 9))), y, 0.006 + ridge * (0.25 + 0.75 * lie))
    out = []
    for name, fn, n in (("cloth", hung, 34), ("fallen", fallen, 44)):
        b = Batch(name)
        b.grid(skin, fn, n, n, uv=share)
        out.append(joined(b, f"shrine_rite_{name}"))
    return out


# ------------------------------------------------------------------ what is in it
def shell(b, w, d, h, r, xf, lid=False, floor=0.0):
    """A pressed tin tray, its corners round and its rim rolled: open upward, or a lid."""
    corners = []
    for cx, cy, q in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for k in range(7):
            a = (q + k / 6) * math.pi / 2
            corners.append((cx * (w / 2 - r) + r * math.cos(a), cy * (d / 2 - r) + r * math.sin(a), math.cos(a), math.sin(a)))
    n = len(corners)
    # (inward from the wall, height): over the outside, round the rim, down the inside.
    prof = [(0.010, 0), (0.0035, 0.0004), (0.0008, 0.003), (0, 0.008), (0, h - 0.004), (-0.0016, h - 0.002), (-0.0012, h), (0.0006, h + 0.0004), (0.0016, h - 0.002), (0.0014, 0.006), (0.005, 0.0018), (0.011, 0.0014)]
    verts, uvs, faces = [], [], []
    for inward, z in prof:
        for x, y, nx, ny in corners:
            verts.append((x - nx * inward, y - ny * inward, z))
            uvs.append((5 + x, 5 + y + z))
    for i in range(len(prof) - 1):
        for j in range(n):
            k = (j + 1) % n
            faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    b.add(enamel_m, verts, faces, uvs, xf=xf)
    for row, z, flip in ((0, 0.0, True), (len(prof) - 1, 0.0014, False)):
        # Flat faces as grids of rings, the outside of the lid with its cross.
        rings, m = [], 7
        for s in np.linspace(1, 0.02, m):
            for x, y, nx, ny in corners:
                inward = prof[row][0]
                bulge = (0.0012 if lid and flip else 0) * (1 - s * s)
                rings.append(((x - nx * inward) * s, (y - ny * inward) * s, z - bulge))
        quads = []
        for i in range(m - 1):
            for j in range(n):
                k = (j + 1) % n
                q = (i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j)
                quads.append(q[::-1] if flip else q)
        off = 0 if lid and flip else 5
        b.add(enamel_m, rings, quads, [(p[0] + off, p[1] + off) for p in rings], xf=xf)


def tin():
    b = Batch("tin")
    w, d, h = 0.196, 0.128, 0.044
    base = Matrix.Translation((-0.015, -0.055, 0.126)) @ Matrix.Rotation(0.2, 4, "Z")
    shell(b, w, d, h, 0.017, base)
    # The lid stands open on its hinge, leaning back.
    hinge = base @ Matrix.Translation((0, d / 2 + 0.001, h)) @ Matrix.Rotation(-1.85, 4, "X") @ Matrix.Translation((0, -d / 2, 0.0)) @ Matrix.Translation((0, 0, 0.013)) @ Matrix.Rotation(math.pi, 4, "Y")
    shell(b, w + 0.003, d + 0.003, 0.013, 0.018, hinge, lid=True)
    for x in (-0.05, 0.05):
        b.tube(iron_m, [base @ Vector((x - 0.013, d / 2 + 0.002, h)), base @ Vector((x + 0.013, d / 2 + 0.002, h))], 0.0022, sides=8, cap_end=True)
    b.box(iron_m, (0.018, 0.0035, 0.014), (0, -d / 2 - 0.0015, h - 0.009), xf=base, chamfer=0.0008)
    return b


def page():
    """One leaf of his book, folded once; on it a match with thread round it, and a lock of hair."""
    b = Batch("page")
    base = Matrix.Translation((-0.015, -0.055, 0.126)) @ Matrix.Rotation(0.2, 4, "Z") @ Matrix.Translation((0.004, 0.006, 0.004)) @ Matrix.Rotation(-0.07, 4, "Z")
    w, d = 0.158, 0.104

    def leaf(u, v, upper):
        x, y = (u - 0.5) * w, (v - 0.5) * d
        lift = 0.011 * (1 - v) ** 1.6 + 0.0015 * noise.noise(Vector((u * 5, v * 4, 1))) if upper else 0.0
        curl = 0.004 * max(0, u - 0.75) ** 2 * 16 if upper else 0
        return (x, y, 0.0012 + lift + curl + 0.0008 * noise.noise(Vector((u * 7, v * 6, 4 + upper))))
    b.grid(paper_m, lambda u, v: leaf(u, v, 0), 18, 14, uv=lambda u, v: (u, 0.5 * v), xf=base)
    b.grid(paper_m, lambda u, v: leaf(u, v, 1), 18, 14, uv=lambda u, v: (u, 1 - 0.5 * v), xf=base)
    stick = base @ Matrix.Translation((0.03, 0.026, 0.0085)) @ Matrix.Rotation(0.42, 4, "Z")
    b.tube(twig_m, [stick @ Vector((x, 0, 0.0006 * math.sin(x * 60))) for x in np.linspace(-0.026, 0.024, 7)], 0.00135, sides=4, v0=0, v1=1)
    b.lathe(char_m, [(0.0009, 0), (0.0021, 0.0014), (0.0024, 0.0032), (0.0015, 0.0052), (0.0002, 0.0058)], xf=stick @ Matrix.Translation((0.0235, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), segments=10)
    b.tube(thread_m, [stick @ Vector((0.004 + 0.012 * i / 90, 0.0021 * math.cos(i / 90 * math.tau * 8), 0.0021 * math.sin(i / 90 * math.tau * 8))) for i in range(91)], 0.0006, sides=4, v0=0, v1=16)
    # A lock of hair, tied with the same red cord.
    rng = np.random.default_rng(5)
    for _ in range(120):
        a, q = rng.uniform(0, math.tau), math.sqrt(rng.random()) * 0.0062
        oy, oz = q * math.cos(a), q * math.sin(a)
        loose = rng.normal(0, 1, 2)
        pts = []
        for t in np.linspace(0, 1, 13):
            s = abs(t - 0.24)
            open_ = 0.55 + 2.3 * s ** 1.3
            x = -0.074 + 0.148 * t
            curve = 0.021 * math.sin(t * 2.7) - 0.012 * t * t
            pts.append(base @ Vector((x, -0.02 + curve + oy * open_ + 0.0035 * loose[0] * s, 0.0235 + max(-0.005, oz * open_ * 0.75) + 0.0015 * loose[1] * s)))
        b.tube(hair_m, pts, [0.00042] * 12 + [0.00015], sides=3, v0=0, v1=1)
    ring = base @ Matrix.Translation((-0.0385, -0.0065, 0.0235))
    turns = [ring @ Vector((0.0085 * (i / 130 - 0.5), 0.0058 * math.cos(i / 130 * math.tau * 6), 0.0052 * math.sin(i / 130 * math.tau * 6))) for i in range(131)]
    b.tube(thread_m, turns, 0.00085, sides=5, v0=0, v1=30)
    b.tube(thread_m, [turns[-1], turns[-1] + Vector((0.006, -0.012, 0.004)), turns[-1] + Vector((0.004, -0.028, -0.001)), turns[-1] + Vector((0.013, -0.04, -0.002))], 0.0008, sides=5, v0=0, v1=6)
    return b


# ------------------------------------------------------------------ making it
def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def look_at(tag, views, lights, res=(900, 700), samples=24):
    scene.cycles.samples = samples if not QUICK else 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.world.use_nodes = True
    back = scene.world.node_tree.nodes["Background"].inputs
    back[0].default_value, back[1].default_value = (0.5, 0.6, 1, 1), 0.02
    scene.view_settings.view_transform = "AgX"
    lamps = []
    for x, y, z, power in lights:
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
        lamp.data.energy, lamp.data.shadow_soft_size, lamp.data.color = power, 0.03, (1, 0.66, 0.38)
        lamp.location = (x, y, z)
        coll.objects.link(lamp)
        lamps.append(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_start = 0.01
    coll.objects.link(cam)
    scene.camera = cam
    for name, eye, at, lens in views:
        cam.location, cam.data.lens = eye, lens
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(LOOK, f"rite_{tag}_{name}.png")
        bpy.ops.render.render(write_still=True)
    for o in (*lamps, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def write(name, objects):
    alone(*objects)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                              export_animations=False, export_image_format="AUTO", export_image_quality=94, export_vertex_color="NONE")
    print("wrote", path, os.path.getsize(path), "triangles", sum(tris(o) for o in objects if o.type == "MESH"))


def apart(low, places, name):
    """The baked `low` cut into one object for each of `places`, whichever each face is nearest."""
    out = []
    for i, at_ in enumerate(places):
        one = low.copy()
        one.data = low.data.copy()
        one.name = one.data.name = f"{name}_{i}"
        coll.objects.link(one)
        near = [min(range(len(places)), key=lambda k: (f.center.x - places[k].x) ** 2 + (f.center.y - places[k].y) ** 2) != i for f in one.data.polygons]
        bm = bmesh.new()
        bm.from_mesh(one.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f, other in zip(bm.faces, near) if other], context="FACES")
        bm.to_mesh(one.data)
        bm.free()
        out.append(one)
    return out


def mark(name, p):
    e = bpy.data.objects.new(name, None)
    e.location = p
    coll.objects.link(e)
    return e


SIZE = 1024 if QUICK else 2048
FULL = 10 ** 9
made = []


def lay(o, count, size, cage, reach, turn=None):
    low = bake(o, count, size, QUICK, "shrine_rite", cage, reach)
    o.hide_render = True
    low.hide_render = True
    if turn is not None:
        low.data.transform(Matrix.Translation(-turn))
        low.matrix_world = Matrix.Translation(turn)
    made.append(low)


LOW = (0, -2.6, 1.5)
if PART == "gate":
    still, swings = joined(gate_fixed(), "gate"), joined(hurdle(), "hurdle")
    knots = []
    for k, z in enumerate(KNOTS):
        b = Batch(f"knot_{k}")
        wound(b, (POST - 0.052, -0.002, z), 0.128, 0.081, 7, 0.0046, 71 + k)
        knots.append(joined(b, f"knot_{k}"))
    print("gate", tris(still), "hurdle", tris(swings))
    made.append(gate_strip())
    if LOOK:
        look_at("gate", [("far", (0.3, -3.4, 1.55), (0, 0, 0.9), 30), ("near", (0.45, -1.2, 1.5), (0.4, 0, 1.0), 30)], [(0.5, -2.0, 1.3, 130), (-1.2, -2.6, 1.6, 90)])
        sys.exit(0)
    lay(still, 26000, SIZE, 0.004, 0.012)
    lay(swings, 16000, SIZE, 0.003, 0.009, HINGE)
    for o in knots:
        lay(o, 4200, 512, 0.0012, 0.004)
elif PART == "stand":
    body = joined(altar(), "altar")
    b, wicks = candles()
    lights_ = joined(b, "candles")
    print("altar", tris(body), "candles", tris(lights_))
    if LOOK:
        flags = cloths()
        flags[1].hide_render = True
        inside, leaf_ = joined(tin(), "tin"), joined(page(), "page")
        lamps = [(0.45, -1.1, 1.35, 34), (-0.7, -0.9, 1.1, 16)]
        look_at("stand", [("player", (0.0, -0.95, 1.5), (0, 0, 0.5), 32), ("board", (0, -0.5, 1.2), (0, 0.0, 0.6), 42)], lamps)
        flags[0].hide_render, flags[1].hide_render = True, False
        look_at("stand", [("open", (0.12, -1.0, 0.85), (0, -0.1, 0.24), 38), ("tin", (0.02, -0.42, 0.42), (-0.01, -0.05, 0.14), 40)], [(0.3, -0.8, 0.8, 20), (-0.4, -0.7, 0.5, 9)])
        sys.exit(0)
    lights_.hide_render = True
    lay(body, 26000, SIZE, 0.0025, 0.008)
    lights_.hide_render = False
    lay(lights_, 11000, SIZE // 2, 0.0008, 0.003)
    made += apart(made.pop(), [on_board(*spot) for spot in HOLDERS], "shrine_rite_candle")
    made += cloths()
    made += [mark(f"shrine_rite_wick_{i}", p) for i, p in enumerate(wicks)]
elif PART == "tin":
    a, c = joined(tin(), "tin"), joined(page(), "page")
    print("tin", tris(a), "page", tris(c))
    lay(a, FULL, SIZE // 2, 0.0005, 0.002)
    lay(c, FULL, SIZE // 2, 0.0005, 0.002)

write(f"rite_{PART}", made)
