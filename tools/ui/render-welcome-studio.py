"""Renders the welcome screen's plates: Sora's studio at night, from across the front room.

The game's own studio scene as the level lights it (wall sconce over the desk, the green
banker's lamp), seen from the hall doorway: drafting table and balcony doors on the left,
her chair in the middle, desk and plan chest on the right. The welcome screen grades it,
dims it when the sconce stutters, and now and then lays the sweep over it: a car passing in
the street below, its headlights shining up through the balcony doors and dragging the
shapes of the panes across the ceiling and walls.

Never saves the .blend. Run from the repository root:
  blender -b art-source/blender/ep1/ep1_area_studio.blend -P tools/ui/render-welcome-studio.py -- <out> <mode> [width] [samples] [frames]

Modes (one camera and seed for all):
  room    the plate (<out> is a .png)
  dim     the lamps browned out, for the sconce's stutter (<out> is a .png)
  sweep   only the headlights' light, everything else dark, as a sequence for the welcome
          screen to add over the plate (<out> is a folder; frames default 72: 3 s at 24 fps)
Metres, Blender Z up.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
OUT = os.path.abspath(argv[0])
MODE = argv[1] if len(argv) > 1 else "room"
WIDTH = int(argv[2]) if len(argv) > 2 else 1920
SAMPLES = int(argv[3]) if len(argv) > 3 else 160
FRAMES = int(argv[4]) if len(argv) > 4 else 72

EYE = Vector((3.9, 4.9, 1.55))
LOOK = Vector((0.6, 1.4, 0.95))
LENS = 24

scene = bpy.context.scene

# Collision proxies are not part of the picture.
for obj in bpy.data.objects:
    if obj.type == "MESH" and obj.name.startswith("col_"):
        obj.hide_render = True


def emission_scale(names, factor):
    for obj in bpy.data.objects:
        if obj.type != "MESH" or (names and not any(n in obj.name for n in names)):
            continue
        for slot in obj.material_slots:
            mat = slot.material
            if mat and mat.use_nodes:
                for node in mat.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        node.inputs["Emission Strength"].default_value *= factor


if MODE == "dim":
    for obj in bpy.data.objects:
        if obj.type == "LIGHT":
            obj.data.energy *= 0.12
    emission_scale(("sconce_bulb", "desk_lamp_bulb"), 0.15)

# The passing car: headlights in the street below and across from the balcony, shining up
# through the doors (the doors are at y = 0, the floor at z = 0, the ceiling at 3.4).
headlights = None
if MODE == "sweep":
    for obj in bpy.data.objects:
        if obj.type == "LIGHT":
            obj.hide_render = True
    emission_scale((), 0.0)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    lamp = bpy.data.lights.new("headlights", "SPOT")
    lamp.color = (1.0, 0.9, 0.74)  # warm 1930s filament headlamps
    lamp.energy = float(os.environ.get("SWEEP_W", "60000"))
    lamp.spot_size = math.radians(70)
    lamp.spot_blend = 0.6
    lamp.shadow_soft_size = 0.12
    headlights = bpy.data.objects.new("headlights", lamp)
    scene.collection.objects.link(headlights)


def place_headlights(t):
    """t from 0 to 1: the car drives past left to right, below the balcony."""
    x = -1.5 + 9.5 * t
    headlights.location = (x, -6.5, -3.2)
    aim = Vector((1.6 + 1.2 * (t - 0.5), 3.0, 3.2))
    headlights.rotation_euler = (aim - headlights.location).to_track_quat("-Z", "Y").to_euler()


cam_data = bpy.data.cameras.new("welcome")
cam_data.lens = LENS
cam_data.sensor_width = 36
cam = bpy.data.objects.new("welcome", cam_data)
scene.collection.objects.link(cam)
cam.location = EYE
cam.rotation_euler = (LOOK - EYE).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = "GPU"
except Exception as err:  # noqa: BLE001 - fall back to the CPU
    print("CPU render:", err)
scene.cycles.samples = SAMPLES
scene.cycles.seed = 7
scene.cycles.use_denoising = True
scene.render.resolution_x = WIDTH
scene.render.resolution_y = round(WIDTH * 9 / 16)
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = 1.0
scene.render.image_settings.file_format = "PNG"

if MODE == "sweep":
    os.makedirs(OUT, exist_ok=True)
    only = [int(f) for f in os.environ["ONLY"].split(",")] if os.environ.get("ONLY") else range(FRAMES)
    for f in only:
        place_headlights(f / (FRAMES - 1))
        scene.render.filepath = os.path.join(OUT, f"sweep_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", MODE, f)
else:
    scene.render.filepath = OUT
    bpy.ops.render.render(write_still=True)
    print("RENDERED", MODE, OUT)
