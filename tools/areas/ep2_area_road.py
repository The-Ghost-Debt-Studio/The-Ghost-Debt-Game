"""Episode 2 · Scene 1: The Road to Wat Prey Sre (the user, Dec 2026: "split episode 2 for 3
separate scene just like episode 1", "50% indoor and 50% outdoor", "real branding, real stuff",
"no floating things", "nothing should feel like cartoon"; "You can study from episode 1").

The last kilometre to the pagoda on foot, 11:20 PM. A laterite road runs north from a small
concrete bridge (where the moto-dop turned back) through the forest, raised on its crown
between two drainage ditches, with wooden power poles down its east side. A tamarind has
come down right across it, roots and all, and taken a pole with it. On the west side stands
Ta Saing's shop, the pagoda's achar, shut since he died: Episode 1's own roadside grocery
(tools/travel/taxi_roadside_details.py and shop_interiors.py, every shelf stocked with the
real-brand goods), and behind it his family's two-storey house, timber over an open
ground floor: the kitchen and the motorbike under the house, up the outside stair the room
where the family slept, its altar, its photographs and the brass key to the pagoda's back
gate. The footpath behind the house winds north-west through the forest to that gate in the
pagoda's rear wall.

The forest is Episode 1's: the user's scanned trees, palms, bananas and bamboo
(village_nature.py, one palette), Poly Haven understory and litter set down on the ground.

Authored in the game's own plan: Blender x = runtime X (east), Blender y = runtime Z (south),
z up. The world root is turned half a turn about z (not mirrored, so every label and poster
reads the right way round); with Babylon's glTF import that lands each point at runtime
(X, Z) exactly as written here. src/episodes/ep2/data/scenes.ts (ROAD) is the contract.

Run: blender -b --factory-startup -P tools/areas/ep2_area_road.py
Then: blender -b --factory-startup art-source/blender/ep2/ep2_area_road.blend -P tools/areas/settle_floating.py
      blender -b --factory-startup art-source/blender/ep2/ep2_area_road.blend -P tools/export-blend.py -- art-export/ep2/ep2_area_road.glb
      npm run assets -- ep2/ep2_area_road
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
for _p in (HERE, os.path.join(HERE, "..", "travel")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

bpy.ops.wm.read_factory_settings(use_empty=True)

from kit import ROOT, LIB, box, collider, cylinder, empty, image_material, import_model, library_material, plain, tube, world_uvs  # noqa: E402
import village_nature as VN  # noqa: E402
import ep2_world as W  # noqa: E402

rng = np.random.default_rng(2311)
AREA = bpy.data.collections.new("ep2_area_road")
bpy.context.scene.collection.children.link(AREA)
W.AREA = AREA

# ------------------------------------------------------------------ the plan (runtime X, Z)

SHOP_X = -7.12        # the shop's front wall (Episode 1's SHOP_L from the road's centre line)
SHOP_Z = -0.4         # the shop's centre along the road
SHOP_HW = 2.95        # its half width
FILL = 0.33           # the earth pad the buildings stand on
HOUSE = (-15.8, -11.2, -3.9, 3.1)   # the family house: x0, x1, z0, z1
UPPER = FILL + 2.5    # its upper floor
STAIR = (-10.9, -15.0, -4.0, -4.9)  # bottom x, top x, z0, z1 (along the north wall, outside)
GATE = (-20.0, -36.2)
WALL_Z = -36.2
TREE_Z = -8.0         # the fallen tamarind across the road
SPIRIT = (6.3, 9.8)
SIGN = (3.4, -2.6)
BRIDGE = (38.6, 41.8)
PATH = [(-10.6, -5.6), (-12.4, -9.5), (-15.6, -13.8), (-20.8, -17.6), (-23.0, -22.4), (-22.0, -27.6),
        (-20.6, -31.4), (-20.0, -35.3)]
WALK = (-34.0, -4.8, WALL_Z, 5.5)   # the forest Sora can walk in, west of the road

# ------------------------------------------------------------------ ground

ROAD_PROFILE = [(0.0, 0.40), (0.9, 0.398), (1.8, 0.388), (2.45, 0.375), (2.7, 0.365), (2.95, 0.352),
                (3.15, 0.34), (3.3, 0.30), (3.45, 0.22), (3.6, 0.12), (3.75, 0.045), (3.9, 0.02),
                (4.05, 0.012), (4.2, 0.02), (4.35, 0.045), (4.5, 0.11), (4.65, 0.165), (4.85, 0.19),
                (5.2, 0.18), (5.6, 0.12), (6.1, 0.05), (6.6, 0.0), (7.3, -0.03)]
_PL = np.array([p[0] for p in ROAD_PROFILE])
_PZ = np.array([p[1] for p in ROAD_PROFILE])


def smooth(a, b, v):
    t = min(1.0, max(0.0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)


def path_dist(x, z):
    return min(seg_dist(x, z, PATH[i], PATH[i + 1]) for i in range(len(PATH) - 1))


def rect_dist(x, z, r):
    x0, x1, z0, z1 = r
    dx = max(x0 - x, 0, x - x1)
    dz = max(z0 - z, 0, z - z1)
    return math.hypot(dx, dz)


PAD = (-16.6, SHOP_X + 1.95, -5.2, 3.9)


def forest_h(x, z):
    return (0.16 * math.sin(x * 0.13 + 1.1) * math.cos(z * 0.11 - 0.4) + 0.07 * math.sin(x * 0.41 + z * 0.29 + 2.0)
            + 0.04 * math.sin(x * 0.97 - z * 0.83) - 0.05)


def H(x, z):
    """The ground's height at runtime (x, z)."""
    d = abs(x)
    road = float(np.interp(d, _PL, _PZ))
    h = road + (forest_h(x, z) - road) * smooth(6.6, 9.5, d)
    # The gully under the bridge: the stream runs east-west below the road's deck.
    gully = math.exp(-((z - (BRIDGE[0] + BRIDGE[1]) / 2) / 1.25) ** 2)
    h -= 1.25 * gully * smooth(3.0, 4.2, d)
    # The pad under the shop and the house, eased into the forest floor.
    p = 1 - smooth(0.0, 1.6, rect_dist(x, z, PAD))
    h += (FILL - h) * p
    # The footpath is trodden a few centimetres into the litter.
    h -= 0.035 * (1 - smooth(0.4, 1.1, path_dist(x, z)))
    # Beyond the wall: the pagoda's level, swept ground.
    h += (0.06 - h) * smooth(WALL_Z + 0.6, WALL_Z - 1.4, z) * (1 - smooth(3.0, 5.0, d)) if z < WALL_Z else 0
    return h


def ground(x, y):
    return H(x, y)


def kind_at(x, z):
    d = abs(x)
    gully = abs(z - (BRIDGE[0] + BRIDGE[1]) / 2) < 2.2 and d > 3.3
    if d < 2.95 and z < 46:
        return "road"
    if gully:
        return "bank"
    if d < 5.4:
        return "ditch"
    if rect_dist(x, z, PAD) < 0.35:
        return "yard"
    if path_dist(x, z) < 0.75:
        return "path"
    return "floor"


def materials():
    m = {}
    for key, tex, tint, tile in [
        ("road", "red_laterite_soil_stones", (0.5, 0.39, 0.31), 1.8),
        ("ditch", "brown_mud_03", (0.5, 0.44, 0.36), 1.6),
        ("bank", "brown_mud_leaves_01", (0.55, 0.5, 0.44), 2.0),
        ("yard", "muddy_tracks", (0.55, 0.47, 0.38), 2.2),
        ("path", "brown_mud_leaves_01", (0.6, 0.53, 0.45), 1.6),
        ("floor", "dry_decay_leaves", (0.58, 0.53, 0.45), 2.2),
        ("concrete", "concrete_floor_worn_001", (0.55, 0.54, 0.5), 2.0),
        ("brick", "red_brick", (0.5, 0.36, 0.3), 1.2),
        ("plaster", "rough_plaster_broken", (0.66, 0.62, 0.53), 1.5),
        ("boards", "weathered_brown_planks", (0.52, 0.42, 0.33), 1.4),
        ("planks", "weathered_planks", (0.48, 0.4, 0.33), 1.2),
        ("teak", "dark_wooden_planks", (0.55, 0.42, 0.32), 1.0),
        ("floorboards", "old_planks_02", (0.5, 0.4, 0.31), 1.2),
        ("iron", "rusty_metal", (0.42, 0.33, 0.27), 1.0),
        ("rust", "rust_coarse_01", (0.5, 0.36, 0.27), 0.8),
        ("pole", "bark_brown_02", (0.42, 0.36, 0.3), 1.2),
        ("bark", "bark_brown_02", (0.5, 0.44, 0.38), 1.6),
        ("moss", "moss_wood", (0.5, 0.55, 0.42), 1.2),
        ("linen", "rough_linen", (0.62, 0.58, 0.5), 0.6),
        ("krama", "fabric_pattern_07", (0.7, 0.45, 0.42), 0.4),
        ("sarong", "fabric_pattern_05", (0.55, 0.45, 0.4), 0.5),
        ("mat", "tatami_mat_borderless", (0.72, 0.62, 0.45), 0.8),
        ("thatch", "reed_roof_04", (0.55, 0.48, 0.4), 1.5),
        ("laterite", "red_laterite_soil_stones", (0.62, 0.42, 0.32), 0.9),
    ]:
        m[key] = library_material(tex, "M_ep2_road_" + key, tint=tint, tile=tile)
    for key, col, rough, metal in [
        ("water", (0.02, 0.028, 0.026), 0.06, 0.2), ("porcelain", (0.62, 0.6, 0.55), 0.25, 0.0),
        ("wire", (0.03, 0.03, 0.03), 0.5, 0.4), ("brass", (0.55, 0.38, 0.14), 0.32, 0.92),
        ("thread_red", (0.42, 0.03, 0.02), 0.85, 0.0), ("paper", (0.72, 0.68, 0.58), 0.95, 0.0),
        ("cover_blue", (0.08, 0.14, 0.3), 0.8, 0.0), ("ink", (0.04, 0.04, 0.06), 0.9, 0.0),
        ("glass", (0.12, 0.14, 0.13), 0.05, 0.0), ("steel", (0.32, 0.33, 0.34), 0.35, 0.95),
        ("sign_blue", (0.06, 0.14, 0.3), 0.55, 0.3), ("gilt", (0.5, 0.36, 0.12), 0.35, 0.85),
        ("lacquer", (0.22, 0.03, 0.02), 0.35, 0.0), ("ash", (0.28, 0.27, 0.25), 1.0, 0.0),
        ("wax", (0.82, 0.78, 0.66), 0.6, 0.0), ("ember", (0.9, 0.3, 0.05), 0.8, 0.0),
    ]:
        m[key] = plain("M_ep2_road_" + key, col, rough=rough, metal=metal)
    m["ember"] = plain("M_ep2_road_ember", (0.9, 0.3, 0.05), rough=0.8, emission=(1.0, 0.35, 0.06), strength=2.0)
    m["flame"] = plain("M_ep2_road_flame", (1.0, 0.62, 0.25), rough=0.5, emission=(1.0, 0.6, 0.22), strength=6.0)
    m["water"].surface_render_method = "BLENDED"
    m["glass"]["alpha"] = 0.3
    # The sign's painted face: the game paints the Khmer and the arrow on it (TempleRoad.ts).
    m["sign_face"] = plain("M_ep2_road_sign_face", (0.06, 0.14, 0.3), rough=0.6)
    photo = os.path.join(ROOT, "art-source", "textures", "ep1", "T_ep1_family_prints_BC.png")
    m["photo"] = image_material("M_ep2_road_photo", photo, rough=0.7)
    return m


m = materials()
W.M = m


def terrain():
    """One ground, by material: road, ditches, yard, path and forest floor."""
    step = 0.5
    xs = np.arange(-46.0, 30.01, step)
    zs = np.arange(-44.0, 46.01, step)
    nx, nz = len(xs), len(zs)
    verts = [(float(x), float(z), H(float(x), float(z))) for z in zs for x in xs]
    by_kind = {}
    for j in range(nz - 1):
        for i in range(nx - 1):
            a = j * nx + i
            cx, cz = xs[i] + step / 2, zs[j] + step / 2
            by_kind.setdefault(kind_at(cx, cz), []).append((a, a + 1, a + nx + 1, a + nx))
    for kind, faces in by_kind.items():
        used = sorted({v for f in faces for v in f})
        remap = {v: k for k, v in enumerate(used)}
        me = bpy.data.meshes.new("ground_" + kind)
        me.from_pydata([verts[v] for v in used], [], [tuple(remap[v] for v in f) for f in faces])
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(m[kind if kind != "bank" else "bank"])
        o = bpy.data.objects.new("ground_" + kind, me)
        AREA.objects.link(o)
        world_uvs(o)
    # What Sora walks on: a coarser copy where she can go.
    cx = np.arange(-36.0, 8.01, 1.0)
    cz = np.arange(-44.0, 44.01, 1.0)
    cv = [(float(x), float(z), H(float(x), float(z)) - 0.01) for z in cz for x in cx]
    cf = []
    for j in range(len(cz) - 1):
        for i in range(len(cx) - 1):
            a = j * len(cx) + i
            cf.append((a, a + 1, a + len(cx) + 1, a + len(cx)))
    me = bpy.data.meshes.new("col_ground")
    me.from_pydata(cv, [], cf)
    o = bpy.data.objects.new("col_ground", me)
    AREA.objects.link(o)
    o["surface"] = "leaves"
    o.hide_render = True
    # The stream under the bridge.
    W.quad("stream_water", (-46, BRIDGE[0] - 1.2, -0.55), (30, BRIDGE[1] + 1.2, -0.55), m["water"])


terrain()

# ------------------------------------------------------------------ boundaries


def wall_line(name, x0, z0, x1, z1, h=4.0):
    x0, x1 = min(x0, x1), max(x0, x1)
    z0, z1 = min(z0, z1), max(z0, z1)
    collider("boundary_" + name, AREA, x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, -1.0, h, "dirt")


wall_line("south", -8, 42.2, 8, 42.2)
wall_line("west_lane", -5.2, 5.5, -5.2, 42.2)
wall_line("west_south", -34, 5.5, -5.2, 5.5)
wall_line("west", -34, WALL_Z, -34, 5.5)
wall_line("road_north", -4.8, -44, -4.8, -9.6)
wall_line("north", -4.8, -44, 5.5, -44)
wall_line("east_a", 5.5, -44, 5.5, 7.5)
wall_line("east_notch_a", 5.5, 7.5, 7.7, 7.5)
wall_line("east_notch", 7.7, 7.5, 7.7, 12.2)
wall_line("east_notch_b", 5.5, 12.2, 7.7, 12.2)
wall_line("east_b", 5.5, 12.2, 5.5, 42.2)
collider("fallen_tamarind", AREA, -4.8, 5.5, TREE_Z - 1.6, TREE_Z + 1.4, -0.5, 2.6, "leaves")

# ------------------------------------------------------------------ the bridge


def bridge():
    z0, z1 = BRIDGE
    for s in (-1, 1):
        x = s * 3.25
        # Cast concrete parapets, their caps spalled to the rebar at the ends.
        box("bridge_parapet", AREA, x - 0.13, x + 0.13, z0, z1, 0.25, 0.98, m["concrete"], edge=0.02)
        box("bridge_cap", AREA, x - 0.17, x + 0.17, z0 - 0.04, z1 + 0.04, 0.98, 1.06, m["concrete"], edge=0.015)
        for z in (z0 - 0.2, z1 + 0.2):
            box("bridge_pier", AREA, x - 0.2, x + 0.2, z - 0.2, z + 0.2, -0.9, 1.14, m["concrete"], edge=0.02)
        box("bridge_beam", AREA, x - 0.3, x + 0.3, z0 - 0.3, z1 + 0.3, -0.25, 0.3, m["concrete"], edge=0.02)
        collider("bridge_parapet", AREA, x - 0.17, x + 0.17, z0 - 0.3, z1 + 0.3, -0.3, 1.1, "stone")
        tube("bridge_rebar", AREA, [(x, z1 + 0.12, 1.02), (x + s * 0.05, z1 + 0.26, 1.12), (x + s * 0.12, z1 + 0.33, 1.08)],
             0.006, m["iron"], sides=5)
    box("bridge_deck_edge", AREA, -3.4, 3.4, z0 - 0.05, z1 + 0.05, -0.35, 0.25, m["concrete"], edge=0.02)


bridge()

# ------------------------------------------------------------------ the forest

FLORA = VN.flora()
_bamboo = VN.import_scan("bamboo_clump")
FLORA["bamboo_clump"] = (_bamboo.get("bamboo_clump"), _bamboo.get("bamboo_clump_lod1") or _bamboo.get("bamboo_clump"),
                         _bamboo.get("bamboo_clump_lod2") or _bamboo.get("bamboo_clump_lod1") or _bamboo.get("bamboo_clump"))
NAMES = {"forest_tree_gn": "tree", "forest_banyan": "banyan", "sugar_palm": "palm", "banana_clump": "banana",
         "bamboo_clump": "bamboo", "dead": "tree"}
_count = {}


def plant(key, x, z, yaw, s, lod=1, tilt=(0.0, 0.0), sink=0.04, trunk=0.32):
    src = FLORA[key][min(lod, 2)]
    name = NAMES[key]
    _count[name] = _count.get(name, 0) + 1
    y = VN.ground_under(ground, x, z, 0.5) - sink
    o = VN.place(AREA, src, f"{name}_{_count[name]}", x, z, y, yaw, s, tilt)
    # The game's (Babylon) foot: runtime X, height, runtime Z (see the module's axes).
    o["foot"] = [round(x, 3), round(y, 3), round(z, 3)]
    if trunk and in_walk(x, z, 1.5):
        collider(f"trunk_{name}_{_count[name]}", AREA, x - trunk, x + trunk, z - trunk, z + trunk, y - 0.2, y + 3.0, "teak")
    return o


def in_walk(x, z, pad=0.0):
    x0, x1, z0, z1 = WALK
    in_forest = x0 - pad < x < x1 + pad and z0 - pad < z < z1 + pad
    on_road = abs(x) < 5.5 + pad and -9.6 - pad < z < 42.2 + pad
    return in_forest or on_road


def walk_dist(x, z):
    x0, x1, z0, z1 = WALK
    return min(rect_dist(x, z, (x0, x1, z0, z1)), rect_dist(x, z, (-5.2, 5.5, -9.6, 42.2)))


def keep_clear(x, z, r):
    if abs(x) < 6.2 + r and z > -46:
        return False                        # the road, its ditches and verges
    if rect_dist(x, z, PAD) < 1.2 + r:
        return False
    if path_dist(x, z) < 2.2 + r:
        return False
    if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 2.8 + r:
        return False
    if abs(z - WALL_Z) < 1.8 + r and x < -4:
        return False
    if abs(z - (BRIDGE[0] + BRIDGE[1]) / 2) < 3.2 + r and abs(x) < 9:
        return False
    if abs(z - TREE_Z) < 3.0 and -10 < x < 13:
        return False                        # the fallen tamarind lies here
    return True


def forest():
    placed = []

    def free(x, z, r):
        return all(math.hypot(x - px, z - pz) > r + pr for px, pz, pr in placed)

    # A great banyan beside the gate, the kind every old pagoda has at its back wall.
    plant("forest_banyan", -26.5, WALL_Z + 4.6, 0.6, 1.0, lod=0, trunk=1.4)
    placed.append((-26.5, WALL_Z + 4.6, 4.0))
    # Sugar palms along the road's verges and round the shop's clearing, as in every Khmer village.
    for x, z in [(-7.4, 12.5), (-8.6, 21.0), (-7.2, 30.5), (7.2, 31.5), (8.6, 22.0), (7.8, 2.0), (9.0, -16.0),
                 (-6.9, 7.8), (-17.8, 6.2), (-18.6, -6.8), (7.4, -24.0), (-7.6, -18.5)]:
        if keep_clear(x, z, 0.1) or abs(x) > 6.6:
            near = min(path_dist(x, z), rect_dist(x, z, PAD), abs(abs(x) - 5.0))
            plant("sugar_palm", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.15), lod=0 if near < 2.5 else 1,
                  trunk=0.22)
            placed.append((x, z, 1.6))
    # Bananas in the yard's back corners and along the path's start.
    for x, z in [(-17.4, 2.6), (-17.6, -1.4), (-13.8, 5.2), (-9.4, -7.6), (-14.8, -8.4), (-24.6, -13.8),
                 (-10.6, 5.0), (8.2, 14.6), (9.4, -2.6)]:
        if free(x, z, 1.4):
            plant("banana_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.85, 1.1),
                  lod=0 if rect_dist(x, z, PAD) < 2.0 else 1, trunk=0.0)
            placed.append((x, z, 1.3))
    # Bamboo thickets in the wet ground near the stream and behind the house.
    for x, z in [(-12.6, 34.6), (11.0, 35.8), (-22.0, 2.4), (-31.0, -8.0), (13.5, -30.0), (-29.5, -26.5)]:
        if free(x, z, 2.2):
            plant("bamboo_clump", x, z, rng.uniform(0, math.tau), rng.uniform(0.9, 1.2), lod=1 if walk_dist(x, z) < 8 else 2,
                  trunk=0.0)
            placed.append((x, z, 2.2))
    # The canopy: broadleaf forest, the odd dead tree.
    n = 0
    for z in np.arange(-43.0, 45.0, 4.6):
        for x in np.arange(-45.0, 29.5, 4.6):
            px, pz = x + rng.uniform(-1.8, 1.8), z + rng.uniform(-1.8, 1.8)
            if not keep_clear(px, pz, 0.6) or not free(px, pz, 2.6):
                continue
            wd = walk_dist(px, pz)
            if wd > 26 or rng.random() < (0.12 if wd < 10 else 0.32):
                continue
            key = "dead" if rng.random() < 0.06 else "forest_tree_gn"
            # Full detail only where Sora brushes past (the path, the road, the yard).
            near = min(path_dist(px, pz), abs(px) - 4.0 if pz > -10 else 99, rect_dist(px, pz, PAD))
            lod = 0 if near < 4.0 else (1 if wd < 16 else 2)
            plant(key, px, pz, rng.uniform(0, math.tau), rng.uniform(0.75, 1.15), lod=lod)
            placed.append((px, pz, 2.4))
            n += 1
    return n


trees = forest()


def understory():
    """Ferns, aroids and shrubs on the forest floor; bark, twigs and roots in the litter."""
    under = {
        "fern": VN.poly_haven("fern_02"), "shrub": VN.poly_haven("shrub_02") + VN.poly_haven("shrub_03") + VN.poly_haven("shrub_04"),
        "anthurium": VN.poly_haven("anthurium_botany_01"), "calathea": VN.poly_haven("calathea_orbifolia_01"),
        "nettle": VN.poly_haven("nettle_plant"), "weed": VN.poly_haven("weed_plant_02"),
    }
    litter = {
        "bark": VN.poly_haven("bark_debris_01"), "branch": VN.poly_haven("dry_branches_medium_01"),
        "root": VN.poly_haven("single_root"), "stump": VN.poly_haven("tree_stump_01") + VN.poly_haven("tree_stump_02"),
        "log": VN.poly_haven("dead_tree_trunk") + VN.poly_haven("dead_tree_trunk_02"),
    }
    VN.unify_palette()
    counts = {"under": 0, "litter": 0}
    for _ in range(12000):
        if counts["under"] >= 420:
            break
        x, z = rng.uniform(-40, 26), rng.uniform(-43, 44)
        wd = walk_dist(x, z)
        if wd > 9 or path_dist(x, z) < 1.4 or rect_dist(x, z, PAD) < 0.8 or abs(x) < 4.9:
            continue
        if math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.4 or (abs(z - WALL_Z) < 0.8 and x < -4):
            continue
        kind = str(rng.choice(["fern", "fern", "fern", "shrub", "anthurium", "calathea", "nettle", "weed", "fern"]))
        src = under[kind][int(rng.integers(len(under[kind])))]
        o = VN.put(AREA, src, x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.8, 1.45))
        o.name = f"undergrowth_{kind}_{counts['under']}"
        counts["under"] += 1
    for _ in range(12000):
        if counts["litter"] >= 380:
            break
        x, z = rng.uniform(-40, 26), rng.uniform(-43, 44)
        wd = walk_dist(x, z)
        if wd > 8 or path_dist(x, z) < 1.0 or rect_dist(x, z, PAD) < 0.4 or abs(x) < 3.0:
            continue
        kind = str(rng.choice(["bark", "bark", "branch", "branch", "root", "stump", "log"],
                              p=[.25, .2, .2, .15, .1, .05, .05]))
        if kind in ("log", "stump") and (path_dist(x, z) < 3.5 or abs(x) < 6.5):
            kind = "bark"
        src = litter[kind][int(rng.integers(len(litter[kind])))]
        VN.put(AREA, src, x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.8, 1.3),
               sink=0.08 if kind in ("log", "stump") else 0.03)
        counts["litter"] += 1
    # Grass on the road's shoulders and the yard's edges (Episode 1's Bermuda and tall grass).
    grass = VN.poly_haven("grass_medium_01") + VN.poly_haven("grass_medium_02")
    n = 0
    for _ in range(6000):
        if n >= 260:
            break
        x, z = rng.uniform(-8, 8), rng.uniform(-9.5, 42)
        d = abs(x)
        if not (3.05 < d < 6.4) or (3.6 < d < 4.5) or abs(z - (BRIDGE[0] + BRIDGE[1]) / 2) < 2.4:
            continue
        if rect_dist(x, z, PAD) < 0.6 or math.hypot(x - SPIRIT[0], z - SPIRIT[1]) < 1.1:
            continue
        if seg_dist(x, z, (SHOP_X + 1.9, SHOP_Z - 0.35), (-2.9, SHOP_Z - 0.35)) < 1.0:
            continue
        VN.put(AREA, grass[int(rng.integers(len(grass)))], x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.7, 1.2))
        n += 1
    counts["grass"] = n
    return counts


cover = understory()

# ------------------------------------------------------------------ the fallen tamarind and the pole


def fallen_tree():
    # The scanned broadleaf, laid down east across the road, crown in the far verge.
    src = FLORA["forest_tree_gn"][0]
    o = VN.place(AREA, src, "fallen_tamarind", -6.8, TREE_Z, 0.62, 0.08, 1.05, tilt=(0.0, math.radians(83)))
    o["foot"] = [-6.8, 0.62, TREE_Z]
    # The root plate torn out of the ground: an earth disc on edge, roots through it.
    plate = W.disc("fallen_root_plate", (-7.55, TREE_Z, 1.1), 1.45, 0.38, m["ditch"], axis="x")
    W.jitter(plate, 0.12, rng)
    # The crater it left, wet and dark.
    W.quad("fallen_crater", (-9.6, TREE_Z - 1.4, H(-8.6, TREE_Z) + 0.015), (-7.8, TREE_Z + 1.4, H(-8.6, TREE_Z) + 0.015),
           m["ditch"])
    # Broken branches and leaves strewn on the road under the crown.
    branch = VN.poly_haven("dry_branches_medium_01")
    for k in range(9):
        x, z = rng.uniform(-3, 7), TREE_Z + rng.uniform(-2.6, 2.6)
        VN.put(AREA, branch[k % len(branch)], x, z, ground, rng.uniform(0, math.tau), rng.uniform(0.9, 1.4))


def power_line():
    """Creosoted wooden poles down the east verge, three wires; the last one snapped by the tree."""
    poles = [(4.9, 37.0), (4.9, 23.6), (4.9, 10.2), (4.9, -3.0)]
    tops = []
    for k, (x, z) in enumerate(poles):
        g = H(x, z) - 0.6
        cylinder(f"power_pole_{k}", AREA, x, z, g, g + 7.8, 0.12, m["pole"], verts=12, radius_top=0.09)
        box(f"power_arm_{k}", AREA, x - 0.9, x + 0.9, z - 0.05, z + 0.05, g + 7.2, g + 7.3, m["pole"], edge=0.01)
        pts = []
        for dx in (-0.75, 0.0, 0.75):
            cylinder(f"power_insulator_{k}", AREA, x + dx, z, g + 7.3, g + 7.42, 0.035, m["porcelain"], verts=10,
                     radius_top=0.025)
            pts.append((x + dx, z, g + 7.4))
        tops.append(pts)
        collider(f"power_pole_{k}", AREA, x - 0.15, x + 0.15, z - 0.15, z + 0.15, g, g + 3.0, "teak")
    for k in range(len(tops) - 1):
        for a, b in zip(tops[k], tops[k + 1]):
            W.sag_wire(f"power_wire_{k}", a, b, 0.55, m["wire"])
    # The snapped pole by the fallen tree: a splintered stump, the rest lying in the ditch.
    x, z = 4.9, TREE_Z - 1.2
    g = H(x, z) - 0.5
    cylinder("power_pole_snapped", AREA, x, z, g, g + 2.3, 0.12, m["pole"], verts=12)
    for k in range(5):
        a = k * math.tau / 5
        tube("power_pole_splinter", AREA, [(x + 0.08 * math.cos(a), z + 0.08 * math.sin(a), g + 2.25),
                                           (x + 0.06 * math.cos(a), z + 0.06 * math.sin(a), g + 2.5 + 0.12 * k % 3)],
             0.018, m["pole"], sides=4, radius_end=0.004)
    top = Vector((3.1, TREE_Z - 6.4, H(3.1, TREE_Z - 6.4) + 0.18))
    tube("power_pole_fallen", AREA, [(x - 0.2, z - 0.3, g + 2.0), tuple(top)], 0.11, m["pole"], sides=12, radius_end=0.09)
    # Its wires down across the road and into the puddles.
    for k, a in enumerate(tops[-1]):
        mid = Vector((a[0] - 1.4 + 0.6 * k, (a[1] + TREE_Z) / 2, 1.2 - 0.3 * k))
        end = Vector((top.x - 1.2 + 0.9 * k, top.y + 0.6, H(top.x - 1.2 + 0.9 * k, top.y + 0.6) + 0.01))
        tube(f"power_wire_down_{k}", AREA, [a, tuple(mid), tuple(end)], 0.006, m["wire"], sides=5)
    collider("power_pole_snapped", AREA, x - 0.15, x + 0.15, z - 0.15, z + 0.15, g, g + 2.3, "teak")


fallen_tree()
power_line()


def puddles():
    """Rain standing in the road's ruts and potholes."""
    for k, (x, z, rx, rz) in enumerate([(-1.2, 30.2, 0.9, 1.6), (0.9, 24.6, 0.6, 1.1), (-0.8, 17.5, 1.1, 0.8),
                                        (1.4, 9.6, 0.8, 1.4), (-1.6, 2.2, 1.2, 0.9), (0.4, -3.9, 1.5, 1.2),
                                        (-0.6, TREE_Z + 2.2, 1.8, 1.0)]):
        W.puddle(f"road_puddle_{k}", x, z, rx, rz, H(x, z) + 0.006, m["water"], rng)


puddles()

# ------------------------------------------------------------------ the sign and the spirit house


def road_sign():
    x, z = SIGN
    g = H(x, z) - 0.4

    def build():
        cylinder("road_sign_post", AREA, x, z, g, g + 2.35, 0.08, m["pole"], verts=10)
        # The tin board bolted to the road side of the post.
        box("road_sign_board", AREA, x - 0.115, x - 0.085, z - 0.55, z + 0.55, g + 1.62, g + 2.22, m["iron"], edge=0.006)
        box("road_sign_bracket", AREA, x - 0.085, x - 0.06, z - 0.05, z + 0.05, g + 1.68, g + 2.16, m["iron"], edge=0.003)
        # The painted face, toward the road: the game paints the lettering on it.
        W.quad_x("road_sign_face", x - 0.117, (z - 0.52, g + 1.65), (z + 0.52, g + 2.19), m["sign_face"], facing=-1)
        for dz in (-0.42, 0.42):
            cylinder("road_sign_nail", AREA, x - 0.12, z + dz, g + 2.12, g + 2.14, 0.01, m["iron"], verts=6)
    W.usable("road_sign", x, z, g + 1.9, build)
    collider("road_sign", AREA, x - 0.12, x + 0.12, z - 0.12, z + 0.12, g, g + 2.4, "teak")


def spirit_house():
    import phra_phum

    before = set(bpy.data.objects)
    built = phra_phum.build(AREA, np.random.default_rng(77))
    new = [o for o in bpy.data.objects if o not in before]
    x, z = SPIRIT
    g = H(x, z) - 0.06
    # Its doorway faces -y in its own frame; turned to face the road (west, -x).
    M = Matrix.Translation((x, z, g)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")
    for o in new:
        if o.parent is None:
            o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()
    root = W.anchor("interact_spirit_house", x, z, g + 1.2)
    W.adopt(root, [o for o in new if o.parent is None and o.type in ("MESH", "EMPTY") and not o.name.startswith("light_")])
    inner = built.get("inner_wick")
    if inner is not None:
        p = M @ Vector(inner)
        empty("light_flame_spirit_house", AREA, tuple(p + Vector((0, 0, 0.06))), radius=3.2, intensity=1.1)
    collider("spirit_house_post", AREA, x - 0.32, x + 0.32, z - 0.32, z + 0.32, g, g + 1.2, "stone")
    return built


road_sign()
spirit_house()

# ------------------------------------------------------------------ Ta Saing's shop (Episode 1's grocery)


def shop():
    import village_road as VR
    import taxi_roadside_details as TRD
    import shop_interiors as SI

    sm = VR.materials()
    W.SM = sm
    spec = dict(trade="grocery", side=-1, x=0.0, eyaw=0.0, hw=SHOP_HW, open_front=True, parapet=False, tarp=False,
                fluoro=False, dim=False, posters={"hero": 13, "front": (1, 2), "side": (7, 3), "hang": (13, 1)})
    oz = FILL + 0.26
    M = Matrix.Translation((SHOP_X, SHOP_Z, oz))

    def ground_z(lx, ly):
        return H(SHOP_X + lx, SHOP_Z + ly) - oz

    props, ph_props = TRD.shop_props(TRD.full_gltf_group, TRD.import_glb)
    p_verts, p_faces, p_uvs = [], [], []
    before = set(bpy.data.objects)
    TRD._build_detailed_shop(AREA, M, sm, props, ph_props, p_verts, p_faces, p_uvs,
                             dict(spec, village=True, ground_z=ground_z), 0)
    new = [o for o in bpy.data.objects if o not in before]
    # Shut since the achar died: no lamp burns in it.
    for o in new:
        if o.name.startswith("taxi_road_anchor_"):
            bpy.data.objects.remove(o, do_unlink=True)
    VR._rename_since(before, "taxi_road_", "vroad_")
    if p_verts:
        TRD._mesh_uv("vroad_khmer_posters", p_verts, p_faces, p_uvs, sm["posters"], AREA, smooth=True)
    SI.dress(AREA, [(0, dict(spec), M)], sm, lambda *a: None)
    for grp in [*props.values(), *ph_props.values()]:
        for o in grp:
            if o.name in bpy.data.objects:
                bpy.data.objects.remove(o, do_unlink=True)
    for mt in bpy.data.materials:
        if mt.name.startswith("M_taxi_") and mt.users:
            mt.name = "M_vroad_" + mt.name[len("M_taxi_"):]
    # Walking in it: Episode 1's colliders for an open-fronted shop.
    hw, deck = SHOP_HW, 0.178
    lb = lambda name, *r, s="teak": W.local_box("shop_" + name, M, *r, surface=s)  # noqa: E731
    door_half = 0.94
    lb("in_floor", -3.5, 0.16, -hw - 0.1, hw + 0.1, -0.7, 0.191)
    lb("in_back", -3.5, -3.22, -hw - 0.14, hw + 0.14, -0.7, 3.7)
    lb("in_l", -3.5, 0.14, -hw - 0.14, -hw + 0.04, -0.7, 3.7)
    lb("in_r", -3.5, 0.14, hw - 0.04, hw + 0.14, -0.7, 3.7)
    lb("in_fl", -0.08, 0.14, -hw - 0.14, -door_half, -0.7, 3.7)
    lb("in_fr", -0.08, 0.14, door_half, hw + 0.14, -0.7, 3.7)
    lb("deck", 0.12, 1.96, -hw, hw, -0.7, deck)
    lb("side_l", 0.1, 1.98, -hw - 0.14, -hw, deck - 0.05, 2.5)
    lb("side_r", 0.1, 1.98, hw, hw + 0.14, deck - 0.05, 2.5)
    lb("front_a", 1.96, 2.1, -hw - 0.14, -0.35 - 0.72, -0.7, 1.3)
    lb("front_b", 1.96, 2.1, -0.35 + 0.72, hw + 0.14, -0.7, 1.3)
    # The counter and the shelves: what stands on the floor stops her.
    lb("counter", -1.47, -0.88, 0.78, 2.32, 0.18, 1.12)
    lb("shelves_back", -3.22, -2.8, -1.5, 1.5, 0.18, 2.15)
    lb("shelf_side", -2.6, -1.25, -hw + 0.04, -hw + 0.44, 0.18, 1.8)
    lb("sacks", -2.9, -1.9, 2.0, hw - 0.04, 0.18, 0.75)
    lb("crates", -3.05, -2.35, -2.85, -2.15, 0.18, 0.75)
    # The ledger, open on the counter where he left it; the calendar on the back wall.
    ZI = 0.185
    top = ZI + 0.926
    lx, ly = -1.2, 2.08
    led = M @ Vector((lx, ly, top))
    W.usable("shop_ledger", led.x, led.y, led.z + 0.05, lambda: W.open_book("shop_ledger_book", led, 0.38, m))
    K = SI.G.Kit(SI.G.materials(sm))
    SI.G.wall_paper(K, SI.T(-3.18, 2.15, 1.72, yaw=math.pi / 2), 0.3, 0.42, "calendar")
    cal = M @ Vector((-3.18, 2.15, 1.72))

    def calendar():
        objs = K.emit(AREA, "shop_calendar_page", M)
        tube("shop_calendar_nail", AREA, [tuple(M @ Vector((-3.2, 2.15, 1.94))), tuple(M @ Vector((-3.16, 2.15, 1.945)))],
             0.003, m["iron"], sides=5)
        return objs
    W.usable("shop_calendar", cal.x, cal.y, cal.z, calendar)
    return M


SHOP_M = shop()

# ------------------------------------------------------------------ the family house


def family_house():
    x0, x1, z0, z1 = HOUSE
    f = UPPER
    # Posts on laterite footings, the floor frame, the open ground floor.
    for px in np.linspace(x0 + 0.12, x1 - 0.12, 4):
        for pz in np.linspace(z0 + 0.12, z1 - 0.12, 4):
            box("house_footing", AREA, px - 0.22, px + 0.22, pz - 0.22, pz + 0.22, FILL - 0.15, FILL + 0.12, m["laterite"], edge=0.02)
            box("house_post", AREA, px - 0.1, px + 0.1, pz - 0.1, pz + 0.1, FILL + 0.12, f + 2.45, m["teak"], edge=0.012)
            collider("house_post", AREA, px - 0.11, px + 0.11, pz - 0.11, pz + 0.11, FILL, f + 2.4, "teak")
    for pz in np.linspace(z0 + 0.12, z1 - 0.12, 4):
        box("house_girder", AREA, x0, x1, pz - 0.08, pz + 0.08, f - 0.3, f - 0.08, m["teak"], edge=0.01)
    W.deck("house_floor", x0, x1, z0, z1, f - 0.08, f, m["floorboards"], along_x=True)
    collider("house_floor", AREA, x0, x1, z0, z1, f - 0.3, f, "teak")
    # Board walls, the north door to the balcony, shuttered windows east and south.
    W.board_wall("house_wall_w", (x0, z0), (x0, z1), f, 2.35, m["boards"], openings=[])
    W.board_wall("house_wall_e", (x1, z0), (x1, z1), f, 2.35, m["boards"], openings=[(-1.6, -0.4, 0.85, 1.85)])
    W.board_wall("house_wall_s", (x0, z1), (x1, z1), f, 2.35, m["boards"], openings=[(-13.9, -12.9, 0.85, 1.85)])
    W.board_wall("house_wall_n", (x0, z0), (x1, z0), f, 2.35, m["boards"], openings=[(-15.55, -14.75, 0.0, 2.0),
                                                                                   (-13.2, -12.2, 0.85, 1.85)])
    collider("house_wall_w", AREA, x0 - 0.06, x0 + 0.06, z0, z1, f, f + 2.4, "teak")
    collider("house_wall_e", AREA, x1 - 0.06, x1 + 0.06, z0, z1, f, f + 2.4, "teak")
    collider("house_wall_s", AREA, x0, x1, z1 - 0.06, z1 + 0.06, f, f + 2.4, "teak")
    collider("house_wall_n_a", AREA, x0, -15.55, z0 - 0.06, z0 + 0.06, f, f + 2.4, "teak")
    collider("house_wall_n_b", AREA, -14.75, x1, z0 - 0.06, z0 + 0.06, f, f + 2.4, "teak")
    collider("house_door_head", AREA, -15.55, -14.75, z0 - 0.06, z0 + 0.06, f + 2.0, f + 2.4, "teak")
    W.shutters("house_shutter_e", (x1 + 0.03, -1.6, -0.4), f + 0.85, f + 1.85, m["planks"], axis="z", open_deg=70, out=1)
    W.shutters("house_shutter_s", (z1 + 0.03, -13.9, -12.9), f + 0.85, f + 1.85, m["planks"], axis="x", open_deg=55, out=1)
    W.shutters("house_shutter_n", (z0 - 0.03, -13.2, -12.2), f + 0.85, f + 1.85, m["planks"], axis="x", open_deg=15, out=-1)
    # The door leaf, open into the room.
    box("house_door_leaf", AREA, -15.53, -15.49, z0 + 0.05, z0 + 0.82, f + 0.02, f + 1.98, m["planks"], edge=0.006)
    # Rusty corrugated iron on a timber frame, the gables boarded.
    W.tin_roof("house_roof", x0 - 0.7, x1 + 0.7, z0 - 0.7, z1 + 0.7, f + 2.45, f + 3.55, m["rust"], m["teak"])
    W.gable_boards("house_gable", x0, x1, z0, z1, f + 2.45, f + 3.55, m["boards"])
    # The balcony and the stair up from the yard.
    bx0, bx1 = -16.2, -14.4
    W.deck("house_balcony", bx0, bx1, STAIR[3], z0, f - 0.08, f, m["floorboards"], along_x=False)
    collider("house_balcony", AREA, bx0, bx1, STAIR[3], z0, f - 0.3, f, "teak")
    for px in (bx0 + 0.06, bx1 - 0.06):
        box("house_balcony_post", AREA, px - 0.06, px + 0.06, STAIR[3] - 0.06, STAIR[3] + 0.06, FILL, f + 1.0, m["teak"], edge=0.008)
    box("house_balcony_rail", AREA, bx0, bx1, STAIR[3] - 0.04, STAIR[3] + 0.04, f + 0.92, f + 1.0, m["teak"], edge=0.006)
    collider("house_balcony_rail", AREA, bx0, bx1, STAIR[3] - 0.08, STAIR[3] + 0.04, f, f + 1.1, "teak")
    collider("house_balcony_end", AREA, bx0 - 0.08, bx0, STAIR[3], z0, f, f + 1.1, "teak")
    W.stair("house_stair", (STAIR[0], STAIR[2], STAIR[3]), (bx1, f), FILL + 0.02, m["teak"], m["planks"], open_z=STAIR[3])
    # Under the house: the kitchen, the water jars, the motorbike, firewood.
    W.under_house(x0, x1, z0, z1, FILL, rng)
    # Upstairs: where the family slept, and the altar.
    W.upper_room(x0, x1, z0, z1, f, rng)


family_house()

# ------------------------------------------------------------------ the pagoda's back wall and gate


def back_wall():
    gx, gz = GATE
    for (a, b) in [(-34.6, gx - 1.5), (gx + 1.5, -4.2)]:
        W.temple_wall("pagoda_rear_wall", a, b, WALL_Z, 0.0, 2.35, m, rng)
        collider("pagoda_rear_wall", AREA, a, b, WALL_Z - 0.3, WALL_Z + 0.3, -0.5, 3.0, "stone")
    for s in (-1, 1):
        px = gx + s * 1.5
        W.gate_pier(f"pagoda_gate_pier_{'we'[s > 0]}", px, WALL_Z, m)
        collider(f"pagoda_gate_pier_{'we'[s > 0]}", AREA, px - 0.36, px + 0.36, WALL_Z - 0.36, WALL_Z + 0.36, -0.5, 3.3, "stone")

    def build():
        W.iron_gate("pagoda_back_gate", gx, WALL_Z, 2.6, 2.1, m)
    W.usable("back_gate", gx, WALL_Z, 1.2, build)
    collider("pagoda_back_gate", AREA, gx - 1.3, gx + 1.3, WALL_Z - 0.12, WALL_Z + 0.12, -0.2, 2.6, "stone")
    # Beyond it: the pagoda's grounds, three old stupas against the sky and one lamp burning.
    for k, (sx, sz, h) in enumerate([(-15.5, -41.0, 4.2), (-24.0, -42.5, 3.4), (-9.0, -40.0, 2.8)]):
        W.stupa_silhouette(f"pagoda_far_stupa_{k}", sx, sz, h, m)
    empty("light_flame_pagoda_far", AREA, (-17.2, -39.6, 1.2), radius=7.0, intensity=2.4)
    W.oil_lamp("pagoda_far_lamp", (-17.2, -39.6, H(-17.2, -39.6)), m)


back_wall()

# ------------------------------------------------------------------ spawn markers and save

empty("spawn_road", AREA, (0.6, 34.0, H(0.6, 34.0) + 0.05))
empty("spawn_shop", AREA, (SHOP_X - 1.1, SHOP_Z + 1.6, FILL + 0.45))

W.finish("ep2_area_road", {"trees": trees, **cover})
