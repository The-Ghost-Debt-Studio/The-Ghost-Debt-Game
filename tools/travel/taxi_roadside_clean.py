"""Clears the taxi road's forest down to the village's own look: trees, grass, the road and
its shops.

    blender -b --factory-startup --python-exit-code 1 -P tools/travel/taxi_roadside_clean.py [-- --dry-run]
    node tools/travel/optimise-taxi.mjs roadside

The village's forest edge holds only trees (old growth, sugar palms, bananas, dead snags)
and grass (December 2026, the user: "The whole forest along the road should be clean as the
Village. Remove anything beside tree, grass"; then: keep the shops along the road). Removed:
the telegraph line, stilt houses, scarecrows, culverts, the corduroy patch, kilometre stones,
the funeral omens and Ting Mong, and the forest-floor clutter (understory bushes, ferns,
shrubs, leaf litter, termite mounds). Kept: every tree and palm, the grass, sedge and rice,
the ground the car drives on (the laterite track, its ruts, gravel and puddles, the ditches,
paddy water and dikes), and the eight roadside shops with their goods, poster boards and
lamps.

`build-taxi.py` calls `clean_roadside()` before exporting, so a rebuild stays clean; run
this file on its own to clean the saved roadside blend without rebuilding the forest.
"""
import re
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from taxi_roadside_stupas import add_stupas  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
# Opened by its real path: its textures are found relative to it (a worktree may hold the
# art-source blends as a link to the main checkout's).
BLEND = (ROOT / 'art-source/blender/ep1/ep1_taxi_roadside.blend').resolve()
OUT = ROOT / 'art-export/ep1/ep1_taxi_roadside.glb'

# Trees, grass, the ground the car drives on, and the shops. Anything else on the route goes.
KEEP = re.compile(
    r'^taxi_road_(tree|far_tree|ep1_tree|ep1_palm|sugar_palm|palm|banana|ep1_banana|dead|ep1_dead'
    r'|house_coconut|forest_grass|forest_edge_sedge|ep1_rice|ground|mud_rut|pebble|cobble'
    r'|house_plot|shop|poster_board|khmer_posters|stupa)'
    r'|^taxi_(paddy_rice|paddy_dike|paddy_water|median_grass|muddy_track|laterite_track'
    r'|rut_water|ditch_water)'
)
# The shops' and poster boards' hanging bulbs; the stilt house's window lamp goes with it.
KEEP_ANCHOR = re.compile(r'^taxi_road_anchor_(shop|poster|shop_int)_lamp_')


def doomed(obj):
    """True for anything that is not a tree, grass, the road's ground or a shop."""
    # The telegraph line is built of curves; it goes with the rest.
    if obj.type in {'MESH', 'CURVE', 'FONT'}:
        return not KEEP.match(obj.name)
    return obj.type == 'EMPTY' and obj.name.startswith('taxi_road_anchor_') and not KEEP_ANCHOR.match(obj.name)


def clean_roadside(dry_run=False):
    gone = [o for o in bpy.context.scene.objects if doomed(o)]
    kinds = {}
    for o in gone:
        key = re.sub(r'([._]\d+)+$', '', o.name)
        key = re.sub(r'_-?\d+(_|$)', r'\1', key)
        kinds[key] = kinds.get(key, 0) + 1
    for key, n in sorted(kinds.items()):
        print(f'TAXI_CLEAN remove {n:5d} {key}', flush=True)
    kept = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not doomed(o)]
    print(f'TAXI_CLEAN removing {len(gone)} objects, keeping {len(kept)} meshes', flush=True)
    if dry_run:
        return
    for o in gone:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_recursive=True)


def export():
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.type in {'MESH', 'EMPTY', 'CURVE'}:
            o.select_set(True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
    bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', use_selection=True,
                              export_extras=True, export_yup=True, export_apply=True,
                              export_cameras=False, export_lights=False)
    print('TAXI_EXPORTED', OUT, len(bpy.context.scene.objects), flush=True)


def missing_images():
    """Images the blend links to that are not on disk (they would export as blank 1 px)."""
    return [i for i in bpy.data.images
            if i.source == 'FILE' and not i.packed_file and not Path(bpy.path.abspath(i.filepath)).exists()]


def relink_images():
    """Points images saved with absolute paths into old worktrees back at this art-source
    folder (the same path below `art-source/`), stored relative to the blend."""
    art = BLEND.parents[2]
    for image in missing_images():
        path = bpy.path.abspath(image.filepath).replace('\\', '/')
        if '/art-source/' not in path:
            continue
        found = art / path.split('/art-source/', 1)[1]
        if found.exists():
            image.filepath = bpy.path.relpath(str(found))
            image.reload()
            print('TAXI_CLEAN relinked', image.name, '->', image.filepath, flush=True)


if __name__ == '__main__':
    dry = '--dry-run' in sys.argv
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    relink_images()
    lost = [i.name for i in missing_images()]
    if lost:
        raise SystemExit(f'TAXI_CLEAN missing images {lost}')
    clean_roadside(dry)
    if not dry:
        add_stupas()
        OUT.parent.mkdir(parents=True, exist_ok=True)
        export()
