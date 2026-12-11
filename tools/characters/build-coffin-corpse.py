"""Uncle Sok in his coffin: the supplied shrouded corpse, draped over a real body.

Usage:
    blender -b --factory-startup --python-exit-code 1 -P tools/characters/build-coffin-corpse.py
    npm run assets -- ep1/sok_shrouded

Source: art-source/library/scans/shrouded_corpse_source.glb ("Corpse" by Daniel Yang,
CC-BY-NC 4.0: a release blocker, see docs/production/asset-tracker.csv). Its sheet, its UVs and its
stained textures are kept; the trolley it lay on is not. The sheet is laid again over the
anatomical body of sok_corpse.glb, in the coffin's inside width, once for each of the five
saved poses: at rest, the head turned, a hand pushed up, half risen, and sitting up.
Nothing lies on the sheet (the user, December 2026: no flower on the body).
"""
import json
import math
import os
import struct
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHEET = os.path.join(ROOT, "art-source/library/scans/shrouded_corpse_source.glb")
BODY = os.path.join(ROOT, "public/assets/ep1/sok_corpse.glb")
OUT = os.path.join(ROOT, "public/assets/ep1/sok_shrouded.glb")

# The coffin's inside, from its middle: head at -X (Babylon mirrors X on import).
HALF_LENGTH, HALF_WIDTH = 0.955, 0.272
STEP = 0.005
POSES = 5

bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    return [o for o in bpy.data.objects if o not in before]


def without_textures(path):
    """Blender cannot read the shipped KTX2 textures; only the shapes are wanted here."""
    raw = open(path, "rb").read()
    size = struct.unpack_from("<I", raw, 12)[0]
    data = json.loads(raw[20:20 + size])
    for key in ("extensionsRequired", "extensionsUsed"):
        data[key] = [e for e in data.get(key, []) if e != "KHR_texture_basisu"]
        if not data[key]:
            del data[key]
    for key in ("textures", "images", "samplers"):
        data.pop(key, None)
    for m in data.get("materials", []):
        m.pop("normalTexture", None), m.pop("occlusionTexture", None), m.pop("emissiveTexture", None)
        for k in ("baseColorTexture", "metallicRoughnessTexture"):
            m.get("pbrMetallicRoughness", {}).pop(k, None)
    text = json.dumps(data).encode()
    text += b" " * (-len(text) % 4)
    rest_ = raw[20 + size:]
    out = os.path.join(tempfile.mkdtemp(), "body.glb")
    with open(out, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 20 + len(text) + len(rest_)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text + rest_)
    return out


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ the body, five times
old = load(without_textures(BODY))
anatomy = next(o for o in old if o.name.startswith("sok_anatomical_body"))
M = np.array(anatomy.matrix_world)
keys = anatomy.data.shape_keys.key_blocks


def shape(index):
    block = keys[0] if index == 0 else keys[f"Sok_pose_{index}"]
    co = np.empty(len(block.data) * 3)
    block.data.foreach_get("co", co)
    return co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


rest = shape(0)
turned = shape(1)
hand = shape(2)
tris = []
anatomy.data.calc_loop_triangles()
for t in anatomy.data.loop_triangles:
    tris.append(tuple(t.vertices))
print("body", rest.min(0), rest.max(0))

# Eyes and mouth pressed in, so that the cloth lies in them and a face shows through it.
eyes = [o for o in old if "anatomical_eye" in o.name]
centres = []
for e in eyes:
    c = np.array([list(e.matrix_world @ v.co) for v in e.data.vertices])
    centres.append(c.mean(0))
centres = np.array(centres)
mid = centres.mean(0)
mouth = mid + np.array([0.062, 0.0, 0.0])
print("eyes", centres)


def hollow(points, base, open_mouth):
    out = points.copy()
    for centre, radius, depth in (
        (centres[0], 0.017, 0.016),
        (centres[1], 0.017, 0.016),
        (mouth, 0.015 + 0.007 * open_mouth, 0.012 + 0.026 * open_mouth),
    ):
        d = np.hypot(base[:, 0] - centre[0], (base[:, 1] - centre[1]) * 0.85)
        front = base[:, 2] > mid[2] - 0.035
        out[:, 2] -= depth * np.exp(-((d / radius) ** 2)) * front
    return out


def sit(points, degrees, nod, lean):
    """Bends the trunk up from the hips, a little at each joint, and lets the head hang."""
    out = points.copy()
    for pivot, share in ((0.02, 0.45), (-0.2, 0.3), (-0.4, 0.25)):
        a = math.radians(degrees * share)
        w = smoothstep(pivot + 0.07, pivot - 0.07, points[:, 0])
        # The pivot rides on the bends below it.
        near = np.abs(points[:, 0] - pivot) < 0.03
        p = out[near].mean(0)
        c, s = np.cos(a * w), np.sin(a * w)
        x, z = out[:, 0] - p[0], out[:, 2] - p[2]
        out[:, 0], out[:, 2] = p[0] + x * c + z * s, p[2] - x * s + z * c
    w = smoothstep(-0.58, -0.68, points[:, 0])
    near = np.abs(points[:, 0] + 0.6) < 0.025
    p = out[near].mean(0)
    a = -math.radians(nod) * w
    c, s = np.cos(a), np.sin(a)
    x, z = out[:, 0] - p[0], out[:, 2] - p[2]
    out[:, 0], out[:, 2] = p[0] + x * c + z * s, p[2] - x * s + z * c
    rise = smoothstep(0.0, -0.75, points[:, 0])
    out[:, 1] += lean * rise
    return out


bodies = [
    hollow(rest, rest, 0.0),
    hollow(turned, rest, 0.15),
    sit(hollow(hand, rest, 0.5), 11, 4, -0.01),
    sit(hollow(turned, rest, 0.8), 30, 8, -0.02),
    sit(hollow(turned, rest, 1.0), 56, 16, -0.035),
]
# In the second pose a hand presses the sheet up from below.
reach = bodies[2]
palm = np.hypot(reach[:, 0] - 0.02, reach[:, 1] + 0.07)
reach[:, 2] += 0.13 * np.exp(-((palm / 0.06) ** 2)) * (reach[:, 2] > 0.2)

xs = np.arange(-HALF_LENGTH - 0.02, HALF_LENGTH + 0.02 + STEP / 2, STEP)
ys = np.arange(-HALF_WIDTH - 0.01, HALF_WIDTH + 0.01 + STEP / 2, STEP)


def blur(a, cells):
    k = np.exp(-0.5 * (np.arange(-3 * cells, 3 * cells + 1) / cells) ** 2)
    k /= k.sum()
    pad = len(k) // 2
    for axis in (0, 1):
        a = np.apply_along_axis(
            lambda r: np.convolve(np.pad(r, pad, mode="edge"), k, mode="valid"), axis, a)
    return a


def drape(points):
    """The height of a sheet let fall on the body: it stands off from it in tents, sags
    between what holds it up, and lies on the padding at the walls."""
    tree = BVHTree.FromPolygons([tuple(p) for p in points], tris)
    h = np.zeros((len(xs), len(ys)))
    down = Vector((0, 0, -1))
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            hit = tree.ray_cast(Vector((x, y, 2.5)), down)[0]
            h[i, j] = hit.z if hit is not None else 0.0
    held = h.copy()
    for _ in range(220):
        nxt = h.copy()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            moved = np.roll(np.roll(h, dx, 0), dy, 1)
            if dx == 1: moved[0] = 0
            if dx == -1: moved[-1] = 0
            if dy == 1: moved[:, 0] = 0
            if dy == -1: moved[:, -1] = 0
            # Steeper the higher it hangs: near the padding it runs out flat.
            slope = 0.55 + 2.6 * smoothstep(0.1, 0.45, moved)
            nxt = np.maximum(nxt, moved - slope * STEP * math.hypot(dx, dy))
        if np.abs(nxt - h).max() < 1e-5:
            break
        h = nxt
    soft = blur(h, 3)
    return np.maximum(blur(np.maximum(soft, held * (held > 0.05)), 1), 0.012) + 0.006


heights = [drape(p) for p in bodies]
print("tops", [round(float(h.max()), 3) for h in heights])

# ------------------------------------------------------------------ the sheet
new = load(SHEET)
sheet = next(o for o in new if o.type == "MESH")
world = sheet.matrix_world.copy()
sheet.parent = None
sheet.data.transform(world)
sheet.matrix_world = Matrix.Identity(4)
for o in list(bpy.data.objects):
    if o is not sheet:
        o.hide_set(True)
bpy.context.view_layer.objects.active = sheet
for o in bpy.context.selected_objects:
    o.select_set(False)
sheet.select_set(True)
mod = sheet.modifiers.new("finer", "SUBSURF")
mod.subdivision_type = "SIMPLE"
mod.levels = 1
bpy.ops.object.modifier_apply(modifier=mod.name)
n = len(sheet.data.vertices)
src = np.empty(n * 3)
sheet.data.vertices.foreach_get("co", src)
src = src.reshape(-1, 3)
lo, hi = src.min(0), src.max(0)
# Its flat top is 50 wide; whatever hangs over is tucked down the walls.
flat = float(np.median(src[(np.abs(src[:, 0]) > 20) & (np.abs(src[:, 0]) < 24), 2]))
print("sheet", lo, hi, "flat", flat)
cy, half = (lo[1] + hi[1]) / 2, (hi[1] - lo[1]) / 2
along = -(src[:, 1] - cy) / half                      # its bloodied head end to -X
across = src[:, 0] / 25.5
x = np.sign(along) * np.minimum(np.abs(along) * 1.035, 1) * HALF_LENGTH
y = np.clip(across, -1, 1) * HALF_WIDTH
hang = np.clip((flat - src[:, 2]) / 28, 0, 1) * np.maximum(
    smoothstep(0.93, 1.02, np.abs(across)), smoothstep(0.93, 1.0, np.abs(along)))


def sample(h, px, py):
    fx = np.clip((px - xs[0]) / STEP, 0, len(xs) - 1.001)
    fy = np.clip((py - ys[0]) / STEP, 0, len(ys) - 1.001)
    i, j = fx.astype(int), fy.astype(int)
    a, b = fx - i, fy - j
    return (h[i, j] * (1 - a) * (1 - b) + h[i + 1, j] * a * (1 - b)
            + h[i, j + 1] * (1 - a) * b + h[i + 1, j + 1] * a * b)


def folds(px, py, pose):
    """Soft creases running out from the body to the walls, a little different each time."""
    side = smoothstep(0.1, 0.25, np.abs(py))
    wave = np.sin(px * 34 + py * 9 + pose * 1.7) * 0.6 + np.sin(px * 57 - py * 14 + pose) * 0.4
    return (0.0035 + 0.006 * side) * np.abs(wave)


def laid(pose):
    h = sample(heights[pose], x, y) + folds(x, y, pose)
    z = h * (1 - 0.94 * hang)
    return np.stack([x, y, np.maximum(z, 0.003)], 1)


sheet.data.vertices.foreach_set("co", laid(0).ravel())
sheet.data.update()
sheet.name = "sok_shroud"
sheet.data.name = "Sok_shroud"
for p in sheet.data.polygons:
    p.use_smooth = True
if sheet.data.has_custom_normals:
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
# The sheet must face up whatever the source's winding was.
up = sum(p.normal.z * p.area for p in sheet.data.polygons)
if up < 0:
    sheet.data.flip_normals()
sheet.shape_key_add(name="Basis")
for k in range(1, POSES):
    key = sheet.shape_key_add(name=f"Sok_pose_{k}", from_mix=False)
    key.value = 0
    key.data.foreach_set("co", laid(k).ravel())

material = sheet.data.materials[0]
material.name = "M_sok_shroud"
material.use_backface_culling = False

for o in list(bpy.data.objects):
    if o is not sheet:
        bpy.data.objects.remove(o, do_unlink=True)
sheet.hide_set(False)
sheet.select_set(True)
print("verts", n, "faces", len(sheet.data.polygons))
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", use_selection=True, export_apply=False, export_morph=True,
    export_morph_normal=True, export_morph_tangent=False, export_tangents=False, export_yup=True,
    export_animations=False, export_image_format="AUTO")
if "--preview" in sys.argv:
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 32
    sc.render.resolution_x, sc.render.resolution_y = 900, 600
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.25
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "AREA"))
    sun.data.energy, sun.data.size = 25, 0.3
    sun.location = (-0.2, -1.0, 1.1)
    sun.rotation_euler = (Vector((-0.2, 0, 0.1)) - sun.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 30
    cam.location = (0.25, -1.25, 1.15)
    cam.rotation_euler = (Vector((-0.15, 0, 0.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    for k in range(POSES):
        for b in sheet.data.shape_keys.key_blocks[1:]:
            b.value = 1.0 if b.name == f"Sok_pose_{k}" else 0.0
        sc.render.filepath = os.path.join(sys.argv[sys.argv.index("--preview") + 1], f"pose{k}.png")
        bpy.ops.render.render(write_still=True)
