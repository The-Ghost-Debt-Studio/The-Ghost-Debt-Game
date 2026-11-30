"""Replaces Episode 3's clinic with the redesigned compound (November 2026).

    blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-clinic.py -- /tmp/ep3_clinic.blend
    blender -b art-source/blender/ep3/ep3_area_village.blend --python-exit-code 1 \\
        -P tools/ep3/rebuild-clinic.py -- /tmp/ep3_clinic.blend
    npm run export -- ep3 && npm run assets -- ep3 && node tools/ep3/finish-village.mjs

The old clinic (open decks, low walls and box furniture) is removed from the area;
the floating market, the forest, the lake, the boats, the people, the roof escape and
every gameplay object stay. The new compound is built from tools/ep3/clinic/plan.py, and
the gameplay objects move into its rooms (their new places are also written to
src/episodes/ep3/data/village-layout.json). Saved in place.
"""
import json
import math
import re
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "tools/areas"), str(ROOT / "tools/ep3/clinic"), str(ROOT / "tools/ep3")]
import plan as P  # noqa: E402

AREA = bpy.data.collections["ep3_area_village"]
AXES = bpy.data.objects["village_axes"]
LAYOUT = ROOT / "src/episodes/ep3/data/village-layout.json"

# What stays: the forest and reeds in the clinic's water, the people, the boat Sora came
# in, the roof escape, the ritual set and every gameplay object with all it carries.
KEEP = re.compile(r"^(ep3_dread_forest|ep3_dread_far_forest|ep3_dread_broken_trunk|ep3_dread_water_reed|ep3_finish_flood_reed|"
                  r"tangled_flood_reed|island_tree|dead_tree|root_cluster|pachira|lake_driftwood|kanha|pich|ep3_human_|"
                  r"sora_moored_boat|cut_mooring_rope|escape_|col_escape|last_stilt|interact_|light_flame_|collapse_beam_|"
                  r"split_hanging_beam|frayed_beam_rope|ritual_flame_|ep3_finish_ritual|ep3_finish_candle|"
                  r"ep3_finish_spent_incense|ep3_finish_blackened_wick|brass_candleholder|village_axes|ep3_realism|"
                  r"market_|npc_|lok_|dock_fishing_net|ep3_dread_net|ep3_finish_hanging_net|mooring_stake)")
# The clinic's old footprint and outbuildings (local X, Y).
REGION = (-30.0, 30.0, -21.0, 34.0)


def local_centre(o):
    """Centre of an object's bounds in the area's local axes (village_axes mirrors X)."""
    if o.type == "MESH" and len(o.data.vertices):
        from mathutils import Vector
        c = o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8)
    else:
        c = o.matrix_world.translation
    return AXES.matrix_world.inverted() @ c


def protected(o):
    """Kept by name, or hanging from something kept (the area's roots don't count)."""
    p = o
    while p is not None and p.name not in ("village_axes", "ep3_realism"):
        if KEEP.match(p.name):
            return True
        p = p.parent
    return o.name in ("village_axes", "ep3_realism")


def clear_old_clinic():
    x0, x1, y0, y1 = REGION
    doomed = []
    for o in list(AREA.all_objects):
        if protected(o):
            continue
        c = local_centre(o)
        if x0 < c.x < x1 and y0 < c.y < y1:
            doomed.append(o)
    # Keep anything a kept object hangs from.
    print(f"Removing {len(doomed)} objects of the old clinic", flush=True)
    for o in doomed:
        for ch in o.children:
            if protected(ch):
                mw = ch.matrix_world.copy()
                ch.parent = AXES
                ch.matrix_world = mw
        bpy.data.objects.remove(o, do_unlink=True)
    for me in [me for me in bpy.data.meshes if me.users == 0]:
        bpy.data.meshes.remove(me)


def move_local(o, x, y, z):
    """Puts a gameplay root at local (x, y, z), keeping it under the axes."""
    if o.parent is not AXES:
        mw = o.matrix_world.copy()
        o.parent = AXES
        o.matrix_world = mw
    o.location = (x, y, z)


def shift(pattern, dx=0.0, dy=0.0, dz=0.0, within=None):
    for o in AREA.all_objects:
        if re.match(pattern, o.name) and (o.parent is AXES or o.parent is None or o.parent.name == "ep3_realism"):
            c = local_centre(o)
            if within and not (within[0] < c.x < within[1] and within[2] < c.y < within[3]):
                continue
            o.location.x += dx
            o.location.y += dy
            o.location.z += dz


def reposition():
    for name, (x, y, z) in P.ANCHORS.items():
        o = bpy.data.objects.get(name)
        if o:
            move_local(o, x, y, z)
    # Relative moves happen once: a rebuild of an already rebuilt area skips them.
    if not AXES.get("ep3_clinic_v2"):
        AXES["ep3_clinic_v2"] = True
        shift_once()
    absolute_moves()


def shift_once():
    # The ritual set steps off the old wall line onto the west veranda.
    ritual = r"^(interact_candle_|interact_purify|interact_mother_choice|ritual_flame_|ep3_finish_ritual|ep3_finish_candle|" \
             r"ep3_finish_spent_incense|ep3_finish_blackened_wick|brass_candleholder|light_flame_ritual_key)"
    shift(ritual, dx=-1.0, within=(-13.5, -10.5, -7, 0))
    # Sora's boat lies alongside the new jetty.
    shift(r"^(sora_moored_boat|cut_mooring_rope)", dx=-2.0)


def absolute_moves():
    # Lamps: the veranda post, the men's ward, Sok's quarters, the ritual veranda, the vault.
    for name, at in {"light_flame_entry": (1.6, -12.45, 2.3), "light_flame_ward": (8.6, 7.4, 2.13),
                     "light_flame_attic": (-4.8, 8.9, 4.32), "light_flame_deck": (-13.95, -8.7, 4.83),
                     "light_flame_vault": (-4.0, 24.0, 0.15)}.items():
        o = bpy.data.objects.get(name)
        if o:
            move_local(o, *at)
    # The hanging beams that fall in Act III, under the new ceilings.
    for name, at in {"collapse_beam_0": (8.5, -6.5, 2.8), "collapse_beam_1": (8.5, 6.5, 2.8),
                     "collapse_beam_2": (-8.5, 6.5, 2.8)}.items():
        o = bpy.data.objects.get(name)
        if o:
            move_local(o, *at)


def _bounds(root):
    from mathutils import Vector
    inv = AXES.matrix_world.inverted()
    pts = [inv @ (o.matrix_world @ Vector(c)) for o in [root, *root.children_recursive] if o.type == "MESH"
           for c in o.bound_box]
    if not pts:
        return None
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def seat(new):
    """Seats every new prop exactly on its recorded surface, and each story document on
    the table marked as its support (2 mm above the top)."""
    bpy.context.view_layer.update()
    for o in new:
        h = o.get("ep3_support_height")
        if h is None or o.type != "EMPTY":
            continue
        b = _bounds(o)
        if b:
            o.location.z += h - b[0][2]
    for o in new:
        note = o.get("ep3_supports_document")
        root = bpy.data.objects.get(note) if note else None
        if not root:
            continue
        top = _bounds(o)[1][2]
        b = _bounds(root)
        if b:
            root.location.z += top + 0.002 - b[0][2]
            root["ep3_document_seated"] = True
    bpy.context.view_layer.update()


FLORA = re.compile(r"^(ep3_dread_forest|ep3_dread_broken_trunk|ep3_dread_water_reed|ep3_finish_flood_reed|tangled_flood_reed|"
                   r"island_tree|dead_tree|pachira|root_cluster|lake_driftwood)")


def clear_flora(rects, margin=0.35):
    """Trees, roots and reeds kept from the old scene must not grow through a floor: any
    whose base stands inside a building's footprint goes."""
    inv = AXES.matrix_world.inverted()
    gone = 0
    doomed = set()
    for o in list(AREA.all_objects):
        if not FLORA.match(o.name) or (o.parent and FLORA.match(o.parent.name)):
            continue
        at = inv @ o.matrix_world.translation
        if o.type == "MESH" and len(o.data.vertices) and o.parent is not None and not FLORA.match(o.parent.name):
            from mathutils import Vector
            at = inv @ (o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8))
        if any(x0 - margin < at.x < x1 + margin and y0 - margin < at.y < y1 + margin for (x0, x1, y0, y1) in rects):
            doomed.add(o)
            doomed.update(o.children_recursive)
            gone += 1
    bpy.data.batch_remove(doomed)
    print(f"Removed {gone} trees and reeds standing inside buildings", flush=True)


def footprints():
    ph = P.PUMP_HOUSE
    rects = [(-12.6, 12.6, -12.7, 16.2), (-14.3, -12.0, -10.0, 4.6), (-15.0, -12.0, -2.0, 0.0), (12.0, 14.2, 0.0, 4.0),
             (ph["x0"], ph["x1"], ph["y0"], ph["y1"])]
    rects += [(o[2], o[3], o[4], o[5]) for o in P.OUTBUILDINGS]
    return rects


def write_layout():
    """The game reads fuses, leaks and lamp refuges from village-layout.json (game axes:
    x = local X, y = local Z, z = minus local Y)."""
    layout = json.loads(LAYOUT.read_text())
    game = lambda x, y, z: dict(x=round(x, 3), y=round(z, 3), z=round(-y, 3))  # noqa: E731
    for f in layout["fuses"]:
        x, y, z = P.ANCHORS[f"interact_fuse_{f['id']}"]
        f.update(game(x, y, z))
    for leak in layout["leaks"]:
        x, y, z = P.ANCHORS[f"interact_seal_{leak['id']}"]
        leak.update(game(x, y, z))
    LAYOUT.write_text(json.dumps(layout, indent=2) + "\n")


def main():
    built = sys.argv[sys.argv.index("--") + 1]
    clear_old_clinic()
    before = {o.name for o in AREA.all_objects}
    with bpy.data.libraries.load(built, link=False) as (src, dst):
        dst.collections = ["ep3_clinic"]
    clinic = dst.collections[0]
    for o in list(clinic.objects):
        AREA.objects.link(o)
        clinic.objects.unlink(o)
        if o.parent is None:
            o.parent = AXES
    bpy.data.collections.remove(clinic)
    reposition()
    clear_flora(footprints())
    # The old box safe's parts: the compound builds an iron safe on the same footprint.
    for o in [o for o in bpy.data.objects if re.match(r"^(iron_safe_case|safe_door|safe_hinge|safe_handle)(\.\d+)?$", o.name)]:
        bpy.data.objects.remove(o, do_unlink=True)
    seat([o for o in AREA.all_objects if o.name not in before])
    write_layout()
    n = len([o for o in AREA.all_objects if o.name not in before])
    print(f"Clinic compound: {n} new objects", flush=True)
    bpy.ops.wm.save_mainfile(compress=True)


main()
