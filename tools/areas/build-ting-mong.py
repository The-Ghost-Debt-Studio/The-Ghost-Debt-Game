"""The Ting Mong that watch the old shrine in Episode 1's forest (data/oldForest).

Usage (one process each, they do not depend on one another):
    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-ting-mong.py -- man|hat|woman|offering [--quick] [--look DIR]
    node tools/areas/join-old-shrine.mjs

A Ting Mong is the figure of straw and old clothes a Khmer village sets up to keep sickness
and wandering spirits out. These were put round a shrine instead, facing it. Under the
sacking there is the shape of a face, with its mouth open; nothing in the game says why.

- man, hat, woman: 1.8 m on a stake. The head is its own object, its origin at the neck, so
  that the game can turn it by itself.
- offering: the small one that was left in the shrine, in a white dress, sitting
  (`ting_mong_offering_sitting`) and standing (`ting_mong_offering_standing`).

The cloth is draped by Blender over a stuffed body and tied; everything is then baked by
Cycles (aged_bake) from the scans in art-source/library/materials. The straw and the twine it is
tied up with are not baked: they wear small pictures of their own that repeat (the twine's is
tools/build-cord-textures.mjs, run that first). The body under the cloth is
MakeHuman's CC0 base mesh. Blender metres: the figure faces -Y, the ground is z 0.
"""
import gzip
import hashlib
import math
import os
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
from aged_bake import aged, alone, bake, start, surface  # noqa: E402

LIBRARY = os.path.join(ROOT, "art-source/library")
OUT = os.path.join(ROOT, "art-source/blender/old-shrine")
ARGS = sys.argv[sys.argv.index("--") + 1:]
WHO = ARGS[0]
QUICK = "--quick" in ARGS
# A third of the usual rays a pixel: every surface here takes many of its own already.
LIGHT = True
LOOK = ARGS[ARGS.index("--look") + 1] if "--look" in ARGS else None
SEED = {"man": 11, "hat": 23, "woman": 37, "offering": 53}[WHO]
RNG = np.random.default_rng(SEED)
os.makedirs(OUT, exist_ok=True)

scene = start()
coll = scene.collection


# ------------------------------------------------------------------ the shape under the cloth
MARKS = {"joint-l-eye": "eye_l", "joint-r-eye": "eye_r", "joint-mouth": "mouth"}


def human(targets):
    """MakeHuman's base body with `targets` (name, share), metres, facing -Y, feet at z 0."""
    folder = os.path.join(LIBRARY, "makehuman-sok")
    verts, faces, inside, group, marks = [], [], False, "", {}
    with open(os.path.join(folder, "base.obj"), encoding="utf8") as f:
        for line in f:
            if line.startswith("v "):
                verts.append([float(n) for n in line.split()[1:4]])
            elif line.startswith("g "):
                group = line.split()[1]
                inside = group == "body"
            elif line.startswith("f ") and group in MARKS:
                marks.setdefault(MARKS[group], set()).update(int(p.split("/")[0]) - 1 for p in line.split()[1:])
            elif inside and line.startswith("f "):
                faces.append([int(p.split("/")[0]) - 1 for p in line.split()[1:]])
    v = np.array(verts)
    for name, share in targets:
        path = os.path.join(folder, name)
        opener = gzip.open if path.endswith(".gz") else open
        with opener(path, "rt", encoding="utf8") as f:
            for line in f:
                p = line.split()
                if len(p) == 4 and not line.startswith("#"):
                    v[int(p[0])] += np.array([float(n) for n in p[1:]]) * share
    marks = {k: v[sorted(i)].mean(0) for k, i in marks.items()}
    used = np.unique([i for f in faces for i in f])
    again = np.full(len(v), -1)
    again[used] = np.arange(len(used))
    v = v[used]
    # Decimetres, y up, facing +z.
    v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1) * 0.1
    foot = v[:, 2].min()
    v[:, 2] -= foot
    marks = {k: np.array([p[0] * 0.1, -p[2] * 0.1, p[1] * 0.1 - foot]) for k, p in marks.items()}
    return v, [tuple(int(again[i]) for i in f) for f in faces], marks


def solid(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def apply_all(o):
    alone(o)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def closed(o):
    """Fills the holes where a part was cut off, so that it has an inside."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def stuffed(name, o, voxel, smooth, swell):
    """`o` as something stuffed: joined up, its small shapes gone, a little fuller."""
    closed(o)
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel
    s = o.modifiers.new("s", "SMOOTH")
    s.factor, s.iterations = 0.5, smooth
    if swell:
        d = o.modifiers.new("d", "DISPLACE")
        d.strength, d.mid_level = swell, 0.0
    apply_all(o)
    o.name = name
    return o


def slab(o, cuts):
    """`o` cut by planes (point, outward normal), each cut closed flat."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for at, out in cuts:
        got = bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=at, plane_no=out, clear_outer=True)
        edges = [e for e in got["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def whole(v, f):
    """The body as one closed skin: its mouth and eye sockets made part of it."""
    o = solid("whole", v, f)
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.008
    apply_all(o)
    return o


def part_of(verts, faces, keep):
    """The faces whose middle passes `keep`, with the vertices they need."""
    v = np.asarray(verts)
    f = [q for q in faces if keep(v[list(q)].mean(0))]
    used = sorted({i for q in f for i in q})
    again = {i: k for k, i in enumerate(used)}
    return v[used], [tuple(again[i] for i in q) for q in f]


# ------------------------------------------------------------------ cloth
def drape(o, ties, colliders, frames, mass=0.35, bend=0.6, stretch=12, pressure=0.0, gap=0.004, own=True,
          slack=0.0, gravity=1.0, quality=8, tie_by=24, rough=False):
    """Lets `o` hang. `ties`: {vertex index: where it is pulled to (a Vector)}, done over the
    first `tie_by` frames; those stay put and the rest falls. `rough`: in fewer, longer steps."""
    rough = rough or QUICK
    began = time.time()
    uv_in = np.array([tuple(d.uv) for d in o.data.uv_layers.active.data], np.float32)
    key_of = hashlib.sha1(repr((frames, mass, bend, stretch, pressure, gap, own, slack, gravity, quality, tie_by,
                                sorted((i, tuple(round(n, 5) for n in p)) for i, p in ties.items()))).encode())
    for m in (o, *colliders):
        co = np.empty(len(m.data.vertices) * 3, np.float32)
        m.data.vertices.foreach_get("co", co)
        key_of.update(np.round(co, 5).tobytes())
    kept = os.path.join(OUT, "hung", f"{WHO}_{o.name}_{key_of.hexdigest()[:16]}.npy")
    if os.path.exists(kept):
        o.data.vertices.foreach_set("co", np.load(kept).ravel())
        o.data.update()
        print(o.name, "hung before", flush=True)
        return o
    for c in colliders:
        if "COLLISION" not in [m.type for m in c.modifiers]:
            c.modifiers.new("hit", "COLLISION")
            c.collision.thickness_outer = gap
            c.collision.thickness_inner = 0.02
            c.collision.cloth_friction = 22
            c.collision.damping = 0.5
    pin = o.vertex_groups.new(name="pin")
    pin.add(list(ties), 1.0, "REPLACE")
    o.shape_key_add(name="Basis")
    key = o.shape_key_add(name="tied")
    for i, p in ties.items():
        key.data[i].co = p
    key.value = 0
    key.keyframe_insert("value", frame=1)
    key.value = 1
    key.keyframe_insert("value", frame=tie_by)
    m = o.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality, s.mass, s.air_damping = (5 if rough else quality), mass, 2.0
    s.tension_stiffness = s.compression_stiffness = stretch
    s.shear_stiffness = stretch * 0.5
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 5
    s.vertex_group_mass = "pin"
    s.shrink_min = -slack
    s.effector_weights.gravity = gravity
    if pressure:
        s.use_pressure, s.uniform_pressure_force = True, pressure
    k = m.collision_settings
    k.collision_quality, k.distance_min, k.use_self_collision, k.self_distance_min = (2 if rough else 4), gap, own, gap
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1):
        scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    os.makedirs(os.path.dirname(kept), exist_ok=True)
    np.save(kept, co)
    out = bpy.data.objects.new(o.name + "_hung", me)
    coll.objects.link(out)
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    me.uv_layers.active.data.foreach_set("uv", uv_in.ravel())
    bpy.data.objects.remove(o, do_unlink=True)
    scene.frame_set(1)
    print(out.name, "hung", len(me.vertices), f"{time.time() - began:.0f} s", flush=True)
    return out


def tube_cloth(name, ring, around, along, uv):
    """A tube of cloth: ring(a, t) -> point, for a in 0..tau round it and t in 0..1 down it."""
    verts = [tuple(ring(math.tau * i / around, j / along)) for j in range(along + 1) for i in range(around)]
    faces, uvs = [], []
    for j in range(along):
        for i in range(around):
            n = (i + 1) % around
            faces.append((j * around + i, (j + 1) * around + i, (j + 1) * around + n, j * around + n))
            for ii, jj in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                uvs.append(uv(ii / around, jj / along))
    o = solid(name, verts, faces)
    layer = o.data.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", np.array(uvs, np.float32).ravel())
    return o


def fray(o, gone):
    """Rots away the faces for which `gone(middle, uv)` is true, and gives the rest a back."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv = bm.loops.layers.uv.active
    dead = []
    for f in bm.faces:
        u = sum((loop[uv].uv for loop in f.loops), Vector((0, 0))) / len(f.loops)
        if gone(f.calc_center_median(), u):
            dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    # Scraps that hang by nothing go too.
    bm.faces.ensure_lookup_table()
    seen, best = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        stack, island = [f], []
        seen.add(f)
        while stack:
            q = stack.pop()
            island.append(q)
            for e in q.edges:
                for n in e.link_faces:
                    if n not in seen:
                        seen.add(n)
                        stack.append(n)
        if len(island) < 60:
            best.extend(island)
    bmesh.ops.delete(bm, geom=best, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    s = o.modifiers.new("sub", "SUBSURF")
    s.levels = s.render_levels = 1
    t = o.modifiers.new("thick", "SOLIDIFY")
    t.thickness, t.offset = 0.0022, -1
    apply_all(o)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def noise3(p, f, seed=0.0):
    return noise.noise(Vector((p[0] * f + seed, p[1] * f + seed * 1.7, p[2] * f + seed * 0.6)))


# ------------------------------------------------------------------ surfaces
def cloth_uv(g, name, kind, per_metre, colour=True, turn=0.0):
    m = g.new("ShaderNodeMapping")
    g.link(g.new("ShaderNodeTexCoord").outputs["UV"], m.inputs["Vector"])
    m.inputs["Scale"].default_value = (per_metre, per_metre, 1)
    m.inputs["Rotation"].default_value = (0, 0, turn)
    n = g.new("ShaderNodeTexImage")
    n.image = bpy.data.images.load(os.path.join(LIBRARY, "materials", name, f"{name}_{kind}.jpg"), check_existing=True)
    if not colour:
        n.image.colorspace_settings.name = "Non-Color"
    g.link(m.outputs[0], n.inputs["Vector"])
    return n.outputs["Color"]


def height_above(g, lo, hi):
    """0 at height `lo`, 1 at `hi` (metres above the ground)."""
    s = g.new("ShaderNodeSeparateXYZ")
    g.link(g.coords, s.inputs[0])
    return g.ramp(s.outputs[2], lo, hi)


def rotten(g, colour, weave, depth, mud=(0.0, 0.0), damp=0.8, seed=0.0):
    """Years outdoors: mildew in clouds and specks, rain marks running down, mud at the foot,
    and black where it is folded."""
    blot = g.ramp(g.noise(5.5, 10, 0.68, seed=seed + 3), 0.38, 0.6)
    speck = g.ramp(g.noise(62, 5, 0.74, seed=seed + 5), 0.5, 0.62)
    runs = g.ramp(g.noise(1, 7, 0.66, (34, 34, 1.5), seed + 7), 0.44, 0.64)
    colour = g.mix(g.math("MULTIPLY", blot, 0.86 * damp), colour, (0.03, 0.025, 0.017))
    colour = g.mix(g.math("MULTIPLY", g.math("MULTIPLY", speck, g.ramp(blot, 0, 1, 0.35, 1)), 0.78 * damp), colour, (0.013, 0.013, 0.01))
    colour = g.mix(g.math("MULTIPLY", runs, 0.78 * damp), colour, (0.04, 0.027, 0.016))
    green = g.math("MULTIPLY", g.ramp(g.upward(), 0.1, 0.75), g.ramp(g.noise(17, 6, 0.7, seed=seed + 9), 0.42, 0.62))
    colour = g.mix(g.math("MULTIPLY", green, 0.62 * damp), colour, (0.034, 0.046, 0.017))
    if mud[1]:
        edge = g.math("ADD", height_above(g, mud[0], mud[1]), g.math("MULTIPLY", g.noise(13, 6, 0.65, seed=seed + 11), 0.7))
        colour = g.mix(g.ramp(edge, 0.95, 0.35, 0, 0.92), colour, (0.058, 0.031, 0.018))
    deep = g.ramp(g.hollow(0.05), 0.85, 0.2)
    colour = g.mix(g.math("MULTIPLY", deep, 0.8), colour, (0.008, 0.006, 0.005))
    c, r, m = aged(g, colour, 0.96, 0.0, 0.1)
    pile = g.math("ADD", weave, g.math("MULTIPLY", g.noise(45, 5, 0.6, seed=seed + 13), 0.7))
    return c, r, m, pile, depth


def sacking(g):
    """The head: coarse hessian, stained from inside where the face is."""
    bc = cloth_uv(g, "hessian_230", "BC", 4.4)
    weave = g.grey(bc)
    c = g.mix(0.3, g.mix(1.0, bc, (0.66, 0.55, 0.42), "MULTIPLY"), (0.2, 0.142, 0.086))
    c = g.mix(g.ramp(weave, 0.44, 0.16), c, (0.014, 0.009, 0.006))
    stain = g.new("ShaderNodeVertexColor", layer_name="stain").outputs["Color"]
    sep = g.new("ShaderNodeSeparateColor")
    g.link(stain, sep.inputs[0])
    wet = g.math("MULTIPLY", sep.outputs[0], g.ramp(g.noise(28, 8, 0.7, seed=1), 0.1, 0.5))
    c, r, m, pile, depth = rotten(g, c, weave, 0.0023, damp=0.55, seed=20)
    c = g.mix(g.ramp(wet, 0.15, 0.8, 0, 0.8), c, (0.0105, 0.0055, 0.004))
    c = g.mix(g.math("MULTIPLY", sep.outputs[1], g.ramp(g.noise(19, 8, 0.7, (1, 1, 0.3), 2), 0.28, 0.6)), c, (0.03, 0.011, 0.006))
    # Where the eyes and the mouth are it has rotted black, and takes no light at all.
    # Its edge is eaten away thread by thread.
    eaten = g.math("ADD", sep.outputs[0], g.math("MULTIPLY", g.math("SUBTRACT", g.noise(95, 7, 0.75, seed=31), 0.5), 0.75))
    eaten = g.math("ADD", eaten, g.math("MULTIPLY", g.math("SUBTRACT", 0.45, weave), 0.5))
    hole = g.ramp(eaten, 0.62, 0.76)
    c = g.mix(hole, c, (0.0016, 0.0011, 0.0009))
    # (Black metal gives nothing back, not even a sheen.)
    m = g.math("MAXIMUM", m, hole)
    return c, g.ramp(sep.outputs[0], 0.3, 0.8, 0.94, 1.0), m, pile, depth


def tailoring(g):
    """How the shirt was sewn, read off where each point of it was when it was cut out (`rest`:
    across, forward of its middle, above the ground): (seams, stitches, how much stands proud)."""
    rest = g.new("ShaderNodeAttribute", attribute_name="rest").outputs["Vector"]
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(rest, sep.inputs[0])
    x, y, z = sep.outputs
    wide = g.math("ABSOLUTE", x)
    front, back = g.ramp(y, -0.02, -0.035), g.ramp(y, 0.02, 0.035)

    def band(value, at, half):
        off = g.math("ABSOLUTE", g.math("SUBTRACT", value, at))
        return g.ramp(off, half, half * 0.45)
    # Down the front, the strip that the buttons are on.
    strip = g.math("MULTIPLY", front, g.ramp(wide, 0.0205, 0.0185))
    seams = [g.math("MULTIPLY", front, band(wide, 0.0205, 0.0022))]
    # Under each arm, round each shoulder, and across the back.
    seams.append(g.math("MULTIPLY", band(y, 0.0, 0.0024), g.ramp(wide, 0.09, 0.11)))
    shoulder = g.math("ADD", wide, g.math("MULTIPLY", z, 0.12))
    high = g.ramp(z, 1.16, 1.2)
    seams.append(g.math("MULTIPLY", high, band(shoulder, 0.335, 0.0026)))
    seams.append(g.math("MULTIPLY", back, band(z, 1.33, 0.0024)))
    seam = seams[0]
    for one in seams[1:]:
        seam = g.math("MAXIMUM", seam, one)
    # Sewn down on each side with a thread that shows.
    dash = g.ramp(g.math("SINE", g.math("MULTIPLY", g.math("ADD", z, g.math("MULTIPLY", x, 0.7)), 1250.0)), -0.2, 0.2)
    run = g.math("MULTIPLY", front, band(wide, 0.0158, 0.0011))
    run = g.math("MAXIMUM", run, g.math("MULTIPLY", high, band(shoulder, 0.3275, 0.0012)))
    run = g.math("MAXIMUM", run, g.math("MULTIPLY", back, band(z, 1.3225, 0.0012)))
    return seam, g.math("MULTIPLY", run, dash), strip


def shirt(dye, seed, sewn=True):
    def build(g):
        bc = cloth_uv(g, "rough_linen", "BC", 2.3)
        weave = g.grey(bc)
        c = g.mix(1.0, g.mix(0.6, bc, (0.62, 0.6, 0.55)), dye, "MULTIPLY")
        # The dye has gone from every edge and fold that the sun and the rain got at.
        worn = g.ramp(g.math("ADD", g.math("MULTIPLY", g.edge(0.012), 2.0), g.noise(9, 7, 0.65, seed=seed)), 0.56, 1.0)
        pale = tuple(0.075 + 0.6 * d for d in dye)
        c = g.mix(g.math("MULTIPLY", worn, 0.55), c, pale)
        # Thread by thread: each one took the dye differently.
        c = g.mix(0.55, c, g.mix(1.0, c, g.ramp(weave, 0.3, 0.75, 0.45, 1.7), "MULTIPLY"))
        relief = weave
        if sewn:
            seam, run, strip = tailoring(g)
            c = g.mix(g.math("MULTIPLY", seam, 0.78), c, (0.012, 0.011, 0.01))
            c = g.mix(g.math("MULTIPLY", run, 0.7), c, (0.26, 0.23, 0.18))
            relief = g.math("ADD", weave, g.math("MULTIPLY", strip, 1.3))
            relief = g.math("SUBTRACT", g.math("ADD", relief, g.math("MULTIPLY", run, 0.9)), g.math("MULTIPLY", seam, 2.6))
        return rotten(g, c, relief, 0.0012, damp=0.62, seed=seed)
    return build


def krama(g):
    """The checked cotton everybody wears, its red gone brown."""
    uv = g.new("ShaderNodeTexCoord").outputs["UV"]
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(uv, sep.inputs[0])

    def stripe(v):
        saw = g.math("FRACT", g.math("MULTIPLY", v, 31.0))
        return g.math("MULTIPLY", g.ramp(saw, 0.0, 0.07), g.ramp(saw, 0.57, 0.5))
    a, b = stripe(sep.outputs[0]), stripe(sep.outputs[1])
    bc = cloth_uv(g, "rough_linen", "BC", 3.2)
    weave = g.grey(bc)
    dye = g.math("MULTIPLY", g.math("ADD", a, b), 0.5)
    c = g.mix(dye, (0.3, 0.25, 0.175), (0.15, 0.017, 0.014))
    c = g.mix(0.6, c, g.mix(1.0, c, g.ramp(weave, 0.25, 0.8, 0.4, 1.6), "MULTIPLY"))
    c = g.mix(0.22, c, (0.05, 0.032, 0.02))
    return rotten(g, c, weave, 0.0013, (0.35, 0.85), damp=0.8, seed=60)


def white(g):
    """What was a white dress: yellowed, and brown to the knee with the mud of the trail."""
    bc = cloth_uv(g, "rough_linen", "BC", 4.2)
    weave = g.grey(bc)
    c = g.mix(0.55, bc, (0.5, 0.45, 0.35))
    c, r, m, pile, depth = rotten(g, c, weave, 0.0008, (0.0, 0.5), damp=0.55, seed=80)
    stain = g.new("ShaderNodeVertexColor", layer_name="stain").outputs["Color"]
    sep = g.new("ShaderNodeSeparateColor")
    g.link(stain, sep.inputs[0])
    c = g.mix(g.math("MULTIPLY", sep.outputs[0], g.ramp(g.noise(24, 8, 0.7, seed=4), 0.25, 0.6)), c, (0.02, 0.007, 0.005))
    return c, r, m, pile, depth


def stake(g):
    bc = cloth_uv(g, "bark_brown_02", "BC", 1.0, turn=math.pi / 2)
    c = g.mix(1.0, bc, (0.3, 0.27, 0.24), "MULTIPLY")
    c, r, m = aged(g, c, 0.95, 0.0, 0.1)
    return c, r, m, g.grey(bc), 0.006


def bone(g):
    """Buttons, cut from shell and gone yellow."""
    c = g.mix(g.ramp(g.noise(160, 5, 0.6, seed=12), 0.35, 0.7), (0.4, 0.34, 0.24), (0.21, 0.16, 0.1))
    c, r, m = aged(g, c, 0.45, 0.0, 0.1)
    return c, r, m, g.noise(300, 3, seed=9), 0.0002


def thread(g):
    """The thread the patches are sewn on with."""
    c = g.mix(g.noise(220, 3, seed=6), (0.34, 0.29, 0.2), (0.18, 0.14, 0.09))
    c, r, m = aged(g, c, 0.9, 0.0, 0.1)
    return c, r, m, g.noise(420, 3, seed=8), 0.0004


def palm_leaf(g):
    """The hat: plaited leaf, split and gone grey."""
    bc = cloth_uv(g, "thatch_roof_angled", "BC", 2.4)
    c = g.mix(1.0, bc, (0.95, 0.76, 0.52), "MULTIPLY")
    c, r, m, pile, depth = rotten(g, c, g.grey(bc), 0.003, damp=0.7, seed=90)
    return c, r, m, pile, depth


def stitch(g):
    c, r, m = aged(g, (0.02, 0.013, 0.01), 0.8, 0.0, 0.1)
    return c, r, m, g.noise(300, 3, seed=8), 0.0004


# ------------------------------------------------------------------ parts that are not cloth
def tube(name, mat, points, radii, sides=10, uv_scale=1.0):
    from shrine_craft import Batch
    b = Batch(name)
    b.tube(mat, points, radii, sides=sides, tile=uv_scale, cap_end=True)
    return next(iter(b.build(coll, sharp=None).values()))


def pole(name, mat, a, b, r0, r1, bow=0.012, steps=60):
    """A branch cut for a stake: crooked, knotted, never quite round."""
    a, b = Vector(a), Vector(b)
    side = (b - a).cross(Vector((0.3, 0.5, 0.2))).normalized()
    pts, rad = [], []
    for i in range(steps + 1):
        t = i / steps
        p = a.lerp(b, t) + side * bow * math.sin(t * 5 + SEED) + Vector((noise3((t * 3, 0, SEED), 1), noise3((t * 3, 5, SEED), 1), 0)) * bow
        knot = sum(0.35 * math.exp(-((t - k) / 0.018) ** 2) for k in (0.23, 0.52, 0.81))
        pts.append(p)
        rad.append((r0 + (r1 - r0) * t) * (1 + knot + 0.12 * noise3((t * 9, 2, SEED), 1)))
    return tube(name, mat, pts, rad, 14, 1.0)


def wound(name, centre, radius, turns=3, thick=0.0034, rise=0.009, tail=0.16, axis=(0, 0, 1)):
    """Cord wound round a neck, a waist or (along `axis`) a wrist, with its ends hanging. `radius`
    may be a function of the angle."""
    lie = Vector((0, 0, 1)).rotation_difference(Vector(axis))
    pts = []
    n = 30 * turns
    for i in range(n + 1):
        a = math.tau * turns * i / n
        r = radius(a) if callable(radius) else radius
        pts.append(Vector(centre) + lie @ Vector((math.cos(a) * r, math.sin(a) * r, rise * (i / n * turns - turns / 2) + 0.004 * math.sin(a * 2.3 + turns))))
    end = pts[-1]
    out = Vector((end.x - centre[0], end.y - centre[1], 0)).normalized()
    for k in range(1, 15):
        t = k / 14
        pts.append(end + out * 0.012 * math.sin(t * 2.2) + Vector((0.012 * math.sin(t * 5 + SEED), 0, -tail * t)))
    # Its picture is twice as long as the cord is round.
    o = tube(name, twine_m, pts, [thick] * len(pts), 8, 4 * math.pi * thick)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def straw(name, where, count, rng):
    """Bundles of straw sticking out: `where` is (point, direction, spread, length, radius)."""
    verts, faces, uvs = [], [], []
    for at, way, spread, long, wide in where:
        at, way = Vector(at), Vector(way).normalized()
        x = way.orthogonal().normalized()
        y = way.cross(x)
        for _ in range(count):
            a, r = rng.uniform(0, math.tau), wide * math.sqrt(rng.uniform(0, 1))
            root = at + x * math.cos(a) * r + y * math.sin(a) * r - way * 0.05
            d = (way + x * rng.normal(0, spread) + y * rng.normal(0, spread)).normalized()
            n = long * rng.uniform(0.35, 1.0)
            bend = Vector((rng.normal(0, 0.1), rng.normal(0, 0.1), -rng.uniform(0.02, 0.4))) * n
            side = d.cross(Vector(rng.normal(0, 1, 3))).normalized()
            # Stalks, and among them the flat dry leaves that came with them.
            leaf = rng.random() < 0.3
            w = rng.uniform(0.0024, 0.0046) if leaf else rng.uniform(0.0011, 0.0023)
            thin = 0.16 if leaf else 0.87
            u0, v0 = rng.uniform(0, 0.93), rng.uniform(0, 1)
            broken = rng.uniform(0.45, 0.8) if rng.random() < 0.35 else None
            knee = Vector(rng.normal(0, 0.5, 3)) + Vector((0, 0, -0.5))
            base = len(verts)
            for k in range(4):
                t = k / 3
                p = root + d * n * t + bend * t * t
                if broken and t > broken:
                    p += knee * n * (t - broken)
                out = d.cross(side)
                taper = (1 - 0.8 * t ** 3) if leaf else (1 - 0.3 * t)
                for e, q in enumerate((side * w, side * -0.5 * w + out * thin * w, side * -(1.0 if leaf else 0.5) * w - out * thin * w)):
                    verts.append(tuple(p + q * taper))
                    uvs.append((u0 + e * w * 6, v0 + t * n / 0.3))
            for k in range(3):
                for e in range(3):
                    i, j = base + k * 3 + e, base + k * 3 + (e + 1) % 3
                    faces.append((i, j, j + 3, i + 3))
            faces.append((base + 9, base + 10, base + 11))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name="UVMap")
    idx = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", idx)
    layer.data.foreach_set("uv", np.array(uvs, np.float32)[idx].ravel())
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    return o


def plain_material(name, picture, rough=0.95, alpha=False):
    """A small tiling or cut-out picture for what is too fine to bake."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    n = m.node_tree.nodes.new("ShaderNodeTexImage")
    n.image = picture
    m.node_tree.links.new(n.outputs[0], bsdf.inputs["Base Color"])
    if alpha:
        m.node_tree.links.new(n.outputs[1], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = rough
    return m


def twine():
    """Jute, laid up of three strands: its picture goes once round it and repeats along it."""
    folder = os.path.join(ROOT, "art-source/textures/shrineYantra")
    pictures = {}
    for kind in ("BC", "N", "ORM"):
        pictures[kind] = bpy.data.images.load(os.path.join(folder, f"T_jute_cord_{kind}.png"))
        pictures[kind].name = f"T_ting_mong_twine_{kind}"
        if kind != "BC":
            pictures[kind].colorspace_settings.name = "Non-Color"
    m = plain_material("M_ting_mong_twine", pictures["BC"])
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    worn = nodes.new("ShaderNodeTexImage")
    worn.image = pictures["ORM"]
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(worn.outputs[0], split.inputs[0])
    links.new(split.outputs[1], bsdf.inputs["Roughness"])
    links.new(split.outputs[2], bsdf.inputs["Metallic"])
    relief = nodes.new("ShaderNodeTexImage")
    relief.image = pictures["N"]
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(relief.outputs[0], bump.inputs["Color"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    return m


def scan_crop(name, scan, box, size, tint):
    """A piece of a scan (box in shares of it), darkened."""
    src = bpy.data.images.load(os.path.join(LIBRARY, "materials", scan, f"{scan}_BC.jpg"), check_existing=True)
    w, h = src.size
    px = np.empty(w * h * 4, np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    x0, y0, x1, y1 = (int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h))
    cut = px[y0:y1, x0:x1]
    iy = (np.arange(size[1]) * cut.shape[0] / size[1]).astype(int)
    ix = (np.arange(size[0]) * cut.shape[1] / size[0]).astype(int)
    cut = cut[iy][:, ix].copy()
    cut[..., :3] *= tint
    img = bpy.data.images.new(name, size[0], size[1])
    img.pixels.foreach_set(np.clip(cut, 0, 1).ravel())
    img.pack()
    return img


def hair_picture(name, w=512, h=1024, seed=5):
    """Locks of wet black hair, strand by strand, on nothing: four locks side by side."""
    rng = np.random.default_rng(seed)
    light = np.zeros((h, w), np.float32)
    cover = np.zeros((h, w), np.float32)
    quarter = w // 4
    t = np.arange(h) / h                      # 0 at the tip (bottom row) .. 1 at the root
    for lock in range(4):
        mid = quarter * (lock + 0.5)
        for s in range(150):
            off = rng.normal(0, 0.23) * quarter
            off = float(np.clip(off, -quarter * 0.46, quarter * 0.46))
            ends = rng.uniform(0.0, 0.42) ** 1.4
            # Wet locks run together toward their tips.
            gather = 0.28 + 0.72 * np.clip(t * 1.25, 0, 1) ** 0.8
            x = mid + off * gather + np.sin(t * rng.uniform(3, 9) + rng.uniform(0, 6)) * rng.uniform(0.6, 3.6) * (1.2 - t)
            shade = rng.uniform(0.25, 1.0)
            width = rng.uniform(0.55, 1.15)
            for d in range(-2, 3):
                col = np.round(x).astype(int) + d
                a = np.clip(width + 0.5 - np.abs(col - x), 0, 1) * np.clip((t - ends) * 22, 0, 1)
                ok = (col >= lock * quarter) & (col < (lock + 1) * quarter) & (a > 0)
                rows = np.nonzero(ok)[0]
                c = col[rows]
                av = a[rows]
                light[rows, c] = light[rows, c] * (1 - av) + shade * av
                cover[rows, c] = np.maximum(cover[rows, c], av)
    out = np.zeros((h, w, 4), np.float32)
    base = np.array([0.012, 0.0095, 0.0085], np.float32)
    out[..., :3] = base * (0.12 + 2.6 * light[..., None] ** 2.2)
    out[..., 3] = cover
    # The colour carries on under the cut-out's edge, so that no pale rim shows.
    out[..., :3] = np.where(cover[..., None] > 0.02, out[..., :3], base * 0.4)
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(out.ravel())
    img.pack()
    return img


# ------------------------------------------------------------------ the head
def head_shape(body_v, body_f, neck, tilt, gape=1.0):
    """The face under the sacking, turned by `tilt` (a Matrix) about the neck."""
    v, f = part_of(body_v, body_f, lambda p: p[2] > neck[2] - 0.03 and abs(p[0]) < 0.16)
    v = np.array([tuple(tilt @ (Vector(p) - neck) + neck) for p in v])
    o = solid("face", v, f)
    return stuffed("face", o, 0.0042, 2, 0.0)


def sack_head(face, neck, tilt, skull, marks, cling=-1.0, frames=60, roomy=False):
    """A sack pulled over it and tied at the neck, so tight at the front that the face shows
    through. `skull`: (half width, half depth, top above the neck)."""
    wide, deep, top = skull
    # A `roomy` one was cut for rice, not for a head: it stands in folds over the crown.
    if roomy:
        wide, deep, cling = wide * 1.07, deep * 1.05, cling * 0.5
    long = top + (0.042 if roomy else 0.02)
    skirt = 0.085
    # (Loose cloth lies on itself in folds, which takes ten times as long to work out.)
    around, along = (88, 80) if QUICK or roomy else (128, 118)
    total = long + skirt

    def ring(a, t):
        z = long - t * total
        # A sack's top is a straight seam: its two corners stand out like ears.
        shut = math.sqrt(max(0.0, min(1.0, (long - z) / 0.11)))
        square = 1 + (0.17 if roomy else 0.07) * (1 - shut)
        p = Vector((math.cos(a) * wide * square, -math.sin(a) * deep * shut, z))
        return tilt @ p + neck
    round_ = math.tau * (wide + deep) / 2
    o = tube_cloth("sack", ring, around, along, lambda u, t: (u * round_, (1 - t) * total))
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(o.data)
    bm.free()
    back = tilt.inverted()
    tied_at = long - round(long / total * along) / along * total
    ties = {}
    for i, v in enumerate(o.data.vertices):
        p = back @ (v.co - neck)
        if abs(p.z - tied_at) < 1e-4:
            a = math.atan2(-p.y / deep, p.x / wide)
            pleat = 1 + (0.2 if roomy else 0.1) * math.sin(a * 13 + SEED)
            ties[i] = tilt @ Vector((math.cos(a) * 0.058 * pleat, -math.sin(a) * 0.061 * pleat, 0.0)) + neck
    out = drape(o, ties, [face], frames, mass=0.25, bend=0.12 if roomy else 0.35, stretch=9, pressure=cling, gap=0.0028, gravity=0.5, rough=roomy)
    press(out, face, neck, tilt, marks)
    return out


def hollows(p, marks):
    """How far into an eye (0..1) and into the mouth (0..1) the point `p` of the head is."""
    if p.y > 0.0:
        return 0.0, 0.0
    size = marks["size"]
    eye = max(math.exp(-((((p.x - marks[k].x * 1.08) / 0.0185) ** 2 + ((p.z - marks[k].z) / 0.0175) ** 2) / size ** 2) ** 1.6) for k in ("eye_l", "eye_r"))
    m = marks["mouth"]
    return eye, math.exp(-(((p.x / 0.0225) ** 2 + ((p.z - m.z + 0.01 * size) / 0.0335) ** 2) / size ** 2) ** 1.6)


def press(o, face, neck, tilt, marks):
    """Pulls the sacking on to the face, and into the eyes and the open mouth."""
    tree = BVHTree.FromObject(face, bpy.context.evaluated_depsgraph_get())
    back = tilt.inverted()
    me = o.data
    pts = [back @ (v.co - neck) for v in me.vertices]
    want, hold = [], []
    for v, p in zip(me.vertices, pts):
        hit = tree.find_nearest(v.co)
        near = back @ (hit[0] + hit[1] * 0.0035 - neck) if hit[0] else p
        # The front of the head, fading out toward the ears, the crown and the throat.
        w = min(1, max(0, (0.02 - p.y) / 0.06)) * min(1, max(0, (p.z - 0.012) / 0.022)) * min(1, max(0, (0.235 - p.z) / 0.05))
        eye, mouth = hollows(p, marks)
        q = p.lerp(near, 0.86 * w)
        q.y += w * (0.0155 * eye + 0.034 * mouth)
        want.append(q)
        hold.append(w)
    edges = [[] for _ in pts]
    for e in me.edges:
        edges[e.vertices[0]].append(e.vertices[1])
        edges[e.vertices[1]].append(e.vertices[0])
    for _ in range(3):
        want = [q.lerp(sum((want[j] for j in edges[i]), Vector()) / len(edges[i]), 0.5 * min(1, hold[i] * 2)) if edges[i] else q for i, q in enumerate(want)]
    # What the pull leaves over stays as fine puckers running to the mouth.
    for i, q in enumerate(want):
        eye, mouth = hollows(q, marks)
        if hold[i] > 0:
            a = math.atan2(q.z - marks["mouth"].z, q.x)
            far = math.hypot(q.z - marks["mouth"].z, q.x)
            q.y -= hold[i] * 0.0016 * math.sin(a * 17 + 2 * noise3(q, 30)) * math.exp(-((far - 0.038) / 0.02) ** 2)
        me.vertices[i].co = tilt @ q + neck
    me.update()


def stain_head(o, neck, tilt, marks):
    """Where breath and worse has come through: round the mouth and down, and the eyes."""
    back = tilt.inverted()
    col = o.data.color_attributes.new("stain", "FLOAT_COLOR", "POINT")
    for i, v in enumerate(o.data.vertices):
        p = back @ (v.co - neck)
        eye, mouth = hollows(p, marks)
        wet, run = max(eye * 1.5, mouth * 1.6), 0.0
        if p.y < 0.0:
            for k in ("eye_l", "eye_r"):
                if p.z < marks[k].z:
                    run = max(run, math.exp(-((p.x - marks[k].x * 1.04) / 0.0075) ** 2) * math.exp(-(marks[k].z - p.z) / 0.06))
            if p.z < marks["mouth"].z:
                run = max(run, math.exp(-(p.x / 0.021) ** 2) * 1.1)
        col.data[i].color = (min(1, wet), min(1, run), 0, 1)


def sew(name, mat, surface_o, path, every=0.0085, half=0.0075, thick=0.00115, missing=0.0):
    """Big stitches along `path` (points near the cloth), laid on it."""
    tree = BVHTree.FromObject(surface_o, bpy.context.evaluated_depsgraph_get())
    parts = []
    from shrine_craft import Batch
    b = Batch(name)
    pts = [Vector(p) for p in path]
    run = 0.0
    rng = np.random.default_rng(SEED + 4)
    for p, q in zip(pts, pts[1:]):
        step = (q - p).length
        run += step
        if run < every:
            continue
        run = 0.0
        if rng.random() < missing:
            continue
        way = (q - p).normalized()
        n = Vector((0, -1, 0)) if missing else tree.find_nearest(p)[1]
        across = way.cross(n).normalized()
        lean = way * rng.normal(0, 0.002)
        ends = []
        for s in (-1, 1):
            at = p + across * half * s * rng.uniform(0.8, 1.2) + lean * s
            e = tree.ray_cast(at, Vector((0, 1, 0))) if missing else tree.find_nearest(at)
            if e[0] is None:
                e = tree.find_nearest(at)
            ends.append(e[0] + e[1] * 0.0004)
        mid = (ends[0] + ends[1]) / 2 + n * 0.0021
        b.tube(mat, [ends[0] - n * 0.001, ends[0].lerp(mid, 0.5) + n * 0.0008, mid, ends[1].lerp(mid, 0.5) + n * 0.0008, ends[1] - n * 0.001], thick, sides=6, tile=0.05)
        parts.append(p)
    return next(iter(b.build(coll, sharp=None).values()))


class Sewn:
    """Where on a hung garment a point is that was marked when it was cut out."""

    def __init__(self, o):
        me = o.data
        me.calc_loop_triangles()
        n = len(me.vertices)
        rest = np.empty(n * 3, np.float32)
        me.attributes["rest"].data.foreach_get("vector", rest)
        self.rest = [Vector(p) for p in rest.reshape(n, 3)]
        self.now = [v.co.copy() for v in me.vertices]
        self.normal = [v.normal.copy() for v in me.vertices]
        self.tris = [tuple(t.vertices) for t in me.loop_triangles]
        self.tree = BVHTree.FromPolygons(self.rest, self.tris)

    def at(self, x, z, lift=0.0, side=-1):
        """The front of it (or with `side` 1 the back) at (x, z): (point, its normal), or None."""
        hit, _, k, _ = self.tree.ray_cast(Vector((x, side, z)), Vector((0, -side, 0)))
        if hit is None:
            return None
        a, b, c = self.tris[k]
        p = barycentric_transform(hit, self.rest[a], self.rest[b], self.rest[c], self.now[a], self.now[b], self.now[c])
        n = (self.normal[a] + self.normal[b] + self.normal[c]).normalized()
        return p + n * lift, n


def patch(name, sewn, mat, middle, size, turn, rng, every=0.0125, side=-1, open_top=False):
    """A piece of other cloth sewn on over a hole, with big uneven stitches (or a pocket, whose
    top is left open): lies in the garment's own folds."""
    from shrine_craft import Batch
    (cx, cz), (w, h) = middle, size
    c, s = math.cos(turn), math.sin(turn)
    ragged = [rng.uniform(0, 50) for _ in range(2)]

    def spot(u, v, lift):
        # Never cut quite straight.
        a = u * w / 2 * (1 + 0.05 * noise3((v * 2, ragged[0], 0), 1.0))
        b = v * h / 2 * (1 + 0.05 * noise3((u * 2, ragged[1], 0), 1.0))
        return sewn.at(cx + a * c - b * s, cz + a * s + b * c, lift, side)
    n = 22
    verts, faces, uvs = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            edge = max(abs(u), abs(v))
            puff = 0.0042 + 0.0022 * math.sin(math.pi * i / n) * math.sin(math.pi * j / n) - 0.0022 * max(0, edge - 0.86) / 0.14
            if open_top and v > 0.8:
                puff += 0.006 * (v - 0.8) / 0.2 * (1 - u * u)
            got = spot(u, v, puff)
            if got is None:
                return []
            verts.append(tuple(got[0]))
            uvs.append((cx + u * w / 2 + 3 * middle[1], cz + v * h / 2))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + 1, a + n + 2, a + n + 1) if side < 0 else (a, a + n + 1, a + n + 2, a + 1))
    o = solid(name, verts, faces)
    layer = o.data.uv_layers.new(name="UVMap")
    idx = np.empty(len(o.data.loops), np.int32)
    o.data.loops.foreach_get("vertex_index", idx)
    layer.data.foreach_set("uv", np.array(uvs, np.float32)[idx].ravel())
    t = o.modifiers.new("thick", "SOLIDIFY")
    t.thickness, t.offset = 0.002, -1
    apply_all(o)
    for p in o.data.polygons:
        p.use_smooth = True
    b = Batch(name + "_stitches")
    for (ux, vy), (dx, dy), long in (((-1, -1), (1, 0), w), ((1, -1), (0, 1), h), ((1, 1), (-1, 0), w), ((-1, 1), (0, -1), h)):
        if open_top and dx == -1:
            continue
        count = max(3, int(long / every))
        for k in range(count):
            t = (k + 0.5 + rng.uniform(-0.25, 0.25)) / count * 2
            u, v = ux + dx * t, vy + dy * t
            inward = Vector((-dy, dx))
            deep = rng.uniform(0.0065, 0.0095)
            slip = rng.normal(0, 0.12)
            a = spot(u + inward.x * deep / (w / 2) + dx * slip * 0.2, v + inward.y * deep / (h / 2) + dy * slip * 0.2, 0.0052)
            e = spot(u - inward.x * 0.0045 / (w / 2), v - inward.y * 0.0045 / (h / 2), 0.0012)
            if a is None or e is None:
                continue
            m = (a[0] + e[0]) / 2 + a[1] * 0.0024
            b.tube(thread_m, [a[0] - a[1] * 0.003, a[0], m, e[0], e[0] - e[1] * 0.003], 0.00085, sides=6, tile=0.05)
    return [o, *b.build(coll, sharp=None).values()]


def button(name, sewn, z, rng, gone=False):
    """A round button on the front, sewn through its middle; `gone` leaves only the thread."""
    from shrine_craft import Batch
    got = sewn.at(rng.uniform(-0.0015, 0.0015), z, 0.0034)
    if got is None:
        return []
    p, n = got
    x = n.orthogonal().normalized()
    y = n.cross(x)
    b = Batch(name)
    if not gone:
        around = 20
        rows = [(0.0, 0.0009), (0.0036, 0.0009), (0.0046, 0.0022), (0.0062, 0.0022), (0.0068, 0.0012), (0.0066, -0.0012)]
        verts, faces, uvs = [], [], []
        for rad, up in rows:
            for k in range(around):
                a = math.tau * k / around
                verts.append(tuple(p + (x * math.cos(a) + y * math.sin(a)) * rad + n * up))
                uvs.append((rad * math.cos(a), rad * math.sin(a)))
        for j in range(len(rows) - 1):
            for k in range(around):
                q = (k + 1) % around
                faces.append((j * around + k, (j + 1) * around + k, (j + 1) * around + q, j * around + q))
        b.add(bone_m, verts, faces, uvs)
    for d in ((x + y).normalized(), (x - y).normalized()):
        b.tube(stitch_m, [p - d * 0.0026, p - d * 0.0018 + n * 0.0018, p + d * 0.0018 + n * 0.0018, p + d * 0.0026], 0.0006, sides=5, tile=0.05)
    if gone:
        end = p + n * 0.004
        b.tube(stitch_m, [p, end, end + Vector((0.004, -0.002, -0.012)), end + Vector((0.001, 0, -0.026))], 0.0006, sides=5, tile=0.05)
    return list(b.build(coll, sharp=None).values())


def marked(o, forward=0.0):
    """Keeps where every point of a garment is before it is hung: `rest`."""
    co = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", co)
    co[1::3] -= forward
    o.data.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", co)
    return o


def ironed(o, times, keep=()):
    """Takes the small ripples out of a hung cloth that is finer than its own weight can fold."""
    pin = o.vertex_groups.new(name="free")
    pin.add([i for i in range(len(o.data.vertices)) if i not in keep], 1.0, "REPLACE")
    m = o.modifiers.new("iron", "SMOOTH")
    m.factor, m.iterations, m.vertex_group = 0.5, times, "free"
    apply_all(o)
    return o


# ------------------------------------------------------------------ putting one together
def join(name, objects):
    """One object; every part keeps its own surface."""
    for o in objects:
        if o.data.shape_keys:
            o.shape_key_clear()
    alone(*objects)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    return o


def wear(o, mat):
    o.data.materials.clear()
    o.data.materials.append(mat)
    return o


def look_at(tag, objects, views, lights=((-0.9, -1.7, 1.1, 330),), res=(620, 740)):
    """Pictures to judge it by, lit as the game does: one warm lamp and a little blue night."""
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o not in objects
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 1, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.012
    scene.view_settings.view_transform = "AgX"
    for x, y, z, power in lights:
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
        lamp.data.energy, lamp.data.shadow_soft_size, lamp.data.color = power, 0.03, (1, 0.68, 0.38)
        lamp.location = (x, y, z)
        coll.objects.link(lamp)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    coll.objects.link(cam)
    scene.camera = cam
    for name, eye, at, lens in views:
        cam.location, cam.data.lens = eye, lens
        cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(LOOK, f"tm_{WHO}_{tag}_{name}.png")
        bpy.ops.render.render(write_still=True)


def write(objects):
    alone(*objects)
    path = os.path.join(OUT, f"ting_mong_{WHO}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_tangents=False,
                              export_animations=False, export_image_format="AUTO", export_image_quality=94, export_vertex_color="NONE")
    print("wrote", path, os.path.getsize(path))


# ------------------------------------------------------------------ the four of them
GROWN = [("universal-male-old-averagemuscle-minweight.target", 1.0), ("asian-male-old.target", 1.0), ("mouth-open.target.gz", 1.25)]
POSES = {
    # (how the head hangs: nod, lean, turn), then each arm: shoulder, elbow, wrist.
    "man": dict(tall=1.66, lift=0.13, head=(0.34, 0.16, 0.05),
                arms=[[(0.165, 0.0, 1.43), (0.275, -0.02, 1.12), (0.262, -0.075, 0.74)],
                      [(-0.165, 0.0, 1.43), (-0.262, 0.015, 1.13), (-0.29, -0.03, 0.8)]]),
    "hat": dict(tall=1.7, lift=0.13, head=(0.2, -0.22, 0.0),
                arms=[[(0.165, 0.01, 1.45), (0.4, 0.03, 1.4), (0.62, 0.02, 1.3)],
                      [(-0.165, 0.01, 1.45), (-0.4, 0.03, 1.47), (-0.64, 0.0, 1.47)]]),
    "woman": dict(tall=1.56, lift=0.12, head=(0.46, 0.06, -0.12),
                  arms=[[(0.15, 0.0, 1.335), (0.235, -0.075, 1.09), (0.045, -0.235, 1.0)],
                        [(-0.15, 0.0, 1.335), (-0.225, -0.085, 1.07), (-0.035, -0.25, 1.015)]]),
}


def tilted(nod, lean, turn):
    return Matrix.Rotation(turn, 3, "Z") @ Matrix.Rotation(lean, 3, "Y") @ Matrix.Rotation(nod, 3, "X")


def shapes(tall, lift, targets=GROWN):
    v, f, marks = human(targets)
    grow = tall / v[:, 2].max()
    v = v * grow
    v[:, 2] += lift
    # The neck: where it is thinnest, between the chin and the shoulders.
    best = None
    for z in np.arange(0.80, 0.90, 0.004) * tall + lift:
        ring = v[(np.abs(v[:, 2] - z) < 0.012) & (np.abs(v[:, 0]) < 0.14)]
        if len(ring) > 12:
            w = np.ptp(ring[:, 0])
            if best is None or w < best[0]:
                best = (w, z, ring[:, 1].mean())
    # Tied a little lower than that, to leave the whole of the open jaw clear.
    neck = Vector((0, best[2] + 0.006, best[1] - 0.032 * tall / 1.66))
    marks = {k: Vector(p * grow) + Vector((0, 0, lift)) - neck for k, p in marks.items()}
    marks["size"] = tall / 1.66
    marks["mouth"] = Vector((0, marks["eye_l"].y, marks["eye_l"].z - 0.064 * tall / 1.66))
    print("neck", best, "top", v[:, 2].max(), {k: [round(n, 3) for n in p] for k, p in marks.items() if k != "size"})
    return v, f, neck, marks


def limb(points, radii, sides=14):
    pts = [Vector(p) for p in points]
    fine, rad = [], []
    for k in range(25):
        t = k / 24
        p = (pts[0] * (1 - t) + pts[1] * t) * (1 - t) + (pts[1] * (1 - t) + pts[2] * t) * t
        # Passes by the elbow, not only near it.
        p = p.lerp(pts[1], 0.5 * math.sin(math.pi * t) ** 3)
        fine.append(p)
        rad.append(radii[0] + (radii[1] - radii[0]) * t)
    return fine, rad


def stuffed_body(v, f, arms, low, neck, thin=0.16):
    """Torso and arms, as one stuffed thing down to height `low`."""
    made = [slab(whole(v, f), [((0, 0, low), (0, 0, -1)), ((0, 0, neck.z + 0.06), (0, 0, 1)), ((thin, 0, 0), (1, 0, 0)), ((-thin, 0, 0), (-1, 0, 0))])]
    for arm in arms:
        pts, rad = limb(arm, (0.056, 0.033))
        made.append(tube("arm", None or HELPER, pts, rad, 14))
    for o in made:
        closed(o)
    return stuffed("stuffed", join("stuffed", made), 0.011, 5, 0.004)


def boxed(o, scale=1.0):
    """UVs in metres, each face from the side it looks to."""
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    layer = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal
        axis = max(range(3), key=lambda i: abs(n[i]))
        a, b = ((1, 2), (0, 2), (0, 1))[axis]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            layer.data[li].uv = (c[a] * scale, c[b] * scale)


def garment(body, arms, neck, hem, waist, grow=0.016, voxel=0.0105, cuff=0.04):
    """A loose shirt cut to fit over `body`: open at neck, cuffs and hem."""
    o = body.copy()
    o.data = body.data.copy()
    o.name = "shirt"
    o.modifiers.clear()
    coll.objects.link(o)
    d = o.modifiers.new("d", "DISPLACE")
    d.strength, d.mid_level = grow, 0.0
    m = o.modifiers.new("r", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel if not QUICK else voxel * 1.4
    s = o.modifiers.new("s", "SMOOTH")
    s.iterations = 3
    apply_all(o)
    ends = [(Vector(a[2]), (Vector(a[2]) - Vector(a[1])).normalized()) for a in arms]
    lines = [limb(a, (0, 0))[0] for a in arms]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z > neck.z - 0.012 and abs(c.x) < 0.12 or c.z < hem and min((c - p).length for line in lines for p in line) > 0.085:
            gone.append(f)
        else:
            k = min(range(len(lines)), key=lambda n: min((c - p).length for p in lines[n]))
            e, w = ends[k]
            if (c - e).dot(w) > -cuff and (c - e).length < 0.13:
                gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    boxed(o)
    marked(o, BODY_Y)
    ties = {}
    count = {}
    for p in o.data.polygons:
        for k in p.edge_keys:
            count[k] = count.get(k, 0) + 1
    rim = {i for k, n in count.items() if n == 1 for i in k}
    for i, vert in enumerate(o.data.vertices):
        c = vert.co
        if i in rim and c.z > neck.z - 0.09 and abs(c.x) < 0.14:
            out = Vector((c.x - neck.x, c.y - neck.y, 0)).normalized()
            ties[i] = Vector((neck.x, neck.y, neck.z - 0.015)) + out * 0.07
            continue
        near = ends[min(range(len(lines)), key=lambda n: min((c - p).length for p in lines[n]))]
        if i in rim and (c - near[0]).length < 0.1 and (c - near[0]).cross(near[1]).length < 0.085:
            on = near[0] + near[1] * (c - near[0]).dot(near[1])
            ties[i] = on + (c - on).normalized() * 0.034
            continue
        if waist and abs(c.z - waist) < voxel * 0.62 and abs(c.x) < 0.2 and min((c - e[0]).length for e in ends) > 0.1:
            mid = Vector((0, BODY_Y, c.z))
            ties[i] = mid + (c - mid) * WAISTED
    return o, ties


def skirt(top, bottom, r_top, flare, pleats=11, depth=0.1, around=150, along=96, centre_y=0.0):
    """A sarong: more cloth than the waist needs, gathered under the cord."""
    if QUICK:
        around, along = 104, 64

    def ring(a, t):
        r = 1 + flare * t
        w = 1 + depth * math.sin(a * pleats + SEED) * (0.3 + 0.7 * t)
        return (math.cos(a) * r_top[0] * r * w, centre_y + math.sin(a) * r_top[1] * r * w, top - (top - bottom) * t)
    size = math.tau * (r_top[0] + r_top[1]) / 2 * (1 + flare)
    o = tube_cloth("skirt", ring, around, along, lambda u, t: (u * size, (1 - t) * (top - bottom)))
    marked(o, centre_y)
    ties = {}
    for i in range(around):
        a = math.tau * i / around
        w = 0.93 + 0.055 * math.sin(a * pleats + SEED)
        ties[i] = Vector((math.cos(a) * r_top[0] * w, centre_y + math.sin(a) * r_top[1] * w, top))
    return o, ties


HELPER = bpy.data.materials.new("helper")
SKULL = (0.114, 0.134, 0.247)
twine_m = twine()
hessian_m = surface("M_sacking", sacking)
krama_m = surface("M_krama", krama)
white_m = surface("M_white", white)
stake_m = surface("M_stake", stake)
bone_m = surface("M_bone", bone)
thread_m = surface("M_thread", thread)
other_m = surface("M_other", shirt((0.2, 0.15, 0.095), SEED + 3, False))
leaf_m = surface("M_leaf", palm_leaf)
stitch_m = surface("M_stitch", stitch)
SHIRT = {"man": (0.052, 0.06, 0.088), "hat": (0.34, 0.3, 0.23), "woman": (0.13, 0.034, 0.03), "offering": (1, 1, 1)}[WHO]
shirt_m = surface("M_shirt", shirt(SHIRT, SEED))
BODY_Y, WAISTED = 0.0, 0.84


def twigs(at, way, rng, long=0.24):
    """Fingers, of twigs."""
    made = []
    at, way = Vector(at), Vector(way).normalized()
    side = way.cross(Vector((0, 1, 0.2))).normalized()
    for k in range(5):
        f = (k - 2) / 2
        n = long * (1 - 0.26 * abs(f - 0.1)) * rng.uniform(0.88, 1.12) * (0.62 if k == 0 else 1)
        d = (way + side * f * 0.42 + Vector((0, -0.12, 0)) * rng.uniform(0.2, 1.4)).normalized()
        p = at - way * 0.07 + side * f * 0.013
        pts, rad = [p.copy()], [0.0072]
        for j in range(1, 16):
            t = j / 15
            kink = 0.5 * math.exp(-((t - 0.42) / 0.07) ** 2) + 0.4 * math.exp(-((t - 0.7) / 0.06) ** 2)
            d = (d + Vector((0, -0.22, -0.16)) * kink * 0.5 + Vector(rng.normal(0, 0.045, 3))).normalized()
            p = p + d * n / 15
            pts.append(p.copy())
            rad.append((0.0072 - 0.0049 * t) * (1 + 0.5 * kink) * rng.uniform(0.9, 1.1))
        made.append(tube("twig", stake_m, pts, rad, 8, 1.0))
    return made


def palm_hat(neck, tilt):
    """A wide hat of palm leaf, broken down on one side, pulled low."""
    r, high = 0.235, 0.15
    top = 0.262

    def ring(a, t):
        rr = 0.012 + (r - 0.012) * t
        z = top + 0.02 - high * t ** 1.18
        z += 0.009 * math.sin(a * 3 + 1) * t + 0.004 * math.sin(a * 41) * t
        z -= 0.075 * t * t * max(0.0, math.cos(a - 2.2)) ** 3
        tear = 1 - 0.1 * max(0.0, noise3((math.cos(a) * 2.4, math.sin(a) * 2.4, 3), 2.0)) * t * 2
        return tilt @ Vector((math.cos(a) * rr * tear, math.sin(a) * rr * tear - 0.012, z)) + neck
    o = tube_cloth("hat", ring, 150, 26, lambda u, t: (u * 1.1, t * 0.3))
    s = o.modifiers.new("t", "SOLIDIFY")
    s.thickness = 0.006
    apply_all(o)
    for p in o.data.polygons:
        p.use_smooth = True
    return wear(o, leaf_m)


def grown():
    """One of the watchers: (body parts, head parts, straw, neck)."""
    global BODY_Y
    pose = POSES[WHO]
    rng = np.random.default_rng(SEED + 1)
    v, f, neck, marks = shapes(pose["tall"], pose["lift"])
    tilt = tilted(*pose["head"])
    crotch = pose["lift"] + pose["tall"] * 0.49
    waist = pose["lift"] + pose["tall"] * 0.6
    BODY_Y = neck.y * 0.5
    body = stuffed_body(v, f, pose["arms"], crotch - 0.05, neck)
    legs = slab(whole(v, f), [((0, 0, waist + 0.02), (0, 0, 1)), ((0, 0, 0.3), (0, 0, -1)), ((0.2, 0, 0), (1, 0, 0)), ((-0.2, 0, 0), (-1, 0, 0))])
    legs = stuffed("legs", legs, 0.014, 6, 0.0)
    top, ties = garment(body, pose["arms"], neck, crotch - 0.02, waist, voxel=0.0088)
    top = drape(top, ties, [body], 80, mass=0.3, bend=0.22, stretch=11, gap=0.0035, slack=0.075)
    ironed(top, 1)
    low, ties = skirt(waist + 0.012, 0.36 + (0.1 if WHO == "man" else 0), (0.142, 0.108), 0.5, centre_y=BODY_Y)
    low = drape(low, ties, [legs], 84, mass=0.42, bend=0.7, stretch=13, gap=0.005)
    ironed(low, 6)
    shirt_at, skirt_at = Sewn(top), Sewn(low)
    hole = float(RNG.uniform(0, 50))

    def eaten(p, u):
        big = noise3(p, 7, hole) + 0.5 * noise3(p, 19, hole)
        hem = 0.075 * max(0, 0.6 - (p.z - 0.36) / 0.24) * (1 + 2.2 * noise3((p.x, p.y, 0), 26, hole) + 2 * noise3((p.x, p.y, 0), 9, hole))
        return big > 0.9 or p.z < 0.36 + hem or p.z > crotch + 0.1

    fray(low, eaten)
    sleeves = [q for a in pose["arms"] for q in limb(a, (0, 0))[0]]
    fray(top, lambda p, u: noise3(p, 8, hole + 9) + 0.55 * noise3(p, 21, hole + 4) > 0.8
         or (p.z < crotch + 0.015 + 0.05 * noise3((p.x, p.y, 0), 17, hole) and min((p - q).length for q in sleeves) > 0.095))
    wear(top, shirt_m)
    wear(low, krama_m)
    back = neck.y + 0.105
    cords = [wound("belt", (0, BODY_Y, waist), lambda a: 0.0965 + 0.034 * abs(math.cos(a)) + 0.012, 3, 0.0042, 0.011, 0.24)]
    mended = {
        # (where, how big, turned how far, of what): the shirt's, then the skirt's.
        "man": ([((-0.092, neck.z - 0.33), (0.105, 0.088), 0.12, krama_m), ((0.1, waist + 0.075), (0.075, 0.09), -0.2, other_m)], [((0.055, 0.68), (0.1, 0.085), 0.16, shirt_m)]),
        "hat": ([((-0.085, neck.z - 0.27), (0.09, 0.1), -0.15, other_m)], [((-0.05, 0.62), (0.11, 0.09), 0.2, shirt_m)]),
        "woman": ([((0.075, neck.z - 0.16), (0.075, 0.07), 0.22, krama_m)], [((0.05, 0.55), (0.1, 0.1), -0.14, other_m)]),
    }[WHO]
    sewn_on = []
    for garment_at, pieces in zip((shirt_at, skirt_at), mended):
        for k, (middle, size, turn, cloth) in enumerate(pieces):
            made = patch(f"patch{k}", garment_at, cloth, middle, size, turn, rng)
            if made:
                wear(made[0], cloth)
                sewn_on += made
    if WHO == "man":
        made = patch("pocket", shirt_at, shirt_m, (0.083, neck.z - 0.2), (0.088, 0.1), 0.03, rng, 0.007, open_top=True)
        if made:
            wear(made[0], shirt_m)
            sewn_on += made
    for k, z in enumerate(np.arange(neck.z - 0.085, crotch + 0.06, -0.082)):
        if abs(z - waist) > 0.03:
            sewn_on += button(f"button{k}", shirt_at, float(z), rng, gone=k == 2)
    parts = [top, low, *sewn_on,
             pole("post", stake_m, (0.012, back + 0.02, -0.32), (-0.008, back - 0.045, neck.z + 0.2), 0.034, 0.024)]
    if WHO == "hat":
        a, b = pose["arms"][0][2], pose["arms"][1][2]
        parts.append(pole("bar", stake_m, (a[0] + 0.1, 0.05, a[2] + 0.01), (b[0] - 0.12, 0.045, b[2] + 0.03), 0.022, 0.017, 0.02))
    bunches = [((0, BODY_Y, 0.6), (0, 0, -1), 0.24, 0.36, 0.105)] * 2
    for arm in pose["arms"]:
        e, w = Vector(arm[2]), (Vector(arm[2]) - Vector(arm[1])).normalized()
        if WHO == "hat":
            w = (w + Vector((0, -0.25, -1.1))).normalized()
        parts += twigs(e, w, rng, 0.27 if WHO == "man" else 0.22)
        bunches.append((tuple(e), tuple(w), 0.2, 0.17, 0.031))
        cords.append(wound("cuff", e - w * 0.03, 0.041, 3, 0.0028, 0.006, 0.07, w))
    bunches += [((neck.x, neck.y - 0.02, neck.z - 0.02), (0, -0.7, 0.35), 0.6, 0.16, 0.05)]
    if WHO == "woman":
        # Her hands are tied, in front of her.
        mid = (Vector(pose["arms"][0][2]) + Vector(pose["arms"][1][2])) / 2
        cords.append(wound("bound", mid, lambda a: 0.05 + 0.022 * abs(math.cos(a)), 4, 0.0034, 0.009, 0.3))

    face = head_shape(v, f, neck, tilt)
    sack = sack_head(face, neck, tilt, SKULL, marks, roomy=WHO != "hat")
    stain_head(sack, neck, tilt, marks)
    s = sack.modifiers.new("sub", "SUBSURF")
    s.levels = s.render_levels = 1
    apply_all(sack)
    for p in sack.data.polygons:
        p.use_smooth = True
    wear(sack, hessian_m)
    head = [sack]
    cords.append(wound("collar", neck, 0.0665, 5, 0.0036, 0.0072, 0.2))
    if WHO != "hat":
        # The mouth was sewn up once. It has come open.
        line = [tilt @ Vector((x, -0.2, marks["mouth"].z - 0.004 + 0.006 * math.cos(x * 60))) + neck for x in np.linspace(-0.046, 0.046, 80)]
        head.append(sew("stitches", stitch_m, sack, line, 0.0105, 0.036, 0.0013, 0.4))
        # And a tear over one eye, drawn together again.
        s = 1 if WHO == "man" else -1
        tear = [tilt @ Vector((s * (0.026 + 0.03 * t + 0.005 * math.sin(t * 5)), -0.2, marks["eye_l"].z + 0.06 + 0.062 * t)) + neck for t in np.linspace(0, 1, 70)]
        head.append(sew("tear", thread_m, sack, tear, 0.0085, 0.0095, 0.0011, 0.12))
    else:
        head.append(palm_hat(neck, tilt))
    seam = [tilt @ Vector((math.cos(a) * 0.118, -0.002, SKULL[2] + 0.008)) + neck for a in np.linspace(0.1, math.pi - 0.1, 90)]
    head.append(sew("seam", stitch_m, sack, seam, 0.012, 0.006, 0.0009))
    for o in (face, body, legs):
        bpy.data.objects.remove(o, do_unlink=True)
    return parts, head, cords, straw("straw", bunches, 100, rng), neck


if WHO in POSES:
    body_parts, head_parts, cords, loose, neck = grown()
    body, head = join("body", body_parts), join("head", head_parts)
    straw_m = plain_material("M_ting_mong_straw", scan_crop("T_ting_mong_straw_BC", "reed_roof_04", (0.1, 0.1, 0.6, 0.6), (256, 512), (0.66, 0.56, 0.4)))
    loose = join("loose", [wear(loose, straw_m), *cords])
    if LOOK:
        z = neck.z
        look_at("high", [body, head, loose], [
            ("whole", (0.55, -2.9, 1.25), (0, 0, 0.98), 38),
            ("face", (0.16, -0.78, z + 0.06), (0, 0, z + 0.1), 50),
            ("side", (-1.5, -1.5, 1.5), (0, 0, 1.25), 40)])
        if "--only-look" in ARGS:
            sys.exit(0)
    low_body = bake(body, 16000, 1024 if QUICK else 2048, LIGHT, "ting_mong", 0.01, 0.03)
    low_head = bake(head, 7000, 1024 if QUICK else 2048, LIGHT, "ting_mong", 0.006, 0.018)
    low_body.name, low_head.name = f"ting_mong_{WHO}_body", f"ting_mong_{WHO}_head"
    loose.name = f"ting_mong_{WHO}_straw"
    for o in (body, head):
        bpy.data.objects.remove(o, do_unlink=True)
    # The head turns about the neck.
    low_head.data.transform(Matrix.Translation(-neck))
    low_head.location = neck
    if LOOK:
        look_at("low", [low_body, low_head, loose], [("whole", (0.55, -2.9, 1.25), (0, 0, 0.98), 38), ("face", (0.16, -0.78, neck.z + 0.06), (0, 0, neck.z + 0.1), 50)])
    write([low_body, low_head, loose])


# ------------------------------------------------------------------ the small one
def oval(points, radii, sides=16, flatten=0.8):
    from shrine_craft import Batch
    b = Batch("oval")
    fine, rad = [], []
    for k in range(25):
        t = k / 24 * (len(points) - 1)
        i = min(int(t), len(points) - 2)
        fine.append(Vector(points[i]).lerp(Vector(points[i + 1]), t - i))
        rad.append(radii[i] + (radii[i + 1] - radii[i]) * (t - i))
    b.tube(HELPER, fine, rad, sides=sides, cap_end=True, flatten=flatten)
    return next(iter(b.build(coll, sharp=None).values()))


def hair(neck, tilt, chest, rng, long, floor):
    """Long black hair over the face and the shoulders, in locks: strips of a cut-out picture."""
    verts, faces, uvs = [], [], []
    wide, deep, top = SKULL[0] * 0.92, SKULL[1] * 0.92, SKULL[2] * 1.04
    mid = Vector((0, 0, top * 0.56))
    steps = 15
    for k in range(112):
        layer = k % 3
        a = math.tau * (k * 0.61803) + rng.normal(0, 0.05)
        front = max(0.0, -math.sin(a))
        # One narrow parting, off to a side, where a little of the sacking shows.
        if abs((a + math.pi / 2 - 0.3 + math.pi) % math.tau - math.pi) < 0.11:
            continue
        length = long * rng.uniform(0.72, 1.08) * (1 - 0.14 * front)
        half = rng.uniform(0.02, 0.033)
        lift = 1.07 + 0.035 * layer
        u0 = (k % 4) / 4
        swing = rng.normal(0, 0.035)
        head_part = 0.36
        prev = None
        for j in range(steps + 1):
            t = j / steps
            over = min(1.0, t / head_part)
            polar = -0.4 + 2.04 * over
            d = Vector((math.cos(a) * math.sin(polar) * wide, math.sin(a) * math.sin(polar) * deep, math.cos(polar) * top * 0.5 + 0.014 * math.exp(-(polar / 0.5) ** 2)))
            p = tilt @ (mid + d * lift) + neck
            if t > head_part:
                fall = (t - head_part) / (1 - head_part)
                p.z -= fall * length
                p.x += swing * fall + 0.012 * math.sin(fall * 5 + k)
                # It lies on the chest and the shoulders.
                r = math.hypot(p.x / chest[0], (p.y - chest[2]) / chest[1])
                if p.z < neck.z and r < 1.0 + 0.04 * layer:
                    grow = (1.0 + 0.04 * layer) / max(r, 0.2)
                    ease = min(1, (neck.z - p.z) / 0.05)
                    p.x += (p.x * grow - p.x) * ease
                    p.y += ((p.y - chest[2]) * grow + chest[2] - p.y) * ease
                p.z = max(p.z, floor + 0.004 * layer)
            out = Vector((math.cos(a), math.sin(a), 0.25)).normalized()
            side = Vector((-math.sin(a), math.cos(a), 0)) * half * (1 - 0.35 * t) * min(1.0, 0.3 + t * 4)
            for s in (-1, 1):
                verts.append(tuple(p + side * s + out * (0.004 * (1 - abs(s)))))
                uvs.append((u0 + (0.25 if s > 0 else 0.0), 1 - t))
            if prev is not None:
                faces.append((prev, prev + 2, prev + 3, prev + 1))
            prev = len(verts) - 2
    me = bpy.data.meshes.new("hair")
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name="UVMap")
    idx = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", idx)
    layer.data.foreach_set("uv", np.array(uvs, np.float32)[idx].ravel())
    for q in me.polygons:
        q.use_smooth = True
    # Lit as one head of hair, not as so many strips.
    me.normals_split_custom_set_from_vertices([tuple((Vector((p[0] - neck.x, p[1] - neck.y, 0.06)) + Vector(((i * 37 % 11 - 5) * 0.004, 0, 0))).normalized()) for i, p in enumerate(verts)])
    o = bpy.data.objects.new("hair", me)
    coll.objects.link(o)
    return o


def offering(sits):
    """A doll of straw as big as a child, in a white dress, with real hair."""
    global BODY_Y
    rng = np.random.default_rng(SEED + (1 if sits else 2))
    v, f, neck0, marks = shapes(1.36, 0.0, [("universal-male-old-averagemuscle-minweight.target", 0.6), ("mouth-open.target.gz", 1.1)])
    up = 0.0 if sits else 0.56
    neck = Vector((0, 0.02, 0.5 + up))
    tilt = tilted(0.5 if sits else 0.42, 0.13 if sits else -0.2, 0.0)
    v = v + np.array(neck - neck0)
    arms = [[(s * 0.105, 0.03, 0.445 + up), (s * 0.172, -0.035 if sits else 0.0, 0.27 + up), (s * 0.034, -0.215 if sits else -0.16, 0.19 + up if sits else 0.16 + up)] for s in (1, -1)]
    body = [oval([(0, 0.05, 0.02 + up), (0, 0.05, 0.14 + up), (0, 0.035, 0.36 + up), (0, 0.03, 0.46 + up), tuple(neck)], [0.085, 0.1, 0.088, 0.1, 0.045], flatten=0.78)]
    for arm in arms:
        pts, rad = limb(arm, (0.04, 0.026))
        body.append(tube("arm", HELPER, pts, rad, 14))
    if sits:
        for s in (1, -1):
            body.append(oval([(s * 0.05, 0.03, 0.075), (s * 0.15, -0.2, 0.085), (s * 0.02, -0.16, 0.045)], [0.07, 0.056, 0.04], flatten=1.0))
    else:
        body.append(oval([(0, 0.05, up + 0.04), (0, 0.045, 0.3)], [0.095, 0.07], flatten=0.8))
    for o in body:
        closed(o)
    trunk = [o.copy() for o in (body[0], *body[3:])]
    for o in trunk:
        o.data = o.data.copy()
        coll.objects.link(o)
    trunk = stuffed("trunk", join("trunk", trunk), 0.009, 5, 0.0)
    body = stuffed("stuffed", join("stuffed", body), 0.009, 5, 0.003)
    BODY_Y = 0.045
    waist = 0.3 + up
    top, ties = garment(body, arms, neck, waist - 0.03, waist, grow=0.015, voxel=0.0085, cuff=0.03)
    top = drape(top, ties, [body], 64, mass=0.2, bend=0.3, stretch=10, gap=0.003, slack=0.08)
    body.modifiers.clear()
    solids = [trunk]
    if sits:
        seat = solid("seat", [(-0.6, -0.6, 0), (0.6, -0.6, 0), (0.6, 0.6, 0), (-0.6, 0.6, 0)], [(0, 1, 2, 3)])
        solids.append(seat)
        around, along = (132, 46) if not QUICK else (104, 34)

        def ring(a, t):
            r = 1 + 3.1 * t
            w = 1 + 0.085 * math.sin(a * 10 + 1) * (0.25 + 0.75 * t)
            return (math.cos(a) * 0.108 * r * w, 0.045 - 0.075 * t + math.sin(a) * 0.092 * r * w, waist + 0.004 - 0.075 * t)
        low = tube_cloth("gown", ring, around, along, lambda u, t: (u * 1.9, (1 - t) * 0.36))
        ties = {i: Vector((math.cos(math.tau * i / around) * 0.102, 0.045 + math.sin(math.tau * i / around) * 0.085, waist + 0.004)) for i in range(around)}
        low = drape(low, ties, solids, 62, mass=0.24, bend=0.2, stretch=10, gap=0.0026)
        if "--debug" in ARGS:
            look_at("gown", [low, trunk], [("a", (1.2, -1.4, 0.9), (0, 0, 0.15), 50), ("b", (0.0, -1.6, 0.3), (0, 0, 0.15), 50)], ((-0.7, -1.3, 0.9, 150),))
            sys.exit(0)
        print("gown", [round(f(q.co[k] for q in low.data.vertices), 2) for k in range(3) for f in (min, max)])
    else:
        low, ties = skirt(waist + 0.004, 0.13, (0.106, 0.09), 0.85, pleats=10, centre_y=0.045)
        low = drape(low, ties, solids, 70, mass=0.22, bend=0.25, stretch=10, gap=0.004)
    hole = float(rng.uniform(0, 50))
    fray(low, lambda p, u: noise3(p, 9, hole) + 0.5 * noise3(p, 23, hole) > 0.95 or (not sits and p.z < 0.2 + 0.05 * noise3((p.x, p.y, 0), 20, hole) + 0.05 * noise3((p.x, p.y, 0), 7, hole)))
    fray(top, lambda p, u: noise3(p, 9, hole + 9) + 0.5 * noise3(p, 24, hole) > 0.92)
    for o in (top, low):
        col = o.data.color_attributes.new("stain", "FLOAT_COLOR", "POINT")
        for i, q in enumerate(o.data.vertices):
            # From the neck of it downward, as if the mouth had run.
            d = math.exp(-((q.co.x - 0.01) / 0.05) ** 2) * min(1, max(0, (q.co.z - up - 0.16) / 0.2)) * (1 if q.co.y < 0.03 else 0)
            col.data[i].color = (min(1, d * 1.15), 0, 0, 1)
        wear(o, white_m)
    parts = [top, low]
    cords = [wound("belt", (0, 0.045, waist), lambda a: 0.1 + 0.014 * abs(math.cos(a)), 3, 0.0031, 0.008, 0.2)]
    mid = (Vector(arms[0][2]) + Vector(arms[1][2])) / 2
    cords.append(wound("bound", mid, lambda a: 0.042 + 0.022 * abs(math.cos(a)), 5, 0.0028, 0.007, 0.24))
    bunches = []
    for arm in arms:
        e, w = Vector(arm[2]), (Vector(arm[2]) - Vector(arm[1])).normalized()
        w = (w + Vector((0, -0.6, -0.5))).normalized()
        parts += twigs(e, w, rng, 0.115)
        bunches.append((tuple(e), tuple(w), 0.25, 0.08, 0.018))
    if not sits:
        parts.append(pole("post", stake_m, (0.0, 0.06, -0.3), (0.0, 0.05, 0.7), 0.022, 0.016))
        bunches.append(((0, 0.045, 0.28), (0, 0, -1), 0.3, 0.2, 0.06))
    face = head_shape(v, f, neck, tilt)
    sack = sack_head(face, neck, tilt, SKULL, marks, frames=48)
    stain_head(sack, neck, tilt, marks)
    m = sack.modifiers.new("sub", "SUBSURF")
    m.levels = m.render_levels = 1
    apply_all(sack)
    for p in sack.data.polygons:
        p.use_smooth = True
    wear(sack, hessian_m)
    head = [sack]
    cords.append(wound("collar", neck, 0.054, 4, 0.003, 0.0065, 0.14))
    lock = hair(neck, tilt, (0.135, 0.125, 0.03), rng, 0.4 if sits else 0.5, 0.012)
    for o in [face, body, *solids]:
        bpy.data.objects.remove(o, do_unlink=True)
    return parts, head, cords, straw("straw", bunches, 60, rng), lock, neck


if WHO == "offering":
    SKULL = (0.094, 0.11, 0.206)
    hair_m = plain_material("M_ting_mong_hair", hair_picture("T_ting_mong_hair_BC"), 0.62, alpha=True)
    straw_m = plain_material("M_ting_mong_straw", scan_crop("T_ting_mong_straw_BC", "reed_roof_04", (0.1, 0.1, 0.6, 0.6), (256, 512), (0.66, 0.56, 0.4)))
    done = []
    for pose in ("sitting", "standing"):
        if "--sitting" in ARGS and pose != "sitting":
            continue
        body_parts, head_parts, cords, loose, lock, neck = offering(pose == "sitting")
        body, head = join("body", body_parts), join("head", head_parts)
        loose = join("loose", [wear(loose, straw_m), *cords])
        wear(lock, hair_m)
        if LOOK:
            z = neck.z
            look_at(f"{pose}_high", [body, head, loose, lock], [
                ("whole", (0.3, -1.75, z + 0.25), (0, 0, z * 0.6 + 0.08), 42),
                ("face", (0.12, -0.72, z + 0.12), (0, -0.02, z + 0.06), 50)], ((-0.7, -1.3, z + 0.3, 150),))
        if "--only-look" in ARGS:
            for o in (body, head, loose, lock):
                o.hide_render = True
            continue
        made = [bake(body, 9000, 1024 if QUICK else 2048, LIGHT, "ting_mong", 0.008, 0.024), bake(head, 4500, 1024, LIGHT, "ting_mong", 0.005, 0.015)]
        for o, part in zip(made + [loose, lock], ("body", "head", "straw", "hair")):
            o.name = f"ting_mong_offering_{pose}_{part}"
        for o in (body, head):
            bpy.data.objects.remove(o, do_unlink=True)
        for o in (made[1], lock):
            o.data.transform(Matrix.Translation(-neck))
            o.location = neck
        done += made + [loose, lock]
    if done:
        if LOOK:
            look_at("low", done[:4], [("whole", (0.3, -1.75, 0.75), (0, 0, 0.38), 42)], ((-0.7, -1.3, 0.8, 150),))
        write(done)
