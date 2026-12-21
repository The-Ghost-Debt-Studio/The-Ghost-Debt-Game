"""The abandoned shrine in Episode 1's old forest (src/episodes/ep1/village/OldShrine).

Usage (the parts do not depend on one another, so they can be baked side by side):
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-old-shrine.py -- house|front|face|doors|roots|small [--quick] [--look DIR]
    (look, peek: the parts as built, unbaked, photographed into DIR)
    node tools/areas/join-old-shrine.mjs

A spirit house on a laterite platform: teak boards under split shingles, a face in its gable with
the doorway for a mouth (shrine_face), two doors clawed on the inside. The great fig behind it has
reached over and closed on it. On the steps stand melted candles and rows of little clay people.
Built at full detail, then aged and baked by Cycles (aged_bake) from the scans in
art-source/library/materials. Blender metres: the front is -Y, the ground z 0.
"""
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import LIBRARY, aged, alone, bake, cut, joined, start, surface  # noqa: E402
from shrine_craft import Batch, _stamp_stroke, frame, kbach_relief, place, relief_panel  # noqa: E402
from shrine_face import eyes_at, kala  # noqa: E402

OUT = os.path.join(ROOT, "art-source/blender/old-shrine")
ARGS = sys.argv[sys.argv.index("--") + 1:]
PART = ARGS[0]
QUICK = "--quick" in ARGS
LOOK = ARGS[ARGS.index("--look") + 1] if "--look" in ARGS else None
RNG = np.random.default_rng(1920)
os.makedirs(OUT, exist_ok=True)
scene = start()
coll = scene.collection

# The house before it leaned: its floor, its eaves, its ridge; half its width and depth.
FLOOR, EAVES, RIDGE = 0.85, 2.0, 3.12
HW, HD = 0.64, 0.56
DOOR = 0.41                # half the doorway
DOOR_TOP = 1.83
PORCH = 0.5
LEAN = (Matrix.Translation((0, 0, PORCH)) @ Matrix.Rotation(0.035, 4, "Z") @ Matrix.Rotation(0.062, 4, "Y")
        @ Matrix.Rotation(0.03, 4, "X") @ Matrix.Translation((0, 0, -PORCH)))


# ------------------------------------------------------------------ marks: drawn once, used by the surfaces
def blur(a, r):
    k = np.exp(-0.5 * (np.arange(-int(3 * r) - 1, int(3 * r) + 2) / r) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda row: np.convolve(row, k, mode="same"), axis, a)
    return a


def hand(img, x, y, size, turn, left, drag=0.0, strength=1.0):
    """A hand pressed on (pixels): palm, fingers, and how far it slid down before it let go."""
    h, w = img.shape
    rng = np.random.default_rng(int(x * 7 + y * 13))
    c, s = math.cos(turn), math.sin(turn)
    r = int(size * 1.5)
    x0, x1, y0, y1 = max(0, int(x) - r), min(w, int(x) + r), max(0, int(y) - r), min(h, int(y) + r)
    if x0 >= x1 or y0 >= y1:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    u = ((xx - x) * c + (yy - y) * s) / size * (-1 if left else 1)
    v = (-(xx - x) * s + (yy - y) * c) / size
    mark = np.zeros_like(u)

    def pad(cx, cy, rx, ry, ang=0.0, press=1.0):
        ca, sa = math.cos(ang), math.sin(ang)
        p, q = (u - cx) * ca + (v - cy) * sa, -(u - cx) * sa + (v - cy) * ca
        d = np.sqrt((p / rx) ** 2 + (q / ry) ** 2)
        np.maximum(mark, np.clip((1.12 - d) * 4, 0, 1) * press, out=mark)
    pad(0.135, -0.13, 0.115, 0.2, -0.42)
    pad(-0.125, -0.12, 0.115, 0.23, 0.16)
    pad(0.0, 0.075, 0.25, 0.085, -0.05)
    pad(0.01, -0.06, 0.17, 0.16, 0, 0.42)
    pad(0.0, -0.29, 0.13, 0.06, 0, 0.7)
    for k, (bx, long, fan) in enumerate(((-0.215, 0.27, 0.2), (-0.075, 0.36, 0.06), (0.07, 0.385, -0.04), (0.2, 0.31, -0.16))):
        for j, t in enumerate((0.28, 0.62, 0.93)):
            pad(bx - math.sin(fan) * long * t, 0.16 + math.cos(fan) * long * t, 0.05, 0.073 if j < 2 else 0.056, fan, rng.uniform(0.55, 1))
    for t in (0.35, 0.85):
        pad(0.25 + 0.2 * t, -0.04 + 0.22 * t, 0.06, 0.09, -0.75, rng.uniform(0.6, 1))
    img[y0:y1, x0:x1] = np.maximum(img[y0:y1, x0:x1], mark * strength)
    if drag:
        # The fingers' four smears, downward and thinning out.
        for bx, long in ((-0.25, 0.4), (-0.09, 0.5), (0.085, 0.52), (0.25, 0.45)):
            px = x + (bx * (-1 if left else 1) * c - long * s) * size
            py = y + (bx * (-1 if left else 1) * s + long * c) * size
            pts = [(px + 3 * math.sin(t * 4 + bx * 20), py - t * drag) for t in np.linspace(0, 1, 90)]
            _stamp_stroke(img, pts, [size * 0.045 * (1 - 0.55 * t) for t in np.linspace(0, 1, 90)], w, h, 0.62 * strength)


def picture(name, layers):
    h, w = layers[0].shape
    img = bpy.data.images.new(name, w, h, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    out = np.zeros((h, w, 4), np.float32)
    out[..., 3] = 1
    for k, layer in enumerate(layers):
        out[..., k] = layer
    img.pixels.foreach_set(out.ravel())
    img.pack()
    return img


def door_marks():
    """1000 px to the metre over both doors. Red: hands, outside. Green: nails, inside. Blue: wood torn pale by them."""
    w, h = 840, 1000
    rng = np.random.default_rng(6)
    hands, claws = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    # The same two hands, pushing the doors shut: round the cloth that is nailed there, and low down.
    for x, y, turn, left, drag, strength in ((-318, 610, 0.5, True, 190, 1), (322, 700, -0.35, False, 330, 0.9), (-205, 96, 0.2, True, 60, 0.8), (70, 120, -0.1, False, 80, 1),
                                             (300, 250, -0.6, False, 120, 0.75), (-345, 300, 0.1, True, 0, 0.6), (-60, 905, 0.3, True, 0, 0.6), (190, 880, -0.2, False, 160, 0.7)):
        hand(hands, w / 2 + x, y, rng.uniform(176, 190), turn, left, drag, strength)
    hands = np.clip(blur(hands, 1.4), 0, 1)
    for k in range(34):
        side = -1 if k % 2 else 1
        x, y = w / 2 + side * rng.uniform(14, 250) * (0.5 if k < 16 else 1), rng.uniform(240, 720)
        lean, long = rng.normal(-side * 0.16, 0.16), rng.uniform(90, 330)
        for f in range(4):
            if rng.random() < 0.12:
                continue
            n = long * (1 - 0.13 * abs(f - 1.3)) * rng.uniform(0.75, 1.1)
            x0, y0 = x + (f - 1.5) * rng.uniform(15, 19), y + rng.normal(0, 7) - 8 * abs(f - 1.4)
            pts = [(x0 + math.sin(lean) * n * t + 2.5 * math.sin(t * 5 + f), y0 - math.cos(lean) * n * t) for t in np.linspace(0, 1, 150)]
            _stamp_stroke(claws, pts, [rng.uniform(2.2, 3.3) * (1 - 0.75 * abs(2 * t - 0.75) ** 2 if t > 0.1 else t * 8 + 0.2) for t in np.linspace(0, 1, 150)], w, h, rng.uniform(0.6, 1))
    torn = np.clip(blur(claws, 6) * 2.2, 0, 1)
    return picture("door_marks", (hands, claws, torn))


def wall_marks():
    """The back wall inside, 500 px to the metre: hands again, and days counted."""
    w, h = 640, 600
    rng = np.random.default_rng(8)
    hands, lines = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    for k in range(13):
        hand(hands, rng.uniform(60, 580), rng.uniform(140, 520), rng.uniform(58, 66), rng.normal(0, 0.5), k % 2 == 0, rng.uniform(50, 160) if k % 3 == 0 else 0, rng.uniform(0.5, 1))
    # Cut as deep and as far apart as the wall's map can hold: 10 mm strokes, a hand high.
    x, y = 34, 520
    while y > 90:
        tilt = rng.normal(0, 3)
        for k in range(4):
            top, slant = rng.uniform(38, 47), rng.normal(0, 2.4)
            _stamp_stroke(lines, [(x + k * 13 + rng.normal(0, 0.5) + t * slant, y + tilt * k / 4 - t * top) for t in np.linspace(0, 1, 60)], [2.5 * (1 - 0.5 * t) for t in np.linspace(0, 1, 60)], w, h, rng.uniform(0.75, 1))
        _stamp_stroke(lines, [(x - 9 + t * 58, y - 8 - t * rng.uniform(26, 27)) for t in np.linspace(0, 1, 70)], [2.3] * 70, w, h, rng.uniform(0.75, 1))
        x += 74
        if x > 570:
            x, y = 30 + rng.uniform(0, 14), y - 64
    return picture("wall_marks", (np.clip(blur(hands, 1), 0, 1), lines, lines))


def flat_picture(g, img, axes, lo, size):
    """`img` laid flat on the object by two of its coordinates, its layers apart."""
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


def normal_of(g, axis):
    geo = g.new("ShaderNodeNewGeometry")
    n = g.new("ShaderNodeVectorTransform", vector_type="NORMAL", convert_from="WORLD", convert_to="OBJECT")
    g.link(geo.outputs["Normal"], n.inputs[0])
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(n.outputs[0], sep.inputs[0])
    return sep.outputs[axis]


def coordinate(g, axis):
    s = g.new("ShaderNodeSeparateXYZ")
    g.link(g.coords, s.inputs[0])
    return s.outputs[axis]


def scan(g, name, per_metre=None, kind="BC", colour=True):
    """A scan by the part's own UVs (already in shares of the picture), or boxed by metres."""
    if per_metre:
        return g.wood(name, kind, per_metre, colour)
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(os.path.join(LIBRARY, name, f"{name}_{kind}.jpg"), check_existing=True)
    if not colour:
        n.image.colorspace_settings.name = "Non-Color"
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], n.inputs["Vector"])
    return n.outputs["Color"]


# ------------------------------------------------------------------ surfaces
def timber(marks=None, moss=0.6, soot=1.0, pale=1.0, carved=False, end=False):
    """Teak left to a forest for a hundred years: silver where it is rubbed, black where water
    runs, split along the grain, green where nothing ever dries."""
    def build(g):
        if end:
            ring = g.noise(80, 3, 0.55, (1, 1, 1), 23)
            bc = g.mix(ring, (0.07, 0.05, 0.035), (0.16, 0.12, 0.085))
        elif carved:
            fig = g.grey(scan(g, "old_planks_02", 1.7))
            bc = g.mix(g.ramp(fig, 0.05, 0.3), (0.05, 0.037, 0.026), (0.3, 0.245, 0.185))
        else:
            bc = scan(g, "old_planks_02")
        grain = g.grey(bc)
        uv = g.new("ShaderNodeSeparateXYZ")
        g.link(g.new("ShaderNodeTexCoord").outputs["UV"], uv.inputs[0])
        number = g.math("FLOOR", g.math("DIVIDE", uv.outputs[1], 4.0))
        white = g.new("ShaderNodeTexWhiteNoise", noise_dimensions="1D")
        g.link(number, white.inputs["W"])
        tone = g.mix(white.outputs["Value"], (0.3, 0.25, 0.2), (0.62, 0.55, 0.47))
        c = g.mix(1.0, bc, tone, "MULTIPLY")
        c = g.mix(1.0, c, (1.7 * pale,) * 3, "MULTIPLY")
        # The photograph's grain, cut deeper.
        c = g.mix(g.ramp(grain, 0.2, 0.075), c, (0.008, 0.006, 0.005))
        silver = g.math("ADD", g.math("MULTIPLY", g.edge(0.006), 2.2), g.math("MULTIPLY", g.noise(11, 8, 0.7, (1, 1, 0.35), 31), 0.6))
        c = g.mix(g.ramp(silver, 0.42, 0.95, 0, 0.5), c, (0.2, 0.175, 0.145))
        # Water, down the grain of things; then rot, from the foot up.
        runs = g.ramp(g.noise(1, 8, 0.7, (22, 22, 1.1), 37), 0.46, 0.64)
        c = g.mix(g.math("MULTIPLY", runs, 0.8), c, (0.017, 0.0125, 0.009))
        cloud = g.ramp(g.noise(3.6, 9, 0.68, seed=41), 0.42, 0.64)
        c = g.mix(g.math("MULTIPLY", cloud, 0.62), c, (0.03, 0.023, 0.016))
        speck = g.ramp(g.noise(95, 5, 0.75, seed=43), 0.6, 0.7)
        c = g.mix(g.math("MULTIPLY", speck, 0.5), c, (0.115, 0.12, 0.095))
        # Lichen: pale crusts with a dark rim.
        crust = g.noise(8.5, 10, 0.74, seed=47)
        c = g.mix(g.math("MULTIPLY", g.ramp(crust, 0.61, 0.645), 0.6), c, (0.15, 0.165, 0.125))
        green = g.math("MULTIPLY", g.ramp(g.math("ADD", g.upward(), g.math("MULTIPLY", g.noise(6, 8, 0.7, seed=53), 1.3)), 0.75, 1.2), moss)
        tuft = g.noise(210, 4, 0.7, seed=59)
        c = g.mix(green, c, g.mix(tuft, (0.014, 0.019, 0.006), (0.07, 0.08, 0.026)))
        # What the candles have done to the front, for years.
        if soot:
            x, y, z = (coordinate(g, k) for k in range(3))
            far = g.math("ADD", g.math("POWER", g.math("DIVIDE", x, 0.62), 2.0), g.math("POWER", g.math("DIVIDE", g.math("SUBTRACT", z, 1.75), 0.75), 2.0))
            black = g.math("MULTIPLY", g.ramp(g.math("ADD", far, g.math("MULTIPLY", g.noise(7, 7, 0.65, seed=61), 0.9)), 1.5, 0.4), g.ramp(y, -0.2, -0.5))
            c = g.mix(g.math("MULTIPLY", black, 0.7 * soot), c, (0.009, 0.007, 0.006))
        rough = g.math("ADD", 0.82, g.math("MULTIPLY", g.ramp(grain, 0.1, 0.5), 0.12))
        height = g.math("ADD", g.math("MULTIPLY", grain, 2.6), g.math("MULTIPLY", green, g.math("ADD", 0.6, tuft)))
        height = g.math("ADD", height, g.math("MULTIPLY", g.ramp(crust, 0.61, 0.645), 0.35))
        if marks == "doors":
            hands, claws, torn = flat_picture(g, DOOR_MARKS, (0, 2), (-0.42, FLOOR - 0.01), (0.84, 1.0))
            outside, inside = g.ramp(normal_of(g, 1), -0.5, -0.8), g.ramp(normal_of(g, 1), 0.5, 0.8)
            old = g.math("MULTIPLY", g.math("MULTIPLY", hands, outside), g.ramp(g.noise(44, 6, 0.72, seed=67), 0.28, 0.56))
            # Lime, the kind chewed with betel: what a village marks its doors with against the dead.
            c = g.mix(g.ramp(old, 0.1, 0.8, 0, 0.82), c, g.mix(g.noise(120, 4, 0.7, seed=73), (0.2, 0.175, 0.14), (0.5, 0.455, 0.385)))
            height = g.math("ADD", height, g.math("MULTIPLY", old, 0.5))
            fresh = g.math("MULTIPLY", torn, inside)
            c = g.mix(g.math("MULTIPLY", fresh, g.ramp(g.noise(60, 5, 0.7, (1, 1, 0.1), 71), 0.3, 0.7, 0.2, 0.85)), c, (0.25, 0.165, 0.095))
            gone = g.math("MULTIPLY", claws, inside)
            c = g.mix(g.ramp(gone, 0.25, 0.7), c, (0.03, 0.0095, 0.006))
            height = g.math("SUBTRACT", height, g.math("MULTIPLY", gone, 3.2))
        if marks == "wall":
            hands, lines, _ = flat_picture(g, WALL_MARKS, (0, 2), (-0.64, FLOOR), (1.28, 1.2))
            inside = g.math("MULTIPLY", g.ramp(normal_of(g, 1), -0.5, -0.8), g.ramp(coordinate(g, 1), 0.3, 0.45))
            c = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", hands, inside), g.ramp(g.noise(44, 6, 0.72, seed=68), 0.3, 0.55, 0, 0.9)), c, (0.085, 0.015, 0.01))
            c = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", lines, inside), 0.85), c, (0.21, 0.15, 0.095))
            height = g.math("SUBTRACT", height, g.math("MULTIPLY", g.math("MULTIPLY", lines, inside), 1.6))
        if marks == "doors" or marks is None and not carved and not end:
            c, rough = spilt(g, c, rough, -0.5)
        c, r, m = aged(g, c, rough, 0.0, 0.2)
        return c, r, m, height, 0.0026
    return build


def spilt(g, c, rough, back):
    """What has been poured out at the doors, or has run from under them: old, brown-black, and
    still with a skin on it. Over the sill, across the platform, down the steps."""
    x, y, z = (coordinate(g, k) for k in range(3))
    wander = g.math("MULTIPLY", g.math("SUBTRACT", g.noise(4.5, 6, 0.6, (1, 1, 0.5), 81), 0.5), 0.75)
    side = g.math("ABSOLUTE", g.math("ADD", g.math("SUBTRACT", x, 0.03), wander))
    wide = g.math("ADD", 0.2, g.math("MULTIPLY", g.ramp(y, -0.6, -1.5), 0.13))
    body = g.ramp(g.math("SUBTRACT", side, wide), 0.05, -0.02)
    body = g.math("MULTIPLY", body, g.math("MULTIPLY", g.ramp(y, back, back - 0.05), g.ramp(z, FLOOR + 0.2, FLOOR + 0.02)))
    thin = g.math("MULTIPLY", body, g.ramp(g.noise(26, 8, 0.72, seed=83), 0.34, 0.5, 0.35, 1))
    c = g.mix(g.math("MULTIPLY", thin, 0.9), c, g.mix(g.noise(50, 5, 0.6, seed=85), (0.024, 0.0045, 0.003), (0.007, 0.003, 0.0025)))
    thick = g.math("MULTIPLY", body, g.ramp(g.noise(13, 6, 0.6, seed=87), 0.5, 0.6))
    return c, g.math("SUBTRACT", rough, g.math("MULTIPLY", thick, 0.5))


def laterite(g):
    """Iron stone cut soft out of the ground and gone hard: all holes, black with algae."""
    bc = g.mix(0.5, scan(g, "red_laterite_soil_stones", 1.1), scan(g, "rock_face_03", 0.9))
    pit = g.new("ShaderNodeTexVoronoi", feature="F1")
    warp = g.new("ShaderNodeMapping")
    g.link(g.coords, warp.inputs["Vector"])
    g.link(warp.outputs[0], pit.inputs["Vector"])
    pit.inputs["Scale"].default_value = 46
    holes = g.math("MULTIPLY", g.ramp(pit.outputs["Distance"], 0.42, 0.16), g.ramp(g.noise(17, 5, 0.65, seed=5), 0.42, 0.58))
    c = g.mix(1.0, bc, (0.62, 0.4, 0.3), "MULTIPLY")
    c = g.mix(holes, c, (0.012, 0.007, 0.005))
    grime = g.ramp(g.math("ADD", g.noise(4, 9, 0.68, seed=7), g.math("MULTIPLY", g.ramp(g.noise(1, 7, 0.68, (20, 20, 1.4), 9), 0.4, 0.65), 0.24)), 0.42, 0.62)
    c = g.mix(g.math("MULTIPLY", grime, 0.82), c, (0.021, 0.019, 0.014))
    crust = g.noise(9, 10, 0.75, seed=11)
    c = g.mix(g.math("MULTIPLY", g.ramp(crust, 0.6, 0.64), 0.62), c, (0.17, 0.18, 0.14))
    tuft = g.noise(190, 4, 0.7, seed=13)
    green = g.ramp(g.math("ADD", g.math("MULTIPLY", g.upward(), 0.75), g.math("MULTIPLY", g.noise(5, 8, 0.7, seed=15), 1.5)), 1.2, 1.5, 0, 0.8)
    c = g.mix(green, c, g.mix(tuft, (0.013, 0.018, 0.005), (0.062, 0.072, 0.022)))
    c, rough = spilt(g, c, 0.93, -0.6)
    c, r, m = aged(g, c, rough, 0.0, 0.25)
    height = g.math("SUBTRACT", g.math("ADD", g.math("MULTIPLY", g.grey(bc), 2.0), g.math("MULTIPLY", green, g.math("ADD", 0.5, tuft))), g.math("MULTIPLY", holes, 2.0))
    return c, r, m, height, 0.005


def bark(g):
    """The fig's skin: grey, wrinkled like knuckles across and stringy along."""
    bc = scan(g, "bark_brown_02", 0.95)
    grey = g.grey(bc)
    c = g.mix(0.72, bc, g.mix(g.ramp(grey, 0.03, 0.3), (0.055, 0.045, 0.036), (0.33, 0.29, 0.235)))
    along = g.noise(1, 8, 0.66, (30, 30, 2.2), 3)
    c = g.mix(g.ramp(along, 0.6, 0.42, 0, 0.6), c, (0.04, 0.031, 0.024))
    wrinkle = g.noise(1, 5, 0.6, (7, 7, 62), 5)
    c = g.mix(g.ramp(wrinkle, 0.58, 0.7, 0, 0.5), c, (0.03, 0.023, 0.018))
    cloud = g.ramp(g.noise(2.6, 9, 0.68, seed=7), 0.44, 0.64)
    c = g.mix(g.math("MULTIPLY", cloud, 0.66), c, (0.052, 0.045, 0.033))
    crust = g.noise(7, 10, 0.75, seed=9)
    c = g.mix(g.math("MULTIPLY", g.ramp(crust, 0.6, 0.63), 0.5), c, (0.26, 0.27, 0.21))
    tuft = g.noise(190, 4, 0.7, seed=13)
    green = g.ramp(g.math("ADD", g.math("MULTIPLY", g.upward(), 0.9), g.math("MULTIPLY", g.noise(4, 8, 0.7, seed=15), 1.2)), 1.05, 1.45, 0, 0.88)
    c = g.mix(green, c, g.mix(tuft, (0.018, 0.027, 0.007), (0.09, 0.11, 0.028)))
    deep = g.ramp(g.hollow(0.14), 0.8, 0.25)
    c = g.mix(g.math("MULTIPLY", deep, 0.84), c, (0.01, 0.008, 0.006))
    c, r, m = aged(g, c, 0.9, 0.0, 0.1)
    height = g.math("ADD", g.math("MULTIPLY", grey, 2.2), g.math("ADD", along, g.math("MULTIPLY", wrinkle, 0.7)))
    return c, r, m, g.math("ADD", height, g.math("MULTIPLY", green, tuft)), 0.0065


def iron(g):
    rot = g.ramp(g.noise(60, 5, 0.7, seed=33), 0.4, 0.62)
    c = g.mix(rot, (0.022, 0.017, 0.015), g.mix(g.noise(140, seed=35), (0.16, 0.048, 0.014), (0.06, 0.02, 0.009)))
    c, r, m = aged(g, c, g.ramp(rot, 0, 1, 0.55, 0.94), g.ramp(rot, 0, 1, 0.6, 0.0), 0.1)
    return c, r, m, g.noise(200, 4, 0.7, seed=37), 0.001


def red_cloth(g):
    """The strip tied over the door of a spirit's house, its red gone to liver and black."""
    m = g.new("ShaderNodeMapping")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], m.inputs["Vector"])
    m.inputs["Scale"].default_value = (4, 4, 1)
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(os.path.join(LIBRARY, "rough_linen", "rough_linen_BC.jpg"), check_existing=True)
    g.link(m.outputs[0], n.inputs["Vector"])
    weave = g.grey(n.outputs[0])
    c = g.mix(1.0, n.outputs[0], (0.3, 0.028, 0.02), "MULTIPLY")
    c = g.mix(g.ramp(g.noise(7, 9, 0.7, seed=3), 0.4, 0.62, 0, 0.85), c, (0.022, 0.009, 0.007))
    c = g.mix(g.ramp(g.noise(80, 5, 0.75, seed=5), 0.56, 0.66, 0, 0.6), c, (0.07, 0.055, 0.04))
    c, r, me = aged(g, c, 0.96, 0.0, 0.15)
    return c, r, me, weave, 0.0012


def wax(g):
    """Years of candles run into one another: yellow-grey, dusty, burnt black round each wick."""
    old = g.ramp(g.noise(14, 7, 0.66, seed=3), 0.36, 0.66)
    c = g.mix(old, (0.46, 0.37, 0.235), (0.2, 0.135, 0.075))
    c = g.mix(g.ramp(g.upward(), 0.3, 0.9, 0, 0.4), c, (0.11, 0.085, 0.06))
    c = g.mix(g.ramp(g.noise(52, 6, 0.74, seed=5), 0.55, 0.68, 0, 0.75), c, (0.026, 0.018, 0.013))
    c = g.mix(g.ramp(g.hollow(0.02), 0.75, 0.3, 0, 0.7), c, (0.05, 0.025, 0.012))
    stain = g.ramp(g.noise(9, 8, 0.7, (1, 1, 0.4), 7), 0.55, 0.66, 0, 0.55)
    c = g.mix(stain, c, (0.1, 0.018, 0.01))
    c, r, m = aged(g, c, g.ramp(g.noise(20, seed=9), 0.3, 0.7, 0.36, 0.62), 0.0, 0.1)
    return c, r, m, g.noise(30, 5, 0.6, seed=11), 0.0016


def clay(g):
    """Little people pressed out of river clay, never fired: cracked, rubbed, black in the holes."""
    bc = scan(g, "clay_plaster", 3.0)
    c = g.mix(1.0, bc, (0.62, 0.43, 0.3), "MULTIPLY")
    crack = g.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
    warp = g.new("ShaderNodeMixRGB")
    warp.inputs[0].default_value = 0.06
    g.link(g.coords, warp.inputs[1])
    tint = g.new("ShaderNodeTexNoise")
    g.link(g.coords, tint.inputs["Vector"])
    tint.inputs["Scale"].default_value = 30
    g.link(tint.outputs["Color"], warp.inputs[2])
    g.link(warp.outputs[0], crack.inputs["Vector"])
    crack.inputs["Scale"].default_value = 60
    split = g.math("MULTIPLY", g.ramp(crack.outputs["Distance"], 0.05, 0.012), g.ramp(g.noise(24, 4, 0.6, seed=5), 0.45, 0.6))
    c = g.mix(split, c, (0.016, 0.01, 0.007))
    c = g.mix(g.ramp(g.noise(34, 8, 0.7, seed=7), 0.42, 0.64, 0, 0.75), c, (0.045, 0.032, 0.022))
    c = g.mix(g.ramp(g.edge(0.004), 0.1, 0.5, 0, 0.45), c, (0.33, 0.23, 0.155))
    c = g.mix(g.ramp(g.hollow(0.012), 0.8, 0.35, 0, 0.95), c, (0.004, 0.003, 0.002))
    c, r, m = aged(g, c, 0.93, 0.0, 0.35)
    return c, r, m, g.math("SUBTRACT", g.noise(130, 6, 0.7, seed=9), g.math("MULTIPLY", split, 1.3)), 0.0011


def lacquered(g):
    """The face: wood primed with lacquer, painted red in the hollows and leafed with gold where
    it stands out, once. Smoke and rain have had nearly all of it."""
    fig = g.grey(scan(g, "old_planks_02", 1.7))
    c = g.mix(g.ramp(fig, 0.05, 0.3), (0.03, 0.021, 0.015), (0.175, 0.13, 0.09))
    c = g.mix(g.ramp(g.noise(1, 7, 0.68, (70, 70, 5), 3), 0.58, 0.44, 0, 0.75), c, (0.012, 0.009, 0.007))
    flaking = g.noise(26, 9, 0.74, seed=5)
    black = g.ramp(g.math("ADD", flaking, g.math("MULTIPLY", g.edge(0.004), -0.5)), 0.43, 0.47)
    c = g.mix(g.math("MULTIPLY", black, 0.85), c, (0.014, 0.0095, 0.008))
    deep = g.ramp(g.hollow(0.035), 0.62, 0.36)
    red = g.math("MULTIPLY", g.math("MAXIMUM", deep, g.ramp(g.noise(4, 4, 0.6, seed=6), 0.62, 0.7, 0, 0.7)), g.ramp(g.noise(19, 9, 0.75, seed=7), 0.42, 0.5))
    c = g.mix(g.math("MULTIPLY", red, 0.92), c, g.mix(g.noise(60, 5, seed=8), (0.2, 0.018, 0.011), (0.085, 0.01, 0.008)))
    leaf = g.math("MULTIPLY", g.ramp(g.hollow(0.03), 0.6, 0.85), g.ramp(g.noise(33, 10, 0.78, seed=11), 0.55, 0.585))
    leaf = g.math("MULTIPLY", leaf, g.ramp(g.noise(5, 5, 0.6, seed=13), 0.36, 0.6))
    c = g.mix(leaf, c, (0.5, 0.3, 0.085))
    runs = g.ramp(g.noise(1, 8, 0.7, (24, 24, 1.3), 17), 0.5, 0.64)
    c = g.mix(g.math("MULTIPLY", runs, 0.7), c, (0.011, 0.009, 0.008))
    crust = g.noise(9, 10, 0.75, seed=19)
    c = g.mix(g.math("MULTIPLY", g.ramp(crust, 0.63, 0.66), 0.5), c, (0.12, 0.13, 0.1))
    green = g.math("MULTIPLY", g.ramp(g.math("ADD", g.upward(), g.math("MULTIPLY", g.noise(7, 8, 0.7, seed=23), 1.2)), 1.0, 1.4), 0.65)
    c = g.mix(green, c, g.mix(g.noise(210, 4, 0.7, seed=29), (0.012, 0.016, 0.005), (0.06, 0.07, 0.022)))
    rough = g.math("SUBTRACT", g.math("SUBTRACT", 0.9, g.math("MULTIPLY", black, 0.36)), g.math("MULTIPLY", leaf, 0.12))
    c, r, m = aged(g, c, rough, g.math("MULTIPLY", leaf, 0.85), 0.2)
    height = g.math("ADD", g.math("MULTIPLY", fig, 1.4), g.math("MULTIPLY", g.math("ADD", black, leaf), 0.5))
    return c, r, m, height, 0.0016


def river_shell(g):
    """The eyes: shell, gone yellow and crazed, still with a shine; the rings were painted in."""
    c = g.mix(g.ramp(g.noise(30, 6, 0.65, seed=3), 0.35, 0.7), (0.4, 0.325, 0.2), (0.21, 0.135, 0.065))
    off = None
    for middle, look in eyes_at(-HD - 0.012):
        way = g.new("ShaderNodeVectorMath", operation="SUBTRACT")
        g.link(g.coords, way.inputs[0])
        way.inputs[1].default_value = middle + look * 0.066
        far = g.new("ShaderNodeVectorMath", operation="LENGTH")
        g.link(way.outputs[0], far.inputs[0])
        off = far.outputs["Value"] if off is None else g.math("MINIMUM", off, far.outputs["Value"])
    # Veins: thin, and all making for the middle.
    vein = g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(34, 5, 0.6, seed=15), 0.5))
    c = g.mix(g.math("MULTIPLY", g.ramp(vein, 0.018, 0.004), g.ramp(off, 0.03, 0.06, 0.25, 0.9)), c, (0.16, 0.016, 0.01))
    c = g.mix(g.ramp(off, 0.042, 0.075, 0, 0.75), c, (0.12, 0.034, 0.016))
    ring = g.math("ADD", off, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(120, 4, 0.6, seed=17), 0.5), 0.006))
    c = g.mix(g.ramp(ring, 0.0345, 0.0315), c, g.mix(g.noise(150, 3, seed=19), (0.17, 0.032, 0.012), (0.05, 0.01, 0.006)))
    c = g.mix(g.math("MULTIPLY", g.ramp(ring, 0.029, 0.0315), g.ramp(ring, 0.0365, 0.034)), c, (0.008, 0.005, 0.004))
    crack = g.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
    g.link(g.coords, crack.inputs["Vector"])
    crack.inputs["Scale"].default_value = 52
    split = g.math("MULTIPLY", g.ramp(crack.outputs["Distance"], 0.03, 0.006), g.ramp(g.noise(30, 4, 0.6, seed=5), 0.42, 0.6))
    c = g.mix(split, c, (0.06, 0.02, 0.012))
    # What has gathered under the lids and run from them.
    c = g.mix(g.ramp(g.hollow(0.035), 0.78, 0.35), c, (0.045, 0.011, 0.008))
    c, r, m = aged(g, c, g.ramp(g.noise(24, 5, seed=7), 0.4, 0.7, 0.16, 0.42), 0.0, 0.1)
    return c, r, m, g.math("SUBTRACT", 1.0, split), 0.0006


def tusk(g):
    """Old ivory: yellow, checked along its length, brown where it comes out of the gum."""
    c = g.mix(g.noise(1, 6, 0.6, (60, 60, 6), 3), (0.46, 0.36, 0.215), (0.29, 0.19, 0.095))
    z = coordinate(g, 2)
    c = g.mix(g.ramp(z, 1.955, 2.015, 0, 0.9), c, (0.07, 0.032, 0.016))
    c = g.mix(g.ramp(g.noise(1, 6, 0.7, (130, 130, 9), 7), 0.57, 0.63, 0, 0.75), c, (0.05, 0.026, 0.014))
    c = g.mix(g.ramp(g.noise(22, 7, 0.7, seed=9), 0.52, 0.68, 0, 0.65), c, (0.075, 0.035, 0.02))
    c, r, m = aged(g, c, g.ramp(g.noise(30, seed=11), 0.3, 0.7, 0.28, 0.55), 0.0, 0.1)
    return c, r, m, g.noise(1, 5, 0.65, (140, 140, 12), 13), 0.0006


def pitch(g):
    return (0.004, 0.003, 0.003), 0.14, 0.0, g.noise(90, 3, seed=3), 0.0002


def thread(g):
    """Red thread, wound on wet and left: scarlet where it was sheltered, brown where it was not."""
    c = g.mix(g.ramp(g.noise(60, 5, 0.7, seed=3), 0.3, 0.7), (0.33, 0.02, 0.014), (0.085, 0.011, 0.008))
    c, r, m = aged(g, c, 0.95, 0.0, 0.1)
    return c, r, m, g.noise(400, 3, seed=5), 0.0005


DOOR_MARKS, WALL_MARKS = door_marks(), wall_marks()
timber_m = surface("M_timber", timber())
plain_m = surface("M_timber_wall", timber(marks="wall", moss=0.35))
door_m = surface("M_timber_door", timber(marks="doors", moss=0.15, soot=0.55))
carved_m = surface("M_timber_carved", timber(carved=True, moss=0.45, soot=0.9, pale=1.15))
cut_m = surface("M_timber_end", timber(end=True, moss=0.3, soot=0.4))
shingle_m = surface("M_timber_shingle", timber(moss=1.0, soot=0.0, pale=0.7))
stone_m = surface("M_laterite", laterite)
bark_m = surface("M_bark", bark)
iron_m = surface("M_iron", iron)
red_m = surface("M_red", red_cloth)
wax_m = surface("M_wax", wax)
clay_m = surface("M_clay", clay)
thread_m = surface("M_thread", thread)
face_m, shell_m = surface("M_lacquered", lacquered), surface("M_shell", river_shell)
tusk_m, pitch_m = surface("M_tusk", tusk), surface("M_pitch", pitch)


# ------------------------------------------------------------------ boards
# One plank's clear face in the old_planks_02 scan, as shares of its width; the scan is a metre wide.
PLANKS = [(0.026, 0.148), (0.169, 0.298), (0.319, 0.442), (0.461, 0.585), (0.604, 0.727), (0.746, 0.864), (0.885, 0.996)]
BOARDS = [0]


def board(batch, mat, length, width, thick, xf, warp=0.004, ragged=(0.0, 0.0), step=0.03, rows=7, bites=3, wave=0.0025, round_=0.005, split=0.0):
    """A board, its grain along local x, its face at local z 0, its body behind. `warp` bows and
    twists it, `ragged` is how far its two ends have rotted back, `split` opens a crack in it."""
    BOARDS[0] += 1
    number = BOARDS[0]
    rng = np.random.default_rng(4000 + number)
    n = max(3, int(length / (step * (1.7 if QUICK else 1))))
    a0, b0 = PLANKS[number % len(PLANKS)]
    off = number * 4 + rng.uniform(0, 1)
    seed = Vector((number * 7.3, number * 2.1, 0))
    r = min(round_, thick * 0.45, width * 0.2)
    corner = [(1 - math.cos(a), 1 - math.sin(a)) for a in (0, 0.5, 1.05, math.pi / 2)]
    face = [(-width / 2 + r * a, -r * b) for a, b in corner] + [(y, 0.0) for y in np.linspace(-width / 2 + r, width / 2 - r, rows + 1)[1:-1]]
    if split:
        at = rng.uniform(-0.25, 0.25) * width
        face = [p for p in face if abs(p[0] - at) > width * 0.05]
        face += [(at - 0.0035, 0), (at - 0.0008, -0.006), (at + 0.0008, -0.006), (at + 0.0035, 0)]
        face.sort(key=lambda p: p[0])
    face += [(width / 2 - r * a, -r * b) for a, b in reversed(corner)]
    back = [(y, -thick - z) for y, z in reversed(face)]
    section = face + back
    m = len(section)
    bow, twist, cup = rng.normal(0, warp), rng.normal(0, warp * 4), rng.normal(0, warp * 0.6)
    knocks = [(rng.uniform(-length / 2, length / 2), rng.choice((-1, 1)), rng.uniform(0.008, 0.03), rng.uniform(0.003, 0.011)) for _ in range(bites)]
    rot = [[ragged[e] * (0.15 + abs(noise.noise(Vector((y * 16, 3 + e, number * 1.7)))) * 1.9 + 0.5 * abs(noise.noise(Vector((y * 70, 9 + e, number))))) for y, _ in section] for e in (0, 1)]
    verts, uvs, faces = [], [], []
    for i in range(n + 1):
        t = i / n
        for j, (y, z) in enumerate(section):
            x = -length / 2 + rot[0][j] + (length - rot[0][j] - rot[1][j]) * t
            side = math.copysign(1, y)
            near = max(0.0, 1 - (width / 2 - abs(y)) / 0.014)
            yy = y - side * near * wave * (0.6 + noise.noise(Vector((x * 5, side * 3, 0)) + seed))
            zz = z + wave * 0.9 * noise.noise(Vector((x * 2.6, y * 8, 4)) + seed) + wave * 0.35 * noise.noise(Vector((x * 17, y * 40, 9)) + seed)
            for kx, ks, kw, kd in knocks:
                if ks == side:
                    hit = math.exp(-((x - kx) / kw) ** 2) * near
                    yy -= side * kd * hit
            u = 2 * x / max(length, 1e-6)
            zz += bow * (1 - u * u) + twist * u * y / max(width, 1e-6) * 0.5 + cup * (1 - (2 * y / width) ** 2)
            verts.append((x, yy, zz))
            uvs.append((a0 + (b0 - a0) * min(1, max(0, y / width + 0.5)), x + off))
    for i in range(n):
        for j in range(m):
            k = (j + 1) % m
            faces.append((i * m + j, (i + 1) * m + j, (i + 1) * m + k, i * m + k))
    batch.add(mat, verts, faces, uvs, smooth=True, xf=xf)
    for end in (0, n):
        ring = verts[end * m:(end + 1) * m]
        mid = tuple(sum(p[k] for p in ring) / m for k in range(3))
        cap = [((a + 1) % m, a, m) if end else (a, (a + 1) % m, m) for a in range(m)]
        batch.add(cut_m, ring + [mid], cap, [(p[1], p[2]) for p in ring] + [(0, 0)], smooth=False, xf=xf)


def upright(batch, mat, x0, x1, z0, z1, y, out, axis="x", **kw):
    """A standing board between two edges of a wall; `out` is +1 or -1 along the wall's normal."""
    width, mid = x1 - x0, (x0 + x1) / 2
    if axis == "x":
        xf = frame((mid, y, (z0 + z1) / 2), (0, 0, 1), (out, 0, 0), (0, out, 0))
    else:
        xf = frame((y, mid, (z0 + z1) / 2), (0, 0, 1), (0, -out, 0), (out, 0, 0))
    board(batch, mat, z1 - z0, width, kw.pop("thick", 0.022), xf, **kw)


def beam(batch, mat, a, b, wide, high, up=(0, 0, 1), **kw):
    """A squared timber from `a` to `b`: four faces, as one thick board."""
    a, b = Vector(a), Vector(b)
    x = (b - a).normalized()
    z = Vector(up) - x * x.dot(Vector(up))
    z.normalize()
    y = z.cross(x)
    board(batch, mat, (b - a).length, wide, high, frame(tuple((a + b) / 2 + z * high / 2), x, y, z), rows=5, round_=0.011, **kw)


def nail(batch, p, out, size=0.008):
    way = (Vector(out).normalized() + Vector(RNG.normal(0, 0.12, 3))).normalized()
    stand = Matrix.Translation(Vector(p)) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(RNG.uniform(0, 1.5), 4, "Z")
    s = size * RNG.uniform(0.85, 1.2)
    batch.lathe(iron_m, [(s * 0.9, -0.002), (s, 0.0008), (s * 0.9, 0.002), (s * 0.4, 0.0042)], xf=stand, segments=10,
                radial=lambda a, h: 1 / max(abs(math.cos(a)), abs(math.sin(a))) ** 0.5)


def roof_at(t):
    """Along a slope from the ridge (0) to the eave (1): steep, then kicked out at the foot."""
    return 1.02 * t, RIDGE - 0.07 - (RIDGE - EAVES + 0.16) * (t ** 0.78)


# ------------------------------------------------------------------ the parts
def platform():
    """Two courses of cut laterite and three steps, some of it sunk, some of it gone."""
    b = Batch("platform")
    rng = np.random.default_rng(12)

    def course(x0, x1, y0, y1, z0, z1, n, cross=False, gone=()):
        edges = np.linspace(x0, x1, n + 1) + np.concatenate([[0], rng.normal(0, 0.022, n - 1), [0]])
        for k in range(n):
            if k in gone:
                continue
            a, c = edges[k], edges[k + 1]
            size = (c - a - 0.006, y1 - y0 - 0.004, z1 - z0) if not cross else (y1 - y0 - 0.004, c - a - 0.006, z1 - z0)
            mid = ((a + c) / 2, (y0 + y1) / 2, (z0 + z1) / 2) if not cross else ((y0 + y1) / 2, (a + c) / 2, (z0 + z1) / 2)
            turn = place(*mid, rz=rng.normal(0, 0.012), rx=rng.normal(0, 0.014), ry=rng.normal(0, 0.014))
            b.box(stone_m, size, (0, 0, 0), turn, chamfer=0.016, rough=(0.013, 9 if QUICK else 17), rng=rng, smooth=True, grain=False, max_cuts=9 if QUICK else 16)
    for z0, z1, gx, gy in ((-0.14, 0.25, 1.02, 0.93), (0.25, PORCH, 0.94, 0.86)):
        course(-gx, gx, -gy - 0.02, -gy + 0.3, z0, z1, 5 if z0 < 0 else 4)
        course(-gx, gx, gy - 0.3, gy, z0, z1, 4)
        for s in (-1, 1):
            course(-gy + 0.28, gy - 0.3, min(s * gx, s * (gx - 0.3)), max(s * gx, s * (gx - 0.3)), z0, z1, 3, True)
    b.box(stone_m, (1.4, 1.2, 0.3), (0, 0, PORCH - 0.16), rough=(0.01, 6), rng=rng, smooth=True, grain=False, max_cuts=8)
    course(-0.82, 0.82, -1.2, -0.86, -0.14, 0.34, 4)
    course(-0.88, 0.88, -1.53, -1.18, -0.14, 0.175, 4)
    return b


def walls():
    """Everything but the front: posts, floor, the three walls and the roof."""
    b = Batch("walls")
    rng = np.random.default_rng(13)
    for sx in (-1, 1):
        for y in (-HD, HD):
            beam(b, timber_m, (sx * HW, y, PORCH - 0.03), (sx * HW, y, EAVES + 0.1), 0.125, 0.125, up=(0, math.copysign(1, y), 0), warp=0.006, bites=6)
    # The floor: boards running to the door, a frame under them.
    xs = np.linspace(-HW + 0.03, HW - 0.03, 8)
    for a, c in zip(xs, xs[1:]):
        board(b, timber_m, 2 * HD + 0.1, c - a - 0.006, 0.028, frame(((a + c) / 2, -0.02, FLOOR + rng.normal(0, 0.002)), (0, 1, 0), (-1, 0, 0), (0, 0, 1)), warp=0.003, ragged=(0.0, 0.02))
    for y in (-HD, 0, HD):
        beam(b, timber_m, (-HW - 0.1, y, FLOOR - 0.085), (HW + 0.1, y, FLOOR - 0.085), 0.08, 0.1, warp=0.004)
    for sx in (-1, 1):
        beam(b, timber_m, (sx * HW, -HD - 0.12, FLOOR - 0.075), (sx * HW, HD + 0.12, FLOOR - 0.075), 0.075, 0.09, warp=0.004)
        beam(b, timber_m, (sx * HW, -HD - 0.3, EAVES + 0.06), (sx * HW, HD + 0.3, EAVES + 0.06), 0.09, 0.1, warp=0.006)
        # Side walls: some boards slipped, one gone.
        ys = np.linspace(-HD + 0.05, HD - 0.05, 8)
        for k, (a, c) in enumerate(zip(ys, ys[1:])):
            if sx > 0 and k == 4:
                continue
            slip = rng.uniform(0, 0.05) if rng.random() < 0.4 else 0
            upright(b, plain_m, a, c - 0.005, FLOOR - 0.04 - slip, EAVES + 0.06 - slip, sx * (HW + 0.018 + rng.uniform(-0.004, 0.006)), sx, "y", warp=0.007,
                    ragged=(0.09 if rng.random() < 0.5 else 0.02, 0.0), split=rng.random() < 0.4)
        for z in (FLOOR + 0.16, EAVES - 0.2):
            beam(b, timber_m, (sx * (HW + 0.03), -HD, z), (sx * (HW + 0.03), HD, z), 0.05, 0.03, up=(sx, 0, 0), warp=0.004)
    xs = np.linspace(-HW + 0.05, HW - 0.05, 9)
    for k, (a, c) in enumerate(zip(xs, xs[1:])):
        upright(b, plain_m, a, c - 0.004, FLOOR - 0.04, EAVES + 0.08, HD + 0.02, 1, "x", warp=0.004, split=rng.random() < 0.3)
    # The ceiling is the dark under the rafters.
    for sx in (-1, 1):
        for y in np.linspace(-HD - 0.28, HD + 0.28, 6):
            pts = [roof_at(t) for t in np.linspace(0.02, 1.0, 7)]
            for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
                beam(b, timber_m, (sx * x0, y, z0 - 0.07), (sx * x1, y, z1 - 0.07), 0.05, 0.05, warp=0.001, bites=0)
        pts = [roof_at(t) for t in np.linspace(0, 1, 9)]
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            a, c = Vector((sx * x0, 0, z0 - 0.02)), Vector((sx * x1, 0, z1 - 0.02))
            along = (c - a).normalized()
            out = Vector((-along.z * sx, 0, along.x * sx))
            board(b, timber_m, 2 * HD + 0.74, (c - a).length + 0.01, 0.016, frame(tuple((a + c) / 2), (0, 1, 0), tuple(out.cross(Vector((0, 1, 0)))), tuple(out)), warp=0.003)
        # Split shingles, laid from the eave up; the rain has had some of them.
        rows = 17
        for r in range(rows):
            t1 = 1.035 - r * 0.96 / rows
            t0 = max(0.0, t1 - 0.145)
            (x0, z0), (x1, z1) = roof_at(t0), roof_at(min(t1, 1.0))
            a, c = Vector((sx * x0, 0, z0)), Vector((sx * x1, 0, z1))
            if t1 > 1:
                c += (c - a).normalized() * 0.05
            along = (c - a).normalized()
            out = Vector((-along.z * sx, 0, along.x * sx))
            y = -HD - 0.37 + rng.uniform(0, 0.05)
            while y < HD + 0.36:
                w = rng.uniform(0.075, 0.125)
                if rng.random() > 0.045:
                    lift = 0.02 + rng.uniform(0, 0.011)
                    tip = rng.normal(0.02, 0.012)
                    o = (out + along * -tip).normalized()
                    y_axis = o.cross(along)
                    spin = Matrix.Rotation(rng.normal(0, 0.035), 4, "Z")
                    long = (c - a).length * rng.uniform(0.95, 1.06)
                    board(b, shingle_m, long, w - 0.005, 0.011, frame(tuple((a + c) / 2 + Vector((0, y + w / 2, 0)) + out * lift), tuple(along), tuple(y_axis), tuple(o)) @ spin,
                          warp=0.006, ragged=(0.0, 0.028), step=0.045, rows=4, bites=1, round_=0.003)
                y += w
    # The ridge: a log split and hollowed, laid over.
    pts = [(0.012 * math.sin(y * 4), y, RIDGE - 0.03 + 0.012 * math.sin(y * 3 + 1)) for y in np.linspace(-HD - 0.42, HD + 0.4, 46)]
    b.tube(shingle_m, pts, [0.052 * (1 + 0.1 * noise.noise(Vector((0, p[1] * 6, 1)))) for p in pts], sides=14, tile=1.0, cap_end=True)
    return b


def horn(b, base, way, size, broken=False):
    """A finial: the thin flame that stands on a Khmer gable, or what is left of one."""
    base, way = Vector(base), Vector(way).normalized()
    pts, widths = [], []
    n = 34
    for k in range(int(n * (0.42 if broken else 1)) + 1):
        t = k / n
        pts.append(base + Vector((0, 0, 1)) * size * (t - 0.12 * math.sin(t * 3)) + way * size * (0.42 * math.sin(t * 2.6) - 0.5 * t * t))
        widths.append(size * 0.17 * (1 - t) ** 0.8 + 0.006)
    b.sweep(carved_m, pts, way.cross(Vector((0, 0, 1))), widths, 0.04, tile=1, taper_thick=0.012 if not broken else 0.03)


def front():
    """What is seen first: posts, sill, jambs and lintel, the gable and its carving."""
    b = Batch("front")
    rng = np.random.default_rng(14)
    y = -HD - 0.03
    # Boards either side of the door, and over it.
    for s in (-1, 1):
        x0, x1 = sorted((s * (DOOR + 0.06), s * (HW + 0.02)))
        mid = (x0 + x1) / 2 + rng.normal(0, 0.01)
        for a, c in ((x0, mid), (mid, x1)):
            upright(b, timber_m, a, c - 0.004, FLOOR - 0.06, EAVES + 0.05, y, -1, "x", warp=0.006, ragged=(0.07, 0.0), split=True)
    for k, (a, c) in enumerate(((EAVES - 0.1, EAVES - 0.02), (EAVES - 0.02, EAVES + 0.07))):
        board(b, timber_m, 2 * HW + 0.1, c - a, 0.024, frame((0, y - 0.004, (a + c) / 2), (1, 0, 0), (0, 0, 1), (0, -1, 0)), warp=0.006)
    # The gable, boarded upright behind its carving.
    xs = np.linspace(-0.86, 0.86, 13)
    for a, c in zip(xs, xs[1:]):
        t = min(abs(a), abs(c)) / 1.02
        top = roof_at(min(1, max(0.0, t)))[1] - 0.1
        if top > EAVES + 0.09:
            upright(b, timber_m, a, c - 0.004, EAVES + 0.03, top, y + 0.045, -1, "x", warp=0.004, rows=4)
    h = cut(kbach_relief(360, 300, 11, "pediment"), 5, 0.5)
    # Weather has taken the carving off in places, down to the board.
    yy, xx = np.mgrid[:300, :360]
    for cx, cy, r in ((60, 40, 46), (292, 66, 34), (214, 196, 30), (150, 18, 26)):
        h *= 1 - np.clip(1.25 - np.hypot(xx - cx, yy - cy) / r, 0, 1) * 0.92
    relief_panel(b, carved_m, h, "tri", 1.36, 0.9, 0.034, frame((0.0, y + 0.012, EAVES + 0.09), (1, 0, 0), (0, 0, 1), (0, -1, 0)), nu=170 if QUICK else 300, nv=140 if QUICK else 250, tile=1)
    # Sill, jambs, lintel.
    beam(b, timber_m, (-HW - 0.13, y - 0.035, FLOOR - 0.06), (HW + 0.13, y - 0.035, FLOOR - 0.06), 0.14, 0.085, warp=0.004, bites=7)
    for s in (-1, 1):
        beam(b, timber_m, (s * (DOOR + 0.045), y - 0.02, FLOOR), (s * (DOOR + 0.045), y - 0.02, DOOR_TOP + 0.02), 0.075, 0.085, up=(0, -1, 0), warp=0.003, bites=6)
        beam(b, timber_m, (s * HW, y - 0.035, PORCH - 0.02), (s * HW, y - 0.035, EAVES + 0.08), 0.1, 0.06, up=(0, -1, 0), warp=0.006, bites=7)
    band = cut(kbach_relief(760, 92, 5, "band"), 4, 0.5)
    band[:, 120:210] *= 0.2
    board(b, timber_m, 2 * DOOR + 0.34, 0.135, 0.05, frame((0, y - 0.062, DOOR_TOP + 0.07), (1, 0, 0), (0, 0, 1), (0, -1, 0)), warp=0.002, ragged=(0.02, 0.0))
    relief_panel(b, carved_m, band, "rect", 2 * DOOR + 0.26, 0.105, 0.016, frame((0, y - 0.064, DOOR_TOP + 0.018), (1, 0, 0), (0, 0, 1), (0, -1, 0)), nu=220 if QUICK else 420, nv=30 if QUICK else 52, tile=1)
    # Bargeboards following the roof's curve, scalloped, and the flames at their feet and peak.
    for s in (-1, 1):
        pts, widths = [], []
        for k, t in enumerate(np.linspace(0.0, 1.03, 120)):
            x, z = roof_at(min(t, 1.0))
            if t > 1:
                x, z = x + (t - 1) * 1.0, z - (t - 1) * 0.4
            pts.append((s * x, -HD - 0.4, z + 0.005))
            widths.append(0.125 + 0.02 * abs(math.sin(k * 0.42)) - 0.03 * t)
        b.sweep(carved_m, pts, (0, 1, 0), widths, 0.034, tile=1)
        b.sweep(timber_m, [(p[0] * 0.985, p[1] - 0.022, p[2] - 0.012) for p in pts], (0, 1, 0), 0.035, 0.022, tile=1)
        foot = Vector(pts[-1])
        horn(b, foot - Vector((s * 0.05, 0, 0.02)), (s, 0, 0), 0.3 if s < 0 else 0.28, broken=s > 0)
    horn(b, (0, -HD - 0.4, RIDGE - 0.06), (0, -1, 0), 0.52, broken=True)
    for s in (-1, 1):
        for z in (FLOOR + 0.02, 1.2, 1.62, EAVES - 0.03):
            for x in (DOOR + 0.1, HW - 0.05):
                nail(b, (s * x, y - 0.001, z + rng.normal(0, 0.01)), (0, -1, 0))
    # The red cloth over the door, rotted to rags at its foot.
    for k, (x0, x1, drop) in enumerate(((-0.56, -0.36, 0.42), (-0.39, -0.12, 0.15), (-0.14, 0.14, 0.2), (0.1, 0.38, 0.14), (0.35, 0.57, 0.5))):
        def rag(u, v, x0=x0, x1=x1, drop=drop, k=k):
            x = x0 + (x1 - x0) * u
            fold = math.sin(u * 15 + k) * 0.014 * (0.35 + v) + 0.01 * math.sin(u * 41 + k * 2) * v
            end = drop * (0.78 + 0.42 * noise.noise(Vector((u * 3.4, k * 3.1, 2))) + 0.1 * noise.noise(Vector((u * 16, k, 5))) + 0.05 * noise.noise(Vector((u * 70, k, 5))))
            return (x + 0.016 * math.sin(v * 4 + k), y - 0.088 - 0.012 * math.sin(v * math.pi) + fold, DOOR_TOP + 0.13 - 0.012 * math.sin(u * math.pi) - end * v)
        b.grid(red_m, rag, 70, 44, uv=lambda u, v, d=drop, w=x1 - x0: (u * w, v * d))
    b.tube(thread_m, [(x, y - 0.094 - 0.004 * math.sin(x * 30), DOOR_TOP + 0.128 - 0.01 * math.cos(x * 3)) for x in np.linspace(-0.56, 0.58, 90)], 0.0055, sides=8, tile=0.1)
    return b


def face():
    """Kala, over the doors: one object of wood, shell and tusk."""
    parts = kala(-HD - 0.012, 0.005 if QUICK else 0.0026, face_m, shell_m, tusk_m, pitch_m)
    alone(*parts)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = parts[0]
    o.name = o.data.name = "face"
    return o


def leaf(s):
    """One door: three boards, two battens, a ring to pull it by. `s` -1 left, 1 right (as seen)."""
    b = Batch(f"door_{'left' if s < 0 else 'right'}")
    y0 = -HD - 0.045
    edges = np.array([0.004, 0.142, 0.268, DOOR - 0.004])
    for k, (a, c) in enumerate(zip(edges, edges[1:])):
        x0, x1 = sorted((s * a, s * c))
        upright(b, door_m, x0 + 0.0012, x1 - 0.0012, FLOOR + 0.008, DOOR_TOP - 0.006, y0 - 0.001 * (k % 2), -1, "x", thick=0.026, warp=0.0022, ragged=(0.016, 0.004), bites=5, rows=14, step=0.016, split=k == 1)
    for z in (FLOOR + 0.17, DOOR_TOP - 0.17):
        x0, x1 = sorted((s * 0.012, s * (DOOR - 0.012)))
        board(b, door_m, x1 - x0, 0.062, 0.02, frame(((x0 + x1) / 2, y0 - 0.0215, z), (1, 0, 0), (0, 0, 1), (0, -1, 0)), warp=0.0015, bites=3)
        for x in (0.07, 0.2, 0.34):
            nail(b, (s * x, y0 - 0.0225, z), (0, -1, 0))
        b.tube(iron_m, [(s * (DOOR - 0.004), y0 - 0.02, z - 0.045), (s * (DOOR - 0.004), y0 - 0.02, z + 0.045)], 0.009, sides=10, cap_end=True)
    # Nails driven into them afterwards, by everyone who was sent here to shut them: rows along
    # the edge where they meet, and wherever a hand could reach.
    rng = np.random.default_rng(40 + s)
    spots = [(0.028 + 0.012 * (k % 2) + rng.normal(0, 0.004), z) for k, z in enumerate(np.linspace(FLOOR + 0.06, DOOR_TOP - 0.05, 19))]
    spots += [(rng.uniform(0.06, DOOR - 0.03), rng.uniform(FLOOR + 0.04, DOOR_TOP - 0.04)) for _ in range(30)]
    for x, z in spots:
        if abs(z - 1.33) < 0.06 and x < 0.1:
            continue
        proud, lean = rng.uniform(0.003, 0.024), rng.normal(0, 0.35, 2)
        foot, top = Vector((s * x, y0 + 0.004, z)), Vector((s * x + lean[0] * proud, y0 - 0.004 - proud, z + lean[1] * proud - 0.2 * proud))
        b.tube(iron_m, [foot, top], 0.0031, sides=6)
        b.lathe(iron_m, [(0.0062, -0.0012), (0.0082, 0.0), (0.0074, 0.0021), (0.0005, 0.0028)], segments=9,
                xf=Matrix.Translation(top) @ (top - foot).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4(), radial=lambda a, h, q=rng.uniform(0, 6): 1 + 0.14 * math.sin(a * 3 + q))
    # The ring, hanging from its staple.
    # Forward of the boards: a cloth is laid between (build-shrine-bindings.py), and nailed.
    for x, z in (*((q, 1.782) for q in (0.016, 0.1, 0.19, 0.27)), *((0.276, q) for q in (1.62, 1.44, 1.25, 1.1)), *((q, 1.05) for q in (0.05, 0.16, 0.262))):
        x, z = x + rng.normal(0, 0.004), z + rng.normal(0, 0.005)
        b.lathe(iron_m, [(0.0075, -0.012), (0.0098, 0.0), (0.0088, 0.0024), (0.0005, 0.0034)], segments=10, xf=frame((s * x, y0 - 0.0335, z), (1, 0, 0), (0, 0, 1), (0, -1, 0)), radial=lambda a, h, q=rng.uniform(0, 6): 1 + 0.13 * math.sin(a * 3 + q))
    c = Vector((s * 0.052, y0 - 0.034, 1.36))
    b.lathe(iron_m, [(0.021, 0), (0.023, 0.002), (0.018, 0.0045), (0.006, 0.006)], xf=frame(tuple(c + Vector((0, 0.006, 0))), (1, 0, 0), (0, 0, 1), (0, -1, 0)), segments=20)
    ring = [c + Vector((0.033 * math.sin(a), -0.012 - 0.004 * math.cos(a), -0.032 + 0.033 * math.cos(a))) for a in np.linspace(0, math.tau, 44)]
    b.tube(iron_m, ring, 0.0046, sides=9)
    return b


def ties():
    """The red thread that holds the rings together, wound many times; and what is left when it parts."""
    b = Batch("tied")
    rng = np.random.default_rng(15)
    y = -HD - 0.098
    z = 1.328 - 0.026
    for k in range(34):
        o, a = rng.normal(0, 0.006, 3), rng.uniform(0, math.tau)
        rx, rz = 0.056 + rng.uniform(-0.006, 0.01), 0.011 + rng.uniform(0, 0.014)
        tilt = rng.normal(0, 0.22)
        pts = []
        for t in np.linspace(0, 1, 34):
            p = a + t * math.tau * 1.03
            x, d, h = math.cos(p) * rx, math.sin(p) * 0.011, math.sin(p * 2 + a) * rz * 0.6 + math.sin(p) * rz
            pts.append((x * math.cos(tilt) - h * math.sin(tilt) + o[0] * 0.5, y + d + o[1], z + x * math.sin(tilt) + h * math.cos(tilt) + o[2]))
        b.tube(thread_m, pts, 0.0011 + 0.0005 * rng.random(), sides=5, tile=0.05)
    for k in range(11):
        x = rng.normal(0, 0.016)
        long = rng.uniform(0.06, 0.34)
        pts = [(x + 0.008 * math.sin(t * 5 + k) * t + rng.normal(0, 0.0006), y - 0.012 + 0.008 * math.sin(t * 3 + k), z - long * t) for t in np.linspace(0, 1, 26)]
        b.tube(thread_m, pts, 0.0011, sides=5, tile=0.05)
    left = []
    for s in (-1, 1):
        p = Batch(f"parted_{'left' if s < 0 else 'right'}")
        for k in range(15):
            long = rng.uniform(0.07, 0.38)
            x = s * 0.052 + rng.normal(0, 0.009)
            pts = [(x + 0.012 * math.sin(t * 6 + k) * t, y - 0.006 + 0.01 * math.sin(t * 4 + k), z - 0.008 + 0.012 * math.sin(t * 9) * (1 - t) - long * t) for t in np.linspace(0, 1, 28)]
            p.tube(thread_m, pts, 0.0012, sides=5, tile=0.05)
        left.append(p)
    return b, left


# ------------------------------------------------------------------ the fig's hand
def spline(points, step=0.03):
    """A smooth line through `points`, evenly cut."""
    p = [Vector(q) for q in points]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        n = max(2, int((p[i + 1] - p[i]).length / step))
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * p[i] + (p[i + 1] - p[i - 1]) * t + (2 * p[i - 1] - 5 * p[i] + 4 * p[i + 1] - p[i + 2]) * t * t
                              + (3 * p[i] - p[i - 1] - 3 * p[i + 1] + p[i + 2]) * t ** 3))
    out.append(p[-2])
    return out


# From the tree over the ridge, and then the fingers: (points, thickness at their start and tip).
PALM = [(0.5, 5.0, 0.1), (0.42, 3.9, 0.75), (0.25, 2.7, 1.95), (0.1, 1.6, 2.95), (0.03, 0.85, 3.32), (0.0, 0.35, 3.36)]
FINGERS = [
    ([(0.0, 0.6, 3.34), (-0.32, 0.0, 3.1), (-0.62, -0.5, 2.72), (-0.86, -0.9, 2.28), (-0.9, -1.04, 1.86), (-0.79, -0.86, 1.4), (-0.76, -0.88, 0.8), (-0.86, -1.02, 0.46), (-1.04, -1.3, 0.12), (-1.3, -1.66, -0.08)], 0.14, 0.05),
    ([(0.0, 0.5, 3.36), (-0.2, -0.25, 3.28), (-0.4, -0.82, 2.98), (-0.58, -1.08, 2.62), (-0.68, -1.06, 2.22), (-0.67, -0.86, 1.86), (-0.6, -0.74, 1.5), (-0.53, -0.72, 1.16), (-0.47, -0.73, 0.98)], 0.125, 0.02),
    ([(0.02, 0.5, 3.38), (0.06, -0.3, 3.42), (0.1, -0.88, 3.26), (0.2, -1.07, 2.97), (0.36, -1.07, 2.7), (0.5, -1.06, 2.42), (0.6, -1.0, 2.14), (0.6, -0.84, 1.86), (0.56, -0.76, 1.62)], 0.12, 0.02),
    ([(0.03, 0.5, 3.36), (0.3, -0.2, 3.2), (0.52, -0.8, 2.86), (0.62, -1.08, 2.46), (0.62, -1.0, 2.04), (0.63, -0.78, 1.66), (0.61, -0.75, 1.2), (0.66, -0.82, 0.74), (0.78, -0.98, 0.45), (0.96, -1.3, 0.12), (1.16, -1.72, -0.08)], 0.14, 0.05),
    ([(0.05, 0.6, 3.32), (0.5, 0.25, 2.95), (0.92, 0.0, 2.4), (1.1, -0.12, 1.9), (0.86, -0.1, 1.45), (0.82, -0.14, 0.85), (1.0, -0.2, 0.42), (1.24, -0.42, 0.08), (1.6, -0.7, -0.08)], 0.14, 0.045),
    ([(-0.02, 0.7, 3.32), (-0.52, 0.42, 2.94), (-0.94, 0.28, 2.38), (-1.1, 0.2, 1.88), (-0.86, 0.22, 1.4), (-0.84, 0.16, 0.85), (-1.02, 0.1, 0.42), (-1.3, 0.0, 0.06), (-1.7, -0.14, -0.08)], 0.13, 0.04),
]


def roots(held):
    """The hand that has closed on the house: bone-thick roots grown over it and into one another."""
    b = Batch("roots")
    rng = np.random.default_rng(16)
    tree = BVHTree.FromPolygons(*held)

    def laid(p, r, pull=1.0):
        """`p` brought to lie on the house, if the house is near."""
        near = tree.find_nearest(p)
        if near[0] is None:
            return p
        inside = (p - near[0]).dot(near[1]) < 0
        if inside or near[3] < r * 1.7:
            return p.lerp(near[0] + near[1] * r * 0.5, pull)
        return p

    def run(points, r0, r1, sides=14, knuckles=True, seed=0.0):
        pts, rad = [], []
        total = len(points)
        for i, p in enumerate(points):
            t = i / max(1, total - 1)
            r = r0 + (r1 - r0) * t ** 0.8
            if knuckles:
                r *= 1 + 0.2 * max(0, math.sin(t * 17 + seed * 3)) ** 3
            r *= 1 + 0.16 * noise.noise(Vector((t * 9, seed, 1)))
            sway = Vector((noise.noise(Vector((t * 7, seed, 3))), noise.noise(Vector((t * 7, seed, 7))), noise.noise(Vector((t * 7, seed, 11))))) * 0.035
            q = laid(p + sway * min(1, t * 6), r)
            pts.append(q)
            rad.append(r)
        for _ in range(3):
            pts = [pts[0]] + [(pts[i - 1] + pts[i] * 2 + pts[i + 1]) / 4 for i in range(1, total - 1)] + [pts[-1]]
        b.tube(bark_m, pts, rad, sides=sides, tile=1, cap_end=True)
        return pts, rad

    # The arm: several roots twisted together.
    arm = spline(PALM, 0.05)
    for k in range(6):
        line = []
        for i, p in enumerate(arm):
            t = i / (len(arm) - 1)
            a = k * math.tau / 6 + t * 2.4
            spread = 0.16 - 0.05 * t
            line.append(p + Vector((math.cos(a) * spread * 1.15, 0.0, math.sin(a) * spread * 0.8)))
        run(line, rng.uniform(0.15, 0.2), rng.uniform(0.1, 0.14), 14, False, k * 3.3)
    mains = []
    for k, (points, r0, r1) in enumerate(FINGERS):
        mains.append(run(spline(points), r0, r1, 16, True, k * 5.1 + 1))
        # A second root beside each, crossing over it.
        if len(points) > 8:
            side = spline(points)
            run([p + Vector((0.07 * math.sin(i * 0.05 + k), 0.06 * math.cos(i * 0.06 + k * 2), 0.0)) for i, p in enumerate(side)], r0 * 0.5, r1 * 0.5, 12, False, k * 7.7 + 2)
    # Small ones let down from the big ones, feeling their way over the boards to the ground.
    for k in range(40 if not QUICK else 26):
        pts, rad = mains[int(rng.integers(len(mains)))]
        i = int(rng.uniform(0.12, 0.8) * len(pts))
        p, r = pts[i].copy(), rad[i] * rng.uniform(0.16, 0.34)
        go = Vector((rng.normal(0, 0.5), rng.normal(-0.1, 0.4), -0.75)).normalized()
        line = [p.copy()]
        for step in range(130):
            go = (go + Vector((rng.normal(0, 0.16), rng.normal(0, 0.12), rng.normal(-0.06, 0.09)))).normalized()
            p = p + go * 0.034
            # They keep clear of the doorway: it was opened too often.
            if p.y < -0.45 and abs(p.x) < DOOR + 0.1 and 0.4 < p.z < DOOR_TOP + 0.1:
                p.x = math.copysign(DOOR + 0.1, p.x or 1)
            # And off his face.
            if p.y < -0.45 and 1.9 < p.z < 3.0 and abs(p.x) < 0.6:
                p.y, p.x = min(p.y, -0.98), p.x + math.copysign(0.02, p.x or 1)
            near = tree.find_nearest(p)
            if near[0] is not None and (near[3] < 0.16 or (p - near[0]).dot(near[1]) < 0):
                p = near[0] + near[1] * r * 0.5
            line.append(p.copy())
            if p.z < -0.06 or len(line) > 8 and rng.random() < 0.009 or near[3] > 0.22 and p.z > 0.5:
                break
        if len(line) > 9:
            run(line, r, r * 0.45, 9, False, k * 1.9 + 50)
    return b


def fused(o, voxel, smooth):
    """Roots that touched long ago and grew together."""
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel
    s = o.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, smooth
    alone(o)
    for k in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=k.name)
    me = o.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    no = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    me.vertices.foreach_get("normal", no)
    co, no = co.reshape(-1, 3), no.reshape(-1, 3)
    # Sinews along them and creases across.
    lift = np.array([0.011 * noise.noise(Vector((p[0] * 16, p[1] * 16, p[2] * 2.4))) + 0.005 * noise.noise(Vector((p[0] * 42, p[1] * 42, p[2] * 9)))
                     + 0.0032 * noise.noise(Vector((p[0] * 14, p[1] * 14, p[2] * 78))) for p in co], np.float32)
    me.vertices.foreach_set("co", (co + no * lift[:, None]).ravel())
    me.materials.clear()
    me.materials.append(bark_m)
    for p in me.polygons:
        p.use_smooth = True
    me.update()
    return o


# ------------------------------------------------------------------ what people left
STEPS = ((0.34, -1.03), (0.175, -1.36))


def candles():
    """(x, y, z of its foot, height, thickness, burning): thick round the door, fewer lower down."""
    rng = np.random.default_rng(17)
    spots = []

    def clump(cx, cy, z, n, wide, deep, tall):
        for _ in range(n):
            for _ in range(60):
                x, y = cx + rng.uniform(-1, 1) * wide, cy + rng.uniform(-1, 1) * deep
                r = rng.uniform(0.011, 0.02)
                if all(math.hypot(x - q[0], y - q[1]) > (r + q[4]) * 1.5 for q in spots):
                    near = 1 - math.hypot((x - cx) / wide, (y - cy) / deep) * 0.5
                    spots.append((x, y, z, max(0.024, tall * 1.35 * near * rng.uniform(0.35, 1.2)), r, rng.random() < 0.62))
                    break
    clump(-0.56, -0.76, PORCH, 12, 0.17, 0.07, 0.14)
    clump(0.55, -0.76, PORCH, 11, 0.16, 0.07, 0.12)
    clump(-0.66, -1.03, 0.34, 6, 0.1, 0.09, 0.1)
    clump(0.66, -1.03, 0.34, 7, 0.1, 0.09, 0.11)
    clump(0.0, -0.73, PORCH, 5, 0.1, 0.045, 0.07)
    return spots


def wax_mass(spots):
    b = Batch("wax")
    rng = np.random.default_rng(18)
    for x, y, z, tall, r, burning in spots:
        top = z + tall
        prof = [(r * 1.9, z - 0.004), (r * 1.35, z + 0.006), (r * 1.06, z + min(0.016, tall * 0.4)), (r * 0.98, z + tall * 0.6), (r * 1.0, top - 0.003), (r * 0.92, top), (r * 0.62, top - 0.004), (r * 0.2, top - 0.006)]
        seed = rng.uniform(0, 9)
        b.lathe(wax_m, [(a, h - z) for a, h in prof], xf=place(x, y, z, rx=rng.normal(0, 0.04), ry=rng.normal(0, 0.04)), segments=18,
                radial=lambda a, h, s=seed: 1 + 0.1 * math.sin(a * 2 + s) + 0.06 * math.sin(a * 5 + s * 2 + h * 40))
        b.tube(cut_m, [(x, y, top - 0.008), (x + 0.0015, y, top + 0.004), (x + 0.004, y - 0.001, top + 0.01)], 0.0013, sides=5)
        # Runs down its sides, and over the edge of the step.
        for _ in range(int(rng.integers(3, 7))):
            a = rng.uniform(0, math.tau)
            start_h = top - rng.uniform(0, 0.2) * tall
            long = rng.uniform(0.4, 1.0) * (start_h - z)
            pts = [(x + math.cos(a) * r * (1.0 + 0.35 * t * t), y + math.sin(a) * r * (1.0 + 0.35 * t * t), start_h - long * t) for t in np.linspace(0, 1, 9)]
            b.tube(wax_m, pts, [0.0026 * (0.7 + 0.9 * t) for t in np.linspace(0, 1, 9)], sides=7, cap_end=True)
    # The pools they stand in.
    for cx, cy, z, wide, deep, edge in ((-0.56, -0.77, PORCH, 0.23, 0.115, -0.88), (0.55, -0.77, PORCH, 0.22, 0.115, -0.88), (-0.66, -1.04, 0.34, 0.15, 0.13, -1.21),
                                        (0.66, -1.04, 0.34, 0.15, 0.13, -1.21), (0.0, -0.735, PORCH, 0.14, 0.07, -0.88)):
        for _ in range(22):
            x, y = cx + rng.normal(0, 0.42) * wide, cy + rng.normal(0, 0.42) * deep
            s = rng.uniform(0.022, 0.06)
            b.lathe(wax_m, [(s * 1.15, -0.006), (s, 0.002), (s * 0.82, 0.0065), (s * 0.4, 0.0085), (0.0005, 0.009)], xf=place(x, max(y, edge + 0.03), z), segments=22,
                    radial=lambda a, h, q=rng.uniform(0, 9): 1 + 0.17 * math.sin(a * 2 + q) + 0.1 * math.sin(a * 3 + q * 2) + 0.05 * math.sin(a * 7 + q))
        for _ in range(13):
            x = cx + rng.uniform(-0.9, 0.9) * wide
            long = rng.uniform(0.03, 0.15)
            pts = [(x, edge + 0.045, z + 0.004), (x, edge + 0.012, z + 0.004), (x + 0.001, edge - 0.006, z - 0.006)] + [(x + 0.004 * math.sin(t * 6 + x * 50), edge - 0.009, z - 0.01 - long * t) for t in np.linspace(0.1, 1, 9)]
            fat = rng.uniform(0.0035, 0.0065)
            b.tube(wax_m, pts, [fat] * 3 + [fat * (0.9 - 0.25 * t + 0.55 * max(0, t - 0.8) * 3) for t in np.linspace(0.1, 1, 9)], sides=9, cap_end=True)
    return b


def votive(which):
    """One of the little people: seated, no arms to speak of, two holes poked for eyes and one for a mouth."""
    rng = np.random.default_rng(30 + which)
    tall = (0.125, 0.145, 0.11)[which]
    bm = bmesh.new()

    def lump(x, y, z, rx, ry, rz, turn=0.0):
        m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "X") @ Matrix.Diagonal((rx, ry, rz, 1))
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1, matrix=m)
    k = tall / 0.125
    head = Vector(((0.004, -0.003, 0.002)[which], -0.006 * k, 0.099 * k))
    lump(0, 0.004 * k, 0.024 * k, 0.034 * k, 0.03 * k, 0.026 * k)
    lump(0, 0.004 * k, 0.05 * k, 0.025 * k, 0.02 * k, 0.034 * k)
    lump(*head, 0.0205 * k, 0.0205 * k, 0.026 * k)
    lump(0, 0, 0.078 * k, 0.013 * k, 0.012 * k, 0.014 * k)
    for s in (-1, 1):
        lump(s * 0.023 * k, -0.018 * k, 0.014 * k, 0.015 * k, 0.026 * k, 0.012 * k, 0.1)
        lump(s * 0.024 * k, -0.004 * k, 0.05 * k, 0.008 * k, 0.01 * k, 0.024 * k, -0.5)
    if which == 1:
        lump(0, 0.018 * k, 0.11 * k, 0.012 * k, 0.012 * k, 0.012 * k)
    me = bpy.data.meshes.new(f"votive_{which}")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(f"votive_{which}", me)
    coll.objects.link(o)
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.0017
    s = o.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, 4
    alone(o)
    for q in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=q.name)
    eyes = [(head.x + sx * 0.0084 * k, head.z + 0.0055 * k, 0.0058 * k, 0.0062 * k, 0.015 * k) for sx in (-1, 1)]
    mouth = (head.x + 0.0006, head.z - 0.0118 * k, (0.0048, 0.0062, 0.0042)[which] * k, (0.0092, 0.0074, 0.0098)[which] * k, 0.017 * k)
    for v in o.data.vertices:
        p = v.co
        squeeze = 0.0011 * noise.noise(Vector((p.x * 90, p.y * 90, p.z * 90 + which * 9))) + 0.0016 * noise.noise(Vector((p.x * 34, p.y * 34, p.z * 34 + which * 5)))
        p += v.normal * squeeze
        if p.y < head.y and p.z > 0.08 * k:
            for x, z, rx, rz, deep in (*eyes, mouth):
                d = ((p.x - x) / rx) ** 2 + ((p.z - z) / rz) ** 2
                p.y += deep * math.exp(-(d ** 2)) - 0.0012 * math.exp(-((d - 2.1) / 0.8) ** 2)
        p.z = max(p.z, 0.0)
    o.data.materials.append(clay_m)
    for q in o.data.polygons:
        q.use_smooth = True
    # A thread round each neck, and round the arms of one.
    t = Batch("noose")
    for j in range(5):
        z = (0.0775 + 0.0016 * j) * k
        ring = [((0.0148 + 0.0006 * (j % 2)) * k * math.cos(a) + head.x * 0.5, (0.0146 + 0.0006 * (j % 2)) * k * math.sin(a) + 0.001 * k, z + 0.0012 * k * math.sin(a + j)) for a in np.linspace(0, math.tau, 26)]
        t.tube(thread_m, ring, 0.0009, sides=6)
    t.tube(thread_m, [(0.004 * k + 0.004 * u, -0.0155 * k - 0.006 * k * math.sin(u * 3), (0.078 - 0.05 * u) * k) for u in np.linspace(0, 1, 16)], 0.0008, sides=6)
    if which == 1:
        for j in range(4):
            t.tube(thread_m, [(0.0335 * k * math.cos(a), 0.0285 * k * math.sin(a), (0.046 + 0.0035 * j + 0.002 * math.sin(a * 2 + j)) * k) for a in np.linspace(0, math.tau, 30)], 0.0009, sides=6)
    cord = joined(t, f"noose_{which}")
    alone(cord, o)
    bpy.ops.object.join()
    return o


def straw(g):
    c = g.mix(g.noise(1, 5, 0.6, (90, 90, 9), 3), (0.3, 0.2, 0.085), (0.1, 0.062, 0.03))
    c = g.mix(g.ramp(g.noise(30, 6, 0.7, seed=5), 0.5, 0.66, 0, 0.8), c, (0.028, 0.018, 0.011))
    c, r, m = aged(g, c, 0.86, 0.0, 0.15)
    return c, r, m, g.noise(1, 4, 0.6, (300, 300, 14), 7), 0.0006


def shroud(g):
    """A head's wrapping: a scrap of white cloth, wet through where the face would be."""
    weave = g.grey(scan(g, "rough_linen", 9.0))
    c = g.mix(g.ramp(weave, 0.1, 0.6), (0.13, 0.1, 0.07), (0.42, 0.36, 0.265))
    c = g.mix(g.ramp(g.noise(38, 7, 0.7, seed=3), 0.46, 0.66, 0, 0.8), c, (0.09, 0.055, 0.03))
    front = g.ramp(normal_of(g, 1), -0.1, -0.75)
    c = g.mix(g.math("MULTIPLY", front, g.ramp(g.noise(46, 6, 0.66, seed=5), 0.42, 0.56, 0.1, 0.92)), c, (0.035, 0.008, 0.005))
    c, r, m = aged(g, c, 0.93, 0.0, 0.1)
    return c, r, m, weave, 0.0008


straw_m, shroud_m = surface("M_straw", straw), surface("M_shroud", shroud)


def effigy(which):
    """A straw person as long as a hand, hung by the neck on red thread: one with its arms out,
    one bound from neck to foot. Its own origin is the top of the thread."""
    b = Batch(f"effigy_{which}")
    rng = np.random.default_rng(60 + which)
    neck = -0.075

    def bundle(a, c, n, r0, r1, waist=(), loose=0.006):
        a, c = Vector(a), Vector(c)
        way = (c - a).normalized()
        side = way.orthogonal().normalized()
        other = way.cross(side)
        for _ in range(n):
            q, d = rng.uniform(0, math.tau), math.sqrt(rng.random())
            early, late = rng.uniform(-0.012, 0.006), rng.uniform(-0.016, 0.012)
            pts = []
            for t in np.linspace(0, 1, 11):
                r = (r0 + (r1 - r0) * t) * d
                for at in waist:
                    r *= 1 - 0.42 * math.exp(-((t - at) / 0.07) ** 2)
                wob = loose * noise.noise(Vector((q * 3, t * 3, which * 7)))
                pts.append(a + way * ((c - a).length * t + early * (1 - t) + late * t) + side * (math.cos(q) * r + wob) + other * (math.sin(q) * r + wob * 0.6))
            b.tube(straw_m, pts, rng.uniform(0.0009, 0.0016), sides=5)

    def wound(c, r, turns, rise, way=(0, 0, 1), thick=0.0011):
        c, way = Vector(c), Vector(way)
        side = way.orthogonal().normalized()
        other = way.cross(side)
        pts = []
        for t in np.linspace(0, 1, turns * 14):
            q = t * turns * math.tau
            pts.append(c + way * (rise * (t - 0.5) + 0.0012 * math.sin(q * 0.37 + which)) + side * math.cos(q) * r * (1 + 0.05 * math.sin(q * 2.3)) + other * math.sin(q) * r)
        b.tube(thread_m, pts, thick, sides=6)
    if which == 0:
        bundle((0, 0, neck - 0.004), (0.002, 0, neck - 0.088), 58, 0.0115, 0.015, (0.1, 0.62))
        bundle((-0.058, 0.001, neck - 0.024), (0.058, -0.001, neck - 0.02), 34, 0.0075, 0.0075, (0.12, 0.5, 0.88))
        for s in (-1, 1):
            bundle((s * 0.006, 0, neck - 0.08), (s * 0.02, 0.002, neck - 0.142), 24, 0.0085, 0.0075, (0.8,))
            wound((s * 0.044, 0, neck - 0.0225), 0.0062, 3, 0.004, (1, 0, 0))
            wound((s * 0.0168, 0.0016, neck - 0.13), 0.0062, 3, 0.004)
        wound((0, 0, neck - 0.056), 0.0118, 5, 0.008)
        for s in (-1, 1):
            b.tube(thread_m, [(s * 0.013 * math.cos(q), 0.0118 * math.sin(q) - 0.0005, neck - 0.022 - 0.02 * math.sin(q * 0.5 + (0 if s > 0 else 1.5))) for q in np.linspace(0, math.tau, 24)], 0.0011, sides=6)
    else:
        bundle((0, 0, neck - 0.004), (0.001, 0.002, neck - 0.15), 84, 0.0125, 0.013, (0.12, 0.3, 0.48, 0.66, 0.86), 0.004)
        for k in range(7):
            wound((0, 0.0004 * k, neck - 0.018 - k * 0.0182), 0.0122, 3 + k % 2, 0.0075)
    # The head: rag over a knot of straw, pulled in at the neck and left to hang a little.
    tilt = (0.35, -0.22)[which]

    def wrap_(u, v):
        q = u * math.tau
        r = 0.0168 * math.sin(min(1, v * 1.28) * math.pi * 0.86 + 0.06) ** 0.72 if v < 0.74 else 0.0088 + (v - 0.74) * 0.062
        pleat = 1 + (0.02 + 0.2 * max(0, v - 0.52)) * math.sin(q * 9 + 1.3 * math.sin(v * 6)) + 0.1 * noise.noise(Vector((math.cos(q) * 1.6, math.sin(q) * 1.6, v * 4 + which * 5)))
        x, y, z = math.cos(q) * r * pleat, math.sin(q) * r * pleat * 1.05, neck + 0.0385 - v * 0.052
        # Pressed in where somebody's thumbs were.
        for ex, ez, deep in ((-0.0062, neck + 0.0235, 0.0046), (0.0062, neck + 0.0235, 0.0046), (0.0, neck + 0.0125, 0.0042)):
            if y < 0:
                y += deep * math.exp(-(((x - ex) / 0.0034) ** 2 + ((z - ez) / 0.0038) ** 2))
        lean = tilt * max(0, z - neck) / 0.0385
        return (x + lean * 0.02, y, z)
    b.grid(shroud_m, wrap_, 90, 60)
    wound((0, 0, neck), 0.0092, 6, 0.006)
    # What it hangs by.
    b.tube(thread_m, [(0.0008 * math.sin(t * 9), 0.008 * (1 - t) ** 2 + 0.0006, neck + 0.002 + (0.075 - 0.002) * t) for t in np.linspace(0, 1, 18)], 0.0012, sides=6)
    return joined(b, f"effigy_{which}")


# ------------------------------------------------------------------ looking, baking, writing
def look_at(tag, views, lights, res=(760, 760), samples=20):
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.012
    scene.view_settings.view_transform = "AgX"
    lamps = []
    for x, y, z, power in lights:
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
        lamp.data.energy, lamp.data.shadow_soft_size, lamp.data.color = power, 0.03, (1, 0.62, 0.32)
        lamp.location = (x, y, z)
        coll.objects.link(lamp)
        lamps.append(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    coll.objects.link(cam)
    scene.camera = cam
    for name, eye, at, lens in views:
        cam.location, cam.data.lens = eye, lens
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(LOOK, f"os_{tag}_{name}.png")
        bpy.ops.render.render(write_still=True)
    for o in (*lamps, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def polygons(objects):
    """All of `objects` as one list of points and faces, where they stand."""
    verts, faces = [], []
    for o in objects:
        base = len(verts)
        verts += [tuple(o.matrix_world @ v.co) for v in o.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in o.data.polygons]
    return verts, faces


def write(name, objects):
    alone(*objects)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                              export_animations=False, export_image_format="JPEG", export_image_quality=94, export_vertex_color="NONE")
    print("wrote", path, os.path.getsize(path))


def leaned(o):
    o.matrix_world = LEAN.copy()
    return o


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


SIZE = 1024 if QUICK else 2048
made = []
need = {"house": ("walls", "front", "platform"), "front": ("walls", "front", "face", "platform"), "face": ("front", "face"), "doors": ("doors",), "roots": ("walls", "front", "platform", "roots"),
        "small": (), "peek": ("face",), "look": ("walls", "front", "face", "platform", "doors", "roots", "wax")}[PART]
high = {}
if "platform" in need:
    high["platform"] = joined(platform(), "platform")
if "walls" in need:
    high["walls"] = leaned(joined(walls(), "walls"))
if "front" in need:
    high["front"] = leaned(joined(front(), "front"))
if "face" in need:
    high["face"] = leaned(face())
if "doors" in need:
    for s in (-1, 1):
        o = leaned(joined(leaf(s), f"door_{'left' if s < 0 else 'right'}"))
        high[o.name] = o
    tied, parted = ties()
    high["tied"] = leaned(joined(tied, "tied"))
    for p in parted:
        high[p.name] = leaned(joined(p, p.name))
bpy.context.view_layer.update()
if "roots" in need:
    high["roots"] = fused(joined(roots(polygons([high[k] for k in ("walls", "front", "platform")])), "roots"), 0.02 if QUICK else 0.0135, 5)
if "wax" in need:
    high["wax"] = joined(wax_mass(candles()), "wax")
for k, o in high.items():
    print("high", k, tris(o), flush=True)

if PART == "peek":
    look_at("face", [("face", (0.2, -2.5, 1.6), (0, -0.6, 2.22), 58), ("near", (0.45, -1.5, 1.75), (0.06, -0.7, 2.2), 45)], [(0.5, -1.9, 1.3, 70), (-0.6, -1.2, 0.8, 35), (0.9, -2.4, 2.6, 40)], samples=32)
    sys.exit(0)
if PART == "look":
    for k in ("parted_left", "parted_right"):
        high[k].hide_render = True
    glow = [(x, y, z + tall + 0.03, 1.6) for x, y, z, tall, r, burning in candles() if burning]
    look_at("high", [("front", (0.35, -4.3, 1.6), (0, 0, 1.5), 34), ("near", (0.25, -2.3, 1.6), (0, -0.6, 1.35), 30), ("side", (-3.2, -2.6, 1.6), (0, 0, 1.5), 32)], [*glow[::3], (1.2, -3.2, 1.3, 60)])
    sys.exit(0)

if PART == "house":
    # Seen from the trail's end down to its rear: the platform's back, three walls, the roof.
    high["front"].hide_render = False
    low = bake(high["walls"], 46000, SIZE, QUICK, "old_shrine", 0.012, 0.035)
    low.matrix_world = LEAN.copy()
    made = [low]
elif PART == "front":
    low = bake(high["front"], 42000, SIZE, QUICK, "old_shrine", 0.007, 0.022)
    low.matrix_world = LEAN.copy()
    low.hide_render = True
    stone = bake(high["platform"], 16000, SIZE, QUICK, "old_shrine", 0.012, 0.035)
    made = [low, stone]
elif PART == "face":
    low = bake(high["face"], 26000, SIZE, QUICK, "old_shrine", 0.006, 0.02)
    low.matrix_world = LEAN.copy()
    made = [low]
elif PART == "doors":
    for k in high:
        high[k].hide_render = True
    for s, side in ((-1, "left"), (1, "right")):
        o = high[f"door_{side}"]
        o.hide_render = False
        low = bake(o, 4200, SIZE, QUICK, "old_shrine", 0.005, 0.014)
        o.hide_render = low.hide_render = True
        ends = high[f"parted_{side}"]
        ends.hide_render = False
        cord = bake(ends, 2600, 256, QUICK, "old_shrine", 0.002, 0.006)
        ends.hide_render = cord.hide_render = True
        # Both turn on the door's outer edge.
        hinge = Vector((s * (DOOR - 0.004), -HD - 0.065, FLOOR))
        for m in (low, cord):
            m.data.transform(Matrix.Translation(-hinge))
            m.matrix_world = LEAN @ Matrix.Translation(hinge)
        made += [low, cord]
    high["tied"].hide_render = False
    knot = bake(high["tied"], 5200, 512, QUICK, "old_shrine", 0.002, 0.006)
    knot.matrix_world = LEAN.copy()
    made.append(knot)
elif PART == "roots":
    # Sora stands a step from the fingers that close over the front; nobody sees the arm behind.
    seen = lambda c: 1.0 if c.y < 0.1 else max(0.28, 1.0 - 0.8 * (c.y - 0.1))
    made = [bake(high["roots"], 34000, SIZE, QUICK, "old_shrine", 0.03, 0.09, share=seen)]
elif PART == "small":
    spots = candles()
    mass = joined(wax_mass(spots), "wax")
    made = [bake(mass, 15000, SIZE, QUICK, "old_shrine", 0.004, 0.012)]
    mass.hide_render = made[0].hide_render = True
    for which in range(3):
        o = votive(which)
        print("high votive", tris(o))
        low = bake(o, 1900, 512, QUICK, "old_shrine", 0.002, 0.007)
        o.hide_render = low.hide_render = True
        made.append(low)
        if LOOK:
            high[f"votive_{which}"] = o
    for which in range(2):
        o = effigy(which)
        print("high effigy", tris(o))
        low = bake(o, 3000, 1024, QUICK, "old_shrine", 0.0016, 0.006)
        o.hide_render = low.hide_render = True
        made.append(low)
    for k, (x, y, z, tall, r, burning) in enumerate(spots):
        if burning:
            e = bpy.data.objects.new(f"old_shrine_wick_{k}", None)
            e.location = (x + 0.003, y, z + tall + 0.012)
            coll.objects.link(e)
            made.append(e)
if LOOK:
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o not in made
    views = [("front", (0.35, -4.3, 1.6), (0, 0, 1.5), 34), ("near", (0.25, -2.3, 1.6), (0, -0.6, 1.35), 30)]
    lamp = [(1.2, -3.2, 1.3, 120), (-0.6, -1.6, 0.8, 30)]
    if PART == "small":
        for which, o in enumerate(made[1:4]):
            o.location = (-0.2 + which * 0.2, -1.6, 0.4)
        for which, o in enumerate(made[4:6]):
            o.location = (-0.1 + which * 0.2, -1.6, 0.9)
        views = [("wax", (0.0, -2.0, 1.1), (-0.3, -0.9, 0.5), 35), ("votives", (0.05, -2.15, 0.6), (0, -1.6, 0.46), 45), ("effigies", (0.02, -2.1, 0.85), (0, -1.6, 0.8), 50)]
        lamp = [(-0.5, -2.2, 1.0, 40)]
    if PART == "face":
        views = [("face", (0.25, -2.5, 1.6), (0, -0.6, 2.2), 55), ("side", (1.1, -1.7, 1.7), (0.05, -0.6, 2.15), 50)]
        lamp = [(0.5, -1.9, 1.3, 40), (-0.6, -1.2, 0.8, 20)]
    if PART == "doors":
        views = [("outside", (0.1, -1.75, 1.4), (0, -0.6, 1.33), 45), ("inside", (0.1, 0.9, 1.45), (0, -0.6, 1.33), 45)]
        lamp = [(-0.5, -1.8, 1.6, 40), (0.5, 0.6, 1.6, 30)]
    look_at(f"{PART}_low", views, lamp)
    if PART == "small":
        for o in made[1:6]:
            o.location = (0, 0, 0)
write(PART, made)
