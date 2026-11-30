"""Surfaces of the drowned clinic (Episode 3, November 2026).

Colonial dispensaries on the Tonle Sap were timber on piles, limewashed a sea-green
outside, their wards painted the hospital way inside: a dark green oil-paint dado to
shoulder height (it could be scrubbed) and cream distemper above. Eleven years of
monsoon floods have left their record on the walls: tide lines at each high water, the
paint under them silted brown and lifting, black mould blooming just above, rust run
from every nail. Corrugated iron roofs, rusted through in places, and a masonry pump
house of plastered brick.

Textures are generated (numpy) into art-source/textures/ep3/clinic, the same way as
Episode 1's colonial house; photographed grain comes from the CC0 library.
Run inside Blender.
"""
import os

import bpy
import numpy as np

import colonial_materials as CM
import weathering as W
from kit import ROOT, image_material, library_material, plain

OUT = os.path.join(ROOT, "art-source", "textures", "ep3", "clinic")
WALL_V = 3.6   # metres of wall one texture height covers (floor to ceiling)
WALL_U = 2.0   # metres of wall one texture width covers


def _out():
    os.makedirs(OUT, exist_ok=True)
    W.OUT = OUT
    CM.OUT = OUT


def ward_wall(name, seed, flooded=True, size=2048):
    """Tongue-and-groove boards (20 per 2 m, vertical joints) painted with a green oil
    dado to 1.3 m and cream distemper above, then the flood's record (tide lines, silt,
    mould) when `flooded`, or roof-leak stains when dry. v runs from the floor up over
    WALL_V metres; u along the wall over WALL_U metres."""
    _out()
    rng = np.random.default_rng(seed)
    h = np.linspace(0, WALL_V, size)[:, None] * np.ones((1, size))         # height above floor
    u = np.ones((size, 1)) * np.linspace(0, WALL_U, size)[None, :]
    photo = CM.photo_rgb("teak_veneer", size).transpose(1, 0, 2)  # grain up the boards
    grain = photo.mean(axis=2)
    grain = grain / (grain.mean() + 1e-6)
    board = (u / .1).astype(int)
    jitter = rng.uniform(.9, 1.08, 40)[board % 40]
    film = W.fbm(size, rng, ((3, .5), (8, .3), (21, .2)))
    strokes = CM.aniso_noise(size, size // 6, 10, rng)  # vertical brush strokes on vertical boards
    dado_h = 1.3
    green = np.array([.06, .13, .09])
    cream = np.array([.62, .6, .5])
    dado = h < dado_h
    paint = np.where(dado[:, :, None], green, cream) * (.82 + .25 * film + .06 * (strokes - .5))[:, :, None]
    paint *= jitter[:, :, None]
    bare = np.array([.38, .35, .3])[None, None, :] * grain[:, :, None] * .85
    # Paint failure: small flakes in clusters, worst low down, along the joints and
    # under the tide lines; most of the paint holds.
    field = W.fbm(size, rng, ((14, .35), (34, .3), (90, .25), (200, .1)))
    patch = W.fbm(size, rng, ((2, .6), (5, .4)))
    joint_d = np.minimum(u % .1, .1 - u % .1) / .1
    field = field + .45 * patch + .12 * np.clip(1 - joint_d / .2, 0, 1) + .15 * np.clip(1 - h / 1.2, 0, 1)
    tides = [.95, 1.22, 1.58] if flooded else []
    wet = np.zeros_like(h)
    for k, t in enumerate(tides):
        wob = t + .025 * np.sin(u * (3.1 + k) + k) + .012 * (W.fbm(size, rng, ((6, .6), (17, .4))) - .5)
        wet = np.maximum(wet, (h < wob) * (1 - .25 * k))
        field += .18 * (h < wob)
    threshold = np.quantile(field, .9 if flooded else .94)
    gone = field > threshold
    lip = (field > threshold - .02) & ~gone
    rgb = np.where(gone[:, :, None], bare, paint)
    rgb[lip] *= 1.12
    # Dado rail shadow and the skirting's shadow.
    rgb *= (1 - .45 * np.exp(-((h - dado_h) / .012) ** 2))[:, :, None]
    rgb *= (1 - .35 * np.clip(1 - h / .12, 0, 1))[:, :, None]
    # V joints.
    rgb *= (1 - .55 * np.clip(1 - joint_d / .025, 0, 1))[:, :, None]
    silt = np.array([.16, .13, .09])
    if flooded:
        # Silt wash below each line, darker the longer it stood; a crusted line at each.
        depth = np.clip(wet, 0, 1) * (.55 + .3 * W.fbm(size, rng, ((4, .6), (11, .4))))
        rgb = rgb * (1 - .65 * depth[:, :, None]) + silt * .65 * depth[:, :, None]
        for k, t in enumerate(tides):
            wob = t + .025 * np.sin(u * (3.1 + k) + k)
            # A soft, broken line of silt where the water stood, not a drawn stroke.
            wob = wob + .03 * (W.fbm(size, rng, ((5, .5), (13, .3), (41, .2))) - .5)
            breaks = np.clip((W.fbm(size, rng, ((9, .6), (23, .4))) - .3) * 2.5, 0, 1)
            line = np.exp(-((h - wob) / (.018 + .006 * k)) ** 2) * breaks
            crust = np.exp(-((h - wob + .03) / .03) ** 2) * breaks
            rgb = rgb * (1 - .32 * line[:, :, None]) + np.array([.09, .07, .045]) * .32 * line[:, :, None]
            rgb = rgb * (1 - .12 * crust[:, :, None]) + np.array([.42, .38, .3]) * .12 * crust[:, :, None]
        # Black mould blooms just above the highest water, climbing the joints.
        above = np.clip(1 - np.abs(h - 1.85) / .5, 0, 1)
        bloom = np.clip((W.fbm(size, rng, ((7, .5), (19, .3), (47, .2))) - .52) * 3, 0, 1) * above
        bloom *= .6 + .4 * np.clip(1 - joint_d / .3, 0, 1)
        rgb = rgb * (1 - .75 * bloom[:, :, None]) + np.array([.02, .025, .02]) * .75 * bloom[:, :, None]
    else:
        # Roof leaks: brown rings run down from the ceiling.
        leak = np.clip((W.fbm(size, rng, ((3, .6), (8, .4))) - .55) * 3, 0, 1) * np.clip((h - 1.6) / 1.6, 0, 1)
        rgb = rgb * (1 - .45 * leak[:, :, None]) + np.array([.25, .17, .08]) * .45 * leak[:, :, None]
    # Old water stains: soft brown rings on the distemper, darker at their edges.
    st = W.fbm(size, rng, ((2, .5), (5, .3), (11, .2)))
    stain = np.clip((st - .58) * 5, 0, 1) * (h > 1.3)
    ring = np.clip(1 - np.abs(st - .6) / .06, 0, 1) * (h > 1.3) * (.5 + .5 * W.fbm(size, rng, ((20, .6), (50, .4))))
    rgb = rgb * (1 - .22 * stain[:, :, None] - .1 * ring[:, :, None]) + np.array([.3, .22, .12]) * (.22 * stain + .1 * ring)[:, :, None]
    # Grime collects low and fades upward; hand-height smudges by the dado rail.
    rgb *= (.78 + .22 * np.clip(h / 2.2, 0, 1))[:, :, None]
    # Rust run from the nails at each board's top and mid fixings.
    runs = W.mould_runs(size, rng, count=60, strength=.8)
    rgb = rgb * (1 - .35 * runs[:, :, None]) + np.array([.22, .1, .04]) * .35 * runs[:, :, None]
    soot = W.fbm(size, rng, ((2, .7), (6, .3)))
    rgb *= (1 - .18 * soot * np.clip((h - 2.2) / 1.4, 0, 1))[:, :, None]
    height = np.where(gone, .1 * grain - .2, .06 + .02 * film) + np.where(lip, .08, 0)
    height -= .5 * np.clip(1 - joint_d / .025, 0, 1)
    path, normal = W.save(name, rgb, height, 2.2)
    mat = W.textured("M_" + name.replace("T_", ""), path, normal, .78, 0.0, .9)
    mat["clinic_wall"] = 1
    return mat


def corrugated_rust(name, seed, paint=None, size=1024):
    """Galvanised sheet rusted through: red-brown with black pits, the zinc still grey in
    patches, or a red-oxide paint mostly gone when `paint` is given. Tiles every 1.2 m."""
    _out()
    rng = np.random.default_rng(seed)
    base = W.fbm(size, rng, ((3, .5), (9, .3), (27, .2)))
    pits = W.fbm(size, rng, ((40, .6), (110, .4)))
    zinc = np.array([.26, .27, .26])
    rust = np.array([.15, .07, .032])
    rust2 = np.array([.24, .11, .045])
    dark = np.array([.045, .028, .018])
    tone = W.fbm(size, rng, ((6, .5), (15, .3), (40, .2)))
    rgb = rust * (1 - tone[:, :, None]) + rust2 * tone[:, :, None]
    keep_zinc = np.clip((.22 - base) * 6, 0, 1)
    rgb = rgb * (1 - keep_zinc[:, :, None]) + zinc * keep_zinc[:, :, None]
    if paint is not None:
        keep = W.fbm(size, rng, ((9, .5), (24, .3), (60, .2))) > .62
        rgb[keep] = np.array(paint) * (.8 + .3 * base[keep, None])
    rgb = rgb * (1 - .6 * (pits > .7)[:, :, None]) + dark * .6 * (pits > .7)[:, :, None]
    streak = W.mould_runs(size, rng, count=80, strength=1.0)
    rgb = rgb * (1 - .4 * streak[:, :, None]) + dark * .4 * streak[:, :, None]
    height = .3 * base + .4 * (pits > .7) - .2 * streak
    path, normal = W.save(name, rgb, height, 2.0)
    mat = W.textured("M_" + name.replace("T_", ""), path, normal, .7, 1.2, .8)
    mat["tile"] = 1.2
    mat.use_backface_culling = False
    return mat


def ledger_spines(name, seed, size=2048):
    """Rows of clinic ledgers and case books seen spine-on: cloth and leather spines 2-6 cm
    wide in faded reds, browns, blacks and greens, gilt or dark bands, a paper label with a
    hand-written number on most, the bottoms swollen and stained where the damp rose.
    u covers 2 m of shelf, v the 0.3 m height of a row (books 0.22-0.3 m tall)."""
    _out()
    rng = np.random.default_rng(seed)
    w, hgt = size, size // 4
    rgb = np.zeros((hgt, w, 3)) + np.array([.02, .018, .015])
    height = np.zeros((hgt, w))
    grain = W.fbm(w, rng, ((40, .5), (120, .3), (300, .2)))[:hgt, :]
    palette = [(.22, .05, .04), (.16, .09, .05), (.05, .045, .04), (.09, .12, .07), (.12, .1, .07), (.2, .14, .08),
               (.07, .08, .11), (.25, .2, .13)]
    x = 0
    px_per_m = w / 2.0
    while x < w:
        bw = int(rng.uniform(.02, .06) * px_per_m)
        top = int(hgt * rng.uniform(.72, 1.0))
        col = np.array(palette[rng.integers(0, len(palette))]) * rng.uniform(.7, 1.15)
        x1 = min(w, x + bw)
        span = slice(x, x1)
        rgb[:top, span] = col * (.85 + .3 * grain[:top, span, None])
        # Rounded spine shading.
        t = np.linspace(-1, 1, x1 - x)
        rgb[:top, span] *= (1 - .35 * t ** 2)[None, :, None]
        height[:top, span] = .6 * (1 - t ** 2)[None, :]
        # Bands near head and foot.
        for bz in (top - int(hgt * .08), int(hgt * .1)):
            band = slice(max(0, bz - 4), bz + 4)
            rgb[band, span] = (np.array([.4, .3, .12]) if rng.random() < .5 else col * .45) * (.8 + .3 * grain[band, span, None])
            height[band, span] += .2
        # A paper label with a number written on it.
        if rng.random() < .75 and x1 - x > 12:
            lz0, lz1 = int(top * .55), int(top * .72)
            lab = (slice(lz0, lz1), slice(x + 3, x1 - 3))
            rgb[lab] = np.array([.55, .5, .38]) * (.85 + .2 * grain[lab][..., None])
            for k in range(rng.integers(1, 4)):
                lz = rng.integers(lz0 + 3, max(lz0 + 4, lz1 - 3))
                rgb[lz:lz + 2, x + 5:x1 - 5] *= .35
        # Damp: the feet of the books swollen and dark, a tide line.
        damp = int(hgt * rng.uniform(.05, .3))
        rgb[:damp, span] = rgb[:damp, span] * .55 + np.array([.07, .06, .045]) * .45
        rgb[damp:damp + 2, span] *= .5
        x = x1 + (1 if rng.random() < .8 else int(rng.uniform(2, 8)))
    full = np.zeros((size, size, 3))
    full[:hgt] = rgb
    full[hgt:] = rgb[:1].mean(axis=1, keepdims=True)
    hfull = np.zeros((size, size))
    hfull[:hgt] = height
    path, normal = W.save(name, full, hfull, 1.6)
    mat = W.textured("M_" + name.replace("T_", ""), path, normal, .82, 0.0, .7)
    return mat


def enamel_chipped(name, seed, colour=(.66, .66, .6), size=1024):
    """Hospital enamel ware and painted iron: an off-white glaze crazed and grimed, chipped
    to black iron at rims and knocks, each chip ringed with rust that has run. Tiles
    every 0.5 m."""
    _out()
    rng = np.random.default_rng(seed)
    base = W.fbm(size, rng, ((3, .5), (9, .3), (27, .2)))
    rgb = np.array(colour)[None, None, :] * (.82 + .18 * base[:, :, None])
    # Yellowed and grimy in broad patches.
    grime = W.fbm(size, rng, ((2, .6), (6, .4)))
    rgb = rgb * (1 - .35 * grime[:, :, None]) + np.array([.3, .25, .15]) * .35 * grime[:, :, None]
    # Chips: hard-edged, clustered.
    field = W.fbm(size, rng, ((18, .4), (45, .35), (110, .25))) + .35 * W.fbm(size, rng, ((3, .6), (7, .4)))
    chip = field > np.quantile(field, .93)
    ring = (field > np.quantile(field, .9)) & ~chip
    rgb[ring] = rgb[ring] * .4 + np.array([.2, .09, .03]) * .6
    rgb[chip] = np.array([.03, .03, .035]) * (.7 + .6 * base[chip, None])
    runs = W.mould_runs(size, rng, count=40, strength=.7)
    rgb = rgb * (1 - .45 * runs[:, :, None]) + np.array([.2, .09, .03]) * .45 * runs[:, :, None]
    height = .4 - .6 * chip + .05 * base
    path, normal = W.save(name, rgb, height, 2.0)
    return W.textured("M_" + name.replace("T_", ""), path, normal, .35, .5, .7)


def wall_tiles(name, seed, size=2048):
    """Glazed white wall tiles, 15 cm square in grey grout, set to 1.5 m in the operating
    room and baths: crazed, a few cracked or fallen to the mortar bed, rust and silt run
    down the joints, darker below the flood's tide line. Tiles every 1.5 m (ten tiles)."""
    _out()
    rng = np.random.default_rng(seed)
    n = 10
    v = np.linspace(0, n, size, endpoint=False)
    u, w = np.meshgrid(v, v)
    fu, fw = u % 1, w % 1
    joint = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fw, 1 - fw))
    grout = joint < .035
    cell = (u.astype(int) * 7 + w.astype(int) * 13) % 97
    tint = rng.uniform(.9, 1.05, 97)[cell]
    film = W.fbm(size, rng, ((5, .5), (13, .3), (40, .2)))
    rgb = np.array([.72, .72, .66])[None, None, :] * (tint * (.9 + .1 * film))[:, :, None]
    # Each tile's glaze shades a little toward its edges.
    rgb *= (1 - .12 * np.clip(1 - joint / .12, 0, 1))[:, :, None]
    rgb[grout] = np.array([.3, .29, .26]) * (.8 + .3 * film[grout, None])
    # Crazing: fine dark cracks in the glaze.
    craze = W.fbm(size, rng, ((60, .5), (140, .5)))
    lines = np.abs(craze - .5) < .012
    rgb[lines & ~grout] *= .78
    # A few tiles fallen: the grey mortar bed.
    gone = rng.random(97) < .06
    bed = gone[cell] & ~grout
    rgb[bed] = np.array([.24, .23, .2]) * (.7 + .5 * film[bed, None])
    # Grime in the grout and rust running down the joints; darker low down (v=0 at the floor).
    h = w / n * 1.5
    rgb *= (.65 + .35 * np.clip(h / 1.2, 0, 1))[:, :, None]
    runs = W.mould_runs(size, rng, count=50, strength=.8)
    rgb = rgb * (1 - .4 * runs[:, :, None]) + np.array([.22, .12, .05]) * .4 * runs[:, :, None]
    # The tide line.
    tide = np.exp(-((h - .78) / .02) ** 2) + .5 * (h < .78)
    rgb = rgb * (1 - .25 * tide[:, :, None]) + np.array([.18, .14, .09]) * .25 * tide[:, :, None]
    rgb = rgb[::-1]  # v runs up the wall
    height = np.where(grout | bed, 0.0, .6)[::-1]
    path, normal = W.save(name, rgb, height, 3.0)
    return W.textured("M_" + name.replace("T_", ""), path, normal, .25, 1.5, 1.0)


def mosquito_net(name, seed, size=512):
    """Cotton netting greyed with age: a square mesh of threads about 2 mm apart, mostly
    see-through, darned in places and torn; it tiles every 0.25 m."""
    _out()
    rng = np.random.default_rng(seed)
    i = np.arange(size)
    pitch = 4
    thread = ((i % pitch) == 0)
    mesh = thread[None, :] | thread[:, None]
    film = W.fbm(size, rng, ((3, .5), (8, .5)))
    alpha = np.where(mesh, .75, .1) * (.75 + .5 * film)
    holes = W.fbm(size, rng, ((5, .6), (12, .4))) > .78
    alpha[holes] *= .1
    rgb = np.array([.6, .58, .52]) * (.75 + .3 * film)[:, :, None]
    rgba = np.ones((size, size, 4), np.float32)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = np.clip(alpha, 0, 1)
    path = os.path.join(OUT, name + "_BC.png")
    img = bpy.data.images.new(name, width=size, height=size, alpha=True)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    mat = image_material("M_" + name.replace("T_", ""), path, rough=1.0, tile=.25)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = next(n for n in nodes if n.type == "TEX_IMAGE")
    links.new(tex.outputs["Alpha"], nodes["Principled BSDF"].inputs["Alpha"])
    mat.use_backface_culling = False
    mat.surface_render_method = "BLENDED"
    return mat


def drawing_material(name, file, rough=.85):
    """A texture from tools/drawings/ep3.mjs (npm run drawings -- ep3), mapped by atlas UVs."""
    path = os.path.join(ROOT, "art-source", "textures", "ep3", file + ".png")
    return image_material(name, path, rough=rough, tile=0.0)


def clinic_materials():
    """Every surface the clinic builder uses, keyed by role."""
    _out()
    m = {
        # Outside: lapped weatherboards limewashed sea-green, chalked and greyed.
        "ext": CM.painted_boards("T_ep3_clinic_weatherboard", (.3, .4, .37), 3101, boards=10, peel=.36, grime=.95),
        # Pale cream distemper on the ceiling boards, soot and leaks.
        "ceiling": CM.painted_boards("T_ep3_clinic_ceiling", (.5, .49, .42), 3102, boards=20, peel=.22, grime=.8,
                                     lap=False, wood=(.2, .17, .14)),
        # Doors and shutters: a green oil paint, crazed and blistered.
        "shutter": CM.painted_boards("T_ep3_clinic_shutter", (.14, .27, .24), 3103, boards=2, size=1024, tile=.8,
                                     peel=.55, grime=.6, lap=False, joints=False),
        "door": CM.painted_boards("T_ep3_clinic_door", (.5, .52, .44), 3104, boards=2, size=1024, tile=1.0,
                                  peel=.5, grime=.7, lap=False, joints=False),
        # Trim, posts, stair: dark oiled teak.
        "trim": CM.painted_boards("T_ep3_clinic_trim", (.16, .11, .07), 3105, boards=1, size=1024, tile=1.0,
                                  peel=.25, grime=.55, lap=False, wood=(.2, .17, .14), rough=.7, joints=False),
        "wall_flooded": ward_wall("T_ep3_clinic_wall_flooded", 3106, True),
        "wall_dry": ward_wall("T_ep3_clinic_wall_dry", 3107, False),
        "roof_rust": corrugated_rust("T_ep3_roof_rust", 3108),
        "roof_oxide": corrugated_rust("T_ep3_roof_oxide", 3109, paint=(.28, .07, .04)),
        # Lime plaster on the pump house; the cellar walls are bare concrete, damp-dark low down.
        "plaster": library_material("white_plaster_rough_01", "M_ep3_pump_plaster", tint=(.6, .58, .5), tile=2.0),
        "cellar_wall": library_material("concrete_floor_worn_001", "M_ep3_cellar_wall", tint=(.5, .5, .46), tile=2.5),
        "safe_paint": plain("M_ep3_safe_enamel", (.035, .05, .04), rough=.45, metal=.35),
        "brick": W.old_brick("T_ep3_pump_brick", 3111, soot=.5),
        "floor": library_material("weathered_planks", "M_ep3_clinic_floor"),
        "floor_upper": library_material("old_planks_02", "M_ep3_clinic_floor_upper"),
        "deck": library_material("weathered_brown_planks", "M_ep3_clinic_deck"),
        "stair": library_material("stair_planks", "M_ep3_clinic_stair", tile=1.0),
        "concrete": library_material("concrete_floor_worn_001", "M_ep3_cellar_concrete", tile=3.0),
        "tiles": library_material("floor_tiles_06", "M_ep3_operating_tiles"),
        "pile": library_material("bark_brown_02", "M_ep3_pile", tint=(.55, .5, .45)),
        # Rusted iron: the generated, unbanded rust (the library's rust shows orange bands on pipes).
        "rusty": corrugated_rust("T_ep3_iron_rust", 3113),
        "coal": plain("M_ep3_coal", (.018, .017, .016), rough=.55),
        "iron": plain("M_ep3_black_iron", (.035, .033, .03), rough=.55, metal=.7),
        "algae": plain("M_ep3_waterline_algae", (.03, .045, .022), rough=.45),
        "chain": plain("M_ep3_chain", (.09, .06, .04), rough=.6, metal=.8),
        "rope": library_material("rough_linen", "M_ep3_rope", tint=(.45, .38, .27)),
        "ledgers": ledger_spines("T_ep3_ledger_spines", 3112),
        # Furniture: worn teak for tables, benches and lockers, dark stained wood for
        # shelving and cabinets (the flat colours they had read as grey plastic).
        "wood": library_material("wood_table_worn", "M_ep3_clinic_furniture", tile=.8),
        "dark": library_material("dark_wood", "M_ep3_clinic_dark_wood", tile=1.0),
        "enamel": enamel_chipped("T_ep3_enamel_chipped", 3114),
        "wall_tiles": wall_tiles("T_ep3_wall_tiles", 3115),
        "net": mosquito_net("T_ep3_mosquito_net", 3116),
        "signs": drawing_material("M_ep3_clinic_signs", "T_ep3_clinic_signs_BC", rough=.75),
        "papers": drawing_material("M_ep3_clinic_papers", "T_ep3_clinic_papers_BC"),
        "rug": library_material("dirty_carpet", "M_ep3_clinic_rug", tint=(.7, .55, .45), tile=1.5),
        "leather": library_material("brown_leather", "M_ep3_clinic_leather", tile=.5),
        "hessian": library_material("rough_linen", "M_ep3_clinic_pinboard", tint=(.42, .32, .2)),
        "altar_cloth": library_material("quatrefoil_jacquard_fabric", "M_ep3_altar_cloth", tint=(.55, .12, .08)),
        "matting": library_material("bamboo_wall", "M_ep3_clinic_matting", tint=(.75, .65, .45), tile=1.0),
        "black_paint": plain("M_ep3_black_paint", (.03, .03, .028), rough=.5, metal=.3),
        "specimen": plain("M_ep3_specimen", (.5, .42, .3), rough=.35),
        "spirit": plain("M_ep3_spirit", (.35, .3, .12), rough=.05, alpha=.35),
        "slate": plain("M_ep3_slate", (.05, .055, .05), rough=.85),
        "chalk": plain("M_ep3_chalk", (.55, .55, .5), rough=1.0),
        "red_paint": plain("M_ep3_fire_red", (.32, .05, .03), rough=.6),
    }
    return m
