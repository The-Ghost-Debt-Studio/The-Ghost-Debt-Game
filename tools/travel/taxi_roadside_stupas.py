"""Family stupas (chedei, ចេតិយ) seen from the taxi: standing out across the flooded paddies
on their own earth mounds, and back among the old growth's trunks.

Called by taxi_roadside_clean.py (and so by build-taxi.py's roadside) after the clean.

Families in the Cambodian countryside keep their dead's ashes in small stupas on a raised
plot in their own rice fields, or by the old wat's ruins in the forest. They are Episode 2's
sculpted, baked kit stupas (art-source/kits/stupa_kit.blend, tools/ep2/build-stupas.py):
bell, bud, ringed spire and stepped prang, some snapped through the drum. December 2026,
the user: "add more stupas part of the road as well", and "stupas should be far away": none
stands at the roadside. In the paddies they are 17 to 22 m out (and on the two far house
plots); in the forest 11 to 16 m in, set where no trunk stands. Each form is collapsed to a
few thousand triangles: the nearest is a dozen metres off, seen in the headlamps' spill and
the lightning.
"""
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
KIT = (ROOT / 'art-source/kits/stupa_kit.blend').resolve()
WHOLE = ('stupa_bell', 'stupa_bud', 'stupa_spire', 'stupa_prang')
BROKEN = ('stupa_bell_broken', 'stupa_spire_broken')
LOD_TRIS = 5200
FOOT = .7                     # half the kit stupas' 1.4 m footprint
FULL_HEIGHT = 3.4             # a kit stupa at scale 1
PADDY_WATER = -.88 - .27      # build-taxi.py PADDY_WATER + ROAD_DROP (taxiMotion.ts)
FOREST_START = 150

# Groups: (metres along the route, metres right of the centreline, how many, seed).
# In the paddies each stands on its own raised earth mound; in the forest on the floor.
PADDY_GROUPS = ((27, 18.5, 2, 1), (58, -20.0, 3, 2), (104, 17.0, 1, 3), (121, -21.5, 2, 4))
FOREST_GROUPS = ((186, 12.5, 2, 5), (238, -13.5, 1, 6), (352, -15.0, 2, 8),
                 (409, 13.0, 1, 9), (466, -12.0, 2, 10))


def road_x(z):
    return 3.8 * math.sin(z * .018) + 2.2 * math.sin(z * .037)


def road_heading(z):
    return math.atan(3.8 * .018 * math.cos(z * .018) + 2.2 * .037 * math.cos(z * .037))


def route_point(lateral, along):
    """Game axes (x right, z along) of a point `lateral` m right of the centreline."""
    a = road_heading(along)
    return road_x(along) + lateral * math.cos(a), along - lateral * math.sin(a)


def blender(x, z, height=0.0):
    """Game (route-frame) axes to the blend's (build-taxi.py's w())."""
    return Vector((-x, -z, height))


def _lods(target=LOD_TRIS, prefix='taxi_stupa_lod_'):
    """The kit's stupa forms, each collapsed once to `target` triangles, shared by every copy."""
    lods = {}
    with bpy.data.libraries.load(str(KIT), link=False) as (src, dst):
        dst.meshes = [n for n in WHOLE + BROKEN if n in src.meshes]
    for me in dst.meshes:
        name = f'{prefix}{me.name}'
        old = bpy.data.meshes.get(name)
        if old:
            lods[me.name] = old
            bpy.data.meshes.remove(me)
            continue
        o = bpy.data.objects.new('_lod', me)
        bpy.context.scene.collection.objects.link(o)
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        dec = o.modifiers.new('far', 'DECIMATE')
        dec.ratio = min(1.0, target / tris)
        dec.use_collapse_triangulate = True
        depsgraph = bpy.context.evaluated_depsgraph_get()
        lod = bpy.data.meshes.new_from_object(o.evaluated_get(depsgraph))
        lod.name = name
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
        lods[name.removeprefix(prefix)] = lod
    return lods


def _ground_objects():
    names = ('taxi_road_ground', 'taxi_paddy_dike', 'taxi_road_house_plot', 'taxi_road_stupa_mound')
    return [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith(names)]


def ground_at(p, grounds, default):
    """Height of the forest floor, a dike, plot or mound under blend point `p`."""
    best = None
    for o in grounds:
        inv = o.matrix_world.inverted()
        origin = inv @ Vector((p.x, p.y, 40.0))
        direction = (inv.to_3x3() @ Vector((0, 0, -1))).normalized()
        hit, at, _, _ = o.ray_cast(origin, direction)
        if hit:
            z = (o.matrix_world @ at).z
            best = z if best is None else max(best, z)
    return default if best is None else best


def _trunks():
    """Where every tree, palm and banana stands (its origin is its foot), blend x/y."""
    kinds = ('taxi_road_tree', 'taxi_road_far_tree', 'taxi_road_ep1_tree', 'taxi_road_palm', 'taxi_road_sugar_palm',
             'taxi_road_ep1_palm', 'taxi_road_banana', 'taxi_road_ep1_banana', 'taxi_road_dead', 'taxi_road_ep1_dead',
             'taxi_road_house_coconut')
    return np.array([tuple(o.matrix_world.translation.xy) for o in bpy.context.scene.objects
                     if o.type == 'MESH' and o.name.startswith(kinds)])


def _clear(trunks, p, radius):
    return not len(trunks) or float(np.min(np.linalg.norm(trunks - np.array(p.xy), axis=1))) > radius


def _mound(name, centre, top, size, earth, rng):
    """A raised plot of earth out in the flood: an irregular low dome, its crown at `top`."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=10, radius=1)
    o = bpy.context.object
    o.name = o.data.name = name
    me = o.data
    phase = rng.uniform(0, 6)
    for v in me.vertices:
        a = math.atan2(v.co.y, v.co.x)
        wobble = 1 + .12 * math.sin(3 * a + phase) + .06 * math.sin(7 * a)
        v.co.x *= size[0] * wobble
        v.co.y *= size[1] * wobble
        # A flattish crown at `top`; below the flood a flat underside.
        v.co.z = (top - PADDY_WATER) * max(0.0, v.co.z) ** .55 if v.co.z >= 0 else .5 * v.co.z
    o.location = (centre.x, centre.y, PADDY_WATER)
    o.rotation_euler.z = rng.uniform(0, math.tau)
    for poly in me.polygons:
        poly.use_smooth = True
    me.materials.append(earth)
    for layer in list(me.uv_layers):
        me.uv_layers.remove(layer)
    uv = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        co = me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = (co.x / 2.5, co.y / 2.5)
    return o


def add_stupas():
    """Places the stupa groups (re-run safe: earlier ones are removed first)."""
    for o in [o for o in bpy.context.scene.objects if o.name.startswith('taxi_road_stupa')]:
        bpy.data.objects.remove(o, do_unlink=True)
    lods = _lods()
    rng = np.random.default_rng(1933)
    trunks = _trunks()
    earth = bpy.data.materials.get('M_taxi_dike_earth')
    tufts = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith('taxi_road_forest_grass')]
    count = 0

    def stand(group, k, at, z, broken_chance):
        nonlocal count
        broken = rng.random() < broken_chance
        form = BROKEN[k % 2] if broken else WHOLE[int(rng.integers(0, len(WHOLE)))]
        # The family's main stupa 2.6 to 3.6 m tall, the older ones beside it smaller.
        scale = float(rng.uniform(.78, 1.05)) if k == 0 else float(rng.uniform(.5, .78))
        o = bpy.data.objects.new(f'taxi_road_stupa_{group}_{k}', lods[form])
        bpy.context.scene.collection.objects.link(o)
        o.location = (at.x, at.y, z - .05)
        o.rotation_euler = (float(rng.normal(0, .02)), float(rng.normal(0, .02)),
                            int(rng.integers(0, 4)) * math.pi / 2 + float(rng.normal(0, .05)))
        o.scale = (scale,) * 3
        count += 1

    # Out in the paddies, on their own mounds, with grass on the earth round them.
    for g, (along, lateral, n, seed) in enumerate(PADDY_GROUPS):
        gx, gz = route_point(lateral, along)
        centre = blender(gx, gz)
        top = PADDY_WATER + .62
        _mound(f'taxi_road_stupa_mound_{g}', centre, top, (1.6 + .9 * n, 1.9 + .5 * n), earth, rng)
        for k in range(n):
            off = Vector(((k - (n - 1) / 2) * 1.75, float(rng.uniform(-.35, .35)), 0))
            stand(f'p{g}', k, centre + off, top, .2)
        for t in range(6 if tufts else 0):
            a = rng.uniform(0, math.tau)
            r = rng.uniform(1.0, 1.4 + .7 * n)
            src = tufts[(g * 6 + t) % len(tufts)]
            # Its foot as planted (build-taxi.py's plant keeps the village's own frame in the matrix).
            box = [src.matrix_world @ Vector(c) for c in src.bound_box]
            foot = Vector((sum(p.x for p in box) / 8, sum(p.y for p in box) / 8, min(p.z for p in box)))
            tuft = bpy.data.objects.new(f'taxi_road_stupa_grass_{g}_{t}', src.data)
            bpy.context.scene.collection.objects.link(tuft)
            target = Vector((centre.x + r * math.cos(a), centre.y + r * math.sin(a), top - .1))
            tuft.matrix_world = (Matrix.Translation(target) @ Matrix.Rotation(rng.uniform(0, math.tau), 4, 'Z')
                                 @ Matrix.Scale(float(rng.uniform(.7, 1.1)), 4) @ Matrix.Translation(-foot)
                                 @ src.matrix_world)
    # One old stupa beside each far house plot's coconut palms.
    for g, plot in enumerate(o for o in bpy.context.scene.objects if o.name.startswith('taxi_road_house_plot')):
        box = [plot.matrix_world @ Vector(c) for c in plot.bound_box]
        lo = Vector((min(p.x for p in box), min(p.y for p in box), 0))
        hi = Vector((max(p.x for p in box), max(p.y for p in box), max(p.z for p in box)))
        for tries in range(12):
            at = Vector((rng.uniform(lo.x + 1, hi.x - 1), rng.uniform(lo.y + 1, hi.y - 1), 0))
            if _clear(trunks, at, 1.6):
                stand(f'h{g}', 0, at, hi.z, .3)
                break
    # Back in the old growth: in a gap between the trunks, a dozen metres and more from the road.
    grounds = _ground_objects()
    for g, (along, lateral, n, seed) in enumerate(FOREST_GROUPS):
        assert along > FOREST_START
        placed = 0
        for tries in range(60):
            if placed == n:
                break
            side = 1 if lateral > 0 else -1
            lat = lateral + side * float(rng.uniform(-1.5, 3.0)) + placed * side * .6
            gx, gz = route_point(lat, along + placed * 2.1 + float(rng.uniform(-1.5, 1.5)))
            at = blender(gx, gz)
            if not _clear(trunks, at, 1.7 + FOOT):
                continue
            z = ground_at(at, grounds, -.45)
            stand(f'f{g}', placed, at, z, .45)
            trunks = np.vstack([trunks, np.array(at.xy)])
            placed += 1
    print('TAXI_STUPAS placed', count, flush=True)
    add_garden(lods)


# The old wat's stupa garden in the forest (December 2026, the user: "Stupas garden (a lot of
# stupas) in the middle of the forest"): a clearing on Sora's side, rank on rank of old family
# stupas among the trunks, the road's own rank of trees left standing in front of it. The car
# passes it between the crossing and the mirror (about 41 to 46 s), when the lightning shows it.
GARDEN = {'along': (281.0, 315.0), 'lateral': (8.5, 25.0), 'rows': 3.1, 'columns': 3.0, 'keep': 6.6}


def add_garden(lods):
    """Clears the trees from the garden's ground and stands its stupas (re-run safe)."""
    rng = np.random.default_rng(1932)
    far = _lods(2600, 'taxi_stupa_far_')
    (a0, a1), (l0, l1) = GARDEN['along'], GARDEN['lateral']

    def inside(p, margin):
        # Blend x/y to the route's along and lateral (the road barely bends over 35 m).
        along = -p.y
        a = road_heading(along)
        lateral = (-p.x - road_x(along)) * math.cos(a)
        return (a0 - margin <= along <= a1 + margin and l0 - margin <= lateral <= l1 + margin
                and lateral > GARDEN['keep'])

    kinds = ('taxi_road_tree', 'taxi_road_far_tree', 'taxi_road_ep1_tree', 'taxi_road_palm', 'taxi_road_sugar_palm',
             'taxi_road_ep1_palm', 'taxi_road_banana', 'taxi_road_ep1_banana', 'taxi_road_dead', 'taxi_road_ep1_dead')
    cleared = [o for o in bpy.context.scene.objects
               if o.type == 'MESH' and o.name.startswith(kinds) and inside(o.matrix_world.translation, 1.0)]
    for o in cleared:
        bpy.data.objects.remove(o, do_unlink=True)
    grounds = _ground_objects()
    trunks = _trunks()
    tufts = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.startswith('taxi_road_forest_grass')]
    count = 0
    centre_along, centre_lat = (a0 + a1) / 2, (l0 + l1) / 2 + 1.5
    along = a0
    row = 0
    while along <= a1:
        lateral = l0 + (row % 2) * GARDEN['columns'] / 2
        col = 0
        while lateral <= l1:
            # The great stupa at the middle, ranks of family stupas round it, gaps where
            # some have gone back to the earth.
            main = abs(along - centre_along) < GARDEN['rows'] / 2 and abs(lateral - centre_lat) < GARDEN['columns'] / 2
            if main or rng.random() < .78:
                ja, jl = (0, 0) if main else (float(rng.normal(0, .35)), float(rng.normal(0, .3)))
                gx, gz = route_point(lateral + jl, along + ja)
                at = blender(gx, gz)
                if main or _clear(trunks, at, 1.3):
                    broken = not main and rng.random() < .3
                    form = 'stupa_prang' if main else (BROKEN[col % 2] if broken else WHOLE[int(rng.integers(0, len(WHOLE)))])
                    scale = 1.45 if main else float(rng.uniform(.55, .98))
                    mesh = (lods if lateral < 15.5 or main else far)[form]
                    o = bpy.data.objects.new(f'taxi_road_stupa_g{row}_{col}', mesh)
                    bpy.context.scene.collection.objects.link(o)
                    z = ground_at(at, grounds, -.45)
                    o.location = (at.x, at.y, z - .05)
                    lean = 0 if main else .035
                    o.rotation_euler = (float(rng.normal(0, lean)), float(rng.normal(0, lean)),
                                        int(rng.integers(0, 4)) * math.pi / 2 + float(rng.normal(0, .06)))
                    o.scale = (scale,) * 3
                    count += 1
                    # Grass grown up round its base.
                    if tufts and rng.random() < .55:
                        src = tufts[count % len(tufts)]
                        box = [src.matrix_world @ Vector(c) for c in src.bound_box]
                        foot = Vector((sum(p.x for p in box) / 8, sum(p.y for p in box) / 8, min(p.z for p in box)))
                        tuft = bpy.data.objects.new(f'taxi_road_stupa_grass_g{row}_{col}', src.data)
                        bpy.context.scene.collection.objects.link(tuft)
                        a = rng.uniform(0, math.tau)
                        target = Vector((at.x + .9 * math.cos(a), at.y + .9 * math.sin(a), z))
                        tuft.matrix_world = (Matrix.Translation(target) @ Matrix.Rotation(rng.uniform(0, math.tau), 4, 'Z')
                                             @ Matrix.Scale(float(rng.uniform(.6, 1.0)), 4) @ Matrix.Translation(-foot)
                                             @ src.matrix_world)
            lateral += GARDEN['columns']
            col += 1
        along += GARDEN['rows']
        row += 1
    print('TAXI_STUPAS garden', count, 'stupas,', len(cleared), 'trees cleared', flush=True)
