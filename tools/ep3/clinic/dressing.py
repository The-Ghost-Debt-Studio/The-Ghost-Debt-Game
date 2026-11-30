"""Furnishes the drowned clinic compound room by room (Episode 3, November 2026).

Each room keeps what it was for: the reception's high counter, pigeonholes and waiting
benches; the dispensary's bottle shelves and poison cupboard; iron beds with sagging
mattresses, torn muslin and enamel basins in the wards; the operating room's iron table
and lamp; Sok's books and cot upstairs; cribs in the nursery; wrapped bodies on the
dead house shelves; the pump, the generator and the coal in the cellar. Photographed CC0
library models (art-source/library/models) and the project's own scans do the close
work; what no library has (hospital beds' bedding, wheelchairs, bathtubs, cribs, the
pump) is built here at true size from real parts.

Then the flood's mess: floating records, planks and sheets (`flood_float_*`, which the
game lifts and lowers with the water), overturned chairs, fallen ceiling boards
hanging from the holes, sagging wires, cobwebs in the corners.

Coordinates are the area's local axes (X east, Y north, Z up). The realism helpers from
the old pass (tools/ep3/realism_scene.py) take the game's axes: x = X, y = Z, z = -Y.
"""
import math

import bpy
import numpy as np
from mathutils import Vector

import plan as P
from cobwebs import corner_cobweb, web_materials
from khmer import join, place
from kit import box, collider, cylinder, lathe, mesh_object, tube
from realism_materials import make_materials
from realism_scene import Craft, bedding, curtains

G, U, D = P.GROUND, P.UPPER, P.DRY
WATER = 0.27


class Dresser:
    def __init__(self, coll, clinic_m, seed=1932):
        self.coll = coll
        self.m = dict(make_materials())
        self.m.update(clinic_m)
        self.rng = np.random.default_rng(seed)
        self.craft = Craft(coll, None, self.m)
        self.craft.root.name = "clinic_dressing"
        self.curtain_index = 20
        self.webs = web_materials()

    # ---------------------------------------------------------- primitives

    def prop(self, model, x, y, z, rot=0.0, scale=1.0, name=None, rests=True):
        """A library model standing at (x, y) on a surface at height z (`rests`), seated
        exactly on it by tools/ep3/rebuild-clinic.py; hanging things pass rests=False."""
        o = place(self.coll, model, (x, y, z), rot_deg=rot, scale=scale, name=name or f"clinic_{model}")
        o.parent = self.craft.root
        if rests:
            o["ep3_support_height"] = z
        return o

    def document_support(self, table, note):
        """Marks the table a story document lies on (checked by the asset tests)."""
        table["ep3_supports_document"] = note
        return table

    def box(self, name, x0, x1, y0, y1, z0, z1, mat, tilt=(0, 0, 0)):
        b = box(name, self.coll, min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1), min(z0, z1), max(z0, z1), mat,
                tilt=tilt)
        b.parent = self.craft.root
        return b

    def cbox(self, name, cx, cy, cz, w, d, h, mat, rot=0.0):
        """A box by centre (x, y, bottom z) and size, turned `rot` degrees."""
        b = box(name, self.coll, -w / 2, w / 2, -d / 2, d / 2, 0, h, mat)
        b.location = (cx, cy, cz)
        b.rotation_euler.z = math.radians(rot)
        b.parent = self.craft.root
        return b

    def tube(self, name, pts, r, mat, sides=8):
        t = tube(name, self.coll, pts, r, mat, sides=sides)
        t.parent = self.craft.root
        return t

    def lathe(self, name, prof, x, y, z, mat, seg=20):
        o = lathe(name, self.coll, prof, x, y, z, mat, segments=seg)
        o.parent = self.craft.root
        return o

    def solid(self, name, x0, x1, y0, y1, z0, z1):
        """A collider for furniture Sora can stand on or must walk round."""
        c = collider(name, self.coll, min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1), z0, z1)
        return c

    # ---------------------------------------------------------- furniture

    def ward_bed(self, x, y, rot_y=True, floor=G, bedded=True, net=False, curtain=False):
        """An iron hospital bed (scanned frame) with bedding along Y (head at +Y)."""
        c = self.craft
        c.prop("old_bed_frame", x, floor, -y, 1.1, name=f"clinic_ward_bed_{x:.1f}_{y:.1f}")
        if bedded:
            bedding(c, x, -y, int(self.rng.integers(0, 6)), base=floor + 0.64)
        if curtain:
            curtains(c, x, -y, self.curtain_index)
            self.curtain_index += 1
        if net:
            self.mosquito_net(x, y, floor + 2.25, 1.15, 2.1)
        if self.rng.random() < .6:
            c.prop("pot_enamel_01", x + 0.72, floor + 0.035, -(y - 0.6), 0.45, name="clinic_bed_basin")
        self.solid("bed", x - 0.5, x + 0.5, y - 1.0, y + 1.0, floor, floor + 0.62)

    def mosquito_net(self, x, y, top, w, l):
        """A rotten mosquito net: a box of muslin hung by its corners from the ceiling
        over the bed, sagging between the corners, its skirt torn and trailing."""
        hw, hl = w / 2, l / 2
        per = 2 * (w + l)

        def edge(u):
            d = u * per
            if d < w:
                return x - hw + d, y - hl
            d -= w
            if d < l:
                return x + hw, y - hl + d
            d -= l
            if d < w:
                return x + hw - d, y + hl
            return x - hw, y + hl - (d - w)

        def surf(u, v):
            px, py = edge(u % 1.0)
            fold = 0.035 * math.sin(u * per * 9) * (0.3 + v)
            cx, cy = px - x, py - y
            nrm = math.hypot(cx, cy) or 1
            px += cx / nrm * fold
            py += cy / nrm * fold
            corner = min(abs(((u * per) % (w + l)) - 0), abs(((u * per) % (w + l)) - w)) < 0.05
            sag = 0.0 if v > 0.02 else 0.0
            z = top - v * 1.6 - (0.0 if corner else 0.06 * (1 - v)) - sag
            return (px, z, -py)
        return self.craft.grid("clinic_mosquito_net", 64, 12, surf, self.m["curtain"],
                               hole=lambda u, v: v > .6 and (math.sin(u * 53 + v * 4) > .55 or .31 < u < .37))

    def scan(self, key, x, y, z, rot=0.0, scale=1.0, name=None, height=None):
        """A linked copy of one of the project's scans (art-source/library/scans)."""
        import os
        from kit import LIB
        if not hasattr(self, "_scans"):
            self._scans = {}
            self._hidden = bpy.data.collections.new("_scan_protos")
            bpy.context.scene.collection.children.link(self._hidden)
        if key not in self._scans:
            before = set(bpy.data.objects)
            try:
                bpy.ops.import_scene.gltf(filepath=os.path.join(LIB, "scans", f"{key}.glb"))
            except RuntimeError as err:
                # One scan carries a material extension this Blender's importer rejects.
                print(f"Scan {key} skipped: {str(err).splitlines()[-1]}", flush=True)
                for o in [o for o in bpy.data.objects if o not in before]:
                    bpy.data.objects.remove(o)
                self._scans[key] = []
                return None
            new = [o for o in bpy.data.objects if o not in before]
            for o in new:
                for c in list(o.users_collection):
                    c.objects.unlink(o)
                self._hidden.objects.link(o)
            # One real refresh per scan, so the imported hierarchy's transforms are current.
            bpy.context.view_layer.update()
            self._scans[key] = [o for o in new if o.type == "MESH"]
        if not self._scans[key]:
            return None
        if height:
            zs = [(o.matrix_world @ Vector(c)).z for o in self._scans[key] for c in o.bound_box]
            scale = height / max(1e-6, max(zs) - min(zs))
        root = bpy.data.objects.new(name or f"clinic_{key}", None)
        self.coll.objects.link(root)
        root.location = (x, y, z)
        root.rotation_euler.z = math.radians(rot)
        root.scale = (scale, scale, scale)
        root.parent = self.craft.root
        for o in self._scans[key]:
            dup = o.copy()
            dup.parent = None
            dup.matrix_parent_inverse.identity()
            dup.matrix_basis = o.matrix_world.copy()
            self.coll.objects.link(dup)
            dup.parent = root
        return root

    def bench(self, name, x0, x1, y, floor, depth=0.4, h=0.45, back=True):
        m = self.m
        parts = [self.box(f"{name}_seat", x0, x1, y - depth / 2, y + depth / 2, floor + h - 0.04, floor + h, m["wood"])]
        for x in (x0 + 0.08, x1 - 0.08, (x0 + x1) / 2):
            for dy in (-depth / 2 + 0.05, depth / 2 - 0.05):
                parts.append(self.box(f"{name}_leg", x - 0.025, x + 0.025, y + dy - 0.025, y + dy + 0.025, floor, floor + h - 0.04,
                                      m["wood"]))
        if back:
            parts.append(self.box(f"{name}_back", x0, x1, y + depth / 2 - 0.03, y + depth / 2, floor + h + 0.12, floor + h + 0.3,
                                  m["wood"]))
        b = join(parts, name)
        self.solid(name, x0, x1, y - depth / 2, y + depth / 2, floor, floor + h)
        return b

    def table(self, name, x, y, floor, w, d, h=0.78, mat=None):
        m = self.m
        mat = mat or m["wood"]
        parts = [self.box(f"{name}_top", x - w / 2, x + w / 2, y - d / 2, y + d / 2, floor + h - 0.035, floor + h, mat)]
        for sx in (-1, 1):
            for sy in (-1, 1):
                parts.append(self.box(f"{name}_leg", x + sx * (w / 2 - 0.06) - 0.025, x + sx * (w / 2 - 0.06) + 0.025,
                                      y + sy * (d / 2 - 0.06) - 0.025, y + sy * (d / 2 - 0.06) + 0.025, floor, floor + h - 0.035, mat))
        parts.append(self.box(f"{name}_apron", x - w / 2 + 0.05, x + w / 2 - 0.05, y - d / 2 + 0.05, y + d / 2 - 0.05,
                              floor + h - 0.12, floor + h - 0.035, mat))
        t = join(parts, name)
        self.solid(name, x - w / 2, x + w / 2, y - d / 2, y + d / 2, floor, floor + h)
        return t

    def shelves(self, name, x0, x1, y, floor, depth=0.32, h=2.2, rows=5, along_x=True, face=1, bottles=True):
        """Open shelving against a wall, crowded with stoppered bottles and jars, some
        fallen, labels peeling."""
        m, rng = self.m, self.rng
        parts = []

        def bx(a0, a1, b0, b1, z0, z1, mat):
            if along_x:
                return self.box(name, a0, a1, b0, b1, z0, z1, mat)
            return self.box(name, b0, b1, a0, a1, z0, z1, mat)
        b0, b1 = (y, y + face * depth) if face > 0 else (y + face * depth, y)
        for k in range(rows):
            z = floor + 0.12 + k * (h - 0.15) / (rows - 1)
            parts.append(bx(x0, x1, b0, b1, z - 0.025, z, m["dark"]))
            if bottles and k > 0:
                a = x0 + 0.06
                while a < x1 - 0.06:
                    if rng.random() < 0.82:
                        r = rng.uniform(0.022, 0.045)
                        hh = rng.uniform(0.08, 0.2)
                        mat = m["glass"] if rng.random() < .55 else (m["enamel"] if rng.random() < .5 else m["ivory"])
                        bb = (b0 + b1) / 2 + rng.uniform(-0.05, 0.05)
                        px, py = (a, bb) if along_x else (bb, a)
                        if rng.random() < 0.08:
                            o = self.lathe(f"{name}_bottle", [(r, 0), (r, hh * .7), (r * .45, hh * .85), (r * .4, hh)], 0, 0, 0, mat, 10)
                            o.location = (px, py, z + r)
                            o.rotation_euler = (math.pi / 2, 0, rng.uniform(0, 3))
                        else:
                            self.lathe(f"{name}_bottle", [(0, 0), (r, 0.002), (r, hh * .7), (r * .45, hh * .85), (r * .4, hh),
                                                          (r * .5, hh + .015), (0, hh + .015)], px, py, z, mat, 10)
                    a += rng.uniform(0.06, 0.11)
        for a in (x0, x1):
            parts.append(bx(a - 0.02, a + 0.02, b0, b1, floor, floor + h, m["dark"]))
        join(parts, name)
        if along_x:
            self.solid(name, x0, x1, b0, b1, floor, floor + h)
        else:
            self.solid(name, b0, b1, x0, x1, floor, floor + h)

    def wheelchair(self, name, x, y, floor, rot, tipped=False):
        """A 1920s cane-backed wheelchair: two large spoked wheels, small castors."""
        m = self.m
        parts = []
        for s in (-1, 1):
            ring = [(s * 0.3, 0.35 * math.cos(a), 0.35 + 0.35 * math.sin(a)) for a in np.linspace(0, math.tau, 33)]
            parts.append(self.tube(f"{name}_wheel", ring, 0.012, m["metal"], 6))
            for a in np.linspace(0, math.pi, 7)[:-1]:
                parts.append(self.tube(f"{name}_spoke", [(s * 0.3, -0.33 * math.cos(a), 0.35 - 0.33 * math.sin(a)),
                                                         (s * 0.3, 0.33 * math.cos(a), 0.35 + 0.33 * math.sin(a))], 0.004, m["metal"], 4))
            parts.append(self.tube(f"{name}_frame", [(s * 0.25, 0.3, 0.1), (s * 0.25, 0.25, 0.5), (s * 0.25, -0.1, 0.5),
                                                     (s * 0.25, -0.15, 1.0)], 0.012, m["metal"], 6))
        parts.append(self.box(f"{name}_seat", -0.25, 0.25, -0.1, 0.3, 0.48, 0.52, m["bamboo"]))
        parts.append(self.box(f"{name}_back", -0.25, 0.25, -0.17, -0.12, 0.52, 0.98, m["bamboo"]))
        w = join(parts, name)
        w.location = (x, y, floor)
        w.rotation_euler = (math.radians(80) if tipped else 0, 0, math.radians(rot))
        return w

    def bathtub(self, name, x, y, floor, rot=0):
        m = self.m
        prof = [(0, 0.1), (0.28, 0.1), (0.36, 0.2), (0.38, 0.6), (0.4, 0.62), (0.36, 0.62), (0.34, 0.22), (0.26, 0.14), (0, 0.14)]
        t = self.lathe(f"{name}", prof, 0, 0, 0, m["enamel"], 24)
        t.scale = (1.0, 2.1, 1.0)
        t.location = (x, y, floor)
        t.rotation_euler.z = math.radians(rot)
        for sx in (-1, 1):
            for sy in (-1, 1):
                self.lathe(f"{name}_foot", [(0, 0), (0.045, 0), (0.03, 0.06), (0.05, 0.11), (0, 0.11)], x + sx * 0.28,
                           y + sy * 0.62, floor, m["metal"], 8)
        self.solid(name, x - 0.42, x + 0.42, y - 0.85, y + 0.85, floor, floor + 0.62)

    def crib(self, name, x, y, floor, rot=0):
        """A teak baby cot: slatted sides on turned posts, a thin mattress."""
        m = self.m
        parts = []
        w, l, h = 0.6, 1.0, 0.9
        for sx in (-1, 1):
            for sy in (-1, 1):
                parts.append(self.box(f"{name}_post", sx * w / 2 - 0.025, sx * w / 2 + 0.025, sy * l / 2 - 0.025, sy * l / 2 + 0.025,
                                      0, h, m["wood"]))
        for z in (0.32, 0.85):
            for sx in (-1, 1):
                parts.append(self.box(f"{name}_rail", sx * w / 2 - 0.015, sx * w / 2 + 0.015, -l / 2, l / 2, z, z + 0.04, m["wood"]))
            for sy in (-1, 1):
                parts.append(self.box(f"{name}_rail", -w / 2, w / 2, sy * l / 2 - 0.015, sy * l / 2 + 0.015, z, z + 0.04, m["wood"]))
        for k in range(9):
            a = -l / 2 + (k + 1) * l / 10
            for sx in (-1, 1):
                if self.rng.random() < 0.1:
                    continue
                parts.append(self.box(f"{name}_slat", sx * w / 2 - 0.008, sx * w / 2 + 0.008, a - 0.012, a + 0.012, 0.32, 0.85, m["wood"]))
        parts.append(self.box(f"{name}_mattress", -w / 2 + 0.02, w / 2 - 0.02, -l / 2 + 0.02, l / 2 - 0.02, 0.32, 0.38, m["cotton"]))
        c = join(parts, name)
        c.location = (x, y, floor)
        c.rotation_euler.z = math.radians(rot)
        self.solid(name, x - 0.35, x + 0.35, y - 0.55, y + 0.55, floor, floor + 0.9)

    def operating_table(self, x, y, floor):
        m = self.m
        parts = [self.box("op_table_top", -0.3, 0.3, -0.95, 0.95, 0.85, 0.9, m["enamel"]),
                 self.box("op_table_pad", -0.28, 0.28, -0.9, 0.9, 0.9, 0.95, m["edge"]),
                 self.box("op_table_head", -0.25, 0.25, 0.95, 1.3, 0.8, 0.85, m["enamel"])]
        parts.append(self.lathe("op_table_column", [(0.22, 0), (0.22, 0.05), (0.08, 0.12), (0.07, 0.8), (0.12, 0.85)], 0, 0, 0,
                                m["metal"], 16))
        t = join(parts, "operating_table")
        t.location = (x, y, floor)
        self.solid("operating_table", x - 0.3, x + 0.3, y - 0.95, y + 1.3, floor, floor + 0.95)
        lamp = self.prop("hanging_industrial_lamp", x, y, P.CEIL_G - 0.05, scale=1.0, name="clinic_operating_lamp", rests=False)
        return t, lamp

    def boiler(self, name, x, y, floor, r=0.35, h=1.1):
        m = self.m
        self.lathe(name, [(0, 0), (r, 0), (r, h), (r * .9, h + .08), (0.1, h + .12), (0, h + .12)], x, y, floor + 0.35,
                   m["rusty"], 20)
        self.box(f"{name}_firebox", x - r * .9, x + r * .9, y - r * .9, y + r * .9, floor, floor + 0.35, m["brick"])
        self.tube(f"{name}_flue", [(x, y, floor + h + 0.45), (x, y, floor + h + 1.5)], 0.06, m["rusty"])
        self.solid(name, x - r, x + r, y - r, y + r, floor, floor + h + 0.45)

    def wrapped_body(self, name, x, y, z, rot=0, length=1.6):
        """A body bound in white cloth for burial, the bindings tight at ankles, knees,
        waist, chest and neck, stained where it lay."""
        m = self.m
        prof = [(0, 0), (0.07, 0.02), (0.09, 0.1), (0.075, 0.2), (0.1, 0.4), (0.12, 0.62), (0.15, 0.85), (0.17, 1.05),
                (0.16, 1.25), (0.08, 1.32), (0.1, 1.42), (0.11, 1.52), (0.07, 1.6), (0, 1.62)]
        prof = [(r, h * length / 1.62) for r, h in prof]
        b = self.lathe(name, prof, 0, 0, 0, m["cotton"], 16)
        b.scale = (1.0, 0.62, 1.0)
        b.rotation_euler = (0, math.pi / 2, math.radians(rot))
        b.location = (x, y, z + 0.11)
        for hh in (0.1, 0.45, 0.85, 1.12, 1.33):
            ring = [(x + (hh * length / 1.62 - length / 2) * math.cos(math.radians(rot)) - 0.0,
                     y + (hh * length / 1.62 - length / 2) * math.sin(math.radians(rot)), z + 0.11 + 0.1 * math.sin(a))
                    for a in np.linspace(0, math.tau, 13)]
        return b

    def hanging_lamp(self, x, y, z_ceiling, drop=0.6, name="clinic_hanging_lamp"):
        self.tube(f"{name}_chain", [(x, y, z_ceiling), (x, y, z_ceiling - drop)], 0.006, self.m["chain"], 4)
        return self.prop("vintage_oil_lamp", x, y, z_ceiling - drop - 0.32, scale=1.0, name=name, rests=False)

    def wall_lamp(self, x, y, z, normal, name="clinic_wall_lamp"):
        nx, ny = normal
        self.tube(f"{name}_bracket", [(x, y, z), (x + nx * 0.22, y + ny * 0.22, z + 0.12), (x + nx * 0.25, y + ny * 0.25, z + 0.05)],
                  0.01, self.m["iron"], 6)
        return self.prop("vintage_oil_lamp", x + nx * 0.25, y + ny * 0.25, z - 0.3, scale=0.9, name=name, rests=False)

    def floating(self, x0, x1, y0, y1, count, kinds=("paper", "paper", "plank", "sheet", "leaf"), water=None):
        """The flood's flotsam over a room, at the water's surface (`water`: the lake's
        level outside the sealed clinic, else the clinic's own flood)."""
        m, rng = self.m, self.rng
        WATER = water if water is not None else globals()["WATER"]
        for k in range(count):
            x, y = rng.uniform(x0 + .3, x1 - .3), rng.uniform(y0 + .3, y1 - .3)
            kind = rng.choice(kinds)
            rot = rng.uniform(0, 180)
            if kind == "paper":
                o = self.cbox("flood_float_record", x, y, WATER, rng.uniform(.17, .22), rng.uniform(.24, .3), 0.003, m["paper"], rot)
            elif kind == "plank":
                o = self.cbox("flood_float_plank", x, y, WATER - 0.03, rng.uniform(.9, 2.2), rng.uniform(.12, .2), 0.03, m["floor"], rot)
            elif kind == "sheet":
                verts, faces = [], []
                n = 8
                for j in range(n + 1):
                    for i in range(n + 1):
                        verts.append(((i / n - .5) * 1.4, (j / n - .5) * 1.0, 0.01 * math.sin(i * 1.7 + j)))
                for j in range(n):
                    for i in range(n):
                        a = j * (n + 1) + i
                        faces.append((a, a + 1, a + n + 2, a + n + 1))
                o = mesh_object("flood_float_sheet", self.coll, verts, faces, m["cotton"])
                o.location = (x, y, WATER + 0.002)
                o.rotation_euler.z = math.radians(rot)
                o.parent = self.craft.root
            else:
                o = self.cbox("flood_float_leaf", x, y, WATER, 0.08, 0.14, 0.002, m["mould"], rot)

    def ceiling_hole_debris(self, x0, x1, y0, y1, z):
        """Boards hanging down from a ceiling hole, lath and a sagging wire."""
        m, rng = self.m, self.rng
        for k in range(5):
            x = rng.uniform(x0, x1)
            b = self.cbox("fallen_ceiling_board", x, y0 + 0.05, z - 0.02, 0.1, rng.uniform(0.8, 1.6), 0.015, m["ceiling"])
            b.rotation_euler.x = math.radians(rng.uniform(35, 75))
        self.tube("sagging_wire", [(x0 - .5, (y0 + y1) / 2, z - .02), ((x0 + x1) / 2, (y0 + y1) / 2 + .2, z - .9), (x1 + .6, y1, z - .03)],
                  0.006, m["dark"], 5)

    def cobwebs(self, room, floor, top):
        x0, x1, y0, y1 = room
        rng = self.rng
        sheet, thread = self.webs
        for k, (cxx, cyy, ax, ay) in enumerate(((x0, y0, 1, 1), (x1, y0, -1, 1), (x0, y1, 1, -1), (x1, y1, -1, -1))):
            if rng.random() < 0.55:
                w = corner_cobweb(f"clinic_web", self.coll, (cxx + ax * 0.02, cyy + ay * 0.02, top - 0.02), (ax, 0, 0), (0, ay, 0),
                                  rng.uniform(0.25, 0.55), sheet, thread, seed=int(rng.integers(0, 9999)))
                for o in (w if isinstance(w, (list, tuple)) else [w]):
                    if o is not None:
                        o.parent = self.craft.root

    def papers(self, x, y, z, n=8, spread=0.25):
        m, rng = self.m, self.rng
        for k in range(n):
            self.cbox("clinic_loose_paper", x + rng.uniform(-spread, spread), y + rng.uniform(-spread, spread), z + k * 0.0015,
                      rng.uniform(.18, .22), rng.uniform(.25, .3), 0.0012, m["paper"], rng.uniform(0, 180))

    def books(self, x0, x1, y, z, along_x=True):
        """A row of ledgers standing spine-out from x0 to x1 (one textured block, the
        spines painted in materials.ledger_spines), a few pulled out and fallen."""
        m, rng = self.m, self.rng
        h, depth = 0.3, 0.2
        if along_x:
            row = box("clinic_ledger_row", self.coll, x0, x1, y - depth / 2, y + depth / 2, z, z + h, m["ledgers"])
        else:
            row = box("clinic_ledger_row", self.coll, y - depth / 2, y + depth / 2, x0, x1, z, z + h, m["ledgers"])
        row.parent = self.craft.root
        me = row.data
        uv = me.uv_layers[0]
        off = rng.uniform(0, 1)
        for poly in me.polygons:
            for li in poly.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co + row.location
                a = co.x if along_x else co.y
                uv.data[li].uv = (a / 2.0 + off, (co.z - z) / h * 0.25)
        for k in range(int(rng.integers(0, 3))):
            fx = rng.uniform(x0, x1)
            b = self.cbox("clinic_fallen_ledger", fx if along_x else y + rng.uniform(-.3, .3),
                          y + rng.uniform(-.3, .3) if along_x else fx, z - rng.uniform(0, 0.4) if rng.random() < .3 else z,
                          0.04, 0.2, 0.28, m["ledgers"], rng.uniform(0, 180))
            b.rotation_euler.x = math.radians(90 if rng.random() < .6 else rng.uniform(0, 20))
        return row

    def _old_books(self, x0, x1, y, z, along_x=True):
        m, rng = self.m, self.rng
        a = x0
        while a < x1 - 0.03:
            t = rng.uniform(0.025, 0.06)
            h = rng.uniform(0.18, 0.3)
            d = rng.uniform(0.15, 0.22)
            mat = [m["dark"], m["edge"], m["blue"], m["wood"]][int(rng.integers(0, 4))]
            lean = math.radians(rng.uniform(-4, 4) if rng.random() < .8 else rng.uniform(15, 40))
            if along_x:
                b = self.cbox("clinic_book", a + t / 2, y, z, t, d, h, mat)
                b.rotation_euler.y = lean
            else:
                b = self.cbox("clinic_book", y, a + t / 2, z, d, t, h, mat)
                b.rotation_euler.x = lean
            a += t + 0.004


# ---------------------------------------------------------------- the rooms


def dress(coll, clinic_m):
    d = Dresser(coll, clinic_m)
    m, rng = d.m, d.rng
    rooms_g = {r[0]: r[2:] for r in P.CLINIC_GROUND}
    rooms_u = {r[0]: r[2:] for r in P.CLINIC_UPPER}

    # ---- Reception and waiting: a high counter, pigeonholes, benches, the register.
    d.table("reception_counter", -2.6, -8.3, G, 3.0, 0.6, h=1.32, mat=m["dark"])
    d.shelves("reception_pigeonholes", -4.4, -0.9, -9.8, G + 0.8, depth=0.3, h=1.6, rows=6, face=1, bottles=False)
    d.papers(-3.0, -8.3, G + 1.33, 14, 0.5)
    d.document_support(d.table("register_desk", 3.0, -8.2, G, 1.2, 0.7, h=1.5), "interact_note_admission")
    d.document_support(d.box("calendar_shelf", 4.52, 4.93, -7.9, -7.3, 1.17, 1.198, m["dark"]), "interact_calendar_key")
    d.books(2.5, 3.5, -8.45, G + 1.5)
    for k, y in enumerate((-6.2, -4.6)):
        d.bench(f"waiting_bench{k}", 0.6, 4.6, y, G)
    d.bench("waiting_bench_w", -4.8, -1.8, -3.6, G, back=False)
    d.box("clock_shelf", -5.0, -4.2, -9.92, -9.62, G + 2.42, G + 2.45, m["dark"])
    d.prop("mantel_clock_01", -4.6, -9.78, G + 2.45, scale=1.0)
    d.prop("wicker_basket_01", 4.4, -9.5, G, scale=0.9)
    d.hanging_lamp(0.0, -6.5, P.CEIL_G)
    d.prop("folding_wooden_stool", -1.2, -5.0, G, rot=70, scale=0.65, rests=False).rotation_euler.x = math.radians(90)
    d.floating(-5, 5, -10, -3, 26)

    # ---- Dispensary: walls of bottles, the poison cupboard, the compounding table.
    d.shelves("dispensary_shelf_w", -10.5, -9.0 + 2.6, -9.82, G + 0.3, face=1)
    d.shelves("dispensary_shelf_n", -11.8, -11.85 + 0.32, -9.5, G + 0.3, along_x=False, face=1)
    d.prop("vintage_cabinet_01", -6.0, -4.0, G, rot=180, scale=1.0, name="clinic_poison_cupboard")
    d.table("compounding_table", -8.5, -6.0, G, 1.8, 0.8)
    for k in range(5):
        d.prop("ceramic_pot", -9.2 + k * 0.33, -6.0, G + 0.78, scale=0.22)
    d.prop("brass_pot_01", -7.8, -6.1, G + 0.78, scale=0.5)
    d.cobwebs(rooms_g["dispensary"], G, P.CEIL_G)
    d.floating(*rooms_g["dispensary"], 12)

    # ---- Consulting room (boarded shut): the doctor's desk, couch, screen, scales.
    d.table("consult_desk", 9.5, -8.6, G, 1.6, 0.8)
    d.prop("chinese_armchair", 9.5, -7.7, G, rot=180, scale=1.0)
    d.books(8.8, 9.6, -8.85, G + 0.78)
    d.prop("chinese_screen_panels", 6.2, -4.2, G, rot=20, scale=1.0)
    d.ward_bed(10.8, -5.2, bedded=True)
    d.prop("vintage_wooden_drawer_01", 11.6, -9.6, G, rot=0, scale=1.0)
    d.cobwebs(rooms_g["consulting"], G, P.CEIL_G)
    d.floating(*rooms_g["consulting"], 10)

    # ---- Nurses' station and linen store (the hiding cupboard).
    d.table("station_desk", 0.0, 1.0, G, 2.6, 0.6, h=1.0)
    d.prop("painted_wooden_shelves", -1.5, 3.6, G, rot=180, scale=1.0)
    d.papers(0.3, 1.0, G + 1.01, 10, 0.6)
    d.prop("painted_wooden_cabinet", -1.0, 8.6, G, rot=180, scale=1.0, name="hide_linen_wardrobe")
    d.shelves("linen_shelves", -1.95, -1.6, 4.3, G, depth=0.35, along_x=False, face=1, bottles=False)
    for k in range(10):
        d.cbox("linen_stack", -1.75, 4.6 + k * 0.4, G + 0.6 + (k % 4) * 0.45, 0.3, 0.35, rng.uniform(0.08, 0.2), m["cotton"])

    # ---- Corridors: a wheelchair, a stretcher trolley, benches, wall lamps, sheets.
    d.wheelchair("corridor_wheelchair", -3.6, 5.2, G, 30)
    d.wheelchair("corridor_wheelchair_tipped", 3.4, 10.6, G, 120, tipped=True)
    d.table("stretcher_trolley", 3.5, 2.0, G, 0.6, 1.9, h=0.8, mat=m["enamel"])
    d.wall_lamp(-4.93, 3.0, G + 2.3, (1, 0))
    d.wall_lamp(4.93, 7.0, G + 2.3, (-1, 0))
    d.floating(-5, -2, 0, 9, 10, ("sheet", "paper", "plank"))
    d.floating(2, 5, 0, 9, 10, ("sheet", "paper"))
    d.floating(-5, 5, 9, 12, 10)
    d.ceiling_hole_debris(-1.0, 1.2, 9.6, 11.2, P.CEIL_G)

    # ---- Women's ward: two rows of iron beds, torn curtains, one bed overturned at the breach.
    for k, y in enumerate((0.4, 7.4)):
        d.ward_bed(-10.6, y, curtain=k == 0, net=False)
    for k, y in enumerate((1.2, 3.6, 7.6)):
        d.ward_bed(-6.6, y, curtain=k == 1)
    tipped = d.craft.prop("old_bed_frame", -9.6, G, -3.6, 1.1, name="clinic_ward_bed_overturned")
    tipped.rotation_euler = (math.radians(70), 0, math.radians(15))
    d.ceiling_hole_debris(-10.5, -8.2, 1.5, 4.0, P.CEIL_G)
    d.wall_lamp(-11.9, 6.0, G + 2.3, (1, 0))
    d.cobwebs(rooms_g["ward_women"], G, P.CEIL_G)
    d.floating(*rooms_g["ward_women"], 30)

    # ---- Men's ward: beds, a lamp refuge on a raised platform, the east steps.
    for k, y in enumerate((-1.6, 5.0, 7.6)):
        d.ward_bed(10.6, y, curtain=k == 1)
    for k, y in enumerate((0.6, 3.4)):
        d.ward_bed(6.6, y, curtain=k == 0)
    d.box("lamp_platform", 7.9, 9.3, 6.9, 8.1, G, 0.44, m["deck"])
    d.solid("lamp_platform", 7.9, 9.3, 6.9, 8.1, G, 0.44)
    d.prop("vintage_oil_lamp", 8.6, 7.4, 0.44, scale=1.0, name="clinic_ward_refuge_lamp")
    d.cobwebs(rooms_g["ward_men"], G, P.CEIL_G)
    d.floating(*rooms_g["ward_men"], 26)

    # ---- Bathing room: two iron baths, water jars, buckets, a latrine screen.
    d.bathtub("bath0", -10.6, 11.8, G)
    d.bathtub("bath1", -8.4, 11.8, G)
    for k in range(3):
        d.prop("wooden_bucket_01", -6.0 - k * 0.5, 15.4, G, scale=0.8)
    d.scan("jar_handles", -11.5, 15.3, G, scale=1.0)
    d.cobwebs(rooms_g["bathing"], G, P.CEIL_G)
    d.floating(*rooms_g["bathing"], 14)

    # ---- Operating and sterilising rooms.
    d.operating_table(8.5, 10.8, G)
    d.prop("vintage_cabinet_01", 11.5, 9.6, G, rot=-90, scale=1.0, name="clinic_instrument_cabinet")
    d.table("instrument_trolley", 6.6, 11.6, G, 0.7, 0.5, h=0.85, mat=m["enamel"])
    for k in range(4):
        d.craft.prop("pot_enamel_01", 6.4 + k * 0.15, G + 0.85, -11.6, 0.3, name="clinic_instrument_tray")
    d.boiler("sterilizer_boiler", 10.6, 14.6, G, r=0.4, h=1.0)
    d.shelves("sterile_shelves", 5.6, 8.2, 15.82, G + 0.3, face=-1)
    d.floating(*rooms_g["operating"], 8)
    d.floating(*rooms_g["sterile"], 8)

    # ---- Back hall: stores for the pump and the stoves.
    for k, (x, y) in enumerate(((-4.4, 13.0), (-4.4, 13.8), (-3.6, 12.8))):
        d.prop("oil_tin", x, y, G, scale=1.0)
    d.document_support(d.table("back_hall_table", -1.0, 13.2, G, 1.0, 0.6, h=1.45), "interact_note_return")
    d.prop("wooden_crate_01", 0.5, 15.3, G, scale=1.0)
    d.prop("wooden_crate_01", 1.2, 15.4, G, rot=20, scale=0.9)
    d.prop("wooden_ladder_02", -0.6, 15.7, G, rot=0, scale=1.0)
    d.floating(-5, 2, 12, 16, 10)

    # ---- Upper floor: the nurses' dormitory.
    for k, y in enumerate((-8.6, -5.6, -2.6)):
        d.ward_bed(-10.8, y, floor=U, net=True)
    d.prop("painted_wooden_cabinet", -4.0, -9.6, U, rot=0, scale=1.0, name="hide_dormitory_wardrobe")
    d.prop("vintage_suitcase", -6.2, -9.6, U, scale=0.8)
    d.prop("vintage_suitcase", -6.0, -9.4, U + 0.2, rot=30, scale=0.7, rests=False)
    d.prop("wooden_stool_01", -8.0, -4.0, U, rot=10, scale=1.0)
    d.cobwebs(rooms_u["dormitory"], U, U + P.WALL_UP)

    # ---- Dr Sok's quarters: cot, desk, books, the calendar, the stove (kept).
    d.ward_bed(-10.8, 9.6, floor=U, net=True)
    d.document_support(d.table("sok_desk", -4.5, 10.8, U, 1.6, 0.8), "interact_note_calendar")
    d.prop("chinese_armchair", -4.5, 9.9, U, rot=180, scale=1.0)
    d.books(-5.2, -3.9, 11.05, U + 0.78)
    d.papers(-4.6, 10.7, U + 0.785, 10, 0.4)
    d.prop("wooden_bookshelf_worn", -11.7, 4.0, U, rot=-90, scale=1.0)
    d.prop("hanging_picture_frame_02", -3.12, 5.0, U + 1.6, rot=90, scale=1.0, rests=False)
    d.prop("vintage_suitcase", -11.4, 11.4, U, scale=0.8)
    d.cobwebs(rooms_u["quarters"], U, U + P.WALL_UP)

    # ---- Records room: rows of shelving, ledgers, a fallen shelf, papers everywhere.
    for k, y in enumerate((5.0, 7.0, 9.0, 11.0)):
        d.shelves(f"records_rack{k}", 3.6, 11.2 if k % 2 else 5.2, y, U, depth=0.35, h=2.3, rows=6, face=1, bottles=False)
        for row in range(1, 6):
            d.books(3.7, 11.1 if k % 2 else 5.1, y + 0.17, U + 0.12 + row * 0.43)
    d.papers(8.0, 6.0, U + 0.01, 40, 2.0)
    d.cobwebs(rooms_u["records"], U, U + P.WALL_UP)

    # ---- Shrine room: a seated Buddha on an altar, incense, mats.
    d.table("shrine_altar", 11.2, 0.5, U, 0.8, 1.8, h=0.9, mat=m["dark"])
    shrine = d.scan("buddha_seated", 11.2, 0.5, U + 0.9, rot=-90, height=0.8)
    for k in range(3):
        d.lathe(f"shrine_candle{k}", [(0, 0), (0.02, 0), (0.02, 0.18), (0.004, 0.2), (0, 0.2)], 10.85, -0.1 + k * 0.08,
                U + 0.9, m["ivory"], 8)
    d.prop("brass_pot_02", 10.9, 1.2, U + 0.9, scale=0.6)
    d.scan("straw_mat", 9.4, 0.5, U + 0.005, rot=90, scale=1.0)
    d.cobwebs(rooms_u["shrine"], U, U + P.WALL_UP)

    # ---- Matron's office.
    d.table("matron_desk", 7.5, -8.8, U, 1.6, 0.8)
    d.prop("chinese_armchair", 7.5, -7.9, U, rot=180, scale=1.0)
    d.prop("vintage_cabinet_01", 11.6, -6.0, U, rot=-90, scale=1.0)
    d.prop("mantel_clock_01", 7.0, -8.8, U + 0.78, scale=1.0)
    d.papers(7.8, -8.7, U + 0.785, 6, 0.3)

    # ---- Maternity annex: the delivery room where Kanha died, the nursery, the midwife.
    d.ward_bed(-20.4, 1.6, bedded=True, net=True)
    d.document_support(d.table("delivery_side_table", -21.0, 2.6, G, 0.7, 0.5, h=1.1), "interact_note_mother")
    for k in range(3):
        d.craft.prop("pot_enamel_01", -24.5 + k * 0.6, G + 0.035, -2.2, 0.55, name="clinic_delivery_basin")
    d.prop("wooden_bucket_02", -16.0, 3.0, G, scale=0.9)
    d.hanging_lamp(-20.4, 0.0, G + 3.4)
    for k, (x, y) in enumerate(((-25.2, -7.0), (-24.0, -7.0), (-22.8, -7.0), (-25.2, -3.2))):
        d.crib(f"nursery_cot{k}", x, y, G, rot=float(rng.uniform(-6, 6)))
    d.prop("wicker_basket_02", -21.2, -6.8, G, scale=0.9)
    d.ward_bed(-16.0, -5.0, bedded=True)
    d.prop("vintage_wooden_drawer_01", -19.8, -7.6, G, scale=1.0)
    d.floating(-26, -15, -8, 4, 30, water=P.LAKE + 0.01)
    d.cobwebs((-26, -15, -2, 4), G, G + 3.4)

    # ---- Kitchen and laundry.
    d.scan("clay_stove", 15.0, -3.4, 0.05, scale=1.0)
    d.scan("clay_stove", 15.8, -3.4, 0.05, scale=1.0)
    d.scan("cooking_pot", 15.0, -3.4, 0.4, scale=1.0)
    d.scan("kettle", 15.8, -3.4, 0.4, scale=1.0)
    d.scan("water_jar", 20.4, -3.4, 0.05, scale=1.0)
    d.scan("jar_plain", 20.4, -2.6, 0.05, scale=0.9)
    d.scan("rice_sack", 19.8, 0.8, 0.05, scale=1.0)
    d.scan("winnowing_tray", 18.0, -3.8, 0.9, rot=80, scale=1.0)
    d.table("kitchen_table", 17.6, -1.4, 0.05, 1.6, 0.8)
    d.boiler("laundry_copper", 15.2, 5.2, 0.05, r=0.45, h=0.8)
    for k in range(3):
        y = 2.4 + k * 1.1
        d.tube("laundry_line", [(15.0, y, 2.2), (20.6, y, 2.2)], 0.004, m["rope"], 4)
        verts = [(15.6 + i * 0.4, y + 0.005 * math.sin(i), 2.2 - j * 0.35) for j in range(5) for i in range(12)]
        faces = [(j * 12 + i, j * 12 + i + 1, (j + 1) * 12 + i + 1, (j + 1) * 12 + i) for j in range(4) for i in range(11)]
        s = mesh_object("laundry_sheet", coll, verts, faces, m["curtain"])
        s.parent = d.craft.root

    # ---- Isolation pavilion: four beds and a table for the fuse.
    for k, (x, y) in enumerate(((17.2, 14.0), (17.2, 17.0), (24.8, 14.0), (24.8, 19.6))):
        d.ward_bed(x, y, floor=-0.3, curtain=k == 1)
    d.table("isolation_table", 19.5, 15.5, -0.3, 0.8, 0.6, h=0.88)
    d.prop("wooden_bucket_01", 21.0, 21.2, -0.3, scale=0.8)
    d.cobwebs((16, 26, 12, 22), -0.3, 2.7)

    # ---- Dead house: a washing slab, wrapped bodies on shelves, coffins.
    d.table("washing_slab", -19.5, -14.0, 0.3, 0.8, 2.0, h=0.8, mat=m["concrete"])
    d.wrapped_body("dead_house_body0", -19.5, -14.0, 1.1, rot=90)
    for k, y in enumerate((-16.4, -12.0)):
        d.box(f"body_shelf{k}", -22.8, -20.4, y - 0.4, y + 0.4, 0.95, 1.0, m["floor"])
        d.solid(f"body_shelf{k}", -22.8, -20.4, y - 0.4, y + 0.4, 0.3, 1.0)
        d.wrapped_body(f"dead_house_body{k + 1}", -21.6, y, 1.0, rot=0)
    d.cbox("coffin0", -17.2, -16.2, 0.3, 0.6, 1.9, 0.5, m["trim"], rot=90)
    d.hanging_lamp(-19.5, -14.0, 0.3 + 2.7, drop=0.4)
    # The crowbar left on the coffin lid (it opens the boarded and padlocked doors).
    cxb, cyb, czb = P.CROWBAR
    bar = bpy.data.objects.new("interact_crowbar", None)
    coll.objects.link(bar)
    bar.location = (cxb, cyb, czb)
    bar.rotation_euler.z = math.radians(-20)
    bar["ep3_support_height"] = czb
    bar.parent = d.craft.root
    shaft = [(-0.36, 0, 0.012), (0.3, 0, 0.012), (0.36, 0, 0.03), (0.39, 0, 0.06), (0.37, 0, 0.1), (0.33, 0, 0.11)]
    tool = tube("crowbar_shaft", coll, shaft, 0.011, m["rusty"], sides=8)
    claw = box("crowbar_claw", coll, -0.43, -0.35, -0.012, 0.012, 0.004, 0.016, m["rusty"])
    claw.rotation_euler.y = math.radians(-8)
    for o in (tool, claw):
        o.parent = bar
        o.matrix_parent_inverse.identity()

    # ---- Pump house: a horizontal oil engine driving the drainage pump by belt, the pipes
    # down to the sump and out through the west wall, a hoist, a bench, shelves of tins.
    d.box("engine_plinth", -7.2, -2.4, 18.1, 20.3, D, D + 0.25, m["concrete"])
    d.solid("engine_plinth", -7.2, -2.4, 18.1, 20.3, D, D + 1.6)
    E = D + 0.25
    eng = cylinder("engine_cylinder", coll, 0, 0, -0.8, 0.8, 0.34, m["iron"], verts=24)
    eng.rotation_euler.y = math.pi / 2
    eng.location = (-4.6, 19.2, E + 0.62)
    eng.parent = d.craft.root
    d.box("engine_crankcase", -6.0, -5.2, 18.75, 19.65, E, E + 0.9, m["iron"])
    d.box("engine_cradle", -5.6, -3.6, 18.85, 19.55, E, E + 0.3, m["iron"])
    rim = [(-6.75, 19.2 + 0.78 * math.cos(a), E + 0.95 + 0.78 * math.sin(a)) for a in np.linspace(0, math.tau, 41)]
    d.tube("engine_flywheel_rim", rim, 0.05, m["iron"], 8)
    for a in np.linspace(0, math.pi, 4)[:-1]:
        d.tube("engine_flywheel_spoke", [(-6.75, 19.2 - 0.75 * math.cos(a), E + 0.95 - 0.75 * math.sin(a)),
                                         (-6.75, 19.2 + 0.75 * math.cos(a), E + 0.95 + 0.75 * math.sin(a))], 0.03, m["iron"], 6)
    hub = cylinder("engine_flywheel_hub", coll, 0, 0, -0.12, 0.12, 0.1, m["iron"], verts=16)
    hub.rotation_euler.y = math.pi / 2
    hub.location = (-6.75, 19.2, E + 0.95)
    hub.parent = d.craft.root
    vol = cylinder("pump_volute", coll, 0, 0, -0.2, 0.2, 0.42, m["rusty"], verts=24)
    vol.rotation_euler.x = math.pi / 2
    vol.location = (-2.9, 19.2, E + 0.5)
    vol.parent = d.craft.root
    belt = [(-6.62, 19.2 + 0.8 * math.cos(a), E + 0.95 + 0.8 * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, 9)]
    belt += [(-3.0, 19.2 + 0.25 * math.cos(a), E + 0.5 + 0.25 * math.sin(a)) for a in np.linspace(math.pi / 2, 3 * math.pi / 2, 9)]
    d.tube("engine_belt", belt + [belt[0]], 0.012, m["dark"], 4)
    for (name, pts, r) in (
        ("pump_suction_pipe", [(-2.9, 19.2, E + 0.1), (-1.0, 19.2, E + 0.1), (-1.0, 19.2, P.CELLAR + 0.3)], 0.11),
        ("pump_discharge_pipe", [(-2.9, 19.2, E + 0.95), (-2.9, 19.2, D + 2.7), (-7.7, 19.2, D + 2.7), (-8.4, 19.2, D + 2.7)], 0.1),
        ("cellar_feed_pipe", [(7.6, 17.0, D + 2.9), (7.6, 27.4, D + 2.9), (2.0, 27.4, D + 2.9)], 0.05),
    ):
        d.tube(name, pts, r, m["rusty"], 12)
        for a0, b0 in zip(pts, pts[1:]):
            for t in np.arange(0.75, math.dist(a0, b0), 1.5):
                q = np.array(a0) + (np.array(b0) - np.array(a0)) * (t / math.dist(a0, b0))
                dirn = (np.array(b0) - np.array(a0)) / math.dist(a0, b0)
                d.tube(f"{name}_flange", [tuple(q - dirn * .02), tuple(q + dirn * .02)], r + 0.04, m["iron"], 12)
    for (x, y, z) in ((-1.0, 19.2, D + 0.6), (-2.9, 19.2, D + 2.0)):
        ring = [(x + 0.16 * math.cos(a), y - 0.16, z + 0.16 * math.sin(a)) for a in np.linspace(0, math.tau, 25)]
        d.tube("valve_wheel", ring, 0.014, m["rusty"], 6)
        d.tube("valve_stem", [(x, y - 0.16, z), (x, y - 0.02, z)], 0.02, m["iron"], 6)
    gauge = cylinder("pressure_gauge", coll, 0, 0, -0.03, 0.03, 0.08, m["brass"] if "brass" in m else m["iron"], verts=16)
    gauge.rotation_euler.x = math.pi / 2
    gauge.location = (-2.75, 19.08, D + 1.6)
    gauge.parent = d.craft.root
    d.box("gauge_face", -2.81, -2.69, 19.04, 19.05, D + 1.54, D + 1.66, m["ivory"])
    # Hoist: a beam across the room, a chain block and hook over the engine.
    d.box("hoist_beam", -7.8, -2.0, 19.1, 19.3, D + 3.05, D + 3.25, m["trim"])
    d.tube("hoist_chain", [(-4.6, 19.2, D + 3.05), (-4.6, 19.2, D + 1.9)], 0.012, m["chain"], 5)
    d.box("hoist_block", -4.72, -4.48, 19.08, 19.32, D + 2.5, D + 2.8, m["rusty"])
    d.tube("hoist_hook", [(-4.6, 19.2, D + 1.9), (-4.6, 19.2, D + 1.75), (-4.5, 19.2, D + 1.7), (-4.45, 19.2, D + 1.78)],
           0.015, m["iron"], 6)
    # The sump grating where the suction pipe goes down.
    d.box("sump_frame", -1.6, -0.4, 18.6, 19.8, D - 0.02, D + 0.02, m["iron"])
    for k in range(8):
        y = 18.7 + k * 0.14
        d.tube("sump_bar", [(-1.55, y, D + 0.03), (-0.45, y, D + 0.03)], 0.012, m["iron"], 5)
    # Bench, vice and tools on the north wall; shelves of tins on the east wall.
    d.table("pump_bench", 1.8, 27.3, D, 3.0, 0.7, h=0.86, mat=m["trim"])
    d.box("bench_vice", 0.6, 0.85, 27.1, 27.35, D + 0.86, D + 1.04, m["iron"])
    d.prop("hatchet", 2.0, 27.3, D + 0.86, rot=30, scale=1.0, rests=False)
    d.prop("oil_tin", 2.8, 27.4, D + 0.86, scale=0.8)
    d.prop("oil_tin", 3.1, 27.2, D + 0.86, scale=0.8)
    d.prop("rusted_spade_01", 3.6, 27.6, D, scale=1.0, rests=False)
    d.shelves("pump_shelves", 7.82, 7.5, 21.0, D + 0.3, depth=0.32, h=2.0, rows=4, along_x=False, face=-1)
    for k in range(4):
        d.prop("oil_tin", 7.3, 21.4 + k * 0.4, D, scale=1.0)

    def drum(name, x, y, z, rot=0.0, lying=False):
        body = cylinder(name, coll, 0, 0, 0, 0.88, 0.29, m["rusty"], verts=20)
        ribs = [d.tube(f"{name}_rib", [(0.3 * math.cos(a), 0.3 * math.sin(a), h) for a in np.linspace(0, math.tau, 21)], 0.012,
                       m["rusty"], 5) for h in (0.29, 0.59)]
        rim = d.tube(f"{name}_rim", [(0.29 * math.cos(a), 0.29 * math.sin(a), 0.88) for a in np.linspace(0, math.tau, 21)],
                     0.014, m["iron"], 5)
        for o in ribs + [rim]:
            o.parent = body
        body.parent = d.craft.root
        body.location = (x, y, z + (0.29 if lying else 0))
        body.rotation_euler = ((math.pi / 2) if lying else 0, 0, math.radians(rot))
        return body

    # ---- The vault: the stand by the safe for Sok's letter, the table for the debt slab, an
    # iron safe on the old safe's footprint (the game seats its brass dials on the plate).
    d.document_support(d.table("vault_letter_stand", -1.45, 26.0, P.CELLAR, 0.5, 0.6, h=1.05), "interact_note_letter")
    d.table("vault_ritual_table", -2.2, 24.0, P.CELLAR, 1.4, 0.8, h=0.97)
    C = P.CELLAR
    d.box("safe_plinth", -0.95, 0.95, 25.43, 26.57, C, C + 0.12, m["iron"])
    d.box("safe_body", -0.9, 0.9, 25.47, 26.53, C + 0.12, C + 1.6, m["safe_paint"])
    for (x0, x1, z0, z1) in ((-0.9, -0.78, C + 0.12, C + 1.6), (0.78, 0.9, C + 0.12, C + 1.6),
                             (-0.9, 0.9, C + 1.48, C + 1.6), (-0.9, 0.9, C + 0.12, C + 0.24)):
        d.box("safe_frame", x0, x1, 25.43, 25.47, z0, z1, m["safe_paint"])
    d.box("safe_door_panel", -0.74, 0.74, 25.45, 25.47, C + 0.28, C + 1.44, m["safe_paint"])
    d.box("safe_dial_plate", -0.62, 0.52, 25.4, 25.45, C + 0.74, C + 1.1, m["iron"])
    for k in range(18):
        x = -0.84 + k * 0.0988
        for z in (C + 0.18, C + 1.54):
            d.box("safe_rivet", x - 0.012, x + 0.012, 25.415, 25.43, z - 0.012, z + 0.012, m["iron"])
    for k in range(12):
        z = C + 0.3 + k * 0.1
        for x in (-0.84, 0.84):
            d.box("safe_rivet", x - 0.012, x + 0.012, 25.415, 25.43, z - 0.012, z + 0.012, m["iron"])
    for z in (C + 0.45, C + 1.25):
        hinge = cylinder("safe_hinge_barrel", coll, -0.92, 25.44, z - 0.12, z + 0.12, 0.035, m["rusty"], verts=12)
        hinge.parent = d.craft.root
    d.tube("safe_handle_new", [(0.5, 25.44, C + 0.62), (0.5, 25.34, C + 0.62), (0.5, 25.34, C + 0.42), (0.5, 25.34, C + 0.82)],
           0.02, m["rusty"], 8)
    d.box("safe_maker_plate", -0.18, 0.18, 25.44, 25.455, C + 1.3, C + 1.4, m["rusty"])
    d.box("safe_keyhole", -0.03, 0.03, 25.44, 25.455, C + 0.55, C + 0.66, m["dark"])
    d.solid("iron_safe", -0.95, 0.95, 25.43, 26.57, C, C + 1.6)
    d.shelves("vault_shelf_w", -4.82, -4.5, 23.0, C + 0.3, depth=0.32, h=1.7, rows=4, along_x=False, face=1)
    d.shelves("vault_shelf_e", 4.82, 4.5, 23.0, C + 0.3, depth=0.32, h=1.7, rows=4, along_x=False, face=-1, bottles=False)
    for row in range(1, 4):
        d.books(23.1, 26.8, 4.66, C + 0.3 + row * 0.47, along_x=False)

    # ---- Cellar: coal, drums, crates, a shovel in the coal.
    for k in range(5):
        d.lathe(f"coal_heap{k}", [(0, 0), (0.9, 0), (0.6, 0.35), (0.2, 0.6), (0, 0.65)], 5.5 + (k % 2) * 1.2, 17.5 + k * 0.9,
                P.CELLAR, m["coal"], 12)
    for k in range(4):
        drum(f"oil_drum{k}", -0.4 + k * 0.64, 21.4, P.CELLAR, rot=rng.uniform(0, 90))
    drum("oil_drum_fallen", 1.6, 20.2, P.CELLAR, rot=35, lying=True)
    d.prop("rusted_spade_01", 6.2, 18.4, P.CELLAR + 0.3, rot=60, scale=1.0, rests=False)
    d.prop("wooden_crate_01", -6.8, 17.2, P.CELLAR, scale=1.0)
    d.prop("wooden_crate_01", -6.8, 17.2, P.CELLAR + 0.5, rot=15, scale=0.9, rests=False)

    # ---- Generator shed: the engine, radiator, fuel tank, exhaust and the fuse board.
    d.cbox("generator_bed", 10.5, 19.2, D, 2.2, 0.9, 0.3, m["concrete"])
    d.cbox("generator_engine", 10.0, 19.2, D + 0.3, 1.1, 0.7, 0.8, m["iron"])
    d.lathe("generator_flywheel", [(0, -0.06), (0.45, -0.06), (0.45, 0.06), (0, 0.06)], 0, 0, 0, m["iron"], 28)
    gf = [o for o in bpy.data.objects if o.name.startswith("generator_flywheel")][-1]
    gf.location = (11.2, 19.2, D + 0.75)
    gf.rotation_euler.y = math.pi / 2
    d.lathe("generator_tank", [(0, 0), (0.22, 0), (0.22, 0.6), (0, 0.6)], 0, 0, 0, m["rusty"], 16).rotation_euler.x = math.pi / 2
    d.tube("generator_exhaust", [(9.6, 19.2, D + 1.1), (9.6, 19.2, D + 2.4), (9.0, 21.7, D + 2.8)], 0.05, m["rusty"], 8)
    d.cbox("fuse_board", 10.5, 21.85, D + 1.0, 0.7, 0.06, 0.5, m["dark"])
    d.solid("generator", 9.4, 11.6, 18.75, 19.65, D, D + 1.2)

    # ---- The leak repairs the game shows once each leak is sealed (patch_<id>_<n>).
    for k in range(3):
        d.box(f"patch_west_{k}", -11.93, -11.86, 3.2, 5.8, G + 0.35 + k * 0.62, G + 0.65 + k * 0.62, m["floor"],
              tilt=(math.radians(rng.uniform(-3, 3)), 0, 0))
        d.box(f"patch_east_{k}", 11.86, 11.93, 4.3, 5.7, G + 1.05 + k * 0.42, G + 1.23 + k * 0.42, m["floor"],
              tilt=(math.radians(rng.uniform(-4, 4)), 0, 0))

    # ---- Lamps at the game's light points (the fixed safe lamps).
    d.prop("vintage_oil_lamp", 1.6, -12.45, 1.95, scale=1.0, name="clinic_entry_lamp")
    d.prop("vintage_oil_lamp", -4.8, 8.9, 3.95, scale=1.0, name="clinic_attic_lamp")
    d.prop("vintage_oil_lamp", -13.95, -8.7, 4.45, scale=1.0, name="clinic_deck_lamp")
    d.prop("vintage_oil_lamp", -4.0, 24.0, -0.2, scale=1.0, name="clinic_vault_lamp")
    return d
