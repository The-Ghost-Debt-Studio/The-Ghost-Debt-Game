"""Episode 2 · the hamlet's two roadside shops, built exactly as Episode 1's village road builds
its own (the user, Dec 2026: every house and shop "just like a cartoon", "the whole
environment, color, must be match in episode 1 Village Scene").

The noodle shop on the west side and the grocery on the east are made by the driving scene's
roadside builder in its village form (taxi_roadside_details._build_detailed_shop, as
village_road.shops does): brick piers and stilts, plank veranda, steps and a footbridge over
the ditch, rafters under rusted corrugated iron, the louvred Khmer folding doors standing open,
the real 1990s Khmer signs and posters from the one atlas, the meter, the downspout into the
rain jar. Then shop_interiors strips the builder's crude goods and furnishes each shop again in
detail (shelves stocked tier by tier with real labelled goods, the noodle cart, the counter,
the spirit shrine) with the same materials, so in the game they are dressed by the same code
(villageRoadLook.dressVillageRoad, called by ep2Brands.applyRealBrands).

The hamlet is shut for the night: the shops' lamps are left unlit (no light markers) and the
game puts their glows out. Blender x = runtime X (east), Blender y = runtime Z (south), z up.
"""
import math

import bpy
from mathutils import Matrix, Vector

FRONT = 7.12      # a shop's front wall from the road's centre line (Episode 1's SHOP_L)
RAISE = 0.259     # the builder's frame above the pad (its floor 0.185 above that, as in Episode 1)

# side -1: west of the road, its front facing east; +1: east, facing west. Posters are slots
# in the real Khmer atlas (taxi_roadside_details.py lists them).
SHOPS = [
    dict(trade="noodle", side=-1, z=57.9, eyaw=0.035, hw=2.6, open_front=True, parapet=False, tarp=True,
         fluoro=False, dim=False, posters={"hero": 1, "front": (13, 2), "side": (11, 1), "hang": (2, 13)}),
    dict(trade="grocery", side=1, z=91.2, eyaw=-0.04, hw=2.75, open_front=True, parapet=False, tarp=False,
         fluoro=False, dim=False, posters={"hero": 13, "front": (9, 1), "side": (2, 11), "hang": (9, 2)}),
]


def footprint(sp):
    """x0, x1, z0, z1 (runtime) of a shop's walls and veranda, for pads and wires."""
    x_back, x_front = sp["side"] * (FRONT + 3.3), sp["side"] * (FRONT - 2.0)
    return min(x_back, x_front), max(x_back, x_front), sp["z"] - sp["hw"], sp["z"] + sp["hw"]


def matrix(sp, fill):
    """A shop's frame: local +x toward the road, y along it, z up from just under its floor."""
    yaw = (0.0 if sp["side"] < 0 else math.pi) + sp["eyaw"]
    return Matrix.Translation((sp["side"] * FRONT, sp["z"], fill + RAISE)) @ Matrix.Rotation(yaw, 4, "Z")


def _rename_since(before, old, new):
    for o in bpy.data.objects:
        if o not in before and o.name.startswith(old):
            o.name = new + o.name[len(old):]


def build(area, sm, height, fill):
    """Builds and furnishes the shops in `area` with Episode 1's shop materials `sm`
    (village_road.materials()); `height(x, z)` is the ground. Returns each shop's insulator
    point on its fascia (for the service drop) by index."""
    import shop_interiors as SI
    import taxi_roadside_details as TRD

    props, ph_props = TRD.shop_props(TRD.full_gltf_group, TRD.import_glb)
    p_verts, p_faces, p_uvs = [], [], []
    drops = []
    for idx, sp in enumerate(SHOPS):
        before = set(bpy.data.objects)
        M = matrix(sp, fill)

        def ground_z(lx, ly, M=M):
            w = M @ Vector((lx, ly, 0.0))
            return height(w.x, w.y) - M.translation.z

        spec = dict(sp, village=True, ground_z=ground_z)
        drops.append(TRD._build_detailed_shop(area, M, sm, props, ph_props, p_verts, p_faces, p_uvs, spec, idx))
        # Shut for the night: no lamp markers.
        for o in [o for o in bpy.data.objects if o not in before]:
            if o.name.startswith("taxi_road_anchor_"):
                bpy.data.objects.remove(o, do_unlink=True)
        _rename_since(before, "taxi_road_", "vroad_")
    if p_verts:
        TRD._mesh_uv("vroad_khmer_posters", p_verts, p_faces, p_uvs, sm["posters"], area, smooth=True)
    SI.dress(area, [(idx, sp, matrix(sp, fill)) for idx, sp in enumerate(SHOPS)], sm, lambda *a: None)
    for grp in [*props.values(), *ph_props.values()]:
        for o in grp:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
    for idx, sp in enumerate(SHOPS):
        colliders(area, idx, sp, matrix(sp, fill))
    return drops


# ------------------------------------------------------------------ what Sora walks on


def _local_box(area, name, M, x0, x1, y0, y1, z0, z1, surface="teak"):
    verts = [(x, y, z) for z in (z0, z1) for x in (x0, x1) for y in (y0, y1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me = bpy.data.meshes.new(f"col_{name}")
    me.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(f"col_{name}", me)
    area.objects.link(obj)
    obj.matrix_world = M
    obj["surface"] = surface
    obj.display_type = "WIRE"
    obj.hide_render = True
    return obj


def _ramp(area, name, low, high, half):
    lo, hi = Vector(low), Vector(high)
    run = Vector((hi.x - lo.x, hi.y - lo.y, 0)).normalized()
    side = Vector((-run.y, run.x, 0)) * half
    verts = [tuple(lo - side), tuple(lo + side), tuple(hi + side), tuple(hi - side)]
    me = bpy.data.meshes.new(f"col_{name}")
    me.from_pydata(verts, [], [(3, 2, 1, 0)])
    obj = bpy.data.objects.new(f"col_{name}", me)
    area.objects.link(obj)
    if obj.data.polygons[0].normal.z < 0:
        obj.data.flip_normals()
    obj["surface"] = "teak"
    obj.display_type = "WIRE"
    obj.hide_render = True
    return obj


def colliders(area, idx, sp, M):
    """As Episode 1's village road gives its open shops: a walkable floor inside, the back and
    side walls and the doorway's flanks, the veranda and its edge (open at the steps), the
    steps and the footbridge over the ditch."""
    hw = sp["hw"]
    step_y, half, deck = -0.35, 0.72, 0.178
    door_half = 0.94
    n = f"hamlet_shop_{idx}"
    _local_box(area, f"{n}_in_floor", M, -3.5, 0.16, -hw - 0.1, hw + 0.1, -0.7, deck + 0.006)
    _local_box(area, f"{n}_in_back", M, -3.5, -3.22, -hw - 0.14, hw + 0.14, -0.7, 3.7)
    _local_box(area, f"{n}_in_l", M, -3.5, 0.14, -hw - 0.14, -hw + 0.04, -0.7, 3.7)
    _local_box(area, f"{n}_in_r", M, -3.5, 0.14, hw - 0.04, hw + 0.14, -0.7, 3.7)
    _local_box(area, f"{n}_in_fl", M, -0.08, 0.14, -hw - 0.14, -door_half, -0.7, 3.7)
    _local_box(area, f"{n}_in_fr", M, -0.08, 0.14, door_half, hw + 0.14, -0.7, 3.7)
    _local_box(area, f"{n}_deck", M, 0.12, 1.96, -hw, hw, -0.7, deck)
    _local_box(area, f"{n}_side_l", M, 0.1, 1.98, -hw - 0.14, -hw, deck - 0.05, 2.5)
    _local_box(area, f"{n}_side_r", M, 0.1, 1.98, hw, hw + 0.14, deck - 0.05, 2.5)
    _local_box(area, f"{n}_front_a", M, 1.96, 2.1, -hw - 0.14, step_y - half, -0.7, 1.3)
    _local_box(area, f"{n}_front_b", M, 1.96, 2.1, step_y + half, hw + 0.14, -0.7, 1.3)
    _local_box(area, f"{n}_bridge", M, 2.5, 4.02, step_y - half, step_y + half, -0.9, -0.249)

    def world(lx, ly, lz):
        return tuple(M @ Vector((lx, ly, lz)))

    _ramp(area, f"{n}_steps", world(2.56, step_y, -0.249), world(1.93, step_y, deck), half)
