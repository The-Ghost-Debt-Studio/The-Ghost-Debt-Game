"""Aged surfaces worked out by Cycles and baked on to lighter copies (December 2026).

Furniture is first built at full detail (`shrine_craft.Batch`), each part with one of the
`surface` materials: those see edges, hollows and what faces up, and wear, tarnish and
gather dust there. `bake` then puts the lot on to a decimated copy with one texture set.
Used by build-old-coffin.py and build-wardrobes.py. Run inside Blender.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

from shrine_craft import _stamp_stroke

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LIBRARY = os.path.join(ROOT, "art-source/library/materials")


def start():
    """An empty scene that bakes on the graphics card if it can."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.world = bpy.data.worlds.new("w")
    gpu(scene)
    return scene


def gpu(scene):
    """Bake on the graphics card if it can."""
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = "GPU"
    except Exception as error:  # noqa: BLE001
        print("baking on the CPU:", error)


class Nodes:
    """A few shorthands for wiring a Cycles material."""

    def __init__(self, material):
        self.t = material.node_tree
        self.t.nodes.clear()
        self.coords = self.new("ShaderNodeTexCoord").outputs["Object"]

    def new(self, kind, **values):
        n = self.t.nodes.new(kind)
        for k, v in values.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        if isinstance(a, (int, float)):
            b.default_value = a
        elif isinstance(a, tuple):
            b.default_value = (*a, 1.0) if len(b.default_value) == 4 and len(a) == 3 else a
        else:
            self.t.links.new(a, b)

    def math(self, op, a, b=0.0, clamp=False):
        n = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.link(a, n.inputs[0])
        self.link(b, n.inputs[1])
        return n.outputs[0]

    def ramp(self, value, lo, hi, to_lo=0.0, to_hi=1.0):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        for socket, v in zip(n.inputs, (value, lo, hi, to_lo, to_hi)):
            self.link(v, socket)
        return n.outputs[0]

    def mix(self, f, a, b, blend="MIX"):
        n = self.new("ShaderNodeMixRGB", blend_type=blend)
        for socket, v in zip(n.inputs, (f, a, b)):
            self.link(v, socket)
        return n.outputs[0]

    def noise(self, scale, detail=6.0, rough=0.6, stretch=None, seed=0.0):
        m = self.new("ShaderNodeMapping")
        self.link(self.coords, m.inputs["Vector"])
        m.inputs["Location"].default_value = (seed, seed * 0.7, seed * 1.3)
        if stretch:
            m.inputs["Scale"].default_value = stretch
        n = self.new("ShaderNodeTexNoise")
        self.link(m.outputs[0], n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]

    def wood(self, name, kind, per_metre, colour=True, turn=0.0):
        """A scanned board, its grain along X on the sides. Seen from above it lies along Y:
        `turn` it a quarter about Z for a top whose grain should run along X too."""
        m = self.new("ShaderNodeMapping")
        self.link(self.coords, m.inputs["Vector"])
        m.inputs["Rotation"].default_value = (0, 0, turn)
        m.inputs["Scale"].default_value = (per_metre,) * 3
        n = self.new("ShaderNodeTexImage", projection="BOX", projection_blend=0.15)
        path = os.path.join(LIBRARY, name, f"{name}_{kind}.jpg")
        n.image = bpy.data.images.load(path, check_existing=True)
        if not colour:
            n.image.colorspace_settings.name = "Non-Color"
        self.link(m.outputs[0], n.inputs["Vector"])
        return n.outputs["Color"]

    def grey(self, colour):
        n = self.new("ShaderNodeRGBToBW")
        self.link(colour, n.inputs[0])
        return n.outputs[0]

    def hollow(self, distance):
        """1 in the open, falling to 0 deep in a carving."""
        n = self.new("ShaderNodeAmbientOcclusion", samples=16)
        n.inputs["Distance"].default_value = distance
        return n.outputs["AO"]

    def edge(self, radius):
        """How far the surface turns within `radius`: 0 on the flat, high on an edge."""
        bevel = self.new("ShaderNodeBevel", samples=12)
        bevel.inputs["Radius"].default_value = radius
        geo = self.new("ShaderNodeNewGeometry")
        dot = self.new("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        self.link(bevel.outputs[0], dot.inputs[0])
        self.link(geo.outputs["Normal"], dot.inputs[1])
        return self.math("SUBTRACT", 1.0, dot.outputs["Value"], clamp=True)

    def upward(self):
        geo = self.new("ShaderNodeNewGeometry")
        sep = self.new("ShaderNodeSeparateXYZ")
        self.link(geo.outputs["Normal"], sep.inputs[0])
        return sep.outputs[2]


# ------------------------------------------------------------------ carving
def cut(p, reach=7, depth=0.55):
    """Cuts between the leaves: what stands no higher than its neighbours sinks."""
    k = np.exp(-0.5 * (np.arange(-2 * reach, 2 * reach + 1) / reach) ** 2)
    k /= k.sum()
    soft = p.copy()
    for axis in (0, 1):
        soft = np.apply_along_axis(lambda row: np.convolve(row, k, mode="same"), axis, soft)
    out = np.clip(p - depth * soft, 0, None) * (p > 0.12)
    return out / max(out.max(), 1e-6)


def border(p, rules=((1, 0.6, 5), (10, 0.42, 4)), beads=True):
    """A carved frame round a panel: two ruled fillets and a row of beads between them."""
    h, w = p.shape
    for inset, height, thick in rules:
        for sl in ((slice(inset, inset + thick), slice(inset, w - inset)),
                   (slice(h - inset - thick, h - inset), slice(inset, w - inset)),
                   (slice(inset, h - inset), slice(inset, inset + thick)),
                   (slice(inset, h - inset), slice(w - inset - thick, w - inset))):
            p[sl] = np.maximum(p[sl], height)
    if beads:
        at = 20
        for k in range(at, w - at + 1, 13):
            _stamp_stroke(p, [(k, at), (k, h - at)], [5.2, 5.2], w, h, 0.72)
        for k in range(at, h - at + 1, 13):
            _stamp_stroke(p, [(at, k), (w - at, k)], [5.2, 5.2], w, h, 0.72)
    return p


# ------------------------------------------------------------------ surfaces
SURFACES = {}


def surface(name, build):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    g = Nodes(mat)
    colour, rough, metal, height, depth = build(g)
    emit = g.new("ShaderNodeEmission")
    bsdf = g.new("ShaderNodeBsdfPrincipled")
    bump = g.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = depth
    g.link(height, bump.inputs["Height"])
    g.link(colour, bsdf.inputs["Base Color"])
    g.link(rough, bsdf.inputs["Roughness"])
    g.link(metal, bsdf.inputs["Metallic"])
    g.link(bump.outputs[0], bsdf.inputs["Normal"])
    out = g.new("ShaderNodeOutputMaterial")
    g.link(bsdf.outputs[0], out.inputs[0])
    target = g.new("ShaderNodeTexImage")
    SURFACES[mat] = dict(nodes=g, emit=emit, bsdf=bsdf, out=out, target=target, colour=colour,
                         rough=rough, metal=metal)
    return mat


DUST = (0.082, 0.07, 0.056)
SOOT = (0.012, 0.009, 0.007)


def aged(g, colour, rough, metal, dust=0.42):
    """What a storeroom and a wake leave on everything: dust lying, soot in the hollows."""
    ao = g.hollow(0.035)
    dirt = g.ramp(g.math("ADD", ao, g.math("MULTIPLY", g.noise(38, seed=3), 0.25)), 0.98, 0.45)
    colour = g.mix(g.math("MULTIPLY", dirt, 0.86), colour, SOOT)
    lying = g.ramp(g.math("ADD", g.upward(), g.math("MULTIPLY", g.noise(22, seed=9), 0.7)), 0.85, 1.6)
    settled = g.math("MULTIPLY", lying, dust)
    colour = g.mix(settled, colour, DUST)
    rough = g.math("ADD", rough, g.math("ADD", g.math("MULTIPLY", dirt, 0.3),
                                        g.math("MULTIPLY", settled, 0.45)), clamp=True)
    metal = g.math("MULTIPLY", metal, g.math("SUBTRACT", 1.0, g.math("MAXIMUM", g.math("MULTIPLY", dirt, 0.9), settled)))
    return colour, rough, metal


def joined(batch, name):
    """The batch's parts as one object."""
    objs = list(batch.build(bpy.context.scene.collection).values())
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def alone(*objects):
    for o in bpy.data.objects:
        o.select_set(o in objects)
    bpy.context.view_layer.objects.active = objects[-1]


def part_overlaps(me, size=4096, passes=8):
    """Blender's smart unwrap can fold a piece over itself (a lock of hair and the cloth behind
    it), and both then share the same paint. Lifts the upper layer off as pieces of its own."""
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    loops = np.empty(n * 3, np.int64)
    me.loop_triangles.foreach_get("loops", loops)
    loops = loops.reshape(n, 3)
    face = np.empty(n, np.int64)
    me.loop_triangles.foreach_get("polygon_index", face)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    todo, layer = np.arange(n), 0
    while len(todo) and layer < passes:
        own = np.zeros((size, size), bool)
        over = np.zeros(len(me.polygons), bool)
        for i in todo:
            if over[face[i]]:
                continue
            (ax, ay), (bx, by), (cx, cy) = (uv[loops[i]] - (layer * 2, 0)) * size
            d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
            if abs(d) < 1e-9:
                continue
            x0, y0 = max(0, math.floor(min(ax, bx, cx))), max(0, math.floor(min(ay, by, cy)))
            x1, y1 = min(size, math.ceil(max(ax, bx, cx))), min(size, math.ceil(max(ay, by, cy)))
            py, px = np.mgrid[y0:y1, x0:x1] + 0.5
            u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / d
            v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / d
            inside = (u > 0.03) & (v > 0.03) & (1 - u - v > 0.03)
            there = own[y0:y1, x0:x1]
            if (there & inside).any():
                over[face[i]] = True
            else:
                there |= inside
        lifted = todo[over[face[todo]]]
        print("uv layer", layer, "folded over:", len(lifted), flush=True)
        uv[np.unique(loops[lifted])] += (2, 0)
        todo, layer = lifted, layer + 1
    me.uv_layers.active.data.foreach_set("uv", uv.ravel())


def favour(me, share):
    """Gives each piece of the unwrap `share(centre)` of the size it would have had: what is
    seen from a hand's breadth gets the paint that nobody sees behind it would have taken."""
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.active
    bm.faces.ensure_lookup_table()
    done = [False] * len(bm.faces)
    for first in bm.faces:
        if done[first.index]:
            continue
        done[first.index] = True
        piece, todo = [], [first]
        while todo:
            f = todo.pop()
            piece.append(f)
            for loop in f.loops:
                for other in loop.edge.link_loops:
                    g = other.face
                    if done[g.index]:
                        continue
                    ours = {loop.vert.index: loop[uv].uv, loop.link_loop_next.vert.index: loop.link_loop_next[uv].uv}
                    theirs = {other.vert.index: other[uv].uv, other.link_loop_next.vert.index: other.link_loop_next[uv].uv}
                    if all((ours[k] - theirs[k]).length < 1e-6 for k in ours if k in theirs):
                        done[g.index] = True
                        todo.append(g)
        area = sum(f.calc_area() for f in piece) or 1
        k = share(sum((f.calc_center_median() * f.calc_area() for f in piece), Vector()) / area)
        loops = [loop for f in piece for loop in f.loops]
        middle = sum((loop[uv].uv for loop in loops), Vector((0, 0))) / len(loops)
        for loop in loops:
            loop[uv].uv = middle + (loop[uv].uv - middle) * k
    bm.to_mesh(me)
    bm.free()


def missed(px):
    return px["colour"].reshape(-1, 4)[:, :3].max(-1) < 0.002


def heal(px, size, rings=14):
    """Where a ray found no carving the bake is left black: take it from beside it."""
    shaped = {k: v.reshape(size, size, 4) for k, v in px.items()}
    lost = missed(px).reshape(size, size)
    print("unbaked", round(100 * float(lost.mean()), 2), "%", flush=True)
    for _ in range(rings):
        if not lost.any():
            break
        count = np.zeros(lost.shape, np.float32)
        sums = {k: np.zeros((size, size, 3), np.float32) for k in shaped}
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            known = ~np.roll(lost, (dy, dx), (0, 1))
            count += known
            for k, v in shaped.items():
                sums[k] += np.roll(v[..., :3], (dy, dx), (0, 1)) * known[..., None]
        fill = lost & (count > 0)
        for k, v in shaped.items():
            v[fill, :3] = sums[k][fill] / count[fill, None]
        lost &= ~fill


def bake(high, target_tris, size=2048, quick=False, prefix="old_coffin", cage=0.006, reach=0.016, sharp=80, share=None):
    """`high`'s carving and age, on to a lighter copy of it with one texture set."""
    low = high.copy()
    low.data = high.data.copy()
    low.name = low.data.name = f"{prefix}_{high.name}"
    scene = bpy.context.scene
    scene.collection.objects.link(low)
    alone(low)
    low.data.calc_loop_triangles()
    tris = len(low.data.loop_triangles)
    weld = low.modifiers.new("weld", "WELD")
    weld.merge_threshold = 0.00005
    dec = low.modifiers.new("lighter", "DECIMATE")
    dec.ratio = min(1, target_tris / tris)
    for m in (weld, dec):
        bpy.ops.object.modifier_apply(modifier=m.name)
    low.data.set_sharp_from_angle(angle=math.radians(sharp))
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0012, area_weight=0.6, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    part_overlaps(low.data)
    if share:
        favour(low.data, share)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
    bpy.ops.object.mode_set(mode="OBJECT")
    low.data.calc_loop_triangles()
    print(low.name, tris, "->", len(low.data.loop_triangles))
    maps(high, low, size, quick, cage, reach)
    return low


def maps(high, low, size, quick, cage, reach, near=None):
    """`high`'s surfaces baked on to `low`'s own unwrap, and a material that uses them.

    `near`: a shorter (cage, reach) tried first. Where two layers lie close together (a lock of
    hair on a dress) the long rays start beyond the one in front and take its colour."""
    scene = bpy.context.scene
    low.data.materials.clear()
    skin = bpy.data.materials.new(f"M_{low.name}")
    skin.use_nodes = True
    low.data.materials.append(skin)
    nodes, links = skin.node_tree.nodes, skin.node_tree.links
    target = nodes.new("ShaderNodeTexImage")
    nodes.active = target
    images = {}
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.margin = 10

    def all_kinds(out_by, deep):
        scene.render.bake.cage_extrusion = out_by
        scene.render.bake.max_ray_distance = deep
        for kind in ("colour", "rough", "metal", "normal", "ao"):
            if kind not in images:
                images[kind] = bpy.data.images.new(f"T_{low.name}_{kind}", size, size, float_buffer=False)
                if kind != "colour":
                    images[kind].colorspace_settings.name = "Non-Color"
            target.image = images[kind]
            for s in SURFACES.values():
                g = s["nodes"]
                if kind in ("normal", "ao"):
                    g.link(s["bsdf"].outputs[0], s["out"].inputs[0])
                else:
                    for link in list(s["emit"].inputs[0].links):
                        g.t.links.remove(link)
                    v = s[kind]
                    g.link((v, v, v) if isinstance(v, float) else v, s["emit"].inputs[0])
                    g.link(s["emit"].outputs[0], s["out"].inputs[0])
            scene.cycles.samples = {"colour": 48, "normal": 24, "ao": 64}.get(kind, 24) // (3 if quick else 1)
            alone(high, low)
            bpy.ops.object.bake(type={"normal": "NORMAL", "ao": "AO"}.get(kind, "EMIT"))
        px = {k: np.empty(size * size * 4, np.float32) for k in images}
        for k, img in images.items():
            img.pixels.foreach_get(px[k])
        return px

    if near:
        px = all_kinds(*near)
        heal(px, size, rings=5)
        far = all_kinds(cage, reach)
        lost = missed(px)
        for k in px:
            px[k].reshape(-1, 4)[lost] = far[k].reshape(-1, 4)[lost]
    else:
        px = all_kinds(cage, reach)
    heal(px, size)
    for k, img in images.items():
        img.pixels.foreach_set(px[k])
    orm = bpy.data.images.new(f"T_{low.name}_ORM", size, size, float_buffer=False)
    orm.colorspace_settings.name = "Non-Color"
    out = np.ones((size * size, 4), np.float32)
    out[:, 0] = np.clip(px["ao"].reshape(-1, 4)[:, 0] * 0.75 + 0.25, 0, 1)
    out[:, 1] = px["rough"].reshape(-1, 4)[:, 0]
    out[:, 2] = px["metal"].reshape(-1, 4)[:, 0]
    orm.pixels.foreach_set(out.ravel())
    images["colour"].name = f"T_{low.name}_BC"
    images["normal"].name = f"T_{low.name}_N"
    for img in (images["colour"], images["normal"], orm):
        img.pack()

    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    target.image = images["colour"]
    links.new(target.outputs[0], bsdf.inputs["Base Color"])
    on = nodes.new("ShaderNodeTexImage")
    on.image = orm
    sep = nodes.new("ShaderNodeSeparateColor")
    links.new(on.outputs[0], sep.inputs[0])
    links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    nn = nodes.new("ShaderNodeTexImage")
    nn.image = images["normal"]
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(nn.outputs[0], bump.inputs["Color"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    return {"colour": images["colour"], "normal": images["normal"], "orm": orm}
