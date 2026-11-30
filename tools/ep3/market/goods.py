"""What the floating market sells, cooks, dries and mends (Episode 3, November 2026).

Each house is dressed for its trade with photographed CC0 library models and the
project's scans (bowls, stoves, kettles, jars, baskets, fruit, crates, tins, drawers,
lanterns, tools), and with what no library has, built here at true size: fish (lathed
bodies with tails), split fish drying on bamboo racks, sacks, fish traps, coiled rope,
cast nets (a generated cutout net texture on a sagging mesh), laundry, pig pens, water
hyacinth rafts, mooring poles. The crossing gets its landmarks: storm-lantern poles, a
capsized sampan, a fish fence and a drowned spirit house on its post.

Coordinates are the area's local axes (X east, Y north, Z up). Run inside Blender.
"""
import math
import os

import bpy
import numpy as np

import market_plan as MP
import weathering as W
from dressing import Dresser
from khmer import join
from kit import box, collider, image_material, mesh_object, plain, tube

Z = MP.DECK


def net_material():
    """A knotted cast-net texture: dark twine diamonds on transparency (cutout)."""
    size = 1024
    v, u = np.mgrid[0:size, 0:size] / size
    rng = np.random.default_rng(1931)
    cells = 24
    a = (u + v) * cells
    b = (u - v) * cells
    da = np.abs(a - np.round(a))
    db = np.abs(b - np.round(b))
    twine = np.minimum(da, db) < 0.045
    knots = (da < 0.09) & (db < 0.09)
    alpha = (twine | knots).astype(np.float32)
    shade = .55 + .45 * W.fbm(size, rng, ((8, .6), (30, .4)))
    rgb = np.array([.16, .13, .09])[None, None, :] * shade[:, :, None]
    rgba = np.ones((size, size, 4), np.float32)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = alpha
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))),
                       "art-source", "textures", "ep3", "market")
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "T_ep3_cast_net_BC.png")
    img = bpy.data.images.new("T_ep3_cast_net_BC", size, size, alpha=True)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    return image_material("M_ep3_cast_net", path, rough=.9, cutout=True, tile=0.0)


class MarketDresser(Dresser):
    def __init__(self, coll, m, seed=1931):
        super().__init__(coll, m, seed)
        self.craft.root.name = "market_dressing"
        self.m["net"] = net_material()
        self.m["fish"] = plain("M_ep3_fish_scales", (.32, .33, .3), rough=.32, metal=.25)
        self.m["fish_dry"] = plain("M_ep3_dried_fish", (.32, .2, .1), rough=.7)
        self.m["sack"] = self.m["rope"]
        self.m["leaf"] = plain("M_ep3_hyacinth_leaf", (.05, .12, .04), rough=.45)
        self.m["flower"] = plain("M_ep3_hyacinth_flower", (.32, .22, .5), rough=.6)
        self.m["indigo"] = plain("M_ep3_cloth_indigo", (.05, .07, .16), rough=.9)
        self.m["maroon"] = plain("M_ep3_cloth_maroon", (.22, .04, .04), rough=.9)
        self.m["faded"] = plain("M_ep3_cloth_faded", (.35, .33, .24), rough=.9)
        self.m["noodle"] = plain("M_ep3_rice_noodle", (.72, .7, .6), rough=.7)
        self.m["ember"] = plain("M_ep3_market_ember", (.5, .15, .03), rough=1, emission=(1, .35, .08), strength=2.0)

    # ---------------------------------------------------------- goods

    def fish(self, name, x, y, z, length=0.3, rot=0.0, dried=False):
        r = length * 0.12
        prof = [(0, 0), (r * .5, length * .08), (r, length * .3), (r * .9, length * .6), (r * .35, length * .85), (0, length)]
        f = self.lathe(name, prof, 0, 0, 0, self.m["fish_dry" if dried else "fish"], 10)
        f.scale = (1.0, 0.38, 1.0)
        f.rotation_euler = (0, math.pi / 2, math.radians(rot))
        f.location = (x, y, z + r * .38)
        tail = mesh_object(f"{name}_tail", self.coll, [(0, 0, 0), (-.1 * length, -.07 * length, 0), (-.1 * length, .07 * length, 0)],
                           [(0, 1, 2), (2, 1, 0)], self.m["fish_dry" if dried else "fish"])
        c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        tail.location = (x - c * length * .5, y - s * length * .5, z + r * .38)
        tail.rotation_euler.z = math.radians(rot)
        tail.parent = self.craft.root
        return f

    def fish_basket(self, x, y, z, n=12):
        self.prop("wicker_basket_01", x, y, z, scale=0.9, rests=True)
        for k in range(n):
            self.fish("basket_fish", x + self.rng.uniform(-.14, .14), y + self.rng.uniform(-.14, .14), z + .16 + k * .012,
                      self.rng.uniform(.2, .34), self.rng.uniform(0, 360))

    def drying_rack(self, name, x0, x1, y, z, rows=3):
        """Split fish hung in rows on a bamboo frame to dry."""
        m, rng = self.m, self.rng
        poles = []
        for x in (x0, x1):
            poles.append(self.tube(f"{name}_leg", [(x, y - .3, z), (x, y, z + 1.9), (x, y + .3, z)], .03, m["bamboo"], 6))
        for k in range(rows):
            zz = z + 0.9 + k * 0.4
            poles.append(self.tube(f"{name}_bar", [(x0, y, zz), (x1, y, zz)], .02, m["bamboo"], 6))
            for a in np.arange(x0 + .1, x1 - .05, .11):
                if rng.random() < .15:
                    continue
                f = self.box(f"{name}_split_fish", a - .05, a + .05, y - .004, y + .004, zz - .3, zz, m["fish_dry"])
                f.rotation_euler.y = math.radians(rng.uniform(-6, 6))
        join(poles, f"{name}_frame")

    def sack(self, name, x, y, z, h=0.55, rot=0.0):
        s = self.lathe(name, [(0, 0), (.2, .01), (.25, .1), (.24, .35), (.18, h - .08), (.08, h), (0, h)], x, y, z, self.m["sack"], 12)
        s.scale = (1.0, 0.8, 1.0)
        s.rotation_euler.z = math.radians(rot)
        return s

    def trap(self, name, x, y, z, rot=0.0, lying=True):
        """A conical bamboo fish trap."""
        t = self.lathe(name, [(0, 0), (.22, .05), (.26, .5), (.2, .85), (.1, .95), (0, .95)], 0, 0, 0, self.m["bamboo_wall"], 14)
        if lying:
            t.rotation_euler = (0, math.pi / 2, math.radians(rot))
            t.location = (x, y, z + .25)
        else:
            t.location = (x, y, z)
        return t

    def rope_coil(self, x, y, z, r=0.22):
        pts = [(x + (r - .012 * (k // 24)) * math.cos(k * math.tau / 24), y + (r - .012 * (k // 24)) * math.sin(k * math.tau / 24),
                z + .015 + .022 * (k // 24)) for k in range(24 * 4)]
        return self.tube("rope_coil", pts, .012, self.m["rope"], 5)

    def net(self, name, a, b, drop=0.6, sag=0.25):
        """A cast net hung over a pole between a and b, its skirt drooping."""
        a, b = np.array(a, float), np.array(b, float)
        n, k = 16, 8
        verts, faces, uvs = [], [], []
        for j in range(k + 1):
            for i in range(n + 1):
                t = i / n
                p = a + (b - a) * t
                hang = sag * 4 * t * (1 - t) + drop * j / k + 0.05 * math.sin(i * 1.3 + j)
                verts.append((p[0] + 0.03 * math.sin(j * 2 + i), p[1] + 0.04 * j / k, p[2] - hang))
        for j in range(k):
            for i in range(n):
                q = j * (n + 1) + i
                faces.append((q, q + 1, q + n + 2, q + n + 1))
                for (ii, jj) in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                    uvs.append((ii / n * 3, jj / k))
        o = mesh_object(name, self.coll, verts, faces, self.m["net"], uvs=uvs)
        o.parent = self.craft.root
        return o

    def laundry(self, name, a, b, n=5):
        m, rng = self.m, self.rng
        a, b = np.array(a, float), np.array(b, float)
        self.tube(f"{name}_line", [tuple(a + (b - a) * t - np.array([0, 0, .15 * 4 * t * (1 - t)])) for t in np.linspace(0, 1, 9)],
                  .004, m["rope"], 4)
        for k in range(n):
            t = (k + .5) / n
            p = a + (b - a) * t - np.array([0, 0, .15 * 4 * t * (1 - t)])
            w, h = rng.uniform(.5, .9), rng.uniform(.6, 1.1)
            mat = [m["indigo"], m["maroon"], m["faded"], m["cotton"]][int(rng.integers(0, 4))]
            d = (b - a) / np.linalg.norm(b - a)
            verts = [tuple(p + d * (s - .5) * w + np.array([0, 0, -h * r]) + np.array([.02 * math.sin(s * 7 + r * 3), .02 * math.sin(r * 5), 0]))
                     for r in np.linspace(0, 1, 5) for s in np.linspace(0, 1, 7)]
            faces = [(r * 7 + s, r * 7 + s + 1, (r + 1) * 7 + s + 1, (r + 1) * 7 + s) for r in range(4) for s in range(6)]
            o = mesh_object(f"{name}_cloth", self.coll, verts, faces, mat)
            o.data.materials[0].use_backface_culling = False
            o.parent = self.craft.root

    def hyacinth(self, name, x, y, r=1.0, n=40):
        """A raft of water hyacinth: glossy round leaves on swollen stalks, a few spikes
        of pale violet flowers."""
        m, rng = self.m, self.rng
        parts = []
        for k in range(n):
            a, d = rng.uniform(0, math.tau), r * math.sqrt(rng.random())
            px, py = x + d * math.cos(a), y + d * math.sin(a)
            for j in range(3):
                leaf = box(f"{name}_leaf", self.coll, -.07, .07, -.05, .05, -.004, .004, m["leaf"])
                leaf.location = (px + rng.normal(0, .05), py + rng.normal(0, .05), MP.LAKE + .06 + .05 * j)
                leaf.rotation_euler = (math.radians(rng.uniform(20, 60)), 0, rng.uniform(0, math.tau))
                parts.append(leaf)
            if rng.random() < .12:
                parts.append(box(f"{name}_flower", self.coll, px - .02, px + .02, py - .02, py + .02, MP.LAKE + .1, MP.LAKE + .32,
                                 m["flower"]))
        h = join(parts, name)
        h.parent = self.craft.root

    def mooring_pole(self, x, y, h=2.6):
        self.tube("mooring_pole", [(x, y, -2.0), (x + self.rng.normal(0, .08), y + self.rng.normal(0, .08), h)], .05,
                  self.m["bamboo"], 6)

    def lantern_post(self, x, y, z, h=2.3):
        self.tube("lantern_post", [(x, y, z), (x, y, z + h)], .05, self.m["pole"], 6)
        self.tube("lantern_arm", [(x, y, z + h - .1), (x + .35, y, z + h - .05)], .02, self.m["pole"], 5)
        return self.prop("Lantern_01", x + .35, y, z + h - .45, scale=1.0, rests=False, name="market_lantern")

    def capsized(self, name, x, y, rot):
        hull = self.lathe(name, [(0, 0), (.6, .05), (.62, .25), (.45, .35), (0, .38)], 0, 0, 0, self.m["dark"], 16)
        hull.scale = (1.0, 4.0, 1.0)
        hull.location = (x, y, MP.LAKE - .25)
        hull.rotation_euler = (math.radians(4), 0, math.radians(rot))
        return hull


# ---------------------------------------------------------------- the trades


def dress_market(coll, m):
    d = MarketDresser(coll, m)
    m, rng = d.m, d.rng

    # ---- Noodle shop (the seller): two clay stoves, pots, bowls, low tables, a lantern.
    d.scan("clay_stove", -72.3, -7.8, Z, rot=90)
    d.scan("clay_stove", -72.3, -6.9, Z, rot=90)
    d.scan("cooking_pot", -72.3, -7.8, Z + .36)
    d.scan("kettle", -72.3, -6.9, Z + .36)
    d.box("noodle_embers", -72.5, -72.1, -8.0, -7.6, Z + .05, Z + .09, m["ember"])
    d.table("noodle_prep_table", -70.6, -8.4, Z, 1.4, .6, h=.8)
    for k in range(6):
        d.prop("wooden_bowl_01" if k % 2 else "wooden_bowl_02", -71.1 + k * .2, -8.4, Z + .8, scale=.8)
    d.prop("wooden_cutting_board", -70.2, -8.5, Z + .8, scale=1.0)
    for k in range(4):
        d.cbox("noodle_bundle", -70.9 + k * .16, -8.25, Z + .8, .12, .3, .05, m["noodle"], rng.uniform(-10, 10))
    d.scan("water_jar", -72.4, -3.0, Z)
    for k, (x, y) in enumerate(((-69.0, -6.6), (-68.6, -4.0))):
        d.table(f"noodle_table{k}", x, y, Z, 1.0, .7, h=.55)
        for s in (-1, 1):
            d.prop("wooden_stool_02", x + s * .7, y, Z, rot=rng.uniform(0, 90), scale=.9)
        for j in range(2):
            d.prop("wooden_bowl_01", x - .15 + j * .3, y, Z + .55, scale=.8)
    d.lantern_post(-66.2, -2.6, Z, 2.2)
    d.prop("Lantern_01", -69.2, -5.4, Z + 1.95, scale=1.0, rests=False, name="noodle_lantern")

    # ---- Fish-drying raft and the open fish market across the street.
    d.drying_rack("fishrack_a", -70.6, -67.0, -1.2, Z)
    d.drying_rack("fishrack_b", -70.6, -67.0, 0.8, Z)
    for k, (x, y) in enumerate(((-61.6, -1.4), (-60.4, -1.4), (-59.2, -1.4), (-61.6, 0.2), (-60.0, 0.4))):
        d.fish_basket(x, y, Z)
    d.table("fish_block", -57.4, -0.4, Z, .9, .6, h=.7, mat=m["dark"])
    for k in range(5):
        d.fish("block_fish", -57.7 + k * .14, -0.4, Z + .7, .35, rng.uniform(70, 110))
    d.prop("machete", -57.2, -0.2, Z + .71, rot=20, scale=1.0)
    d.prop("wooden_bucket_02", -56.6, 1.2, Z, scale=.9)
    for k in range(3):
        d.trap(f"fishmarket_trap{k}", -61.4 + k * .9, 1.4, Z, rot=rng.uniform(0, 30))

    # ---- Tea shop.
    for k, (x, y) in enumerate(((-69.6, 6.2), (-67.6, 9.2))):
        d.prop("chinese_tea_table", x, y, Z, rot=rng.uniform(0, 20), scale=1.0)
        d.prop("tea_set_01", x, y, Z + .45, scale=.9, rests=False)
        for s in range(3):
            d.prop("chinese_stool", x + .7 * math.cos(s * 2.1), y + .7 * math.sin(s * 2.1), Z, scale=.9)
    d.scan("kettle", -71.4, 10.4, Z + .82)
    d.table("tea_counter", -71.2, 10.2, Z, .8, 1.4, h=.82)
    d.shelves("tea_jars", -71.9, -71.6, 5.0, Z + .4, depth=.3, h=1.5, rows=4, along_x=False, face=1)
    d.prop("mantel_clock_01", -71.4, 9.7, Z + .82, scale=1.0)

    # ---- Chinese herbalist: drawers, jars, scales, dried herbs.
    d.prop("vintage_wooden_drawer_01", -70.4, 13.0, Z, rot=90, scale=1.1)
    d.prop("vintage_wooden_drawer_01", -70.4, 14.4, Z, rot=90, scale=1.1)
    d.shelves("herbal_jars", -70.9, -70.6, 15.6, Z + .2, depth=.3, h=2.0, rows=5, along_x=False, face=1)
    d.table("herbal_counter", -66.6, 14.6, Z, .6, 3.0, h=.95, mat=m["dark"])
    for k in range(4):
        d.prop("brass_pot_01" if k % 2 else "antique_ceramic_vase_01", -66.6, 13.4 + k * .7, Z + .95, scale=.5)
    for k in range(8):
        x = -70.4 + k * .5
        d.tube("herb_string", [(x, 12.2, Z + 2.5), (x, 12.2, Z + 2.1)], .004, m["rope"], 4)
        d.lathe("dried_herbs", [(0, 0), (.06, .05), (.05, .25), (0, .3)], x, 12.2, Z + 1.8, m["fish_dry"], 8)

    # ---- Rice and dry goods: sacks stacked, crates, tins, a scale.
    for k in range(10):
        d.sack("rice_sack", -60.4 + (k % 4) * .55, -15.3 + (k // 4) * .55, Z + (0 if k < 8 else .5), rot=rng.uniform(0, 60))
    for k in range(3):
        d.prop("wooden_crate_01", -57.0, -15.2 + k * .65, Z, rot=rng.uniform(-8, 8), scale=.9)
    for k in range(4):
        d.prop("oil_tin", -58.6 + k * .36, -10.6, Z, scale=1.0)
    d.table("rice_counter", -61.6, -13.0, Z, .6, 2.4, h=.9, mat=m["dark"])
    d.prop("wicker_basket_02", -61.6, -12.4, Z + .9, scale=.8)
    for k, item in enumerate(("sweet_potato", "yellow_onion", "food_ginger_01", "food_lime_01")):
        d.prop("wooden_bowl_02", -61.6, -13.8 + k * .32, Z + .9, scale=.9)
        d.prop(item, -61.6, -13.8 + k * .32, Z + .95, scale=.9, rests=False)

    # ---- Potter's raft: jars and pots stacked inside and on the deck.
    for k in range(8):
        d.scan("water_jar", -60.8 + (k % 4) * .8, -7.2 + (k // 4) * .9, Z, rot=rng.uniform(0, 360), scale=rng.uniform(.75, 1.0))
    for k in range(6):
        d.prop("ceramic_pot", -57.0 + (k % 3) * .5, -4.2 + (k // 3) * .5, Z, scale=rng.uniform(.4, .6))
    d.prop("planter_pot_clay", -55.8, -7.4, Z, scale=1.0)
    d.prop("jug_01", -56.2, -6.6, Z, scale=1.0)

    # ---- Barber and tailor.
    d.prop("chinese_armchair", -58.4, 7.8, Z, rot=90, scale=1.0)
    d.prop("ornate_mirror_01", -55.2, 7.8, Z + 1.0, rot=-90, scale=1.0, rests=False)
    d.prop("pot_enamel_01", -57.2, 6.4, Z, scale=.6)
    d.table("tailor_table", -57.6, 10.0, Z, 1.4, .7, h=.76)
    d.laundry("tailor_cloth", (-61.8, 10.6, Z + 2.2), (-58.6, 10.6, Z + 2.2), 3)

    # ---- Boat builder: trestles, a keel being shaped, tools, rope.
    for k in range(3):
        y = 12.6 + k * 2.0
        for x in (-60.4, -57.6):
            d.box("trestle", x - .05, x + .05, y - .35, y + .35, Z, Z + .7, m["dark"])
    d.box("new_keel", -61.0, -57.0, 14.4, 14.6, Z + .7, Z + .82, m["deck"])
    for k in range(6):
        d.cbox("boat_plank", -59.0, 13.0 + k * .12, Z + .82 + k * .03, 3.4, .2, .03, m["deck"], rng.uniform(-3, 3))
    d.prop("hatchet", -58.2, 16.8, Z, rot=40, scale=1.0, rests=False)
    d.prop("wooden_ladder_02", -55.4, 17.4, Z, rot=90, scale=1.0, rests=False)
    d.rope_coil(-56.4, 12.4, Z)
    d.prop("rusted_spade_01", -54.8, 13.2, Z, scale=1.0, rests=False)

    # ---- Back rafts: laundry, pig pens, net-mender, the home, the spirit house.
    d.laundry("laundry_line_a", (-81.6, -0.6, Z + 2.0), (-75.6, -0.6, Z + 2.0), 6)
    d.laundry("laundry_line_b", (-81.6, -2.6, Z + 2.0), (-75.6, -2.6, Z + 2.0), 5)
    for k in range(3):
        d.prop("wooden_bucket_02", -80.8 + k * 1.2, 1.0, Z, scale=1.0)
    for k in range(2):
        x0 = -81.6 + k * 2.6
        fence = []
        for a in np.arange(x0, x0 + 2.3, .12):
            for (yy) in (5.3, 8.6):
                fence.append(d.tube("pen_slat", [(a, yy, Z), (a, yy, Z + .8)], .02, m["bamboo"], 5))
        join(fence, f"pig_pen{k}")
        d.box(f"pig_trough{k}", x0 + .4, x0 + 1.8, 6.6, 6.9, Z, Z + .2, m["dark"])
    for k in range(4):
        d.net(f"mender_net{k}", (-83.6, 11.6 + k * 1.1, Z + 2.2), (-77.4, 11.6 + k * 1.1, Z + 2.2), drop=1.1, sag=.2)
    for k in range(5):
        d.trap(f"nets_trap{k}", -83.0 + k * 1.2, 15.4, Z, rot=rng.uniform(0, 40))
    d.rope_coil(-78.2, 12.0, Z)
    d.scan("cooking_pot", -51.6, 9.6, Z)
    d.scan("clay_stove", -52.4, 9.6, Z)
    d.laundry("home_line", (-52.6, 4.6, Z + 1.9), (-46.4, 4.6, Z + 1.9), 4)
    d.mosquito_net(-48.0, 9.0, Z + 2.3, 1.4, 1.9)
    d.tube("spirit_post", [(-49.5, -0.5, Z), (-49.5, -0.5, Z + 1.25)], .05, m["pole"], 6)
    d.box("spirit_house", -49.8, -49.2, -0.8, -0.2, Z + 1.25, Z + 1.65, m["shutter_wood"])
    d.box("spirit_roof", -49.9, -49.1, -0.9, -0.1, Z + 1.65, Z + 1.7, m["roof_oxide"])
    d.prop("bananas", -49.5, -0.5, Z + 1.26, scale=.5, rests=False)

    # ---- The street and its edges: lanterns, benches, jars, mooring poles, hyacinth, nets.
    for (x, y) in ((-62.6, -16.0), (-62.6, -6.0), (-65.4, 4.6), (-62.6, 12.0), (-65.4, 20.4)):
        d.lantern_post(x, y, Z)
    d.prop("Lantern_01", -62.3, 4.6, Z + 1.75, scale=1.0, rests=False, name="junction_lantern")
    d.bench("street_bench0", -65.3, -64.2, -12.2, Z, depth=.35, back=False)
    d.bench("street_bench1", -63.8, -62.7, 8.2, Z, depth=.35, back=False)
    for (x, y) in ((-62.8, -9.0), (-65.2, 19.0), (-62.8, 19.6)):
        d.scan("water_jar", x, y, Z, scale=.9)
    for (x, y) in ((-66.0, -17.8), (-62.0, -17.8), (-74.0, -16.6), (-69.0, -15.0), (-55.5, -18.6), (-87.5, 2.2),
                   (-85.5, -4.6), (-44.2, 11.0), (-44.2, 16.0), (-59.6, 21.2), (-53.0, 2.0)):
        d.mooring_pole(x, y)
    for (x, y, r) in ((-68.6, -17.6, 1.6), (-58.2, -20.5, 1.2), (-86.0, 7.0, 2.0), (-88.0, -6.0, 1.4), (-43.0, 8.0, 1.8),
                      (-46.0, -4.0, 1.5), (-70.0, 21.0, 1.6), (-52.0, 21.5, 2.2), (-78.0, -18.0, 2.4), (-53.0, -15.5, 1.4)):
        d.hyacinth("hyacinth", x, y, r, int(30 * r))
    d.net("street_net", (-65.4, 15.0, Z + 2.4), (-65.4, 18.6, Z + 2.4), drop=.9)
    for k in range(4):
        d.trap(f"street_trap{k}", -62.9, 14.2 + k * .9, Z, rot=90)

    # ---- The sala at the north end: a small altar, mats, a bell.
    ay = MP.SALA["y1"] - 0.8
    d.table("sala_altar", -64.0, ay, MP.SALA["z"], 1.6, .6, h=.8, mat=m["dark"])
    d.prop("brass_pot_02", -64.0, ay, MP.SALA["z"] + .8, scale=.6)
    d.prop("bananas", -63.5, ay, MP.SALA["z"] + .8, scale=.5, rests=False)
    d.prop("wooden_candlestick", -64.5, ay, MP.SALA["z"] + .8, scale=1.0)

    # ---- Pa Lok's raft: his nets, a trap, a bench for the lamp's stool.
    d.net("lok_net", (-76.6, -10.0, Z + 2.0), (-73.0, -10.0, Z + 2.0), drop=.8)
    d.trap("lok_trap", -76.0, -12.8, Z, rot=20)
    d.rope_coil(-71.0, -13.0, Z)

    # ---- The crossing: storm-lantern poles, a capsized sampan, a fish fence, a spirit house.
    for t in (0.12, 0.27, 0.42, 0.57, 0.72, 0.87):
        x, y = MP.crossing(t)
        side = 1 if int(t * 100) % 2 else -1
        px, py = x + 1.0, y + side * 3.5
        d.tube("crossing_pole", [(px, py, -2.0), (px, py, 2.6)], .055, m["bamboo"], 6)
        d.prop("Lantern_01", px + .3, py, 2.1, scale=1.0, rests=False, name="crossing_lantern")
    x, y = MP.crossing(0.35)
    d.capsized("crossing_capsized_sampan", x + 2.0, y - 5.5, 35)
    x, y = MP.crossing(0.47)
    fence = []
    for k in range(14):
        fence.append(d.tube("crossing_fence_pole", [(x - 6 + k * 0.9, y + 6.0, -2.0), (x - 6 + k * 0.9, y + 6.0 + rng.normal(0, .1), 1.4)],
                            .04, m["bamboo"], 5))
    join(fence, "crossing_fish_fence")
    d.net("crossing_fence_net", (x - 6, y + 6.0, 1.2), (x + 6, y + 6.0, 1.2), drop=1.3, sag=.15)
    x, y = MP.crossing(0.62)
    d.tube("crossing_spirit_post", [(x, y - 4.5, -2.0), (x, y - 4.5, 1.1)], .06, m["pole"], 6)
    d.box("crossing_spirit_house", x - .3, x + .3, y - 4.8, y - 4.2, 1.1, 1.5, m["shutter_wood"])
    d.box("crossing_spirit_roof", x - .38, x + .38, y - 4.88, y - 4.12, 1.5, 1.56, m["roof_rust"])
    for (tt, dy, r) in ((0.2, 4.5, 2.0), (0.5, -6.0, 2.6), (0.78, 5.5, 1.8)):
        x, y = MP.crossing(tt)
        d.hyacinth("crossing_hyacinth", x, y + dy, r, int(28 * r))
    return d
