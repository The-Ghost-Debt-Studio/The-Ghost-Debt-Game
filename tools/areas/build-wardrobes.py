"""Episode 1's three wardrobes: no two alike, and all with doors that open.

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-wardrobes.py
    node tools/optimize-assets.mjs ep1/wardrobe_sok.glb
    node tools/optimize-assets.mjs ep1/wardrobe_kanha.glb
    node tools/optimize-assets.mjs ep1/wardrobe_sora.glb

Sok's is a village carver's rosewood press, dark and heavy, a lotus medallion on each door
and long brass plates. Kanha's came up the river with the French: a softwood armoire painted
celadon for a girl's room, a garland over the doors, the paint since gone to flakes. Sora's,
in the Phnom Penh flat, is town furniture of 1930: teak veneer, stepped, with a sunburst.

The village pair are built to the same plan, which the hiding needs (WalkerModels.ts): 0.9 m
between the sides, 0.8 m deep, louvres at the eye. Sora's is the size of the plain one it
replaces, 1.15 m wide and 0.62 m deep. Three objects come out of each, sharing one texture
set: `<id>_case`, `<id>_door_a` and `<id>_door_b`, the doors about their own hinges.
Blender metres, origin on the floor in the middle, the doors towards -Y.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, bake, border, cut, joined, start, surface  # noqa: E402
from shrine_craft import Batch, frame, kbach_relief, moulding, place, relief_panel  # noqa: E402

OUT = os.path.join(ROOT, "public/assets/ep1")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
ONLY = ARGS[ARGS.index("--only") + 1] if "--only" in ARGS else None
SIZE = 1024 if QUICK else 2048
FINE = 0.55 if QUICK else 1.0

HX, HY = 0.444, -0.405       # the hinges, either side
APART = 1.4                  # how far the doors are stood off while the age is worked out

scene = start()


# ------------------------------------------------------------------ surfaces
def grained(g, name, kind, per_metre, upright, colour=True, shift=0.0):
    """Boards' grain: up the part, or along it."""
    geo = g.new("ShaderNodeNewGeometry")
    n = g.new("ShaderNodeSeparateXYZ")
    g.link(geo.outputs["True Normal"], n.inputs[0])
    p = g.new("ShaderNodeSeparateXYZ")
    g.link(g.coords, p.inputs[0])
    x, y, z = p.outputs
    side = g.math("GREATER_THAN", g.math("ABSOLUTE", n.outputs[0]), 0.7)
    flat = g.math("GREATER_THAN", g.math("ABSOLUTE", n.outputs[2]), 0.7)

    def pick(f, a, b):
        return g.math("ADD", g.math("MULTIPLY", b, f), g.math("MULTIPLY", a, g.math("SUBTRACT", 1.0, f)))

    across = pick(side, x, y)
    u, v = (z, across) if upright else (across, z)
    if not upright:
        v = pick(flat, z, y)
    both = g.new("ShaderNodeCombineXYZ")
    g.link(g.math("MULTIPLY", g.math("ADD", u, shift), per_metre), both.inputs[0])
    g.link(g.math("MULTIPLY", g.math("ADD", v, shift), per_metre), both.inputs[1])
    tex = g.new("ShaderNodeTexImage")
    path = os.path.join(ROOT, "art-source/library/materials", name, f"{name}_{kind}.jpg")
    tex.image = bpy.data.images.load(path, check_existing=True)
    if not colour:
        tex.image.colorspace_settings.name = "Non-Color"
    g.link(both.outputs[0], tex.inputs[0])
    return tex.outputs[0]


def rosewood(upright):
    def build(g):
        """Oiled rosewood, gone nearly black, rubbed red again where it is brushed past."""
        wood = grained(g, "dark_wood", "BC", 1.3, upright)
        fine = grained(g, "rosewood_veneer1", "BC", 1.1, upright, shift=0.37)
        grain = g.grey(wood)
        body = g.mix(0.5, g.mix(1.0, wood, (0.52, 0.25, 0.15), "MULTIPLY"), g.mix(1.0, fine, (0.2, 0.1, 0.065), "MULTIPLY"))
        stain = g.ramp(g.noise(4, seed=3), 0.3, 0.7)
        body = g.mix(g.math("MULTIPLY", stain, 0.5), body, g.mix(1.0, body, (0.36, 0.3, 0.28), "MULTIPLY"))
        rub = g.math("ADD", g.math("MULTIPLY", g.edge(0.008), 3.2), g.math("MULTIPLY", g.noise(14, seed=8), 0.75))
        worn = g.ramp(rub, 0.6, 0.95)
        colour = g.mix(g.math("MULTIPLY", worn, 0.72), body, g.mix(0.5, wood, (0.29, 0.13, 0.062)))
        # Rings and runs where the damp came in.
        tide = g.ramp(g.noise(3.2, 4, 0.55, seed=17), 0.52, 0.74)
        colour = g.mix(g.math("MULTIPLY", tide, 0.12), colour, (0.085, 0.055, 0.04))
        rough = g.math("ADD", g.ramp(worn, 0, 1, 0.36, 0.56),
                       g.math("ADD", g.math("MULTIPLY", tide, 0.14), g.math("MULTIPLY", g.noise(70, seed=2), 0.14)))
        c, r, m = aged(g, colour, rough, 0.0, 0.34)
        return c, r, m, grain, 0.0013
    return build


def celadon(upright):
    def build(g):
        """Distemper over softwood: chalky blue-green, crazed, lifting in flakes to the board."""
        wood = grained(g, "weathered_brown_planks", "BC", 0.8, upright)
        wood = g.mix(0.45, wood, (0.2, 0.135, 0.082))
        grain = g.grey(wood)
        paint = g.mix(g.ramp(g.noise(5, seed=61), 0.3, 0.7), (0.165, 0.245, 0.2), (0.105, 0.172, 0.152))
        paint = g.mix(g.ramp(g.noise(26, seed=62), 0.45, 0.75, 0, 0.35), paint, (0.26, 0.27, 0.2))
        streak = g.noise(8, 7, 0.7, (1, 1, 0.14), 63)
        paint = g.mix(g.ramp(streak, 0.5, 0.75, 0, 0.5), paint, (0.085, 0.085, 0.058))
        chip = g.math("ADD", g.noise(19, 9, 0.72, seed=64), g.math("ADD", g.math("MULTIPLY", g.edge(0.007), 1.1),
                                                              g.math("MULTIPLY", g.noise(4, seed=65), 0.3)))
        chip = g.math("ADD", chip, g.math("MULTIPLY", grain, 0.12))
        gone = g.ramp(chip, 0.755, 0.775)
        lip = g.math("SUBTRACT", g.ramp(chip, 0.735, 0.75), gone)
        colour = g.mix(gone, paint, wood)
        colour = g.mix(g.math("MULTIPLY", lip, 0.35), colour, (0.33, 0.37, 0.3))
        rough = g.math("ADD", g.ramp(gone, 0, 1, 0.58, 0.8), g.math("MULTIPLY", g.noise(80, seed=66), 0.12))
        height = g.math("ADD", g.math("SUBTRACT", 1.0, gone), g.math("MULTIPLY", grain, 0.4))
        c, r, m = aged(g, colour, rough, 0.0, 0.34)
        return c, r, m, height, 0.001
    return build


def plate(g):
    """Brass plates and rings: brown, the raised places still yellow from fingers."""
    base = g.mix(g.ramp(g.noise(24, seed=41), 0.3, 0.7), (0.2, 0.125, 0.048), (0.085, 0.052, 0.024))
    bright = g.ramp(g.math("ADD", g.edge(0.004), g.math("MULTIPLY", g.noise(40, seed=43), 0.2)), 0.18, 0.4)
    base = g.mix(bright, base, (0.5, 0.335, 0.13))
    green = g.ramp(g.noise(34, 8, 0.7, seed=45), 0.5, 0.64)
    colour = g.mix(g.math("MULTIPLY", green, 0.5), base, (0.05, 0.09, 0.065))
    c, r, m = aged(g, colour, g.ramp(green, 0, 1, 0.34, 0.74), g.ramp(green, 0, 1, 0.95, 0.3), 0.25)
    return c, r, m, g.noise(150, seed=47), 0.0004


def cloth(tone, shade, seed, stripe=None):
    def build(g):
        """Hung so long that the folds have set."""
        colour = g.mix(g.ramp(g.noise(6, seed=seed), 0.3, 0.7), tone, shade)
        if stripe:
            p = g.new("ShaderNodeSeparateXYZ")
            g.link(g.coords, p.inputs[0])
            for axis, rate in ((0, 62.0), (2, 62.0)):
                wave = g.math("SINE", g.math("MULTIPLY", p.outputs[axis], rate * math.pi))
                colour = g.mix(g.ramp(wave, -0.1, 0.1, 0, 0.5), colour, stripe)
        weave = g.math("MULTIPLY", g.noise(420, 2, 0.5, seed=seed + 1), 1.0)
        colour = g.mix(0.3, colour, g.mix(weave, (0.25, 0.25, 0.25), (1, 1, 1)), "MULTIPLY")
        mould = g.ramp(g.noise(15, 8, 0.75, seed=seed + 2), 0.6, 0.72)
        colour = g.mix(g.math("MULTIPLY", mould, 0.55), colour, (0.035, 0.036, 0.024))
        c, r, m = aged(g, colour, 0.88, 0.0, 0.3)
        return c, r, m, weave, 0.0005
    return build


brass = surface("M_brass", plate)


# ------------------------------------------------------------------ parts
def ring_pull(b, x, z, sgn):
    """A petalled back plate, its lug and a ring that hangs."""
    rose = Matrix.Translation((x, HY - 0.0175, z)) @ Matrix.Rotation(math.pi / 2, 4, "X")
    b.lathe(brass, [(0.024, 0), (0.024, 0.002), (0.02, 0.0035), (0.012, 0.004), (0.009, 0.008), (0.0055, 0.016), (0.006, 0.02), (0, 0.022)],
            xf=rose, segments=32, radial=lambda a, h: 1 + 0.09 * abs(math.cos(a * 4)) * (h < 0.004))
    ring = [(x + 0.021 * math.sin(a), HY - 0.0175 - 0.0155 - 0.004 * (1 - math.cos(a)) / 2, z - 0.019 + 0.021 * math.cos(a))
            for a in np.linspace(0, math.tau, 29)]
    b.tube(brass, ring, 0.0028, sides=10)


def louvres(b, mat, x, width, z0, z1, pitch=0.058):
    """Slats leaning out and down, with a finger's gap to see through."""
    count = int((z1 - z0) / pitch)
    for k in range(count):
        z = z0 + (k + 0.5) * (z1 - z0) / count
        b.box(mat, (width, 0.042, 0.0075), (0, 0, 0), xf=place(x, HY, z, rx=0.95), chamfer=0.002)


def hung(b, mat, cx, top, length, shoulder, hem, folds, seed, sleeve=0.0, back=0.335):
    """A garment on a peg against the back board, its folds run down from the shoulders."""
    rng = np.random.default_rng(seed)
    phase = rng.uniform(0, 6, 4)

    def at(u, v):
        s = u * 2 - 1
        down = v
        half = shoulder * (0.34 + 0.66 * (down / 0.05) ** 0.42) if down < 0.05 else shoulder + (hem - shoulder) * ((down - 0.05) / 0.95) ** 0.8
        droop = 0.05 * abs(s) ** 1.6 * max(0, 1 - down * 1.5)
        fold = (math.sin(s * folds * 2.1 + phase[0]) * 0.55 + math.sin(s * folds * 3.7 + phase[1] + down * 1.4) * 0.3
                + math.sin(s * folds + phase[2] - down * 2) * 0.4)
        round_ = math.sqrt(max(0.0, 1 - s * s))
        y = back - round_ * (0.022 + 0.04 * down) - fold * 0.017 * min(1, 0.25 + down) * round_ ** 0.5
        wave = 0.012 * math.sin(s * folds * 2 + phase[3]) * (down > 0.97)
        return (cx - s * half, y, top - droop - down * length + wave)

    b.grid(mat, at, int(90 * FINE), int(120 * FINE))
    if sleeve:
        for sgn in (-1, 1):
            p0 = Vector((cx + sgn * shoulder * 0.9, back - 0.02, top - 0.06))
            pts = [tuple(p0 + Vector((sgn * 0.035 * t ** 0.6, -0.012 * math.sin(t * 5), -sleeve * t))) for t in np.linspace(0, 1, 14)]
            b.tube(mat, pts, [0.044 - 0.012 * t + 0.003 * math.sin(t * 17 + sgn) for t in np.linspace(0, 1, 14)], sides=18, flatten=0.5)


def folded(b, mat, x, y, z, w, d, count, seed):
    """Folded cloths in a pile, each edge rounded where the cloth turns."""
    rng = np.random.default_rng(seed)
    for k in range(count):
        t = rng.uniform(0.022, 0.034)
        dx, dy = rng.uniform(-0.008, 0.008, 2)
        b.box(mat, (w * rng.uniform(0.94, 1), d * rng.uniform(0.94, 1), t), (x + dx, y + dy, z + t / 2), chamfer=0.011, smooth=True,
              rough=(0.003, 9), rng=rng, max_cuts=9)
        z += t * 0.96


def shell(b, up, along, foot):
    """The case itself: boards, shelf, rail and pegs. The inside is left as the sides are."""
    for s in (-1, 1):
        for k in range(3):      # three boards to a side
            b.box(up, (0.03, 0.262, 2.0 - foot), (s * 0.455, -0.2625 + k * 0.2635 - 0.0005, foot + (2.0 - foot) / 2), chamfer=0.0022)
        for y in (-0.376, 0.376):   # corner posts stand a little proud
            b.box(up, (0.048, 0.048, 2.06 - foot), (s * 0.466, y, foot + (2.06 - foot) / 2), chamfer=0.005)
        for z in (foot + 0.03, 1.06, 2.03):
            b.box(along, (0.04, 0.71, 0.06), (s * 0.464, 0, z), chamfer=0.004)
    for k in range(5):
        b.box(up, (0.1755, 0.018, 2.02 - foot), (-0.353 + k * 0.1765, 0.381, foot + 0.03 + (2.02 - foot) / 2), chamfer=0.002)
    b.box(along, (0.9, 0.78, 0.026), (0, 0, foot + 0.028), chamfer=0.003)
    b.box(along, (0.92, 0.79, 0.024), (0, 0, 2.052), chamfer=0.003)
    b.box(along, (0.88, 0.2, 0.018), (0, 0.27, 1.9), chamfer=0.003)      # the hat shelf
    b.box(along, (0.88, 0.022, 0.07), (0, 0.362, 1.79), chamfer=0.004)   # and the peg rail under it
    for x in (-0.31, -0.105, 0.105, 0.31):
        peg = Matrix.Translation((x, 0.352, 1.79)) @ Matrix.Rotation(math.pi / 2 - 0.2, 4, "X")
        b.lathe(up, [(0.009, 0), (0.008, 0.03), (0.0115, 0.042), (0.0115, 0.05), (0, 0.054)], xf=peg, segments=14)


def door(b, sgn, up, along, foot, waist, head, lower, deep=0.034):
    """Stiles, rails, louvres above the waist and a carved board below it."""
    span = HX - 0.004
    x0 = sgn * HX
    mid = x0 - sgn * span / 2
    wide = 0.05
    h = head - foot
    for x in (x0 - sgn * wide / 2, x0 - sgn * (span - wide / 2)):
        b.box(up, (wide, deep, h), (x, HY, foot + h / 2), chamfer=0.004)
    inner = span - wide * 2
    for z, t in ((foot + 0.04, 0.08), (waist, 0.085), (head - 0.032, 0.064)):
        b.box(along, (inner + 0.004, deep - 0.003, t), (mid, HY, z), chamfer=0.004)
    b.box(up, (inner + 0.006, 0.014, waist - foot - 0.1), (mid, HY + 0.004, (foot + waist) / 2 + 0.01), chamfer=0.001)
    louvres(b, along, mid, inner + 0.006, waist + 0.048, head - 0.068)
    pw, ph = inner - 0.012, waist - foot - 0.135
    relief = lower(int(pw * 900), int(ph * 900), 11 + sgn)
    relief_panel(b, up, relief, "rect", pw, ph, 0.012, frame((mid, HY - 0.0035, foot + 0.086), (1, 0, 0), (0, 0, 1), (0, -1, 0)),
                 nu=int(pw * 560 * FINE), nv=int(ph * 560 * FINE), base=0.001)
    # Small brass knuckles at the hinge.
    for z in (foot + 0.2, waist + 0.02, head - 0.2):
        b.lathe(brass, [(0.0055, -0.035), (0.0065, -0.033), (0.0065, 0.033), (0.0055, 0.035), (0, 0.038)],
                xf=place(x0 + sgn * 0.0005, HY - 0.0185, z), segments=14)
    return mid


# ------------------------------------------------------------------ Sok's
def medallion(w, h, seed):
    """An upright panel: a lotus seen from above, a flame rising off it and its reflection."""
    from shrine_craft import _leaf, _stamp_stroke
    p = np.zeros((h, w))
    cx, cy, R = w / 2, h / 2, w * 0.37
    for count, r0, length, wide, high in ((18, 0.62, 0.42, 0.1, 0.55), (14, 0.4, 0.46, 0.115, 0.74), (10, 0.2, 0.4, 0.11, 0.88), (6, 0.05, 0.26, 0.085, 1.0)):
        for k in range(count):
            a = math.tau * (k + 0.5 * (count % 4 == 2)) / count
            d = (math.cos(a), math.sin(a))
            _leaf(p, (cx + d[0] * R * r0, cy + d[1] * R * r0), d, R * length, R * wide, 0, w, h, high)
    _stamp_stroke(p, [(cx, cy)], [R * 0.13], w, h, 1.0)
    rim = [(cx + R * 1.1 * math.cos(a), cy + R * 1.1 * math.sin(a)) for a in np.linspace(0, math.tau, 240)]
    _stamp_stroke(p, rim, [3.2] * len(rim), w, h, 0.6)
    p = cut(p, 4, 0.45)
    fw, fh = int(w * 0.76), int((h / 2 - R * 1.16) - 34)
    flame_ = cut(kbach_relief(fw, fh, seed, kind="crest"), 6) * 0.95
    x0, top = (w - fw) // 2, int(cy + R * 1.16) + 2
    p[top:top + fh, x0:x0 + fw] = np.maximum(p[top:top + fh, x0:x0 + fw], flame_)
    low = h - top - fh
    p[low:low + fh, x0:x0 + fw] = np.maximum(p[low:low + fh, x0:x0 + fw], flame_[::-1])
    return border(p)


def sok():
    up, along = surface("M_rosewood_up", rosewood(True)), surface("M_rosewood_along", rosewood(False))
    shirt = surface("M_shirt", cloth((0.34, 0.31, 0.24), (0.24, 0.205, 0.145), 210))
    sampot = surface("M_sampot", cloth((0.03, 0.034, 0.052), (0.018, 0.018, 0.026), 220))
    krama = surface("M_krama", cloth((0.4, 0.36, 0.28), (0.3, 0.26, 0.19), 230, (0.16, 0.022, 0.018)))
    b = Batch("case")
    foot = 0.12
    shell(b, up, along, foot)
    edge = (-0.49, 0.49, -0.4, 0.4)
    # Plinth: a stepped base on four lion-paw brackets.
    moulding(b, along, [(-0.03, 0.0), (0.014, 0.0), (0.016, 0.012), (0.008, 0.026), (0.012, 0.034), (0.012, 0.046), (0.0, 0.056), (-0.03, 0.06)], *edge, foot - 0.03)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.lathe(up, [(0.036, 0), (0.044, 0.012), (0.043, 0.026), (0.03, 0.045), (0.027, 0.06), (0.038, 0.085), (0.042, 0.1)],
                    xf=place(sx * 0.448, sy * 0.36, 0), segments=28, radial=lambda a, h: 1 + 0.12 * abs(math.cos(a * 2.5)) * (h < 0.03))
    apron = cut(kbach_relief(1000, 74, 31, kind="band"), 6)
    relief_panel(b, up, apron, "rect", 0.84, 0.062, 0.011, frame((0, -0.409, 0.028), (1, 0, 0), (0, 0, 1), (0, -1, 0)), nu=int(440 * FINE), nv=int(34 * FINE))
    b.box(along, (0.86, 0.018, 0.062), (0, -0.4, 0.059), chamfer=0.003)
    # Cornice: lotus-step mouldings, a scroll frieze, and a carved crest.
    moulding(b, along, [(-0.02, 0.0), (0.004, 0.0), (0.01, 0.012), (0.01, 0.02), (0.004, 0.026), (0.004, 0.084), (0.012, 0.09), (0.026, 0.1),
                        (0.04, 0.106), (0.042, 0.118), (0.034, 0.124), (-0.02, 0.126)], *edge, 2.04)
    frieze = cut(kbach_relief(1100, 62, 35, kind="band"), 6)
    for (o, xa, za, w) in (((0, -0.404, 0), (1, 0, 0), (0, -1, 0), 0.96), ((-0.494, 0, 0), (0, -1, 0), (-1, 0, 0), 0.78), ((0.494, 0, 0), (0, 1, 0), (1, 0, 0), 0.78)):
        relief_panel(b, up, frieze, "rect", w, 0.052, 0.009, frame((o[0], o[1], 2.069), xa, (0, 0, 1), za), nu=int(w * 420 * FINE), nv=int(26 * FINE))
    b.box(along, (0.98, 0.8, 0.02), (0, 0, 2.156), chamfer=0.003)
    crest = frame((0, -0.395, 2.166), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    outline = [(-0.36, 0)] + [(x, 0.018 + 0.1 * (1 - abs(x) / 0.36) ** 0.75 + 0.012 * math.cos(x * 52)) for x in np.linspace(-0.36, 0.36, 61)] + [(0.36, 0)]
    b.extrude(up, outline, 0.02, xf=crest)
    flat = cut(kbach_relief(900, 170, 37, kind="pediment"), 6)
    relief_panel(b, up, flat, "tri", 0.64, 0.112, 0.013, crest @ Matrix.Translation((0, 0.002, 0.0095)), nu=int(300 * FINE), nv=int(64 * FINE))
    for s in (-1, 1):
        b.lathe(up, [(0.02, 0), (0.024, 0.006), (0.016, 0.014), (0.018, 0.02), (0.027, 0.038), (0.024, 0.06), (0.011, 0.083), (0, 0.094)],
                xf=place(s * 0.455, -0.37, 2.166), segments=28, radial=lambda a, h: 1 + 0.08 * abs(math.cos(a * 4)) * (0.02 < h < 0.07))
    # His things: two shirts, the dark sampot, a krama over a peg and the spare bedding.
    hung(b, shirt, 0.25, 1.81, 0.74, 0.155, 0.175, 3.4, 5, sleeve=0.46)
    hung(b, sampot, -0.06, 1.8, 0.98, 0.09, 0.14, 4.2, 6, back=0.345)
    hung(b, krama, -0.3, 1.8, 0.82, 0.05, 0.085, 2.6, 7, back=0.34)
    folded(b, shirt, 0.24, 0.27, 1.909, 0.33, 0.17, 3, 8)
    folded(b, krama, -0.2, 0.27, 1.909, 0.3, 0.17, 2, 9)
    parts = [b]
    for sgn in (1, -1):
        d = Batch("door")
        mid = door(d, sgn, up, along, 0.152, 0.98, 2.028, medallion)
        # A long lock plate down the meeting stiles, with its ring.
        x = sgn * 0.029
        outline = [(0.0155 * math.copysign(1, math.cos(a)) * abs(math.cos(a)) ** 0.5, 0.115 * math.copysign(1, math.sin(a)) * abs(math.sin(a)) ** 0.8)
                   for a in np.linspace(0, math.tau, 41)[:-1]]
        d.extrude(brass, outline, 0.0035, xf=frame((x, HY - 0.0185, 1.15), (1, 0, 0), (0, 0, 1), (0, -1, 0)))
        ring_pull(d, x, 1.165, sgn)
        for z in (0.2, 1.93):       # corner straps
            d.box(brass, (0.05, 0.003, 0.05), (sgn * (HX - 0.026), HY - 0.0178, z), chamfer=0.001)
        parts.append(d)
    return parts


# ------------------------------------------------------------------ Kanha's
def garland(w, h, seed, _kind=None):
    """A painted-furniture carver's posy: five flowers on a looping stem, in a ruled field."""
    from shrine_craft import _leaf, _stamp_stroke
    p = np.zeros((h, w))
    sway = 1 if seed % 2 else -1
    stem = [(w * (0.5 + sway * 0.16 * math.sin(t * math.tau * 0.9)), h * (0.08 + 0.84 * t)) for t in np.linspace(0, 1, 90)]
    _stamp_stroke(p, stem, [3.4] * len(stem), w, h, 0.42)
    for k in range(13):
        i = 5 + k * 6
        (x, y), (x1, y1) = stem[i], stem[i + 1]
        t = Vector((x1 - x, y1 - y)).normalized()
        s = 1 if k % 2 else -1
        d = (t.x * 0.55 - s * t.y, t.y * 0.55 + s * t.x)
        _leaf(p, (x, y), d, h * 0.105, h * 0.026, -0.3 * s, w, h, 0.62)
    for at, r in ((14, 0.062), (32, 0.08), (50, 0.092), (67, 0.076), (84, 0.06)):
        x, y = stem[at]
        x += sway * w * 0.05 * (1 if at % 4 else -1)
        R = h * r
        for ring, (petals, reach, wide, high) in enumerate(((9, 1.0, 0.3, 0.72), (7, 0.66, 0.26, 0.88), (5, 0.36, 0.2, 1.0))):
            for j in range(petals):
                a = math.tau * (j + ring * 0.5) / petals
                _leaf(p, (x, y), (math.cos(a), math.sin(a)), R * reach, R * wide, 0.1, w, h, high)
        _stamp_stroke(p, [(x, y)], [R * 0.15], w, h, 1.0)
    p = cut(p, 4, 0.4)
    for inset, high in ((2, 0.55), (13, 0.3)):
        for sl in ((slice(inset, inset + 5), slice(inset, w - inset)), (slice(h - inset - 5, h - inset), slice(inset, w - inset)),
                   (slice(inset, h - inset), slice(inset, inset + 5)), (slice(inset, h - inset), slice(w - inset - 5, w - inset))):
            p[sl] = np.maximum(p[sl], high)
    return p


def kanha():
    up, along = surface("M_celadon_up", celadon(True)), surface("M_celadon_along", celadon(False))
    white = surface("M_blouse", cloth((0.42, 0.39, 0.325), (0.3, 0.262, 0.2), 310))
    rose = surface("M_rose", cloth((0.235, 0.075, 0.072), (0.14, 0.045, 0.045), 320))
    silk = surface("M_silk", cloth((0.175, 0.13, 0.045), (0.1, 0.068, 0.024), 330))
    b = Batch("case")
    foot = 0.12
    shell(b, up, along, foot)
    edge = (-0.49, 0.49, -0.4, 0.4)
    moulding(b, along, [(-0.03, 0.0), (0.01, 0.0), (0.018, 0.008), (0.018, 0.034), (0.006, 0.048), (0.0, 0.052), (-0.03, 0.054)], *edge, foot - 0.024)
    for sx in (-1, 1):      # short cabriole feet, toes turned out
        for sy in (-1, 1):
            pts = [(sx * (0.455 + 0.02 * math.sin(t * 3)), sy * (0.365 + 0.018 * math.sin(t * 3)), 0.112 * (1 - t) + 0.012) for t in np.linspace(0, 1, 10)]
            b.tube(up, pts, [0.036, 0.036, 0.034, 0.03, 0.026, 0.023, 0.022, 0.024, 0.028, 0.03], sides=16, cap_end=True)
    skirt = [(-0.42, 0.06)] + [(x, 0.014 + 0.03 * abs(math.cos(x * 7.4)) ** 1.4) for x in np.linspace(-0.42, 0.42, 61)] + [(0.42, 0.06)]
    b.extrude(up, skirt[::-1], 0.018, xf=frame((0, -0.4, 0.045), (1, 0, 0), (0, 0, 1), (0, -1, 0)))
    # A bowed cornice, as the French joiners drew it, with a garland across.
    moulding(b, along, [(-0.02, 0.0), (0.003, 0.0), (0.012, 0.01), (0.005, 0.02), (0.005, 0.05), (0.02, 0.06), (0.03, 0.078), (0.034, 0.084), (-0.02, 0.088)], *edge, 2.044)
    bow = frame((0, -0.4, 2.13), (1, 0, 0), (0, 0, 1), (0, -1, 0))

    def arch(x):
        return 0.012 + 0.094 * math.cos(x / 0.5 * math.pi / 2) ** 1.3

    xs = np.linspace(-0.5, 0.5, 61)
    b.extrude(up, [(-0.5, 0)] + [(x, arch(x)) for x in xs] + [(0.5, 0)], 0.026, xf=bow)
    b.tube(along, [tuple(bow @ Vector((x, arch(x) + 0.004, 0.0))) for x in xs], 0.0165, sides=14)
    b.tube(along, [tuple(bow @ Vector((x * 0.9, max(0.004, arch(x * 0.9) - 0.026), 0.013))) for x in xs], 0.0042, sides=8)
    spray = garland(190, 900, 1).T[:, ::-1]
    spray = spray.copy()
    spray[:20], spray[-20:], spray[:, :20], spray[:, -20:] = 0, 0, 0, 0
    relief_panel(b, up, spray, "rect", 0.52, 0.084, 0.013, bow @ Matrix.Translation((0, 0.006, 0.0125)), nu=int(330 * FINE), nv=int(56 * FINE), base=0.0005)
    for s in (-1, 1):
        for y in (-0.376,):     # reeded quarter columns on the front corners
            b.lathe(up, [(0.024, 0), (0.028, 0.006), (0.02, 0.02), (0.019, 0.03), (0.019, 1.76), (0.02, 1.77), (0.028, 1.784), (0.024, 1.79)],
                    xf=place(s * 0.485, y - 0.004, 0.2), segments=48, radial=lambda a, h: 1 - 0.1 * abs(math.sin(a * 6)) * (0.03 < h < 1.765))
        b.lathe(up, [(0.018, 0), (0.026, 0.008), (0.014, 0.02), (0.026, 0.044), (0.028, 0.058), (0.018, 0.078), (0.006, 0.09), (0, 0.094)],
                xf=place(s * 0.487, -0.392, 2.132), segments=24)
    # Her clothes, kept since 1920: a blouse, the rose skirt, a small silk for temple days.
    hung(b, white, 0.27, 1.81, 0.56, 0.13, 0.16, 3.1, 15, sleeve=0.4)
    hung(b, rose, -0.02, 1.8, 0.86, 0.075, 0.17, 5.0, 16, back=0.342)
    hung(b, silk, -0.3, 1.8, 0.7, 0.06, 0.1, 3.4, 17, back=0.34)
    folded(b, rose, 0.25, 0.27, 1.909, 0.28, 0.17, 2, 18)
    folded(b, white, -0.16, 0.27, 1.909, 0.32, 0.17, 3, 19)
    parts = [b]
    for sgn in (1, -1):
        d = Batch("door")
        door(d, sgn, up, along, 0.152, 0.9, 2.028, garland)
        knob = Matrix.Translation((sgn * 0.029, HY - 0.017, 1.08)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        d.lathe(brass, [(0.017, 0), (0.017, 0.002), (0.008, 0.004), (0.006, 0.012), (0.013, 0.019), (0.016, 0.027), (0.012, 0.035), (0, 0.038)], xf=knob, segments=28)
        if sgn > 0:
            d.lathe(brass, [(0.011, 0), (0.011, 0.002), (0.0, 0.0025)], xf=Matrix.Translation((sgn * 0.029, HY - 0.017, 1.0)) @ Matrix.Rotation(math.pi / 2, 4, "X"), segments=20)
        parts.append(d)
    return parts


# ------------------------------------------------------------------ Sora's
def veneer(upright):
    def build(g):
        """French-polished teak, honey brown, crazed and ringed but looked after."""
        wood = grained(g, "teak_veneer", "BC", 1.0, upright)
        grain = g.grey(wood)
        body = g.mix(0.65, wood, (0.5, 0.29, 0.15), "MULTIPLY")
        body = g.mix(g.ramp(g.noise(3.5, seed=71), 0.35, 0.7, 0, 0.45), body, g.mix(1.0, body, (0.4, 0.3, 0.24), "MULTIPLY"))
        rub = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.006), 2.8), g.math("MULTIPLY", g.noise(16, seed=72), 0.7)), 0.62, 0.95)
        colour = g.mix(g.math("MULTIPLY", rub, 0.6), body, (0.27, 0.165, 0.088))
        rough = g.math("ADD", g.ramp(rub, 0, 1, 0.27, 0.5), g.math("MULTIPLY", g.noise(50, seed=73), 0.16))
        c, r, m = aged(g, colour, rough, 0.0, 0.16)
        return c, r, m, grain, 0.0006
    return build


def ebony(g):
    """Ebonised beading and plinth."""
    wood = g.wood("dark_wood", "BC", 1.5)
    colour = g.mix(0.8, wood, (0.1, 0.075, 0.06), "MULTIPLY")
    rub = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.006), 3), g.math("MULTIPLY", g.noise(20, seed=81), 0.6)), 0.6, 0.95)
    colour = g.mix(g.math("MULTIPLY", rub, 0.6), colour, (0.11, 0.06, 0.034))
    c, r, m = aged(g, colour, 0.34, 0.0, 0.2)
    return c, r, m, g.grey(wood), 0.0007


def sunburst(w, h, seed, _kind=None):
    """Rays from the foot of the panel under a stepped arch: a shopfront's idea of Paris."""
    from shrine_craft import _stamp_stroke
    yy, xx = np.mgrid[:h, :w].astype(float)
    cx, cy = (w if seed % 2 else 0), h * 0.06
    a = np.arctan2(yy - cy, np.abs(xx - cx) + 1e-6) / (math.pi / 2)
    r = np.hypot(xx - cx, yy - cy)
    rays = 0.5 - 0.5 * np.cos(a * math.tau * 8)
    p = np.where((r > w * 0.3) & (a > 0), rays * 0.75, 0.0)
    for k, (r0, r1, high) in enumerate(((0.0, 0.16, 1.0), (0.19, 0.225, 0.8), (0.25, 0.28, 0.6))):
        p = np.where((r > w * r0) & (r < w * r1), high, p)
    for inset, high in ((2, 0.9), (14, 0.5)):
        for q in (((inset, inset), (w - inset, inset)), ((inset, h - inset), (w - inset, h - inset)),
                  ((inset, inset), (inset, h - inset)), ((w - inset, inset), (w - inset, h - inset))):
            pts = [(q[0][0] + (q[1][0] - q[0][0]) * t, q[0][1] + (q[1][1] - q[0][1]) * t) for t in np.linspace(0, 1, 260)]
            _stamp_stroke(p, pts, [4.0] * len(pts), w, h, high)
    return p


SORA_X, SORA_Y = 0.548, -0.302


def sora():
    up, along, black = surface("M_veneer_up", veneer(True)), surface("M_veneer_along", veneer(False)), surface("M_ebony", ebony)
    white = surface("M_ao", cloth((0.46, 0.44, 0.39), (0.36, 0.33, 0.275), 410))
    blue = surface("M_indigo", cloth((0.045, 0.06, 0.1), (0.026, 0.034, 0.055), 420))
    rose = surface("M_sampot_hol", cloth((0.21, 0.052, 0.06), (0.12, 0.03, 0.036), 430))
    b = Batch("case")
    W, D, TOP = 1.15, 0.6, 2.05
    for s in (-1, 1):
        b.box(up, (0.026, D - 0.03, TOP - 0.1), (s * (W / 2 - 0.013), 0.005, 0.1 + (TOP - 0.1) / 2), chamfer=0.002)
        for k in range(3):      # stepped pilasters on the front corners
            b.box(up if k else black, (0.022, 0.016 + 0.007 * k, TOP - 0.1), (s * (W / 2 - 0.004 + 0.011 * (k - 1)), SORA_Y + 0.012 + 0.003 * k, 0.1 + (TOP - 0.1) / 2), chamfer=0.002)
    for k in range(4):
        b.box(up, (0.2805, 0.012, TOP - 0.1), (-0.4215 + k * 0.281, 0.289, 0.1 + (TOP - 0.1) / 2), chamfer=0.001)
    b.box(along, (W - 0.03, D - 0.03, 0.022), (0, 0.005, 0.121), chamfer=0.002)
    b.box(along, (W - 0.03, D - 0.03, 0.022), (0, 0.005, TOP - 0.012), chamfer=0.002)
    b.box(along, (W - 0.04, D - 0.1, 0.02), (0, 0.04, 1.8), chamfer=0.002)
    b.tube(brass, [(-W / 2 + 0.02, 0.02, 1.72), (W / 2 - 0.02, 0.02, 1.72)], 0.011, sides=16)
    b.box(up, (0.02, D - 0.06, 0.52), (-0.1, 0.02, 0.39), chamfer=0.002)       # a nest of drawers, left
    b.box(along, (0.46, D - 0.06, 0.02), (-0.335, 0.02, 0.655), chamfer=0.002)
    for k in range(3):
        b.box(along, (0.442, 0.02, 0.164), (-0.334, -0.21, 0.222 + k * 0.17), chamfer=0.004)
        b.tube(brass, [(-0.394, -0.222, 0.222 + k * 0.17), (-0.389, -0.24, 0.222 + k * 0.17), (-0.279, -0.24, 0.222 + k * 0.17), (-0.274, -0.222, 0.222 + k * 0.17)], 0.0045, sides=10)
    # Plinth and cornice in ebonised steps.
    for k in range(3):
        b.box(black, (W + 0.05 - 0.018 * k, D + 0.05 - 0.018 * k, 0.036), (0, 0, 0.018 + k * 0.034), chamfer=0.003)
        b.box(black if k % 2 else along, (W + 0.02 + 0.026 * k, D + 0.02 + 0.026 * k, 0.03), (0, 0, TOP + 0.015 + k * 0.03), chamfer=0.003)
    for k in range(5):      # the crest: stepped tablets climbing to the middle
        half = 0.06 + 0.055 * (4 - k)
        b.box(along if k % 2 else black, (half * 2, 0.026 + 0.005 * k, 0.02), (0, -0.31, TOP + 0.1 + k * 0.019), chamfer=0.002)
    fan = frame((0, -0.3275, TOP + 0.098), (1, 0, 0), (0, 0, 1), (0, -1, 0))
    for k in range(9):
        a = math.pi * (k + 0.5) / 9
        tip = [(0.014 * math.cos(a - 0.5), 0.014 * math.sin(a - 0.5)), (0.083 * math.cos(a - 0.13), 0.083 * math.sin(a - 0.13)),
               (0.09 * math.cos(a), 0.09 * math.sin(a)), (0.083 * math.cos(a + 0.13), 0.083 * math.sin(a + 0.13)), (0.014 * math.cos(a + 0.5), 0.014 * math.sin(a + 0.5))]
        b.extrude(brass if k % 2 == 0 else along, tip, 0.006 + 0.003 * (k % 2), xf=fan)
    # Her clothes on the rail, edge on, and what is folded over them.
    rng = np.random.default_rng(44)
    for k, x in enumerate((-0.45, -0.37, -0.285, -0.2, 0.0, 0.085, 0.17, 0.27, 0.35, 0.43)):
        mat = (white, blue, rose)[(k * 2 + k // 3) % 3]
        length = 0.82 if x < -0.12 else (1.02 if k % 2 else 1.3)
        ph = rng.uniform(0, 6, 3)
        b.tube(brass, [(x, 0.02 + 0.016 * math.sin(a), 1.728 + 0.014 * math.cos(a)) for a in np.linspace(-0.6, math.pi + 0.5, 12)] + [(x, 0.02, 1.688)], 0.0017, sides=6)
        for face in (-1, 1):
            def at(u, v, x=x, length=length, face=face, ph=ph):
                t = u * 2 - 1
                half = 0.205 * min(1, 0.22 + (v / 0.07) ** 0.7 * 0.78) if v < 0.07 else 0.205 + 0.016 * v
                fold = math.sin(t * 8 + ph[0] + v) * 0.5 + math.sin(t * 15 + ph[1]) * 0.28
                body = (0.022 + 0.012 * v) * math.sqrt(max(0, 1 - t * t))
                return (x + face * body + fold * 0.008 * min(1, v * 4), 0.02 + t * half * face, 1.685 - 0.05 * abs(t) ** 1.5 * max(0, 1 - v * 2) - v * length * 0.98)
            b.grid(mat, at, int(44 * FINE), int(70 * FINE))
    folded(b, white, -0.28, 0.05, 1.811, 0.36, 0.3, 3, 45)
    folded(b, blue, 0.22, 0.05, 1.811, 0.34, 0.3, 2, 46)
    parts = [b]
    for sgn in (1, -1):
        d = Batch("door")
        span, foot, head = SORA_X - 0.003, 0.14, 2.012
        x0 = sgn * SORA_X
        mid = x0 - sgn * span / 2
        for x in (x0 - sgn * 0.03, x0 - sgn * (span - 0.03)):
            d.box(up, (0.06, 0.026, head - foot), (x, SORA_Y, (head + foot) / 2), chamfer=0.003)
        for z, t in ((foot + 0.045, 0.09), (0.98, 0.07), (head - 0.04, 0.08)):
            d.box(along, (span - 0.116, 0.024, t), (mid, SORA_Y, z), chamfer=0.003)
        for z0, z1 in ((foot + 0.09, 0.945), (1.015, head - 0.08)):
            d.box(up, (span - 0.11, 0.012, z1 - z0 + 0.01), (mid, SORA_Y + 0.002, (z0 + z1) / 2), chamfer=0.001)
            for s in (-1, 1):       # black beads round the panels
                d.tube(black, [(mid + s * (span / 2 - 0.063), SORA_Y - 0.0085, z0 + 0.003), (mid + s * (span / 2 - 0.063), SORA_Y - 0.0085, z1 - 0.003)], 0.005, sides=10)
            for z in (z0 + 0.003, z1 - 0.003):
                d.tube(black, [(mid - span / 2 + 0.063, SORA_Y - 0.0085, z), (mid + span / 2 - 0.063, SORA_Y - 0.0085, z)], 0.005, sides=10)
        pw, ph = span - 0.15, 0.665
        relief_panel(d, up, sunburst(int(pw * 800), int(ph * 800), 1 if sgn < 0 else 0), "rect", pw, ph, 0.009,
                     frame((mid, SORA_Y - 0.0045, foot + 0.105), (1, 0, 0), (0, 0, 1), (0, -1, 0)), nu=int(pw * 520 * FINE), nv=int(ph * 520 * FINE), base=0.0005)
        for k in range(3):      # and three fine reeds down the tall panel
            d.box(black, (0.005, 0.005, 0.86), (mid + (k - 1) * 0.022, SORA_Y - 0.005, 1.475), chamfer=0.0015)
        hx = sgn * 0.034
        d.box(brass, (0.026, 0.004, 0.2), (hx, SORA_Y - 0.0145, 1.08), chamfer=0.0015)
        d.tube(brass, [(hx, SORA_Y - 0.015, 1.145), (hx, SORA_Y - 0.036, 1.135), (hx, SORA_Y - 0.039, 1.08), (hx, SORA_Y - 0.036, 1.025), (hx, SORA_Y - 0.015, 1.015)],
               [0.006, 0.006, 0.0075, 0.006, 0.006], sides=14)
        for z in (0.35, 1.75):
            d.lathe(brass, [(0.005, -0.04), (0.006, -0.038), (0.006, 0.038), (0.005, 0.04), (0, 0.043)], xf=place(x0 - sgn * 0.002, SORA_Y - 0.0155, z), segments=14)
        parts.append(d)
    return parts


# ------------------------------------------------------------------ bake, part, write
def only(source, keep, name, shift):
    """The part of `source` whose corners pass `keep`, moved by `shift`."""
    o = source.copy()
    o.data = source.data.copy()
    o.name = o.data.name = name
    scene.collection.objects.link(o)
    alone(o)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context="VERTS")
    for v in bm.verts:
        v.co += Vector(shift)
    bm.to_mesh(o.data)
    bm.free()
    return o


def preview(name, objects, folder):
    scene.cycles.samples = 48
    scene.render.resolution_x, scene.render.resolution_y = 900, 1200
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes["Background"]
    sky.inputs[0].default_value, sky.inputs[1].default_value = (0.5, 0.6, 1, 1), 0.12
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
    lamp.data.energy, lamp.data.size, lamp.data.color = 60, 0.35, (1, 0.78, 0.52)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(lamp)
    scene.collection.objects.link(cam)
    scene.camera = cam
    case, left, right = objects
    for shot, eye, look, light, lens, swing in (("shut", (-0.75, -2.6, 1.5), (0, 0, 1.1), (-1.1, -2.0, 1.9), 34, 0),
                                                ("open", (0.35, -2.6, 1.6), (0, 0, 1.1), (0.5, -1.9, 1.7), 34, 1.6),
                                                ("near", (-0.35, -1.25, 1.2), (0.05, -0.4, 0.95), (-0.8, -1.2, 1.6), 34, 0)):
        left.rotation_euler.z, right.rotation_euler.z = -swing, swing
        if left.location.x > 0:
            left.rotation_euler.z, right.rotation_euler.z = swing, -swing
        cam.location, lamp.location, cam.data.lens = eye, light, lens
        cam.rotation_euler = (Vector(look) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        lamp.rotation_euler = (Vector(look) - Vector(light)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"wardrobe_{name}_{shot}.png")
        bpy.ops.render.render(write_still=True)
    left.rotation_euler.z = right.rotation_euler.z = 0
    for o in (lamp, cam):
        bpy.data.objects.remove(o, do_unlink=True)


for name, build, HX, HY in (("sok", sok, HX, HY), ("kanha", kanha, HX, HY), ("sora", sora, SORA_X, SORA_Y)):
    if ONLY and ONLY != name:
        continue
    case, *doors = build()
    pieces = [joined(case, "case")]
    for k, d in enumerate(doors):
        o = joined(d, f"door{k}")
        # Stood off in front, apart, so that each sees its own edges and hollows.
        o.location = ((0.6 if k == 0 else -0.6), -APART, 0)
        alone(o)
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        pieces.append(o)
    alone(*pieces)
    bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    high.name = high.data.name = name
    low = bake(high, 64000, SIZE, QUICK, prefix="wardrobe", sharp=50)
    bpy.data.objects.remove(high, do_unlink=True)
    off = -1.0
    out = [only(low, lambda c: c.y > off, f"wardrobe_{name}_case", (0, 0, 0)),
           only(low, lambda c: c.y < off and c.x > 0, f"wardrobe_{name}_door_a", (-0.6 - HX, APART - HY, 0)),
           only(low, lambda c: c.y < off and c.x < 0, f"wardrobe_{name}_door_b", (0.6 + HX, APART - HY, 0))]
    out[1].location, out[2].location = (HX, HY, 0), (-HX, HY, 0)
    bpy.data.objects.remove(low, do_unlink=True)
    alone(*out)
    path = os.path.join(OUT, f"wardrobe_{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                              export_animations=False, export_image_format="JPEG", export_image_quality=94)
    print("wrote", path, os.path.getsize(path))
    if "--preview" in ARGS:
        preview(name, out, ARGS[ARGS.index("--preview") + 1])
    for o in out:
        bpy.data.objects.remove(o, do_unlink=True)
