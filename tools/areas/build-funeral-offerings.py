"""The offerings of Uncle Sok's funeral, some days into the wake (December 2026).

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-funeral-offerings.py -- food
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-funeral-offerings.py -- things
    node tools/optimize-assets.mjs ep1/funeral_food.glb ep1/funeral_things.glb

The user, December 2026: every offering with more shape and real texture, and more of them.
What a village family could set out in 1932: fruit on a turned tray, bananas, a bowl of rice
with an egg and incense in it, rice cakes in leaf, betel and areca, dried fish, well water in
brass, a pot of tea, folded robes for the monks, paper money to burn, and the few things he
carried. Nobody has cleared any of it away: the fruit has gone black and split, the rice has
dried yellow, the tea has left its ring.

Each prop is built at full detail at its own place on a wide bench, aged by Cycles, and baked on
to a lighter copy; a set shares one texture. Then the bench is cut up again, and each prop's
foot becomes its origin. src/episodes/ep1/village/FuneralProps.ts puts them in their places.
Blender metres; the mourners stand at -Y.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Matrix, Vector, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, joined, maps, part_overlaps, start, surface  # noqa: E402
from shrine_craft import Batch, place  # noqa: E402

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
WHICH = "things" if "things" in ARGS else "food"
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
OUT = os.path.join(ROOT, f"public/assets/ep1/funeral_{WHICH}.glb")
SCANS = os.path.join(ROOT, "art-source/library/models")
LIBRARY = os.path.join(ROOT, "art-source/library/materials")
SIZE = 2048
STEP = 0.8                              # the bench: one prop to a cell, 6 to a row

scene = start()
scene.render.use_persistent_data = True


# ------------------------------------------------------------------ surfaces
def uv_of(g, scale=(1, 1, 1), turn=0.0):
    m = g.new("ShaderNodeMapping")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], m.inputs["Vector"])
    m.inputs["Scale"].default_value = scale
    m.inputs["Rotation"].default_value = (0, 0, turn)
    return m.outputs[0]


def picture(g, path, vector, colour=True):
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(path, check_existing=True)
    if not colour:
        n.image.colorspace_settings.name = "Non-Color"
    g.link(vector, n.inputs["Vector"])
    return n.outputs["Color"]


def noise_at(g, vector, scale=1.0, detail=4.0, rough=0.6):
    n = g.new("ShaderNodeTexNoise")
    g.link(vector, n.inputs["Vector"])
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    return n.outputs["Fac"]


def height_of(g):
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(g.coords, sep.inputs[0])
    return sep.outputs[2]


def split_uv(g):
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], sep.inputs[0])
    return sep.outputs[0], sep.outputs[1]


def crackle(g, scale, width, seed, share=0.5):
    """Fine cracks between cells, only over `share` of the surface. 1 in a crack."""
    warp = g.new("ShaderNodeVectorMath", operation="ADD")
    g.link(g.coords, warp.inputs[0])
    shift = g.new("ShaderNodeVectorMath", operation="SCALE")
    n = g.new("ShaderNodeTexNoise")
    g.link(g.coords, n.inputs["Vector"])
    n.inputs["Scale"].default_value = scale * 0.8
    g.link(n.outputs["Color"], shift.inputs[0])
    shift.inputs["Scale"].default_value = 0.6 / scale
    g.link(shift.outputs[0], warp.inputs[1])
    cell = g.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
    g.link(warp.outputs[0], cell.inputs["Vector"])
    cell.inputs["Scale"].default_value = scale
    line = g.ramp(cell.outputs["Distance"], width * scale, width * scale * 0.3)
    where = g.noise(scale * 0.22, 3, 0.5, seed=seed)
    return g.math("MULTIPLY", line, g.ramp(where, 0.72 - 0.42 * share, 0.84 - 0.42 * share))


def spoil(g, colour, rough, height, amount, seed, scale=20, mould=0.5):
    """What lying for days does to fruit: soft black patches, crisp at their edge, the wet
    shine on them, and grey-green fur where it is worst. `amount` 0..1."""
    n = g.math("ADD", g.math("MULTIPLY", g.noise(scale, 5, 0.6, seed=seed), 0.85), g.math("MULTIPLY", g.noise(scale * 5, 3, 0.6, seed=seed + 1), 0.15))
    at = 0.78 - 0.42 * amount
    patch = g.ramp(n, at, at + 0.035)
    halo = g.ramp(n, at - 0.09, at + 0.01)
    colour = g.mix(g.math("MULTIPLY", halo, 0.75), colour, g.mix(0.5, g.mix(1.0, colour, (0.42, 0.26, 0.14), "MULTIPLY"), (0.085, 0.042, 0.018)))
    colour = g.mix(g.math("MULTIPLY", patch, 0.92), colour, (0.021, 0.012, 0.008))
    fur = g.math("MULTIPLY", g.ramp(n, at + 0.075, at + 0.13), mould)
    grain = g.noise(420, 2, 0.6, seed=seed + 2)
    colour = g.mix(fur, colour, g.mix(g.ramp(grain, 0.35, 0.65), (0.1, 0.12, 0.085), (0.33, 0.35, 0.29)))
    rough = g.math("ADD", g.math("SUBTRACT", rough, g.math("MULTIPLY", g.math("SUBTRACT", patch, fur, True), 0.08)), g.math("MULTIPLY", fur, 0.5), True)
    wrinkle = g.noise(95, 3, 0.6, (1, 1, 0.4), seed + 3)
    height = g.math("ADD", g.math("SUBTRACT", height, g.math("MULTIPLY", patch, 0.5)),
                    g.math("ADD", g.math("MULTIPLY", g.math("MULTIPLY", halo, wrinkle), 0.6), g.math("MULTIPLY", g.math("MULTIPLY", fur, grain), 1.1)))
    return colour, rough, height


def scanned(name, amount=0.4, tint=None, seed=1, files=None, dull=0.0, scale=20, mould=0.5, dust=0.3):
    """A photographed surface from the library, and what has happened to it since."""
    folder = os.path.join(SCANS, name, "textures")
    diff = files or next(f for f in sorted(os.listdir(folder)) if "_diff_" in f)

    def build(g):
        c = picture(g, os.path.join(folder, diff), uv_of(g))
        grey = g.grey(c)
        if tint:
            c = g.mix(1.0, c, tint, "MULTIPLY")
        if dull:
            c = g.mix(dull, c, g.mix(1.0, g.mix(0.0, grey, grey), (0.3, 0.2, 0.1), "MULTIPLY"))
        c, r, h = spoil(g, c, 0.46, g.math("MULTIPLY", grey, 0.5), amount, seed, scale, mould) if amount else (c, 0.4, g.math("MULTIPLY", grey, 0.4))
        c, r, m = aged(g, c, r, 0.0, dust)
        return c, r, m, h, 0.0009
    return surface(f"M_{name}_{seed}", build)


def lacquer(g):
    """Red lacquer on turned wood: black showing through it, then the wood."""
    n = g.math("ADD", g.math("MULTIPLY", g.edge(0.004), 2.2), g.math("ADD", g.math("MULTIPLY", g.noise(9, 6, 0.65, seed=3), 0.75), g.math("MULTIPLY", g.noise(60, 4, 0.7, seed=5), 0.28)))
    red = g.mix(g.ramp(g.noise(6, seed=7), 0.3, 0.7), (0.135, 0.016, 0.009), (0.07, 0.0105, 0.0075))
    black, wood = g.ramp(n, 0.6, 0.68), g.ramp(n, 0.8, 0.86)
    c = g.mix(black, red, (0.014, 0.009, 0.007))
    c = g.mix(wood, c, g.mix(g.noise(90, 3, 0.6, (1, 1, 0.08), 9), (0.17, 0.092, 0.045), (0.07, 0.038, 0.02)))
    crack = crackle(g, 85, 0.00045, 11, 0.45)
    c = g.mix(g.math("MULTIPLY", crack, 0.7), c, (0.006, 0.004, 0.003))
    r = g.math("ADD", g.ramp(wood, 0, 1, 0.3, 0.8), g.math("MULTIPLY", g.noise(20, seed=13), 0.16))
    h = g.math("SUBTRACT", g.math("SUBTRACT", 1.0, g.math("ADD", g.math("MULTIPLY", black, 0.3), g.math("MULTIPLY", wood, 0.5))), g.math("MULTIPLY", crack, 0.4))
    c, r, m = aged(g, c, r, 0.0, 0.55)
    return c, r, m, h, 0.0008


def plain_wood(g):
    uv = uv_of(g, (1.6, 1.6, 1))
    figure = g.grey(picture(g, os.path.join(LIBRARY, "teak_veneer/teak_veneer_BC.jpg"), uv))
    c = g.mix(g.ramp(figure, 0.3, 0.6), (0.042, 0.023, 0.013), (0.17, 0.098, 0.052))
    c = g.mix(g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.004), 2), g.math("MULTIPLY", g.noise(22, seed=3), 0.5)), 0.4, 0.8, 0, 0.5), c, (0.22, 0.145, 0.085))
    c = g.mix(g.ramp(g.noise(7, seed=5), 0.5, 0.72, 0, 0.65), c, (0.03, 0.018, 0.012))
    c, r, m = aged(g, c, 0.72, 0.0, 0.5)
    return c, r, m, g.math("MULTIPLY", figure, 0.7), 0.0007


def brass(g, green=0.5):
    """Old brass: brown all over, bright where hands take it, green where water stands."""
    base = g.mix(g.ramp(g.noise(17, 5, 0.6, seed=41), 0.3, 0.7), (0.23, 0.14, 0.05), (0.088, 0.052, 0.024))
    bright = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.003), 1.4), g.math("MULTIPLY", g.noise(30, seed=43), 0.3)), 0.28, 0.6)
    base = g.mix(g.math("MULTIPLY", bright, 0.8), base, (0.5, 0.34, 0.13))
    spots = g.ramp(g.noise(32, 5, 0.7, seed=47), 0.6, 0.72, 0, green)
    base = g.mix(spots, base, g.mix(g.noise(120, seed=49), (0.06, 0.13, 0.1), (0.14, 0.2, 0.15)))
    r = g.math("ADD", g.math("ADD", 0.3, g.math("MULTIPLY", g.noise(26, seed=45), 0.2)), g.math("MULTIPLY", spots, 0.5))
    c, r, m = aged(g, base, r, g.math("SUBTRACT", 0.95, spots, True), 0.25)
    return c, r, m, g.math("ADD", g.math("MULTIPLY", g.noise(110, 3, seed=51), 0.4), spots), 0.0004


def clay(g, soot=0.0, top=0.39):
    """Low-fired village earthenware, black where fire has licked it."""
    n = g.noise(13, 6, 0.65, seed=61)
    c = g.mix(g.ramp(n, 0.3, 0.7), (0.25, 0.112, 0.056), (0.125, 0.058, 0.033))
    grit = g.noise(260, 2, 0.6, seed=63)
    c = g.mix(g.ramp(grit, 0.66, 0.72, 0, 0.6), c, (0.36, 0.25, 0.17))
    c = g.mix(g.ramp(grit, 0.36, 0.3, 0, 0.6), c, (0.04, 0.022, 0.016))
    # White salt that has sweated out low down.
    c = g.mix(g.ramp(g.math("ADD", g.math("MULTIPLY", height_of(g), -7 if soot else -14), g.noise(16, 5, 0.6, seed=65)), 0.12, 0.42, 0, 0.45), c, (0.36, 0.31, 0.25))
    if soot:
        lick = g.math("ADD", g.math("DIVIDE", height_of(g), top), g.math("MULTIPLY", g.math("SUBTRACT", g.noise(7, 5, 0.6, (1, 1, 0.45), 67), 0.5), 1.1))
        c = g.mix(g.ramp(lick, 0.42, 0.92, 0, soot), c, (0.011, 0.009, 0.008))
    turned = g.noise(1, 2, 0.5, (2, 2, 170), 69)
    crack = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(6, 3, 0.55, seed=71), 0.5)), 0.007, 0.002)
    crack = g.math("MULTIPLY", crack, g.ramp(g.noise(5, seed=73), 0.5, 0.6))
    c = g.mix(crack, c, (0.01, 0.007, 0.006))
    h = g.math("SUBTRACT", g.math("ADD", g.math("MULTIPLY", turned, 0.55), g.math("MULTIPLY", grit, 0.5)), g.math("MULTIPLY", crack, 1.6))
    c, r, m = aged(g, c, 0.9, 0.0, 0.45)
    return c, r, m, h, 0.0011


def brown_ware(g, foot=0.052):
    """Old Khmer brown glaze: run thick and nearly black, thin and rusty on the edges, and
    stopping short of the foot."""
    z = height_of(g)
    run = g.math("ADD", z, g.math("MULTIPLY", g.noise(20, 3, 0.5, (1, 1, 0.12), 81), foot))
    glazed = g.ramp(run, foot, foot + 0.006)
    thin = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.005), 2.4), g.math("MULTIPLY", g.noise(17, 5, 0.6, (1, 1, 0.4), 83), 0.7)), 0.42, 0.85)
    glaze = g.mix(thin, (0.027, 0.0145, 0.009), (0.19, 0.085, 0.032))
    body = g.mix(g.noise(40, 5, seed=85), (0.26, 0.17, 0.11), (0.14, 0.088, 0.055))
    c = g.mix(glazed, body, glaze)
    lost = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.003), 1.5), g.noise(24, 5, 0.7, seed=87)), 0.86, 0.9)
    c = g.mix(lost, c, body)
    on = g.math("MULTIPLY", glazed, g.math("SUBTRACT", 1.0, lost))
    # The water has dried and dried in it, and left chalk down the outside.
    chalk = g.ramp(g.noise(15, 5, 0.65, (1, 1, 0.07), 89), 0.6, 0.74, 0, 0.55)
    c = g.mix(chalk, c, (0.24, 0.215, 0.175))
    r = g.math("ADD", g.ramp(on, 0, 1, 0.88, 0.2), g.math("MULTIPLY", chalk, 0.5), True)
    h = g.math("ADD", g.math("MULTIPLY", on, 0.7), g.math("MULTIPLY", g.noise(1.5, 2, 0.5, (3, 3, 100), 91), 0.35))
    c, r, m = aged(g, c, r, 0.0, 0.4)
    return c, r, m, h, 0.0011


def porcelain(g):
    """A country bowl: greyish white, two rings and some quick strokes of blue, crazed."""
    u, v = split_uv(g)
    z = height_of(g)
    c = g.mix(g.ramp(g.noise(12, 5, seed=3), 0.3, 0.7), (0.53, 0.5, 0.42), (0.4, 0.365, 0.29))
    wob = g.math("MULTIPLY", g.math("SUBTRACT", g.noise(40, seed=5), 0.5), 0.004)
    z2 = g.math("ADD", z, wob)
    rings = g.math("MAXIMUM", g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", z2, 0.0535)), 0.0017, 0.0009), g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", z2, 0.015)), 0.0013, 0.0007))
    sprig = g.math("MULTIPLY", g.math("SINE", g.math("MULTIPLY", v, 130)), 0.009)
    stroke = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.math("SUBTRACT", z2, 0.034), sprig)), 0.0026, 0.0011)
    stroke = g.math("MULTIPLY", stroke, g.ramp(g.noise(95, 3, seed=7), 0.36, 0.5))
    c = g.mix(g.math("MULTIPLY", g.math("MAXIMUM", rings, stroke), 0.82), c, (0.035, 0.052, 0.125))
    craze = crackle(g, 150, 0.00022, 9, 0.6)
    c = g.mix(g.math("MULTIPLY", craze, 0.55), c, (0.13, 0.085, 0.045))
    chip = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.002), 1.2), g.noise(45, 4, 0.7, seed=11)), 0.95, 1.0)
    c = g.mix(chip, c, (0.2, 0.15, 0.1))
    c, r, m = aged(g, c, g.ramp(chip, 0, 1, 0.22, 0.85), 0.0, 0.35)
    return c, r, m, g.math("SUBTRACT", g.noise(60, seed=13), g.math("ADD", chip, g.math("MULTIPLY", craze, 0.25))), 0.0005


def enamel(g):
    """A French enamel plate, white with a blue-black lip, chipped to the iron."""
    z = height_of(g)
    c = g.mix(g.ramp(g.noise(12, 5, seed=3), 0.3, 0.7), (0.5, 0.48, 0.42), (0.36, 0.335, 0.27))
    c = g.mix(g.ramp(g.math("ADD", z, g.math("MULTIPLY", g.noise(60, seed=5), 0.0009)), 0.0171, 0.0176), c, (0.016, 0.022, 0.048))
    # Grease and salt dried under the fish.
    c = g.mix(g.ramp(g.noise(16, 5, 0.65, seed=7), 0.48, 0.66, 0, 0.8), c, (0.16, 0.1, 0.045))
    chip = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.003), 0.8), g.noise(30, 4, 0.65, seed=11)), 0.76, 0.785)
    ring = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.003), 0.8), g.noise(30, 4, 0.65, seed=11)), 0.7, 0.77)
    c = g.mix(g.math("MULTIPLY", ring, 0.7), c, (0.13, 0.05, 0.02))
    c = g.mix(chip, c, g.mix(g.noise(120, seed=13), (0.03, 0.02, 0.017), (0.09, 0.034, 0.015)))
    c, r, m = aged(g, c, g.ramp(chip, 0, 1, 0.24, 0.9), 0.0, 0.3)
    return c, r, m, g.math("SUBTRACT", g.math("MULTIPLY", g.noise(40, seed=15), 0.3), chip), 0.0006


def rice(g):
    """Cooked rice that has dried out: yellow, glassy at the edges, grey fur in the dips."""
    n = g.noise(34, 5, 0.6, seed=21)
    c = g.mix(g.ramp(n, 0.3, 0.7), (0.56, 0.49, 0.34), (0.39, 0.305, 0.175))
    c = g.mix(g.ramp(g.noise(300, seed=23), 0.4, 0.7, 0, 0.5), c, (0.62, 0.56, 0.43))
    bad = g.ramp(g.noise(26, 5, 0.65, seed=25), 0.52, 0.62)
    c = g.mix(g.math("MULTIPLY", bad, 0.85), c, g.mix(g.noise(260, seed=27), (0.065, 0.085, 0.07), (0.2, 0.21, 0.18)))
    c, r, m = aged(g, c, g.ramp(bad, 0, 1, 0.5, 0.95), 0.0, 0.12)
    return c, r, m, g.noise(220, seed=29), 0.0003


def egg(g):
    c = g.mix(g.ramp(g.noise(30, 5, seed=31), 0.35, 0.7), (0.58, 0.53, 0.44), (0.4, 0.34, 0.25))
    vein = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(24, 4, 0.6, seed=33), 0.5)), 0.016, 0.003)
    c = g.mix(g.math("MULTIPLY", vein, 0.7), c, (0.13, 0.075, 0.045))
    c = g.mix(g.ramp(g.noise(17, 5, seed=35), 0.62, 0.7, 0, 0.75), c, (0.1, 0.1, 0.082))
    c, r, m = aged(g, c, 0.33, 0.0, 0.16)
    return c, r, m, g.math("SUBTRACT", g.noise(70, seed=37), vein), 0.0004


def wrapper(g, green=0.3):
    """Banana leaf boiled round a rice cake: olive gone to brown, ribbed, greasy."""
    uv = uv_of(g, (1, 1, 1))
    ribs = noise_at(g, uv_of(g, (9, 620, 1)), 1, 2, 0.5)
    n = g.noise(15, 5, 0.6, seed=43)
    c = g.mix(g.ramp(n, 0.3, 0.62), (0.04, 0.05, 0.014), (0.075, 0.047, 0.018))
    c = g.mix(g.ramp(n, 0.54, 0.68), c, (0.028, 0.016, 0.009))
    c = g.mix(g.math("MULTIPLY", g.ramp(ribs, 0.42, 0.66), 0.3), c, (0.15, 0.115, 0.05))
    c, r, m = aged(g, c, g.math("ADD", 0.36, g.math("MULTIPLY", n, 0.32)), 0.0, 0.3)
    _ = uv
    return c, r, m, g.math("ADD", g.math("MULTIPLY", ribs, 0.8), g.math("MULTIPLY", g.noise(60, seed=47), 0.6)), 0.0009


def plate_leaf(g):
    """A cut of banana leaf under a dish: ribs out from the midrib, green going brown at the edge."""
    u, v = split_uv(g)
    off = g.math("ABSOLUTE", g.math("SUBTRACT", v, 0.1))
    slant = g.math("SUBTRACT", u, g.math("MULTIPLY", off, 0.35))
    ribs = g.math("ADD", 0.5, g.math("MULTIPLY", g.math("SINE", g.math("MULTIPLY", slant, math.tau / 0.0052)), 0.5))
    mid = g.ramp(off, 0.0026, 0.0046, 1, 0)
    n = g.noise(13, 5, 0.6, seed=141)
    c = g.mix(g.ramp(n, 0.35, 0.65), (0.034, 0.062, 0.015), (0.062, 0.078, 0.024))
    c = g.mix(g.math("MULTIPLY", ribs, 0.28), c, (0.1, 0.118, 0.045))
    dead = g.ramp(g.math("ADD", g.math("MULTIPLY", off, 5.2), g.math("MULTIPLY", n, 0.8)), 0.74, 0.86)
    c = g.mix(dead, c, g.mix(g.ramp(g.noise(40, 3, seed=143), 0.35, 0.65), (0.088, 0.05, 0.021), (0.04, 0.023, 0.012)))
    c = g.mix(mid, c, (0.15, 0.135, 0.055))
    c, r, m = aged(g, c, g.math("ADD", 0.34, g.math("MULTIPLY", dead, 0.4)), 0.0, 0.2)
    return c, r, m, g.math("ADD", g.math("MULTIPLY", ribs, 0.5), g.math("MULTIPLY", mid, 1.4)), 0.0007


def betel_leaf(g):
    u, v = split_uv(g)
    across = g.math("ABSOLUTE", g.math("SUBTRACT", u, 0.5))
    side = g.math("ABSOLUTE", g.math("SINE", g.math("MULTIPLY", g.math("SUBTRACT", v, g.math("MULTIPLY", across, 0.9)), 22)))
    vein = g.math("MAXIMUM", g.ramp(across, 0.03, 0.008), g.ramp(side, 0.16, 0.03))
    c = g.mix(g.ramp(g.noise(24, 4, seed=51), 0.3, 0.7), (0.034, 0.06, 0.02), (0.062, 0.073, 0.023))
    c = g.mix(g.math("MULTIPLY", vein, 0.55), c, (0.15, 0.16, 0.07))
    c, r, h = spoil(g, c, 0.42, g.math("MULTIPLY", vein, -0.8), 0.72, 53, 26, 0.1)
    c, r, m = aged(g, c, r, 0.0, 0.2)
    return c, r, m, h, 0.0007


def areca(g):
    n = g.noise(130, 5, 0.7, (1, 1, 0.5), 55)
    c = g.mix(g.ramp(n, 0.35, 0.65), (0.25, 0.115, 0.036), (0.13, 0.062, 0.026))
    c = g.mix(g.ramp(g.noise(60, 5, 0.7, seed=57), 0.55, 0.66), c, (0.05, 0.028, 0.016))
    c, r, m = aged(g, c, 0.66, 0.0, 0.3)
    return c, r, m, n, 0.0008


def areca_cut(g):
    u, v = split_uv(g)
    n = g.noise(330, 3, 0.6, seed=61)
    star = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(140, 3, 0.7, seed=63), 0.5)), 0.05, 0.012)
    c = g.mix(g.ramp(n, 0.4, 0.6), (0.38, 0.27, 0.17), (0.5, 0.39, 0.26))
    c = g.mix(star, c, (0.12, 0.042, 0.022))
    c, r, m = aged(g, c, 0.6, 0.0, 0.1)
    return c, r, m, n, 0.0004


def lime_paste(g):
    c = g.mix(g.noise(60, seed=65), (0.6, 0.57, 0.5), (0.44, 0.39, 0.32))
    c, r, m = aged(g, c, 0.9, 0.0, 0.1)
    return c, r, m, g.noise(110, 5, seed=67), 0.0012


def joss(g):
    """A joss stick: red-dyed bamboo below, brown paste above."""
    u, v = split_uv(g)
    c = g.mix(g.ramp(v, 0.3, 0.32), (0.2, 0.024, 0.026), (0.1, 0.062, 0.034))
    c = g.mix(g.ramp(v, 0.93, 0.97), c, (0.015, 0.012, 0.011))
    c, r, m = aged(g, c, 0.92, 0.0, 0.0)
    return c, r, m, g.noise(300, seed=71), 0.0003


def fish_skin(g):
    """Dried salted fish: brown along the back, dull silver under it, scales lifting."""
    u, v = split_uv(g)
    cell = g.new("ShaderNodeTexVoronoi", feature="F1")
    g.link(uv_of(g, (34, 15, 1)), cell.inputs["Vector"])
    cell.inputs["Scale"].default_value = 1.0
    scale = cell.outputs["Distance"]
    c = g.mix(g.ramp(g.math("ADD", v, g.math("MULTIPLY", g.noise(45, seed=73), 0.3)), 0.38, 0.86), (0.2, 0.158, 0.108), (0.052, 0.031, 0.019))
    c = g.mix(g.ramp(scale, 0.3, 0.62, 0, 0.55), c, (0.055, 0.033, 0.02))
    c = g.mix(g.ramp(g.noise(60, 5, 0.7, seed=75), 0.6, 0.68, 0, 0.7), c, (0.42, 0.38, 0.31))          # salt
    c = g.mix(g.ramp(g.noise(19, 5, seed=77), 0.6, 0.7, 0, 0.7), c, (0.085, 0.026, 0.012))
    c, r, m = aged(g, c, g.ramp(scale, 0.2, 0.7, 0.38, 0.75), 0.0, 0.14)
    return c, r, m, g.math("SUBTRACT", g.math("MULTIPLY", g.noise(80, 4, seed=79), 0.7), scale), 0.0009


def krama(g):
    """The checked cotton scarf everybody wore: indigo and cream, washed thin."""
    u, v = split_uv(g)
    stripe = [g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.math("FRACT", g.math("DIVIDE", q, 0.019)), 0.5)), 0.235, 0.265) for q in (u, v)]
    c = g.mix(g.math("MULTIPLY", g.math("ADD", *stripe), 0.5), (0.42, 0.37, 0.28), (0.028, 0.038, 0.075))
    c = g.mix(g.ramp(g.noise(12, 4, seed=131), 0.35, 0.75, 0, 0.3), c, (0.2, 0.15, 0.095))
    thread = g.math("ADD", *[g.math("SINE", g.math("MULTIPLY", q, math.tau / 0.0011)) for q in (u, v)])
    c, r, m = aged(g, c, 0.94, 0.0, 0.2)
    return c, r, m, g.math("MULTIPLY", thread, 0.25), 0.0002


def cloth(g, colour, dark, per_metre=7.0):
    """Cotton: the weave photographed, the dye uneven, damp and mildew in the folds."""
    weave = g.grey(picture(g, os.path.join(LIBRARY, "rough_linen/rough_linen_BC.jpg"), uv_of(g, (per_metre,) * 3)))
    c = g.mix(g.ramp(g.noise(9, 4, seed=91), 0.3, 0.7), colour, dark)
    c = g.mix(1.0, c, g.mix(g.ramp(weave, 0.25, 0.62), (0.62, 0.6, 0.58), (1.1, 1.08, 1.05)), "MULTIPLY")
    tide = g.noise(5.5, 4, 0.55, seed=93)
    c = g.mix(g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", tide, 0.56)), 0.012, 0.003, 0, 0.55), c, g.mix(0.5, dark, (0.05, 0.03, 0.02)))
    c = g.mix(g.ramp(tide, 0.56, 0.6, 0, 0.4), c, g.mix(1.0, c, (0.55, 0.45, 0.36), "MULTIPLY"))
    mildew = g.math("MULTIPLY", g.ramp(g.noise(150, 3, 0.7, seed=95), 0.6, 0.68), g.ramp(g.noise(10, seed=97), 0.5, 0.65))
    c = g.mix(g.math("MULTIPLY", mildew, 0.8), c, (0.03, 0.028, 0.022))
    c, r, m = aged(g, c, 0.95, 0.0, 0.35)
    return c, r, m, g.math("MULTIPLY", weave, 1.0), 0.0005


def paper(g, burnt=False):
    """Bamboo paper for the dead, a square of tin leaf pasted on it; some of it half burnt."""
    u, v = split_uv(g)
    fibre = g.noise(160, 4, 0.7, (1, 0.25, 1), 101)
    c = g.mix(g.ramp(fibre, 0.35, 0.7), (0.4, 0.29, 0.135), (0.27, 0.178, 0.076))
    inside = g.math("MULTIPLY", g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", u, 0.5)), 0.26, 0.245), g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", v, 0.5)), 0.31, 0.295))
    leaf = g.math("MULTIPLY", inside, g.ramp(g.noise(60, 5, 0.75, seed=103), 0.62, 0.56))
    c = g.mix(leaf, c, g.mix(g.noise(25, seed=105), (0.52, 0.33, 0.095), (0.33, 0.19, 0.055)))
    metal = g.math("MULTIPLY", leaf, 0.55)
    r = g.ramp(leaf, 0, 1, 0.92, 0.42)
    if burnt:
        far = g.math("MAXIMUM", g.math("ABSOLUTE", g.math("SUBTRACT", u, 0.42)), g.math("ABSOLUTE", g.math("SUBTRACT", v, 0.38)))
        fire = g.math("ADD", far, g.math("MULTIPLY", g.math("SUBTRACT", g.noise(38, 5, 0.65, seed=107), 0.5), 0.42))
        c = g.mix(g.ramp(fire, 0.2, 0.34), c, (0.085, 0.036, 0.014))
        black = g.ramp(fire, 0.32, 0.37)
        c = g.mix(black, c, (0.009, 0.008, 0.0075))
        c = g.mix(g.ramp(fire, 0.46, 0.54, 0, 0.75), c, (0.2, 0.19, 0.18))
        metal = g.math("MULTIPLY", metal, g.math("SUBTRACT", 1.0, black))
        r = g.math("ADD", r, black, True)
    c, r, m = aged(g, c, r, metal, 0.2)
    return c, r, m, g.math("ADD", g.math("MULTIPLY", fibre, 0.6), g.math("MULTIPLY", leaf, 0.3)), 0.0004


def ash(g):
    n = g.noise(50, 6, 0.7, seed=111)
    c = g.mix(g.ramp(n, 0.3, 0.7), (0.33, 0.305, 0.275), (0.125, 0.112, 0.1))
    c = g.mix(g.ramp(g.noise(130, 3, seed=113), 0.64, 0.7), c, (0.02, 0.017, 0.015))
    c, r, m = aged(g, c, 0.97, 0.0, 0.0)
    return c, r, m, g.math("ADD", n, g.math("MULTIPLY", g.noise(210, 3, seed=115), 0.6)), 0.0022


def charcoal(g):
    cracks = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(58, 2, 0.5, (1, 1, 2.2), 117), 0.5)), 0.035, 0.006)
    c = g.mix(g.ramp(g.noise(24, 5, seed=119), 0.5, 0.72), (0.012, 0.011, 0.01), (0.17, 0.16, 0.148))
    c, r, m = aged(g, c, 0.9, 0.0, 0.1)
    return c, r, m, g.math("SUBTRACT", g.noise(90, seed=121), cracks), 0.0024


def wax(g):
    c = g.mix(g.ramp(g.noise(50, 4, seed=81), 0.4, 0.75), (0.5, 0.38, 0.2), (0.3, 0.205, 0.1))
    c = g.mix(g.ramp(g.noise(190, 2, seed=83), 0.66, 0.72), c, (0.035, 0.026, 0.018))
    c, r, m = aged(g, c, 0.4, 0.0, 0.2)
    return c, r, m, g.noise(50, seed=85), 0.0004


def flat(colour, rough=0.5, metal=0.0, dust=0.2, bump=0.0003, spots=None):
    def build(g):
        c = g.mix(g.ramp(g.noise(35, 5, seed=131), 0.3, 0.7), colour, tuple(v * 0.62 for v in colour))
        if spots:
            c = g.mix(g.ramp(g.noise(48, 5, 0.7, seed=133), 0.6, 0.68, 0, 0.85), c, spots)
        c, r, m = aged(g, c, rough, metal, dust)
        return c, r, m, g.noise(90, seed=135), bump
    return build


def tin_paint(g):
    """A tobacco tin: green paint and a cream label band, rubbed to rust at its corners."""
    u, v = split_uv(g)
    z = height_of(g)
    c = g.mix(g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", z, 0.0105)), 0.0035, 0.003), (0.022, 0.042, 0.028), (0.34, 0.28, 0.17))
    worn = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.003), 2.2), g.noise(34, 5, 0.7, seed=141)), 0.78, 0.84)
    c = g.mix(worn, c, g.mix(g.noise(90, seed=143), (0.13, 0.045, 0.016), (0.055, 0.026, 0.014)))
    c, r, m = aged(g, c, g.ramp(worn, 0, 1, 0.42, 0.86), g.ramp(worn, 0, 1, 0.1, 0.35), 0.4)
    return c, r, m, g.math("SUBTRACT", g.noise(70, seed=145), worn), 0.0004


def water(g):
    """Well water that has stood for days: dark, a skin of dust and a drowned midge or two."""
    skin = g.ramp(g.noise(26, 5, 0.65, seed=151), 0.52, 0.7)
    c = g.mix(g.math("MULTIPLY", skin, 0.6), (0.011, 0.0095, 0.006), (0.085, 0.075, 0.052))
    c = g.mix(g.ramp(g.noise(210, 2, seed=153), 0.73, 0.75), c, (0.004, 0.003, 0.003))
    return c, g.ramp(skin, 0, 1, 0.04, 0.4), 0.0, g.math("MULTIPLY", skin, 0.4), 0.0002


class Lazy(dict):
    """Surfaces made when first asked for: a set only carries its own."""

    def __init__(self, recipes):
        super().__init__()
        self.recipes = recipes

    def __missing__(self, key):
        recipe = self.recipes[key]
        mat = recipe() if key.startswith("scan_") else surface(f"M_{key}", recipe)
        self[key] = mat
        return mat


M = Lazy({
    "lacquer": lacquer, "wood": plain_wood, "brass": brass, "clay": clay, "pot_clay": lambda g: clay(g, 0.94), "brown_ware": brown_ware, "cup_ware": lambda g: brown_ware(g, 0.013),
    "porcelain": porcelain, "enamel": enamel, "rice": rice, "egg": egg, "wrapper": wrapper, "plate_leaf": plate_leaf, "betel": betel_leaf, "areca": areca, "areca_cut": areca_cut,
    "lime": lime_paste, "joss": joss, "fish": fish_skin, "paper": paper, "paper_burnt": lambda g: paper(g, True), "ash": ash, "charcoal": charcoal,
    "wax": wax, "tin": tin_paint, "water": water, "krama": krama,
    "robe": lambda g: cloth(g, (0.43, 0.155, 0.019), (0.235, 0.073, 0.0125)), "cotton": lambda g: cloth(g, (0.42, 0.37, 0.28), (0.27, 0.22, 0.15)),
    "twine": flat((0.3, 0.215, 0.12), 0.95, spots=(0.06, 0.04, 0.025)), "bamboo": flat((0.34, 0.24, 0.115), 0.6, spots=(0.08, 0.05, 0.028)),
    "tea": flat((0.032, 0.0125, 0.005), 0.06, 0, 0.1), "juice": flat((0.026, 0.0105, 0.006), 0.14, 0, 0.12, 0.0006),
    "lens": flat((0.2, 0.185, 0.15), 0.07, 0, 0.12, 0.0001, (0.11, 0.1, 0.08)), "wick": flat((0.016, 0.013, 0.012), 0.97), "steel": flat((0.28, 0.27, 0.25), 0.36, 0.95, 0.15, spots=(0.11, 0.045, 0.02)),
    "silver": flat((0.4, 0.385, 0.35), 0.34, 0.95, 0.18, 0.0003, (0.05, 0.043, 0.038)),
    "dial": flat((0.56, 0.52, 0.43), 0.3, 0, 0.12, 0.0001, (0.3, 0.22, 0.13)), "ink": flat((0.012, 0.011, 0.012), 0.5, 0, 0), "calyx": flat((0.085, 0.095, 0.034), 0.7, spots=(0.04, 0.024, 0.013)),
    "eye": flat((0.36, 0.33, 0.27), 0.2, 0, 0, spots=(0.06, 0.045, 0.035)), "leaf_cut": flat((0.3, 0.21, 0.12), 0.8),
    "filling": flat((0.36, 0.27, 0.1), 0.8, spots=(0.06, 0.07, 0.05)),
    "mangosteen": lambda g: _fruit(g, (0.05, 0.0155, 0.02), (0.023, 0.0085, 0.0085), 0.2, 201, 0.3), "apple_skin": lambda g: _fruit(g, (0.085, 0.092, 0.036), (0.036, 0.031, 0.017), 0.6, 211, 0.5),
    "split": flat((0.15, 0.036, 0.014), 0.2, 0, 0, 0.0016, (0.02, 0.009, 0.006)),
    "scan_bananas": lambda: scanned("bananas", 0.8, (0.86, 0.72, 0.5), 301, scale=17, mould=0.12),
    "scan_orange": lambda: scanned("food_lime_01", 0.3, (0.98, 0.215, 0.1), 311, scale=19, mould=0.35),
    "scan_orange_bad": lambda: scanned("food_lime_01", 0.66, (0.8, 0.2, 0.1), 317, scale=15, mould=0.95),
    "scan_sapodilla": lambda: scanned("food_kiwi_01", 0.35, (0.95, 0.78, 0.62), 321, scale=18, mould=0.2),
    "scan_pomegranate": lambda: scanned("food_pomegranate_01", 0.55, (0.62, 0.5, 0.46), 331, scale=15, mould=0.6),
    "scan_lychee": lambda: scanned("food_lychee_01", 0.5, (0.6, 0.45, 0.4), 341, scale=32, mould=0.3),
    "scan_coconut": lambda: scanned("wooden_bowl_02", 0.0, (0.5, 0.42, 0.36), 351, dust=0.4),
    "scan_tea": lambda: scanned("tea_set_01", 0.0, None, 361, dust=0.4),
})


def _fruit(g, colour, dark, amount, seed, mould):
    c = g.mix(g.ramp(g.noise(26, 5, seed=seed), 0.3, 0.7), colour, dark)
    c, r, h = spoil(g, c, 0.48, g.math("MULTIPLY", g.noise(130, 4, seed=seed + 5), 0.5), amount, seed + 7, 22, mould)
    c, r, m = aged(g, c, r, 0.0, 0.25)
    return c, r, m, h, 0.0008


# ------------------------------------------------------------------ shapes
PROPS = []


class Prop:
    """One prop: what may be simplified (`b`), what keeps its shape (`k`), and what is so fine
    that only its paint and relief stay (`f`)."""

    def __init__(self, name, tris):
        self.name, self.tris = name, tris
        self.b, self.k, self.f = Batch(name), Batch(name + "_thin"), Batch(name + "_fine")
        self.rng = np.random.default_rng(sum(map(ord, name)))


def prop(tris):
    def wrap(fn):
        PROPS.append((fn.__name__, tris, fn))
        return fn
    return wrap


_SCAN = {}


def scan_part(model, part):
    """A library mesh in its own metres, centred, standing on z 0."""
    if model not in _SCAN:
        before = set(bpy.data.objects)
        path = next(f for f in os.listdir(os.path.join(SCANS, model)) if f.endswith(".gltf"))
        bpy.ops.import_scene.gltf(filepath=os.path.join(SCANS, model, path))
        _SCAN[model] = {}
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.type == "MESH":
                me = o.data
                me.transform(o.matrix_world)
                co = np.empty(len(me.vertices) * 3)
                me.vertices.foreach_get("co", co)
                co = co.reshape(-1, 3)
                lo, hi = co.min(0), co.max(0)
                co = co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]
                uv = np.empty(len(me.loops) * 2)
                me.uv_layers.active.data.foreach_get("uv", uv)
                loops = np.empty(len(me.loops), int)
                me.loops.foreach_get("vertex_index", loops)
                faces = [tuple(p.loop_indices) for p in me.polygons]
                _SCAN[model][o.name] = (co[loops], faces, uv.reshape(-1, 2))
            bpy.data.objects.remove(o, do_unlink=True)
    return _SCAN[model][part]


def put_scan(batch, mat, model, part, xf, shape=None):
    """A scan placed by `xf`; `shape(p)` moves its points first (shrunk, dented)."""
    co, faces, uv = scan_part(model, part)
    pts = [tuple(shape(Vector(p))) for p in co] if shape else [tuple(p) for p in co]
    batch.add(mat, pts, faces, [tuple(q) for q in uv], smooth=True, xf=xf)


def shrunk(amount, freq=42, seed=0):
    """Fruit that has lost its water: it wrinkles and sinks."""
    def move(p):
        n = noise.fractal(p * freq + Vector((seed, 0, 0)), 0.6, 2.0, 3)
        return p * (1 - amount * 0.5) + p.normalized() * (n * amount * 0.02)
    return move


def ball(batch, mat, centre, r, rng, squash=1.0, lump=0.04, tilt=0.4, dimple=0.12, nu=40, nv=26, bumps=None):
    seed = Vector(rng.uniform(0, 50, 3))
    xf = Matrix.Translation(Vector(centre)) @ Matrix.Rotation(rng.uniform(0, 6), 4, "Z") @ Matrix.Rotation(rng.normal(0, tilt), 4, "X")

    def at(u, v):
        a, t = math.tau * u, math.pi * (1 - v)
        d = Vector((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t) * squash))
        s = 1 + lump * noise.noise(d * 1.7 + seed) + lump * 0.4 * noise.noise(d * 5 + seed)
        s -= dimple * math.exp(-((t / 0.3) ** 2)) + dimple * 0.4 * math.exp(-(((math.pi - t) / 0.25) ** 2))
        if bumps:
            s += bumps(d)
        return d * r * s
    batch.grid(mat, at, nu, nv, uv=lambda u, v: (u, v), xf=xf)
    return xf


def stick(batch, foot, direction, length, r=0.0015, mat="joss", sides=5):
    foot, d = Vector(foot), Vector(direction).normalized()
    batch.tube(M[mat], [tuple(foot), tuple(foot + d * length * 0.5), tuple(foot + d * length)], r, sides=sides, v0=0, v1=1, cap_end=True)


# ------------------------------------------------------------------ the food
@prop(9600)
def fruit_tray(p):
    """The family's fruit, built up in a stack on a footed stand as it is for the dead: six
    oranges, three, and a pomegranate on top, mangosteens and lychees round the foot of it. It
    has stood for days, and one of the six has gone."""
    b, k, rng = p.b, p.k, p.rng
    k.lathe(M["lacquer"], [(0.072, 0), (0.079, 0.004), (0.0755, 0.012), (0.048, 0.021), (0.034, 0.034), (0.031, 0.046), (0.037, 0.058), (0.062, 0.0665), (0.122, 0.0715),
                           (0.145, 0.079), (0.1555, 0.0925), (0.1548, 0.0965), (0.1505, 0.0965), (0.1425, 0.0875), (0.126, 0.082), (0.0, 0.081)], segments=104,
            radial=lambda a, h: 1 + 0.004 * math.sin(a * 2 + 1), cap=False)
    top = 0.0815

    def leaf(u, v):
        # A round of banana leaf under the fruit, its edge cut in points, browning and curling.
        a = -math.tau * u
        r = v * (0.117 + 0.016 * abs(math.cos(a * 8)) ** 0.7)
        return r * math.cos(a), r * math.sin(a), top + 0.0012 + 0.0016 * v * noise.noise(Vector((r * math.cos(a) * 40, r * math.sin(a) * 40, 3))) + 0.0045 * max(0, v - 0.84) / 0.16 * (1 + 0.8 * math.sin(a * 3 + 1))
    k.grid(M["wrapper"], leaf, 96, 7, uv=lambda u, v: (v * 0.13, u * 0.62))
    top += 0.002

    def lay(mat, model, r, a, z, s, turn, seed, amount, lie=0.0, sag=1.0):
        co, _, _ = scan_part(model, model)
        mid = Vector((0, 0, co[:, 2].max() / 2))
        put_scan(b, M[mat], model, model, Matrix.Translation((math.cos(a) * r, math.sin(a) * r, top + z)) @ Matrix.Diagonal((1 + (1 - sag) * 0.5, 1 + (1 - sag) * 0.5, sag, 1))
                 @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(lie, 4, "X") @ Matrix.Scale(s, 4), lambda q: shrunk(amount, seed=seed)(q - mid))

    lime, gone = "food_lime_01", 1
    for j in range(6):
        a = math.radians(-120 + 60 * j)
        if j == gone:
            lay("scan_orange_bad", lime, 0.0645, a, 0.0275, 1.02, 4.4, 3, 0.16, -0.7, 0.88)
        else:
            lay("scan_orange", lime, 0.0632, a, 0.0305, 1.0 + 0.02 * math.sin(j * 2.3), j * 1.7, j + 1, 0.07 + 0.03 * (j % 3), 0.35 * math.sin(j * 2.1))
    for j in range(3):
        lay("scan_orange", lime, 0.0365, math.radians(-90 + 120 * j), 0.0805 - 0.003 * (j == 0), 0.98, 0.8 + j * 2.0, j + 11, 0.1, 0.3 * math.cos(j * 2.0))
    lay("scan_pomegranate", "food_pomegranate_01", 0.002, 0.6, 0.13, 0.66, 2.6, 5, 0.14, 0.14)

    # Mangosteens, hard and nearly black, each under its four green flaps.
    for deg in (-90, 30, 150):
        a = math.radians(deg)
        o = Vector((math.cos(a) * 0.111, math.sin(a) * 0.111, top + 0.0245))
        seed = rng.uniform(0, 40)
        xf = Matrix.Translation(o) @ Matrix.Rotation(rng.uniform(0, 6), 4, "Z") @ Matrix.Rotation(0.12, 4, "X")
        k.lathe(M["mangosteen"], [(0.0268 * math.sin(t) ** 0.94, -0.0245 * math.cos(t)) for t in np.linspace(0, math.pi, 15)], xf=xf, segments=28,
                radial=lambda t, h: 1 + 0.022 * noise.noise(Vector((math.cos(t) * 1.4 + seed, math.sin(t) * 1.4, h * 50))), cap=False)
        for q in range(4):
            c = math.tau * q / 4 + 0.3
            k.grid(M["calyx"], lambda u, v, c=c: (math.cos(c + (0.5 - u) * 1.5 * (1 - 0.3 * v)) * 0.0185 * v, math.sin(c + (0.5 - u) * 1.5 * (1 - 0.3 * v)) * 0.0185 * v, 0.0252 - 0.0046 * v * v + 0.0022 * math.sin(v * 3 + q)),
                   5, 4, xf=xf)
        k.tube(M["calyx"], [tuple(xf @ Vector((0, 0, 0.024))), tuple(xf @ Vector((0.0012, 0, 0.0345)))], 0.003, sides=8, cap_end=True)
    for deg in (-30, 90, 210):
        for side in (-1, 1):
            lay("scan_lychee", "food_lychee_01", 0.1085, math.radians(deg + side * 11), 0.0185, 0.84 + 0.05 * rng.random(), rng.uniform(0, 6), deg + side, 0.16, rng.uniform(-0.6, 0.6))
    # What has run out of the bad one.
    a = math.radians(-120 + 60 * gone)
    k.lathe(M["juice"], [(0.037, -0.0006), (0.0355, 0.0007), (0.022, 0.0011), (0, 0.0012)], xf=place(math.cos(a) * 0.082, math.sin(a) * 0.082, top), segments=44,
            radial=lambda t, h: 1 + 0.22 * math.sin(t * 2 + 2) + 0.1 * math.sin(t * 5) + 0.04 * math.sin(t * 11), cap=False)


@prop(5200)
def bananas(p):
    """A hand of small bananas on a cut of leaf, black in patches, and one come off and burst."""
    b, k = p.b, p.k

    def leaf(u, v):
        x = (u - 0.5) * 0.3
        half = 0.112 * max(0.1, 1 - abs(u * 2 - 1) ** 3.6) ** 0.7
        y = (v * 2 - 1) * half
        return x, y, max(0.0008, 0.0022 + 0.003 * noise.noise(Vector((x * 20, y * 24, 8))) + 0.012 * max(0, abs(u * 2 - 1) - 0.74) ** 1.3)
    k.grid(M["plate_leaf"], leaf, 34, 12, uv=lambda u, v: (u * 0.3, v * 0.2))
    put_scan(b, M["scan_bananas"], "bananas", "bananas_bunch", Matrix.Translation((-0.045, 0.012, 0.003)) @ Matrix.Rotation(0.6, 4, "Z") @ Matrix.Scale(0.86, 4),
             shrunk(0.05, 30, 3))
    put_scan(b, M["scan_bananas"], "bananas", "bananas_d", Matrix.Translation((0.06, -0.05, 0.003)) @ Matrix.Rotation(1.9, 4, "Z") @ Matrix.Scale(0.8, 4), shrunk(0.14, 30, 9))


@prop(5200)
def rice_bowl(p):
    """Rice for the dead: heaped, an egg pressed into it and three sticks of incense."""
    k, f, rng = p.k, p.f, p.rng
    chips = [(0.8, 0.14, 0.05), (3.5, 0.1, 0.03), (5.2, 0.2, 0.035)]
    k.lathe(M["porcelain"], [(0.0, 0.004), (0.026, 0.004), (0.027, 0.0), (0.031, 0.0), (0.0315, 0.007), (0.046, 0.018), (0.058, 0.036), (0.0635, 0.056), (0.0642, 0.0585), (0.0622, 0.0592),
                             (0.0598, 0.056), (0.054, 0.04), (0.04, 0.022)], segments=60,
            radial=lambda a, h: 1 + 0.005 * math.sin(a * 2) - (sum(d * max(0, 1 - abs((a - c + math.pi) % math.tau - math.pi) / w) ** 0.5 for c, w, d in chips) if h > 0.0555 else 0), cap=False)

    def heap(u, v):
        a, r = -math.tau * u, 0.0575 * v
        z = 0.05 + 0.034 * math.cos(v * 1.5) ** 1.2 + 0.004 * noise.noise(Vector((r * math.cos(a) * 60, r * math.sin(a) * 60, 1)))
        return r * math.cos(a), r * math.sin(a), z
    k.grid(M["rice"], heap, 40, 11)
    for j in range(1150):
        u, v = rng.random(), math.sqrt(rng.random()) * 1.02
        x, y, z = heap(u, v)
        if (x + 0.012) ** 2 + (y + 0.016) ** 2 < 0.00019:
            continue
        d = Vector((rng.normal(), rng.normal(), rng.normal(0, 0.35))).normalized() * 0.0033
        c = Vector((x, y, z + 0.0006))
        # One in twenty stands off the heap; the rest are in its relief.
        (k if j % 20 == 0 else f).tube(M["rice"], [tuple(c - d), tuple(c - d * 0.5), tuple(c + d * 0.5), tuple(c + d)], [0.0004, 0.00125, 0.00125, 0.0004], sides=4 if j % 20 == 0 else 6)
    for _ in range(16):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.07, 0.11)
        c, d = Vector((r * math.cos(a), r * math.sin(a), 0.0013)), Vector((rng.normal(), rng.normal(), 0)).normalized() * 0.0033
        k.tube(M["rice"], [tuple(c - d), tuple(c - d * 0.5), tuple(c + d * 0.5), tuple(c + d)], [0.0004, 0.0013, 0.0013, 0.0004], sides=4)
    k.lathe(M["egg"], [(0.0215 * math.sin(t) * (1 - 0.1 * math.cos(t)), 0.0275 * (1 - math.cos(t))) for t in np.linspace(0, math.pi, 14)],
            xf=Matrix.Translation((-0.012, -0.016, 0.067)) @ Matrix.Rotation(0.5, 4, "X") @ Matrix.Rotation(0.35, 4, "Y"), segments=28, cap=False)
    for x, y, lean, n in ((0.016, 0.012, (0.05, 0.03, 1), 0.175), (0.024, 0.002, (0.14, -0.05, 1), 0.12), (0.01, 0.023, (-0.06, 0.12, 1), 0.085)):
        stick(k, (x, y, 0.066), lean, n)


@prop(6400)
def rice_cakes(p):
    """Num ansom and num kom, rice cakes tied in banana leaf, on a leaf; one lies open."""
    b, k, rng = p.b, p.k, p.rng

    def leaf(u, v):
        x = (u - 0.5) * 0.33
        half = 0.105 * max(0.1, 1 - abs(u * 2 - 1) ** 3.2) ** 0.8
        y = (v * 2 - 1) * half
        z = 0.0035 + 0.004 * abs(v * 2 - 1) ** 2 + 0.0035 * noise.noise(Vector((x * 22, y * 26, 2))) + 0.014 * max(0, abs(u * 2 - 1) - 0.72) ** 1.3 * (1 + noise.noise(Vector((u * 3, v * 5, 0))))
        return x, y, max(0.0008, z)
    k.grid(M["plate_leaf"], leaf, 44, 14, uv=lambda u, v: (u * 0.33, v * 0.2))

    def ansom(x, y, z, turn, length=0.148, r=0.0225, cut=False, roll=0.0):
        xf = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(roll, 4, "X")
        seed = rng.uniform(0, 40)
        ties = (-0.62, -0.2, 0.22) if cut else (-0.62, -0.2, 0.22, 0.64)

        def at(u, v):
            a = math.tau * u
            # The opened one's leaf is torn back from the rice.
            s = v * (1.5 + 0.07 * math.sin(a * 3 + 1) + 0.05 * math.sin(a * 8) if cut else 2) - 1
            fill = 1 - abs(s) ** 7 * (0 if cut and s > 0 else 0.52)
            # The leaf's edge winds round it once.
            lap = 0.0016 * (((u + v * 0.55 + seed) % 1.0) ** 3)
            rr = r * fill + lap + 0.0007 * noise.noise(Vector((s * 14, math.cos(a) * 3, math.sin(a) * 3 + seed)))
            for t in ties:
                rr -= 0.0019 * math.exp(-(((s - t) * length / 2) / 0.0034) ** 2)
            return s * length / 2, rr * math.cos(a), rr * math.sin(a)
        b.grid(M["wrapper"], at, 44, 70, uv=lambda u, v: (v * length, u * 0.14), xf=xf)
        for s in (-1, 1):
            if cut and s > 0:
                # Cut across: the rice, and the bean paste in the middle of it, gone off.
                end = xf @ Matrix.Translation((length / 2, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
                b.lathe(M["rice"], [(r * 0.93, -length * 0.32), (r * 0.93, -0.002), (r * 0.88, 0.0), (r * 0.42, 0.0006)], xf=end, segments=40, cap=False,
                        radial=lambda a, h: 1 + 0.035 * noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, h * 160))))
                b.lathe(M["filling"], [(r * 0.45, 0.0002), (r * 0.3, 0.0012), (0, 0.0014)], xf=end, segments=24, cap=False)
            else:
                b.lathe(M["wrapper"], [(r * 0.5, 0.0), (r * 0.36, 0.003), (r * 0.12, 0.0022), (0, 0.004)], xf=xf @ Matrix.Translation((s * length / 2 - s * 0.0006, 0, 0)) @ Matrix.Rotation(s * math.pi / 2, 4, "Y"), segments=22, cap=False)
        for t in ties:
            ring = [tuple(xf @ Vector((t * length / 2, (r + 0.0002) * math.cos(a), (r + 0.0002) * math.sin(a)))) for a in np.linspace(0, math.tau, 25)]
            b.tube(M["bamboo"], ring, 0.0012, sides=6)
            e = Vector((t * length / 2, 0.002, r + 0.001))
            for s in (-1, 1):
                k.tube(M["bamboo"], [tuple(xf @ e), tuple(xf @ (e + Vector((0.005 * s, 0.006 * s, 0.004)))), tuple(xf @ (e + Vector((0.008 * s, 0.013 * s, 0.002))))], 0.0009, sides=4)

    ansom(-0.052, 0.034, 0.029, 0.12)
    ansom(-0.046, -0.016, 0.029, 0.04, roll=1.0)
    ansom(-0.048, 0.012, 0.0655, -0.1, roll=2.0)
    ansom(-0.02, -0.064, 0.028, -0.22, 0.12, cut=True)
    # Num kom: little pyramids folded from a round of leaf.
    for x, y, turn, s in ((0.094, 0.03, 0.3, 1.0), (0.1, -0.03, 1.1, 0.94), (0.058, 0.002, 0.7, 0.97)):
        xf = place(x, y, 0.005, rz=turn, s=s)

        def side(u, v):
            a = math.tau * u
            q = max(abs(math.cos(a)), abs(math.sin(a)))
            w = 0.03 / q * (1 - v) ** 0.86 * (0.86 + 0.14 * q)
            fold = 0.0012 * ((u * 4) % 1.0 < 0.14)
            return (w + fold) * math.cos(a), (w + fold) * math.sin(a), 0.05 * v + 0.0015 * math.sin(v * 9) * (1 - v)
        b.grid(M["wrapper"], side, 56, 20, uv=lambda u, v: (v * 0.06, u * 0.2), xf=xf)
        k.tube(M["bamboo"], [tuple(xf @ Vector((0.012, 0.012, 0.026))), tuple(xf @ Vector((-0.002, -0.016, 0.034)))], 0.0011, sides=4, cap_end=True)


@prop(5200)
def betel_set(p):
    """Betel and areca: leaves gone limp, some rolled and pinned, nuts whole and cut, lime."""
    b, k, rng = p.b, p.k, p.rng
    b.lathe(M["lacquer"], [(0.05, 0), (0.053, 0.004), (0.047, 0.011), (0.026, 0.02), (0.022, 0.034), (0.03, 0.046), (0.074, 0.052), (0.091, 0.059), (0.094, 0.066), (0.0905, 0.0665), (0.084, 0.06), (0.0, 0.0585)],
            segments=60, radial=lambda a, h: 1 + 0.008 * math.sin(a * 2), cap=False)
    top = 0.0595

    def heart(u, v):
        half = (math.sin(math.pi * min(1, v * 1.02) ** 0.62) ** 0.85) * 0.5 + (0.1 if v < 0.12 else 0) * (v / 0.12)
        return (u * 2 - 1) * half, v

    for i in range(9):
        a = -0.95 + i * 0.3
        s = rng.uniform(0.066, 0.08)
        xf = Matrix.Translation((0.014, -0.012, top + 0.0017 * i + 0.001)) @ Matrix.Rotation(a, 4, "Z")
        limp = rng.uniform(0.5, 1.5)

        def at(u, v, s=s, limp=limp, i=i):
            x, y = heart(u, v)
            r = y * s
            over = max(0.0, r - 0.056)
            return x * s * 0.84, r - over * 0.5, 0.006 * abs(x) + 0.003 * noise.noise(Vector((x * 4, y * 4, i))) - over * 0.95 * limp
        b.grid(M["betel"], at, 16, 18, uv=lambda u, v: (u, v), xf=xf)
    for x, y, turn in ((-0.048, -0.028, 0.2), (-0.028, -0.048, 0.55), (-0.056, 0.004, -0.2), (-0.004, -0.058, 0.95)):
        # Rolled to a cone round a pinch of lime, pinned with a splinter.
        xf = Matrix.Translation((x, y, top + 0.0085)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(math.radians(82), 4, "X")
        b.grid(M["betel"], lambda u, v: ((0.0085 * (1 - v) ** 0.8 + 0.0011 + 0.0012 * u) * math.cos(u * 8.4), (0.0085 * (1 - v) ** 0.8 + 0.0011 + 0.0012 * u) * math.sin(u * 8.4), (v - 0.5) * 0.052), 36, 14, xf=xf)
        k.tube(M["bamboo"], [tuple(xf @ Vector((-0.013, 0.002, -0.006))), tuple(xf @ Vector((0.013, 0.002, -0.004)))], 0.0007, sides=4, cap_end=True)
    for x, y, z in ((0.052, -0.034, 0.013), (0.066, -0.006, 0.013), (0.036, -0.06, 0.013)):
        b.lathe(M["areca"], [(0.0125 * math.sin(t) ** 0.9, 0.017 * (1 - math.cos(t))) for t in np.linspace(0, math.pi, 16)],
                xf=Matrix.Translation((x, y, top + z)) @ Matrix.Rotation(rng.uniform(0, 6), 4, "Z") @ Matrix.Rotation(1.35, 4, "X") @ Matrix.Translation((0, 0, -0.017)), segments=26, cap=False,
                radial=lambda a, h: 1 + 0.03 * math.sin(a * 9))
    for x, y, t in ((0.034, -0.03, 0.2), (0.046, -0.012, -0.35), (0.02, -0.046, 0.4)):
        xf = Matrix.Translation((x, y, top + 0.005)) @ Matrix.Rotation(t, 4, "X") @ Matrix.Rotation(t, 4, "Y")
        b.lathe(M["areca"], [(0.0, -0.011), (0.008, -0.008), (0.0115, -0.002), (0.012, 0.0)], xf=xf, segments=24, cap=False)
        b.lathe(M["areca_cut"], [(0.012, 0.0), (0.0112, 0.0006), (0.0, 0.0002)], xf=xf, segments=24, cap=False)
    # The lime pot.
    b.lathe(M["brass"], [(0.012, 0), (0.0135, 0.002), (0.0125, 0.005), (0.0205, 0.013), (0.0215, 0.02), (0.0165, 0.028), (0.0135, 0.031), (0.0165, 0.0345), (0.0155, 0.0352), (0.0115, 0.031)], xf=place(-0.03, 0.05, top), segments=40, cap=False)
    b.lathe(M["lime"], [(0.0185, 0.0335), (0.0175, 0.0372), (0.011, 0.0382), (0.0, 0.0362)], xf=place(-0.03, 0.05, top), segments=30, radial=lambda a, h: 0.86 + 0.16 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, 3))), cap=False)
    k.tube(M["bamboo"], [(-0.034, 0.05, top + 0.03), (-0.052, 0.066, top + 0.066)], [0.0016, 0.0022], sides=6, cap_end=True)


@prop(5600)
def fish_plate(p):
    """Two dried fish on an enamel plate; nobody has eaten with him."""
    b, k, f, rng = p.b, p.k, p.f, p.rng
    k.lathe(M["enamel"], [(0.062, 0.0), (0.066, 0.002), (0.075, 0.009), (0.103, 0.0165), (0.1065, 0.0175), (0.106, 0.019), (0.101, 0.0185), (0.074, 0.0112), (0.0, 0.0075)], segments=72, cap=False)

    def fish(x, y, z, turn, roll, length, bend, seed):
        xf = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(roll, 4, "X")
        body = [(0.0, 0.011, 0.007), (0.03, 0.019, 0.011), (0.1, 0.032, 0.016), (0.22, 0.044, 0.0185), (0.36, 0.047, 0.0165), (0.55, 0.04, 0.013), (0.72, 0.026, 0.0088), (0.86, 0.0145, 0.0052), (0.93, 0.0125, 0.003)]
        xs, hs, ts = zip(*body)
        fat = 0.55 * length / 0.17

        def mid(s):
            return Vector((s * length, bend * math.sin(s * 2.6), 0))

        def at(u, v):
            s = v * 0.93
            # The snout and the root of the tail are closed, not cut off.
            shut = min(1.0, v / 0.012, (1 - v) / 0.012)
            h, t = np.interp(s, xs, hs) * fat * shut ** 0.5, np.interp(s, xs, ts) * fat * shut ** 0.5
            a = math.tau * u
            c, n = math.cos(a), math.sin(a)
            # The belly was slit and has dried open; the gill stands off the body.
            gape = 0.35 * max(0.0, -c - 0.8) * 5 * (0.2 < s < 0.56)
            dry = 1 + 0.08 * noise.noise(Vector((s * 9, c * 2, n * 2 + seed)))
            gill = 0.0011 * math.exp(-((s - 0.235 - 0.03 * n * n) / 0.012) ** 2) * (abs(n) > 0.3)
            q = mid(s) + Vector((0, 0, 0))
            # Lying on its side: its height is in the plate's plane.
            return q.x, q.y + h * c * dry, (t * n * (1 - gape * 0.7)) * dry + math.copysign(gill, n) * (n != 0)
        b.grid(M["fish"], at, 40, 76, uv=lambda u, v: (v, 0.5 + 0.5 * math.cos(math.tau * u)), xf=xf)
        # The mouth, left open.
        f.lathe(M["wick"], [(0.0026, 0.0), (0.0016, 0.003), (0.0, 0.0042)], xf=xf @ Matrix.Translation((-0.0004, bend * 0.0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Diagonal((0.7, 1.7, 1, 1)), segments=14, cap=False)
        for side in (-1, 1):
            e = Vector((0.098 * length, bend * 0.25 + 0.006 * length / 0.17, side * 0.0078 * length / 0.17))
            f.lathe(M["wick"], [(0.0048, 0.0), (0.0042, 0.0007), (0.0034, 0.0002), (0.0, -0.0004)], xf=xf @ Matrix.Translation(e) @ Matrix.Rotation(0 if side > 0 else math.pi, 4, "X"), segments=20, cap=False)
            f.lathe(M["eye"], [(0.0032, 0.0), (0.0024, 0.0011), (0.0, 0.0014)], xf=xf @ Matrix.Translation(e) @ Matrix.Rotation(0 if side > 0 else math.pi, 4, "X"), segments=18, cap=False)

        def fin(points, rows=6):
            """A ragged fan of rays between two edges."""
            (a0, a1), (c0, c1) = points
            verts, uvs = [], []
            for i in range(rows * 2 + 1):
                t = i / (rows * 2)
                tear = 1 - 0.28 * (i % 2) - 0.16 * rng.random()
                foot = Vector(a0).lerp(Vector(a1), t)
                tip = foot.lerp(Vector(c0).lerp(Vector(c1), t), tear)
                verts += [tuple(foot + Vector((0, 0, 0.0005 * (i % 2)))), tuple(tip + Vector((0, 0, rng.normal(0, 0.0012))))]
                uvs += [(0.7, 0.8), (0.95, 0.9)]
            rays = [(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1) for i in range(rows * 2)]
            # Its painted side is up.
            if (Vector(a1) - Vector(a0)).cross(Vector(c0) - Vector(a0)).z < 0:
                rays = [q[::-1] for q in rays]
            k.add(M["fish"], verts, rays, uvs, xf=xf)
        tail, hh = mid(0.92), 0.0062 * length / 0.17
        fin(((tail + Vector((0, -hh, 0)), tail + Vector((0, hh, 0))), (tail + Vector((0.026, -0.021, 0)), tail + Vector((0.026, 0.02, 0)))), 8)
        top = [mid(s) + Vector((0, np.interp(s, xs, hs) * fat - 0.001, 0)) for s in (0.3, 0.7)]
        fin(((top[0], top[1]), (top[0] + Vector((0.014, 0.011, 0)), top[1] + Vector((0.017, 0.008, 0)))), 9)
        low = [mid(s) - Vector((0, np.interp(s, xs, hs) * fat - 0.001, 0)) for s in (0.58, 0.76)]
        fin(((low[0], low[1]), (low[0] + Vector((0.013, -0.009, 0)), low[1] + Vector((0.012, -0.006, 0)))), 5)

    fish(-0.083, 0.026, 0.0185, 0.1, 0.06, 0.176, 0.006, 1.0)
    fish(0.078, -0.03, 0.0205, math.pi + 0.28, -0.1, 0.16, -0.007, 5.0)


# ------------------------------------------------------------------ the things
@prop(2600)
def water_bowl(p):
    """Beaten brass, with water from the well standing in it (its face 0.05 m up)."""
    b = p.b
    dents = [(0.7, 0.03, 0.9), (2.9, 0.026, 1.2), (4.6, 0.036, 0.8)]
    b.lathe(M["brass"], [(0.036, 0.0), (0.0385, 0.0025), (0.037, 0.006), (0.056, 0.015), (0.0715, 0.031), (0.0755, 0.047), (0.0725, 0.0585), (0.077, 0.064), (0.0795, 0.066), (0.0782, 0.068), (0.0745, 0.0665), (0.07, 0.0585), (0.072, 0.047),
                         (0.068, 0.033), (0.052, 0.018)], segments=110,
            radial=lambda a, h: 1 + 0.006 * math.sin(a * 2) + 0.0035 * math.sin(a * 26 + h * 500) * math.sin(h * 420) * (0.01 < h < 0.055)
            - sum(0.05 * s * math.exp(-(((a - c + math.pi) % math.tau - math.pi) / 0.2) ** 2 - ((h - z) / 0.011) ** 2) for c, z, s in dents), cap=False)
    b.lathe(M["water"], [(0.0725, 0.0495), (0.071, 0.05), (0.0, 0.0498)], segments=60, cap=False)


@prop(7000)
def robes(p):
    """New robes for the monks, folded and tied, on a tray: they were never handed over."""
    b, k, rng = p.b, p.k, p.rng
    w, d = 0.34, 0.25
    b.box(M["wood"], (w, d, 0.012), (0, 0, 0.018), chamfer=0.003)
    for s in (-1, 1):
        b.box(M["wood"], (w + 0.012, 0.012, 0.034), (0, s * (d / 2), 0.021), chamfer=0.003)
        b.box(M["wood"], (0.012, d - 0.012, 0.034), (s * (w / 2), 0, 0.021), chamfer=0.003)
        for t in (-1, 1):
            b.box(M["wood"], (0.03, 0.03, 0.014), (s * (w / 2 - 0.02), t * (d / 2 - 0.02), 0.007), chamfer=0.003)
    z = 0.0245

    def fold(width, depth, thick, z0, seed, turn=0.0, inner=3):
        """One folded cloth: a fat rounded edge to the front, leaves of it showing at the sides."""
        xf = Matrix.Translation((0, 0, z0)) @ Matrix.Rotation(turn, 4, "Z")
        for leaf in range(inner):
            low, high = thick * leaf / inner, thick * (leaf + 1) / inner
            shrink = rng.uniform(0.0, 0.006)

            def at(u, v, low=low, high=high, shrink=shrink, leaf=leaf):
                # Round the front edge and back: an open loop seen from the side.
                s = v
                half, r = depth / 2 - shrink, (high - low) / 2
                if s < 0.42:
                    y, zz = half - (2 * half - r) * (s / 0.42), low
                elif s < 0.58:
                    a = (s - 0.42) / 0.16 * math.pi
                    y, zz = -half + r - r * math.sin(a), low + r - r * math.cos(a)
                else:
                    y, zz = -half + r + (2 * half - r) * ((s - 0.58) / 0.42), high
                x = (u - 0.5) * (width - shrink * 2)
                sag = 1 - 0.3 * (abs(u * 2 - 1) ** 6)
                n = noise.fractal(Vector((x * 9, y * 9, seed + leaf * 3.1)), 0.5, 2.0, 3)
                zz = zz * (0.9 + 0.1 * sag) + (0.0022 * n + 0.0016 * math.sin(x * 46 + n * 5 + seed)) * (zz / thick + 0.2)
                return x + 0.0025 * math.sin(y * 34 + seed + leaf), y, zz
            b.grid(M["robe"], at, 70, 60, uv=lambda u, v: (u * width, v * depth * 2), xf=xf)
        return z0 + thick
    z = fold(0.3, 0.215, 0.026, z, 1.0, 0.0, 4)
    z = fold(0.288, 0.205, 0.023, z - 0.002, 7.0, 0.03, 4)
    z = fold(0.262, 0.19, 0.019, z - 0.002, 13.0, -0.05, 3)
    # Tied both ways with a strip torn from the same cloth.
    top, r = z + 0.001, 0.0016
    for along in (0, 1):
        for off in (-0.0035, 0.0035):
            half = 0.107 if along else 0.148
            pts = [(-half - 0.003, 0.0245), (-half - 0.003, z * 0.6), (-half * 0.86, top), (0, top + 0.001), (half * 0.86, top), (half + 0.003, z * 0.6), (half + 0.003, 0.0245)]
            b.tube(M["robe"], [((off + 0.02, x, h) if along else (x, off, h)) for x, h in pts], r * 2, sides=8, flatten=0.5)
    b.lathe(M["robe"], [(0.004, 0), (0.0105, 0.003), (0.0098, 0.009), (0.003, 0.012)], xf=place(0.02, 0, top - 0.001), segments=18, radial=lambda a, h: 1 + 0.18 * math.sin(a * 3), cap=False)
    for a, n in ((0.5, 0.05), (2.6, 0.062), (4.2, 0.04)):
        k.add(M["robe"], *_tail((0.02, 0, top + 0.004), a, n, 0.009))
    _ = r


def _tail(at, a, length, width):
    d, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    verts, uvs = [], []
    for i in range(6):
        t = i / 5
        q = Vector(at) + d * length * t + Vector((0, 0, 0.004 * math.sin(t * 3) - 0.003 * t))
        for e in (-1, 1):
            verts.append(tuple(q + s * width * 0.5 * e * (1 - 0.2 * t)))
            uvs.append((t * length, e * width))
    return verts, [(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1) for i in range(5)], uvs


@prop(6400)
def tea_set(p):
    """The pot and cups set out for the guests; one cup has gone over, and dried there."""
    b = p.b
    b.lathe(M["wood"], [(0.0, 0.0), (0.132, 0.0), (0.139, 0.004), (0.1425, 0.015), (0.14, 0.0165), (0.1345, 0.0095), (0.0, 0.0085)], segments=80, radial=lambda a, h: 1 + 0.01 * math.sin(a * 2 + 1) + 0.004 * math.sin(a * 5), cap=False)
    set_ = "tea_set_01"
    pot = Matrix.Translation((-0.03, 0.04, 0.0085)) @ Matrix.Rotation(0.7, 4, "Z") @ Matrix.Scale(0.78, 4)
    put_scan(b, M["scan_tea"], set_, f"{set_}_teapot_01", pot)
    lid = scan_part(set_, f"{set_}_teapot_01")[0][:, 2].max() - 0.012
    # The lid sits askew.
    put_scan(b, M["scan_tea"], set_, f"{set_}_teapot_01_lid", pot @ Matrix.Translation((0.004, -0.012, lid)) @ Matrix.Rotation(0.12, 4, "X"))
    cup = f"{set_}_cup_small_01"
    put_scan(b, M["scan_tea"], set_, cup, Matrix.Translation((0.078, 0.004, 0.0085)) @ Matrix.Rotation(2.4, 4, "Z") @ Matrix.Scale(0.62, 4))
    b.lathe(M["tea"], [(0.0205, 0.0), (0.0, 0.0003)], xf=place(0.0765, 0.0055, 0.0085 + 0.026), segments=30, cap=False)
    put_scan(b, M["scan_tea"], set_, cup, Matrix.Translation((0.006, -0.083, 0.0085 + 0.028)) @ Matrix.Rotation(0.6, 4, "Z") @ Matrix.Rotation(math.radians(97), 4, "Y") @ Matrix.Translation((0, 0, -0.02)) @ Matrix.Scale(0.62, 4))
    b.lathe(M["tea"], [(0.036, 0.0), (0.0345, 0.0007), (0.0, 0.0009)], xf=place(0.052, -0.07, 0.0086), segments=44, radial=lambda a, h: 1 + 0.26 * math.sin(a * 2) + 0.1 * math.sin(a * 5 + 1), cap=False)


@prop(2600)
def monks_cup(p):
    """The cup at the monks' place, full, on its saucer."""
    b, set_ = p.b, "tea_set_01"
    put_scan(b, M["scan_tea"], set_, f"{set_}_saucer_circular_03", Matrix.Scale(0.86, 4))
    put_scan(b, M["scan_tea"], set_, f"{set_}_cup_small_01", Matrix.Translation((0, 0, 0.0052)) @ Matrix.Rotation(0.9, 4, "Z") @ Matrix.Scale(0.86, 4))


@prop(6200)
def sok_things(p):
    """What he carried, laid on his folded neckcloth: spectacles, tobacco tin, a watch that stopped."""
    b, k, rng = p.b, p.k, p.rng

    def fold(u, v):
        x, y = (u - 0.5) * 0.27, (v - 0.5) * 0.19
        n = noise.fractal(Vector((x * 14, y * 14, 4)), 0.5, 2.0, 3)
        edge = max(abs(u * 2 - 1), abs(v * 2 - 1))
        return x + 0.004 * math.sin(y * 30), y + 0.003 * math.sin(x * 26), max(0.0006, 0.0085 * (1 - edge ** 14) + 0.0026 * n + 0.0018 * math.sin(x * 60 + n * 3) * 0.5)
    k.grid(M["krama"], fold, 40, 28, uv=lambda u, v: (u * 0.27, v * 0.19))
    up = 0.0088
    # Round wire spectacles, one arm folded and one not.
    at = Matrix.Translation((-0.05, -0.028, up + 0.0015)) @ Matrix.Rotation(0.3, 4, "Z")
    for s in (-1, 1):
        c = Vector((s * 0.0265, 0, 0))
        k.tube(M["steel"], [tuple(at @ (c + Vector((math.cos(a) * 0.0205, math.sin(a) * 0.0185, 0.0005)))) for a in np.linspace(0, math.tau, 25)], 0.0011, sides=5)
        b.lathe(M["lens"], [(0.02, 0.0002), (0.0, 0.0011)], xf=at @ Matrix.Translation(c) @ Matrix.Diagonal((1, 0.9, 1, 1)), segments=28, cap=False)
    k.tube(M["steel"], [tuple(at @ Vector(q)) for q in ((-0.0065, 0.004, 0.001), (-0.003, 0.0085, 0.0022), (0.003, 0.0085, 0.0022), (0.0065, 0.004, 0.001))], 0.0011, sides=5)
    k.tube(M["steel"], [tuple(at @ Vector(q)) for q in ((-0.047, 0.002, 0.001), (-0.03, 0.0105, 0.003), (0.02, 0.014, 0.0034), (0.048, 0.011, 0.003), (0.054, 0.004, 0.002))], 0.00095, sides=5)
    k.tube(M["steel"], [tuple(at @ Vector(q)) for q in ((0.047, 0.002, 0.001), (0.051, 0.03, 0.002), (0.054, 0.07, 0.0016), (0.05, 0.084, 0.001), (0.043, 0.087, 0.001))], 0.00095, sides=5)
    # His tin, and two cigarettes rolled in leaf.
    tin = Matrix.Translation((0.052, 0.036, up)) @ Matrix.Rotation(-0.24, 4, "Z")
    b.box(M["tin"], (0.086, 0.056, 0.0135), (0, 0, 0.0068), xf=tin, chamfer=0.004)
    b.box(M["tin"], (0.0885, 0.0585, 0.0075), (0, 0, 0.0174), xf=tin, chamfer=0.0034)
    for x, y, a in ((0.045, -0.034, 0.5), (0.06, -0.038, 0.72)):
        d = Vector((math.cos(a), math.sin(a), 0))
        o = Vector((x, y, up + 0.0045))
        b.tube(M["leaf_cut"], [tuple(o - d * 0.028), tuple(o), tuple(o + d * 0.028)], [0.0028, 0.0036, 0.0044], sides=12, cap_end=True)
        b.tube(M["robe"], [tuple(o - d * 0.013 + (Vector((-d.y, d.x, 0)) * math.cos(t) + Vector((0, 0, 1)) * math.sin(t)) * 0.0036) for t in np.linspace(0, math.tau, 13)], 0.0006, sides=5)
    # The watch: an open face, the hands at ten past three.
    w = Matrix.Translation((-0.04, 0.052, up + 0.001)) @ Matrix.Rotation(0.5, 4, "Z") @ Matrix.Rotation(0.06, 4, "X")
    b.lathe(M["silver"], [(0.0, 0.0), (0.018, 0.0002), (0.0225, 0.003), (0.0232, 0.006), (0.0222, 0.0088), (0.0205, 0.0098), (0.0196, 0.0088)], xf=w, segments=56, cap=False)
    b.lathe(M["dial"], [(0.0198, 0.0087), (0.0, 0.0089)], xf=w, segments=40, cap=False)
    for j in range(60):
        a = math.tau * j / 60
        big = j % 5 == 0
        b.box(M["ink"], (0.0034 if big else 0.0013, 0.0008 if big else 0.0003, 0.00025), (0.0163 if big else 0.018, 0, 0.0091), xf=w @ Matrix.Rotation(a, 4, "Z"))
    for a, n, wide in ((math.radians(-5), 0.0095, 0.0011), (math.radians(30), 0.0145, 0.0007)):
        b.box(M["ink"], (n, wide, 0.0003), (n / 2 - 0.001, 0, 0.0095), xf=w @ Matrix.Rotation(a, 4, "Z"))
    b.tube(M["silver"], [tuple(w @ Vector((0, 0.022, 0.005))), tuple(w @ Vector((0, 0.028, 0.005)))], [0.0026, 0.0032], sides=12, cap_end=True)
    k.tube(M["silver"], [tuple(w @ Vector((math.cos(a) * 0.0046, 0.031 + math.sin(a) * 0.0046, 0.005))) for a in np.linspace(0, math.tau, 13)], 0.0008, sides=5)
    chain = [w @ Vector((0.003, 0.035, 0.004)), Vector((-0.012, 0.079, up + 0.001)), Vector((0.018, 0.07, up + 0.002)), Vector((0.012, 0.048, up + 0.002)), Vector((-0.006, 0.04, up + 0.002)), Vector((0.0, 0.015, up + 0.002))]
    pts = []
    for j in range(25):
        t = j / 24 * 5
        i = min(4, int(t))
        pts.append(tuple(chain[i].lerp(chain[i + 1], t - i) + Vector((0.0014 * (-1) ** j, 0.0008 * (-1) ** j, 0))))
    k.tube(M["silver"], pts, 0.0011, sides=4)


@prop(5200)
def joss_paper(p):
    """Bundles of paper money waiting for the fire, some blown loose, some pulled out half burnt."""
    b, k, rng = p.b, p.k, p.rng

    def sheet(batch, mat, x, y, z, turn, w=0.128, d=0.088, curl=0.0, lift=0.0, nu=3, nv=2, lean=0.0):
        xf = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(lean, 4, "Y")
        seed = rng.uniform(0, 30)
        batch.grid(M[mat], lambda u, v: ((u - 0.5) * w, (v - 0.5) * d, 0.0006 + curl * abs(u * 2 - 1) ** 2.2 * (1 if u > 0.5 else 0.4) + lift * noise.noise(Vector((u * 2.6, v * 2.6, seed)))), nu, nv, xf=xf)

    for x, y, turn, count in ((-0.1, 0.03, 0.12, 17), (0.04, 0.062, -0.3, 13), (-0.085, 0.02, 0.45, 0)):
        for j in range(count):
            z = 0.0022 * j
            b.box(M["paper"], (0.128, 0.088, 0.0019), (0, 0, 0.001), xf=place(x + rng.normal(0, 0.0022), y + rng.normal(0, 0.0022), z, rz=turn + rng.normal(0, 0.025)), tile=0.13)
        if count:
            top = 0.0022 * count
            sheet(b, "paper", x, y, top, turn + 0.01, curl=0.004, lift=0.0012, nu=14, nv=10)
            xf = place(x, y, 0, rz=turn)
            for s in (-0.002, 0.0025):
                b.tube(M["twine"], [tuple(xf @ Vector(q)) for q in ((s, -0.046, 0.001), (s, -0.0462, top * 0.7), (s, -0.04, top + 0.0022), (s, 0, top + 0.0018), (s, 0.04, top + 0.0022), (s, 0.0462, top * 0.7), (s, 0.046, 0.001))], 0.001, sides=6)
    for x, y, turn, curl, z in ((0.02, -0.05, 0.6, 0.01, 0.0), (-0.07, -0.085, 1.5, 0.006, 0.001), (0.052, -0.02, 2.2, 0.016, 0.003), (0.15, 0.02, 0.9, 0.012, 0.0), (-0.16, -0.05, 2.6, 0.009, 0.0)):
        sheet(k, "paper", x, y, z, turn, curl=curl, lift=0.005, nu=5, nv=4)
    for x, y, turn, curl, s in ((0.105, -0.055, 0.3, 0.02, 0.82), (0.15, -0.095, 1.7, 0.026, 0.7), (0.08, -0.12, 2.5, 0.018, 0.78), (-0.01, -0.125, 0.9, 0.015, 0.66), (0.19, -0.04, 2.9, 0.022, 0.6)):
        sheet(k, "paper_burnt", x, y, 0.0, turn, 0.128 * s, 0.088 * s, curl, 0.011, 6, 5)


@prop(9000)
def fire_pot(p):
    """The clay pot the paper is burnt in: same size as the one FuneralFirePot.ts lights."""
    b, k, rng = p.b, p.k, p.rng
    wobble = lambda a, h: 1 + 0.011 * math.sin(a * 2 + 0.6) + 0.006 * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, h * 9))) - (0.028 * max(0, 1 - abs((a - 2.1 + math.pi) % math.tau - math.pi) / 0.16) ** 0.5 if h > 0.372 else 0)  # noqa: E731
    b.lathe(M["pot_clay"], [(0.13, 0.0), (0.144, 0.004), (0.168, 0.023), (0.2, 0.06), (0.226, 0.108), (0.243, 0.16), (0.2465, 0.2), (0.2415, 0.25), (0.2385, 0.262), (0.2425, 0.268), (0.2385, 0.275), (0.232, 0.278), (0.2345, 0.2845), (0.229, 0.291),
                            (0.212, 0.314), (0.192, 0.335), (0.1855, 0.346), (0.1895, 0.356), (0.2005, 0.366), (0.2035, 0.377), (0.1965, 0.3865), (0.182, 0.3895), (0.168, 0.386), (0.158, 0.376), (0.1525, 0.35), (0.149, 0.31), (0.14, 0.262)],
            segments=120, radial=wobble, cap=False)
    # Cord pressed into the wet shoulder.
    for j in range(64):
        a = math.tau * j / 64
        o = Vector((math.cos(a), math.sin(a), 0))
        b.tube(M["pot_clay"], [tuple(o * 0.2405 * wobble(a, 0.23) + Vector((0, 0, 0.222))), tuple(Vector((math.cos(a + 0.05), math.sin(a + 0.05), 0)) * 0.2425 * wobble(a, 0.23) + Vector((0, 0, 0.239)))], 0.0034, sides=7, cap_end=True)
    for s in (-1, 1):
        b.tube(M["pot_clay"], [(s * 0.212, -0.047, 0.306), (s * 0.246, -0.036, 0.301), (s * 0.269, -0.016, 0.29), (s * 0.273, 0.006, 0.288), (s * 0.262, 0.028, 0.294), (s * 0.236, 0.042, 0.303), (s * 0.21, 0.046, 0.308)],
               [0.017, 0.0145, 0.0135, 0.013, 0.0135, 0.015, 0.018], sides=16)
    for j in range(3):
        a = math.tau * j / 3 + 0.4
        b.lathe(M["pot_clay"], [(0.027, -0.012), (0.024, 0.006), (0.019, 0.015), (0.0, 0.018)], xf=place(math.cos(a) * 0.172, math.sin(a) * 0.172, 0.386, rz=a), segments=20, radial=lambda t, h: 1 + 0.16 * math.cos(t * 2), cap=False)
    b.grid(M["ash"], lambda u, v: (0.152 * v * math.cos(math.tau * u), -0.152 * v * math.sin(math.tau * u), 0.276 - 0.024 * v * v + 0.011 * noise.fractal(Vector((v * math.cos(math.tau * u) * 4.2, v * math.sin(math.tau * u) * 4.2, 1)), 0.6, 2, 4)), 60, 22)
    for j in range(8):
        a = math.tau * j / 8 + rng.normal(0, 0.18)
        c = Vector((math.cos(a) * 0.052, math.sin(a) * 0.052, 0.3 + 0.026 * (j % 2)))
        d = Vector((math.cos(a + 0.5) * 0.9, math.sin(a + 0.5) * 0.9, 0.42 if j % 2 else -0.1)).normalized()
        n, r = rng.uniform(0.1, 0.15), rng.uniform(0.013, 0.02)
        seed = rng.uniform(0, 20)
        pts = [tuple(c + d * n * (t - 0.5)) for t in np.linspace(0, 1, 12)]
        b.tube(M["charcoal"], pts, [r * (1 + 0.16 * noise.noise(Vector((t * 5, seed, 0)))) * (0.5 if t in (0, 1) else 1) for t in np.linspace(0, 1, 12)], sides=12, cap_end=True)
    # Paper that would not burn down.
    for j in range(8):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.07, 0.125)
        w, d, seed = rng.uniform(0.05, 0.085), rng.uniform(0.04, 0.06), rng.uniform(0, 20)
        xf = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, 0.283)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(rng.uniform(-0.9, -0.2), 4, "Y")
        k.grid(M["paper_burnt"], lambda u, v: ((u - 0.5) * w, (v - 0.5) * d, 0.012 * (u * 2 - 1) ** 2 + 0.01 * noise.noise(Vector((u * 3, v * 3, seed)))), 5, 4, xf=xf)


@prop(3600)
def incense_pot(p):
    """The joss-stick pots: brown ware, brim-full of ash and burnt-out stubs (ash 0.078 m up)."""
    b, k, rng = p.b, p.k, p.rng
    b.lathe(M["clay"], [(0.05, 0.0), (0.056, 0.0), (0.0585, 0.004), (0.056, 0.009), (0.072, 0.022), (0.091, 0.043), (0.1, 0.066), (0.0995, 0.077), (0.1035, 0.085), (0.105, 0.091), (0.1015, 0.094), (0.0955, 0.0905), (0.0915, 0.08), (0.089, 0.07)], segments=90,
            radial=lambda a, h: 1 + 0.009 * math.sin(a * 2 + 1) + 0.004 * math.sin(a * 7) - (0.03 * max(0, 1 - abs((a - 5.3 + math.pi) % math.tau - math.pi) / 0.14) ** 0.5 if h > 0.084 else 0), cap=False)
    b.grid(M["ash"], lambda u, v: (0.0925 * v * math.cos(math.tau * u), -0.0925 * v * math.sin(math.tau * u), 0.0815 - 0.006 * v ** 3 + 0.0045 * noise.fractal(Vector((v * math.cos(math.tau * u) * 5, v * math.sin(math.tau * u) * 5, 3)), 0.6, 2, 4)), 64, 22)
    for j in range(24):
        a, r = rng.uniform(0, 6.28), 0.078 * math.sqrt(rng.random())
        stick(k, (math.cos(a) * r, math.sin(a) * r, 0.074), (rng.normal(0, 0.16), rng.normal(0, 0.16), 1), rng.uniform(0.016, 0.05), 0.0013, sides=4)
    for j in range(13):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.0, 0.08) if j < 8 else rng.uniform(0.12, 0.16)
        z = 0.084 if j < 8 else 0.0014
        d = Vector((rng.normal(), rng.normal(), 0)).normalized() * rng.uniform(0.005, 0.012)
        c = Vector((math.cos(a) * r, math.sin(a) * r, z))
        b.tube(M["ash"], [tuple(c - d), tuple(c + Vector((0, 0, 0.001))), tuple(c + d)], 0.0014, sides=6, cap_end=True)


@prop(3400)
def vase(p):
    """The monks' flower jars: old brown ware, as tall as the lacquer ones they replace."""
    p.b.lathe(M["brown_ware"], [(0.0, 0.004), (0.05, 0.004), (0.053, 0.0), (0.0605, 0.001), (0.0625, 0.008), (0.0605, 0.018), (0.07, 0.045), (0.087, 0.09), (0.0985, 0.135), (0.1015, 0.17), (0.099, 0.2), (0.095, 0.218), (0.0965, 0.222), (0.093, 0.226), (0.0945, 0.23), (0.089, 0.236),
                                (0.079, 0.261), (0.063, 0.285), (0.05, 0.302), (0.0435, 0.32), (0.0425, 0.338), (0.0465, 0.352), (0.0545, 0.361), (0.0565, 0.3665), (0.053, 0.3695), (0.0465, 0.365), (0.039, 0.35), (0.0365, 0.33), (0.042, 0.3)], segments=110,
              radial=lambda a, h: 1 + 0.008 * math.sin(a * 2 + 2) + 0.004 * math.sin(h * 90 + a) - (0.05 * max(0, 1 - abs((a - 4.2 + math.pi) % math.tau - math.pi) / 0.22) ** 0.5 if h > 0.358 else 0), cap=False)


@prop(2200)
def candle_cup(p):
    """A brown-ware cup for the tables' candles: the wax has filled it and run over (the wick's
    end 0.07 m up)."""
    b, k = p.b, p.k
    b.lathe(M["cup_ware"], [(0.0, 0.003), (0.019, 0.003), (0.0205, 0.0), (0.0235, 0.0), (0.024, 0.005), (0.031, 0.014), (0.0355, 0.03), (0.0365, 0.044), (0.0378, 0.0475), (0.036, 0.0495), (0.034, 0.047), (0.033, 0.036)], segments=56,
            radial=lambda a, h: 1 + 0.01 * math.sin(a * 2 + 1) - (0.05 * max(0, 1 - abs((a - 0.9 + math.pi) % math.tau - math.pi) / 0.3) ** 0.5 if h > 0.044 else 0), cap=False)
    b.lathe(M["wax"], [(0.0345, 0.0435), (0.03, 0.0465), (0.018, 0.0475), (0.0135, 0.0505), (0.0122, 0.058), (0.0118, 0.0632), (0.0092, 0.0645), (0.004, 0.0615), (0.0, 0.061)], segments=48,
            radial=lambda a, h: 1 + (0.05 * math.sin(a * 5 + h * 70) if h > 0.049 else 0.02 * math.sin(a * 3)), cap=False)
    runs = ((0.9, 0.039, 0.17), (1.32, 0.024, 0.12), (3.3, 0.031, 0.15), (4.2, 0.012, 0.3), (5.1, 0.02, 0.12))

    def over(u, v):
        a = math.tau * (1 - u)
        down = 0.0035 + max(q * math.exp(-((abs((a - c + math.pi) % math.tau - math.pi) / w) ** 2)) for c, q, w in runs)
        if v < 0.3:
            t = v / 0.3
            return math.cos(a) * (0.031 + 0.0075 * t), math.sin(a) * (0.031 + 0.0075 * t), 0.0462 + 0.0045 * math.sin(t * math.pi * 0.62)
        t = (v - 0.3) / 0.7
        z = 0.0483 - down * t
        r = float(np.interp(z, [0, 0.005, 0.014, 0.03, 0.044, 0.05], [0.0235, 0.024, 0.031, 0.0355, 0.0368, 0.0376]))
        # Thick where a run ended and set, thin at its sides.
        r += 0.0011 + 0.0009 * t * min(1, down / 0.015) - 0.0032 * max(0, t - 0.86) / 0.14
        return math.cos(a) * r, math.sin(a) * r, z
    k.grid(M["wax"], over, 72, 11)
    k.tube(M["wick"], [(0, 0, 0.06), (0.0006, 0, 0.0655), (0.0012, 0.0005, 0.0705)], 0.0011, sides=5, cap_end=True)


@prop(1800)
def slathor_top(p):
    """What stands on a slathor: a candle burnt to a stump and three dead sticks."""
    b, k = p.b, p.k
    b.lathe(M["wax"], [(0.026, 0.0), (0.024, 0.0025), (0.0155, 0.0045), (0.0118, 0.008), (0.0108, 0.024), (0.0112, 0.038), (0.0104, 0.0425), (0.0082, 0.0405), (0.0, 0.038)], segments=40,
            radial=lambda a, h: 1 + (0.24 * math.sin(a * 3 + 1) + 0.12 * math.sin(a * 7)) * max(0, 1 - h / 0.012) + 0.05 * math.sin(a * 5 + h * 90), cap=False)
    for a, z0, n in ((0.6, 0.041, 0.034), (2.4, 0.038, 0.026), (4.0, 0.0425, 0.039), (5.3, 0.036, 0.02)):
        o = Vector((math.cos(a), math.sin(a), 0))
        b.tube(M["wax"], [tuple(o * 0.0104 + Vector((0, 0, z0))), tuple(o * 0.0126 + Vector((0, 0, z0 - n * 0.4))), tuple(o * 0.0134 + Vector((0, 0, z0 - n)))], [0.0016, 0.0022, 0.0029], sides=8, cap_end=True)
    k.tube(M["wick"], [(0, 0, 0.037), (0.0006, 0, 0.044), (0.0026, 0.001, 0.0485)], 0.0011, sides=5, cap_end=True)
    for x, y, lean, n in ((0.026, 0.01, (0.1, 0.05, 1), 0.1), (-0.024, 0.014, (-0.08, 0.1, 1), 0.062), (0.004, -0.028, (0.03, -0.12, 1), 0.08)):
        stick(k, (x, y, -0.012), lean, n + 0.012)


# ------------------------------------------------------------------ the bench
FOOD = ("fruit_tray", "bananas", "rice_bowl", "rice_cakes", "betel_set", "fish_plate")
chosen = [q for q in PROPS if (q[0] in FOOD) == (WHICH == "food") and (not ONLY or q[0] in ONLY)]


def cell(i):
    return Vector(((i % 4) * STEP, (i // 4) * STEP, 0))


def object_of(batch, name):
    if not batch.groups:
        return None
    o = joined(batch, name)
    weld = o.modifiers.new("weld", "WELD")
    weld.merge_threshold = 0.00001
    alone(o)
    bpy.ops.object.modifier_apply(modifier="weld")
    return o


def tri_count(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def copy_of(o):
    c = o.copy()
    c.data = o.data.copy()
    scene.collection.objects.link(c)
    return c


def merged(objects, name):
    for o in bpy.data.objects:
        o.select_set(o in objects)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def behind(o):
    """Area (cm2) of sheets that show their back to whoever looks down at them: the bake paints
    a face from its front, so these would come out black."""
    tree = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get())
    up = Vector((0, 0, 1))
    return sum(f.area for f in o.data.polygons if f.normal.z < -0.3 and not tree.ray_cast(f.center + up * 0.0002, up)[0]) * 1e4


highs, lows = [], []
for i, (name, tris, build) in enumerate(chosen):
    p = Prop(name, tris)
    build(p)
    full, thin, fine = object_of(p.b, name), object_of(p.k, name + "_thin"), object_of(p.f, name + "_fine")
    mine = []
    if full:
        low = copy_of(full)
        alone(low)
        dec = low.modifiers.new("lighter", "DECIMATE")
        dec.ratio = min(1.0, tris / tri_count(low))
        bpy.ops.object.modifier_apply(modifier="lighter")
        mine.append(low)
    if thin:
        mine.append(copy_of(thin))
    print(name, *(tri_count(o) if o else 0 for o in (full, thin, fine)), "->", *(tri_count(o) for o in mine),
          "from behind:", *(round(behind(o), 2) for o in mine), flush=True)
    for o in [full, thin, fine, *mine]:
        if o:
            o.data.transform(Matrix.Translation(cell(i)))
            (lows if o in mine else highs).append(o)


def look(folder, names, objects, prefix="of"):
    scene.render.resolution_x, scene.render.resolution_y = 760, 560
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.16
    scene.view_settings.view_transform = "Standard"
    bpy.ops.mesh.primitive_plane_add(size=9, location=(1.5, 1.5, -0.0005))
    floor = bpy.context.object
    ground = bpy.data.materials.new("floor")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.12, 0.08, 1)
    floor.data.materials.append(ground)
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
    lamp.data.color, lamp.data.shadow_soft_size = (1, 0.78, 0.52), 0.05
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    for o in (lamp, cam):
        scene.collection.objects.link(o)
    scene.camera = cam
    cam.data.clip_start, cam.data.lens = 0.01, 50
    for i, name in names:
        me = objects
        box = [v.co for o in me for v in o.data.vertices if abs(v.co.x - cell(i).x) < STEP / 2 and abs(v.co.y - cell(i).y) < STEP / 2]
        lo, hi = Vector(map(min, zip(*box))), Vector(map(max, zip(*box)))
        size, mid = (hi - lo).length, (lo + hi) / 2
        eye = mid + Vector((0.12, -0.86, 0.72)).normalized() * size * 1.35
        cam.location = eye
        cam.rotation_euler = (mid - eye).to_track_quat("-Z", "Y").to_euler()
        lamp.location = mid + Vector((-0.55, -0.6, 0.9)) * size
        lamp.data.energy = 34 * size * size
        scene.render.filepath = os.path.join(folder, f"{prefix}_{name}.png")
        bpy.ops.render.render(write_still=True)


if "--look" in ARGS:
    for o in lows:
        o.hide_render = True
    look(ARGS[ARGS.index("--look") + 1], [(i, q[0]) for i, q in enumerate(chosen)], highs)
    sys.exit(0)

high, low = merged(highs, "high"), merged(lows, f"funeral_{WHICH}")
low.data.set_sharp_from_angle(angle=math.radians(60))
while low.data.uv_layers:
    low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name="UVMap")
alone(low)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=0.0012, area_weight=0.5, correct_aspect=True)
bpy.ops.object.mode_set(mode="OBJECT")
part_overlaps(low.data)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.select_all(action="SELECT")
bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
bpy.ops.object.mode_set(mode="OBJECT")
maps(high, low, SIZE, True, 0.005, 0.012, near=None)
low.data.materials[0].use_backface_culling = False
low.data.materials[0].name = f"M_funeral_{WHICH}"
bpy.data.objects.remove(high, do_unlink=True)
if "--preview" in ARGS:
    look(ARGS[ARGS.index("--preview") + 1], [(i, q[0]) for i, q in enumerate(chosen)], [low], "ol")

# Cut the bench up again: each prop on its own foot.
centres = np.empty(len(low.data.polygons) * 3)
low.data.polygons.foreach_get("center", centres)
centres = centres.reshape(-1, 3)
index = np.round(centres[:, 0] / STEP).astype(int) + 4 * np.round(centres[:, 1] / STEP).astype(int)
pieces = []
for i, (name, _, _) in enumerate(chosen):
    part = copy_of(low)
    part.name = part.data.name = f"fo_{name}"
    alone(part)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    part.data.polygons.foreach_set("select", index != i)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.delete(type="FACE")
    bpy.ops.object.mode_set(mode="OBJECT")
    part.data.transform(Matrix.Translation(-cell(i)))
    pieces.append(part)
    print(part.name, "tris", tri_count(part), "size", [round(v, 3) for v in part.dimensions], flush=True)
bpy.data.objects.remove(low, do_unlink=True)
for o in bpy.data.objects:
    o.select_set(o in pieces)
bpy.context.view_layer.objects.active = pieces[0]
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                          export_animations=False, export_image_format="JPEG", export_image_quality=94)
print("wrote", OUT, os.path.getsize(OUT))
