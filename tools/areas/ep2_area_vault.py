"""Episode 2 · Scene 3: The Scripture House (the user, Dec 2026: "split episode 2 for 3 separate
scene just like episode 1", "50% indoor and 50% outdoor", "real branding, real stuff", "no
floating things", "nothing should feel like cartoon"; "You can study from episode 1").

Across the pond the pagoda's old library, the hor trai, stands on its laterite plinth: brick
walls under lime plaster, turned teak balusters in the windows, a clay-tile roof on open teak
trusses, half a dozen tiles fallen in over the mirror hall so the moon comes straight down.
Inside (indoors): the reading hall, where the abbot kept the register of the dead; a carved
screen; the inner hall with the archive cabinets, the reading stands, three bronze mirrors and,
against the north wall, the family's lacquered cabinet.

South of it lies the old cremation ground (outdoors): rows of whitewashed family ash stupas,
each with its rice, egg and tea for the last night of Pchum Ben but one; the brick cremation
tower, its chimney cracked; the funeral sala on its brick piers, roofed and railed. Round it
all, Episode 1's forest: the user's scanned trees, palms, bananas and bamboo.

Far to the east, out of sight and out of reach, the forest of 1910 where Chea's memory plays:
a clearing, a banyan, three standing stones and a laterite plinth with a silver betel box.

Authored in the game's own plan: Blender x = runtime X (east), Blender y = runtime Z (south),
z up, turned half a turn at the root (ep2_world.finish). src/episodes/ep2/data/scenes.ts
(VAULT), data/pagoda.ts (DAWN, MEMORY) and vault/ScriptureHouse.ts are the contract.

Run: tools build script (scratchpad build_area.sh ep2_area_vault), or by hand:
  blender -b --factory-startup -P tools/areas/ep2_area_vault.py
  blender -b art-source/blender/ep2/ep2_area_vault.blend -P tools/areas/settle_floating.py
  blender -b --factory-startup art-source/blender/ep2/ep2_area_vault.blend -P tools/export-blend.py -- art-export/ep2/ep2_area_vault.glb
  npm run assets -- ep2/ep2_area_vault
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
for _p in (HERE, os.path.join(HERE, "..", "travel"), os.path.join(HERE, "..", "ep2")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

bpy.ops.wm.read_factory_settings(use_empty=True)

from kit import ROOT, box, collider, cylinder, empty, library_material, lathe, mesh_object, plain, tube, world_uvs  # noqa: E402
import village_nature as VN  # noqa: E402
import ep2_world as W  # noqa: E402
import fit  # noqa: E402

rng = np.random.default_rng(1911)
AREA = bpy.data.collections.new("ep2_area_vault")
bpy.context.scene.collection.children.link(AREA)
W.AREA = AREA

# ------------------------------------------------------------------ the plan (runtime X, Z)

HOUSE = (-5.5, 5.5, -38.0, -21.0)     # the scripture house's wall lines
FLOOR = 1.32                          # its raised floor
EAVE = FLOOR + 3.2
RIDGE = FLOOR + 6.1
SCREEN_Z = -27.6                      # the carved screen between the reading hall and the inner hall
STEPS = (-1.6, 1.6, -20.4, -17.6)     # the front steps: x0, x1, top z, foot z
MIRRORS = [(-2.0, -29.8), (1.6, -31.0), (-1.0, -33.0)]
HOLE = (-2.0, -29.8)                  # where the tiles have fallen in, over the first mirror
ARCHIVE = (0.0, -35.0)
LECTERNS = [(-2.0, -34.0), (2.0, -34.0)]
CABINET_Z = -37.45
TOWER = (-22.0, -2.0)
CHEA = (-12.0, 6.5)
DAWN = (-12.0, 8.5)
SALA = (7.0, 17.0, 3.0, 13.0)
WALK = (-28.0, 18.0, -40.5, 17.5)     # the clearing Sora can walk in
YARD = (-27.0, 4.0, -13.0, 16.5)      # the stupa yard, swept level
MEM = (69.0, 91.0, -16.0, 16.0)       # the memory clearing
SHRINE = (80.0, -7.0)
MEM_SPAWN = (80.0, 10.0)


def smooth(a, b, v):
    t = min(1.0, max(0.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def rect_dist(x, z, r):
    x0, x1, z0, z1 = r
    return math.hypot(max(x0 - x, 0, x - x1), max(z0 - z, 0, z - z1))


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)


PATH = [(0.0, -17.6), (0.0, -13.5), (-1.5, -9.0), (-3.0, -4.0), (-3.0, 1.0)]
AISLES = [((-26.0, 1.0), (3.0, 1.0)), ((-26.0, 9.6), (5.0, 9.6)), ((3.0, 1.0), (7.0, 8.0))]
MEM_PATH = [(80.0, 15.0), (79.4, 8.0), (80.6, 1.0), (80.0, -5.6)]


def path_dist(x, z):
    d = min(seg_dist(x, z, PATH[i], PATH[i + 1]) for i in range(len(PATH) - 1))
    return min(d, *(seg_dist(x, z, a, b) for a, b in AISLES))


def mem_path_dist(x, z):
    return min(seg_dist(x, z, MEM_PATH[i], MEM_PATH[i + 1]) for i in range(len(MEM_PATH) - 1))


def forest_h(x, z):
    return (0.18 * math.sin(x * 0.13 + 0.4) * math.cos(z * 0.12 - 1.1) + 0.07 * math.sin(x * 0.39 + z * 0.31 + 1.0)
            + 0.04 * math.sin(x * 0.93 - z * 0.81) - 0.04)


def H(x, z):
    """The ground's height at runtime (x, z)."""
    if x > 50:
        # The memory forest: rolling ground, the trodden path and the shrine's ground level.
        h = forest_h(x, z) * smooth(0.0, 2.5, min(mem_path_dist(x, z), math.hypot(x - SHRINE[0], z - SHRINE[1]) - 1.6))
        return h
    # Swept level in the stupa yard and round the scripture house, the forest rolling beyond.
    clear = min(rect_dist(x, z, YARD), rect_dist(x, z, (-8.5, 18.0, -41.0, -13.0)), rect_dist(x, z, SALA))
    h = forest_h(x, z) * smooth(0.5, 4.5, clear)
    # Old ground, not a table top: a few centimetres of settling between the rows.
    h += 0.025 * math.sin(x * 0.7 + 0.3) * math.sin(z * 0.6 - 0.8) * smooth(0.3, 2.0, path_dist(x, z)) * (1 - smooth(0.0, 1.0, -rect_dist(x, z, YARD)))
    return h


def kind_at(x, z):
    if x > 50:
        return "memory_path" if mem_path_dist(x, z) < 0.8 else "memory"
    if math.hypot(x - TOWER[0], z - TOWER[1]) < 4.2:
        return "ash"
    if path_dist(x, z) < 0.9 or (abs(x) < 2.2 and -20.4 < z < -16.5):
        return "path"
    if rect_dist(x, z, YARD) < 0.01 or rect_dist(x, z, SALA) < 1.0 or rect_dist(x, z, (-8.0, 8.0, -40.0, -14.0)) < 0.01:
        return "yard"
    return "floor"


def materials():
    m = {}
    for key, tex, tint, tile in [
        ("yard", "red_dirt_mud_01", (0.52, 0.42, 0.34), 2.0),
        ("path", "red_laterite_soil_stones", (0.55, 0.42, 0.33), 1.6),
        ("floor", "dry_decay_leaves", (0.56, 0.51, 0.44), 2.2),
        ("ash", "burned_ground_01", (0.5, 0.48, 0.45), 2.0),
        ("memory", "forest_ground_04", (0.5, 0.5, 0.42), 2.4),
        ("memory_path", "brown_mud_leaves_01", (0.58, 0.52, 0.44), 1.6),
        ("laterite", "red_laterite_soil_stones", (0.66, 0.44, 0.33), 0.8),
        ("brick", "red_brick", (0.52, 0.37, 0.3), 1.1),
        ("plaster", "white_plaster_rough_01", (0.6, 0.58, 0.52), 1.8),
        ("plaster_old", "rough_plaster_broken", (0.58, 0.55, 0.48), 1.4),
        ("lime", "painted_plaster_wall", (0.62, 0.6, 0.54), 1.6),
        ("tiles", "clay_roof_tiles_02", (0.6, 0.45, 0.38), 1.6),
        ("teak", "dark_wooden_planks", (0.55, 0.42, 0.32), 1.0),
        ("teak_old", "weathered_brown_planks", (0.5, 0.41, 0.33), 1.2),
        ("floorboards", "old_planks_02", (0.48, 0.39, 0.3), 1.2),
        ("shutter", "wood_shutter", (0.5, 0.42, 0.34), 1.0),
        ("concrete", "concrete_floor_worn_001", (0.55, 0.54, 0.5), 2.0),
        ("mat", "tatami_mat_borderless", (0.72, 0.62, 0.45), 0.8),
        ("linen", "rough_linen", (0.6, 0.56, 0.48), 0.6),
        ("bark", "bark_brown_02", (0.5, 0.44, 0.38), 1.6),
        ("bamboo", "bamboo_wall", (0.62, 0.55, 0.4), 0.8),
        ("moss_stone", "mossy_sandstone", (0.55, 0.55, 0.48), 1.0),
        ("iron", "rusty_metal", (0.42, 0.33, 0.27), 1.0),
    ]:
        m[key] = library_material(tex, "M_ep2_vault_" + key, tint=tint, tile=tile)
    for key, col, rough, metal in [
        ("lacquer", (0.2, 0.025, 0.018), 0.35, 0.0), ("lacquer_black", (0.025, 0.018, 0.015), 0.3, 0.0),
        ("gilt", (0.5, 0.36, 0.12), 0.35, 0.85), ("silver", (0.62, 0.62, 0.6), 0.18, 1.0),
        ("mirror", (0.78, 0.76, 0.7), 0.06, 1.0), ("bronze", (0.36, 0.24, 0.12), 0.38, 0.9),
        ("brass", (0.55, 0.38, 0.14), 0.32, 0.92), ("paper", (0.72, 0.68, 0.58), 0.95, 0.0),
        ("paper_old", (0.6, 0.54, 0.42), 0.95, 0.0), ("ink", (0.04, 0.04, 0.06), 0.9, 0.0),
        ("cover_red", (0.32, 0.07, 0.05), 0.8, 0.0), ("cover_blue", (0.08, 0.14, 0.3), 0.8, 0.0),
        ("rope", (0.42, 0.33, 0.2), 0.9, 0.0), ("wax", (0.8, 0.76, 0.64), 0.6, 0.0),
        ("soot", (0.035, 0.03, 0.028), 1.0, 0.0), ("egg", (0.86, 0.8, 0.68), 0.45, 0.0),
        ("tea", (0.16, 0.08, 0.03), 0.05, 0.0), ("porcelain", (0.78, 0.77, 0.72), 0.22, 0.0),
        ("rice", (0.86, 0.84, 0.76), 0.7, 0.0), ("cloth_white", (0.6, 0.58, 0.52), 0.9, 0.0),
        ("steel", (0.32, 0.33, 0.34), 0.35, 0.95), ("leaf_dry", (0.36, 0.25, 0.13), 0.9, 0.0),
    ]:
        m[key] = plain("M_ep2_vault_" + key, col, rough=rough, metal=metal)
    m["flame"] = plain("M_ep2_vault_flame", (1.0, 0.62, 0.25), rough=0.5, emission=(1.0, 0.6, 0.22), strength=6.0)
    # The stupa kit's dressing (pagoda_stupa.memorial) and the offerings (pagoda_offerings).
    from pagoda_ruin import ruin_materials
    from pagoda_offerings import offering_materials
    rm = ruin_materials()
    m.update({k: v for k, v in rm.items() if k not in m})
    m["wax"] = rm["wax"]
    m["tiles"].use_backface_culling = False
    m["clay"] = plain("M_ep2_vault_clay", (0.4, 0.24, 0.15), rough=0.85)
    m["bone"] = plain("M_ep2_vault_bone", (0.6, 0.57, 0.5), rough=0.8)
    m["old_brick"] = rm["brick"]
    m.update(offering_materials())
    return m


m = materials()
W.M = m

# ------------------------------------------------------------------ ground


def grid(name, x0, x1, z0, z1, step, kinds=True):
    xs = np.arange(x0, x1 + 0.001, step)
    zs = np.arange(z0, z1 + 0.001, step)
    nx = len(xs)
    verts = [(float(x), float(z), H(float(x), float(z))) for z in zs for x in xs]
    by_kind = {}
    for j in range(len(zs) - 1):
        for i in range(nx - 1):
            a = j * nx + i
            k = kind_at(xs[i] + step / 2, zs[j] + step / 2) if kinds else name
            by_kind.setdefault(k, []).append((a, a + 1, a + nx + 1, a + nx))
    for kind, faces in by_kind.items():
        used = sorted({v for f in faces for v in f})
        remap = {v: k for k, v in enumerate(used)}
        me = bpy.data.meshes.new(f"ground_{name}_{kind}")
        me.from_pydata([verts[v] for v in used], [], [tuple(remap[v] for v in f) for f in faces])
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(m[kind])
        o = bpy.data.objects.new(f"ground_{name}_{kind}", me)
        AREA.objects.link(o)
        world_uvs(o)


def walk_ground(name, x0, x1, z0, z1, surface):
    cx = np.arange(x0, x1 + 0.001, 1.0)
    cz = np.arange(z0, z1 + 0.001, 1.0)
    cv = [(float(x), float(z), H(float(x), float(z)) - 0.01) for z in cz for x in cx]
    cf = []
    for j in range(len(cz) - 1):
        for i in range(len(cx) - 1):
            a = j * len(cx) + i
            cf.append((a, a + 1, a + len(cx) + 1, a + len(cx)))
    me = bpy.data.meshes.new("col_ground_" + name)
    me.from_pydata(cv, [], cf)
    o = bpy.data.objects.new("col_ground_" + name, me)
    AREA.objects.link(o)
    o["surface"] = surface
    o.hide_render = True


grid("main", -40.0, 30.0, -50.0, 26.0, 0.5)
grid("memory", 60.0, 100.0, -24.0, 24.0, 0.5)
walk_ground("main", -29.0, 19.0, -41.0, 18.0, "dirt")
walk_ground("memory", 68.0, 92.0, -17.0, 17.0, "leaves")


def wall_line(name, x0, z0, x1, z1, h=4.0):
    x0, x1 = min(x0, x1), max(x0, x1)
    z0, z1 = min(z0, z1), max(z0, z1)
    collider("boundary_" + name, AREA, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, -1.0, h, "dirt")


x0, x1, z0, z1 = WALK
wall_line("north", x0, z0, x1, z0)
wall_line("south", x0, z1, x1, z1)
wall_line("west", x0, z0, x0, z1)
wall_line("east", x1, z0, x1, z1)
x0, x1, z0, z1 = MEM
wall_line("mem_north", x0, z0, x1, z0)
wall_line("mem_south", x0, z1, x1, z1)
wall_line("mem_west", x0, z0, x0, z1)
wall_line("mem_east", x1, z0, x1, z1)

# ------------------------------------------------------------------ masonry and roofs


def masonry_wall(name, a, b, floor, height, openings=(), thick=0.34):
    """Brick under lime plaster from a to b (x, z), cut round `openings` (s0, s1, h0, h1):
    s along the wall in world units, h above the floor. The plaster has fallen to the brick in
    patches, more toward the ground where the damp rises; teak lintels over the openings."""
    (ax, az), (bx, bz) = a, b
    along_x = abs(bx - ax) > abs(bz - az)
    s0, s1 = (min(ax, bx), max(ax, bx)) if along_x else (min(az, bz), max(az, bz))
    fixed = az if along_x else ax
    cuts = sorted(openings)
    # Solid pieces: full-height piers between the openings, and the walling above and below each.
    pieces = []
    s = s0
    for o0, o1, h0, h1 in cuts:
        if o0 > s:
            pieces.append((s, o0, 0.0, height))
        if h0 > 0.01:
            pieces.append((o0, o1, 0.0, h0))
        if h1 < height - 0.01:
            pieces.append((o0, o1, h1, height))
        s = o1
    if s < s1:
        pieces.append((s, s1, 0.0, height))

    def slab(nm, p0, p1, q0, q1, n0, n1, mat, edge=0.006):
        if along_x:
            return box(nm, AREA, p0, p1, n0, n1, floor + q0, floor + q1, mat, edge=edge)
        return box(nm, AREA, n0, n1, p0, p1, floor + q0, floor + q1, mat, edge=edge)

    for p0, p1, q0, q1 in pieces:
        slab(name + "_brick", p0, p1, q0, q1, fixed - thick / 2 + 0.015, fixed + thick / 2 - 0.015, m["old_brick"], edge=0.004)
        # Plaster skins, in bays: some whole, some fallen away below a ragged line.
        p = p0
        while p < p1 - 0.05:
            w = min(p1, p + rng.uniform(0.5, 1.6))
            for side in (-1, 1):
                if rng.random() < 0.18:
                    continue
                top = q1 - (rng.uniform(0.2, 1.2) if rng.random() < 0.2 else 0.0)
                bottom = q0 + (rng.uniform(0.1, 0.75) if q0 < 0.05 and rng.random() < 0.55 else 0.0)
                if top - bottom < 0.08:
                    continue
                n = fixed + side * (thick / 2 - 0.015)
                lo, hi = (n, n + 0.016) if side > 0 else (n - 0.016, n)
                slab(name + "_plaster", p, w, bottom, top, lo, hi, m["plaster"] if rng.random() < 0.7 else m["plaster_old"])
            p = w
    # A plinth band at the foot, inside and out, and a cornice at the top.
    for side in (-1, 1):
        n = fixed + side * thick / 2
        lo, hi = (n, n + 0.04) if side > 0 else (n - 0.04, n)
        slab(name + "_dado", s0, s1, 0.0, 0.14, lo, hi, m["plaster_old"])
    slab(name + "_cornice", s0 - 0.04, s1 + 0.04, height - 0.12, height, fixed - thick / 2 - 0.06, fixed + thick / 2 + 0.06,
         m["lime"], edge=0.012)
    for o0, o1, h0, h1 in cuts:
        slab(name + "_lintel", o0 - 0.18, o1 + 0.18, h1, h1 + 0.16, fixed - thick / 2 + 0.03, fixed + thick / 2 - 0.03, m["teak"])
        if h0 > 0.01:
            slab(name + "_sill", o0 - 0.06, o1 + 0.06, h0 - 0.05, h0, fixed - thick / 2 - 0.03, fixed + thick / 2 + 0.03, m["lime"])
        # Plaster reveals lining the opening, so no brick end shows raw.
        for e in (o0, o1):
            slab(name + "_reveal", e - 0.012, e + 0.012, h0, h1, fixed - thick / 2, fixed + thick / 2, m["plaster"])
    return along_x, fixed, thick


def baluster_window(name, along_x, fixed, s0, s1, floor, h0, h1, thick):
    """Turned teak balusters set in the opening, the Khmer window, and a plank shutter inside."""
    n = max(3, int((s1 - s0) / 0.13))
    for k in range(n):
        s = s0 + (k + 0.5) * (s1 - s0) / n
        prof = [(0.0, 0.0), (0.034, 0.0), (0.034, 0.05), (0.022, 0.08), (0.04, 0.2), (0.046, 0.33), (0.03, 0.44),
                (0.03, 0.47), (0.046, 0.6), (0.04, 0.73), (0.022, 0.85), (0.034, 0.88), (0.034, 0.93), (0.0, 0.93)]
        h = h1 - h0
        prof = [(r, z * h / 0.93) for r, z in prof]
        x, z = (s, fixed) if along_x else (fixed, s)
        lathe(name + "_baluster", AREA, prof, x, z, floor + h0, m["teak_old"], segments=10)


def tile_slope(name, x_eave, x_ridge, z0, z1, eave, ridge, hole=None, course=0.3):
    """One slope of clay tiles: lapped courses, each a little proud of the one above it, so the
    roof reads in rows. Tiles within `hole` (x, z, r) have fallen in."""
    bm = bmesh.new()
    run = x_ridge - x_eave
    n = max(2, int(abs(run) / course))
    nz = max(2, int((z1 - z0) / 0.26))
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        xa, xb = x_eave + run * t0, x_eave + run * t1
        ya, yb = eave + (ridge - eave) * t0, eave + (ridge - eave) * t1
        for j in range(nz):
            za, zb = z0 + (z1 - z0) * j / nz, z0 + (z1 - z0) * (j + 1) / nz
            cx, cz = (xa + xb) / 2, (za + zb) / 2
            if hole and math.hypot(cx - hole[0], cz - hole[1]) < hole[2] * (0.8 + 0.4 * math.sin(j * 2.3 + i * 1.7)):
                continue
            lift = 0.028 + 0.004 * math.sin(j * 1.9 + i * 0.7)
            v = [bm.verts.new((xa, za, ya + lift)), bm.verts.new((xa, zb, ya + lift)),
                 bm.verts.new((xb, zb, yb)), bm.verts.new((xb, za, yb))]
            bm.faces.new(list(reversed(v)) if run > 0 else v)
            # The tile's lip: a short face down from the lapped edge.
            w = [bm.verts.new((xa, za, ya)), bm.verts.new((xa, zb, ya))]
            lip = [w[0], w[1], v[1], v[0]]
            bm.faces.new(list(reversed(lip)) if run > 0 else lip)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m["tiles"])
    o = bpy.data.objects.new(name, me)
    AREA.objects.link(o)
    world_uvs(o)
    # The underside: the battens' shadow side, so the roof is never paper-thin from inside.
    under = mesh_object(name + "_under", AREA, [(x_eave, z0, eave - 0.005), (x_eave, z1, eave - 0.005),
                                                 (x_ridge, z1, ridge - 0.005), (x_ridge, z0, ridge - 0.005)],
                        [(0, 1, 2, 3) if run > 0 else (3, 2, 1, 0)], m["teak_old"])
    if hole:
        # Cut the underside round the hole as well.
        bm = bmesh.new()
        bm.from_mesh(under.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=24, use_grid_fill=True)
        dead = []
        for f in bm.faces:
            c = under.matrix_world @ f.calc_center_median()
            if math.hypot(c.x - hole[0], c.y - hole[1]) < hole[2] * 0.85:
                dead.append(f)
        bmesh.ops.delete(bm, geom=dead, context="FACES")
        bm.to_mesh(under.data)
        bm.free()
        world_uvs(under)
    return o


def tiled_gable_roof(name, x0, x1, z0, z1, eave, ridge, hole=None, trusses=True, gables=None):
    """A gable roof, the ridge along z: clay tiles on battens and teak rafters, ridge tiles,
    plastered gable ends with a carved barge board and a chovea finial at each apex."""
    xc = (x0 + x1) / 2
    tile_slope(name + "_tiles_w", x0, xc, z0, z1, eave, ridge, hole=hole if hole and hole[0] < xc else None)
    tile_slope(name + "_tiles_e", x1, xc, z0, z1, eave, ridge, hole=hole if hole and hole[0] > xc else None)
    for k in range(int((z1 - z0) / 0.34)):
        z = z0 + 0.1 + k * 0.34
        lathe(name + "_ridge_tile", AREA, [(0.0, 0.0), (0.1, 0.0), (0.12, 0.04), (0.11, 0.09), (0.06, 0.12), (0.0, 0.125)],
              xc, z, ridge - 0.02, m["tiles"], segments=8)
    box(name + "_ridge_beam", AREA, xc - 0.07, xc + 0.07, z0, z1, ridge - 0.3, ridge - 0.04, m["teak"], edge=0.01)
    for z in np.arange(z0 + 0.3, z1 - 0.1, 0.62):
        for a in (x0, x1):
            tube(name + "_rafter", AREA, [(a + (0.15 if a < xc else -0.15), z, eave - 0.06), (xc, z, ridge - 0.08)],
                 0.035, m["teak_old"], sides=4)
    for t in (0.2, 0.45, 0.7):
        for a in (x0, x1):
            px = a + (xc - a) * t
            py = eave + (ridge - eave) * t - 0.08
            box(name + "_purlin", AREA, px - 0.04, px + 0.04, z0, z1, py - 0.06, py, m["teak"], edge=0.006)
    if trusses:
        for z in np.linspace(z0 + 1.2, z1 - 1.2, max(2, int((z1 - z0) / 3.2))):
            box(name + "_tie_beam", AREA, x0 + 0.3, x1 - 0.3, z - 0.09, z + 0.09, eave - 0.3, eave - 0.06, m["teak"], edge=0.012)
            box(name + "_king_post", AREA, xc - 0.07, xc + 0.07, z - 0.07, z + 0.07, eave - 0.06, ridge - 0.3, m["teak"], edge=0.01)
            for a in (x0, x1):
                tube(name + "_strut", AREA, [(xc + (0.06 if a > xc else -0.06), z, eave + 0.5),
                                             ((a + xc) / 2, z, (eave + ridge) / 2 - 0.12)], 0.045, m["teak"], sides=4)
    base = eave + 0.35
    bx = (base - eave) / (ridge - eave) * (xc - x0)
    gz = gables or (z0 + 0.25, z1 - 0.25)
    for z, out in ((gz[0], -1), (gz[1], 1)):
        # The pediment: a plastered triangle on the wall's top, and the barge boards along its rakes.
        for dz, mat in ((0.0, m["plaster"]), (-out * 0.16, m["plaster_old"])):
            mesh_object(name + "_pediment", AREA, [(x0 + bx, z + dz, base), (x1 - bx, z + dz, base), (xc, z + dz, ridge - 0.1)],
                        [(0, 1, 2), (2, 1, 0)], mat)
        z = z0 + 0.25 if out < 0 else z1 - 0.25
        for a in (x0, x1):
            tube(name + "_barge", AREA, [(a - (0.05 if a < xc else -0.05), z + out * 0.06, eave - 0.05), (xc, z + out * 0.06, ridge + 0.06)],
                 0.06, m["teak"], sides=4)
            # The hang hong at the eave: the barge board's foot curled up into a naga's head.
            tube(name + "_hang_hong", AREA, [(a, z + out * 0.06, eave - 0.05), (a + (-0.2 if a < xc else 0.2), z + out * 0.06, eave + 0.05),
                                             (a + (-0.26 if a < xc else 0.26), z + out * 0.06, eave + 0.28)],
                 0.04, m["gilt"], sides=5, radius_end=0.012)
        # The chovea at the apex: a slender finial curving up and out, the gilding mostly gone.
        tube(name + "_chovea", AREA, [(xc, z + out * 0.06, ridge + 0.02), (xc, z + out * 0.14, ridge + 0.42),
                                      (xc, z + out * 0.32, ridge + 0.78), (xc, z + out * 0.46, ridge + 0.86)],
             0.055, m["gilt"], sides=6, radius_end=0.01)


def hip_roof(name, x0, x1, z0, z1, eave, ridge):
    """A hipped clay-tile roof (the sala, the tower's skirt)."""
    xc, zc = (x0 + x1) / 2, (z0 + z1) / 2
    ins = min(x1 - x0, z1 - z0) / 2
    rx0, rx1 = (xc, xc) if (x1 - x0) <= (z1 - z0) else (x0 + ins, x1 - ins)
    rz0, rz1 = (z0 + ins, z1 - ins) if (x1 - x0) <= (z1 - z0) else (zc, zc)
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    tops = [(rx0, rz0), (rx1, rz0), (rx1, rz1), (rx0, rz1)]
    faces = []
    verts = []
    for k in range(4):
        a, b = corners[k], corners[(k + 1) % 4]
        ta, tb = tops[k], tops[(k + 1) % 4]
        base = len(verts)
        n = 10
        # Courses across each face, lapped, as tile_slope.
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            pa0 = (a[0] + (ta[0] - a[0]) * t0, a[1] + (ta[1] - a[1]) * t0, eave + (ridge - eave) * t0)
            pb0 = (b[0] + (tb[0] - b[0]) * t0, b[1] + (tb[1] - b[1]) * t0, eave + (ridge - eave) * t0)
            pa1 = (a[0] + (ta[0] - a[0]) * t1, a[1] + (ta[1] - a[1]) * t1, eave + (ridge - eave) * t1)
            pb1 = (b[0] + (tb[0] - b[0]) * t1, b[1] + (tb[1] - b[1]) * t1, eave + (ridge - eave) * t1)
            i0 = len(verts)
            verts += [(pa0[0], pa0[1], pa0[2] + 0.03), (pb0[0], pb0[1], pb0[2] + 0.03), pb1, pa1, pa0, pb0]
            faces.append((i0, i0 + 1, i0 + 2, i0 + 3))
            faces.append((i0 + 4, i0 + 5, i0 + 1, i0))
        del base
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(m["tiles"])
    me.update()
    # Outward normals: every face should point up.
    for p in me.polygons:
        if p.normal.z < 0:
            p.flip()
    o = bpy.data.objects.new(name, me)
    AREA.objects.link(o)
    world_uvs(o)
    for k in range(4):
        a, ta = corners[k], tops[k]
        tube(name + "_hip", AREA, [(a[0], a[1], eave + 0.05), (ta[0], ta[1], ridge + 0.06)], 0.07, m["tiles"], sides=5)
    if (rx0, rz0) != (rx1, rz1):
        tube(name + "_ridge", AREA, [(rx0, rz0, ridge + 0.06), (rx1, rz1, ridge + 0.06)], 0.08, m["tiles"], sides=6)
    under = mesh_object(name + "_soffit", AREA, [(x0, z0, eave - 0.01), (x1, z0, eave - 0.01), (x1, z1, eave - 0.01), (x0, z1, eave - 0.01)],
                        [(3, 2, 1, 0)], m["teak_old"])
    return o, under


# ------------------------------------------------------------------ the scripture house


def scripture_house():
    hx0, hx1, hz0, hz1 = HOUSE
    t = 0.34
    # The laterite plinth, a moulded base and a brick cornice; the floor of teak boards.
    box("library_plinth", AREA, hx0 - 0.6, hx1 + 0.6, hz0 - 0.6, hz1 + 0.6, -0.3, FLOOR - 0.12, m["laterite"], edge=0.03)
    box("library_plinth_base", AREA, hx0 - 0.75, hx1 + 0.75, hz0 - 0.75, hz1 + 0.75, -0.3, 0.22, m["laterite"], edge=0.04)
    box("library_plinth_cornice", AREA, hx0 - 0.68, hx1 + 0.68, hz0 - 0.68, hz1 + 0.68, FLOOR - 0.2, FLOOR - 0.08, m["brick"], edge=0.02)
    box("library_ledge", AREA, hx0 - 0.6, hx1 + 0.6, hz0 - 0.6, hz1 + 0.6, FLOOR - 0.08, FLOOR - 0.02, m["laterite"], edge=0.02)
    W.deck("library_floor", hx0 + 0.15, hx1 - 0.15, hz0 + 0.15, hz1 - 0.15, FLOOR - 0.06, FLOOR, m["floorboards"], along_x=False, rng=rng)
    collider("library_plinth", AREA, hx0 - 0.6, hx1 + 0.6, hz0 - 0.6, hz1 + 0.6, -0.3, FLOOR, "teak")
    # The walls: the south door, balustered windows east and west, the north wall blind.
    h = EAVE - FLOOR + 0.15
    win = [(-23.4, -22.4), (-26.2, -25.2), (-30.6, -29.6), (-34.4, -33.4)]
    for side, x in (("w", hx0), ("e", hx1)):
        along_x, fixed, thick = masonry_wall(f"library_wall_{side}", (x, hz0), (x, hz1), FLOOR, h,
                                             openings=[(a, b, 0.85, 2.25) for a, b in win], thick=t)
        for a, b in win:
            baluster_window(f"library_window_{side}", along_x, fixed, a + 0.02, b - 0.02, FLOOR, 0.85, 2.25, thick)
            # The shutters, folded back against the inside face.
            W.shutters(f"library_shutter_{side}", (x + (0.2 if side == "w" else -0.2), a, b), FLOOR + 0.86, FLOOR + 2.24,
                       m["shutter"], axis="z", open_deg=88, out=1 if side == "w" else -1)
        collider(f"library_wall_{side}", AREA, x - t / 2, x + t / 2, hz0, hz1, FLOOR, EAVE + 0.5, "stone")
    masonry_wall("library_wall_n", (hx0, hz0), (hx1, hz0), FLOOR, h, thick=t)
    collider("library_wall_n", AREA, hx0, hx1, hz0 - t / 2, hz0 + t / 2, FLOOR, EAVE + 0.5, "stone")
    masonry_wall("library_wall_s", (hx0, hz1), (hx1, hz1), FLOOR, h, openings=[(-0.8, 0.8, 0.0, 2.45)], thick=t)
    collider("library_wall_s_a", AREA, hx0, -0.8, hz1 - t / 2, hz1 + t / 2, FLOOR, EAVE + 0.5, "stone")
    collider("library_wall_s_b", AREA, 0.8, hx1, hz1 - t / 2, hz1 + t / 2, FLOOR, EAVE + 0.5, "stone")
    collider("library_door_head", AREA, -0.8, 0.8, hz1 - t / 2, hz1 + t / 2, FLOOR + 2.45, EAVE + 0.5, "stone")
    # The door: two heavy teak leaves standing open into the hall, a carved panel on each.
    W.shutters("library_door", (hz1 - 0.2, -0.78, 0.78), FLOOR + 0.02, FLOOR + 2.42, m["teak"], axis="x", open_deg=95, out=-1)
    box("library_threshold", AREA, -0.86, 0.86, hz1 - t / 2 - 0.04, hz1 + t / 2 + 0.04, FLOOR - 0.02, FLOOR + 0.05, m["teak"], edge=0.008)
    # The roof, the fallen tiles over the first mirror; the porch's gable over the door.
    tiled_gable_roof("library_roof", hx0 - 0.95, hx1 + 0.95, hz0 - 0.9, hz1 + 0.6, EAVE - 0.2, RIDGE, hole=(HOLE[0], HOLE[1], 0.75),
                     gables=(hz0 - t / 2, hz1 + t / 2))
    tiled_gable_roof("library_porch_roof", -2.35, 2.35, hz1 + 0.15, hz1 + 1.55, EAVE - 0.55, EAVE + 0.75, trusses=False)
    for px in (-2.05, 2.05):
        box("library_porch_post", AREA, px - 0.1, px + 0.1, hz1 + 1.3 - 0.1, hz1 + 1.3 + 0.1, FLOOR, EAVE - 0.5, m["teak"], edge=0.012)
        box("library_porch_base", AREA, px - 0.16, px + 0.16, hz1 + 1.3 - 0.16, hz1 + 1.3 + 0.16, FLOOR - 0.02, FLOOR + 0.14, m["lime"], edge=0.01)
        collider("library_porch_post", AREA, px - 0.12, px + 0.12, hz1 + 1.18, hz1 + 1.42, FLOOR, EAVE, "teak")
    box("library_porch_beam", AREA, -2.25, 2.25, hz1 + 1.22, hz1 + 1.38, EAVE - 0.62, EAVE - 0.48, m["teak"], edge=0.01)
    # The landing outside the door.
    box("library_landing", AREA, -2.3, 2.3, hz1 + 0.17, hz1 + 1.5, FLOOR - 0.1, FLOOR, m["laterite"], edge=0.015)
    # The steps down to the yard, a naga balustrade on each side.
    sx0, sx1, top_z, foot_z = STEPS
    n = 6
    run = (foot_z - top_z) / n
    for k in range(n):
        za = top_z + run * k
        top = FLOOR * (n - k) / (n + 1)
        box("library_step", AREA, sx0, sx1, za - 0.02, za + run, -0.2, top, m["laterite"], edge=0.012)
    ramp = mesh_object("col_library_steps", AREA, [(sx0 - 0.1, foot_z + 0.1, 0.0), (sx1 + 0.1, foot_z + 0.1, 0.0),
                                                   (sx1 + 0.1, top_z - 0.2, FLOOR), (sx0 - 0.1, top_z - 0.2, FLOOR)], [(0, 1, 2, 3)])
    ramp["surface"] = "stone"
    ramp.hide_render = True
    for sx, s in ((sx0 - 0.22, -1), (sx1 + 0.22, 1)):
        tube("library_naga_body", AREA, [(sx, top_z - 0.1, FLOOR + 0.62), (sx, foot_z + 0.35, 0.62)], 0.13, m["lime"], sides=10)
        box("library_naga_wall", AREA, sx - 0.13, sx + 0.13, top_z - 0.1, foot_z + 0.35, -0.2, 0.55, m["plaster_old"], edge=0.01)
        wedge = mesh_object("library_naga_wedge", AREA, [(sx - 0.13, top_z - 0.1, 0.55), (sx + 0.13, top_z - 0.1, 0.55),
                                                          (sx + 0.13, top_z - 0.1, FLOOR + 0.55), (sx - 0.13, top_z - 0.1, FLOOR + 0.55),
                                                          (sx - 0.13, foot_z + 0.35, 0.55), (sx + 0.13, foot_z + 0.35, 0.55)],
                            [(0, 1, 2, 3), (4, 5, 1, 0), (5, 2, 1), (4, 0, 3), (3, 2, 5, 4)], m["plaster_old"])
        box("library_naga_pedestal", AREA, sx - 0.24, sx + 0.24, foot_z - 0.1, foot_z + 0.45, 0.0, 0.62, m["laterite"], edge=0.02)
        collider("library_naga_" + ("w" if s < 0 else "e"), AREA, sx - 0.25, sx + 0.25, top_z - 0.1, foot_z + 0.45, -0.2, FLOOR + 0.9, "stone")
    try:
        import pagoda_scans
        for sx, yaw in ((sx0 - 0.22, math.pi), (sx1 + 0.22, math.pi)):
            pagoda_scans.scan(AREA, "naga_finial", f"library_naga_head_{'we'[sx > 0]}", height=0.95,
                              at=(sx, foot_z + 0.17, 0.62), yaw=yaw)
    except Exception as e:  # the scans are optional: without them the balustrade ends square
        print("[vault] naga scan skipped:", e)
    # The carved screen between the reading hall and the inner hall, open at its middle.
    for a, b in ((hx0 + t / 2, -1.1), (1.1, hx1 - t / 2)):
        for px in np.arange(a + 0.06, b, 0.16):
            prof = [(0.0, 0.0), (0.03, 0.0), (0.03, 0.06), (0.022, 0.1), (0.036, 0.5), (0.04, 0.9), (0.026, 1.3), (0.036, 1.7),
                    (0.022, 1.98), (0.03, 2.02), (0.0, 2.02)]
            lathe("library_screen_baluster", AREA, prof, px, SCREEN_Z, FLOOR + 0.12, m["teak"], segments=8)
        box("library_screen_sill", AREA, a, b, SCREEN_Z - 0.07, SCREEN_Z + 0.07, FLOOR, FLOOR + 0.12, m["teak"], edge=0.01)
        box("library_screen_rail", AREA, a, b, SCREEN_Z - 0.07, SCREEN_Z + 0.07, FLOOR + 2.14, FLOOR + 2.3, m["teak"], edge=0.01)
        box("library_screen_panel", AREA, a, b, SCREEN_Z - 0.03, SCREEN_Z + 0.03, FLOOR + 2.3, EAVE - 0.32, m["teak_old"], edge=0.006)
        collider("library_screen", AREA, a, b, SCREEN_Z - 0.1, SCREEN_Z + 0.1, FLOOR, EAVE, "teak")
    for px in (-1.1, 1.1):
        box("library_screen_post", AREA, px - 0.09, px + 0.09, SCREEN_Z - 0.09, SCREEN_Z + 0.09, FLOOR, EAVE - 0.3, m["teak"], edge=0.012)
    box("library_screen_head", AREA, -1.2, 1.2, SCREEN_Z - 0.09, SCREEN_Z + 0.09, FLOOR + 2.3, FLOOR + 2.5, m["teak"], edge=0.012)
    # What came down through the roof: tile shards, a split batten, leaves, the boards stained.
    for k in range(26):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.45, 1.5)
        x, z = HOLE[0] + math.cos(a) * r, HOLE[1] + math.sin(a) * r
        if math.hypot(x - MIRRORS[1][0], z - MIRRORS[1][1]) < 0.5:
            continue
        w, d = rng.uniform(0.06, 0.2), rng.uniform(0.05, 0.14)
        box("library_tile_shard", AREA, x - w / 2, x + w / 2, z - d / 2, z + d / 2, FLOOR, FLOOR + 0.012, m["tiles"],
            tilt=(0, 0, rng.uniform(0, math.pi)), edge=0.002)
    tube("library_fallen_batten", AREA, [(HOLE[0] - 1.0, HOLE[1] + 0.9, FLOOR + 0.03), (HOLE[0] + 0.3, HOLE[1] + 1.4, FLOOR + 0.03)],
         0.025, m["teak_old"], sides=4)
    W.puddle("library_damp", HOLE[0] + 0.25, HOLE[1] + 0.35, 1.0, 0.7, FLOOR + 0.004, m["tea"], rng)
    leaves = VN.poly_haven("bark_debris_01")
    for k in range(6):
        x, z = HOLE[0] + rng.uniform(-1.2, 1.2), HOLE[1] + rng.uniform(-1.0, 1.3)
        if math.hypot(x - HOLE[0], z - HOLE[1]) > 0.4:
            VN.put(AREA, leaves[k % len(leaves)], x, z, None, rng.uniform(0, math.tau), rng.uniform(0.4, 0.6), sink=0.0, z=FLOOR)


scripture_house()

# ------------------------------------------------------------------ inside: the reading hall


def reading_hall():
    hx0, hx1, hz0, hz1 = HOUSE
    f = FLOOR
    # Woven mats down the hall where the monks sat to read.
    for k, (mx, mz) in enumerate([(-2.6, -23.4), (-2.6, -25.4), (2.2, -24.4)]):
        box("reading_mat", AREA, mx - 0.9, mx + 0.9, mz - 0.6, mz + 0.6, f, f + 0.012, m["mat"], tilt=(0, 0, rng.uniform(-0.05, 0.05)), edge=0.002)
    # The abbot's register, open on a low table.
    W.model("chinese_tea_table", -2.6, -24.4, f, 90, name="reading_table", height=0.34)
    collider("reading_table", AREA, -3.15, -2.05, -24.8, -24.0, f, f + 0.36, "teak")
    top = f + 0.34

    def ledger():
        W.open_book("abbot_ledger_book", (-2.6, -24.4, top), 0.52, {**m, "cover_blue": m["cover_red"]})
        box("abbot_ledger_ribbon", AREA, -2.6 - 0.004, -2.6 + 0.004, -24.4 + 0.12, -24.4 + 0.2, top + 0.002, top + 0.012, m["cover_red"])
    W.usable("abbot_ledger", -2.6, -24.4, top + 0.06, ledger)
    W.model("brass_candleholders", -2.45, -24.6, top, 0, name="reading_candle", height=0.14)
    box("reading_stack", AREA, -2.05, -1.82, -25.35, -25.18, f + 0.012, f + 0.072, m["cover_blue"], tilt=(0, 0, 0.12), edge=0.003)
    # The altar on the east wall: the Buddha, brass, an oil lamp kept burning.
    ax0, ax1, az0, az1 = hx1 - 0.95, hx1 - 0.2, -25.4, -23.2
    box("hall_altar_base", AREA, ax0, ax1, az0, az1, f, f + 0.55, m["lacquer"], edge=0.02)
    box("hall_altar_top", AREA, ax0 + 0.15, ax1, az0 + 0.2, az1 - 0.2, f + 0.55, f + 0.9, m["lacquer"], edge=0.015)
    for z in (az0, az1):
        box("hall_altar_gilt", AREA, ax0 - 0.005, ax1, z - 0.012, z + 0.012, f + 0.08, f + 0.5, m["gilt"], edge=0.003)
    collider("hall_altar", AREA, ax0, ax1, az0, az1, f, f + 0.95, "teak")
    try:
        import pagoda_scans
        pagoda_scans.scan(AREA, "buddha_seated", "hall_buddha", height=0.62, at=((ax0 + 0.15 + ax1) / 2, (az0 + az1) / 2, f + 0.9),
                          yaw=-math.pi / 2)
    except Exception as e:
        print("[vault] buddha scan skipped:", e)
    W.model("brass_candleholders", ax0 + 0.2, az0 + 0.2, f + 0.55, -90, name="hall_altar_candles", height=0.2)
    W.model("brass_vase_02", ax0 + 0.2, az1 - 0.22, f + 0.55, -90, name="hall_altar_vase", height=0.22)
    W.model("brass_pot_01", ax0 + 0.12, (az0 + az1) / 2, f + 0.55, 0, name="hall_incense_bowl", height=0.1)
    for j in range(6):
        tube("hall_incense", AREA, [(ax0 + 0.12 + (j - 2.5) * 0.012, (az0 + az1) / 2, f + 0.62),
                                    (ax0 + 0.12 + (j - 2.5) * 0.02, (az0 + az1) / 2 + rng.normal(0, 0.01), f + 0.82 + j * 0.01)],
             0.0025, m["red_cloth"], sides=3)
    W.oil_lamp("hall_altar_lamp", (ax0 + 0.25, (az0 + az1) / 2 + 0.36, f + 0.55), height=0.3)
    empty("light_flame_vault_altar", AREA, (ax0 + 0.25, (az0 + az1) / 2 + 0.36, f + 0.8), radius=5.2, intensity=1.5)
    # A cabinet of the hall's own books on the west wall, a reading stool and a bundle of candles.
    W.model("painted_wooden_cabinet", hx0 + 0.65, -23.6, f, 90, name="hall_cabinet", height=1.7)
    collider("hall_cabinet", AREA, hx0 + 0.18, hx0 + 1.12, -24.46, -22.74, f, f + 1.7, "teak")
    W.model("folding_wooden_stool", 1.6, -22.4, f, 25, name="hall_stool", height=0.42)
    # Brooms, a bucket: someone still sweeps the front of it.
    W.model("wooden_broom", hx1 - 0.35, -21.4, f, 0, name="hall_broom", height=1.3)
    W.model("wooden_bucket_01", hx1 - 0.7, -21.6, f, 30, name="hall_bucket", height=0.3)


reading_hall()

# ------------------------------------------------------------------ inside: the inner hall


def bundles(name, x, z, y, n, along_x=True):
    """Palm-leaf manuscript bundles stacked on a shelf: leaves between lacquered boards, tied."""
    for k in range(n):
        L, Wd = 0.5, 0.055
        h = rng.uniform(0.03, 0.06)
        off = (k - (n - 1) / 2) * 0.075
        cx, cz = (x, z + off) if along_x else (x + off, z)
        yaw = rng.normal(0, 0.03) + (0 if along_x else math.pi / 2)
        y0 = y
        box(name + "_board", AREA, cx - L / 2 - 0.01, cx + L / 2 + 0.01, cz - Wd / 2 - 0.004, cz + Wd / 2 + 0.004, y0, y0 + 0.007,
            m["lacquer_black"], tilt=(0, 0, yaw), edge=0.002)
        box(name + "_leaves", AREA, cx - L / 2, cx + L / 2, cz - Wd / 2, cz + Wd / 2, y0 + 0.007, y0 + 0.007 + h,
            m["leaf_dry"], tilt=(0, 0, yaw))
        box(name + "_board", AREA, cx - L / 2 - 0.01, cx + L / 2 + 0.01, cz - Wd / 2 - 0.004, cz + Wd / 2 + 0.004, y0 + 0.007 + h,
            y0 + 0.014 + h, m["lacquer_black"], tilt=(0, 0, yaw), edge=0.002)
        if rng.random() < 0.4:
            box(name + "_wrap", AREA, cx - 0.2, cx + 0.2, cz - Wd / 2 - 0.01, cz + Wd / 2 + 0.01, y0 + 0.014 + h, y0 + 0.05 + h,
                m["saffron"] if rng.random() < 0.5 else m["red_cloth"], tilt=(0, 0, yaw), edge=0.012)


def shelf_rack(name, x0, x1, z, y0, depth, levels, facing):
    """An open teak rack against a wall, its shelves loaded with bundles."""
    zb = z - facing * depth
    for x in (x0, x1):
        box(name + "_upright", AREA, x - 0.04, x + 0.04, min(z, zb), max(z, zb), y0, y0 + 0.45 * levels + 0.2, m["teak"], edge=0.006)
    for k in range(levels):
        y = y0 + 0.12 + 0.45 * k
        box(name + "_shelf", AREA, x0, x1, min(z, zb), max(z, zb), y, y + 0.025, m["teak_old"], edge=0.004)
        bundles(name + "_bundle", (x0 + x1) / 2, (z + zb) / 2, y + 0.025, int((x1 - x0) / 0.12) // 2 + 2, along_x=False)
    collider(name, AREA, x0 - 0.05, x1 + 0.05, min(z, zb), max(z, zb), y0, y0 + 0.45 * levels + 0.2, "teak")


def inner_hall():
    hx0, hx1, hz0, hz1 = HOUSE
    f = FLOOR
    # The archive cabinets along both long walls, doors shut, the lacquer crazed.
    for z in (-30.2, -32.6, -35.0):
        for side, x, rot in (("w", hx0 + 0.45, 90), ("e", hx1 - 0.45, -90)):
            W.model("chinese_cabinet", x, z, f, rot, name=f"archive_cabinet_{side}", height=2.0)
            collider(f"archive_cabinet_{side}", AREA, x - 0.3, x + 0.3, z - 0.62, z + 0.62, f, f + 2.0, "teak")
            # Bundles laid on the cabinet tops, as there is no more room inside.
            bundles(f"archive_top_{side}", x, z, f + 2.0, 4, along_x=True)
    # Open racks either side of the family cabinet on the north wall.
    shelf_rack("archive_rack_w", hx0 + 0.6, -1.25, hz0 + 0.18, f, 0.42, 4, -1)
    shelf_rack("archive_rack_e", 1.25, hx1 - 0.6, hz0 + 0.18, f, 0.42, 4, -1)
    # The palm-leaf manuscripts set out on a low table by the east cabinets.
    W.model("chinese_tea_table", 3.25, -29.0, f, 0, name="manuscript_table", height=0.36)
    collider("manuscript_table", AREA, 2.8, 3.7, -29.4, -28.6, f, f + 0.38, "teak")

    def manuscripts():
        import interior_props as IP
        IP.palm_leaf_manuscripts(AREA, {**m, "lacquer": m["lacquer"], "rope": m["rope"]}, 3.25, -29.05, f + 0.36)
    W.usable("palm_leaf", 3.25, -29.0, f + 0.45, manuscripts)
    box("manuscript_mat", AREA, 2.5, 4.0, -28.2, -27.85, f, f + 0.01, m["mat"], edge=0.002)
    # The reading stands, each with its page of the record laid open.
    for k, (x, z) in enumerate(LECTERNS):
        box("lectern_foot", AREA, x - 0.3, x + 0.3, z - 0.25, z + 0.25, f, f + 0.06, m["teak"], edge=0.008)
        box("lectern_post", AREA, x - 0.05, x + 0.05, z - 0.05, z + 0.05, f + 0.06, f + 0.56, m["teak"], edge=0.006)
        desk = box("lectern_desk", AREA, x - 0.32, x + 0.32, z - 0.24, z + 0.24, f + 0.56, f + 0.6, m["teak"], edge=0.006)
        box("lectern_lip", AREA, x - 0.32, x + 0.32, z + 0.22, z + 0.25, f + 0.56, f + 0.64, m["teak"], edge=0.004)
        collider(f"lectern_{k}", AREA, x - 0.33, x + 0.33, z - 0.26, z + 0.26, f, f + 0.62, "teak")
        del desk

        def record(x=x, z=z, k=k):
            box(f"library_record_{k}", AREA, x - 0.22, x + 0.22, z - 0.16, z + 0.16, f + 0.6, f + 0.606, m["paper_old"], edge=0.001)
            for j in range(7):
                box(f"library_record_ink_{k}", AREA, x - 0.18, x - 0.18 + rng.uniform(0.2, 0.34), z - 0.12 + j * 0.035,
                    z - 0.12 + j * 0.035 + 0.003, f + 0.606, f + 0.607, m["ink"])
        W.usable(f"lore_library_{k}", x, z, f + 0.63, record)
    # Three bronze mirrors on their stands, each disc free to turn on its yoke.
    for k, (x, z) in enumerate(MIRRORS):
        def stand(x=x, z=z, k=k):
            lathe(f"mirror_stand_{k}", AREA, [(0.0, 0.0), (0.3, 0.0), (0.3, 0.04), (0.2, 0.09), (0.07, 0.16), (0.045, 0.3),
                                              (0.035, 0.75), (0.06, 0.8), (0.0, 0.82)], x, z, f, m["bronze"], segments=20)
            for s in (-1, 1):
                tube(f"mirror_yoke_{k}", AREA, [(x, z, f + 0.8), (x + s * 0.2, z, f + 0.86), (x + s * 0.39, z, f + 1.0),
                                                (x + s * 0.39, z, f + 1.13)], 0.018, m["bronze"], sides=6)
            disc = W.disc(f"mirror_disc_{k}", (x, z, f + 1.13), 0.34, 0.03, m["mirror"], axis="y", segs=32)
            rim = W.disc(f"mirror_rim_{k}", (x, z + 0.012, f + 1.13), 0.375, 0.035, m["bronze"], axis="y", segs=32)
            boss = W.disc(f"mirror_boss_{k}", (x, z + 0.035, f + 1.13), 0.06, 0.03, m["bronze"], axis="y", segs=12)
            # The disc, its rim and its boss turn as one: one object, named for the game.
            bpy.ops.object.select_all(action="DESELECT")
            for o in (disc, rim, boss):
                o.select_set(True)
            bpy.context.view_layer.objects.active = disc
            bpy.ops.object.join()
            disc.name = f"mirror_disc_{k}"
            # The pivot at its centre, so the game turns it in place.
            c = Vector((x, z, f + 1.13))
            disc.data.transform(Matrix.Translation(-c) @ disc.matrix_world)
            disc.matrix_world = Matrix.Translation(c)
        W.usable(f"mirror_{k}", x, z, f + 0.93, stand)
        collider(f"mirror_{k}", AREA, x - 0.3, x + 0.3, z - 0.3, z + 0.3, f, f + 1.5, "stone")
    # The archive table and the silver betel box that holds the family record.
    ax, az = ARCHIVE
    W.model("chinese_tea_table", ax, az, f, 0, name="archive_table", height=0.45)
    collider("archive_table", AREA, ax - 0.6, ax + 0.6, az - 0.4, az + 0.4, f, f + 0.47, "teak")

    def betel_box():
        y = f + 0.45
        prof = [(0.0, 0.0), (0.15, 0.0), (0.16, 0.012), (0.155, 0.02), (0.16, 0.1), (0.165, 0.11), (0.15, 0.12), (0.145, 0.16),
                (0.11, 0.2), (0.05, 0.22), (0.03, 0.26), (0.0, 0.27)]
        lathe("archive_betel_box", AREA, prof, ax, az, y, m["silver"], segments=8)
        box("archive_lock_plate", AREA, ax - 0.04, ax + 0.04, az + 0.15, az + 0.158, y + 0.06, y + 0.12, m["silver"], edge=0.002)
        box("archive_lock", AREA, ax - 0.022, ax + 0.022, az + 0.158, az + 0.175, y + 0.04, y + 0.09, m["brass"], edge=0.003)
    W.usable("archive", ax, az, f + 0.6, betel_box)
    # The family cabinet: red lacquer, its doors shut on a silver lock until the moon finds it.
    cz = CABINET_Z
    cx0, cx1 = -0.85, 0.85
    box("family_cabinet_back", AREA, cx0, cx1, cz - 0.3, cz - 0.27, f, f + 2.1, m["lacquer"], edge=0.004)
    for x in (cx0, cx1 - 0.04):
        box("family_cabinet_side", AREA, x, x + 0.04, cz - 0.3, cz + 0.22, f, f + 2.1, m["lacquer"], edge=0.004)
    box("family_cabinet_top", AREA, cx0 - 0.05, cx1 + 0.05, cz - 0.32, cz + 0.27, f + 2.1, f + 2.18, m["lacquer"], edge=0.01)
    box("family_cabinet_plinth", AREA, cx0 - 0.03, cx1 + 0.03, cz - 0.3, cz + 0.24, f, f + 0.14, m["lacquer_black"], edge=0.008)
    for k, y in enumerate((f + 0.14, f + 0.62, f + 1.12, f + 1.6)):
        box("family_cabinet_shelf", AREA, cx0 + 0.04, cx1 - 0.04, cz - 0.27, cz + 0.2, y, y + 0.025, m["lacquer_black"], edge=0.003)
        if k < 3:
            bundles("family_cabinet_bundle", 0.0, cz - 0.04, y + 0.025, 5 - k, along_x=False)
    box("family_cabinet_cloth", AREA, -0.3, 0.3, cz - 0.2, cz + 0.12, f + 1.625, f + 1.7, m["white_cloth"], edge=0.02)
    W.model("standing_picture_frame_01", 0.45, cz - 0.05, f + 1.625, 0, name="family_cabinet_photo", height=0.24)
    for x in (cx0 + 0.1, cx1 - 0.1):
        for y in (f + 0.5, f + 1.6):
            box("family_cabinet_gilt", AREA, x - 0.02, x + 0.02, cz + 0.22, cz + 0.235, y, y + 0.25, m["gilt"])
    collider("family_cabinet", AREA, cx0 - 0.05, cx1 + 0.05, cz - 0.32, cz + 0.32, f, f + 2.2, "teak")
    doors = empty("vault_family_cabinet_doors", AREA, (0.0, cz + 0.25, f + 1.1))
    leaves = []
    for a, b in ((cx0 + 0.04, -0.005), (0.005, cx1 - 0.04)):
        leaves.append(box("family_cabinet_door", AREA, a, b, cz + 0.22, cz + 0.25, f + 0.16, f + 2.06, m["lacquer"], edge=0.004))
        leaves.append(box("family_cabinet_door_panel", AREA, a + 0.08, b - 0.08, cz + 0.25, cz + 0.258, f + 0.3, f + 1.92, m["gilt"], edge=0.002))
    leaves.append(box("family_cabinet_hasp", AREA, -0.05, 0.05, cz + 0.258, cz + 0.268, f + 1.02, f + 1.18, m["silver"], edge=0.002))
    leaves.append(box("family_cabinet_padlock", AREA, -0.03, 0.03, cz + 0.268, cz + 0.29, f + 0.95, f + 1.05, m["silver"], edge=0.003))
    W.adopt(doors, leaves)
    # The hurricane lamp hung from the tie beam over the reading stands.
    W.model("Lantern_01", 0.0, -33.6, EAVE - 1.25, 0, name="archive_lamp", height=0.36)
    tube("archive_lamp_chain", AREA, [(0.0, -33.6, EAVE - 0.89), (0.0, -33.6, EAVE - 0.3)], 0.004, m["steel"], sides=4)
    empty("light_flame_archive", AREA, (0.0, -33.6, EAVE - 1.1), radius=6.0, intensity=1.4)


inner_hall()

# ------------------------------------------------------------------ the cremation ground

from pagoda_stupa import memorial  # noqa: E402
from pagoda_offerings import banana_leaf_piece, sticky_rice_ball, terracotta_bowl  # noqa: E402


def turn_about(objs, x, z, angle):
    R = Matrix.Translation((x, z, 0)) @ Matrix.Rotation(angle, 4, "Z") @ Matrix.Translation((-x, -z, 0))
    for o in objs:
        if o.parent is None:
            o.matrix_world = R @ o.matrix_world


def offering(name, x, z, y, full=True):
    """The last night of Pchum Ben: rice on a banana leaf, a boiled egg, a cup of tea."""
    leaf = banana_leaf_piece(AREA, m, name + "_leaf", x, z, y + 0.004, rng, length=0.32, width=0.22, yaw=rng.uniform(-0.4, 0.4))
    parts = [leaf]
    if full:
        parts.append(sticky_rice_ball(AREA, m, name + "_rice", x - 0.05, z, y + 0.01, rng))
        egg = lathe(name + "_egg", AREA, [(0.0, 0.0), (0.016, 0.004), (0.022, 0.02), (0.02, 0.04), (0.012, 0.052), (0.0, 0.056)],
                    0.0, 0.0, -0.028, m["egg"], segments=12)
        egg.data.transform(Matrix.Rotation(math.pi / 2 - 0.1, 4, "X"))
        egg.location = (x + 0.07, z + 0.03, y + 0.008 + 0.022)
        parts.append(egg)
        cup = lathe(name + "_cup", AREA, [(0.0, 0.0), (0.022, 0.0), (0.026, 0.008), (0.034, 0.05), (0.036, 0.056), (0.03, 0.054),
                                          (0.0, 0.05)], x + 0.12, z - 0.12, y, m["porcelain"], segments=16)
        tea = cylinder(name + "_tea", AREA, x + 0.12, z - 0.12, y + 0.04, y + 0.044, 0.029, m["tea"], verts=16)
        parts += [cup, tea]
    return fit.rest(parts)


def stupa_yard():
    ids = 0
    placed = []
    keep_out = [(TOWER[0], TOWER[1], 3.6), (CHEA[0], CHEA[1], 0.1), (DAWN[0], DAWN[1], 1.6)]
    for z in (-11.0, -7.4, -3.8, 4.6, 12.6, 15.4):
        for x in np.arange(-25.5, 4.0, 2.75):
            px, pz = float(x + rng.uniform(-0.25, 0.25)), float(z + rng.uniform(-0.2, 0.2))
            if any(math.hypot(px - a, pz - b) < r + 1.3 for a, b, r in keep_out):
                continue
            if path_dist(px, pz) < 1.9 or rect_dist(px, pz, SALA) < 2.0:
                continue
            if math.hypot(px - CHEA[0], pz - CHEA[1]) < 2.6:
                continue
            if rng.random() < 0.1:
                continue
            placed.append((px, pz))
    # The note's stupa beside the path, and Chea's own, then the rest.
    note_at = min(placed, key=lambda p: math.hypot(p[0] + 4.4, p[1] + 3.8))
    for k, (x, z) in enumerate(placed):
        height = float(rng.uniform(1.9, 3.1))
        if (x, z) == note_at:
            W.usable("ash_stupas", x, z, 1.2, lambda x=x, z=z, k=k, height=height: memorial(AREA, m, x, z, 100 + k, height, f"plain_{k}", rng))
        else:
            memorial(AREA, m, x, z, 100 + k, height, f"plain_{k}", rng)
        collider(f"stupa_{k}", AREA, x - 0.7, x + 0.7, z - 0.7, z + 0.7, -0.2, 2.2, "stone")
        # Every family's offering on the step, the dressing side (north).
        if rng.random() < 0.8:
            offering(f"stupa_offering_{k}", x + rng.uniform(-0.25, 0.25), z - 0.95, H(x, z - 0.95))
        ids += 1
    # Chea's stupa: older, the family form, turned to face the path; nothing on its step.
    def chea():
        objs = memorial(AREA, m, CHEA[0], CHEA[1], 7, 3.0, "chea", rng)
        turn_about(objs, CHEA[0], CHEA[1], math.pi)
        terracotta_bowl(AREA, m, "chea_offering_bowl", CHEA[0] + 0.12, CHEA[1] + 0.86, 0.0, rng, size=1.1)
    W.usable("stupa_chea", CHEA[0], CHEA[1], 1.2, chea)
    collider("stupa_chea", AREA, CHEA[0] - 0.7, CHEA[0] + 0.7, CHEA[1] - 0.7, CHEA[1] + 0.7, -0.2, 2.4, "stone")
    # A few lamps still burning from the evening, on the steps of the families who came.
    lamps = 0
    for k, (x, z) in enumerate(placed):
        if lamps >= 3 or rng.random() < 0.75:
            continue
        W.model("brass_diya_lantern", x - 0.35, z - 0.98, H(x, z - 0.98), rng.uniform(0, 360), name=f"stupa_lamp_{k}", height=0.2)
        empty(f"light_flame_stupa_{k}", AREA, (x - 0.35, z - 0.98, 0.18), radius=3.2, intensity=0.7)
        lamps += 1
    return ids


stupas = stupa_yard()


def cremation_tower():
    """The old men: a brick firing chamber under a tiled skirt roof, its chimney rising through,
    cracked; soot black inside the arch, grass in the firebox."""
    x, z = TOWER
    bm = m["old_brick"]
    box("tower_platform", AREA, x - 2.3, x + 2.3, z - 2.3, z + 2.3, -0.2, 0.42, m["laterite"], edge=0.03)
    collider("tower_platform", AREA, x - 2.3, x + 2.3, z - 2.3, z + 2.3, -0.2, 0.42, "stone")
    # The chamber: four walls, the firing arch on the east face (toward the yard).
    s = 1.45
    for a, b, c, d in ((x - s, x + s, z - s, z - s + 0.4), (x - s, x + s, z + s - 0.4, z + s), (x - s, x - s + 0.4, z - s, z + s)):
        box("tower_wall", AREA, a, b, c, d, 0.42, 3.4, bm, edge=0.01)
    for c, d in ((z - s, z - 0.55), (z + 0.55, z + s)):
        box("tower_wall_e", AREA, x + s - 0.4, x + s, c, d, 0.42, 3.4, bm, edge=0.01)
    box("tower_arch_head", AREA, x + s - 0.4, x + s, z - 0.55, z + 0.55, 2.05, 3.4, bm, edge=0.01)
    box("tower_lintel", AREA, x + s - 0.42, x + s + 0.02, z - 0.7, z + 0.7, 1.95, 2.12, m["burnt"], edge=0.01)
    box("tower_firebox_floor", AREA, x - s + 0.4, x + s - 0.4, z - s + 0.4, z + s - 0.4, 0.42, 0.5, m["ash"], edge=0.01)
    for a, b, c, d in ((x - s + 0.4, x + s - 0.4, z - s + 0.4, z - s + 0.42), (x - s + 0.4, x + s - 0.4, z + s - 0.42, z + s - 0.4),
                       (x - s + 0.4, x - s + 0.42, z - s + 0.4, z + s - 0.4)):
        box("tower_soot", AREA, a, b, c, d, 0.5, 3.3, m["soot"])
    box("tower_cornice", AREA, x - s - 0.1, x + s + 0.1, z - s - 0.1, z + s + 0.1, 3.4, 3.55, m["lime"], edge=0.02)
    collider("tower_chamber", AREA, x - s, x + s, z - s, z + s, 0.42, 3.6, "stone")
    hip_roof("tower_roof", x - s - 0.75, x + s + 0.75, z - s - 0.75, z + s + 0.75, 3.35, 4.6)
    # The chimney through the roof, square and tapering, a crack down it and its top shifted.
    prof_h = [(0.85, 3.6), (0.7, 7.0), (0.62, 8.6)]
    box("tower_chimney", AREA, x - 0.62, x + 0.62, z - 0.62, z + 0.62, 3.55, 7.0, bm, edge=0.01)
    top = box("tower_chimney_top", AREA, x - 0.55, x + 0.55, z - 0.55, z + 0.55, 7.0, 8.55, bm, tilt=(0.025, -0.03, 0.04), edge=0.01)
    top.location.x += 0.05
    box("tower_chimney_cap", AREA, x - 0.66, x + 0.66, z - 0.66, z + 0.66, 8.5, 8.68, m["lime"], tilt=(0.025, -0.03, 0.04), edge=0.02)
    box("tower_chimney_soot", AREA, x - 0.42, x + 0.42, z - 0.42, z + 0.42, 8.6, 8.7, m["soot"])
    tube("tower_crack", AREA, [(x + 0.625, z - 0.1, 4.2), (x + 0.627, z + 0.05, 5.1), (x + 0.627, z - 0.08, 6.0), (x + 0.627, z + 0.12, 7.1)],
         0.012, m["soot"], sides=3)
    del prof_h
    # Grass grown up in the firebox, and in the platform's joints.
    grass = VN.poly_haven("grass_medium_01")
    for k in range(5):
        VN.put(AREA, grass[k % len(grass)], x + rng.uniform(-0.6, 0.6), z + rng.uniform(-0.6, 0.6), None, rng.uniform(0, math.tau),
               rng.uniform(0.5, 0.8), sink=0.0, z=0.5)

    # The step under the arch: the rusted kerosene tin, the incense stick in the soot.
    def step():
        box("tower_step", AREA, x + s, x + s + 0.55, z - 0.6, z + 0.6, 0.42, 0.62, m["laterite"], edge=0.015)
        tube("tower_incense", AREA, [(x + s + 0.3, z + 0.32, 0.62), (x + s + 0.31, z + 0.33, 0.86)], 0.0025, m["red_cloth"], sides=3)
        cylinder("tower_incense_ash", AREA, x + s + 0.3, z + 0.32, 0.62, 0.628, 0.03, m["ash"], verts=10)
    W.usable("cremation_tower", x + s + 0.3, z, 0.9, step)
    collider("tower_step", AREA, x + s, x + s + 0.55, z - 0.6, z + 0.6, 0.42, 0.62, "stone")
    # The ash rake and the iron grate left against the platform.
    tube("tower_rake_handle", AREA, [(x - s - 0.3, z + s + 0.05, 0.42), (x - s - 0.35, z + s + 0.45, 2.0)], 0.016, m["bark"], sides=6)
    box("tower_grate", AREA, x + s + 0.35, x + s + 0.42, z + 1.0, z + 1.9, 0.42, 1.15, m["iron"], tilt=(0, -0.25, 0), edge=0.004)


cremation_tower()


def funeral_sala():
    sx0, sx1, sz0, sz1 = SALA
    fy = 0.48
    # Brick piers under a concrete floor, steps up on the west, toward the stupas.
    for px in np.linspace(sx0 + 0.5, sx1 - 0.5, 4):
        for pz in np.linspace(sz0 + 0.5, sz1 - 0.5, 4):
            box("sala_pier", AREA, px - 0.22, px + 0.22, pz - 0.22, pz + 0.22, -0.2, fy - 0.12, m["old_brick"], edge=0.01)
    box("sala_floor", AREA, sx0 + 0.25, sx1 - 0.25, sz0 + 0.25, sz1 - 0.25, fy - 0.14, fy, m["concrete"], edge=0.02)
    box("sala_skirt", AREA, sx0 + 0.3, sx1 - 0.3, sz0 + 0.3, sz1 - 0.3, -0.2, fy - 0.14, m["plaster_old"], edge=0.01)
    collider("sala_floor", AREA, sx0 + 0.25, sx1 - 0.25, sz0 + 0.25, sz1 - 0.25, -0.2, fy, "stone")
    for k in range(2):
        box("sala_step", AREA, sx0 + 0.25 - 0.35 * (k + 1), sx0 + 0.25 - 0.35 * k, 6.9, 9.1, -0.1, fy - 0.16 * (k + 1), m["concrete"], edge=0.015)
    ramp = mesh_object("col_sala_steps", AREA, [(sx0 - 0.6, 6.8, 0.0), (sx0 + 0.3, 6.8, fy), (sx0 + 0.3, 9.2, fy), (sx0 - 0.6, 9.2, 0.0)],
                       [(0, 1, 2, 3)])
    ramp["surface"] = "stone"
    ramp.hide_render = True
    # Round posts, once red, the paint gone to the grain; beams and the hipped roof.
    posts = [(px, pz) for px in np.linspace(sx0 + 0.5, sx1 - 0.5, 4) for pz in np.linspace(sz0 + 0.5, sz1 - 0.5, 4)
             if px in (sx0 + 0.5, sx1 - 0.5) or pz in (sz0 + 0.5, sz1 - 0.5)]
    for px, pz in posts:
        cylinder("sala_post", AREA, px, pz, fy, 3.5, 0.12, m["teak_old"], verts=14)
        cylinder("sala_post_base", AREA, px, pz, fy, fy + 0.2, 0.16, m["lime"], verts=14)
        collider("sala_post", AREA, px - 0.13, px + 0.13, pz - 0.13, pz + 0.13, fy, 3.5, "teak")
    for a, b in ((sz0 + 0.5, sz1 - 0.5),):
        for px in (sx0 + 0.5, sx1 - 0.5):
            box("sala_beam", AREA, px - 0.09, px + 0.09, a - 0.2, b + 0.2, 3.3, 3.55, m["teak"], edge=0.01)
        for pz in (a, b):
            box("sala_beam", AREA, sx0 + 0.3, sx1 - 0.3, pz - 0.09, pz + 0.09, 3.3, 3.55, m["teak"], edge=0.01)
    for pz in np.linspace(sz0 + 1.7, sz1 - 1.7, 3):
        box("sala_joist", AREA, sx0 + 0.4, sx1 - 0.4, pz - 0.07, pz + 0.07, 3.38, 3.52, m["teak"], edge=0.008)
    hip_roof("sala_roof", sx0 - 0.5, sx1 + 0.5, sz0 - 0.5, sz1 + 0.5, 3.5, 5.7)
    # A low rail round three sides, open to the steps.
    for (a, b, c, d) in ((sx0 + 0.5, sx1 - 0.5, sz0 + 0.5, sz0 + 0.5), (sx0 + 0.5, sx1 - 0.5, sz1 - 0.5, sz1 - 0.5),
                         (sx1 - 0.5, sx1 - 0.5, sz0 + 0.5, sz1 - 0.5), (sx0 + 0.5, sx0 + 0.5, sz0 + 0.5, 6.9),
                         (sx0 + 0.5, sx0 + 0.5, 9.1, sz1 - 0.5)):
        if a == b:
            box("sala_rail", AREA, a - 0.05, a + 0.05, c, d, fy + 0.75, fy + 0.83, m["teak"], edge=0.006)
            for pz in np.arange(c + 0.12, d, 0.15):
                box("sala_rail_slat", AREA, a - 0.02, a + 0.02, pz - 0.03, pz + 0.03, fy, fy + 0.75, m["teak_old"], edge=0.003)
            collider("sala_rail", AREA, a - 0.08, a + 0.08, c, d, fy, fy + 0.9, "teak")
        else:
            box("sala_rail", AREA, a, b, c - 0.05, c + 0.05, fy + 0.75, fy + 0.83, m["teak"], edge=0.006)
            for px in np.arange(a + 0.12, b, 0.15):
                box("sala_rail_slat", AREA, px - 0.03, px + 0.03, c - 0.02, c + 0.02, fy, fy + 0.75, m["teak_old"], edge=0.003)
            collider("sala_rail", AREA, a, b, c - 0.08, c + 0.08, fy, fy + 0.9, "teak")
    # The coffin trestles, a bier of bamboo leant on a post, the monks' dais, benches.
    for pz in (7.4, 8.6):
        W.model("folding_wooden_stool", 12.0, pz, fy, 90, name="sala_trestle", height=0.55)
    collider("sala_trestles", AREA, 11.6, 12.4, 7.1, 8.9, fy, fy + 0.56, "teak")
    foot = Vector((sx1 - 0.6 - 0.56, 11.0, fy))
    lean = Vector((0.54, 0.0, 0.83)).normalized()
    for dz in (-0.28, 0.28):
        tube("sala_bier_pole", AREA, [tuple(foot + Vector((0, dz, 0.0))), tuple(foot + Vector((0, dz, 0.0)) + lean * 2.2)], 0.028,
             m["bamboo"], sides=8)
    for j in range(7):
        p = foot + lean * (0.25 + j * 0.3) + Vector((-0.03, 0.0, 0.0))
        tube("sala_bier_slat", AREA, [tuple(p + Vector((0, -0.28, 0))), tuple(p + Vector((0, 0.28, 0)))], 0.012, m["bamboo"], sides=5)
    box("sala_dais", AREA, sx1 - 2.1, sx1 - 0.65, sz0 + 2.5, sz1 - 2.5, fy, fy + 0.42, m["teak"], edge=0.015)
    box("sala_dais_mat", AREA, sx1 - 2.05, sx1 - 0.7, sz0 + 2.6, sz1 - 2.6, fy + 0.42, fy + 0.435, m["mat"], edge=0.002)
    for k, pz in enumerate((7.2, 8.0, 8.8)):
        box("sala_dais_cushion", AREA, sx1 - 1.2, sx1 - 0.8, pz - 0.28, pz + 0.28, fy + 0.435, fy + 0.53, m["saffron"], edge=0.03)
    collider("sala_dais", AREA, sx1 - 2.1, sx1 - 0.65, sz0 + 2.5, sz1 - 2.5, fy, fy + 0.44, "teak")
    for pz, rot in ((sz0 + 0.95, 0), (sz1 - 0.95, 180)):
        W.model("painted_wooden_bench", 10.5, pz, fy, rot, name="sala_bench", height=0.45)
        collider("sala_bench", AREA, 9.6, 11.4, pz - 0.22, pz + 0.22, fy, fy + 0.46, "teak")
    # The pressure lamp on its wire from the joist, its mantle long gone.
    W.model("Lantern_01", 12.0, 8.0, 2.35, 0, name="sala_lamp", height=0.38)
    tube("sala_lamp_wire", AREA, [(12.0, 8.0, 2.73), (12.0, 8.0, 3.38)], 0.003, m["steel"], sides=4)

    # The ring of wax where the coffin stood, and the rice thrown at the last.
    def ring():
        for k in range(16):
            a = k * math.tau / 16 + rng.normal(0, 0.05)
            cx, cz = 12.0 + math.cos(a) * 1.05, 8.0 + math.sin(a) * 1.45
            cylinder("sala_wax_pool", AREA, cx, cz, fy, fy + 0.003, rng.uniform(0.025, 0.05), m["wax"], verts=10)
            if rng.random() < 0.6:
                h = rng.uniform(0.01, 0.05)
                cylinder("sala_candle_stub", AREA, cx, cz, fy + 0.003, fy + 0.003 + h, 0.011, m["wax"], verts=8)
        for k in range(90):
            a, r = rng.uniform(0, math.tau), rng.uniform(0.3, 2.0)
            gx, gz = 12.0 + math.cos(a) * r, 8.0 + math.sin(a) * r * 1.2
            box("sala_rice", AREA, gx - 0.003, gx + 0.003, gz - 0.0015, gz + 0.0015, fy, fy + 0.002, m["rice"], tilt=(0, 0, rng.uniform(0, 3)))
    W.usable("funeral_sala", 12.0, 8.0, fy + 0.4, ring)


funeral_sala()


def yard_path():
    """The laterite path from the steps into the yard, its edging bricks half sunk."""
    for k in range(len(PATH) - 1):
        a, b = Vector((*PATH[k], 0)), Vector((*PATH[k + 1], 0))
        d = (b - a)
        n = max(1, int(d.length / 0.24))
        side = Vector((-d.y, d.x, 0)).normalized()
        for j in range(n):
            p = a + d * ((j + 0.5) / n)
            for s in (-1, 1):
                q = p + side * s * 0.92
                if rng.random() < 0.15:
                    continue
                o = box("path_edge_brick", AREA, q.x - 0.11, q.x + 0.11, q.y - 0.05, q.y + 0.05, H(q.x, q.y) - 0.06, H(q.x, q.y) + 0.03,
                        m["old_brick"], tilt=(0, 0, math.atan2(d.y, d.x) + rng.normal(0, 0.06)), edge=0.006)
                del o


yard_path()

# ------------------------------------------------------------------ the forest round the clearing

FLORA = VN.flora()
_bamboo = VN.import_scan("bamboo_clump")
FLORA["bamboo_clump"] = (_bamboo.get("bamboo_clump"), _bamboo.get("bamboo_clump_lod1") or _bamboo.get("bamboo_clump"),
                         _bamboo.get("bamboo_clump_lod2") or _bamboo.get("bamboo_clump_lod1") or _bamboo.get("bamboo_clump"))
NAMES = {"forest_tree_gn": "tree", "forest_banyan": "banyan", "sugar_palm": "palm", "banana_clump": "banana",
         "bamboo_clump": "bamboo", "dead": "tree"}
_count = {}


def walkable(x, z, pad=0.0):
    x0, x1, z0, z1 = WALK
    if x0 - pad < x < x1 + pad and z0 - pad < z < z1 + pad:
        return True
    x0, x1, z0, z1 = MEM
    return x0 - pad < x < x1 + pad and z0 - pad < z < z1 + pad


def walk_dist(x, z):
    return min(rect_dist(x, z, WALK), rect_dist(x, z, MEM))


def plant(key, x, z, yaw, s, lod=1, trunk=0.32):
    src = FLORA[key][min(lod, 2)]
    name = NAMES[key]
    _count[name] = _count.get(name, 0) + 1
    y = VN.ground_under(H, x, z, 0.5) - 0.04
    o = VN.place(AREA, src, f"{name}_{_count[name]}", x, z, y, yaw, s)
    o["foot"] = [round(x, 3), round(y, 3), round(z, 3)]
    if trunk and walkable(x, z, 1.0):
        collider(f"trunk_{name}_{_count[name]}", AREA, x - trunk, x + trunk, z - trunk, z + trunk, y - 0.2, y + 3.0, "teak")
    return o


def by_way(x, z, r=3.0):
    """Is (x, z) beside somewhere the player walks: a path, the yard, the sala, the shrine?
    Only plants there are planted at full detail; the rest of the clearing uses the
    lighter model, which looks the same from a few metres away."""
    if x > 50:
        return mem_path_dist(x, z) < r or math.hypot(x - SHRINE[0], z - SHRINE[1]) < r + 5
    return path_dist(x, z) < r or rect_dist(x, z, YARD) < r or rect_dist(x, z, SALA) < r


def clear_of_things(x, z, r):
    if x < 50:
        if rect_dist(x, z, (HOUSE[0] - 1.6, HOUSE[1] + 1.6, HOUSE[2] - 1.6, HOUSE[3] + 4.5)) < r:
            return False
        if rect_dist(x, z, YARD) < r + 0.4 or rect_dist(x, z, SALA) < r + 1.4:
            return False
        if path_dist(x, z) < r + 1.4:
            return False
        if math.hypot(x - TOWER[0], z - TOWER[1]) < r + 3.6:
            return False
        return True
    if math.hypot(x - SHRINE[0], z - SHRINE[1]) < r + 3.0 or mem_path_dist(x, z) < r + 1.6:
        return False
    if math.hypot(x - MEM_SPAWN[0], z - MEM_SPAWN[1]) < r + 2.0:
        return False
    return True


def forest():
    placed = []

    def free(x, z, r):
        return all(math.hypot(x - px, z - pz) > r + pr for px, pz, pr in placed)

    # The old banyan by the tower, and the memory's banyan behind the shrine.
    for bx, bz in ((-27.2, -6.5), (80.2, -12.4)):
        plant("forest_banyan", bx, bz, rng.uniform(0, math.tau), 1.0, lod=0, trunk=1.3)
        placed.append((bx, bz, 4.0))
    for x, z in [(-24.0, 14.5), (-6.5, -16.2), (7.2, -15.8), (17.0, -6.5), (-27.0, -14.8), (16.5, 16.0), (-17.5, -17.8),
                 (73.0, 12.5), (87.5, 6.0), (71.5, -4.0), (88.5, -12.0)]:
        if clear_of_things(x, z, 0.4) and free(x, z, 1.4):
            plant("sugar_palm", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.15), lod=0 if by_way(x, z, 2.0) else 1, trunk=0.22)
            placed.append((x, z, 1.4))
    for x, z in [(10.5, -12.0), (-8.5, -17.5), (18.5, 1.0), (-28.5, 6.5), (75.0, 15.5), (85.5, 13.5), (70.5, 6.5)]:
        if clear_of_things(x, z, 0.4) and free(x, z, 1.4):
            plant("banana_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.85, 1.1), lod=1, trunk=0.0)
            placed.append((x, z, 1.3))
    for x, z in [(14.5, -22.0), (-14.0, -24.0), (-30.0, -2.0), (21.0, 12.0), (92.5, -3.0), (67.0, 10.0)]:
        if free(x, z, 2.2):
            plant("bamboo_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.2), lod=1 if walk_dist(x, z) < 6 else 2, trunk=0.0)
            placed.append((x, z, 2.2))
    n = 0
    for region in ((-40.0, 30.0, -50.0, 26.0), (60.0, 100.0, -24.0, 24.0)):
        rx0, rx1, rz0, rz1 = region
        for z in np.arange(rz0 + 1.0, rz1, 4.6):
            for x in np.arange(rx0 + 1.0, rx1, 4.6):
                px, pz = x + rng.uniform(-1.8, 1.8), z + rng.uniform(-1.8, 1.8)
                if not clear_of_things(px, pz, 1.0) or not free(px, pz, 2.6):
                    continue
                wd = walk_dist(px, pz)
                inside = wd == 0.0
                # Inside the clearing only a few old trees stand; the forest closes in at its edge.
                if inside and rng.random() < (0.85 if px < 50 else 0.45):
                    continue
                if wd > 22 or (not inside and rng.random() < (0.12 if wd < 10 else 0.35)):
                    continue
                key = "dead" if rng.random() < 0.07 else "forest_tree_gn"
                lod = 0 if by_way(px, pz) else (1 if wd < 14 else 2)
                plant(key, px, pz, rng.uniform(0, math.tau), rng.uniform(0.8, 1.15), lod=lod)
                placed.append((px, pz, 2.4))
                n += 1
    return n


trees = forest()


def understory():
    under = {
        "fern": VN.poly_haven("fern_02"), "shrub": VN.poly_haven("shrub_02") + VN.poly_haven("shrub_03") + VN.poly_haven("shrub_04"),
        "anthurium": VN.poly_haven("anthurium_botany_01"), "calathea": VN.poly_haven("calathea_orbifolia_01"),
        "nettle": VN.poly_haven("nettle_plant"), "weed": VN.poly_haven("weed_plant_02"),
    }
    litter = {
        "bark": VN.poly_haven("bark_debris_01"), "branch": VN.poly_haven("dry_branches_medium_01"),
        "root": VN.poly_haven("single_root"), "stump": VN.poly_haven("tree_stump_01") + VN.poly_haven("tree_stump_02"),
        "log": VN.poly_haven("dead_tree_trunk"),
    }
    VN.unify_palette()
    counts = {"under": 0, "litter": 0, "grass": 0}
    for _ in range(14000):
        if counts["under"] >= 360:
            break
        if rng.random() < 0.35:
            x, z = rng.uniform(64, 96), rng.uniform(-20, 20)
        else:
            x, z = rng.uniform(-36, 26), rng.uniform(-46, 22)
        wd = walk_dist(x, z)
        if wd > 7 or not clear_of_things(x, z, 0.6):
            continue
        if wd == 0.0 and x < 50 and rng.random() < 0.8:
            continue
        kind = str(rng.choice(["fern", "fern", "fern", "shrub", "anthurium", "calathea", "nettle", "weed", "fern"]))
        src = under[kind][int(rng.integers(len(under[kind])))]
        o = VN.put(AREA, src, x, z, H, rng.uniform(0, math.tau), rng.uniform(0.8, 1.4))
        o.name = f"undergrowth_{kind}_{counts['under']}"
        counts["under"] += 1
    for _ in range(14000):
        if counts["litter"] >= 300:
            break
        x, z = (rng.uniform(64, 96), rng.uniform(-20, 20)) if rng.random() < 0.35 else (rng.uniform(-36, 26), rng.uniform(-46, 22))
        if walk_dist(x, z) > 7 or not clear_of_things(x, z, 0.3):
            continue
        kind = str(rng.choice(["bark", "bark", "branch", "branch", "root", "stump", "log"], p=[.25, .2, .2, .15, .1, .05, .05]))
        if kind in ("log", "stump") and walk_dist(x, z) == 0.0:
            kind = "bark"
        src = litter[kind][int(rng.integers(len(litter[kind])))]
        VN.put(AREA, src, x, z, H, rng.uniform(0, math.tau), rng.uniform(0.8, 1.3), sink=0.08 if kind in ("log", "stump") else 0.03)
        counts["litter"] += 1
    # Grass between the stupas and round the platform, where no one has cut it since the rains.
    grass = VN.poly_haven("grass_medium_01") + VN.poly_haven("grass_medium_02")
    for _ in range(9000):
        if counts["grass"] >= 340:
            break
        x, z = rng.uniform(-28, 18), rng.uniform(-16, 17.5)
        if path_dist(x, z) < 1.0 or rect_dist(x, z, SALA) < 0.3 or math.hypot(x - TOWER[0], z - TOWER[1]) < 2.4:
            continue
        if math.hypot(x - CHEA[0], z - CHEA[1]) < 1.2 or math.hypot(x - DAWN[0], z - DAWN[1]) < 1.0:
            continue
        VN.put(AREA, grass[int(rng.integers(len(grass)))], x, z, H, rng.uniform(0, math.tau), rng.uniform(0.6, 1.1))
        counts["grass"] += 1
    return counts


cover = understory()

# ------------------------------------------------------------------ the memory: a clearing in 1910


def memory_shrine():
    x, z = SHRINE
    # Three standing stones behind, from the river, each set in the ground and rubbed with turmeric.
    for k, (dx, h) in enumerate(((-0.55, 0.7), (0.0, 0.95), (0.55, 0.62))):
        W.model("stone_01", x + dx, z - 1.0, H(x + dx, z - 1.0) - 0.08, rng.uniform(0, 360), name=f"memory_standing_stone_{k}", height=h)
        collider(f"memory_stone_{k}", AREA, x + dx - 0.22, x + dx + 0.22, z - 1.22, z - 0.78, -0.2, h, "stone")
    box("memory_shrine_plinth", AREA, x - 0.38, x + 0.38, z - 0.3, z + 0.3, H(x, z) - 0.1, 0.4, m["laterite"], edge=0.03)
    collider("memory_shrine_plinth", AREA, x - 0.4, x + 0.4, z - 0.32, z + 0.32, -0.2, 0.42, "stone")

    def betel():
        prof = [(0.0, 0.0), (0.13, 0.0), (0.14, 0.012), (0.135, 0.02), (0.14, 0.09), (0.145, 0.1), (0.13, 0.11), (0.125, 0.145),
                (0.09, 0.18), (0.04, 0.2), (0.025, 0.235), (0.0, 0.24)]
        lathe("memory_betel_box", AREA, prof, x, z, 0.4, m["silver"], segments=8)
    W.usable("memory_shrine", x, z, 0.62, betel)
    # Offerings of 1910: rice in a leaf, two beeswax candles, a lamp of oil in a clay saucer.
    offering("memory_offering", x - 0.25, z + 0.55, H(x - 0.25, z + 0.55), full=False)
    for dx in (-0.22, 0.22):
        cylinder("memory_candle", AREA, x + dx, z + 0.18, 0.4, 0.48, 0.012, m["wax"], verts=8)
    lathe("memory_lamp_saucer", AREA, [(0.0, 0.0), (0.05, 0.0), (0.07, 0.02), (0.075, 0.03), (0.0, 0.02)], x + 0.28, z - 0.18, 0.4,
          m["clay"], segments=14)
    empty("light_flame_memory", AREA, (x + 0.28, z - 0.18, 0.5), radius=4.0, intensity=1.0)
    # Red and white cloth knotted round the banyan's nearest root.
    tube("memory_cloth", AREA, [(x + 0.4, z - 4.2, 0.9), (x + 0.6, z - 4.0, 0.92), (x + 0.75, z - 4.3, 0.9)], 0.03, m["red_cloth"], sides=6)


memory_shrine()

# ------------------------------------------------------------------ spawn markers, fitting and save

empty("spawn_library", AREA, (0.0, -25.5, FLOOR + 0.05))
empty("spawn_dawn", AREA, (DAWN[0], DAWN[1], H(*DAWN) + 0.05))
empty("spawn_memory", AREA, (MEM_SPAWN[0], MEM_SPAWN[1], H(*MEM_SPAWN) + 0.05))

fit.fit_dressing(AREA)

# ------------------------------------------------------------------ thinning the heaviest scans

# Triangles kept, by first material: the scans arrive at studio density (each naga
# head 150k, each candleholder 32k for 8 cm of brass), and 49 kit stupas stack
# 16k-triangle stone pieces. These ratios keep their silhouettes and carving by
# lamplight while taking about 1M triangles out of the view across the yard.
THIN = [
    ("Finial_Mats", 0.1),
    ("stupa_", 0.4),
    ("M_ep2_sticky_rice", 0.3),
    ("stone_01", 0.25),
    ("brass_candleholders_03", 0.15),
    ("brass_candleholders_02", 0.4),
    ("Lantern_01_brass", 0.4),
    ("13_-_Default", 0.5),
    ("wooden_broom", 0.4),
]


def weld(o):
    """Some scans arrive with every triangle's corners split (the naga heads: 109k open
    edges in 64k vertices), which leaves the decimator nothing it may collapse. Weld
    those, then shade smooth with hard edges past 50 degrees, as the scan was."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    edges = len(bm.edges)
    open_edges = sum(1 for e in bm.edges if e.is_boundary)
    if edges == 0 or open_edges < 0.3 * edges:
        bm.free()
        return
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(50):
            e.smooth = False
    me = me.copy()
    bm.to_mesh(me)
    bm.free()
    if me.has_custom_normals and "custom_normal" in me.attributes:
        me.attributes.remove(me.attributes["custom_normal"])
    o.data = me


def thin_scans():
    dg = bpy.context.evaluated_depsgraph_get()
    done = {}
    before = after = 0
    for o in [o for o in AREA.all_objects if o.type == "MESH" and o.material_slots]:
        mat = o.material_slots[0].material
        ratio = next((r for p, r in THIN if mat and mat.name.startswith(p)), None)
        if ratio is None or len(o.modifiers):
            continue
        old = o.data
        if old.name in done:
            o.data = done[old.name]
            continue
        faces = sum(len(p.vertices) - 2 for p in old.polygons)
        if faces < 1500:
            done[old.name] = old
            continue
        weld(o)
        mod = o.modifiers.new("thin", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        dg.update()
        new = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.remove(mod)
        new.name = old.name + "_thin"
        o.data = new
        done[old.name] = new
        before += faces
        after += sum(len(p.vertices) - 2 for p in new.polygons)
    print(f"[ep2_area_vault] thinned scans: {before} -> {after} triangles (per unique mesh)")


thin_scans()
W.finish("ep2_area_vault", {"trees": trees, "stupas": stupas, **cover})
