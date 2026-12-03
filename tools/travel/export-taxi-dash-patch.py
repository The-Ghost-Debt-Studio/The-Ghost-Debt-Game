"""Focused headless Blender exporter for Episode 1 Taxi Cabin right-dash & taximeter polish:
  - Exports upgraded light-tight `taxi_interior_apillar_trim`, `taxi_dash_top_rail`, and the
    detailed cast-enamel mechanical taximeter (`taxi_meter_case`, `taxi_meter_brass`,
    `taxi_meter_chrome`, `taxi_meter_face`, `taxi_meter_flag`).

Run:
    /Applications/Blender.app/Contents/MacOS/Blender --factory-startup -b \\
        -P tools/travel/export-taxi-dash-patch.py -- /tmp/taxi_dash_patch.glb
"""
import os
import sys

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "areas"))
sys.path.insert(0, os.path.join(ROOT, "tools", "travel"))

import taxi_cabin_details as TCD  # noqa: E402
from kit import plain, world_uvs  # noqa: E402


def main():
    output = sys.argv[sys.argv.index("--") + 1]

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    coll = bpy.data.collections.new("taxi_dash_patch")
    bpy.context.scene.collection.children.link(coll)

    # Stub materials with exact existing names in ep1_taxi_cabin.glb
    m = {
        "pillar_trim": plain("M_cab_pillar_leatherette", (0.016, 0.015, 0.014), rough=0.86),
        "walnut": plain("M_taxi_dashboard_walnut", (0.18, 0.07, 0.025), rough=0.32),
        "wrinkle_enamel": plain("M_cab_wrinkle_enamel", (0.03, 0.032, 0.034), rough=0.58, metal=0.22),
        "brass": plain("M_cab_aged_brass", (0.62, 0.44, 0.16), rough=0.34, metal=0.92),
        "chrome": plain("M_cab_aged_chrome", (0.64, 0.62, 0.56), rough=0.24, metal=0.94),
        "meter_face": plain("M_cab_meter_face", (0.08, 0.08, 0.08), rough=0.4),
        "red_enamel": plain("M_cab_red_enamel", (0.28, 0.025, 0.02), rough=0.34, metal=0.1),
    }

    # Build upgraded taximeter + sealed A-pillar cowl & walnut dashboard top/side trim
    TCD._build_detailed_taximeter(coll, m)
    TCD._upgrade_pillars_and_cowl(coll, m, world_uvs)

    # Keep only the exact nodes we want to patch (skip wiper motor bosses which already exist!)
    keep = {
        "taxi_meter_case",
        "taxi_meter_brass",
        "taxi_meter_chrome",
        "taxi_meter_face",
        "taxi_meter_flag",
        "taxi_interior_apillar_trim",
        "taxi_dash_top_rail",
    }
    for o in list(coll.objects):
        if o.name not in keep:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    objs = list(coll.objects)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=output,
        export_format="GLB",
        use_selection=True,
        export_extras=True,
        export_yup=True,
        export_apply=True,
        export_cameras=False,
        export_lights=False,
        export_image_format="AUTO",
    )
    print(f"Exported {len(objs)} taxi dash patch objects to {output}", flush=True)


main()
