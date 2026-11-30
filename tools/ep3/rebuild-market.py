"""Replaces Episode 3's floating market with the redesign (November 2026).

    blender -b --factory-startup --python-exit-code 1 -P tools/ep3/build-market.py -- /tmp/ep3_market.blend
    blender -b art-source/blender/ep3/ep3_area_village.blend --python-exit-code 1 \\
        -P tools/ep3/rebuild-market.py -- /tmp/ep3_market.blend

Removes the old market (and any earlier `crossing_*` landmarks) from the area, keeping
the forest, the reeds, the nine people, the six moored boats and Pa Lok's lamp; appends
the new market under `village_axes`; moves each boat whole to its mooring, the people to
their places and the market lamps to their lanterns; seats every prop on its surface.
Every move is absolute, so the script can run again on its own output. Saved in place.
"""
import math
import re
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "tools/ep3/market")]
import market_plan as P  # noqa: E402

AREA = bpy.data.collections["ep3_area_village"]
AXES = bpy.data.objects["village_axes"]
REGION = (-100.0, -40.0, -32.0, 34.0)
KEEP = re.compile(r"^(ep3_dread_forest|ep3_dread_far_forest|ep3_dread_broken_trunk|ep3_dread_water_reed|ep3_finish_flood_reed|"
                  r"tangled_flood_reed|island_tree|dead_tree|root_cluster|pachira|lake_driftwood|ep3_human_|"
                  r"interact_|npc_|market_resident_|ep3_finish_market_resident|lok_sampan|market_sampan_|"
                  r"real_practical_lantern_lok_lamp|real_lok_lamp_stool|light_flame_|village_axes|ep3_realism)")


def local(o):
    inv = AXES.matrix_world.inverted()
    if o.type == "MESH" and len(o.data.vertices):
        return inv @ (o.matrix_world @ (sum((Vector(b) for b in o.bound_box), Vector()) / 8))
    return inv @ o.matrix_world.translation


def protected(o):
    p = o
    while p is not None and p.name not in ("village_axes", "ep3_realism"):
        if KEEP.match(p.name):
            return True
        p = p.parent
    return o.name in ("village_axes", "ep3_realism")


def clear_old_market():
    x0, x1, y0, y1 = REGION
    doomed = []
    for o in list(AREA.all_objects):
        if protected(o):
            continue
        c = local(o)
        if (x0 < c.x < x1 and y0 < c.y < y1) or o.name.startswith(("crossing_", "market_dressing")):
            doomed.append(o)
    print(f"Removing {len(doomed)} objects of the old market", flush=True)
    for o in doomed:
        for ch in o.children:
            if protected(ch):
                mw = ch.matrix_world.copy()
                ch.parent = AXES
                ch.matrix_world = mw
        bpy.data.objects.remove(o, do_unlink=True)
    for me in [me for me in bpy.data.meshes if me.users == 0]:
        bpy.data.meshes.remove(me)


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
    rects = [(h[2], h[3], h[4], h[5]) for h in P.HOUSES]
    for r in (P.STREET, P.ALLEY_W, P.ALLEY_E, P.SPIRIT_RAFT, P.SALA, P.SUNK):
        rects.append((r["x0"], r["x1"], r["y0"], r["y1"]))
    return rects


def to_local(o):
    """An object's transform relative to the axes (its parent is the axes or a root at
    the origin under them)."""
    return AXES.matrix_world.inverted() @ o.matrix_world


def set_local(o, m):
    o.matrix_world = AXES.matrix_world @ m


def moor(prefix, x, y, heading):
    """Moves a whole boat (every object named with its prefix, moved by its top-level
    members) so its hull's centre lies at (x, y) and it points along `heading`."""
    group = [o for o in AREA.all_objects if o.name.startswith(prefix + "_") or o.name == prefix]
    hull = next((o for o in group if o.name == prefix + "_hull"), None)
    if hull is None:
        print("No hull for", prefix)
        return
    inv = AXES.matrix_world.inverted()
    pts = [inv @ (hull.matrix_world @ v.co) for v in hull.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    centre = (lo + hi) / 2
    # Heading now: the long axis of the hull, refined by principal direction.
    import numpy as np
    xy = np.array([[p.x - centre.x, p.y - centre.y] for p in pts])
    w, v = np.linalg.eigh(xy.T @ xy)
    axis = v[:, int(np.argmax(w))]
    now = math.degrees(math.atan2(axis[1], axis[0]))
    turn = heading - now
    turn = (turn + 90) % 180 - 90  # a hull reads the same end for end
    m = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(turn), 4, "Z") @ Matrix.Translation((-centre.x, -centre.y, 0))
    tops = [o for o in group if o.parent not in group]
    bpy.context.view_layer.update()
    for o in tops:
        set_local(o, m @ to_local(o))
    print(f"Moored {prefix}: {len(group)} parts, turned {turn:.1f} deg", flush=True)


def place_people():
    for name, (x, y, z) in {**P.PEOPLE, **P.LAMPS}.items():
        o = bpy.data.objects.get(name)
        if not o:
            continue
        m = to_local(o)
        m.translation = Vector((x, y, z))
        set_local(o, m)


def seat(new):
    bpy.context.view_layer.update()
    inv = AXES.matrix_world.inverted()
    for o in new:
        h = o.get("ep3_support_height")
        if h is None or o.type != "EMPTY":
            continue
        pts = [inv @ (c.matrix_world @ Vector(b)) for c in [o, *o.children_recursive] if c.type == "MESH" for b in c.bound_box]
        if pts:
            o.location.z += h - min(p.z for p in pts)
    bpy.context.view_layer.update()


def main():
    built = sys.argv[sys.argv.index("--") + 1]
    clear_old_market()
    before = {o.name for o in AREA.all_objects}
    with bpy.data.libraries.load(built, link=False) as (src, dst):
        dst.collections = ["ep3_market"]
    market = dst.collections[0]
    for o in list(market.objects):
        AREA.objects.link(o)
        market.objects.unlink(o)
        if o.parent is None:
            o.parent = AXES
    bpy.data.collections.remove(market)
    bpy.context.view_layer.update()
    for prefix, x, y, heading in P.MOORINGS:
        moor(prefix, x, y, heading)
    place_people()
    clear_flora(footprints())
    seat([o for o in AREA.all_objects if o.name not in before])
    print(f"Market: {len([o for o in AREA.all_objects if o.name not in before])} new objects", flush=True)
    bpy.ops.wm.save_mainfile(compress=True)


main()
