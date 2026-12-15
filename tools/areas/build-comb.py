"""The comb from the servants' hut: one board of teak, hand cut, rounded over the back.

    blender -b --factory-startup --python-exit-code 1 -P tools/areas/build-comb.py
    node tools/optimize-assets.mjs ep1/hut_comb.glb

Its wood and the letter in it are maps (tools/build-chanthou-clues.mjs), laid straight over
the face: the game puts them on. `-- --look <file.png>` renders it instead, on a dark ground.
"""
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
WIDE, TALL = 0.132, 0.088  # what the maps cover (m)
TEETH = 31
ROOTS = -0.004  # where the teeth begin, from the middle of the maps
rng = random.Random(1908)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def back(x):
    """The back of the comb: a low bow, its shoulders rounded off."""
    u = abs(x) / 0.062
    return 0.023 + 0.017 * (1 - u**2.4)


def outline():
    points = []
    n = 44
    for i in range(n + 1):  # over the back, left to right
        x = -0.062 + 0.124 * i / n
        points.append((x, back(x) - 0.011 * (1 - math.sqrt(1 - min(1, max(0, abs(x) - 0.051) / 0.011) ** 2))))
    inner = 0.0555
    foot = -0.0405
    # The right guard, broad and bowed.
    points += [(0.0632, 0.006), (0.0622, -0.016), (0.0608, -0.033), (0.0594, foot + 0.001), (0.0578, foot), (0.0562, foot + 0.0012)]
    pitch = 2 * inner / TEETH
    for i in range(TEETH):  # right to left: a saw cut, then a tooth
        left = inner - i * pitch
        gap = pitch * (0.43 + rng.uniform(-0.04, 0.04))
        root = ROOTS + rng.uniform(-0.00025, 0.00025)
        points += [(left, root), (left - gap * 0.2, root + 0.0006), (left - gap * 0.5, root + 0.0009), (left - gap * 0.8, root + 0.0006), (left - gap, root)]
        if i == TEETH - 1:
            break
        a, b = left - gap, left - pitch
        end = foot + 0.0022 * (1 - abs(a / inner)) * 0.4 + rng.uniform(0, 0.0003)
        lean = rng.uniform(-0.0001, 0.0001)
        mid = (a + b) / 2 + lean
        half = (a - b) / 2
        points += [
            (a, (ROOTS + end) / 2),
            (mid + half * 0.8, end + 0.004),
            (mid + half * 0.42, end + 0.0007),
            (mid, end),
            (mid - half * 0.42, end + 0.0007),
            (mid - half * 0.8, end + 0.004),
            (b, (ROOTS + end) / 2),
        ]
    points += [(-0.0543, foot + 0.0012), (-0.0570, foot), (-0.0594, foot + 0.001), (-0.0608, -0.033), (-0.0622, -0.016), (-0.0632, 0.006)]
    return points


curve = bpy.data.curves.new("hut_comb_wood", "CURVE")
curve.dimensions, curve.fill_mode = "2D", "BOTH"
curve.extrude, curve.bevel_depth, curve.bevel_resolution = 0.00155, 0.00042, 2
curve.offset = -0.00042
line = curve.splines.new("POLY")
shape = outline()
line.points.add(len(shape) - 1)
for point, (x, y) in zip(line.points, shape):
    point.co = (x, y, 0, 1)
line.use_cyclic_u = True
comb = bpy.data.objects.new("hut_comb_wood", curve)
scene.collection.objects.link(comb)
bpy.context.view_layer.objects.active = comb
comb.select_set(True)
bpy.ops.object.convert(target="MESH")
mesh = comb.data
# Rows across it, so that it can thin towards the teeth's ends and the back, and warp.
import bmesh

bm = bmesh.new()
bm.from_mesh(mesh)
for y in [0.034, 0.028, 0.022, 0.016, 0.01, 0.004, -0.002]:
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, y, 0), plane_no=(0, 1, 0))
for k in range(-5, 6):
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(k * 0.011, 0, 0), plane_no=(1, 0, 0))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bm.to_mesh(mesh)
bm.free()
for v in mesh.vertices:
    x, y = v.co.x, v.co.y
    thick = 1.25 - 0.62 * max(0, (0.0 - y) / 0.041) ** 0.9 - 0.45 * max(0, (y - 0.012) / 0.028) ** 2
    v.co.z = v.co.z * thick + 0.0012 * (x / 0.062) ** 2 - 0.0003 * math.sin(y * 60)
uv = mesh.uv_layers.new(name="UVMap") if not mesh.uv_layers else mesh.uv_layers[0]
for loop in mesh.loops:
    c = mesh.vertices[loop.vertex_index].co
    uv.data[loop.index].uv = (c.x / WIDE + 0.5, c.y / TALL + 0.5)
for p in mesh.polygons:
    p.use_smooth = True
mesh.set_sharp_from_angle(angle=math.radians(38))
mat = bpy.data.materials.new("M_hut_comb_wood")
mat.use_nodes = True
mesh.materials.clear()
mesh.materials.append(mat)
print("comb", len(mesh.polygons), "faces")

if "--look" in sys.argv:
    sys.path.insert(0, str(ROOT / "tools/areas"))
    brand = ROOT / "public/assets/ep1/village-brands"
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shade = nodes["Principled BSDF"]
    shade.inputs["Roughness"].default_value = 0.42
    colour = nodes.new("ShaderNodeTexImage")
    colour.image = bpy.data.images.load(str(brand / "comb_wood_bc.webp"))
    links.new(colour.outputs[0], shade.inputs["Base Color"])
    bump = nodes.new("ShaderNodeTexImage")
    bump.image = bpy.data.images.load(str(brand / "comb_wood_n.webp"))
    bump.image.colorspace_settings.name = "Non-Color"
    turn = nodes.new("ShaderNodeNormalMap")
    links.new(bump.outputs[0], turn.inputs["Color"])
    links.new(turn.outputs[0], shade.inputs["Normal"])
    bpy.ops.mesh.primitive_plane_add(size=0.6, location=(0, 0, -0.004))
    ground = bpy.data.materials.new("ground")
    ground.use_nodes = True
    ground.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.05, 0.035, 0.025, 1)
    bpy.context.object.data.materials.append(ground)
    lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "AREA"))
    lamp.data.energy, lamp.data.size, lamp.data.color = 1.6, 0.12, (1, 0.8, 0.58)
    lamp.location = (-0.22, -0.16, 0.26)
    lamp.rotation_euler = (-lamp.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lamp)
    eye = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    eye.location, eye.data.lens = (0, -0.12, 0.3), 70
    eye.rotation_euler = (Vector((0, 0, 0)) - eye.location).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.world = bpy.data.worlds.new("night")
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 48, True
    scene.render.resolution_x, scene.render.resolution_y = 1100, 720
    scene.render.filepath = sys.argv[sys.argv.index("--look") + 1]
    bpy.ops.render.render(write_still=True)
else:
    bpy.ops.export_scene.gltf(
        filepath=str(ROOT / "public/assets/ep1/hut_comb.glb"), export_format="GLB", export_tangents=False, export_apply=True
    )
