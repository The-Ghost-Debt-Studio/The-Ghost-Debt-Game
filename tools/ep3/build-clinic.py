"""Builds Episode 3's clinic compound (tools/ep3/clinic/plan.py) into an empty scene and
saves it for tools/ep3/rebuild-clinic.py to place in the area (November 2026).

    blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-clinic.py -- OUT.blend

The kit refreshes the whole scene after every part it makes (so a part's world matrix is
current for its UVs). Over thousands of parts that dominates the build, so here a
part's own transform is used directly (every part is built unparented) and the refreshes
are skipped; joins and pivots read the same transforms.
"""
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "tools/areas"), str(ROOT / "tools/ep3/clinic"), str(ROOT / "tools/ep3")]
OUT = sys.argv[sys.argv.index("--") + 1]


from fastkit import patch  # noqa: E402


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = bpy.data.collections.new("ep3_clinic")
    bpy.context.scene.collection.children.link(coll)
    patch()
    import compound
    from building import Ctx
    from materials import clinic_materials
    cx = Ctx(coll, clinic_materials(), seed=1931)
    compound.build(cx)
    from dressing import dress
    dress(coll, cx.m)
    for o in list(bpy.context.scene.collection.objects):
        bpy.context.scene.collection.objects.unlink(o)
        coll.objects.link(o)
    # Prototype collections (library models and scans copied from) are not part of the area.
    for c in list(bpy.context.scene.collection.children):
        if c.name.startswith("_"):
            for o in list(c.objects):
                if o.name in coll.objects:
                    c.objects.unlink(o)
    bpy.context.view_layer.update()
    print(f"Clinic compound: {len(coll.objects)} objects, "
          f"{sum(len(o.data.polygons) for o in coll.objects if o.type == 'MESH')} faces", flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)


main()
