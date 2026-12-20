"""Uncle Sok's coffin: thick old boards, put together by a village carpenter.

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-old-coffin.py
    node tools/optimize-assets.mjs ep1/old_coffin.glb

Stands in for the bright gilt coffin of funeral_under.py, at the same size and the same
place, so that the cloths, garlands, thread and lid hinge all still fit it. The user,
December 2026: more detail and more real, but not too fancy. So no carving, no gold and no
brass: three boards to a side, pegged at the corners, held by cleats and hand-made nails,
with rope to lift it by. What there is to look at is what has happened to it: black lacquer
worn through along the edges, splits, dents, rust under the nails, damp climbing from the
foot, something that ran out of the lowest joint, dust and incense ash on the lid, and
a few nails of the lid standing a little too high.

Worked out by Cycles and baked on to a lighter copy. Two objects come out,
`old_coffin_body` and `old_coffin_lid`, one texture set each.

Blender metres about the coffin's middle on the ground: long axis X, head at -X, and the
mourners stand at -Y.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, bake, joined, start, surface  # noqa: E402
from shrine_craft import Batch, frame  # noqa: E402

OUT = os.path.join(ROOT, "public/assets/ep1/old_coffin.glb")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
SIZE = 1024 if QUICK else 3072

L, W, H = 2.0, 0.62, 0.48
Z0 = 0.439                 # the body's foot, on the bier's cloth
ZL = Z0 + H                # the lid's foot
RNG = np.random.default_rng(1932)

scene = start()
coll = scene.collection

# ------------------------------------------------------------- what holds it together
PLINTH, RIM = 0.07, 0.036
# The krama hangs over x -0.75..-0.41 in front: nothing stands proud of the boards there.
CLEATS = (-0.865, 0.0, 0.865)
JOINTS = (Z0 + 0.168, Z0 + 0.327)      # between the three boards of a side
ROWS = (Z0 + 0.118, Z0 + 0.247, Z0 + 0.388)
NAILS = [(x + float(RNG.normal(0, 0.006)), z + float(RNG.normal(0, 0.006))) for x in CLEATS for z in ROWS]
PLINTH_NAILS = [(x, Z0 + 0.036 + float(RNG.normal(0, 0.004))) for x in (-0.93, -0.47, 0.02, 0.5, 0.94)]
HANDLES = (-0.3, 0.3)


# ------------------------------------------------------------------ stains painted by hand
MAP_W, MAP_H = 2200, 560               # 1000 px to the metre, x -1.1..1.1, z Z0-0.02..Z0+0.54
TOP_W, TOP_H = 2200, 800               # the lid from above, x -1.1..1.1, y -0.4..0.4


def blur(a, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / max(r, 0.5)) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda row: np.convolve(row, k, mode="same"), axis, a)
    return a


def wander(n, rough, rng):
    """A slow random line of `n` samples, about -1..1."""
    at = rng.normal(0, 1, max(4, int(n / rough) + 3))
    return np.interp(np.arange(n) / rough, np.arange(len(at)), at)


def run_down(layer, x, z, length, width, rng, strength=1.0, bulb=1.0):
    """A drip: narrow, wavering, ending in a fuller drop. Pixels, z upward."""
    n = max(4, int(length))
    side = np.cumsum(rng.normal(0, 0.16, n)) * 0.6
    for k in range(n):
        t = k / n
        w = width * (0.75 + 0.25 * math.sin(k * 0.11)) * (1 - 0.35 * t) * (bulb if t > 0.93 else 1)
        row = int(z - k)
        if not 0 <= row < layer.shape[0]:
            break
        a, b = int(x + side[k] - w * 1.5), int(x + side[k] + w * 1.5) + 1
        a, b = max(a, 0), min(b, layer.shape[1])
        if a >= b:
            continue
        d = (np.arange(a, b) - x - side[k]) / max(w, 0.6)
        layer[row, a:b] = np.maximum(layer[row, a:b], strength * np.clip(1.15 - d * d, 0, 1) * (1 - 0.45 * t))


def side_stains():
    """Red: rust. Green: what ran out, and the damp. Blue: bare scratches. (z runs up)"""
    rng = np.random.default_rng(7)
    rust, wet, bare = (np.zeros((MAP_H, MAP_W), np.float32) for _ in range(3))

    def px(x, z):
        return (x + 1.1) * 1000, (z - Z0 + 0.02) * 1000

    for x, z in NAILS + PLINTH_NAILS:
        u, v = px(x, z)
        for _ in range(int(rng.integers(1, 4))):
            run_down(rust, u + rng.normal(0, 3), v, rng.uniform(18, 88), rng.uniform(2.2, 5.5), rng, rng.uniform(0.45, 1))
        yy, xx = np.mgrid[:MAP_H, max(0, int(u) - 26):int(u) + 27]
        rust[:, max(0, int(u) - 26):int(u) + 27] = np.maximum(
            rust[:, max(0, int(u) - 26):int(u) + 27], np.exp(-((xx - u) ** 2 + (yy - v) ** 2) / 120) * 0.95)
    rust = np.clip(blur(rust, 1.2), 0, 1)
    # Damp has climbed from the foot and dried, climbed and dried, leaving its edges.
    z = np.arange(MAP_H)[:, None]
    for level, height, power in ((1, 92, 0.55), (2, 62, 0.75), (3, 140, 0.3)):
        line = 20 + height + wander(MAP_W, 90, rng) * 17 + wander(MAP_W, 21, rng) * 6
        under = np.clip((line - z) / 5, 0, 1)
        rim = np.exp(-((z - line + 3) / 3.4) ** 2)
        wet = np.maximum(wet, under * 0.2 * power + rim * 0.34 * power)
    # The lowest joint leaked, over the pool on the mat.
    joint = (JOINTS[0] - Z0 + 0.02) * 1000
    for x in (0.12, 0.17, 0.21, 0.29, 0.335, 0.35, 0.37, 0.46, 0.55, 0.585, 0.69):
        run_down(wet, (x + 1.1) * 1000 + rng.normal(0, 4), joint + 1, rng.uniform(50, 178), rng.uniform(2.6, 7.5), rng, 1.0, 1.5)
    for x in (0.31, 0.36, 0.4):
        run_down(wet, (x + 1.1) * 1000, joint + 1, 190, rng.uniform(8, 12), rng, 1.0)
    span = np.exp(-((np.arange(MAP_W) - 1450) / 210) ** 4)
    seam = np.exp(-((z - joint) / 4.5) ** 2) * (0.75 + 0.25 * np.clip(wander(MAP_W, 14, rng), -1, 1)) * span
    wet = np.clip(np.maximum(blur(wet, 0.9), seam), 0, 1)
    # Four thin scratches under the rim, close together, all starting at the lid.
    for k, x in enumerate((0.236, 0.254, 0.2745, 0.2915)):
        n = (64, 96, 88, 52)[k]
        run_down(bare, (x + 1.1) * 1000, (ZL - RIM - Z0 + 0.018) * 1000, n, 1.0, rng, 0.8)
    for _ in range(46):
        x, zz, n = rng.uniform(40, MAP_W - 240), rng.uniform(40, 470), int(rng.uniform(30, 190))
        slope = rng.normal(0, 0.1)
        for k in range(n):
            r, c = int(zz + k * slope), int(x + k)
            if 0 <= r < MAP_H and c < MAP_W:
                bare[r, c] = max(bare[r, c], rng.uniform(0.25, 0.7) * math.sin(math.pi * k / n))
    return rust, wet, np.clip(blur(bare, 0.7) * 1.5, 0, 1)


def top_stains():
    """Red: rust. Green: burnt specks. Blue: incense ash lying in drifts. (y runs up)"""
    rng = np.random.default_rng(9)
    rust, burnt, ash = (np.zeros((TOP_H, TOP_W), np.float32) for _ in range(3))
    yy, xx = np.mgrid[:TOP_H, :TOP_W]
    for x, y in LID_NAILS:
        u, v = (x + 1.1) * 1000, (y + 0.4) * 1000
        d = (xx - u) ** 2 + ((yy - v) * 0.8 - np.sign(y) * 5) ** 2
        rust = np.maximum(rust, np.exp(-d / rng.uniform(60, 190)) * rng.uniform(0.6, 1))
    # Ash drifts down in flakes and lies thickest at the foot, where the sticks burn.
    for _ in range(900):
        u, v = rng.normal(1680, 230), rng.normal(280, 130)
        r, c, size = int(v), int(u), rng.uniform(0.7, 2.6)
        if 4 <= r < TOP_H - 5 and 4 <= c < TOP_W - 5:
            y, x = np.mgrid[-4:5, -4:5]
            a = rng.uniform(0, math.pi)
            along, across = x * math.cos(a) + y * math.sin(a), y * math.cos(a) - x * math.sin(a)
            flake = np.clip(1.4 - (along / size / 1.7) ** 2 - (across / size) ** 2, 0, 1) * rng.uniform(0.15, 0.75)
            ash[r - 4:r + 5, c - 4:c + 5] = np.maximum(ash[r - 4:r + 5, c - 4:c + 5], flake)
    for _ in range(26):
        u, v, r = rng.uniform(1300, 2000), rng.uniform(120, 520), rng.uniform(1.6, 4)
        burnt = np.maximum(burnt, np.clip(1.3 - ((xx - u) ** 2 + (yy - v) ** 2) / (r * r) / 2, 0, 1))
    return np.clip(rust, 0, 1), burnt, np.clip(blur(ash, 0.6), 0, 1)


def picture(name, layers):
    """Three grey layers as one picture the materials can read."""
    h, w = layers[0].shape
    img = bpy.data.images.new(name, w, h, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    out = np.ones((h, w, 4), np.float32)
    for k, layer in enumerate(layers):
        out[..., k] = layer
    img.pixels.foreach_set(out.ravel())
    img.pack()
    return img


WR, RISE, STAVES = W / 2 + 0.02, 0.15, 4
ZR = ZL + 0.05


def roof(t):
    """The bow of the lid: where the old one's gable was, so the krama still lies on it."""
    return t * WR * 0.985, RISE * (1 - abs(t) ** 1.5 * 0.985)


LID_NAILS = []
for side in (-1, 1):
    for b in range(STAVES):
        for x in (-0.978, 0.0, 0.978):
            for off in ((0.28, 0.74) if x else (0.5,)):
                y, _ = roof(side * (b + off) / STAVES)
                LID_NAILS.append((x + float(RNG.normal(0, 0.004)), y))
SIDE_MAP = picture("side_stains", side_stains())
TOP_MAP = picture("top_stains", top_stains())


# ------------------------------------------------------------------ surfaces
def stains(g, img, axes, lo, size):
    """`img` laid flat on the coffin by its own coordinates; its three layers apart."""
    parts = g.new("ShaderNodeSeparateXYZ")
    g.link(g.coords, parts.inputs[0])
    both = g.new("ShaderNodeCombineXYZ")
    for k in (0, 1):
        g.link(g.math("DIVIDE", g.math("SUBTRACT", parts.outputs[axes[k]], lo[k]), size[k]), both.inputs[k])
    n = g.new("ShaderNodeTexImage", extension="CLIP")
    n.image = img
    g.link(both.outputs[0], n.inputs["Vector"])
    s = g.new("ShaderNodeSeparateColor")
    g.link(n.outputs[0], s.inputs[0])
    return [s.outputs[k] for k in range(3)]


def facing(g, axis):
    """1 where the surface looks along `axis` (either way), 0 where it is turned aside."""
    geo = g.new("ShaderNodeNewGeometry")
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(geo.outputs["Normal"], sep.inputs[0])
    return g.ramp(g.math("ABSOLUTE", sep.outputs[axis]), 0.45, 0.8)


def grain_of(g, scale):
    """Sawn hardwood, each board cut from its own place in the log. The boards carry their
    number in their UVs (ten metres apart), so every one also has a tone of its own."""
    uv = g.new("ShaderNodeTexCoord").outputs["UV"]
    m = g.new("ShaderNodeMapping")
    g.link(uv, m.inputs["Vector"])
    m.inputs["Scale"].default_value = (scale * 0.8, scale, 1)
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(os.path.join(ROOT, "art-source/library/materials/teak_veneer/teak_veneer_BC.jpg"), check_existing=True)
    g.link(m.outputs[0], n.inputs["Vector"])
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(uv, sep.inputs[0])
    number = g.math("FLOOR", g.math("ADD", g.math("DIVIDE", sep.outputs[0], 10.0), 0.5))
    white = g.new("ShaderNodeTexWhiteNoise", noise_dimensions="1D")
    g.link(number, white.inputs["W"])
    fibre = g.new("ShaderNodeTexNoise")
    fm = g.new("ShaderNodeMapping")
    g.link(uv, fm.inputs["Vector"])
    fm.inputs["Scale"].default_value = (7, 210, 1)
    g.link(fm.outputs[0], fibre.inputs["Vector"])
    fibre.inputs["Scale"].default_value = 1
    fibre.inputs["Detail"].default_value = 5
    split = g.new("ShaderNodeTexNoise")
    sm = g.new("ShaderNodeMapping")
    g.link(uv, sm.inputs["Vector"])
    sm.inputs["Scale"].default_value = (1.5, 46, 1)
    g.link(sm.outputs[0], split.inputs["Vector"])
    split.inputs["Scale"].default_value = 1
    split.inputs["Detail"].default_value = 3
    return g.grey(n.outputs[0]), fibre.outputs["Fac"], split.outputs["Fac"], white.outputs["Value"]


def board(g, where="side", covered=1.0):
    """Hardwood under thin black lacquer: the lacquer gone along the edges and where hands
    and ropes rubbed, the wood below gone grey-brown, splits opening along the grain."""
    figure, fibre, split, tone = grain_of(g, 1.35)
    line = g.ramp(figure, 0.58, 0.34)                       # the dark rings of the log
    pale = g.mix(tone, (0.235, 0.138, 0.074), (0.15, 0.083, 0.044))
    wood = g.mix(g.math("MULTIPLY", line, 0.8), pale, (0.042, 0.021, 0.012))
    wood = g.mix(g.math("MULTIPLY", g.ramp(fibre, 0.42, 0.72), 0.5), wood, (0.06, 0.034, 0.021))
    wood = g.mix(g.math("MULTIPLY", g.ramp(g.noise(5, 5, 0.6, seed=61), 0.4, 0.75), 0.42), wood, (0.11, 0.088, 0.066))
    # What is left of the lacquer.
    rub = g.math("ADD", g.math("MULTIPLY", g.edge(0.007), 2.6), g.math("MULTIPLY", g.noise(3.1, 7, 0.62, (0.6, 1, 1), 71), 1.05))
    rub = g.math("ADD", rub, g.math("ADD", g.math("MULTIPLY", g.noise(34, 5, 0.7, (0.25, 1, 1), 73), 0.5), g.math("MULTIPLY", fibre, 0.34)))
    film = g.math("MULTIPLY", g.ramp(rub, 1.14, 1.03), covered)
    thin = g.ramp(rub, 0.78, 1.1)
    lacquer = g.mix(thin, (0.024, 0.0125, 0.008), (0.068, 0.033, 0.017))
    lacquer = g.mix(g.math("MULTIPLY", line, 0.6), lacquer, (0.013, 0.0075, 0.005))
    colour = g.mix(film, wood, lacquer)
    # Splits and pores.
    crack = g.ramp(split, 0.715, 0.735)
    pores = g.ramp(g.noise(170, 2, 0.5, (0.06, 1, 1), 8), 0.64, 0.72)
    colour = g.mix(g.math("MULTIPLY", pores, 0.5), colour, (0.014, 0.008, 0.006))
    colour = g.mix(crack, colour, (0.006, 0.004, 0.003))
    rough = g.math("ADD", g.ramp(film, 0, 1, 0.82, 0.4), g.math("MULTIPLY", g.noise(17, seed=17), 0.2))
    # Plane marks across, fibres along, the lacquer's own thickness, the splits cut in.
    tool = g.noise(26, 2, 0.4, (1, 0.35, 0.35), 19)
    height = g.math("ADD", g.math("MULTIPLY", figure, 0.28), g.math("MULTIPLY", fibre, 0.3))
    height = g.math("ADD", height, g.math("ADD", g.math("MULTIPLY", film, 0.34), g.math("MULTIPLY", tool, 0.7)))
    height = g.math("SUBTRACT", height, g.math("ADD", g.math("MULTIPLY", crack, 1.7), g.math("MULTIPLY", pores, 0.3)))
    if where == "side":
        rust, wet, bare = stains(g, SIDE_MAP, (0, 2), (-1.1, Z0 - 0.02), (2.2, 0.56))
        on = facing(g, 1)
        colour = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", bare, on), 0.9), colour, (0.3, 0.185, 0.105))
        height = g.math("SUBTRACT", height, g.math("MULTIPLY", bare, 0.9))
        damp = g.math("MULTIPLY", wet, on)
        colour = g.mix(g.ramp(damp, 0.02, 0.6, 0, 0.93), colour, (0.0155, 0.0058, 0.0042))
        rough = g.mix(g.ramp(damp, 0.4, 0.8), g.math("ADD", rough, 0.0), (0.27, 0.27, 0.27))
        height = g.math("ADD", height, g.math("MULTIPLY", g.ramp(damp, 0.45, 0.9), 0.5))
        colour = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", rust, on), 0.78), colour, (0.145, 0.044, 0.012))
    if where == "top":
        rust, burnt, ash = stains(g, TOP_MAP, (0, 1), (-1.1, -0.4), (2.2, 0.8))
        colour = g.mix(g.math("MULTIPLY", rust, 0.7), colour, (0.13, 0.04, 0.012))
        colour = g.mix(burnt, colour, (0.006, 0.005, 0.004))
        height = g.math("SUBTRACT", height, g.math("MULTIPLY", burnt, 0.8))
    if not isinstance(rough, (int, float)) and rough.type == "RGBA":
        rough = g.grey(rough)
    c, r, me = aged(g, colour, rough, 0.0, 0.62 if where == "top" else 0.4)
    if where == "top":
        c = g.mix(g.math("MULTIPLY", ash, 0.8), c, (0.21, 0.195, 0.175))
        height = g.math("ADD", height, g.math("MULTIPLY", ash, 0.6))
    return c, r, me, height, 0.0011


def end_grain(g, light=0.0):
    """Where a board or a peg was cut across: rings, and checks opening from the heart."""
    ring = g.noise(95, 2, 0.5, (1, 1.8, 0.5), 23)
    check = g.ramp(g.noise(40, 3, 0.6, (1, 0.5, 2.6), 29), 0.68, 0.71)
    c = g.mix(g.ramp(ring, 0.35, 0.65), (0.085 + light, 0.05 + light * 0.6, 0.029 + light * 0.34), (0.03, 0.017, 0.011))
    c = g.mix(check, c, (0.006, 0.004, 0.003))
    c, r, me = aged(g, c, 0.86, 0.0, 0.3)
    return c, r, me, g.math("SUBTRACT", g.math("MULTIPLY", ring, 0.5), check), 0.0012


def iron(g):
    """Hand-made nails: scale nearly black, rust breaking through it."""
    rot = g.ramp(g.math("ADD", g.noise(70, 5, 0.7, seed=33), g.math("MULTIPLY", g.edge(0.002), 0.4)), 0.46, 0.66)
    c = g.mix(rot, (0.026, 0.021, 0.019), g.mix(g.noise(150, seed=35), (0.2, 0.062, 0.018), (0.085, 0.027, 0.011)))
    c, r, me = aged(g, c, g.ramp(rot, 0, 1, 0.5, 0.92), g.ramp(rot, 0, 1, 0.75, 0.0), 0.12)
    return c, r, me, g.noise(220, 4, 0.7, seed=37), 0.0006


def hemp(g):
    """Palm-fibre rope, black with handling on the part that is held."""
    uv = g.new("ShaderNodeTexCoord").outputs["UV"]
    n = g.new("ShaderNodeTexNoise")
    m = g.new("ShaderNodeMapping")
    g.link(uv, m.inputs["Vector"])
    m.inputs["Scale"].default_value = (16, 30, 1)
    m.inputs["Rotation"].default_value = (0, 0, 0.5)
    g.link(m.outputs[0], n.inputs["Vector"])
    n.inputs["Scale"].default_value = 1
    fibre = n.outputs["Fac"]
    c = g.mix(g.ramp(fibre, 0.3, 0.7), (0.075, 0.046, 0.025), (0.265, 0.185, 0.11))
    c = g.mix(g.ramp(g.noise(18, seed=53), 0.4, 0.7, 0.1, 0.66), c, (0.05, 0.033, 0.021))
    c, r, me = aged(g, c, 0.94, 0.0, 0.2)
    return c, r, me, fibre, 0.0012


side_m = surface("M_board", board)
plain_m = surface("M_board_plain", lambda g: board(g, "plain"))
rail_m = surface("M_board_rail", lambda g: board(g, "side", 1.0))
top_m = surface("M_board_top", lambda g: board(g, "top"))
cut_m = surface("M_end_grain", end_grain)
peg_m = surface("M_peg", lambda g: end_grain(g, 0.05))
iron_m = surface("M_iron", iron)
rope_m = surface("M_rope", hemp)


# ------------------------------------------------------------------ the carpenter's parts
BOARDS = [0]


def plank(batch, mat, length, height, thick, xf, r=0.0035, step=0.014, wave=0.0014, bites=0, rows=10, flat=False):
    """One board with its grain along local x, its face at local z 0 and its body behind.
    The edges were planed by eye (`wave`) and have been knocked (`bites`)."""
    BOARDS[0] += 1
    number = BOARDS[0]
    rng = np.random.default_rng(1000 + number)
    n = max(4, int(length / step))
    seed = Vector((number * 7.3, number * 2.1, 0))
    # The section, from the back of the lower edge round the face to the back of the upper.
    section = [(-height / 2, -thick)]
    corner = [(1 - math.cos(a), 1 - math.sin(a)) for a in np.linspace(0, math.pi / 2, 4)]
    section += [(-height / 2 + r * a, -r * b) for a, b in corner]
    section += [(y, 0.0) for y in np.linspace(-height / 2 + r, height / 2 - r, rows + 1)[1:-1]]
    section += [(height / 2 - r * a, -r * b) for a, b in reversed(corner)]
    section += [(height / 2, -thick)]
    knocks = [(rng.uniform(-length / 2, length / 2), rng.choice((-1, 1)), rng.uniform(0.006, 0.02), rng.uniform(0.002, 0.0048)) for _ in range(bites)]
    verts, faces, uvs = [], [], []
    m = len(section)
    for i in range(n + 1):
        x = -length / 2 + length * i / n
        for y, z in section:
            side = math.copysign(1, y)
            edge = max(0.0, 1 - (height / 2 - abs(y)) / 0.012)
            p = Vector((x * 5, side * 3 + 0.5, 0)) + seed
            yy = y - side * edge * wave * (0.6 + noise.noise(p))
            zz = z
            if z > -thick + 1e-6:
                zz += wave * 0.75 * (noise.noise(Vector((x * 2.2, y * 9, 4)) + seed) - 0.35) * (0 if flat else 1)
                zz += wave * 0.4 * noise.noise(Vector((x * 14, y * 30, 9)) + seed) * (0 if flat else 1)
                for kx, ks, kw, kd in knocks:
                    if ks == side:
                        hit = math.exp(-((x - kx) / kw) ** 2) * max(0.0, 1 - (height / 2 - abs(y)) / 0.011)
                        zz -= kd * hit
                        yy -= side * kd * hit * 0.8
            verts.append((x, yy, zz))
            uvs.append((x + 10 * number, y + number * 0.377 + (z if abs(y) > height / 2 - 1e-6 else 0)))
    for i in range(n):
        for j in range(m - 1):
            a = i * m + j
            faces.append((a, a + m, a + m + 1, a + 1))
        faces.append((i * m + m - 1, (i + 1) * m + m - 1, (i + 1) * m, i * m))
    batch.add(mat, verts, faces, uvs, smooth=True, xf=xf)
    # The cut ends, dished a little where the saw tore.
    for end in (0, n):
        ring = verts[end * m:(end + 1) * m]
        mid = (ring[0][0] - math.copysign(0.0012, ring[0][0]), sum(p[1] for p in ring) / m, -thick / 2)
        cap = [((a + 1) % m, a, m) if end else (a, (a + 1) % m, m) for a in range(m)]
        batch.add(cut_m, ring + [mid], cap, [(p[1], p[2]) for p in ring] + [(0, 0)], smooth=False, xf=xf)


def nail(batch, p, out, proud=0.0, size=0.0068):
    """A forged nail: a four-sided head, never quite square on, its shank showing if it has risen."""
    out = Vector(out).normalized()
    lean = Vector(RNG.normal(0, 0.09 + proud * 9, 3))
    way = (out + lean).normalized()
    stand = Matrix.Translation(Vector(p) + way * proud) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(RNG.uniform(0, 1.5), 4, "Z")
    s = size * RNG.uniform(0.9, 1.15)
    flat = [s * RNG.uniform(0.92, 1.08) for _ in range(5)]
    batch.lathe(iron_m, [(s * 0.86, -0.0004), (s, 0.0005), (s * 0.95, 0.0014), (s * 0.5, 0.0032), (s * 0.12, 0.0039)], xf=stand, segments=20,
                radial=lambda a, h: (flat[int(a / math.tau * 4) % 4] / s) / max(abs(math.cos(a)), abs(math.sin(a))) ** 0.55)
    if proud > 0.001:
        batch.tube(iron_m, [tuple(Vector(p) - way * 0.006), tuple(Vector(p) + way * proud)], s * 0.36, sides=4, smooth=False)


def peg(batch, p, out, size=0.0078):
    """A wooden peg driven through, its end cut off nearly flush and since dried smaller."""
    stand = Matrix.Translation(Vector(p)) @ Vector(out).to_track_quat("Z", "Y").to_matrix().to_4x4()
    wobble = RNG.uniform(0, 6)
    high = RNG.uniform(0.0006, 0.0022)
    batch.lathe(peg_m, [(size, -0.004), (size, high * 0.6), (size * 0.9, high), (0.0, high * 1.1)], xf=stand, segments=18,
                radial=lambda a, h: 1 + 0.06 * math.sin(a * 3 + wobble))
    # The bored hole it no longer fills.
    batch.lathe(cut_m, [(size * 1.02, -0.003), (size * 1.24, 0.0004)], xf=stand, segments=18, cap=False)


def twisted(batch, path, radius, turns_per_metre=38, strands=3):
    """Laid rope: three strands wound about `path`."""
    pts = [Vector(p) for p in path]
    total, at = 0.0, [0.0]
    for a, b in zip(pts, pts[1:]):
        total += (b - a).length
        at.append(total)
    tangent = [(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(len(pts))]
    side = tangent[0].cross(Vector((0.3, 0.2, 1))).normalized()
    sides = []
    for i in range(len(pts)):
        if i:
            side = (tangent[i - 1].rotation_difference(tangent[i]) @ side).normalized()
        sides.append((side.copy(), tangent[i].cross(side).normalized()))
    for k in range(strands):
        line = []
        for i, p in enumerate(pts):
            a = at[i] * turns_per_metre * math.tau / strands + k * math.tau / strands
            line.append(tuple(p + (sides[i][0] * math.cos(a) + sides[i][1] * math.sin(a)) * radius * 0.54))
        batch.tube(rope_m, line, radius * 0.56, sides=9, tile=0.05, cap_end=True)


def rope_handle(batch, at, along, out):
    """A loop of rope through two bored holes, hanging as it was let go."""
    at, along, out = Vector(at), Vector(along), Vector(out)
    half, drop = 0.074, 0.078 * RNG.uniform(0.92, 1.1)
    skew = RNG.normal(0, 0.008)
    path = []
    for t in np.linspace(0, 1, 110):
        a = math.pi * t
        x = -half * math.copysign(abs(math.cos(a)) ** 0.7, math.cos(a))
        away = 0.0135 * min(1.0, math.sin(a) * 3.4) - 0.014 * max(0.0, 1 - math.sin(a) * 4.2)
        path.append(tuple(at + along * (x + skew * math.sin(a)) + out * away + Vector((0, 0, -drop * math.sin(a) ** 0.8 * (1 + 0.06 * math.cos(a))))))
    twisted(batch, path, 0.0088)
    for s in (-1, 1):
        stand = Matrix.Translation(at + along * half * s + out * 0.0002) @ out.to_track_quat("Z", "Y").to_matrix().to_4x4()
        batch.lathe(cut_m, [(0.0005, -0.009), (0.0118, -0.008), (0.0122, -0.001), (0.0136, 0.0006)], xf=stand, segments=22, cap=False)


# ------------------------------------------------------------------ the body
def build_body():
    body = Batch("body")
    tw = 0.035
    heights = ((Z0, JOINTS[0]), (JOINTS[0], JOINTS[1]), (JOINTS[1], ZL))
    for side in (-1, 1):
        face = ((-side, 0, 0), (0, 0, 1), (0, side, 0))
        for k, (a, b) in enumerate(heights):
            # No two boards are quite flush.
            back = 0.0004 + 0.0011 * ((k + (side > 0)) % 3)
            plank(body, side_m, L, b - a - 0.0012, tw, frame((0, side * (W / 2 - back), (a + b) / 2), *face), bites=3, rows=12)
        ends = ((0, side, 0), (0, 0, 1), (side, 0, 0))
        for k, (a, b) in enumerate(heights):
            plank(body, plain_m, W - 2 * tw + 0.002, b - a - 0.0012, tw, frame((side * (L / 2 - 0.0026), 0, (a + b) / 2), *ends), bites=1)
            for y in (-1, 1):
                for up in (0.28, 0.72):
                    peg(body, (side * (L / 2 - tw * 0.52), y * (W / 2 - 0.001), a + (b - a) * up), (0, y, 0))
    body.box(plain_m, (L - 2 * tw, W - 2 * tw, 0.03), (0, 0, Z0 + 0.015))
    # A skirting round the foot and a rail under the lid, both nailed on.
    for side in (-1, 1):
        for z, high, proud in ((Z0 + PLINTH / 2, PLINTH, 0.0225), (ZL - RIM / 2, RIM, 0.0125)):
            plank(body, rail_m, L + 2 * proud, high, proud + 0.004,
                  frame((0, side * (W / 2 + proud), z), (-side, 0, 0), (0, 0, 1), (0, side, 0)), r=0.006, bites=4, rows=6)
            plank(body, plain_m, W - 0.002, high, proud + 0.004,
                  frame((side * (L / 2 + proud), 0, z), (0, side, 0), (0, 0, 1), (side, 0, 0)), r=0.006, bites=2, rows=6)
        for x, z in PLINTH_NAILS:
            nail(body, (x, side * (W / 2 + 0.0222), z), (0, side, 0))
        for x in (-0.95, -0.36, 0.24, 0.95):
            nail(body, (x, side * (W / 2 + 0.0122), ZL - RIM / 2), (0, side, 0), size=0.0055)
        # Cleats down the boards.
        low, top = Z0 + PLINTH + 0.001, ZL - RIM - 0.001
        for x in CLEATS:
            plank(body, side_m, top - low, 0.078, 0.02,
                  frame((x, side * (W / 2 + 0.0155), (low + top) / 2), (0, 0, side), (1, 0, 0), (0, side, 0)), r=0.004, wave=0.0008, bites=2, rows=7)
        for x, z in NAILS:
            nail(body, (x, side * (W / 2 + 0.0152), z), (0, side, 0), 0.0032 if RNG.random() < 0.2 else 0)
        for y in (-0.2, 0.2):
            plank(body, plain_m, top - low, 0.066, 0.02,
                  frame((side * (L / 2 + 0.0125), y, (low + top) / 2), (0, 0, -side), (0, 1, 0), (side, 0, 0)), r=0.004, wave=0.0008, bites=1, rows=6)
            for z in ROWS:
                nail(body, (side * (L / 2 + 0.0122), y + RNG.normal(0, 0.005), z), (side, 0, 0))
        for x in HANDLES:
            rope_handle(body, (x, side * W / 2, Z0 + 0.292), (1, 0, 0), (0, side, 0))
        rope_handle(body, (side * (L / 2 - 0.002), 0, Z0 + 0.292), (0, 1, 0), (side, 0, 0))
    return body


# ------------------------------------------------------------------ the lid
def build_lid():
    lid = Batch("lid")
    # A dark rebate closes the gap, then a frame of four heavy rails.
    lid.box(plain_m, (L + 0.044, W + 0.044, 0.012), (0, 0, ZL + 0.006), chamfer=0.002)
    ex, ey, high = L / 2 + 0.034, W / 2 + 0.034, 0.047
    z = ZL + 0.0035 + high / 2
    for side in (-1, 1):
        plank(lid, rail_m, 2 * ex, high, 0.052, frame((0, side * ey, z), (-side, 0, 0), (0, 0, 1), (0, side, 0)), r=0.0085, bites=7, rows=7)
        plank(lid, plain_m, 2 * ey - 0.1, high, 0.052, frame((side * (ex - 0.002), 0, z), (0, side, 0), (0, 0, 1), (side, 0, 0)), r=0.0085, bites=3, rows=7)
        for x in (-1, 1):
            for up in (-0.011, 0.011):
                peg(lid, (x * (ex - 0.026), side * (ey - 0.0006), z + up), (0, side, 0), 0.0066)
    lid.box(plain_m, (L - 0.02, W - 0.02, 0.02), (0, 0, ZL + 0.036))
    # The roof: straight boards laid edge to edge round the bow, their ends showing.
    for side in (-1, 1):
        for b in range(STAVES):
            (y0, z0), (y1, z1) = roof(b / STAVES), roof((b + 1) / STAVES)
            a, c = Vector((0, side * y0, ZR + z0)), Vector((0, side * y1, ZR + z1))
            down = (c - a).normalized()
            out = Vector((0, side * (z0 - z1), y1 - y0)).normalized()
            x_axis = Vector((side, 0, 0))
            up = out.cross(x_axis)
            xf = frame(tuple((a + c) / 2 - out * 0.0004), tuple(x_axis), tuple(up), tuple(out))
            plank(lid, top_m, L + 0.006, (c - a).length - 0.0014, 0.017, xf, r=0.0028, wave=0.0011, bites=4, rows=8)
    for k, (x, y) in enumerate(LID_NAILS):
        t = abs(y) / (WR * 0.985)
        b = min(STAVES - 1, int(t * STAVES))
        (y0, z0), (y1, z1) = roof(b / STAVES), roof((b + 1) / STAVES)
        f = (abs(y) - y0) / (y1 - y0)
        out = Vector((0, math.copysign(z0 - z1, y), y1 - y0)).normalized()
        # At the foot end, on the mourners' side, some have worked up out of the wood.
        risen = x > 0.5 and y < 0 and k % 2 == 0
        nail(lid, (x, y, ZR + z0 + (z1 - z0) * f), out, RNG.uniform(0.006, 0.0115) if risen else 0.0)
    # The gables, boarded upright and set back under the roof's ends.
    for side in (-1, 1):
        xe = side * (L / 2 - 0.013)
        edges = np.linspace(-0.97, 0.97, 6)
        for a, c in zip(edges, edges[1:]):
            a, c = a * WR, c * WR
            verts, uvs = [], []
            BOARDS[0] += 1
            cols = 12
            for k in range(cols + 1):
                y = a + 0.0008 + (c - a - 0.0016) * k / cols
                top = ZR + RISE * (1 - abs(y / (WR * 0.985)) ** 1.5 * 0.985) - 0.008
                for j in range(5):
                    h = ZR - 0.004 + (max(top, ZR - 0.002) - ZR + 0.004) * j / 4
                    dip = 0.0018 if k in (0, cols) else 0.0
                    verts.append((xe - side * dip, y, h))
                    uvs.append((h + 10 * BOARDS[0], y))
            faces = []
            for k in range(cols):
                for j in range(4):
                    q = (k * 5 + j, (k + 1) * 5 + j, (k + 1) * 5 + j + 1, k * 5 + j + 1)
                    faces.append(q if side > 0 else q[::-1])
            lid.add(plain_m, verts, faces, uvs, smooth=True)
    # A worn batten closes the ridge.
    ridge = ZR + RISE + 0.0005
    section = [(-0.0125, -0.004), (-0.0122, 0.004), (-0.0085, 0.0105), (-0.003, 0.0125), (0.003, 0.0125), (0.0085, 0.0105), (0.0122, 0.004), (0.0125, -0.004)]
    BOARDS[0] += 1
    verts, uvs, faces = [], [], []
    n = 150
    for i in range(n + 1):
        x = -L / 2 - 0.006 + (L + 0.012) * i / n
        for y, h in section:
            wear = 0.0011 * noise.noise(Vector((x * 9, y * 60, 3))) - 0.0007
            verts.append((x, y * (1 + 0.05 * noise.noise(Vector((x * 5, 1, 0)))), ridge + h + min(0, wear)))
            uvs.append((x + 10 * BOARDS[0], y))
    for i in range(n):
        for j in range(len(section) - 1):
            a = i * len(section) + j
            faces.append((a, a + len(section), a + len(section) + 1, a + 1))
    lid.add(top_m, verts, faces, uvs, smooth=True)
    for end in (0, n):
        ring = verts[end * len(section):(end + 1) * len(section)]
        lid.add(cut_m, ring, [tuple(range(len(ring))) if not end else tuple(range(len(ring)))[::-1]], [(p[1], p[2]) for p in ring], smooth=False)
    return lid


def seen_from_behind(objects):
    """Of the looks at the coffin from all round that land on it, the share that land on the back
    of a face: the game does not draw those, and the board looks hollow."""
    trees = [BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()) for o in objects]
    rng, landed, wrong = np.random.default_rng(5), 0, 0
    for _ in range(60000):
        turn, high = rng.uniform(0, math.tau), rng.uniform(0.3, 2.1)
        eye = Vector((math.cos(turn) * 2.4, math.sin(turn) * 1.8, high))
        way = (Vector((rng.uniform(-1.04, 1.04), rng.uniform(-0.36, 0.36), rng.uniform(Z0, ZL + 0.26))) - eye).normalized()
        hits = [h for h in (tree.ray_cast(eye, way) for tree in trees) if h[0]]
        if hits:
            hit = min(hits, key=lambda h: h[3])
            landed += 1
            wrong += hit[1].dot(way) > 0.02
    return wrong / landed


high_body, high_lid = joined(build_body(), "body"), joined(build_lid(), "lid")
behind = seen_from_behind((high_body, high_lid))
print(f"seen from behind: {behind:.4%}")
if behind > 0.002:
    sys.exit("some faces of the coffin are inside out")
for o in (high_body, high_lid):
    # Boards are built face first: whatever way they were laid, outward is outward.
    bpy.context.view_layer.objects.active = o
    o.data.calc_loop_triangles()
    print(o.name, "high tris", len(o.data.loop_triangles), "z", round(max(v.co.z for v in o.data.vertices), 4),
          "x", round(max(v.co.x for v in o.data.vertices), 4), "y", round(min(v.co.y for v in o.data.vertices), 4))


def preview(folder, objects, tag):
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o not in objects
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1000, 570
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
                                         ("side", (0.25, -0.95, 0.95), (0.2, 0, 0.72), (-0.5, -1.1, 1.3), 34),
                                         ("foot", (1.25, -0.85, 1.25), (0.85, -0.1, 0.8), (0.5, -1.2, 1.5), 34),
                                         ("top", (0.5, -0.75, 1.6), (0.35, 0, 1.05), (-0.3, -0.8, 1.7), 34)):
        cam.location, lamp.location, cam.data.lens = eye, light, lens
        cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        lamp.rotation_euler = (Vector(look) - Vector(light)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"coffin_{tag}_{name}.png")
        bpy.ops.render.render(write_still=True)


if "--look" in ARGS:
    # Only look at the full-detail model: nothing is baked and nothing is written.
    preview(ARGS[ARGS.index("--look") + 1], [high_body, high_lid], "high")
    sys.exit(0)

high_lid.hide_render = True
# A third of the usual samples: there are more than twice the points to average them over.
low_body = bake(high_body, 60000, SIZE, True)
high_lid.hide_render = False
high_body.hide_render = low_body.hide_render = True
low_lid = bake(high_lid, 16000, SIZE, True)
for o in (high_body, high_lid):
    bpy.data.objects.remove(o, do_unlink=True)
low_body.hide_render = low_lid.hide_render = False
alone(low_body, low_lid)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="JPEG", export_image_quality=94)
print("wrote", OUT, os.path.getsize(OUT))
if "--preview" in ARGS:
    preview(ARGS[ARGS.index("--preview") + 1], [low_body, low_lid], "low")
